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
 * - no index/page cache across calls; duplicate canonical page requests are
 *   coalesced only within one call, via a caller-owned in-flight registry
 *   (never module-level: concurrent callers must not share a fetch);
 * - fetch/parse failure propagates (no stale fallback).
 *
 * Scope: parsing and fetch safety only. Section trees live in section-tree.ts
 * and page-sections.ts; tool registration and Jev selection live elsewhere.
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
  /**
   * Primary topic path — retained for compatibility; the PRIMARY is
   * topicPaths[0]. Read topicPaths[0], not topic, to get the primary.
   */
  topic: string;
  /**
   * EVERY distinct placement path for this page, primary first, then the rest
   * in document order. A page listed under several sections keeps all of them.
   * The empty path IS a path: a page whose only placement is an entry
   * appearing before any H2 has topicPaths === [''].
   */
  topicPaths: string[];
  /** Entry description from the index line (": text" suffix); undefined when the entry has none. */
  summary?: string;
}

/** Parsed live index. */
export interface LiveIndex {
  pages: LiveIndexPage[];
  /**
   * Diagnostics only (mutable upstream counts are never validated).
   *
   * The partition: every list entry is either a PLACEMENT (an entry that
   * canonicalises to a corpus URL) or EXCLUDED (a rejected URL or an entry in
   * the What' s New subtree), so totalEntries === placements + excluded.
   * retainedPages is the count of DISTINCT canonical pages: it OVERLAPS
   * placements (a page listed twice contributes 2 placements and 1 page) and
   * is a diagnostic, not a third bucket.
   */
  counts: { totalEntries: number; retainedPages: number; placements: number; excluded: number };
}

function isTextMime(contentType: string | null): boolean {
  if (contentType === null) {
    return false;
  }
  const mime = contentType.split(';')[0]?.trim().toLowerCase() ?? '';
  return TEXT_MIME_PREFIXES.some(prefix => mime === prefix || mime.startsWith(prefix));
}

/**
 * A redirect (or final) URL that is HTTPS but on another host than code.claude.com. TRDD-WXJTXCAY Q8 option 2: this
 * is the ONLY redirect rejection the search tolerates (the page is reported as moved and the search continues); it
 * is a typed error carrying the target so callers never match message text. HTTPS downgrade, a non-/docs/en/ path
 * on the right host and every network error stay plain failures.
 * Tolerance is deliberately broad: ANY HTTPS host other than code.claude.com (including a subdomain such as
 * www.code.claude.com and a trailing-dot host such as code.claude.com.) is treated as moved. That is safe because the
 * target is display text only (cut to a display bound, never fetched, never searched), so a surprising host can
 * mislead nobody into a request and cannot reach the docs-host checks.
 */
export class CcDocsOffHostRedirectError extends AppError {
  readonly targetUrl: string;

  constructor(targetUrl: string, hostname: string) {
    super({
      type: ErrorType.INVALID_INPUT,
      message: `Claude Code docs URLs must be on ${CC_DOCS_HOST}, got ${hostname}`,
    });
    this.name = 'CcDocsOffHostRedirectError';
    this.targetUrl = targetUrl;
  }
}

/** Revalidate a redirect or final URL; an HTTPS URL on another host throws CcDocsOffHostRedirectError, all else as validateCcDocsUrl. */
function validateRedirectTarget(rawUrl: string): void {
  const parsed = new URL(rawUrl);
  if (parsed.protocol === 'https:' && parsed.hostname !== CC_DOCS_HOST) {
    throw new CcDocsOffHostRedirectError(rawUrl, parsed.hostname);
  }
  validateCcDocsUrl(rawUrl);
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
      message: `Claude Code docs What's New pages are excluded from this corpus: ${rawUrl}`,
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


/** Literal separator used to join the topic paths of a page in the Jev row. */
const TOPIC_PATH_SEPARATOR = ' | ';

/**
 * True when the text carries a C0 control character or DEL.
 *
 * Scanned by codepoint rather than by regex: a control-character regex trips
 * the no-control-regex lint rule, and the scan is the clearer expression of
 * "any control character" anyway.
 */
function hasControlChar(text: string): boolean {
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0;
    if (code < 0x20 || code === 0x7f) {
      return true;
    }
  }
  return false;
}

/**
 * Reject a topic path the Jev prompt could not carry faithfully.
 *
 * The " | " separator would merge two topics into one (silent data loss) and a
 * control character (notably a newline) would break the prompt's line
 * structure. The two risks are distinct: " | " carries no control character,
 * so neither check subsumes the other. A malformed path is never sanitized,
 * truncated or dropped — the parse fails loudly.
 */
function assertUsableTopicPath(path: string): void {
  if (!path.includes(TOPIC_PATH_SEPARATOR) && !hasControlChar(path)) {
    return;
  }
  throw new AppError({
    type: ErrorType.PARSE_ERROR,
    message: `Claude Code docs index contains a malformed topic path: ${JSON.stringify(path)}`,
    suggestions: [
      `A topic path must not contain the ${JSON.stringify(TOPIC_PATH_SEPARATOR)} separator: it would merge two topics into one.`,
      'A topic path must not contain control characters: they break the Jev prompt line structure.',
      'Retry later; if the failure persists the live index format has changed and needs a source update.',
    ],
  });
}

/**
 * One placement of a page in the index: the headings the entry sat under.
 *
 * The H2 and the H3 are kept SEPARATE (not just the joined path string) so
 * two H2/H3 pairs that stringify identically cannot collide.
 */
interface Placement {
  /** The active H2 text, or null when the entry sits before any H2. */
  h2: string | null;
  /** The active H3 text, or null when the entry sits directly under an H2. */
  h3: string | null;
  /** The joined topic path ("H2/H3", or "" when there is no heading at all). */
  path: string;
  /** The H3 index WITHIN ITS OWN H2; -1 when the placement has no H3. */
  h3Index: number;
}

/**
 * Parse llms.txt content into index entries.
 * Fails loudly (PARSE_ERROR) when the body has no entries at all: a
 * structurally empty index is drift, not an empty result pool.
 */
export function parseLiveIndex(body: string): LiveIndex {
  const lines = body.split(/\r?\n/);
  // One record per DISTINCT canonical page, in first-appearance order. The
  // seen set is retained ONLY to count retainedPages: nothing is dropped any
  // more, every placement of a page is kept.
  const byUrl = new Map<string, { page: Omit<LiveIndexPage, 'topicPaths'>; placements: Placement[] }>();
  const seen = new Set<string>();
  let placements = 0;
  let excluded = 0;
  let totalEntries = 0;

  // Topic tracking: the active H2/H3 heading path; entries under the active
  // What's New H2 subtree are excluded, and parsing resumes at the next H2.
  let h2: string | null = null;
  let h3: string | null = null;
  // The H3 index WITHIN ITS OWN H2, 0-based: the first H3 of an H2 is 0. It
  // increments at EVERY H3 heading — NOT only at H3s that yield a retained
  // entry — and resets to 0 at each H2. Counting placement-bearing H3s
  // instead would give the wrong primary.
  let h3Index = -1;
  let inWhatsNewSubtree = false;

  for (const line of lines) {
    const headingMatch = /^(#{2,5})\s+(.+)$/.exec(line);
    if (headingMatch) {
      const level = headingMatch[1]?.length ?? 0;
      const text = headingMatch[2]?.trim() ?? '';
      if (level === 2) {
        h2 = text;
        h3 = null;
        h3Index = -1;
        inWhatsNewSubtree = normalizeHeading(text) === 'whatsnew';
      } else if (level === 3) {
        h3 = text;
        h3Index++;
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
    // Every entry that passes validation is a PLACEMENT, counted before any
    // distinct-page bookkeeping: a page listed twice is two placements.
    placements++;

    const topicParts = [h2, h3].filter((p): p is string => p !== null);
    const path = topicParts.join('/');
    assertUsableTopicPath(path);

    // A placement with no H3 — an H2-only path OR the empty path — carries
    // index -1, so it loses to any H3 placement.
    const index = h3 === null ? -1 : h3Index;

    const existing = byUrl.get(canonical);
    if (existing) {
      // ONE placement per ENTRY: every entry that canonicalises to this page
      // is recorded, so the placements array measures the same thing as
      // counts.placements and no placement is dropped. The DISTINCT-PATH
      // deduplication happens in topicPaths below, not here.
      existing.placements.push({ h2, h3, path, h3Index: index });
      continue;
    }
    byUrl.set(canonical, {
      page: { url: canonical, title, topic: '', summary },
      placements: [{ h2, h3, path, h3Index: index }],
    });
    seen.add(canonical);
  }

  if (totalEntries === 0) {
    throw new AppError({
      type: ErrorType.PARSE_ERROR,
      message: 'Claude Code docs index (llms.txt) has no entries — upstream structure changed. No fallback is used.',
      suggestions: ['Retry later; if the failure persists the live index format has changed and needs a source update.'],
    });
  }

  // The primary is chosen only AFTER all placements for that page have been
  // collected. The order is: the greatest H3 index WITHIN ITS OWN H2 wins; a
  // tie goes to the EARLIEST placement in document order; a placement with no
  // H3 (an H2-only path or the empty path) carries index -1 and loses to any
  // H3 placement. The strict `>` over the document order is load-bearing: a
  // `>=` comparison would let the LAST tied placement win.
  const retained: LiveIndexPage[] = [];
  for (const record of byUrl.values()) {
    const all = record.placements;
    let primary = all[0];
    for (const candidate of all) {
      if (candidate.h3Index > primary.h3Index) {
        primary = candidate;
      }
    }
    // The primary first, then the rest in document order. The path STRINGS
    // are deduplicated: two distinct placements can stringify to the same
    // path, and topicPaths carries every DISTINCT path, not every placement.
    const topicPaths = [primary.path];
    for (const placement of all) {
      if (!topicPaths.includes(placement.path)) {
        topicPaths.push(placement.path);
      }
    }
    retained.push({ ...record.page, topic: primary.path, topicPaths });
  }

  return {
    pages: retained,
    counts: {
      totalEntries,
      retainedPages: seen.size,
      placements,
      excluded,
    },
  };
}

export interface FetchOptions {
  fetchImpl?: typeof fetch;
  maxBytes?: number;
  /**
   * Cancellation signal honoured by both fetch seams: the page fetch
   * (increment 4) and the index fetch (increment 6, so a whole-call deadline
   * can abort it).
   */
  signal?: AbortSignal;
  /**
   * Conditional page fetch (TRDD-WVPL9C17 increment 4): sent as If-Modified-Since on the first hop only. A 304 then
   * returns { notModified: true, text: '' }. Honoured by fetchClaudeCodeDocPage only; the index fetch ignores it.
   */
  ifModifiedSince?: string;
}

/**
 * Read a streamed body with a running raw-byte count and stop at maxBytes.
 * WHY: response.text() buffers the whole body before any size check, so a
 * response without Content-Length could be read unbounded into memory. The
 * limit is counted in raw bytes on the wire (stricter than the old re-encoded
 * count by 3 bytes for a BOM and up to 2 per invalid byte). One TextDecoder with
 * Response.text() defaults (utf-8, non-fatal, leading BOM stripped) decodes in streaming
 * mode so multi-byte characters split across chunks decode exactly.
 */
async function readBoundedText(body: ReadableStream<Uint8Array>, maxBytes: number, url: string): Promise<string> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  const parts: string[] = [];
  let total = 0;
  let completed = false;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) {
        completed = true;
        break;
      }
      total += value.byteLength;
      if (total > maxBytes) {
        throw new AppError({
          type: ErrorType.NETWORK_ERROR,
          message: `Claude Code docs response exceeds the ${maxBytes} byte limit (more than ${maxBytes} bytes received) for ${url}`,
        });
      }
      parts.push(decoder.decode(value, { stream: true }));
    }
    parts.push(decoder.decode());
    return parts.join('');
  } finally {
    if (!completed) {
      // WHY: cancel on the size error or any read error to stop the download;
      // a cancel failure must never replace the error being thrown.
      try {
        await reader.cancel();
      } catch {
        // intentionally swallowed: see WHY above
      }
    }
    reader.releaseLock();
  }
}

/** Shared response-safety gate: status, MIME, byte limits, final URL. */
async function fetchTextWithLimits(
  url: string,
  init: RequestInit,
  maxBytes: number,
  fetchImpl: typeof fetch,
): Promise<{ text: string; finalUrl: string; redirected: boolean; lastModified: string | null }> {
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
  let text: string;
  if (response.body === null || response.body === undefined) {
    // WHY: real undici responses always carry a body stream, so this branch is
    // reached only by test doubles that expose only text(); it keeps the old
    // post-hoc re-encoded size check.
    text = await response.text();
    const bodyBytes = Buffer.byteLength(text, 'utf8');
    if (bodyBytes > maxBytes) {
      throw new AppError({
        type: ErrorType.NETWORK_ERROR,
        message: `Claude Code docs response exceeds the ${maxBytes} byte limit (${bodyBytes} bytes) for ${url}`,
      });
    }
  } else {
    text = await readBoundedText(response.body, maxBytes, url);
  }
  const finalUrl = response.url || url;
  if (new URL(finalUrl).protocol !== 'https:') {
    throw new AppError({
      type: ErrorType.NETWORK_ERROR,
      message: `Claude Code docs response redirected away from HTTPS: ${finalUrl}`,
    });
  }
  return { text, finalUrl, redirected: response.redirected, lastModified: response.headers.get('Last-Modified') };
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
  let result: { text: string; finalUrl: string; redirected: boolean; lastModified: string | null };
  try {
    result = await fetchTextWithLimits(url, { headers: noCacheHeaders(), redirect: 'follow', signal: options.signal }, options.maxBytes ?? MAX_INDEX_BYTES, fetchImpl);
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
  /** The Last-Modified header of the final 200 response, verbatim; null when absent. On a 304 it is the value that was sent. */
  lastModified: string | null;
  /** True when the server answered 304 to a conditional request; `text` is then ''. */
  notModified: boolean;
}

/**
 * Fetch one Claude Code docs page with full allowlist/redirect/MIME/size
 * validation and per-call cache-busting. Coalescing is scoped to the registry
 * the caller owns (`options.inflight`, one per tool call): duplicate canonical
 * requests sharing a registry share one fetch, so all requests sharing a
 * registry must share the same options (signal, fetchImpl, maxBytes), and a
 * registry must never outlive or span calls. Without a registry nothing is
 * coalesced. Nothing is cached across calls (the map only holds promises and
 * entries are dropped immediately after settlement).
 */
export async function fetchClaudeCodeDocPage(
  rawUrl: string,
  options: FetchOptions & { inflight?: Map<string, Promise<FetchedDocPage>> } = {},
): Promise<FetchedDocPage> {
  const canonical = validateCcDocsUrl(rawUrl);
  const existing = options.inflight?.get(canonical);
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
    let lastModified: string | null = null;
    // Bounded redirect hops: every hop is revalidated; the final URL must be allowlisted.
    for (let hop = 0; hop < 5; hop++) {
      let response: Response;
      options.signal?.throwIfAborted();
      try {
        response = await fetchImpl(currentUrl, {
          // WHY If-Modified-Since only on hop 0: a redirect resolves to a different URL, whose Last-Modified is unrelated.
          // WHY If-Modified-Since only on hop 0: a redirect resolves to a different URL, whose Last-Modified is unrelated.
          headers: hop === 0 && options.ifModifiedSince !== undefined ? { ...noCacheHeaders(), 'If-Modified-Since': options.ifModifiedSince } : noCacheHeaders(),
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
      // WHY the 304 check precedes the redirect branch and fetchTextWithLimits: a 304 has no body and no Location, and
      // fetchTextWithLimits throws on !response.ok. It is a valid answer only to the FIRST hop of a conditional request;
      // anywhere else (no If-Modified-Since sent, or a later redirect hop) it is a protocol error, failed fast.
      if (response.status === 304) {
        if (hop === 0 && options.ifModifiedSince !== undefined) {
          return { url: canonical, text: '', lastModified: options.ifModifiedSince, notModified: true };
        }
        throw new AppError({
          type: ErrorType.NETWORK_ERROR,
          message: `Claude Code docs page ${canonical} answered 304 Not Modified to a request that was not a first-hop conditional request.`,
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
        validateRedirectTarget(next.toString());
        currentUrl = next.toString();
        continue;
      }
      const { text: bodyText, finalUrl, lastModified: finalLastModified } = await fetchTextWithLimits(currentUrl, { headers: noCacheHeaders(), redirect: 'follow' }, maxBytes, () => Promise.resolve(response));
      // Revalidate the final URL after following redirects.
      validateRedirectTarget(finalUrl);
      text = bodyText;
      lastModified = finalLastModified;
      break;
    }
    // WHY: fail fast. Falling out of the loop with no body means every hop was a
    // same-host redirect; returning '' would hand an empty page to scoring or
    // to the caller as if it were content (later a misleading PARSE_ERROR).
    if (text === undefined) {
      throw new AppError({
        type: ErrorType.NETWORK_ERROR,
        message: `Claude Code docs page ${canonical} redirected 5 times on the docs host without settling (last target ${currentUrl}); a redirect loop, not retried.`,
        suggestions: ['Retry later; the docs host is redirecting in a loop.', 'Check the URL with the cc-docs index for the page current location.'],
      });
    }
    return { url: canonical, text, lastModified, notModified: false };
  })();
  options.inflight?.set(canonical, promise);
  try {
    return await promise;
  } finally {
    // Drop after settlement: no cache across calls.
    options.inflight?.delete(canonical);
  }
}
