/**
 * TRDD-JCCVRHSP increment 1 — the extended Claude Code changelog (Piebald-AI/real-claude-code-changelog, CC BY 4.0).
 *
 * The README holds one `### X.Y.Z <diamonds>` block per release; 30 of them are cut short and end with an
 * `[All N changes in X.Y.Z](releases/X.Y.Z.md)` link whose file holds the full list. This module splits the README,
 * parses the release files, and loads both through a cache of its own (never the official changelog cache).
 *
 * Rules that look arbitrary but are not:
 * - Every format surprise is a PARSE_ERROR, never a skipped block: a silently dropped block is a silently wrong changelog.
 * - The README and every release file are cached with their ETag / Last-Modified and revalidated on each use (a 304 keeps the cached copy). Release files are NOT immutable: Piebald rates entries by completeness (◆◆◇◇ = most) and can revise a release file later.
 * - A 304 has no body, so the cached body IS the data on that path; a cached body that does not match its manifest hash is never served.
 * - Everything fetched is untrusted text: file names and URLs are built only from regex-validated X.Y.Z versions.
 */

import { createHash, randomBytes } from 'node:crypto';
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { AppError, ErrorType } from '../../types/error.js';
import { readBoundedText } from '../../utils/bounded-body.js';
import {
  CC_EXTENDED_CHANGELOG_CACHE_DIR_ENV,
  CC_EXTENDED_CHANGELOG_CACHE_DIR_NAME,
  CC_EXTENDED_CHANGELOG_README_URL,
  CC_EXTENDED_CHANGELOG_RELEASES_BASE_URL,
  WIDE_RECALL_CONFIG,
} from '../../utils/constants.js';
import { logger } from '../../utils/logger.js';
import { VERSION_ARG } from './cc-docs-changelog.js';
import { resolveChangelogCacheDir } from './cc-docs-changelog-cache.js';

export type ExtendedCompleteness = 'complete' | 'complete-assumptions' | 'most' | 'highlights';

export interface ExtendedChangelogBlock {
  version: string;
  major: number;
  minor: number;
  patch: number;
  completeness: ExtendedCompleteness;
  /** The block as the README has it (heading line included), or the heading line plus the full release body once expanded. */
  text: string;
}

export interface ExtendedChangelogOptions {
  /** Versions whose cut-short block is replaced by its full release file. Required: no version means no release file is fetched. */
  expandVersions: readonly string[];
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
  deadlineMs?: number;
  /** Test seam: replaces the platform cache directory. */
  cacheDir?: string;
}

const COMPLETENESS_BY_DIAMONDS: Readonly<Record<string, ExtendedCompleteness>> = {
  '◆◆◆◆': 'complete',
  '◆◆◆◇': 'complete-assumptions',
  '◆◆◇◇': 'most',
  '◆◇◇◇': 'highlights',
};

const README_START_LINE = '# Changelog';
const BLOCK_HEADING = /^### (\d+)\.(\d+)\.(\d+) ([◆◇]{4})$/;
// Anything that starts like a version block heading; whatever of this shape does not match BLOCK_HEADING exactly is a format change.
const BLOCK_HEADING_SHAPED = /^### \d/;
const TRUNCATION_LINK_START = '[All ';
const TRUNCATION_LINK = /^\[All [\d,]+ changes in (\d+\.\d+\.\d+)\]\(releases\/(\d+\.\d+\.\d+)\.md\)$/;
const RELEASE_HEADING = /^# (\d+\.\d+\.\d+) ([◆◇]{4})$/;
const BACK_LINK = '[Back to the changelog](../README.md#changelog)';
const SEPARATOR_LINE = '---';

const MAX_RESPONSE_BYTES = 4 * 1024 * 1024;
const README_FILE = 'README.md';
const MANIFEST_FILE = 'manifest.json';

function parseError(message: string): AppError {
  return new AppError({
    type: ErrorType.PARSE_ERROR,
    message,
    suggestions: ['The extended changelog format may have changed; report it. The source is https://github.com/Piebald-AI/real-claude-code-changelog.'],
  });
}

function completenessOf(diamonds: string, where: string): ExtendedCompleteness {
  const completeness = COMPLETENESS_BY_DIAMONDS[diamonds];
  // WHY: [◆◇]{4} admits 16 patterns but only 4 are defined; a fifth pattern would otherwise be shown with a guessed meaning.
  if (completeness === undefined) {
    throw parseError(`The extended changelog has an unknown completeness marker ${diamonds} at ${where}; only ◆◆◆◆, ◆◆◆◇, ◆◆◇◇ and ◆◇◇◇ are defined.`);
  }
  return completeness;
}

/** WHY: the README ends every block with a `---` separator and blank lines; they belong to the layout, not to the block. */
function trimBlockLines(lines: string[]): string {
  let end = lines.length;
  while (end > 0 && (lines[end - 1].trim() === '' || lines[end - 1] === SEPARATOR_LINE)) {
    end--;
  }
  return lines.slice(0, end).join('\n');
}

export function splitExtendedChangelog(readme: string): ExtendedChangelogBlock[] {
  // WHY CRLF normalised once: block text must never carry "\r" (same rule as the official splitChangelog).
  const lines = readme.replace(/\r\n/g, '\n').split('\n');
  const start = lines.indexOf(README_START_LINE);
  // WHY: the intro above the changelog quotes version-like text; without the anchor line the split could not tell it from a block.
  if (start === -1) {
    throw parseError(`The extended changelog README has no "${README_START_LINE}" line; the README format may have changed.`);
  }
  const blocks: ExtendedChangelogBlock[] = [];
  let current: { header: Omit<ExtendedChangelogBlock, 'text'>; lines: string[] } | undefined;
  const close = (): void => {
    if (current !== undefined) {
      blocks.push({ ...current.header, text: trimBlockLines(current.lines) });
    }
  };
  for (let n = start + 1; n < lines.length; n++) {
    const line = lines[n];
    if (BLOCK_HEADING_SHAPED.test(line)) {
      const match = BLOCK_HEADING.exec(line);
      // WHY fail fast on a shaped heading that does not match: skipping it would glue its text onto the previous block under the wrong version.
      if (match === null) {
        throw parseError(`The extended changelog has a version heading that does not match "### X.Y.Z <◆◆◆◆>" exactly, at line ${n + 1}: ${JSON.stringify(line)}; the heading format changed.`);
      }
      close();
      current = {
        header: {
          version: `${match[1]}.${match[2]}.${match[3]}`,
          major: Number(match[1]),
          minor: Number(match[2]),
          patch: Number(match[3]),
          completeness: completenessOf(match[4], `line ${n + 1}`),
        },
        lines: [line],
      };
    } else if (current !== undefined) {
      current.lines.push(line);
    }
  }
  close();
  if (blocks.length === 0) {
    throw parseError('The extended changelog README has no version blocks (no line of the form "### X.Y.Z <◆◆◆◆>") after the changelog heading; the README format may have changed.');
  }
  // Duplicates are checked before order, as splitChangelog does, so a repeated version reports as a repeat.
  const seen = new Set<string>();
  for (const block of blocks) {
    // WHY: two blocks of one version would make a lookup by version return whichever came first.
    if (seen.has(block.version)) {
      throw parseError(`The extended changelog lists version ${block.version} more than once; the README format may have changed.`);
    }
    seen.add(block.version);
  }
  for (let i = 1; i < blocks.length; i++) {
    const a = blocks[i - 1];
    const b = blocks[i];
    // WHY: a "latest N" selection takes the first N blocks, so a wrong order would make it silently wrong.
    if (a.major < b.major || (a.major === b.major && (a.minor < b.minor || (a.minor === b.minor && a.patch < b.patch)))) {
      throw parseError(`The extended changelog is not in strictly descending version order: ${a.version} is followed by ${b.version}.`);
    }
  }
  return blocks;
}

/** The version a cut-short block links to (`[All N changes in X.Y.Z](releases/X.Y.Z.md)` as its final line), or null for a complete block. */
export function truncationLinkOf(block: ExtendedChangelogBlock): string | null {
  const lines = block.text.split('\n');
  const last = lines[lines.length - 1];
  if (!last.startsWith(TRUNCATION_LINK_START)) {
    return null;
  }
  const match = TRUNCATION_LINK.exec(last);
  // WHY: a final line that starts like the link but does not parse would leave a cut-short block shown as if it were complete.
  if (match === null) {
    throw parseError(`The extended changelog block ${block.version} ends with a line that looks like a truncation link but does not match "[All N changes in X.Y.Z](releases/X.Y.Z.md)": ${JSON.stringify(last)}.`);
  }
  // WHY: the file name is taken from the validated version; two disagreeing versions mean the link cannot be trusted to name this block's file.
  if (match[1] !== match[2]) {
    throw parseError(`The extended changelog block ${block.version} has a truncation link whose text names ${match[1]} but whose file is releases/${match[2]}.md.`);
  }
  if (match[1] !== block.version) {
    throw parseError(`The extended changelog block ${block.version} has a truncation link to ${match[1]}, another version.`);
  }
  return match[1];
}

/** The body of releases/<version>.md: the text after its `# X.Y.Z <diamonds>` heading and its back-link line. */
export function parseReleaseFile(text: string, version: string): string {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const heading = RELEASE_HEADING.exec(lines[0]);
  // WHY: a file under releases/<version>.md whose heading names another version is a mislabelled or moved file; it must not be shown as <version>.
  if (heading === null || heading[1] !== version) {
    throw parseError(`The extended changelog release file for ${version} does not start with "# ${version} <◆◆◆◆>": ${JSON.stringify(lines[0])}.`);
  }
  completenessOf(heading[2], `the heading of the release file for ${version}`);
  let i = 1;
  while (i < lines.length && lines[i].trim() === '') {
    i++;
  }
  // WHY: the back-link is the one line this parser removes besides the heading; if it is absent or elsewhere the layout changed and removing "something" would be a guess.
  if (lines[i] !== BACK_LINK) {
    throw parseError(`The extended changelog release file for ${version} has no "${BACK_LINK}" line after its heading.`);
  }
  const body = lines.slice(i + 1).join('\n').trim();
  // WHY: a release file with no body would replace a README block with a bare heading and look like an empty release.
  if (body === '') {
    throw parseError(`The extended changelog release file for ${version} has no body after its heading.`);
  }
  return body;
}

/** E6, as the official changelog cache: the option wins, then the env override, then the platform cache root. */
export function resolveExtendedChangelogCacheDir(override?: string): string {
  if (override !== undefined) {
    return override;
  }
  const fromEnv = process.env[CC_EXTENDED_CHANGELOG_CACHE_DIR_ENV];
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
  return path.join(root, 'apple-docs-mcp', CC_EXTENDED_CHANGELOG_CACHE_DIR_NAME);
}

const sha256 = (text: string): string => createHash('sha256').update(text, 'utf8').digest('hex');
const isEnoent = (error: unknown): boolean => (error as NodeJS.ErrnoException | undefined)?.code === 'ENOENT';
const describe = (error: unknown): string => (error instanceof Error ? error.message : String(error));

function cacheError(message: string, error: unknown): AppError {
  return new AppError({
    type: ErrorType.CACHE_ERROR,
    message: `${message}: ${describe(error)}`,
    originalError: error instanceof Error ? error : undefined,
    suggestions: ['The extended changelog cache directory holds only regenerable files; it can be deleted and is rebuilt on the next call.'],
  });
}

/** WHY tmp + rename in the same directory: a crash leaves either the old file or the new one, never a torn file. Same pattern as the official changelog cache (cc-docs-changelog-cache.ts, not exported there). */
async function atomicWrite(file: string, content: string): Promise<void> {
  const tmp = `${file}.tmp-${process.pid}-${randomBytes(4).toString('hex')}`;
  try {
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(tmp, content, 'utf8');
    await rename(tmp, file);
  } catch (error) {
    try {
      await unlink(tmp);
    } catch {
      // intentionally swallowed: a failed cleanup must never replace the write error being thrown.
    }
    throw cacheError(`Cannot write extended changelog cache file ${file}`, error);
  }
}

interface Validators {
  etag: string | null;
  lastModified: string | null;
}

interface CacheEntry extends Validators {
  sha256: string;
}

interface Manifest {
  readme: CacheEntry | undefined;
  /** Keyed by X.Y.Z version. */
  releases: Record<string, CacheEntry>;
}

type RawFetch = { notModified: true } | { notModified: false; text: string; validators: Validators };

async function fetchRaw(url: string, validators: Validators | null, fetchImpl: typeof fetch, signal: AbortSignal): Promise<RawFetch> {
  const parsed = new URL(url);
  // WHY: the only hosts this module may talk to is the raw-content host of the one repository; the URLs come from constants plus validated versions, and this guards a future caller.
  if (parsed.protocol !== 'https:' || parsed.hostname !== 'raw.githubusercontent.com') {
    throw new AppError({ type: ErrorType.INVALID_INPUT, message: `Extended changelog URL is not an https raw.githubusercontent.com URL: ${url}` });
  }
  const headers: Record<string, string> = { 'Cache-Control': 'no-cache' };
  let conditional = false;
  if (validators?.etag !== null && validators?.etag !== undefined) {
    headers['If-None-Match'] = validators.etag;
    conditional = true;
  }
  if (validators?.lastModified !== null && validators?.lastModified !== undefined) {
    headers['If-Modified-Since'] = validators.lastModified;
    conditional = true;
  }
  let response: Response;
  try {
    response = await fetchImpl(url, { headers, redirect: 'follow', signal });
  } catch (error) {
    throw new AppError({
      type: ErrorType.NETWORK_ERROR,
      message: `Extended changelog fetch failed for ${url}: ${describe(error)}`,
      suggestions: ['Retry the request; no cached or stale fallback is used.'],
    });
  }
  // WHY the 304 check precedes !response.ok: a 304 has no body and is not "ok". It is valid only as the answer to a conditional request.
  if (response.status === 304) {
    if (!conditional) {
      throw new AppError({
        type: ErrorType.NETWORK_ERROR,
        message: `The extended changelog answered 304 to an unconditional request for ${url}.`,
        suggestions: ['Retry the request; no cached or stale fallback is used.'],
      });
    }
    return { notModified: true };
  }
  if (!response.ok) {
    throw new AppError({
      type: response.status === 404 ? ErrorType.NOT_FOUND : ErrorType.NETWORK_ERROR,
      message: `Extended changelog request failed with HTTP ${response.status} for ${url}`,
      suggestions: ['Retry the request; no cached or stale fallback is used.'],
    });
  }
  const finalUrl = new URL(response.url || url);
  if (finalUrl.protocol !== 'https:' || finalUrl.hostname !== parsed.hostname) {
    throw new AppError({ type: ErrorType.NETWORK_ERROR, message: `Extended changelog response for ${url} came from ${finalUrl.href}, not ${parsed.hostname}.` });
  }
  const contentType = response.headers.get('Content-Type');
  if (contentType === null || !contentType.split(';')[0].trim().toLowerCase().startsWith('text/')) {
    throw new AppError({ type: ErrorType.NETWORK_ERROR, message: `Extended changelog response has a non-text MIME type (${contentType ?? 'none'}) for ${url}` });
  }
  const declared = Number(response.headers.get('Content-Length'));
  if (Number.isFinite(declared) && declared > MAX_RESPONSE_BYTES) {
    throw new AppError({ type: ErrorType.NETWORK_ERROR, message: `Extended changelog response exceeds the ${MAX_RESPONSE_BYTES} byte limit (Content-Length: ${declared}) for ${url}` });
  }
  const tooLarge = `Extended changelog response exceeds the ${MAX_RESPONSE_BYTES} byte limit (more than ${MAX_RESPONSE_BYTES} bytes received) for ${url}`;
  const text = response.body === null || response.body === undefined ? await response.text() : await readBoundedText(response.body, MAX_RESPONSE_BYTES, tooLarge);
  if (Buffer.byteLength(text, 'utf8') > MAX_RESPONSE_BYTES) {
    throw new AppError({ type: ErrorType.NETWORK_ERROR, message: tooLarge });
  }
  return { notModified: false, text, validators: { etag: response.headers.get('ETag'), lastModified: response.headers.get('Last-Modified') } };
}

const releaseFileName = (version: string): string => `release_${version.replaceAll('.', '_')}.md`;

function isEntry(value: unknown): value is CacheEntry {
  const e = value as Partial<CacheEntry> | null;
  return (
    typeof e === 'object' &&
    e !== null &&
    typeof e.sha256 === 'string' &&
    (e.etag === null || typeof e.etag === 'string') &&
    (e.lastModified === null || typeof e.lastModified === 'string')
  );
}

/** The manifest, or an empty one (absent, or bad state: every file is then fetched unconditionally, and a bad one is logged). */
async function readManifest(dir: string): Promise<Manifest> {
  let raw: string;
  try {
    raw = await readFile(path.join(dir, MANIFEST_FILE), 'utf8');
  } catch (error) {
    if (!isEnoent(error)) {
      logger.warn(`extended changelog cache: manifest is unreadable (${describe(error)}); downloading again. Cache directory: ${dir}`);
    }
    return { readme: undefined, releases: {} };
  }
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch (error) {
    logger.warn(`extended changelog cache: manifest does not parse (${describe(error)}); downloading again. Cache directory: ${dir}`);
    return { readme: undefined, releases: {} };
  }
  const m = value as { readme?: unknown; releases?: unknown } | null;
  const releases = m?.releases;
  if (
    typeof m !== 'object' ||
    m === null ||
    (m.readme !== undefined && !isEntry(m.readme)) ||
    typeof releases !== 'object' ||
    releases === null ||
    !Object.entries(releases).every(([version, entry]) => VERSION_ARG.test(version) && isEntry(entry))
  ) {
    logger.warn(`extended changelog cache: manifest has the wrong shape; downloading again. Cache directory: ${dir}`);
    return { readme: undefined, releases: {} };
  }
  return { readme: m.readme, releases: releases as Record<string, CacheEntry> };
}

/**
 * One file of the cache, fetched with revalidation: the cached copy's ETag / Last-Modified go out as If-None-Match / If-Modified-Since,
 * and a 304 keeps the cached copy. WHY release files are revalidated like the README and not treated as immutable: Piebald rates every
 * entry by completeness (◆◆◇◇ = most, not all) and can revise a release file later, so a cached copy can go stale.
 * `validate` runs on a 200 body BEFORE it is written; a cached copy that is missing or does not match its manifest hash is bad state
 * (logged) and the request is unconditional, because a 304 would otherwise serve a body the validators were not issued for.
 */
async function fetchCached(
  url: string,
  file: string,
  entry: CacheEntry | undefined,
  fetchImpl: typeof fetch,
  signal: AbortSignal,
  validate: (text: string) => void,
): Promise<{ text: string; entry: CacheEntry; written: boolean }> {
  let cached: string | null = null;
  if (entry !== undefined) {
    try {
      cached = await readFile(file, 'utf8');
    } catch (error) {
      logger.warn(`extended changelog cache: ${file} is unreadable (${describe(error)}); downloading it again.`);
    }
    if (cached !== null && sha256(cached) !== entry.sha256) {
      logger.warn(`extended changelog cache: ${file} does not match the manifest sha256; downloading it again.`);
      cached = null;
    }
  }
  const fetched = await fetchRaw(url, cached !== null && entry !== undefined ? entry : null, fetchImpl, signal);
  if (fetched.notModified) {
    if (cached === null || entry === undefined) {
      throw new AppError({ type: ErrorType.UNKNOWN, message: `Extended changelog: a 304 arrived for ${url} with no valid cached copy (internal invariant).` });
    }
    return { text: cached, entry, written: false };
  }
  validate(fetched.text);
  await atomicWrite(file, fetched.text);
  return { text: fetched.text, entry: { sha256: sha256(fetched.text), ...fetched.validators }, written: true };
}

async function withDeadline<T>(options: ExtendedChangelogOptions, run: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const deadlineMs = options.deadlineMs ?? WIDE_RECALL_CONFIG.DEADLINE_MS;
  const controller = new AbortController();
  const signal = options.signal ? AbortSignal.any([controller.signal, options.signal]) : controller.signal;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(
        new AppError({
          type: ErrorType.TIMEOUT,
          message: `The extended changelog load exceeded the whole-call deadline (${deadlineMs} ms)`,
          suggestions: ['Retry the call; the deadline bounds the whole load and no partial text is returned.'],
        }),
      );
    }, deadlineMs);
  });
  try {
    return await Promise.race([run(signal), deadline]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Every block of the README, with the cut-short blocks named in `expandVersions` replaced by their heading plus the full
 * release body. Release files are fetched only for those versions, and only when they are not already cached.
 */
export async function loadExtendedChangelog(options: ExtendedChangelogOptions): Promise<ExtendedChangelogBlock[]> {
  const dir = resolveExtendedChangelogCacheDir(options.cacheDir);
  // WHY: the extended cache is separate on purpose; sharing the directory would let either cache's manifest overwrite the other's.
  if (path.resolve(dir) === path.resolve(resolveChangelogCacheDir())) {
    throw new AppError({ type: ErrorType.INVALID_INPUT, message: `The extended changelog cache directory must not be the official changelog cache directory: ${dir}` });
  }
  for (const version of options.expandVersions) {
    // WHY: the version becomes part of a file name and a URL; only the strict grammar may reach them.
    if (!VERSION_ARG.test(version)) {
      throw new AppError({ type: ErrorType.INVALID_INPUT, message: `expandVersions entry is not X.Y.Z: ${JSON.stringify(version)}` });
    }
  }
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  return withDeadline(options, async signal => {
    const manifest = await readManifest(dir);
    // WHY the manifest is written after each file it describes, never before: a crash between them leaves a hash mismatch, which is a cold start for that file, never a torn cache.
    const commit = async (): Promise<void> => atomicWrite(path.join(dir, MANIFEST_FILE), `${JSON.stringify(manifest, null, 2)}\n`);
    // WHY the cache is written only after the body parsed (the validate callback): an unparseable body must never be served later by a 304.
    const readme = await fetchCached(CC_EXTENDED_CHANGELOG_README_URL, path.join(dir, README_FILE), manifest.readme, fetchImpl, signal, text => splitExtendedChangelog(text));
    const blocks = splitExtendedChangelog(readme.text);
    if (readme.written) {
      manifest.readme = readme.entry;
      await commit();
    }
    const byVersion = new Map(blocks.map(block => [block.version, block]));
    const expanded = new Map<string, string>();
    for (const version of options.expandVersions) {
      const block = byVersion.get(version);
      if (block === undefined) {
        throw new AppError({ type: ErrorType.INVALID_INPUT, message: `Version ${version} is not in the extended changelog.`, suggestions: [`The extended changelog lists ${blocks.length} versions, ${blocks[0].version} down to ${blocks[blocks.length - 1].version}.`] });
      }
      // A block with no truncation link is already complete; there is no release file to fetch.
      if (truncationLinkOf(block) === null) {
        continue;
      }
      const release = await fetchCached(`${CC_EXTENDED_CHANGELOG_RELEASES_BASE_URL}${version}.md`, path.join(dir, releaseFileName(version)), manifest.releases[version], fetchImpl, signal, text =>
        parseReleaseFile(text, version),
      );
      if (release.written) {
        manifest.releases[version] = release.entry;
        await commit();
      }
      expanded.set(version, `${block.text.split('\n')[0]}\n\n${parseReleaseFile(release.text, version)}`);
    }
    return blocks.map(block => {
      const full = expanded.get(block.version);
      return full === undefined ? block : { ...block, text: full };
    });
  });
}
