// A deliberate non-ASCII test fixture.
// cspell:ignore héllo
/**
 * Behavioural tests for src/utils/http-client.ts against a mocked global fetch (TRDD-LLK9H3EW).
 * WHY mocked fetch + real Response objects: the retry, timeout, body-cap and stats logic lives in the client, so the
 * tests drive the real client and only replace the network. The fetch mock emulates what undici does on abort (rejects
 * the pending fetch, and errors a streaming body, with signal.reason), so a timeout that is not armed during the body
 * read leaves the test hanging and failing instead of passing.
 */
import { httpClient } from '../../src/utils/http-client.js';
import { globalRateLimiter } from '../../src/utils/rate-limiter.js';
import { ERROR_MESSAGES, HTTP_BODY_MAX_BYTES } from '../../src/utils/constants.js';
import { ErrorType } from '../../src/types/error.js';
import { readJsonBodyBounded } from '../../src/tools/get-sample-code.js';

// WHY short per-test timeout: a broken retry/timeout/cap must fail in seconds, not after the 120 s suite default.
jest.setTimeout(10000);

const mockFetch = global.fetch as jest.Mock;
const URL_OK = 'https://example.com/api';
const FAST = { retries: 2, retryDelay: 1 } as const;

const jsonResponse = (data: unknown, status = 200): Response => new Response(JSON.stringify(data), { status });

/** fetch mock: the pending fetch rejects with signal.reason when the request signal aborts (undici behaviour). */
const stallHeaders = (): void => {
  mockFetch.mockImplementation((_url: string, init: RequestInit) => new Promise((_resolve, reject) => {
    init.signal?.addEventListener('abort', () => reject(init.signal?.reason as Error), { once: true });
  }));
};

/** Response whose headers arrived but whose body never produces data; the body errors with signal.reason on abort. */
const stallBody = (): void => {
  mockFetch.mockImplementation((_url: string, init: RequestInit) => {
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        init.signal?.addEventListener('abort', () => controller.error(init.signal?.reason), { once: true });
      },
    });
    return Promise.resolve(new Response(stream, { status: 200 }));
  });
};

/** Response with an endless 1 MiB-chunk body; reports how many chunks were pulled and whether the reader cancelled it. */
const endlessBody = (): { pulled: () => number; cancelled: () => boolean } => {
  let pulled = 0;
  let cancelled = false;
  const chunk = new Uint8Array(1024 * 1024);
  mockFetch.mockImplementation(() => {
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulled++;
        controller.enqueue(chunk);
      },
      cancel() {
        cancelled = true;
      },
    });
    return Promise.resolve(new Response(stream, { status: 200 }));
  });
  return { pulled: () => pulled, cancelled: () => cancelled };
};

describe('httpClient behaviour (mocked fetch)', () => {
  beforeEach(() => {
    mockFetch.mockReset();
    httpClient.resetStats();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('retry', () => {
    it('retries a 503 and returns the following 200', async () => {
      mockFetch
        .mockResolvedValueOnce(new Response('busy', { status: 503 }))
        .mockResolvedValueOnce(jsonResponse({ ok: true }));

      await expect(httpClient.getJson(URL_OK, FAST)).resolves.toEqual({ ok: true });

      expect(mockFetch).toHaveBeenCalledTimes(2);
    });

    it('does not retry a 404', async () => {
      mockFetch.mockResolvedValue(new Response('missing', { status: 404 }));

      await expect(httpClient.get(URL_OK, { retries: 3, retryDelay: 1 })).rejects.toThrow(ERROR_MESSAGES.NOT_FOUND);

      expect(mockFetch).toHaveBeenCalledTimes(1);
    });

    it('types a 404 from getJson as NOT_FOUND', async () => {
      mockFetch.mockResolvedValue(new Response('missing', { status: 404 }));

      await expect(httpClient.getJson(URL_OK, FAST)).rejects.toMatchObject({ type: ErrorType.NOT_FOUND });

      expect(mockFetch).toHaveBeenCalledTimes(1);
    });

    it('throws the last error once retries are exhausted (retries + 1 attempts)', async () => {
      mockFetch.mockImplementation(() => Promise.resolve(new Response('down', { status: 503 })));

      await expect(httpClient.get(URL_OK, FAST)).rejects.toThrow('HTTP 503');

      expect(mockFetch).toHaveBeenCalledTimes(3);
    });

    it('retries a non-404 client error such as 400 until retries run out', async () => {
      mockFetch.mockImplementation(() => Promise.resolve(new Response('bad', { status: 400 })));

      await expect(httpClient.get(URL_OK, FAST)).rejects.toThrow('HTTP 400');

      // WHY 3: only 404 short-circuits the loop; every other failure is retried until retries run out.
      expect(mockFetch).toHaveBeenCalledTimes(3);
    });
  });

  describe('timeout', () => {
    it('aborts a request whose headers never arrive', async () => {
      stallHeaders();

      await expect(httpClient.get(URL_OK, { timeout: 30, retries: 0 })).rejects.toThrow('Request timed out after 30ms');

      expect(mockFetch).toHaveBeenCalledTimes(1);
    });

    it('aborts getText whose body stalls after the headers arrived', async () => {
      stallBody();

      await expect(httpClient.getText(URL_OK, { timeout: 30, retries: 0 })).rejects.toThrow('Request timed out after 30ms');
    });

    it('aborts getJson whose body stalls after the headers arrived', async () => {
      stallBody();

      await expect(httpClient.getJson(URL_OK, { timeout: 30, retries: 0 })).rejects.toThrow('Request timed out after 30ms');
    });

    it('aborts a stalled body when the caller signal fires', async () => {
      stallBody();
      const controller = new AbortController();
      setTimeout(() => controller.abort(), 30);

      // WHY /aborted/: queue wrapping turns the DOMException reason into an Error whose message is "AbortError: This operation was aborted".
      await expect(httpClient.getText(URL_OK, { timeout: 5000, retries: 0, signal: controller.signal })).rejects.toThrow(/aborted/i);
    });
  });

  describe('body cap', () => {
    it('refuses a getJson body over HTTP_BODY_MAX_BYTES and stops reading it', async () => {
      const probe = endlessBody();

      await expect(httpClient.getJson(URL_OK, { retries: 0 })).rejects.toMatchObject({
        type: ErrorType.NETWORK_ERROR,
        message: expect.stringContaining(`exceeds the ${HTTP_BODY_MAX_BYTES} byte limit`),
      });

      expect(probe.cancelled()).toBe(true);
      // The 33rd MiB chunk crosses the cap; allow the stream's own read-ahead, but never an unbounded read.
      expect(probe.pulled()).toBeLessThan(HTTP_BODY_MAX_BYTES / (1024 * 1024) + 5);
    });

    it('refuses a getText body over HTTP_BODY_MAX_BYTES and stops reading it', async () => {
      const probe = endlessBody();

      await expect(httpClient.getText(URL_OK, { retries: 0 })).rejects.toThrow(`exceeds the ${HTTP_BODY_MAX_BYTES} byte limit`);

      expect(probe.cancelled()).toBe(true);
      expect(probe.pulled()).toBeLessThan(HTTP_BODY_MAX_BYTES / (1024 * 1024) + 5);
    });
  });

  describe('body reads', () => {
    it('returns the text body from getText', async () => {
      mockFetch.mockResolvedValue(new Response('héllo', { status: 200 }));

      await expect(httpClient.getText(URL_OK, FAST)).resolves.toBe('héllo');
    });

    it('falls back to response.json() for a response with no body stream', async () => {
      mockFetch.mockResolvedValue({ ok: true, status: 200, headers: new Headers(), json: () => Promise.resolve({ fallback: 1 }) });

      await expect(httpClient.getJson(URL_OK, FAST)).resolves.toEqual({ fallback: 1 });
    });
  });

  describe('stats and rate limit', () => {
    it('counts a request once, with its status and domain, however many attempts it took', async () => {
      mockFetch
        .mockResolvedValueOnce(new Response('busy', { status: 503 }))
        .mockResolvedValueOnce(jsonResponse({ ok: true }));

      await httpClient.getJson(URL_OK, FAST);

      const stats = httpClient.getPerformanceStats();
      expect(stats.totalRequests).toBe(1);
      expect(stats.requestsByDomain['example.com']).toBe(1);
      expect(stats.requestsByStatus[503]).toBe(1);
      expect(stats.requestsByStatus[200]).toBe(1);
    });

    it('counts a request that exhausted its retries as failed', async () => {
      mockFetch.mockImplementation(() => Promise.resolve(new Response('down', { status: 503 })));

      await expect(httpClient.get(URL_OK, FAST)).rejects.toThrow('HTTP 503');

      const stats = httpClient.getPerformanceStats();
      expect(stats.totalRequests).toBe(1);
      expect(stats.failedRequests).toBe(1);
    });

    it('refuses the request without calling fetch when the rate limiter says no', async () => {
      jest.spyOn(globalRateLimiter, 'canMakeRequest').mockReturnValue(false);

      await expect(httpClient.get(URL_OK, FAST)).rejects.toThrow('Rate limit exceeded');
      await expect(httpClient.getJson(URL_OK, FAST)).rejects.toThrow('Rate limit exceeded');

      expect(mockFetch).not.toHaveBeenCalled();
      expect(httpClient.getPerformanceStats().totalRequests).toBe(0);
    });
  });
});

describe('readJsonBodyBounded (get_sample_code body read)', () => {
  const streamResponse = (stream: ReadableStream<Uint8Array>): Response => new Response(stream, { status: 200 });

  it('parses a JSON body', async () => {
    await expect(readJsonBodyBounded(new Response('{"a":1}'))).resolves.toEqual({ a: 1 });
  });

  it('falls back to response.json() for a response with no body stream', async () => {
    const double = { body: null, json: () => Promise.resolve({ fallback: true }) } as unknown as Response;

    await expect(readJsonBodyBounded(double)).resolves.toEqual({ fallback: true });
  });

  it('refuses a body over HTTP_BODY_MAX_BYTES and cancels the stream', async () => {
    let cancelled = false;
    const chunk = new Uint8Array(1024 * 1024);
    const response = streamResponse(new ReadableStream<Uint8Array>({
      pull(controller) {
        controller.enqueue(chunk);
      },
      cancel() {
        cancelled = true;
      },
    }));

    await expect(readJsonBodyBounded(response)).rejects.toMatchObject({
      type: ErrorType.NETWORK_ERROR,
      message: expect.stringContaining(`exceeds the ${HTTP_BODY_MAX_BYTES} byte limit`),
    });

    expect(cancelled).toBe(true);
  });

  it('rejects a stalled body with a TIMEOUT error after the deadline and cancels the stream', async () => {
    let cancelled = false;
    const response = streamResponse(new ReadableStream<Uint8Array>({
      cancel() {
        cancelled = true;
      },
    }));

    await expect(readJsonBodyBounded(response, 30)).rejects.toMatchObject({
      type: ErrorType.TIMEOUT,
      message: ERROR_MESSAGES.TIMEOUT,
    });

    expect(cancelled).toBe(true);
  });
});
