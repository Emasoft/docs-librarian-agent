/**
 * The age sweep of downloaded data (TRDD-3RYA5WEJ). Owner rule 2026-12-12 (verbatim): "verify that everything that is data and docs
 * that is downloadable for the web at runtime is not stored on disk for more than 1 hour and that it is not tracked or scanned."
 *
 * Runs once at the start of every command (src/cli.ts runCli). Max age: DOCS_LIBRARIAN_CACHE_MAX_AGE_S whole seconds, default 3600;
 * a larger number keeps the data longer. Under the cache root it deletes the files older than the max age in the known cache
 * subfolders, then the directories left empty; a WWDC data version folder is removed whole when its newest entry is older than the
 * max age. In $CLAUDE_PROJECT_DIR/reports_dev/cc-docs-search it deletes the search reports (exact report name only) older than the
 * max age. Deleted data is downloaded again on next use; a deleted search report is gone for good.
 *
 * Safety: symbolic links are never followed (lstat everywhere, a link is left in place); the walk never leaves the cache root; only
 * the named subfolders are walked, so a DOCS_LIBRARIAN_CACHE_DIR pointed at a folder with other content loses nothing outside them;
 * the root itself and its root-level files (.gitignore, the legacy-cleanup marker) are never deleted; a folder given by the
 * reportsDir argument or DOCS_LIBRARIAN_REPORTS_DIR is never swept; nothing throws: every failure is logged and the command runs.
 */

import type { Stats } from 'node:fs';
import { lstat, readdir, rm, rmdir, unlink } from 'node:fs/promises';
import path from 'node:path';
import { REPORT_NAME } from '../tools/cc-docs/cc-docs-report.js';
import { ensureCacheRootIgnored, resolveCacheRoot } from './cache-root.js';
import {
  CC_CHANGELOG_CACHE_DIR_NAME,
  CC_DOCS_CORPUS_CACHE_DIR_NAME,
  CC_DOCS_REPORTS_SUBDIR,
  CC_EXTENDED_CHANGELOG_CACHE_DIR_NAME,
  DESIGN_DOCS_CACHE_DIR_NAME,
  DOCS_LIBRARIAN_CACHE_MAX_AGE_DEFAULT_S,
  DOCS_LIBRARIAN_CACHE_MAX_AGE_ENV,
  REPORTS_CACHE_DIR_NAME,
  WWDC_DATA,
  WWDC_DATA_CACHE_DIR_NAME,
} from './constants.js';
import { logger } from './logger.js';

/**
 * The subfolders of the cache root swept file by file. reports holds the default-location search reports and the images saved by
 * the command line. WHY file by file is safe here: every reader of these caches treats a missing file as a cold start and downloads
 * it again (docs corpus, both changelog caches, design downloads).
 */
const SWEPT_SUBFOLDERS = [
  CC_DOCS_CORPUS_CACHE_DIR_NAME,
  CC_CHANGELOG_CACHE_DIR_NAME,
  CC_EXTENDED_CHANGELOG_CACHE_DIR_NAME,
  DESIGN_DOCS_CACHE_DIR_NAME,
  REPORTS_CACHE_DIR_NAME,
] as const;

export interface CacheSweepOptions {
  /** Default process.env: the cache modules resolve the cache root from process.env too. */
  env?: NodeJS.ProcessEnv;
  /** Test seam: the current time in ms. Default Date.now(). */
  now?: number;
}

export interface CacheSweepResult {
  maxAgeSeconds: number;
  /** Files deleted under the cache root (WWDC version folders not counted). */
  filesRemoved: number;
  /** Empty directories removed under the cache root. */
  dirsRemoved: number;
  /** WWDC data folders removed whole. */
  wwdcVersionsRemoved: number;
  /** Report files deleted in $CLAUDE_PROJECT_DIR/reports_dev/cc-docs-search. */
  reportsRemoved: number;
}

/** DOCS_LIBRARIAN_CACHE_MAX_AGE_S as whole seconds above 0; else (unset, 0, negative, fraction, other text) the default, with no log line. */
export function resolveCacheMaxAgeSeconds(env: NodeJS.ProcessEnv = process.env): number {
  const raw = env[DOCS_LIBRARIAN_CACHE_MAX_AGE_ENV]?.trim();
  if (raw !== undefined && /^\d+$/.test(raw)) {
    const seconds = Number(raw);
    if (Number.isSafeInteger(seconds) && seconds > 0) {
      return seconds;
    }
  }
  return DOCS_LIBRARIAN_CACHE_MAX_AGE_DEFAULT_S;
}

const describeError = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/** lstat, or null when the path does not exist (any other failure is logged and also gives null: the path is then skipped). */
async function lstatOrNull(target: string): Promise<Stats | null> {
  try {
    return await lstat(target);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      logger.warn(`cache sweep: cannot inspect ${target} (${describeError(error)})`);
    }
    return null;
  }
}

/** Delete the files older than cutoffMs under dir, then its subfolders left empty. Returns true when dir is empty afterwards. */
async function sweepTree(dir: string, cutoffMs: number, result: CacheSweepResult): Promise<boolean> {
  let names: string[];
  try {
    names = await readdir(dir);
  } catch (error) {
    logger.warn(`cache sweep: cannot list ${dir} (${describeError(error)})`);
    return false;
  }
  let left = names.length;
  for (const name of names) {
    const target = path.join(dir, name);
    try {
      const info = await lstat(target);
      if (info.isDirectory()) {
        if (await sweepTree(target, cutoffMs, result)) {
          await rmdir(target);
          result.dirsRemoved++;
          left--;
        }
      } else if (info.isFile() && info.mtimeMs < cutoffMs) {
        await unlink(target);
        result.filesRemoved++;
        left--;
      }
      // A symbolic link (or any other kind of entry) is left in place: never followed, never deleted.
    } catch (error) {
      logger.warn(`cache sweep: cannot sweep ${target} (${describeError(error)})`);
    }
  }
  return left === 0;
}

/** True when anything under dir (never through a link) changed at or after cutoffMs. Stops at the first fresh entry. */
async function hasFreshEntry(dir: string, cutoffMs: number): Promise<boolean> {
  for (const name of await readdir(dir)) {
    const target = path.join(dir, name);
    const info = await lstat(target);
    if (info.mtimeMs >= cutoffMs || (info.isDirectory() && (await hasFreshEntry(target, cutoffMs)))) {
      return true;
    }
  }
  return false;
}

/**
 * wwdc-data: every folder in it (a version, or an install in progress) is kept or removed WHOLE, judged by its newest entry.
 * WHY never file by file: the install extracts the archive with tar, which restores the archive's old mtimes; only the .complete
 * marker gets the install time. A file-by-file pass would empty a fresh install and leave its marker, and installWWDCData trusts
 * the marker, so the WWDC tools would stay broken. WHY the folder's own mtime counts: an install in progress in another process
 * (<version>.tmp-<pid>-<ts>) receives new entries, which keeps its mtime fresh while its extracted files carry old ones.
 */
async function sweepWwdc(dir: string, cutoffMs: number, result: CacheSweepResult): Promise<void> {
  let names: string[];
  try {
    names = await readdir(dir);
  } catch (error) {
    logger.warn(`cache sweep: cannot list ${dir} (${describeError(error)})`);
    return;
  }
  for (const name of names) {
    const target = path.join(dir, name);
    try {
      const info = await lstat(target);
      if (info.isDirectory()) {
        if (info.mtimeMs >= cutoffMs) {
          continue;
        }
        // Cheap check first: a fresh marker means a recent install, so the whole tree need not be walked.
        const marker = await lstatOrNull(path.join(target, WWDC_DATA.MARKER_FILE));
        if ((marker !== null && marker.mtimeMs >= cutoffMs) || (await hasFreshEntry(target, cutoffMs))) {
          continue;
        }
        // rm never follows a link inside the folder: it removes the link itself.
        await rm(target, { recursive: true, force: true });
        result.wwdcVersionsRemoved++;
      } else if (info.isFile() && info.mtimeMs < cutoffMs) {
        await unlink(target);
        result.filesRemoved++;
      }
    } catch (error) {
      logger.warn(`cache sweep: cannot sweep ${target} (${describeError(error)})`);
    }
  }
  try {
    if ((await readdir(dir)).length === 0) {
      await rmdir(dir);
      result.dirsRemoved++;
    }
  } catch (error) {
    logger.warn(`cache sweep: cannot remove ${dir} (${describeError(error)})`);
  }
}

/**
 * $CLAUDE_PROJECT_DIR/reports_dev/cc-docs-search, the project default folder of the search reports: only regular files whose name
 * is the exact report name (REPORT_NAME) and older than cutoffMs. The folder itself and its .gitignore stay.
 */
async function sweepProjectReports(env: NodeJS.ProcessEnv, cutoffMs: number, result: CacheSweepResult): Promise<void> {
  const project = env.CLAUDE_PROJECT_DIR;
  if (project === undefined || project === '' || !path.isAbsolute(project)) {
    return;
  }
  const dir = path.join(project, 'reports_dev', CC_DOCS_REPORTS_SUBDIR);
  const info = await lstatOrNull(dir);
  if (info === null || !info.isDirectory()) {
    return;
  }
  for (const name of await readdir(dir)) {
    if (!REPORT_NAME.test(name)) {
      continue;
    }
    const target = path.join(dir, name);
    try {
      const file = await lstat(target);
      if (file.isFile() && file.mtimeMs < cutoffMs) {
        await unlink(target);
        result.reportsRemoved++;
      }
    } catch (error) {
      logger.warn(`cache sweep: cannot sweep ${target} (${describeError(error)})`);
    }
  }
}

/** Delete the downloaded data older than the max age (see the file comment). Never throws; returns what it removed. */
export async function sweepExpiredCache(options: CacheSweepOptions = {}): Promise<CacheSweepResult> {
  const env = options.env ?? process.env;
  const maxAgeSeconds = resolveCacheMaxAgeSeconds(env);
  const result: CacheSweepResult = { maxAgeSeconds, filesRemoved: 0, dirsRemoved: 0, wwdcVersionsRemoved: 0, reportsRemoved: 0 };
  const cutoffMs = (options.now ?? Date.now()) - maxAgeSeconds * 1000;
  let root: string | null = null;
  try {
    // resolveCacheRoot throws on a relative DOCS_LIBRARIAN_CACHE_DIR; the command reports that itself when it uses the cache.
    root = resolveCacheRoot(env);
  } catch (error) {
    logger.warn(`cache sweep skipped: ${describeError(error)}`);
  }
  if (root !== null) {
    try {
      await ensureCacheRootIgnored(root);
    } catch (error) {
      logger.warn(`cache sweep: cannot prepare ${root} (${describeError(error)})`);
    }
    for (const name of SWEPT_SUBFOLDERS) {
      const dir = path.join(root, name);
      try {
        const info = await lstatOrNull(dir);
        if (info !== null && info.isDirectory() && (await sweepTree(dir, cutoffMs, result))) {
          await rmdir(dir);
          result.dirsRemoved++;
        }
      } catch (error) {
        logger.warn(`cache sweep: cannot sweep ${dir} (${describeError(error)})`);
      }
    }
    const wwdcDir = path.join(root, WWDC_DATA_CACHE_DIR_NAME);
    const wwdcInfo = await lstatOrNull(wwdcDir);
    if (wwdcInfo !== null && wwdcInfo.isDirectory()) {
      await sweepWwdc(wwdcDir, cutoffMs, result);
    }
  }
  try {
    await sweepProjectReports(env, cutoffMs, result);
  } catch (error) {
    logger.warn(`cache sweep: cannot sweep the project reports (${describeError(error)})`);
  }
  return result;
}
