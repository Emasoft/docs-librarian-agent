/**
 * TRDD-U2RD1RG6 increment 1 - fetcher for Apple's release-notes JSON (developer.apple.com DocC data endpoint).
 *
 * Every call fetches fresh: no disk cache, no conditional request (user/orchestrator decision 2026-11-01, because pages
 * are 15 to 46 KB and a 304 saves only the body, not the round trip). The `fetchImpl` seam lets tests run this real code
 * against a fake server.
 */

import { AppError, ErrorType } from '../../types/error.js';
import { REQUEST_CONFIG } from '../../utils/constants.js';

/** The only URL prefix this fetcher may request. */
export const APPLE_SDK_DATA_BASE = 'https://developer.apple.com/tutorials/data/documentation/';

/** Maximum response size in bytes; the real pages are under 50 KB, so 4 MB only stops a runaway response. */
const MAX_BYTES = 4 * 1024 * 1024;

export interface AppleSdkFetchOptions {
  /** Test seam; defaults to the global fetch. */
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
  /** Deadline in ms; defaults to REQUEST_CONFIG.TIMEOUT. */
  timeoutMs?: number;
}

/**
 * Accept only https://developer.apple.com/tutorials/data/documentation/<path>.json with no credentials, port, query or
 * fragment. WHY strict: the URL is built from index data, so an unexpected host or path must fail instead of being
 * fetched (SSRF guard, same stance as the cc-docs host allowlist).
 */
export function validateAppleSdkUrl(rawUrl: string): string {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new AppError({ type: ErrorType.INVALID_INPUT, message: `Not a valid URL: ${rawUrl}` });
  }
  const ok =
    url.protocol === 'https:' &&
    url.hostname === 'developer.apple.com' &&
    url.port === '' &&
    url.username === '' &&
    url.password === '' &&
    url.search === '' &&
    url.hash === '' &&
    url.pathname.startsWith('/tutorials/data/documentation/') &&
    url.pathname.endsWith('.json') &&
    !url.pathname.includes('..');
  if (!ok) {
    throw new AppError({
      type: ErrorType.INVALID_INPUT,
      message: `Refusing to fetch ${rawUrl}: only ${APPLE_SDK_DATA_BASE}<path>.json is allowed.`,
    });
  }
  return url.toString();
}

/**
 * Fetch one Apple release-notes JSON document and parse it. Fails fast: any status other than 200 (a redirect, a 304,
 * a 404, a 5xx), an oversized body or a non-JSON body throws; there is no retry and no stale fallback.
 */
/**
 * Read a streamed body with a running byte count and stop at the limit. WHY: response.text() buffers the whole body before
 * any size check. (cc-docs/live-index.ts has the same reader but does not export it and is outside this increment's files.)
 */
async function readBoundedText(body: ReadableStream<Uint8Array>, url: string): Promise<string> {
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
      if (total > MAX_BYTES) {
        throw new AppError({ type: ErrorType.NETWORK_ERROR, message: `Apple release notes response for ${url} exceeds the ${MAX_BYTES} byte limit.` });
      }
      parts.push(decoder.decode(value, { stream: true }));
    }
    parts.push(decoder.decode());
    return parts.join('');
  } finally {
    if (!completed) {
      // WHY: stop the download on the size error or a read error; a cancel failure must not replace the error being thrown.
      try {
        await reader.cancel();
      } catch {
        // intentionally swallowed: see WHY above
      }
    }
    reader.releaseLock();
  }
}

/**
 * Fetch one Apple release-notes JSON document and parse it. Fails fast: any status other than 200 (a redirect, a 304,
 * a 404, a 5xx), an oversized body, a deadline overrun or a non-JSON body throws; there is no retry and no stale fallback.
 */
export async function fetchAppleSdkJson(rawUrl: string, options: AppleSdkFetchOptions = {}): Promise<unknown> {
  const url = validateAppleSdkUrl(rawUrl);
  options.signal?.throwIfAborted();
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  // WHY a default deadline: without one a stalled connection hangs the tool call forever; the caller's signal still wins when it fires first.
  const timeout = AbortSignal.timeout(options.timeoutMs ?? REQUEST_CONFIG.TIMEOUT);
  const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout;
  const failTimeout = (): AppError => new AppError({ type: ErrorType.TIMEOUT, message: `Apple release notes request for ${url} timed out.`, suggestions: ['Retry the request.'] });
  let response: Response;
  try {
    response = await fetchImpl(url, {
      // WHY no-cache: Apple's CDN serves max-age=300; the notes are edited in place during betas and the user wants current text.
      headers: { 'Cache-Control': 'no-cache' },
      // WHY manual: a redirect would leave the allowlisted path unchecked; it is reported as a named error below.
      redirect: 'manual',
      signal,
    });
  } catch (error) {
    if (timeout.aborted) {
      throw failTimeout();
    }
    throw new AppError({
      type: ErrorType.NETWORK_ERROR,
      message: `Apple release notes fetch failed for ${url}: ${error instanceof Error ? error.message : String(error)}`,
      suggestions: ['Retry the request; no cached or stale fallback is used.'],
    });
  }
  if (response.status >= 300 && response.status < 400) {
    // WHY named and not followed: a redirect target is outside the allowlist check; the user sees where Apple pointed.
    throw new AppError({
      type: ErrorType.NETWORK_ERROR,
      message: `Apple redirected ${url} to ${response.headers.get('Location') ?? '(no Location header)'}; not followed.`,
    });
  }
  if (response.status !== 200) {
    throw new AppError({
      type: response.status === 404 ? ErrorType.NOT_FOUND : ErrorType.NETWORK_ERROR,
      message: `Apple release notes request for ${url} answered HTTP ${response.status}, expected 200.`,
      suggestions: ['Retry the request; no cached or stale fallback is used.'],
    });
  }
  // WHY declared length first: reject an oversized body without downloading it.
  const declared = Number(response.headers.get('Content-Length'));
  if (Number.isFinite(declared) && declared > MAX_BYTES) {
    throw new AppError({ type: ErrorType.NETWORK_ERROR, message: `Apple release notes response for ${url} declares ${declared} bytes, over the ${MAX_BYTES} byte limit.` });
  }
  let text: string;
  try {
    text = response.body ? await readBoundedText(response.body, url) : await response.text();
  } catch (error) {
    if (timeout.aborted) {
      throw failTimeout();
    }
    throw error;
  }
  if (Buffer.byteLength(text, 'utf8') > MAX_BYTES) {
    throw new AppError({ type: ErrorType.NETWORK_ERROR, message: `Apple release notes response for ${url} exceeds the ${MAX_BYTES} byte limit.` });
  }
  try {
    return JSON.parse(text) as unknown;
  } catch (error) {
    throw new AppError({
      type: ErrorType.PARSE_ERROR,
      message: `Apple release notes response for ${url} is not valid JSON.`,
      originalError: error instanceof Error ? error : undefined,
    });
  }
}
