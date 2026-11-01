/**
 * TRDD-WXJTXCAY increment 4 — selected-page fetching wired into orchestration
 * (test-first).
 *
 * Contract under test (card Requirements, "Selected-page fetching"):
 * - only the pages Jev pass 1 selected are fetched; unselected pages never
 *   produce a fetch;
 * - any selected-page failure fails the whole search and IDENTIFIES the page;
 * - page fetches run under bounded concurrency (a semaphore, not all-at-once);
 * - NO deadline of its own (the search handler owns the single whole-tool deadline and passes its signal);
 * - fetched page text flows through as inert data.
 *
 * Pass 1 is exercised through the real scoreIndexPagesWithJev with a fake
 * System One endpoint (no public-network calls); page fetching is injected.
 */

import { describe, it, expect, beforeEach } from '@jest/globals';
import { AppError, ErrorType } from '../../../src/types/error.js';
import { CcDocsOffHostRedirectError, type LiveIndexPage, type FetchedDocPage } from '../../../src/tools/cc-docs/live-index.js';
import { fetchSelectedPages } from '../../../src/tools/cc-docs/cc-docs-fetch.js';
import { CC_DOCS_MAX_CONCURRENT_PAGE_FETCHES } from '../../../src/utils/constants.js';

const makePages = (n: number): LiveIndexPage[] =>
  Array.from({ length: n }, (_, i) => ({
    url: `https://code.claude.com/docs/en/page-${i}.md`,
    title: `Page ${i}`,
    topic: `Topics/Section ${i}`,
    topicPaths: [`Topics/Section ${i}`],
    summary: `Summary ${i}`,
  }));

const PAGE_TEXT = (title: string): string => `# ${title}\n\nBody of ${title}.\n`;

describe('fetchSelectedPages (TRDD-WXJTXCAY increment 4)', () => {
  let fetchPageMock: jest.Mock<Promise<FetchedDocPage>, [url: string, options?: { signal?: AbortSignal }]>;

  beforeEach(() => {
    fetchPageMock = jest.fn<Promise<FetchedDocPage>, [url: string, options?: { signal?: AbortSignal }]>();
  });

  it('fetches ONLY the selected pages: unselected pages are never fetched', async () => {
    const pages = makePages(6);
    fetchPageMock.mockImplementation(async (url: string) => ({ url, text: PAGE_TEXT(url), lastModified: null, notModified: false }));
    const selected = [
      { index: 1, score: 0.9, page: pages[1] },
      { index: 4, score: 0.8, page: pages[4] },
    ];
    const { fetched } = await fetchSelectedPages(selected, { fetchPageImpl: fetchPageMock });
    const fetchedUrls = fetchPageMock.mock.calls.map(c => c[0]);
    expect(fetchedUrls.sort()).toEqual([
      'https://code.claude.com/docs/en/page-1.md',
      'https://code.claude.com/docs/en/page-4.md',
    ]);
    expect(fetched).toHaveLength(2);
    expect(fetched[0]?.page.url).toBe('https://code.claude.com/docs/en/page-1.md');
    expect(fetched[0]?.text).toBe(PAGE_TEXT('https://code.claude.com/docs/en/page-1.md'));
    expect(fetched[0]?.score).toBe(0.9);
  });

  it('fails the whole search when one selected page fails, and identifies the page', async () => {
    const pages = makePages(3);
    fetchPageMock.mockImplementation(async (url: string) => {
      if (url === 'https://code.claude.com/docs/en/page-2.md') {
        throw new AppError({ type: ErrorType.NETWORK_ERROR, message: 'page fetch failed for page-2' });
      }
      return { url, text: PAGE_TEXT(url), lastModified: null, notModified: false };
    });
    const selected = [
      { index: 0, score: 0.9, page: pages[0] },
      { index: 2, score: 0.8, page: pages[2] },
    ];
    const err = await fetchSelectedPages(selected, { fetchPageImpl: fetchPageMock }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AppError);
    const message = (err as AppError).message;
    expect(message).toContain('https://code.claude.com/docs/en/page-2.md');
    expect(message).toContain('Page 2');
  });

  it('runs page fetches under bounded concurrency (never more than the cap in flight)', async () => {
    const pages = makePages(10);
    let inFlight = 0;
    let maxInFlight = 0;
    fetchPageMock.mockImplementation(async (url: string) => {
      inFlight++;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await new Promise(resolve => setTimeout(resolve, 5));
      inFlight--;
      return { url, text: PAGE_TEXT(url), lastModified: null, notModified: false };
    });
    const selected = pages.map((page, index) => ({ index, score: 1 - index / 100, page }));
    await fetchSelectedPages(selected, { fetchPageImpl: fetchPageMock });
    expect(maxInFlight).toBe(CC_DOCS_MAX_CONCURRENT_PAGE_FETCHES);
    expect(maxInFlight).toBeLessThan(selected.length);
  });

  it('exposes the bounded-concurrency cap as an explicit constant', () => {
    expect(Number.isInteger(CC_DOCS_MAX_CONCURRENT_PAGE_FETCHES)).toBe(true);
    expect(CC_DOCS_MAX_CONCURRENT_PAGE_FETCHES).toBeGreaterThan(0);
  });

  it('aborts in-flight fetches through the cancellation signal when the caller aborts', async () => {
    const pages = makePages(2);
    const controller = new AbortController();
    const abortsSeen: Array<AbortSignal | undefined> = [];
    fetchPageMock.mockImplementation(async (url: string, options?: { signal?: AbortSignal }) => {
      abortsSeen.push(options?.signal);
      if (abortsSeen.length === 1) {
        controller.abort();
      }
      // Surface the caller's abort like a signal-aware fetch would.
      options?.signal?.throwIfAborted();
      return { url, text: PAGE_TEXT(url), lastModified: null, notModified: false };
    });
    const selected = pages.map((page, index) => ({ index, score: 1 - index / 100, page }));
    const err = await fetchSelectedPages(selected, {
      fetchPageImpl: fetchPageMock,
      signal: controller.signal,
    }).catch((e: unknown) => e);
    expect(abortsSeen[0]).toBeDefined();
    expect((err as Error).name).toBe('AbortError');
  });

  it('pre-checks the signal and never starts a fetch when the caller already aborted', async () => {
    const controller = new AbortController();
    controller.abort();
    const selected = [{ index: 0, score: 0.9, page: makePages(1)[0] }];
    await expect(
      fetchSelectedPages(selected, { fetchPageImpl: fetchPageMock, signal: controller.signal }),
    ).rejects.toThrow();
    expect(fetchPageMock).not.toHaveBeenCalled();
  });

  it('fetch-caller-abort-in-flight: a caller abort cancels the request already running and rejects with the caller reason, not NETWORK_ERROR', async () => {
    const controller = new AbortController();
    const seen: Array<AbortSignal | null | undefined> = [];
    // Behaves like the real fetch: never settles by itself, rejects with the signal's reason when aborted.
    const fetchImpl = ((_url: string, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        seen.push(init?.signal);
        init?.signal?.addEventListener('abort', () => reject(init.signal?.reason as Error), { once: true });
      })) as unknown as typeof fetch;
    const selected = [{ index: 0, score: 0.9, page: makePages(1)[0] }];
    const pending = fetchSelectedPages(selected, { fetchImpl, signal: controller.signal });
    await new Promise(resolve => setImmediate(resolve));
    expect(seen).toHaveLength(1);
    const reason = new Error('caller gave up');
    controller.abort(reason);
    const err = await pending.catch((e: unknown) => e);
    expect(seen[0]?.aborted).toBe(true);
    expect(err).toBe(reason);
  });

  it('fetch-names-failing-page: the failure names the page that failed FIRST, not an earlier page that failed later while still in flight', async () => {
    const pages = makePages(4);
    // Page 3 fails first; page 1 is still in flight and fails afterwards. selected.find would name page 1 (the first
    // page without a result) together with page 3's error text.
    const late: { reject?: (e: unknown) => void } = {};
    fetchPageMock.mockImplementation(async (url: string) => {
      const n = Number(/page-(\d+)\.md/.exec(url)?.[1]);
      if (n === 3) {
        throw new AppError({ type: ErrorType.NETWORK_ERROR, message: 'boom-3' });
      }
      if (n === 1) {
        await new Promise<never>((_resolve, reject) => {
          late.reject = reject;
        });
      }
      return { url, text: PAGE_TEXT(url), lastModified: null, notModified: false };
    });
    const selected = pages.map((page, index) => ({ index, score: 1 - index / 100, page }));
    const pending = fetchSelectedPages(selected, { fetchPageImpl: fetchPageMock });
    await new Promise(resolve => setImmediate(resolve));
    late.reject?.(new AppError({ type: ErrorType.NETWORK_ERROR, message: 'boom-1' }));
    const err = await pending.catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AppError);
    expect((err as AppError).message).toContain('https://code.claude.com/docs/en/page-3.md');
    expect((err as AppError).message).toContain('boom-3');
    expect((err as AppError).message).not.toContain('page-1.md');
  });

  it('fetch-aborts-siblings-on-first-failure: the first page failure cancels the sibling fetch still in flight', async () => {
    const pages = makePages(2);
    let siblingSignal: AbortSignal | undefined;
    fetchPageMock.mockImplementation(async (url: string, options?: { signal?: AbortSignal }) => {
      if (url.endsWith('page-0.md')) {
        throw new AppError({ type: ErrorType.NETWORK_ERROR, message: 'boom-0' });
      }
      siblingSignal = options?.signal;
      // Hangs like a real fetch: settles only when its signal aborts. Without the early abort this never settles.
      return new Promise<FetchedDocPage>((_resolve, reject) => {
        options?.signal?.addEventListener('abort', () => reject(options.signal?.reason as Error), { once: true });
      });
    });
    const selected = pages.map((page, index) => ({ index, score: 1 - index / 100, page }));
    const err = await fetchSelectedPages(selected, { fetchPageImpl: fetchPageMock }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AppError);
    expect((err as AppError).message).toContain('https://code.claude.com/docs/en/page-0.md');
    expect((err as AppError).message).toContain('boom-0');
    expect(siblingSignal?.aborted).toBe(true);
  }, 2000);
  it('fetch-returns-raw-text: the returned text still holds the injected Documentation Index blockquote (stripping happens once, in resolvePageSections)', async () => {
    const raw = '> ## Documentation Index\n> Fetch the complete documentation index at: https://code.claude.com/docs/llms.txt\n> Use this file to discover all available pages before exploring further.\n\n# Page 0\n\nBody.\n';
    fetchPageMock.mockImplementation(async (url: string) => ({ url, text: raw, lastModified: null, notModified: false }));
    const selected = [{ index: 0, score: 0.9, page: makePages(1)[0] }];
    const { fetched } = await fetchSelectedPages(selected, { fetchPageImpl: fetchPageMock });
    expect(fetched[0]?.text).toBe(raw);
    expect(fetched[0]?.text).toContain('Documentation Index');
  });
  it('fetch-moved-page-typed: an off-host redirect is a moved result; a non-docs path on the same host, an HTTPS downgrade and a network error still throw', async () => {
    const routes: Record<string, () => Response | Promise<Response>> = {
      'page-0': () => new Response('', { status: 307, headers: { Location: 'https://claude.com/docs/claude-tag' } }),
      'page-1': () => new Response('', { status: 307, headers: { Location: 'https://code.claude.com/pricing/elsewhere.md' } }),
      'page-2': () => new Response('', { status: 307, headers: { Location: 'http://claude.com/docs/claude-tag' } }),
      'page-3': () => Promise.reject(new TypeError('connection reset')),
    };
    const fetchImpl = ((input: string) => {
      const slug = /(page-\d)\.md/.exec(String(input))?.[1] ?? '';
      return Promise.resolve(routes[slug]());
    }) as unknown as typeof fetch;
    const pages = makePages(4);
    const only = (i: number) => [{ index: i, score: 0.9, page: pages[i] }];

    const moved = await fetchSelectedPages(only(0), { fetchImpl });
    expect(moved.fetched).toEqual([]);
    expect(moved.moved).toHaveLength(1);
    expect(moved.moved[0]?.page.url).toBe('https://code.claude.com/docs/en/page-0.md');
    expect(moved.moved[0]?.targetUrl).toBe('https://claude.com/docs/claude-tag');

    const samehost = await fetchSelectedPages(only(1), { fetchImpl }).catch((e: unknown) => e);
    expect(samehost).toBeInstanceOf(AppError);
    expect((samehost as AppError).message).toContain('must be under /docs/en/');
    const downgrade = await fetchSelectedPages(only(2), { fetchImpl }).catch((e: unknown) => e);
    expect(downgrade).toBeInstanceOf(AppError);
    expect((downgrade as AppError).message).toContain('must use HTTPS');
    const network = await fetchSelectedPages(only(3), { fetchImpl }).catch((e: unknown) => e);
    expect(network).toBeInstanceOf(AppError);
    expect((network as AppError).type).toBe(ErrorType.NETWORK_ERROR);
    expect((network as AppError).message).toContain('connection reset');
  });

  it('fetch-moved-does-not-abort-siblings: a moved page leaves the slow healthy sibling running and both come back, in selection order', async () => {
    const pages = makePages(3);
    let siblingSignal: AbortSignal | undefined;
    let release: (() => void) | undefined;
    fetchPageMock.mockImplementation(async (url: string, options?: { signal?: AbortSignal }) => {
      if (url.endsWith('page-0.md')) {
        throw new CcDocsOffHostRedirectError('https://claude.com/docs/claude-tag', 'claude.com');
      }
      if (url.endsWith('page-1.md')) {
        siblingSignal = options?.signal;
        await new Promise<void>(resolve => {
          release = resolve;
        });
      }
      return { url, text: PAGE_TEXT(url), lastModified: null, notModified: false };
    });
    const selected = pages.map((page, index) => ({ index, score: 1 - index / 100, page }));
    const pending = fetchSelectedPages(selected, { fetchPageImpl: fetchPageMock });
    await new Promise(resolve => setImmediate(resolve));
    // The moved page has settled by now; the healthy sibling must still be live.
    expect(siblingSignal).toBeDefined();
    expect(siblingSignal?.aborted).toBe(false);
    release?.();
    const result = await pending;
    expect(result.moved.map(m => m.page.url)).toEqual(['https://code.claude.com/docs/en/page-0.md']);
    expect(result.fetched.map(f => f.page.url)).toEqual([
      'https://code.claude.com/docs/en/page-1.md',
      'https://code.claude.com/docs/en/page-2.md',
    ]);
  }, 2000);
  it('fetch-moved-plus-real-failure: a moved page next to a page with a real network error still rejects, and the error names the failing page, not the moved one', async () => {
    const pages = makePages(3);
    fetchPageMock.mockImplementation(async (url: string) => {
      if (url.endsWith('page-0.md')) {
        throw new CcDocsOffHostRedirectError('https://claude.com/docs/claude-tag', 'claude.com');
      }
      if (url.endsWith('page-1.md')) {
        throw new AppError({ type: ErrorType.NETWORK_ERROR, message: 'boom-1' });
      }
      return { url, text: PAGE_TEXT(url), lastModified: null, notModified: false };
    });
    const selected = pages.map((page, index) => ({ index, score: 1 - index / 100, page }));
    const err = await fetchSelectedPages(selected, { fetchPageImpl: fetchPageMock }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AppError);
    expect((err as AppError).message).toContain('https://code.claude.com/docs/en/page-1.md');
    expect((err as AppError).message).toContain('boom-1');
    expect((err as AppError).message).not.toContain('page-0.md');
  });

  it('fetch-abort-wins-over-moved: a caller abort racing a moved page rejects with the caller reason, not a moved result', async () => {
    const controller = new AbortController();
    const reason = new Error('caller gave up');
    fetchPageMock.mockImplementation(async () => {
      controller.abort(reason);
      throw new CcDocsOffHostRedirectError('https://claude.com/docs/claude-tag', 'claude.com');
    });
    const selected = [{ index: 0, score: 0.9, page: makePages(1)[0] }];
    const err = await fetchSelectedPages(selected, { fetchPageImpl: fetchPageMock, signal: controller.signal }).catch((e: unknown) => e);
    expect(err).toBe(reason);
  });

  it('redirect-subdomain-and-trailing-dot-are-moved: an HTTPS subdomain of the docs host and a trailing-dot docs host are reported as moved, never fetched', async () => {
    const targets: Record<string, string> = {
      'page-0': 'https://www.code.claude.com/docs/en/page-0.md',
      'page-1': 'https://code.claude.com./docs/en/page-1.md',
    };
    const requested: string[] = [];
    const fetchImpl = ((input: string) => {
      requested.push(String(input));
      const slug = /(page-\d)\.md/.exec(String(input))?.[1] ?? '';
      return Promise.resolve(new Response('', { status: 307, headers: { Location: targets[slug] } }));
    }) as unknown as typeof fetch;
    const pages = makePages(2);
    for (const i of [0, 1]) {
      requested.length = 0;
      const result = await fetchSelectedPages([{ index: i, score: 0.9, page: pages[i] }], { fetchImpl });
      expect(result.fetched).toEqual([]);
      expect(result.moved).toHaveLength(1);
      expect(result.moved[0]?.targetUrl).toBe(targets[`page-${i}`]);
      // Only the original docs URL was requested: the target is display text, never followed.
      expect(requested).toHaveLength(1);
    }
  });
  it('rejects an empty selection as invalid input without fetching anything', async () => {
    const err = await fetchSelectedPages([], { fetchPageImpl: fetchPageMock }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AppError);
    expect(fetchPageMock).not.toHaveBeenCalled();
  });
});
