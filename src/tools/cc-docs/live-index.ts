/**
 * TRDD-WXJTXCAY increment 1 — live-index fetch safety.
 *
 * Fetches the always-fresh Claude Code documentation index
 * (https://code.claude.com/docs/llms.txt) and allowlisted doc pages with:
 * - Cache-Control: no-cache plus a unique per-call cache-buster;
 * - response byte and text-MIME limits;
 * - HTTPS, exact-host (code.claude.com) and allowed-path validation
 *   (/docs/en/ Markdown pages only);
 * - redirect handling with final-URL validation;
 * - no index/page cache across calls; duplicate canonical requests within
 *   one call are coalesced into a single in-flight fetch;
 * - fetch/parse failure propagates (no stale fallback).
 *
 * Skeleton scope: parsing and fetch safety only. Tool registration, Jev
 * selection, and section trees are later increments (see TRDD-WXJTXCAY).
 */

import { AppError, ErrorType } from '../../types/error.js';

export const INDEX_URL = 'https://code.claude.com/docs/llms.txt';
export const CC_DOCS_HOST = 'code.claude.com';
export const CC_DOCS_BASE_PATH = '/docs/en/';

/** Maximum index response size (bytes). */
const MAX_INDEX_BYTES = 4 * 1024 * 1024;
/** Maximum page response size (bytes). */
const MAX_PAGE_BYTES = 4 * 1024 * 1024;

/** Content types accepted for text/Markdown responses. */
const TEXT_MIME_PREFIXES = ['text/', 'application/markdown', 'application/x-markdown'];

/** One parsed index page. */
export interface LiveIndexPage {
  /** Canonical URL (no query/fragment), HTTPS code.claude.com /docs/en/ Markdown paths. */
  url: string;
  /** Link title from the index entry. */
  title: string;
  /** Deepest primary topic path collected from H2+ headings (e.g. "Getting started/CLI reference"). */
  topic: string;
  /** Entry description from the index line (": text" suffix); undefined when the entry has none. */
  summary?: string;
}

/** Parsed live index. */
export interface LiveIndex {
  pages: LiveIndexPage[];
  /** Diagnostics only (mutable upstream counts are never validated). */
  counts: { totalEntries: number; retainedPages: number; duplicatesDropped: number; excluded: number };
}

function isTextMime(contentType: string | null): boolean {
  if (contentType === null) {
    return false;
  }
  const mime = contentType.split(';')[0]?.trim().toLowerCase() ?? '';
  return TEXT_MIME_PREFIXES.some(prefix => mime === prefix || mime.startsWith(prefix));
}

/** Unique per-call cache-buster: high-resolution time + random suffix. */
function cacheBuster(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Validate an absolute URL: HTTPS, exact host, /docs/en/ prefix, .md path,
 * canonical (no query/fragment). Returns the canonical URL.
 */
export function validateCcDocsUrl(rawUrl: string): string {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new AppError({
      type: ErrorType.INVALID_INPUT,
      message: `Invalid Claude Code docs URL: ${rawUrl}`,
      suggestions: ['Use an absolute https://code.claude.com/docs/en/... .md URL returned by search_claude_code_docs.'],
    });
  }
  if (parsed.protocol !== 'https:') {
    throw new AppError({
      type: ErrorType.INVALID_INPUT,
      message: `Claude Code docs URLs must use HTTPS, got ${parsed.protocol}: ${rawUrl}`,
    });
  }
  if (parsed.hostname !== CC_DOCS_HOST) {
    throw new AppError({
      type: ErrorType.INVALID_INPUT,
      message: `Claude Code docs URLs must be on ${CC_DOCS_HOST}, got ${parsed.hostname}`,
    });
  }
  if (!parsed.pathname.startsWith(CC_DOCS_BASE_PATH)) {
    throw new AppError({
      type: ErrorType.INVALID_INPUT,
      message: `Claude Code docs page URLs must be under ${CC_DOCS_BASE_PATH}, got ${parsed.pathname}`,
    });
  }
  if (parsed.pathname.startsWith(`${CC_DOCS_BASE_PATH}whats-new/`)) {
    throw new AppError({
      type: ErrorType.INVALID_INPUT,
      message: `Claude Code docs What's New/changelog pages are excluded from this corpus: ${rawUrl}`,
    });
  }
  if (!parsed.pathname.endsWith('.md')) {
    throw new AppError({
      type: ErrorType.INVALID_INPUT,
      message: `Claude Code docs page URLs must end in .md, got ${parsed.pathname}`,
    });
  }
  // Canonicalize: strip query/fragment.
  parsed.search = '';
  parsed.hash = '';
  return parsed.toString();
}

/** Normalize a straight/curly apostrophe heading for matching (spaces and apostrophes removed). */
function normalizeHeading(text: string): string {
  return text.replace(/[’']/g, '').replace(/\s+/g, '').trim().toLowerCase();
}

/**
 * Parse llms.txt content into index entries.
 * Fails loudly (PARSE_ERROR) when the body has no entries at all: a
 * structurally empty index is drift, not an empty result pool.
 */
export function parseLiveIndex(body: string): LiveIndex {
  const lines = body.split(/\r?\n/);
  const retained: LiveIndexPage[] = [];
  const seen = new Set<string>();
  let duplicatesDropped = 0;
  let excluded = 0;
  let totalEntries = 0;

  // Topic tracking: the active H2/H3 heading path; entries under the active
  // What's New H2 subtree are excluded, and parsing resumes at the next H2.
  let h2: string | null = null;
  let h3: string | null = null;
  let inWhatsNewSubtree = false;

  for (const line of lines) {
    const headingMatch = /^(#{2,5})\s+(.+)$/.exec(line);
    if (headingMatch) {
      const level = headingMatch[1]?.length ?? 0;
      const text = headingMatch[2]?.trim() ?? '';
      if (level === 2) {
        h2 = text;
        h3 = null;
        inWhatsNewSubtree = normalizeHeading(text) === 'whatsnew';
      } else if (level === 3) {
        h3 = text;
      }
      continue;
    }
    const entryMatch = /^-\s+\[([^\]]+)\]\(([^)]+)\)/.exec(line);
    if (!entryMatch) {
      continue;
    }
    totalEntries++;
    const title = entryMatch[1]?.trim() ?? '';
    const rawUrl = entryMatch[2]?.trim() ?? '';
    // Entry description: the ": text" suffix after the URL, per the llms.txt convention.
    const summary = /^-\s+\[[^\]]+\]\([^)]+\):\s+(.+)$/.exec(line)?.[1]?.trim();

    if (inWhatsNewSubtree) {
      excluded++;
      continue;
    }

    let canonical: string;
    try {
      canonical = validateCcDocsUrl(rawUrl);
    } catch {
      excluded++;
      continue;
    }
    if (seen.has(canonical)) {
      duplicatesDropped++;
      continue;
    }
    seen.add(canonical);

    const topicParts = [h2, h3].filter((p): p is string => p !== null);
    retained.push({
      url: canonical,
      title,
      topic: topicParts.join('/'),
      summary,
    });
  }

  if (totalEntries === 0) {
    throw new AppError({
      type: ErrorType.PARSE_ERROR,
      message: 'Claude Code docs index (llms.txt) has no entries — upstream structure changed. No fallback is used.',
      suggestions: ['Retry later; if the failure persists the live index format has changed and needs a source update.'],
    });
  }

  return {
    pages: retained,
    counts: {
      totalEntries,
      retainedPages: retained.length,
      duplicatesDropped,
      excluded,
    },
  };
}

interface FetchOptions {
  fetchImpl?: typeof fetch;
  maxBytes?: number;
  /** Cancellation signal honoured by the page-fetch seam (increment 4). */
  signal?: AbortSignal;
}

/** Shared response-safety gate: status, MIME, byte limits, final URL. */
async function fetchTextWithLimits(
  url: string,
  init: RequestInit,
  maxBytes: number,
  fetchImpl: typeof fetch,
): Promise<{ text: string; finalUrl: string; redirected: boolean }> {
  const response = await fetchImpl(url, init);
  if (!response.ok) {
    throw new AppError({
      type: response.status === 404 ? ErrorType.NOT_FOUND : ErrorType.NETWORK_ERROR,
      message: `Claude Code docs request failed with HTTP ${response.status} for ${url}`,
      suggestions: ['Retry the request; no cached or stale fallback is used.'],
    });
  }
  const contentType = response.headers.get('Content-Type');
  if (!isTextMime(contentType)) {
    throw new AppError({
      type: ErrorType.NETWORK_ERROR,
      message: `Claude Code docs response has a non-text MIME type (${contentType ?? 'none'}) for ${url}`,
    });
  }
  const contentLength = response.headers.get('Content-Length');
  if (contentLength !== null) {
    const declared = Number(contentLength);
    if (Number.isFinite(declared) && declared > maxBytes) {
      throw new AppError({
        type: ErrorType.NETWORK_ERROR,
        message: `Claude Code docs response exceeds the ${maxBytes} byte limit (Content-Length: ${declared}) for ${url}`,
      });
    }
  }
  const text = await response.text();
  const bodyBytes = Buffer.byteLength(text, 'utf8');
  if (bodyBytes > maxBytes) {
    throw new AppError({
      type: ErrorType.NETWORK_ERROR,
      message: `Claude Code docs response exceeds the ${maxBytes} byte limit (${bodyBytes} bytes) for ${url}`,
    });
  }
  const finalUrl = response.url || url;
  if (new URL(finalUrl).protocol !== 'https:') {
    throw new AppError({
      type: ErrorType.NETWORK_ERROR,
      message: `Claude Code docs response redirected away from HTTPS: ${finalUrl}`,
    });
  }
  return { text, finalUrl, redirected: response.redirected };
}

function noCacheHeaders(): Record<string, string> {
  return { 'Cache-Control': 'no-cache' };
}

/**
 * Fetch and parse the live Claude Code docs index.
 * Every call re-fetches (no cross-call cache) with a fresh cache-buster.
 */
export async function fetchLiveIndex(options: FetchOptions = {}): Promise<LiveIndex> {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const url = `${INDEX_URL}?cb=${cacheBuster()}`;
  let result: { text: string; finalUrl: string; redirected: boolean };
  try {
    result = await fetchTextWithLimits(url, { headers: noCacheHeaders(), redirect: 'follow' }, options.maxBytes ?? MAX_INDEX_BYTES, fetchImpl);
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }
    throw new AppError({
      type: ErrorType.NETWORK_ERROR,
      message: `Claude Code docs index fetch failed for ${INDEX_URL}: ${error instanceof Error ? error.message : String(error)}`,
      suggestions: ['Check network connectivity; the index is fetched live on every call with no cached fallback.'],
    });
  }
  return parseLiveIndex(result.text);
}

/** A fetched (allowlisted, safety-checked) doc page. */
export interface FetchedDocPage {
  /** Canonical URL (no query/fragment). */
  url: string;
  /** Page body as text. */
  text: string;
}

/** In-flight request registry for within-call coalescing (per process, no persisted cache). */
const inflightPages = new Map<string, Promise<FetchedDocPage>>();

/**
 * Fetch one Claude Code docs page with full allowlist/redirect/MIME/size
 * validation and per-call cache-busting. Duplicate canonical requests
 * within one call are coalesced onto a single in-flight fetch; nothing is
 * cached across calls (the map only holds promises, and resolved entries are
 * dropped immediately after settlement).
 */
export async function fetchClaudeCodeDocPage(
  rawUrl: string,
  options: FetchOptions = {},
): Promise<FetchedDocPage> {
  const canonical = validateCcDocsUrl(rawUrl);
  const existing = inflightPages.get(canonical);
  if (existing) {
    return existing;
  }
  const promise = (async (): Promise<FetchedDocPage> => {
    options.signal?.throwIfAborted();
    const fetchImpl = options.fetchImpl ?? globalThis.fetch;
    const maxBytes = options.maxBytes ?? MAX_PAGE_BYTES;
    const bustUrl = `${canonical}?cb=${cacheBuster()}`;
    let currentUrl = bustUrl;
    let text: string | undefined;
    // Bounded redirect hops: every hop is revalidated; the final URL must be allowlisted.
    for (let hop = 0; hop < 5; hop++) {
      let response: Response;
      options.signal?.throwIfAborted();
      try {
        response = await fetchImpl(currentUrl, {
          headers: noCacheHeaders(),
          redirect: 'manual',
          signal: options.signal,
        });
      } catch (error) {
        throw new AppError({
          type: ErrorType.NETWORK_ERROR,
          message: `Claude Code docs page fetch failed for ${canonical}: ${error instanceof Error ? error.message : String(error)}`,
          suggestions: ['Retry the request; no cached or stale fallback is used.'],
        });
      }
      const isRedirect = response.status >= 300 && response.status < 400;
      const location = response.headers.get('Location');
      // Redirect target: an explicit Location header, or (when the platform
      // already followed the redirect) the observed final URL. Both are
      // revalidated against the allowlist before being fetched or trusted.
      const target = location ?? (isRedirect && response.url && response.url !== currentUrl ? response.url : null);
      if (isRedirect && target) {
        const next = new URL(target, currentUrl);
        validateCcDocsUrl(next.toString());
        currentUrl = next.toString();
        continue;
      }
      const { text: bodyText, finalUrl } = await fetchTextWithLimits(currentUrl, { headers: noCacheHeaders(), redirect: 'follow' }, maxBytes, () => Promise.resolve(response));
      // Revalidate the final URL after following redirects.
      validateCcDocsUrl(finalUrl);
      text = bodyText;
      break;
    }
    return { url: canonical, text: text ?? '' };
  })();
  inflightPages.set(canonical, promise);
  try {
    return await promise;
  } finally {
    // Drop after settlement: no cache across calls.
    inflightPages.delete(canonical);
  }
}
