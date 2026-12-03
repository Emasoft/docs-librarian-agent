// The misspelling below sits inside the user's verbatim quote; quotes are never corrected.
// cspell:ignore comfusing
/**
 * One-time removal of the cache folders earlier versions of this server created.
 *
 * WHY (user order 2026-12-03, verbatim): "existing setups must be migrated or cleaned up automatically by some script. do not keep
 * useless legacy env vars around, it is comfusing." The caches are regenerable downloads, so the old ones are deleted, not moved;
 * the new root (cache-root.ts) fills again on first use.
 *
 * Safety rules, because this deletes folders:
 * - Only the exact legacy locations listed in legacyCandidates are removed, never a parent folder and never a glob over a parent:
 *   the two scans (tmpdir, plugin data) only match entries by a fixed name prefix and then append a fixed subfolder or take the entry itself.
 * - A path that is a symbolic link is skipped (lstat), so a link can never lead the removal outside the legacy folder.
 * - A legacy path that contains the current cache root (or is the cache root) is skipped.
 * - It never throws: one failing path is logged with logger.warn and the next one is tried.
 * - It runs once: after a run in which every candidate was removed or absent it writes <cache root>/.legacy-cleanup-done; with that
 *   marker present it returns [] at once. When a removal failed it writes no marker (the next start retries) and logs one warning.
 */

import { lstat, mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { resolveCacheRoot } from './cache-root.js';
import { LEGACY_CLEANUP_MARKER_FILE } from './constants.js';
import { logger } from './logger.js';

const LEGACY_DIR_NAME = 'apple-docs-mcp';
const LEGACY_DESIGN_PREFIX = 'apple-docs-mcp-design-';
const LEGACY_PLUGIN_DATA_PREFIX = 'emasoft-apple-documentation-plugin-';
const LEGACY_WWDC_DIR_NAME = 'wwdc-data';

const nonEmpty = (value: string | undefined): value is string => value !== undefined && value !== '';

async function lstatOrNull(target: string): Promise<Awaited<ReturnType<typeof lstat>> | null> {
  try {
    return await lstat(target);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT' || (error as NodeJS.ErrnoException).code === 'ENOTDIR') {
      return null;
    }
    throw error;
  }
}

/** Names in `dir` that start with `prefix`; [] when the folder does not exist or cannot be read. */
async function entriesWithPrefix(dir: string, prefix: string): Promise<string[]> {
  try {
    return (await readdir(dir)).filter((name) => name.startsWith(prefix));
  } catch {
    return [];
  }
}

async function legacyCandidates(env: NodeJS.ProcessEnv, home: string): Promise<string[]> {
  const tmp = nonEmpty(env.TMPDIR) ? env.TMPDIR : os.tmpdir();
  const candidates = [path.join(home, 'Library', 'Caches', LEGACY_DIR_NAME), path.join(home, '.cache', LEGACY_DIR_NAME)];
  if (nonEmpty(env.XDG_CACHE_HOME)) {
    candidates.push(path.join(env.XDG_CACHE_HOME, LEGACY_DIR_NAME));
  }
  candidates.push(path.join(tmp, LEGACY_DIR_NAME));
  for (const name of await entriesWithPrefix(tmp, LEGACY_DESIGN_PREFIX)) {
    candidates.push(path.join(tmp, name));
  }
  if (nonEmpty(env.CLAUDE_PLUGIN_DATA)) {
    candidates.push(path.join(env.CLAUDE_PLUGIN_DATA, LEGACY_WWDC_DIR_NAME));
  }
  const pluginDataParent = path.join(home, '.claude', 'plugins', 'data');
  for (const name of await entriesWithPrefix(pluginDataParent, LEGACY_PLUGIN_DATA_PREFIX)) {
    candidates.push(path.join(pluginDataParent, name, LEGACY_WWDC_DIR_NAME));
  }
  return candidates;
}

/** True when `inner` is `outer` or lies inside it. */
function isInside(outer: string, inner: string): boolean {
  const relative = path.relative(outer, inner);
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

/** Removes the legacy cache folders once; returns the paths it removed (empty when the marker exists or nothing was found). Never throws. */
export async function cleanupLegacyCaches(env: NodeJS.ProcessEnv = process.env, home: string = os.homedir()): Promise<string[]> {
  const removed: string[] = [];
  try {
    const root = resolveCacheRoot(env);
    const marker = path.join(root, LEGACY_CLEANUP_MARKER_FILE);
    if ((await lstatOrNull(marker)) !== null) {
      return [];
    }
    let failed = false;
    for (const candidate of await legacyCandidates(env, home)) {
      try {
        if (isInside(candidate, root)) {
          continue;
        }
        const info = await lstatOrNull(candidate);
        if (info === null || info.isSymbolicLink()) {
          continue;
        }
        await rm(candidate, { recursive: true, force: true });
        removed.push(candidate);
      } catch (error) {
        failed = true;
        logger.warn(`Legacy cache cleanup could not remove ${candidate}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    // WHY no marker after a failed removal: a folder that could not be removed (permissions, a busy file) would otherwise be
    // abandoned for good, because the marker makes every later start skip the cleanup. Without the marker the next start retries.
    if (failed) {
      logger.warn('Legacy cache cleanup did not finish: at least one legacy folder could not be removed, so it will retry on the next start.');
      return removed;
    }
    await mkdir(root, { recursive: true });
    await writeFile(marker, `${new Date().toISOString()}\n${removed.join('\n')}\n`, 'utf8');
  } catch (error) {
    logger.warn(`Legacy cache cleanup failed: ${error instanceof Error ? error.message : String(error)}`);
  }
  return removed;
}
