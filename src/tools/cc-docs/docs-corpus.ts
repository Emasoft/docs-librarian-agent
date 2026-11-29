/**
 * Claude Code docs corpus for the fuzzy pre-filter (TRDD-FG8GXGEF, pipeline step 1 and Part 1b).
 *
 * Joins the live llms.txt index (title, url, summary, topic paths: live-index.ts) with what llms-full.txt (the whole
 * documentation in one 11 MB file) holds for each page: its H2-H4 heading map and its body split into sections
 * (page-sections.ts, the same pipeline that gives direct read its sectionIds). The page ranker (docs-fuzzy-rank.ts) scores
 * a page on what it CONTAINS, not only on its one-line index description (the loading page's summary has no dependency
 * words, but its H3 "Node.js package dependencies" does); the section ranker scores each section on its own text.
 *
 * Rules that look arbitrary but are not:
 * - The raw llms-full.txt (the 200 body) and its Last-Modified header are cached on disk, and every call revalidates with
 *   If-Modified-Since: docs are always read live (a 304 proves the cached text is current). WHY the text itself is cached
 *   and not only a heading map: the section ranker needs the bodies, and a 304 carries none.
 * - Any network or HTTP failure fails the call. A stale cache is never served after a failed request (docs contract).
 * - A cache that is absent, unreadable, has the wrong shape or whose text does not match its recorded sha256 is a cold
 *   start (one unconditional request, cache rewritten); it is regenerable state, not an error.
 * - An index page with no entry in llms-full.txt is kept with headings [] and sections [] and counted in
 *   missingHeadings, never dropped: the ranker still finds it by title, file name and summary.
 */

import { createHash, randomBytes } from 'node:crypto';
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { AppError, ErrorType } from '../../types/error.js';
import {
  CC_DOCS_CORPUS_CACHE_DIR_ENV,
  CC_DOCS_CORPUS_CACHE_DIR_NAME,
  CC_DOCS_FULL_MAX_BYTES,
  CC_DOCS_FULL_URL,
} from '../../utils/constants.js';
import { logger } from '../../utils/logger.js';
import { closesFence, opensFence, type FenceState } from './markdown-blocks.js';
import { CC_DOCS_HOST, fetchLiveIndex, fetchTextWithLimits, type LiveIndex } from './live-index.js';
import { resolvePageSections } from './page-sections.js';

/** One H2, H3 or H4 heading of a page, in document order. */
export interface DocsHeading {
  level: 2 | 3 | 4;
  text: string;
}

export type PageHeadings = DocsHeading[];

/** What llms-full.txt holds for one page: the page body (as the live .md page would give it) and its heading map. */
export interface FullDocsPage {
  body: string;
  headings: PageHeadings;
}

/** One section of a page, as page-sections.ts resolves it. */
export interface DocsSection {
  /** The sectionId direct read accepts. */
  id: string;
  /** The sectionId of the level-2 lead unit this section belongs to; null for the intro, level-2 units and promoted level-3 units. */
  parentId: string | null;
  headingPath: string[];
  level: number;
  body: string;
}

/** One docs page: the index entry joined with its headings and sections. */
export interface DocsCorpusPage {
  /** Canonical llms.txt URL (ends in .md). */
  url: string;
  /** Last path segment without .md (the file name the docs site shows). */
  slug: string;
  title: string;
  summary: string | undefined;
  topicPaths: string[];
  headings: PageHeadings;
  /** The parseFullDocs body of the page (what its sections are cut from); '' for a page missing from llms-full.txt. */
  body: string;
  /** The page's sections in document order; [] for a page missing from llms-full.txt. */
  sections: DocsSection[];
}

/** One section with the page fields the section ranker reads. */
export interface DocsCorpusSection extends DocsSection {
  pageUrl: string;
  pageTitle: string;
  slug: string;
  summary: string | undefined;
  topicPaths: string[];
}

export interface DocsCorpus {
  pages: DocsCorpusPage[];
  /** Index pages with no entry in llms-full.txt (kept, with headings [] and sections []). */
  missingHeadings: number;
  /** The Last-Modified header of llms-full.txt the corpus comes from; null when the server sent none. */
  lastModified: string | null;
}

export interface DocsCorpusOptions {
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
  /** Test seam: replaces the platform cache directory. */
  cacheDir?: string;
  /** The already fetched live index; fetched here when absent. */
  index?: LiveIndex;
}

interface CacheMeta {
  /** Last-Modified of the last 200, verbatim; null forces unconditional requests. */
  lastModified: string | null;
  /** SHA-256 (hex) of the cached text; a text that does not match is a cold start (torn or edited cache). */
  sha256: string;
  /** UTF-8 byte length of the cached text. */
  bytes: number;
}

interface CacheEntry {
  meta: CacheMeta;
  text: string;
}

const TEXT_FILE = 'llms-full.txt';
const META_FILE = 'meta.json';

/** An ATX H2-H4 heading (up to 3 leading spaces); five or more hashes are not matched. */
const HEADING_PATTERN = /^ {0,3}(#{2,4})[ \t]+(.*\S)[ \t]*$/;
const PAGE_SOURCE_PATTERN = /^Source:[ \t]+(\S+)[ \t]*$/;

/**
 * llms-full.txt writes site links root-relative: `](/docs/en/x)` and `](/docs/en/x#anchor)`; the live .md page (which the
 * sectionIds and the read tools are built on) writes them absolute. The prefix is rewritten so a section body is the same
 * text a read of the live page gives. WHY no `.md` is added: the live page is itself inconsistent about `.md` before `#`
 * and `)`, so there is no single form to produce. Other root-relative forms (for example an `href="/docs/`) are left as
 * they are.
 */
const ROOT_RELATIVE_DOCS_LINK = /\]\(\/docs\//g;
const ABSOLUTE_DOCS_LINK = `](https://${CC_DOCS_HOST}/docs/`;

/** The entity llms-full.txt writes where the live page has a line break (10 lines on 2026-11-29). */
const NEWLINE_ENTITY = '&#xA;';

/**
 * The pages of llms-full.txt, keyed by page URL in the llms.txt form (ending in .md).
 * A page starts at a line `# <Title>` immediately followed by `Source: <url without .md>`. Its body is the `# Title` line
 * then every line after the `Source:` line up to the next page start (the live page has no Source line); its H2-H4
 * headings are listed in order. Lines inside fenced code blocks are skipped for page starts and headings (a fenced `## x`
 * is code, not a heading, and a fenced `# x` / `Source:` pair does not split a page), with the same fence rules as the
 * section splitter (markdown-blocks.ts); fenced lines still belong to the body. Fails loudly when no page is found: an
 * empty map is format drift.
 * A URL that appears twice is kept once when both bodies are identical (the real file repeats a few pages) and fails with
 * PARSE_ERROR when they differ: which copy is current cannot be known, and picking the last one silently would hide it.
 * The HTML entity for a newline (NEWLINE_ENTITY) is decoded to a real newline outside fenced blocks, as the live page has a real
 * newline there (feature-availability footnotes otherwise merge into one line); inside a fence it is code text and stays.
 */
export function parseFullDocs(text: string): Map<string, FullDocsPage> {
  const lines = text.split(/\r?\n/);
  const starts: { line: number; url: string; headings: PageHeadings }[] = [];
  // fenced[i]: line i is a fence opener, closer or fenced content; the newline entity is decoded only where this is false.
  const fenced = new Array<boolean>(lines.length).fill(false);
  let fence: FenceState | null = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (fence !== null) {
      fenced[i] = true;
      if (closesFence(line, fence)) {
        fence = null;
      }
      continue;
    }
    const opened = opensFence(line);
    if (opened !== null) {
      fenced[i] = true;
      fence = opened;
      continue;
    }
    if (line.startsWith('# ')) {
      const source = PAGE_SOURCE_PATTERN.exec(lines[i + 1] ?? '');
      if (source !== null) {
        starts.push({ line: i, url: source[1].endsWith('.md') ? source[1] : `${source[1]}.md`, headings: [] });
        continue;
      }
    }
    const heading = HEADING_PATTERN.exec(line);
    if (heading !== null && starts.length > 0) {
      starts[starts.length - 1].headings.push({ level: heading[1].length as 2 | 3 | 4, text: heading[2] });
    }
  }
  if (starts.length === 0) {
    throw new AppError({
      type: ErrorType.PARSE_ERROR,
      message: 'llms-full.txt holds no page (no "# Title" line followed by a "Source: <url>" line).',
      suggestions: ['Retry later; if the failure persists the llms-full.txt format has changed and needs a source update.'],
    });
  }
  const decodedLine = (i: number): string => (fenced[i] ? lines[i] : lines[i].replaceAll(NEWLINE_ENTITY, '\n'));
  const pages = new Map<string, FullDocsPage>();
  starts.forEach((start, k) => {
    const end = k + 1 < starts.length ? starts[k + 1].line : lines.length;
    const bodyLines = [decodedLine(start.line)];
    for (let i = start.line + 2; i < end; i++) {
      bodyLines.push(decodedLine(i));
    }
    const body = bodyLines.join('\n').replace(ROOT_RELATIVE_DOCS_LINK, ABSOLUTE_DOCS_LINK);
    const earlier = pages.get(start.url);
    if (earlier === undefined) {
      pages.set(start.url, { body, headings: start.headings });
    } else if (earlier.body !== body) {
      throw new AppError({
        type: ErrorType.PARSE_ERROR,
        message: `llms-full.txt holds the page ${start.url} twice with different bodies; which copy is current cannot be known.`,
        suggestions: ['Retry later; if the failure persists the llms-full.txt format has changed and needs a source update.'],
      });
    }
  });
  return pages;
}

/** macOS ~/Library/Caches, else $XDG_CACHE_HOME, else ~/.cache (same rule as the changelog caches). The option wins, then the env override. */
export function resolveDocsCorpusCacheDir(override?: string): string {
  if (override !== undefined) {
    return override;
  }
  const fromEnv = process.env[CC_DOCS_CORPUS_CACHE_DIR_ENV];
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
  return path.join(root, 'apple-docs-mcp', CC_DOCS_CORPUS_CACHE_DIR_NAME);
}

const isEnoent = (error: unknown): boolean => (error as NodeJS.ErrnoException | undefined)?.code === 'ENOENT';

/** WHY the same encoding on write and read: the hash and the byte count are of the UTF-8 form that is written to disk. */
const sha256Of = (text: string): string => createHash('sha256').update(text, 'utf8').digest('hex');

const SHA256_HEX = /^[0-9a-f]{64}$/;

/** The meta file, or the reason it cannot be used. */
function parseMeta(raw: string): CacheMeta | string {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch (error) {
    return `cache meta does not parse (${error instanceof Error ? error.message : String(error)})`;
  }
  const m = value as Partial<CacheMeta> | null;
  if (
    typeof m !== 'object' ||
    m === null ||
    (m.lastModified !== null && typeof m.lastModified !== 'string') ||
    typeof m.sha256 !== 'string' ||
    !SHA256_HEX.test(m.sha256) ||
    typeof m.bytes !== 'number' ||
    !Number.isInteger(m.bytes) ||
    m.bytes < 0
  ) {
    return 'cache meta has the wrong shape';
  }
  return m as CacheMeta;
}

/** The cached text with its meta, or null (a cold start) when either is absent, unreadable, malformed or inconsistent. */
async function readCache(dir: string): Promise<CacheEntry | null> {
  let rawMeta: string;
  try {
    rawMeta = await readFile(path.join(dir, META_FILE), 'utf8');
  } catch (error) {
    if (isEnoent(error)) {
      return null;
    }
    logger.warn(`docs corpus cache: unreadable (${error instanceof Error ? error.message : String(error)}); cold start`);
    return null;
  }
  const meta = parseMeta(rawMeta);
  if (typeof meta === 'string') {
    // WHY a log line and no throw: a corrupt cache is regenerable state; the next request is unconditional and rewrites it.
    logger.warn(`docs corpus cache: ${meta}; cold start (one unconditional request, cache rewritten)`);
    return null;
  }
  let text: string;
  try {
    text = await readFile(path.join(dir, TEXT_FILE), 'utf8');
  } catch (error) {
    // A meta without its text is a torn cache (the text is written first), so unlike an absent cache it is worth a log line.
    logger.warn(`docs corpus cache: text unreadable (${error instanceof Error ? error.message : String(error)}); cold start`);
    return null;
  }
  if (sha256Of(text) !== meta.sha256) {
    logger.warn('docs corpus cache: text does not match its recorded sha256; cold start (one unconditional request, cache rewritten)');
    return null;
  }
  return { meta, text };
}

function cacheError(message: string, error: unknown): AppError {
  return new AppError({
    type: ErrorType.CACHE_ERROR,
    message: `${message}: ${error instanceof Error ? error.message : String(error)}`,
    originalError: error instanceof Error ? error : undefined,
    suggestions: ['The docs corpus cache directory holds only regenerable files; it can be deleted and is rebuilt on the next call.'],
  });
}

/** WHY tmp + rename in the same directory: a crash leaves the old file or the new one, never a torn file. */
async function writeFileAtomic(file: string, content: string): Promise<void> {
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
    // WHY thrown, not absorbed: a cache that cannot be written means every later call downloads 11 MB again; fail fast, no hidden degradation.
    throw cacheError(`Cannot write the docs corpus cache ${file}`, error);
  }
}

/** WHY the text first and the meta second: a crash between them leaves a new text under an old meta, whose sha256 no longer matches, so the next read is a cold start and never a mismatched pair. */
async function writeCache(dir: string, text: string, meta: CacheMeta): Promise<void> {
  await writeFileAtomic(path.join(dir, TEXT_FILE), text);
  await writeFileAtomic(path.join(dir, META_FILE), JSON.stringify(meta));
}

type FullFetch = { notModified: true } | { notModified: false; text: string; lastModified: string | null };

async function fetchFullDocs(options: DocsCorpusOptions, ifModifiedSince: string | undefined): Promise<FullFetch> {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const headers: Record<string, string> = { 'Cache-Control': 'no-cache' };
  if (ifModifiedSince !== undefined) {
    headers['If-Modified-Since'] = ifModifiedSince;
  }
  try {
    options.signal?.throwIfAborted();
    const response = await fetchImpl(CC_DOCS_FULL_URL, { headers, redirect: 'follow', signal: options.signal });
    // WHY the 304 check precedes fetchTextWithLimits: a 304 has no body and fetchTextWithLimits throws on !ok. It is a valid
    // answer only to a conditional request; to an unconditional one it is a protocol error, failed fast.
    if (response.status === 304) {
      if (ifModifiedSince === undefined) {
        throw new AppError({
          type: ErrorType.NETWORK_ERROR,
          message: `${CC_DOCS_FULL_URL} answered 304 to an unconditional request.`,
          suggestions: ['Retry the request; no cached or stale fallback is used.'],
        });
      }
      return { notModified: true };
    }
    const { text, finalUrl, lastModified } = await fetchTextWithLimits(CC_DOCS_FULL_URL, { headers, redirect: 'follow' }, CC_DOCS_FULL_MAX_BYTES, () => Promise.resolve(response));
    if (new URL(finalUrl).hostname !== CC_DOCS_HOST) {
      throw new AppError({
        type: ErrorType.NETWORK_ERROR,
        message: `${CC_DOCS_FULL_URL} redirected to another host (${finalUrl}).`,
        suggestions: ['Retry later; the docs host should serve llms-full.txt itself.'],
      });
    }
    return { notModified: false, text, lastModified };
  } catch (error) {
    // WHY the abort reason passes through unwrapped: the search tool's contract is that a caller abort fails with the caller's own reason and a deadline with its TIMEOUT; wrapping it in a NETWORK_ERROR would turn both into a network failure that never happened.
    if (options.signal?.aborted) {
      throw options.signal.reason;
    }
    if (error instanceof AppError) {
      throw error;
    }
    throw new AppError({
      type: ErrorType.NETWORK_ERROR,
      message: `Claude Code docs corpus fetch failed for ${CC_DOCS_FULL_URL}: ${error instanceof Error ? error.message : String(error)}`,
      suggestions: ['Check network connectivity; the corpus is revalidated live on every call with no stale fallback.'],
    });
  }
}

/** Last path segment without .md: https://code.claude.com/docs/en/plugins/loading.md -> loading. */
const slugOf = (url: string): string => (url.split('/').pop() ?? '').replace(/\.md$/, '');

/** One page's sections. resolvePageSections throws on an empty page body: llms-full.txt format drift fails loudly. */
function sectionsOf(url: string, body: string): DocsSection[] {
  const resolved = resolvePageSections(url, body);
  return resolved.units.map((unit, i) => ({
    id: resolved.ids[i],
    parentId: resolved.parentIds[i],
    headingPath: [...unit.headingPath],
    level: unit.level,
    body: unit.body,
  }));
}

/** Join the index pages with the llms-full.txt pages. A page missing from it keeps headings [] and sections [] and is counted. */
export function joinCorpus(index: LiveIndex, fullPages: ReadonlyMap<string, FullDocsPage>): { pages: DocsCorpusPage[]; missingHeadings: number } {
  let missingHeadings = 0;
  const pages = index.pages.map(p => {
    const full = fullPages.get(p.url);
    if (full === undefined) {
      missingHeadings++;
    }
    return {
      url: p.url,
      slug: slugOf(p.url),
      title: p.title,
      summary: p.summary,
      topicPaths: p.topicPaths,
      headings: full?.headings ?? [],
      // WHY the body is kept: the section pass (cc-docs-recall.ts) windows the exact stripped unit text production pass 2 windows, and a section's own body is the text AFTER its heading line, which is not that text.
      body: full?.body ?? '',
      sections: full === undefined ? [] : sectionsOf(p.url, full.body),
    };
  });
  return { pages, missingHeadings };
}

/** Every section of every page, one entry each, carrying the page fields the section ranker reads. */
export function flattenSections(pages: readonly DocsCorpusPage[]): DocsCorpusSection[] {
  return pages.flatMap(page =>
    page.sections.map(section => ({
      pageUrl: page.url,
      pageTitle: page.title,
      slug: page.slug,
      summary: page.summary,
      topicPaths: page.topicPaths,
      ...section,
    })));
}

// The last parse of llms-full.txt, keyed by the sha256 of its text. WHY: parsing 11 MB takes a noticeable time and the text
// is unchanged on every 304 (and on a 200 that repeats the same text), so repeat calls in one process skip it.
let lastParse: { sha256: string; pages: Map<string, FullDocsPage> } | null = null;

function parseMemoized(text: string, sha256: string): Map<string, FullDocsPage> {
  if (lastParse?.sha256 !== sha256) {
    lastParse = { sha256, pages: parseFullDocs(text) };
  }
  return lastParse.pages;
}

/**
 * The docs corpus: live index joined with the llms-full.txt pages. Revalidates llms-full.txt on every call
 * (If-Modified-Since); a 304 re-parses the cached text (memoised by its sha256), a 200 parses the new text and rewrites the
 * cache. Any failure throws.
 */
export async function loadDocsCorpus(options: DocsCorpusOptions = {}): Promise<DocsCorpus> {
  const dir = resolveDocsCorpusCacheDir(options.cacheDir);
  const cache = await readCache(dir);
  const [index, full] = await Promise.all([
    options.index ?? fetchLiveIndex({ fetchImpl: options.fetchImpl, signal: options.signal }),
    fetchFullDocs(options, cache?.meta.lastModified ?? undefined),
  ]);
  if (full.notModified) {
    // The 304 proves llms-full.txt is unchanged since the cached 200. cache is non-null: the request was conditional.
    const { meta, text } = cache as CacheEntry;
    const fullPages = parseMemoized(text, meta.sha256);
    return { ...joinCorpus(index, fullPages), lastModified: meta.lastModified };
  }
  const sha256 = sha256Of(full.text);
  const fullPages = parseMemoized(full.text, sha256);
  // WHY the join (which builds every page's sections) runs before the write: a text that parses but whose pages cannot be
  // sectioned (resolvePageSections throws) must never become the cache.
  const joined = joinCorpus(index, fullPages);
  await writeCache(dir, full.text, { lastModified: full.lastModified, sha256, bytes: Buffer.byteLength(full.text, 'utf8') });
  return { ...joined, lastModified: full.lastModified };
}
