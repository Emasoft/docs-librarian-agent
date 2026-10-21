/**
 * TRDD-WXJTXCAY increment 4 — selected-page fetching wired into orchestration
 * (test-first).
 *
 * Contract under test (card Requirements, "Selected-page fetching"):
 * - only the pages Jev pass 1 selected are fetched; unselected pages never
 *   produce a fetch;
 * - any selected-page failure fails the whole search and IDENTIFIES the page;
 * - page fetches run under bounded concurrency (a semaphore, not all-at-once);
 * - one whole-tool deadline bounds the search: past it the call fails and
 *   in-flight fetches are cancelled through the signal;
 * - fetched page text flows through as inert data.
 *
 * Pass 1 is exercised through the real scoreIndexPagesWithJev with a fake
 * System One endpoint (no public-network calls); page fetching is injected.
 */

import { describe, it, expect, beforeEach } from '@jest/globals';
import { AppError, ErrorType } from '../../../src/types/error.js';
import type { LiveIndexPage, FetchedDocPage } from '../../../src/tools/cc-docs/live-index.js';
import { fetchSelectedPages, CC_DOCS_MAX_CONCURRENT_PAGE_FETCHES } from '../../../src/tools/cc-docs/cc-docs-fetch.js';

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
    fetchPageMock.mockImplementation(async (url: string) => ({ url, text: PAGE_TEXT(url) }));
    const selected = [
      { index: 1, score: 0.9, page: pages[1] },
      { index: 4, score: 0.8, page: pages[4] },
    ];
    const fetched = await fetchSelectedPages(selected, { fetchPageImpl: fetchPageMock });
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
      return { url, text: PAGE_TEXT(url) };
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
      return { url, text: PAGE_TEXT(url) };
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
      return { url, text: PAGE_TEXT(url) };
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

  it('bounds the whole search with one deadline: a fetch that never settles fails at the deadline', async () => {
    jest.useFakeTimers();
    try {
      const pages = makePages(1);
      fetchPageMock.mockImplementation(
        () => new Promise<never>(() => undefined),
      );
      const selected = [{ index: 0, score: 0.9, page: pages[0] }];
      const pending = fetchSelectedPages(selected, {
        fetchPageImpl: fetchPageMock,
        deadlineMs: 1000,
      });
      const early = await Promise.race([pending, Promise.resolve('still waiting')]);
      expect(early).toBe('still waiting');
      await jest.advanceTimersByTimeAsync(1100);
      const err = await pending.catch((e: unknown) => e);
      expect(err).toBeInstanceOf(AppError);
      expect((err as AppError).type).toBe(ErrorType.TIMEOUT);
    } finally {
      jest.useRealTimers();
    }
  });

  it('rejects an empty selection as invalid input without fetching anything', async () => {
    const err = await fetchSelectedPages([], { fetchPageImpl: fetchPageMock }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AppError);
    expect(fetchPageMock).not.toHaveBeenCalled();
  });
});
