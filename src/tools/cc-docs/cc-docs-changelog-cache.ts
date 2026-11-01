/**
 * TRDD-WVPL9C17 increment 4 — per-version changelog cache with a conditional fetch.
 *
 * Owns the cache directory, the manifest, the `ver_X_Y_Z.md` files and the 200/304 handling; nothing else touches the disk.
 * Design and reasons: design/tasks/WVPL9C17-inc4-work-order.md.
 *
 * Rules that look arbitrary but are not:
 * - Directive 3: the newest CC_CHANGELOG_CACHE_KEEP_FRESH versions are never written to disk and never served from memory.
 *   A 304 has no body, so a request that selects any of them is sent unconditionally and parsed from the 200 body.
 * - One page request per call, always. A 304 never triggers a second (re-download) request.
 * - Bad cache state found BEFORE the request is a cold start (one unconditional request, cache rewritten, one log line);
 *   any failure AFTER the request fails fast with an AppError. Cached text is never served after a failed fetch.
 * - Candidates come only from the manifest's version list, never from a directory listing (stale files and `.tmp-*` leftovers are never read).
 */

import { createHash, randomBytes } from 'node:crypto';
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { AppError, ErrorType } from '../../types/error.js';
import {
  CC_CHANGELOG_CACHE_DIR_ENV,
  CC_CHANGELOG_CACHE_DIR_NAME,
  CC_CHANGELOG_CACHE_KEEP_FRESH,
  CC_DOCS_CHANGELOG_URL,
} from '../../utils/constants.js';
import { logger } from '../../utils/logger.js';
import { newestVersions, select, splitChangelog, VERSION_ARG, versionScopeOf, type ChangelogBlock, type ChangelogRequest } from './cc-docs-changelog.js';
import { fetchChangelogPage, type CcDocsReadOptions } from './cc-docs-direct-read.js';
import { validateCcDocsUrl } from './live-index.js';

export interface ChangelogCacheOptions extends CcDocsReadOptions {
  /** Test seam: replaces the platform cache directory. */
  cacheDir?: string;
}

export interface LoadedChangelog {
  blocks: ChangelogBlock[];
  total: number;
  newestOnPage: string;
  /** Visible warnings the caller must add to its output (a failed cache refresh on the 200 path). */
  warnings: string[];
}

interface ManifestEntry {
  version: string;
  dateLine: string;
  sha256: string;
}

interface Manifest {
  /** The Last-Modified header of the last 200, verbatim; null forces unconditional requests. */
  lastModified: string | null;
  bodySha256: string;
  /** ALL versions on the page, newest first. Holds no block text (directive 3). */
  versions: ManifestEntry[];
}

const MANIFEST_FILE = 'manifest.json';

const sha256 = (text: string): string => createHash('sha256').update(text, 'utf8').digest('hex');

/** E6: macOS ~/Library/Caches, else $XDG_CACHE_HOME, else ~/.cache. The option wins, then the env override. */
export function resolveChangelogCacheDir(override?: string): string {
  if (override !== undefined) {
    return override;
  }
  const fromEnv = process.env[CC_CHANGELOG_CACHE_DIR_ENV];
  if (fromEnv !== undefined && fromEnv !== '') {
    return fromEnv;
  }
  let root: string;
  if (process.platform === 'darwin') {
    root = path.join(os.homedir(), 'Library', 'Caches');
  } else {
    const xdg = process.env.XDG_CACHE_HOME;
    root = xdg !== undefined && xdg !== '' ? xdg : path.join(os.homedir(), '.cache');
  }
  return path.join(root, 'apple-docs-mcp', CC_CHANGELOG_CACHE_DIR_NAME);
}

/** 2.1.308 -> ver_2_1_308.md (directive 2). */
export function blockFileName(version: string): string {
  return `ver_${version.replaceAll('.', '_')}.md`;
}

function cacheError(message: string, error: unknown): AppError {
  return new AppError({
    type: ErrorType.CACHE_ERROR,
    message: `${message}: ${error instanceof Error ? error.message : String(error)}`,
    originalError: error instanceof Error ? error : undefined,
    suggestions: ['The changelog cache directory holds only regenerable files; it can be deleted and is rebuilt on the next call.'],
  });
}

const isEnoent = (error: unknown): boolean => (error as NodeJS.ErrnoException | undefined)?.code === 'ENOENT';

/** Manifest, or the reason it cannot be used (absent, unreadable, unparsable, wrong shape). */
function parseManifest(raw: string): Manifest | string {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch (error) {
    return `manifest does not parse (${error instanceof Error ? error.message : String(error)})`;
  }
  const m = value as Partial<Manifest> | null;
  if (
    typeof m !== 'object' ||
    m === null ||
    (m.lastModified !== null && typeof m.lastModified !== 'string') ||
    typeof m.bodySha256 !== 'string' ||
    !Array.isArray(m.versions) ||
    m.versions.length === 0
  ) {
    return 'manifest has the wrong shape';
  }
  for (const e of m.versions as unknown[]) {
    const entry = e as Partial<ManifestEntry> | null;
    // WHY VERSION_ARG: splitChangelog (cc-docs-changelog.ts) already rejects any page version that is not exactly X.Y.Z, so every cached version is 3-part and the manifest check uses the very same grammar.
    if (typeof entry !== 'object' || entry === null || typeof entry.version !== 'string' || !VERSION_ARG.test(entry.version) || typeof entry.dateLine !== 'string' || typeof entry.sha256 !== 'string') {
      return 'manifest has a malformed version entry';
    }
  }
  return m as Manifest;
}

async function readManifest(dir: string): Promise<{ manifest: Manifest | null; badReason: string | null }> {
  let raw: string;
  try {
    raw = await readFile(path.join(dir, MANIFEST_FILE), 'utf8');
  } catch (error) {
    if (isEnoent(error)) {
      return { manifest: null, badReason: null };
    }
    return { manifest: null, badReason: `manifest is unreadable (${error instanceof Error ? error.message : String(error)})` };
  }
  const parsed = parseManifest(raw);
  return typeof parsed === 'string' ? { manifest: null, badReason: parsed } : { manifest: parsed, badReason: null };
}

/** A block with no text, standing for a version listed in the manifest. */
function stubOf(entry: ManifestEntry): ChangelogBlock {
  const [major, minor, patch] = entry.version.split('.').map(Number);
  return { version: entry.version, major, minor, patch, dateLine: entry.dateLine, text: '' };
}

/**
 * trustManifest: whether the old manifest's block hashes may be used to skip rewriting unchanged files. False after a cold
 * start, because a cold start means the files were found missing, unreadable or not matching the manifest.
 */
type Plan = { conditional: false; trustManifest: boolean } | { conditional: true; stubs: ChangelogBlock[]; texts: Map<string, string> };

function coldStart(reason: string): Plan {
  // WHY one log line and no throw: a corrupt or incomplete cache is regenerable state, not a failure of this call.
  logger.warn(`changelog cache: ${reason}; cold start (one unconditional request, cache rewritten, nothing cached is served)`);
  return { conditional: false, trustManifest: false };
}

/**
 * Decide the request before sending it. Conditional only when the manifest has a Last-Modified, the plan succeeds on the
 * manifest's version list, selects none of the newest 4, and every planned file exists with the manifest's sha256.
 */
async function planRequest(dir: string, manifest: Manifest, selection: ChangelogRequest): Promise<Plan> {
  if (manifest.lastModified === null) {
    return coldStart('manifest has no Last-Modified');
  }
  const stubs = manifest.versions.map(stubOf);
  let planned: ChangelogBlock[];
  try {
    // WHY the version scope only: the stubs have no text, and the tag and category filters read text; they run after loading, never in the plan.
    planned = select(stubs, versionScopeOf(selection));
  } catch (error) {
    if (!(error instanceof AppError)) {
      throw error;
    }
    // WHY not raised: the manifest may be stale (a new release). The real select() on the fresh body raises the same error if it is genuine.
    return { conditional: false, trustManifest: true };
  }
  // WHY highest semver, not page order: E6 defines the newest 4 by version, and the writer uses the same helper.
  const fresh = newestVersions(stubs, CC_CHANGELOG_CACHE_KEEP_FRESH);
  if (planned.some(b => fresh.has(b.version))) {
    return { conditional: false, trustManifest: true };
  }
  const texts = new Map<string, string>();
  for (const b of planned) {
    const file = path.join(dir, blockFileName(b.version));
    let text: string;
    try {
      text = await readFile(file, 'utf8');
    } catch (error) {
      return coldStart(`${file} cannot be read (${error instanceof Error ? error.message : String(error)})`);
    }
    const expected = manifest.versions.find(v => v.version === b.version)?.sha256;
    if (sha256(text) !== expected) {
      return coldStart(`${file} does not match the manifest sha256`);
    }
    texts.set(b.version, text);
  }
  return { conditional: true, stubs, texts };
}

/** WHY tmp + rename in the same directory: a crash leaves either the old file or the new one, never a torn file; the random suffix keeps two processes' temp files apart. */
async function atomicWrite(file: string, content: string): Promise<void> {
  const tmp = `${file}.tmp-${process.pid}-${randomBytes(4).toString('hex')}`;
  try {
    await writeFile(tmp, content, 'utf8');
    await rename(tmp, file);
  } catch (error) {
    try {
      await unlink(tmp);
    } catch {
      // intentionally swallowed: a failed cleanup must never replace the write error being thrown.
    }
    throw cacheError(`Cannot write changelog cache file ${file}`, error);
  }
}

async function refreshCache(dir: string, old: Manifest | null, trustOld: boolean, blocks: ChangelogBlock[], bodyText: string, lastModified: string | null): Promise<void> {
  try {
    await mkdir(dir, { recursive: true });
  } catch (error) {
    throw cacheError(`Cannot create the changelog cache directory ${dir}`, error);
  }
  // Directive 3: no file for the newest 4. A file left from when a version was older is not deleted and never read (the plan excludes the newest 4).
  const entries: ManifestEntry[] = blocks.map(b => ({ version: b.version, dateLine: b.dateLine, sha256: sha256(b.text) }));
  const fresh = newestVersions(blocks, CC_CHANGELOG_CACHE_KEEP_FRESH);
  // WHY the old manifest's hashes decide which writes to skip (no per-call reads of every file): a version whose hash is unchanged
  // and that was already outside the OLD newest 4 has its file on disk. A version that only just left the newest 4 has no file yet,
  // although the old manifest lists its hash, so it is written. Not trusted after a cold start (files were found missing or wrong).
  const oldHashes = trustOld && old !== null ? new Map(old.versions.map(v => [v.version, v.sha256])) : null;
  const oldFresh = old === null ? new Set<string>() : newestVersions(old.versions.map(stubOf), CC_CHANGELOG_CACHE_KEEP_FRESH);
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    if (fresh.has(b.version)) {
      continue;
    }
    const file = path.join(dir, blockFileName(b.version));
    if (oldHashes !== null) {
      if (oldHashes.get(b.version) !== entries[i].sha256 || oldFresh.has(b.version)) {
        await atomicWrite(file, b.text);
      }
      continue;
    }
    let existing: string | null = null;
    try {
      existing = await readFile(file, 'utf8');
    } catch (error) {
      if (!isEnoent(error)) {
        throw cacheError(`Cannot read changelog cache file ${file}`, error);
      }
    }
    if (existing === null || sha256(existing) !== entries[i].sha256) {
      await atomicWrite(file, b.text);
    }
  }
  const bodySha256 = sha256(bodyText);
  let storedLastModified = lastModified;
  if (old !== null && old.lastModified !== null && old.lastModified === lastModified && old.bodySha256 !== bodySha256) {
    // WHY lastModified becomes null: the page changed but its Last-Modified did not advance, so a later conditional request
    // would get a 304 and serve blocks that may be stale. Null forces unconditional requests until a 200 stores a header again.
    storedLastModified = null;
    logger.warn(
      `changelog body changed but Last-Modified did not advance (${lastModified}; body sha256 ${old.bodySha256} -> ${bodySha256}); conditional fetches disabled until the next full download. Cache directory: ${dir}`,
    );
  }
  // WHY no rewrite when identical: an unchanged page re-downloaded (a newest-4 request is always unconditional) must not touch the disk.
  if (old !== null && old.lastModified === storedLastModified && old.bodySha256 === bodySha256 && JSON.stringify(old.versions) === JSON.stringify(entries)) {
    return;
  }
  const manifest: Manifest = { lastModified: storedLastModified, bodySha256, versions: entries };
  // WHY the manifest is written after the block files: a crash before this rename leaves the old manifest, so the next call
  // sees stale hashes or missing files, cold-starts and downloads again; a manifest that is newer than its files is never visible.
  await atomicWrite(path.join(dir, MANIFEST_FILE), `${JSON.stringify(manifest, null, 2)}\n`);
}

function parseCachedBlock(file: string, version: string, text: string): ChangelogBlock {
  const { blocks } = splitChangelog(text);
  if (blocks.length !== 1 || blocks[0].version !== version) {
    throw new AppError({
      type: ErrorType.PARSE_ERROR,
      message: `Changelog cache file ${file} does not hold exactly the block of ${version}.`,
      suggestions: ['Delete the cc-changelog cache directory; it is rebuilt on the next call.'],
    });
  }
  return blocks[0];
}

/**
 * The blocks of the changelog page for `selection`. Exactly like splitChangelog().blocks, except that after a 304 the
 * blocks outside the selection are stubs with empty text (version, numbers and dateLine from the manifest).
 */
export async function loadChangelogBlocks(selection: ChangelogRequest, options: ChangelogCacheOptions = {}): Promise<LoadedChangelog> {
  const canonical = validateCcDocsUrl(CC_DOCS_CHANGELOG_URL);
  const dir = resolveChangelogCacheDir(options.cacheDir);
  const { manifest, badReason } = await readManifest(dir);
  let plan: Plan = { conditional: false, trustManifest: true };
  if (badReason !== null) {
    plan = coldStart(badReason);
  } else if (manifest !== null) {
    plan = await planRequest(dir, manifest, selection);
  }

  // ONE page request per call, conditional or not.
  const fetched = await fetchChangelogPage(canonical, {
    fetchImpl: options.fetchImpl,
    signal: options.signal,
    deadlineMs: options.deadlineMs,
    ifModifiedSince: plan.conditional && manifest !== null ? (manifest.lastModified ?? undefined) : undefined,
  });

  if (fetched.notModified) {
    if (!plan.conditional) {
      throw new AppError({
        type: ErrorType.NETWORK_ERROR,
        message: `The changelog page answered 304 to an unconditional request for ${canonical}.`,
        suggestions: ['Retry the request; no cached or stale fallback is used.'],
      });
    }
    // The 304 proves the page is unchanged since the last 200, so the manifest's version list is the fresh list.
    const blocks = plan.stubs.map(stub => {
      const text = plan.texts.get(stub.version);
      return text === undefined ? stub : parseCachedBlock(path.join(dir, blockFileName(stub.version)), stub.version, text);
    });
    return { blocks, total: blocks.length, newestOnPage: blocks[0].version, warnings: [] };
  }

  if (fetched.resolved === null) {
    throw new AppError({ type: ErrorType.UNKNOWN, message: 'Changelog cache: a 200 response carried no page body (internal invariant).' });
  }
  const { blocks } = splitChangelog(fetched.resolved.text);
  // WHY a cache failure does not fail the 200 path: the fresh body is already in hand and correct, so the answer is complete;
  // the failure is logged and shown to the caller. Only AppError (the cache's own write/read errors) is absorbed. The 304 path
  // stays fail-fast: there the cache IS the data source.
  const warnings: string[] = [];
  try {
    await refreshCache(dir, manifest, plan.conditional || plan.trustManifest, blocks, fetched.resolved.text, fetched.lastModified);
  } catch (error) {
    if (!(error instanceof AppError)) {
      throw error;
    }
    logger.error(`changelog cache refresh failed: ${error.message}`, error);
    warnings.push(`Warning: the changelog cache could not be updated (${error.message}); this answer comes from the freshly downloaded page, but the next call downloads the page again.`);
  }
  return { blocks, total: blocks.length, newestOnPage: blocks[0].version, warnings };
}

/** WHY: a stub reaching the output would be a silent wrong answer (an empty block), so it is an internal error. */
export function assertSelectedHaveText(selected: ChangelogBlock[]): void {
  const stub = selected.find(b => b.text === '');
  if (stub !== undefined) {
    throw new AppError({
      type: ErrorType.UNKNOWN,
      message: `Changelog cache: internal invariant: the selected block ${stub.version} has no text (a manifest stub reached the output).`,
    });
  }
}