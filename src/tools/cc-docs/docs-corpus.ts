/**
 * Claude Code docs corpus for the fuzzy page prefilter (TRDD-FG8GXGEF, pipeline step 1).
 *
 * Joins the live llms.txt index (title, url, summary, topic paths: live-index.ts) with the H2-H4 heading map extracted
 * from llms-full.txt (the whole documentation in one 11 MB file), so the ranker (docs-fuzzy-rank.ts) can score a page on
 * what it CONTAINS, not only on its one-line index description. The loading page's summary has no dependency words, but
 * its H3 "Node.js package dependencies" does.
 *
 * Rules that look arbitrary but are not:
 * - Only the extracted heading map and the Last-Modified header are cached on disk (never the 11 MB text), and every
 *   call revalidates with If-Modified-Since: docs are always read live (a 304 proves the cached map is current).
 * - Any network or HTTP failure fails the call. A stale cache is never served after a failed request (docs contract).
 * - A cache that is absent, unreadable or has the wrong shape is a cold start (one unconditional request, cache
 *   rewritten); it is regenerable state, not an error.
 * - An index page with no entry in llms-full.txt is kept with headings [] and counted in missingHeadings, never dropped:
 *   the ranker still finds it by title, file name and summary.
 */

import { randomBytes } from 'node:crypto';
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

/** One H2, H3 or H4 heading of a page, in document order. */
export interface DocsHeading {
  level: 2 | 3 | 4;
  text: string;
}

export type PageHeadings = DocsHeading[];

/** One docs page: the index entry joined with its headings. */
export interface DocsCorpusPage {
  /** Canonical llms.txt URL (ends in .md). */
  url: string;
  /** Last path segment without .md (the file name the docs site shows). */
  slug: string;
  title: string;
  summary: string | undefined;
  topicPaths: string[];
  headings: PageHeadings;
}

export interface DocsCorpus {
  pages: DocsCorpusPage[];
  /** Index pages with no entry in llms-full.txt (kept, with headings []). */
  missingHeadings: number;
  /** The Last-Modified header of llms-full.txt the heading map comes from; null when the server sent none. */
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

interface CacheFile {
  /** Last-Modified of the last 200, verbatim; null forces unconditional requests. */
  lastModified: string | null;
  /** Page URL (llms.txt form) to its headings. */
  pages: Record<string, PageHeadings>;
}

const CACHE_FILE = 'headings.json';

/** An ATX H2-H4 heading (up to 3 leading spaces); five or more hashes are not matched. */
const HEADING_PATTERN = /^ {0,3}(#{2,4})[ \t]+(.*\S)[ \t]*$/;
const PAGE_SOURCE_PATTERN = /^Source:[ \t]+(\S+)[ \t]*$/;

/**
 * The heading map of llms-full.txt, keyed by page URL in the llms.txt form (ending in .md).
 * A page starts at a line `# <Title>` immediately followed by `Source: <url without .md>`; its H2-H4 headings follow in
 * order. Lines inside fenced code blocks are skipped (a fenced `## x` is code, not a heading), with the same fence rules
 * as the section splitter (markdown-blocks.ts). Fails loudly when no page is found: an empty map is format drift.
 */
export function parseFullDocs(text: string): Map<string, PageHeadings> {
  const pages = new Map<string, PageHeadings>();
  const lines = text.split(/\r?\n/);
  let fence: FenceState | null = null;
  let current: PageHeadings | null = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (fence !== null) {
      if (closesFence(line, fence)) {
        fence = null;
      }
      continue;
    }
    const opened = opensFence(line);
    if (opened !== null) {
      fence = opened;
      continue;
    }
    if (line.startsWith('# ')) {
      const source = PAGE_SOURCE_PATTERN.exec(lines[i + 1] ?? '');
      if (source !== null) {
        const url = source[1].endsWith('.md') ? source[1] : `${source[1]}.md`;
        current = [];
        pages.set(url, current);
        continue;
      }
    }
    const heading = HEADING_PATTERN.exec(line);
    if (heading !== null && current !== null) {
      current.push({ level: heading[1].length as 2 | 3 | 4, text: heading[2] });
    }
  }
  if (pages.size === 0) {
    throw new AppError({
      type: ErrorType.PARSE_ERROR,
      message: 'llms-full.txt holds no page (no "# Title" line followed by a "Source: <url>" line).',
      suggestions: ['Retry later; if the failure persists the llms-full.txt format has changed and needs a source update.'],
    });
  }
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

const isHeading = (value: unknown): value is DocsHeading => {
  const h = value as Partial<DocsHeading> | null;
  return typeof h === 'object' && h !== null && (h.level === 2 || h.level === 3 || h.level === 4) && typeof h.text === 'string';
};

/** The cache, or the reason it cannot be used. */
function parseCache(raw: string): CacheFile | string {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch (error) {
    return `cache does not parse (${error instanceof Error ? error.message : String(error)})`;
  }
  const c = value as Partial<CacheFile> | null;
  if (
    typeof c !== 'object' ||
    c === null ||
    (c.lastModified !== null && typeof c.lastModified !== 'string') ||
    typeof c.pages !== 'object' ||
    c.pages === null ||
    Object.keys(c.pages).length === 0
  ) {
    return 'cache has the wrong shape';
  }
  for (const headings of Object.values(c.pages)) {
    if (!Array.isArray(headings) || !headings.every(isHeading)) {
      return 'cache has a malformed heading list';
    }
  }
  return c as CacheFile;
}

async function readCache(dir: string): Promise<CacheFile | null> {
  let raw: string;
  try {
    raw = await readFile(path.join(dir, CACHE_FILE), 'utf8');
  } catch (error) {
    if (isEnoent(error)) {
      return null;
    }
    logger.warn(`docs corpus cache: unreadable (${error instanceof Error ? error.message : String(error)}); cold start`);
    return null;
  }
  const parsed = parseCache(raw);
  if (typeof parsed === 'string') {
    // WHY a log line and no throw: a corrupt cache is regenerable state; the next request is unconditional and rewrites it.
    logger.warn(`docs corpus cache: ${parsed}; cold start (one unconditional request, cache rewritten)`);
    return null;
  }
  return parsed;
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
async function writeCache(dir: string, cache: CacheFile): Promise<void> {
  const file = path.join(dir, CACHE_FILE);
  const tmp = `${file}.tmp-${process.pid}-${randomBytes(4).toString('hex')}`;
  try {
    await mkdir(dir, { recursive: true });
    await writeFile(tmp, JSON.stringify(cache), 'utf8');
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

/** Join the index pages with the heading map. A page missing from the map keeps headings [] and is counted. */
export function joinCorpus(index: LiveIndex, headingsByUrl: ReadonlyMap<string, PageHeadings>): { pages: DocsCorpusPage[]; missingHeadings: number } {
  let missingHeadings = 0;
  const pages = index.pages.map(p => {
    const headings = headingsByUrl.get(p.url);
    if (headings === undefined) {
      missingHeadings++;
    }
    return { url: p.url, slug: slugOf(p.url), title: p.title, summary: p.summary, topicPaths: p.topicPaths, headings: headings ?? [] };
  });
  return { pages, missingHeadings };
}

/**
 * The docs corpus: live index joined with the llms-full.txt heading map. Revalidates llms-full.txt on every call
 * (If-Modified-Since); a 304 reuses the cached map, a 200 re-parses and rewrites it. Any failure throws.
 */
export async function loadDocsCorpus(options: DocsCorpusOptions = {}): Promise<DocsCorpus> {
  const dir = resolveDocsCorpusCacheDir(options.cacheDir);
  const cache = await readCache(dir);
  const [index, full] = await Promise.all([
    options.index ?? fetchLiveIndex({ fetchImpl: options.fetchImpl, signal: options.signal }),
    fetchFullDocs(options, cache?.lastModified ?? undefined),
  ]);
  let headingsByUrl: Map<string, PageHeadings>;
  let lastModified: string | null;
  if (full.notModified) {
    // The 304 proves llms-full.txt is unchanged since the cached 200. cache is non-null: the request was conditional.
    headingsByUrl = new Map(Object.entries((cache as CacheFile).pages));
    lastModified = (cache as CacheFile).lastModified;
  } else {
    headingsByUrl = parseFullDocs(full.text);
    lastModified = full.lastModified;
    await writeCache(dir, { lastModified, pages: Object.fromEntries(headingsByUrl) });
  }
  return { ...joinCorpus(index, headingsByUrl), lastModified };
}
