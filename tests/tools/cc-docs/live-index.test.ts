/**
 * TRDD-WXJTXCAY increment 1 — live-index fetch safety.
 *
 * Contract under test (card Requirements, "Freshness and safety"):
 * - every fetch goes to https://code.claude.com/docs/llms.txt with
 *   Cache-Control: no-cache plus a unique cache-buster;
 * - response byte and text-MIME limits are enforced;
 * - HTTPS, exact host (code.claude.com), allowed paths
 *   (/docs/en/ Markdown paths for pages), redirects and the final URL are validated;
 * - fetch/parse failure fails without stale fallback;
 * - no index/page cache across calls; duplicate canonical requests within one
 *   call are coalesced into a single fetch via a registry the caller owns, and
 *   never across calls.
 *
 * Automated tests make no public-network calls: fetch is injected.
 */

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { AppError, ErrorType } from '../../../src/types/error.js';
import {
  fetchLiveIndex,
  fetchClaudeCodeDocPage,
  parseLiveIndex,
  INDEX_URL,
  CC_DOCS_HOST,
  type FetchedDocPage,
} from '../../../src/tools/cc-docs/live-index.js';

const FIXTURE = readFileSync(
  path.join(__dirname, '../../fixtures/cc-docs-index-llms-20261019.txt'),
  'utf8',
);

/** Minimal Response double satisfying the fields the module reads. */
function makeResponse(init: {
  status?: number;
  contentType?: string;
  contentLength?: string | null;
  body?: string;
  url?: string;
  redirected?: boolean;
}): Response {
  const {
    status = 200,
    contentType = 'text/plain; charset=utf-8',
    contentLength = null,
    body = FIXTURE,
    url = 'https://code.claude.com/docs/llms.txt',
    redirected = false,
  } = init;
  const headers = new Headers({ 'Content-Type': contentType });
  if (contentLength !== null) {
    headers.set('Content-Length', contentLength);
  }
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: 'OK',
    headers,
    url,
    redirected,
    // WHY: production (undici) responses always carry a body stream, so the
    // shared double carries one too and every test exercises the streamed branch.
    body: new Response(body).body,
    text: () => Promise.resolve(body),
  } as unknown as Response;
}


/** Run fn and return the AppError it threw, or undefined when it did not throw. */
function catchAppError(fn: () => unknown): AppError | undefined {
  try {
    fn();
    return undefined;
  } catch (error) {
    if (error instanceof AppError) {
      return error;
    }
    throw error;
  }
}

describe('TRDD-WXJTXCAY increment 1 — live-index fetch safety', () => {
  let fetchMock: jest.Mock;

  beforeEach(() => {
    fetchMock = jest.fn();
  });

  describe('request shape', () => {
    it('fetches the exact llms.txt index URL with Cache-Control no-cache and a unique cache-buster', async () => {
      fetchMock.mockResolvedValueOnce(makeResponse({}));
      await fetchLiveIndex({ fetchImpl: fetchMock as unknown as typeof fetch });
      expect(fetchMock).toHaveBeenCalledTimes(1);
      const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
      expect(url.startsWith(`${INDEX_URL}?`)).toBe(true);
      const parsed = new URL(url);
      expect(parsed.origin + parsed.pathname).toBe(INDEX_URL);
      // Cache-buster: a unique query parameter is present.
      expect([...parsed.searchParams.keys()].length).toBeGreaterThan(0);
      const headers = new Headers(init.headers);
      expect(headers.get('Cache-Control')).toBe('no-cache');
    });

    it('uses a different cache-buster on each call (no cross-call reuse)', async () => {
      fetchMock.mockImplementation(() => Promise.resolve(makeResponse({})));
      await fetchLiveIndex({ fetchImpl: fetchMock as unknown as typeof fetch });
      await fetchLiveIndex({ fetchImpl: fetchMock as unknown as typeof fetch });
      expect(fetchMock).toHaveBeenCalledTimes(2);
      const [url1] = fetchMock.mock.calls[0] as [string];
      const [url2] = fetchMock.mock.calls[1] as [string];
      expect(url1).not.toBe(url2);
    });
  });

  describe('URL validation', () => {
    it('rejects a non-HTTPS URL', async () => {
      await expect(
        fetchClaudeCodeDocPage('http://code.claude.com/docs/en/overview.md', { fetchImpl: fetchMock as unknown as typeof fetch }),
      ).rejects.toBeInstanceOf(AppError);
    });

    it('rejects a non-Claude-Code host', async () => {
      await expect(
        fetchClaudeCodeDocPage('https://docs.anthropic.com/en/api/overview.md', { fetchImpl: fetchMock as unknown as typeof fetch }),
      ).rejects.toBeInstanceOf(AppError);
    });

    it('rejects a URL outside /docs/en/', async () => {
      await expect(
        fetchClaudeCodeDocPage('https://code.claude.com/docs/ja/overview.md', { fetchImpl: fetchMock as unknown as typeof fetch }),
      ).rejects.toBeInstanceOf(AppError);
    });

    it('rejects a non-Markdown path', async () => {
      await expect(
        fetchClaudeCodeDocPage('https://code.claude.com/docs/en/overview.html', { fetchImpl: fetchMock as unknown as typeof fetch }),
      ).rejects.toBeInstanceOf(AppError);
    });

    it('accepts nested /docs/en/**/*.md paths', async () => {
      fetchMock.mockResolvedValueOnce(makeResponse({
        url: 'https://code.claude.com/docs/en/guides/deep/page.md',
        body: '# Page\n\nContent',
      }));
      const page = await fetchClaudeCodeDocPage('https://code.claude.com/docs/en/guides/deep/page.md', { fetchImpl: fetchMock as unknown as typeof fetch });
      expect(page.text).toContain('Content');
    });

    it('canonicalizes by stripping query and fragment before validation', async () => {
      fetchMock.mockResolvedValueOnce(makeResponse({
        url: 'https://code.claude.com/docs/en/overview.md',
        body: '# Overview\n\nBody',
      }));
      const page = await fetchClaudeCodeDocPage('https://code.claude.com/docs/en/overview.md?ref=menu#intro', { fetchImpl: fetchMock as unknown as typeof fetch });
      expect(page.url).toBe('https://code.claude.com/docs/en/overview.md');
    });
  });

  describe('redirects and final URL', () => {
    it('follows a same-host redirect and validates the final URL', async () => {
      fetchMock
        .mockResolvedValueOnce(makeResponse({
          status: 302,
          url: 'https://code.claude.com/docs/en/renamed.md',
          redirected: true,
        }))
        .mockResolvedValueOnce(makeResponse({
          url: 'https://code.claude.com/docs/en/renamed.md',
          body: '# Renamed\n\nContent',
        }));
      const page = await fetchClaudeCodeDocPage('https://code.claude.com/docs/en/renamed.md', { fetchImpl: fetchMock as unknown as typeof fetch });
      expect(page.url).toBe('https://code.claude.com/docs/en/renamed.md');
      expect(page.text).toContain('Content');
    });

    it('fails fast with NETWORK_ERROR after 5 same-host redirects instead of returning an empty page', async () => {
      fetchMock.mockImplementation(() => {
        const response = makeResponse({ status: 302 });
        response.headers.set('Location', 'https://code.claude.com/docs/en/loop.md');
        return Promise.resolve(response);
      });
      const error = await fetchClaudeCodeDocPage('https://code.claude.com/docs/en/loop.md', { fetchImpl: fetchMock as unknown as typeof fetch }).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(AppError);
      expect((error as AppError).type).toBe(ErrorType.NETWORK_ERROR);
      expect((error as AppError).message).toContain('redirect loop');
      expect(fetchMock).toHaveBeenCalledTimes(5);
    });

    it('resolves when the 5th request settles after 4 same-host redirects', async () => {
      let calls = 0;
      fetchMock.mockImplementation(() => {
        calls += 1;
        if (calls <= 4) {
          const response = makeResponse({ status: 302 });
          response.headers.set('Location', `https://code.claude.com/docs/en/hop${calls}.md`);
          return Promise.resolve(response);
        }
        return Promise.resolve(makeResponse({ url: 'https://code.claude.com/docs/en/hop4.md', body: '# Settled\n\nFinal body' }));
      });
      const page = await fetchClaudeCodeDocPage('https://code.claude.com/docs/en/start.md', { fetchImpl: fetchMock as unknown as typeof fetch });
      expect(page.text).toContain('Final body');
      expect(fetchMock).toHaveBeenCalledTimes(5);
    });
    it('rejects a redirect that escapes the allowlist', async () => {
      fetchMock
        .mockResolvedValueOnce(makeResponse({
          status: 302,
          url: 'https://evil.example.com/docs/en/overview.md',
          redirected: true,
        }))
        .mockResolvedValueOnce(makeResponse({
          url: 'https://evil.example.com/docs/en/overview.md',
          body: 'malicious',
        }));
      await expect(
        fetchClaudeCodeDocPage('https://code.claude.com/docs/en/overview.md', { fetchImpl: fetchMock as unknown as typeof fetch }),
      ).rejects.toBeInstanceOf(AppError);
      // Only the initial fetch may have happened; the disallowed destination is never fetched.
      expect(fetchMock.mock.calls.length).toBeLessThanOrEqual(1);
    });
  });

  describe('MIME and byte limits', () => {
    it('rejects a non-text response MIME type', async () => {
      fetchMock.mockResolvedValueOnce(makeResponse({ contentType: 'application/octet-stream' }));
      await expect(
        fetchLiveIndex({ fetchImpl: fetchMock as unknown as typeof fetch }),
      ).rejects.toBeInstanceOf(AppError);
    });

    it('rejects a response exceeding the byte limit declared by Content-Length', async () => {
      fetchMock.mockResolvedValueOnce(makeResponse({ contentLength: String(64 * 1024 * 1024) }));
      await expect(
        fetchLiveIndex({ fetchImpl: fetchMock as unknown as typeof fetch }),
      ).rejects.toBeInstanceOf(AppError);
    });

    it('rejects a body that exceeds the byte limit even without Content-Length', async () => {
      const oversized = 'a'.repeat(64 * 1024 * 1024);
      fetchMock.mockResolvedValueOnce(makeResponse({ body: oversized }));
      await expect(
        fetchLiveIndex({ fetchImpl: fetchMock as unknown as typeof fetch }),
      ).rejects.toBeInstanceOf(AppError);
    });

    it('rejects an oversized text()-only response (no body stream) via the post-hoc size check', async () => {
      const textOnly = { ...makeResponse({ body: 'a'.repeat(2048) }), body: null } as unknown as Response;
      fetchMock.mockResolvedValueOnce(textOnly);
      await expect(
        fetchLiveIndex({ fetchImpl: fetchMock as unknown as typeof fetch, maxBytes: 1024 }),
      ).rejects.toBeInstanceOf(AppError);
    });
  });

  describe('failure semantics (no stale fallback)', () => {
    it('propagates a fetch failure as an AppError with no fallback data', async () => {
      fetchMock.mockRejectedValueOnce(new TypeError('fetch failed'));
      await expect(
        fetchLiveIndex({ fetchImpl: fetchMock as unknown as typeof fetch }),
      ).rejects.toMatchObject({ type: ErrorType.NETWORK_ERROR });
    });

    it('propagates a parse failure (empty index body) without fallback', async () => {
      fetchMock.mockResolvedValueOnce(makeResponse({ body: '' }));
      await expect(
        fetchLiveIndex({ fetchImpl: fetchMock as unknown as typeof fetch }),
      ).rejects.toBeInstanceOf(AppError);
    });

    it('propagates a non-2xx status without fallback', async () => {
      fetchMock.mockResolvedValueOnce(makeResponse({ status: 503 }));
      await expect(
        fetchLiveIndex({ fetchImpl: fetchMock as unknown as typeof fetch }),
      ).rejects.toBeInstanceOf(AppError);
    });
  });

  describe('no cross-call cache, coalescing within one call', () => {
    it('re-fetches the index on every call (no cache across calls)', async () => {
      fetchMock.mockImplementation(() => Promise.resolve(makeResponse({})));
      await fetchLiveIndex({ fetchImpl: fetchMock as unknown as typeof fetch });
      await fetchLiveIndex({ fetchImpl: fetchMock as unknown as typeof fetch });
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it('coalesces duplicate concurrent requests for the same canonical URL within one call', async () => {
      let resolveFirst: ((r: Response) => void) | undefined;
      fetchMock.mockImplementationOnce(() => new Promise<Response>(resolve => {
        resolveFirst = resolve;
      }));
      fetchMock.mockResolvedValueOnce(makeResponse({}));
      // One registry shared by both requests: the registry is the within-call scope.
      const inflight = new Map<string, Promise<FetchedDocPage>>();
      const first = fetchClaudeCodeDocPage('https://code.claude.com/docs/en/overview.md', { fetchImpl: fetchMock as unknown as typeof fetch, inflight });
      const second = fetchClaudeCodeDocPage('https://code.claude.com/docs/en/overview.md', { fetchImpl: fetchMock as unknown as typeof fetch, inflight });
      // Release the first (pending) request; the second must reuse it, not fetch again.
      resolveFirst?.(makeResponse({
        url: 'https://code.claude.com/docs/en/overview.md',
        body: '# Overview\n\nBody',
      }));
      const [a, b] = await Promise.all([first, second]);
      expect(a.text).toBe(b.text);
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('does not share a page fetch across calls, and one caller\'s abort does not fail another', async () => {
      const pageUrl = 'https://code.claude.com/docs/en/overview.md';
      // Call 1 hangs until its own signal aborts, then rejects; call 2 resolves.
      fetchMock.mockImplementationOnce((_url: string, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new Error('aborted by caller 1')));
      }));
      fetchMock.mockResolvedValueOnce(makeResponse({
        url: pageUrl,
        body: '# Overview\n\nBody',
      }));
      const controller1 = new AbortController();
      const controller2 = new AbortController();
      // Both calls start synchronously, each with its own signal and no shared registry.
      const call1 = fetchClaudeCodeDocPage(pageUrl, { fetchImpl: fetchMock as unknown as typeof fetch, signal: controller1.signal });
      const call2 = fetchClaudeCodeDocPage(pageUrl, { fetchImpl: fetchMock as unknown as typeof fetch, signal: controller2.signal });
      controller1.abort();
      expect(fetchMock).toHaveBeenCalledTimes(2);
      await expect(call1).rejects.toBeInstanceOf(AppError);
      await expect(call2).resolves.toMatchObject({ url: pageUrl, text: '# Overview\n\nBody' });
    });

    it('does not coalesce different canonical URLs', async () => {
      // WHY: a body stream is single-use, so each call needs a fresh response.
      fetchMock.mockImplementation(() => Promise.resolve(makeResponse({
        url: 'https://code.claude.com/docs/en/x.md',
        body: '# X\n\nBody',
      })));
      await Promise.all([
        fetchClaudeCodeDocPage('https://code.claude.com/docs/en/overview.md', { fetchImpl: fetchMock as unknown as typeof fetch }),
        fetchClaudeCodeDocPage('https://code.claude.com/docs/en/quickstart.md', { fetchImpl: fetchMock as unknown as typeof fetch }),
      ]);
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });
  });

  describe('index parsing skeleton', () => {
    it('parses fixture entries, deduplicates by canonical URL preserving first order', async () => {
      fetchMock.mockResolvedValueOnce(makeResponse({}));
      const index = await fetchLiveIndex({ fetchImpl: fetchMock as unknown as typeof fetch });
      const urls = index.pages.map(p => p.url);
      expect(urls).toEqual([
        'https://code.claude.com/docs/en/overview.md',
        'https://code.claude.com/docs/en/quickstart.md',
        'https://code.claude.com/docs/en/setup.md',
        'https://code.claude.com/docs/en/common-workflows.md',
        'https://code.claude.com/docs/en/cli-reference.md',
        'https://code.claude.com/docs/en/resources.md',
      ]);
    });

    it('excludes the active What’s New H2 subtree but keeps Resources searchable', async () => {
      fetchMock.mockResolvedValueOnce(makeResponse({}));
      const index = await fetchLiveIndex({ fetchImpl: fetchMock as unknown as typeof fetch });
      const urls = index.pages.map(p => p.url);
      expect(urls).not.toContain('https://code.claude.com/docs/en/release-notes.md');
      expect(urls).toContain('https://code.claude.com/docs/en/resources.md');
    });

    it('rejects non-English and non-corpus URLs from the index', async () => {
      fetchMock.mockResolvedValueOnce(makeResponse({}));
      const index = await fetchLiveIndex({ fetchImpl: fetchMock as unknown as typeof fetch });
      const urls = index.pages.map(p => p.url);
      expect(urls).not.toContain('https://code.claude.com/docs/ja/overview.md');
      expect(urls).not.toContain('https://docs.anthropic.com/en/api/overview.md');
    });

    it('excludes /docs/en/whats-new/** pages from candidates', async () => {
      fetchMock.mockResolvedValueOnce(makeResponse({}));
      const index = await fetchLiveIndex({ fetchImpl: fetchMock as unknown as typeof fetch });
      const urls = index.pages.map(p => p.url);
      expect(urls).not.toContain('https://code.claude.com/docs/en/whats-new/changelog.md');
    });

    it('carries the primary topic path of the greatest-H3-index placement for each page', async () => {
      fetchMock.mockResolvedValueOnce(makeResponse({}));
      const index = await fetchLiveIndex({ fetchImpl: fetchMock as unknown as typeof fetch });
      const cli = index.pages.find(p => p.url.endsWith('cli-reference.md'));
      expect(cli?.topic).toBe('Reference/Exhaustive');
    });
    it('keeps every distinct placement path of a multi-placement page, primary first', async () => {
      fetchMock.mockResolvedValueOnce(makeResponse({}));
      const index = await fetchLiveIndex({ fetchImpl: fetchMock as unknown as typeof fetch });
      const cli = index.pages.find(p => p.url.endsWith('cli-reference.md'));
      // cli-reference.md is placed under Getting started/CLI reference,
      // Reference/Exhaustive and Appendix/Index. The primary is
      // Reference/Exhaustive (H3 index 2, earliest of the two tied at 2).
      expect(cli?.topicPaths).toEqual([
        'Reference/Exhaustive',
        'Getting started/CLI reference',
        'Appendix/Index',
      ]);
      expect(cli?.topic).toBe(cli?.topicPaths[0]);
    });

    it('gives a single-placement page exactly one topic path', async () => {
      fetchMock.mockResolvedValueOnce(makeResponse({}));
      const index = await fetchLiveIndex({ fetchImpl: fetchMock as unknown as typeof fetch });
      // resources.md is listed once, directly under the Resources H2.
      const resources = index.pages.find(p => p.url.endsWith('resources.md'));
      expect(resources?.topic).toBe('Resources');
      expect(resources?.topicPaths).toEqual(['Resources']);
      expect(resources?.topicPaths).toHaveLength(1);
    });

    it('keeps the empty path as a path for an entry that appears before any H2', () => {
      const index = parseLiveIndex(
        '- [Overview](https://code.claude.com/docs/en/overview.md): Build with Claude Code\n',
      );
      expect(index.pages[0]?.topicPaths).toEqual(['']);
      expect(index.pages[0]?.topic).toBe('');
    });

    it('selects the FIRST placement when the same page is listed twice under the same H3', () => {
      // THE CASE THE SPEC'S PREMISE NEEDS: a page listed TWICE UNDER THE
      // SAME H3 — one H3 block whose list names the same page twice. The
      // spec's tie-break fallback deliberately does NOT say 'the page has one
      // placement', because that premise is FALSE for exactly this shape.
      //
      // The fixture's own duplicate (quickstart.md) is NOT this case: both
      // of its placements are EMPTY (no H2, no H3), so it exercises the
      // no-H3 -> -1 branch, not the same-H3 duplicate. This inline string is
      // therefore needed: the SAME H3 with a NON-EMPTY path, listed TWICE
      // UNDER THAT ONE H3.
      //
      // WHAT IT PINS: the same-H3 duplicate makes the spec's premise
      // ('the page has one placement') FALSE — the page has TWO placements
      // under the SAME H3 — so the COUNTERS must show it: two placements, one
      // retained page, and a SINGLE topicPaths entry (the two placements
      // share one path string).
      //
      // THE TWO ENTRIES CARRY DIFFERENT TITLE TEXTS on purpose: that is the
      // case that would falsify the mechanism, and the test carries it so
      // the mechanism is EXERCISED rather than merely asserted. It does not
      // change the result, because the entry title is not part of the path.
      //
      // WHAT IT DOES NOT PIN, AND WHY: the PRIMARY of a same-H3 duplicate is
      // NOT OBSERVABLE. The path is built ONLY from the heading names
      // (`[h2, h3].join('/')` in the parser), never from the entry's own
      // title text, so TWO ENTRIES UNDER ONE H3 ALWAYS SHARE A PATH — the
      // entry title is not part of the path. Together with the equal
      // h3Index, the two placements are INDISTINGUISHABLE in the output, so
      // '>' and '>=' both yield the identical 'Guide/Step' and flipping the
      // tie-break comparison changes nothing observable here. MEASURED both
      // ways, AND for the falsifying case too: two entries under the same
      // H3 with DIFFERENT title text still yield one path ('Guide/Step') and
      // placements 2, because the title never reaches the path. The tie that
      // IS observable is the CROSS-H2 tie (two placements with the same
      // h3Index but DIFFERENT paths), and the fixture already covers it:
      // cli-reference.md is placed under three H2s, and the test 'selects the
      // greater H3 index across H2s, breaking a tie by document order' is the
      // one that fails when '>' becomes '>='.
      const index = parseLiveIndex(
        '## Guide\n\n' +
          '### Step\n\n' +
          '- [Page](https://code.claude.com/docs/en/p.md): First title\n' +
          '- [Page](https://code.claude.com/docs/en/p.md): Second title\n',
      );

      expect(index.pages).toHaveLength(1);
      expect(index.pages[0]?.topic).toBe('Guide/Step');
      expect(index.pages[0]?.topicPaths).toEqual(['Guide/Step']);
      expect(index.pages[0]?.topicPaths).toHaveLength(1);
      // Two entries, one distinct page: the duplicate is counted as a
      // placement, not dropped.
      expect(index.counts.placements).toBe(2);
      expect(index.counts.retainedPages).toBe(1);
    });

    it('breaks a same-index tie across H2s to the EARLIEST placement in document order', () => {
      // THE TIE THAT IS OBSERVABLE. The H3 index is computed PER H2 — it is
      // the H3's ordinal position among its OWN H2's H3s — so equal indices
      // across DIFFERENT H2s are the NORMAL case, not a rare one: here each
      // placement is the first H3 of its own H2, so both carry index 0. The
      // two paths DIFFER, so which one is the primary is visible in the
      // output, and the comparison itself is what is under test.
      //
      // THE SAME-H3 CASE IS THE DEGENERATE ONE: equal index AND equal path,
      // which is exactly why its primary is unobservable (see the test above
      // and the traps file).
      //
      // THE COMPARISON IS LOAD-BEARING: the strict '>' keeps the EARLIER
      // placement ('A/X'); a '>=' would let the LAST tied placement win
      // ('B/Y'), because the loop replaces the primary on every
      // non-decreasing index.
      const index = parseLiveIndex(
        '## A\n\n' +
          '### X\n\n' +
          '- [Page](https://code.claude.com/docs/en/p.md): P\n\n' +
          '## B\n\n' +
          '### Y\n\n' +
          '- [Page](https://code.claude.com/docs/en/p.md): P\n',
      );

      expect(index.pages[0]?.topic).toBe('A/X');
      expect(index.pages[0]?.topicPaths).toEqual(['A/X', 'B/Y']);
      expect(index.counts.placements).toBe(2);
    });
    it('keeps every distinct path once, even when two placements share a path string', () => {
      // The same page under two H2s whose names make the joined paths equal:
      // "A/B" (H2 "A", H3 "B") and an H2 literally named "A/B".
      const index = parseLiveIndex(
        '## A\n\n### B\n\n' +
          '- [Page](https://code.claude.com/docs/en/p.md): P\n\n' +
          '## A/B\n\n' +
          '- [Page](https://code.claude.com/docs/en/p.md): P\n',
      );
      expect(index.pages[0]?.topicPaths).toEqual(['A/B']);
      expect(index.counts.placements).toBe(2);
    });

    it('selects the greater H3 index across H2s, breaking a tie by document order', async () => {
      fetchMock.mockResolvedValueOnce(makeResponse({}));
      const index = await fetchLiveIndex({ fetchImpl: fetchMock as unknown as typeof fetch });
      const cli = index.pages.find(p => p.url.endsWith('cli-reference.md'));
      // Getting started/CLI reference is H3 index 1, Reference/Exhaustive is
      // H3 index 2 and Appendix/Index is H3 index 2. The greater index wins;
      // the tie between the two index-2 placements goes to the earliest in
      // document order (Reference/Exhaustive).
      expect(cli?.topic).toBe('Reference/Exhaustive');
    });

    it('selects the later H3 within the same H2 over an H2-only placement', async () => {
      fetchMock.mockResolvedValueOnce(makeResponse({}));
      const index = await fetchLiveIndex({ fetchImpl: fetchMock as unknown as typeof fetch });
      const workflows = index.pages.find(p => p.url.endsWith('common-workflows.md'));
      // common-workflows.md is placed under Getting started (H2 only, index
      // -1) and Getting started/Example workflows (H3 index 2).
      expect(workflows?.topic).toBe('Getting started/Example workflows');
      expect(workflows?.topicPaths).toEqual([
        'Getting started/Example workflows',
        'Getting started',
      ]);
    });

    it('reports the exact fixture counts', async () => {
      fetchMock.mockResolvedValueOnce(makeResponse({}));
      const index = await fetchLiveIndex({ fetchImpl: fetchMock as unknown as typeof fetch });
      expect(index.counts).toEqual({
        totalEntries: 19,
        retainedPages: 6,
        placements: 10,
        excluded: 9,
      });
    });

    it('partitions every entry into a placement or an exclusion', async () => {
      fetchMock.mockResolvedValueOnce(makeResponse({}));
      const index = await fetchLiveIndex({ fetchImpl: fetchMock as unknown as typeof fetch });
      expect(index.counts.totalEntries).toBe(index.counts.placements + index.counts.excluded);
    });

    it('has no duplicatesDropped counter any more', async () => {
      fetchMock.mockResolvedValueOnce(makeResponse({}));
      const index = await fetchLiveIndex({ fetchImpl: fetchMock as unknown as typeof fetch });
      expect('duplicatesDropped' in index.counts).toBe(false);
    });

    it('rejects a topic path containing the list separator instead of merging two topics', () => {
      const err = catchAppError(() =>
        parseLiveIndex(
          '## Getting started | Reference\n\n' +
            '- [Overview](https://code.claude.com/docs/en/overview.md): Build with Claude Code\n',
        ),
      );
      expect(err).toBeInstanceOf(AppError);
      expect(err?.type).toBe(ErrorType.PARSE_ERROR);
      expect(err?.message).toContain('Getting started | Reference');
      expect(err?.suggestions?.length).toBeGreaterThan(0);
    });

    it('rejects a topic path containing a control character instead of breaking the prompt lines', () => {
      // A BEL inside the heading text reaches the topic path verbatim.
      const err = catchAppError(() =>
        parseLiveIndex(
          '## Get\u0007ting started\n\n' +
            '- [Overview](https://code.claude.com/docs/en/overview.md): Build with Claude Code\n',
        ),
      );
      expect(err).toBeInstanceOf(AppError);
      expect(err?.type).toBe(ErrorType.PARSE_ERROR);
      expect(err?.message).toContain('malformed topic path');
      expect(err?.suggestions?.length).toBeGreaterThan(0);
    });

  });

  describe('fetch-safety error typing', () => {
    it('rejects with AppError carrying actionable type for bad status on page fetch', async () => {
      fetchMock.mockResolvedValueOnce(makeResponse({ status: 404 }));
      const err = await fetchClaudeCodeDocPage('https://code.claude.com/docs/en/missing.md', { fetchImpl: fetchMock as unknown as typeof fetch }).catch(e => e);
      expect(err).toBeInstanceOf(AppError);
      expect(err.type).toBe(ErrorType.NOT_FOUND);
    });
  });

  it('exports the expected constants', () => {
    expect(INDEX_URL).toBe('https://code.claude.com/docs/llms.txt');
    expect(CC_DOCS_HOST).toBe('code.claude.com');
  });

  describe('page fetch safety details', () => {
    it('sends Cache-Control no-cache and a cache-buster on page fetches too', async () => {
      fetchMock.mockResolvedValueOnce(makeResponse({
        url: 'https://code.claude.com/docs/en/overview.md',
        body: '# Overview\n\nBody',
      }));
      await fetchClaudeCodeDocPage('https://code.claude.com/docs/en/overview.md', { fetchImpl: fetchMock as unknown as typeof fetch });
      const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
      expect(url.startsWith('https://code.claude.com/docs/en/overview.md?')).toBe(true);
      const headers = new Headers(init.headers);
      expect(headers.get('Cache-Control')).toBe('no-cache');
    });

    it('rejects a page response with non-text MIME', async () => {
      fetchMock.mockResolvedValueOnce(makeResponse({
        contentType: 'application/pdf',
      }));
      await expect(
        fetchClaudeCodeDocPage('https://code.claude.com/docs/en/overview.md', { fetchImpl: fetchMock as unknown as typeof fetch }),
      ).rejects.toBeInstanceOf(AppError);
    });
  });

  describe('TRDD-224NHLVB F7a — streamed body read with a running raw-byte count', () => {
    const PAGE = 'https://code.claude.com/docs/en/overview.md';
    const streamResponse = (stream: ReadableStream<Uint8Array>): Response =>
      new Response(stream, { status: 200, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    const bytesResponse = (bytes: Uint8Array): Response =>
      new Response(bytes, { status: 200, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    /** Stream delivering the given chunks one per pull. */
    const chunkedStream = (chunks: Uint8Array[], onPull?: () => void): ReadableStream<Uint8Array> => {
      let next = 0;
      return new ReadableStream<Uint8Array>(
        {
          pull(controller) {
            onPull?.();
            if (next < chunks.length) {
              controller.enqueue(chunks[next++]);
            } else {
              controller.close();
            }
          },
        },
        { highWaterMark: 1 },
      );
    };
    const fetchOf = (response: Response): typeof fetch => () => Promise.resolve(response);

    it('stops reading soon after maxBytes when there is no Content-Length', async () => {
      const chunk = new Uint8Array(64 * 1024).fill(97);
      const chunks = Array.from({ length: 200 }, () => chunk);
      let pulls = 0;
      const maxBytes = 256 * 1024;
      const onPull = (): void => {
        pulls++;
      };
      const response = streamResponse(chunkedStream(chunks, onPull));
      expect(response.headers.get('Content-Length')).toBeNull();
      const error = await fetchClaudeCodeDocPage(PAGE, { fetchImpl: fetchOf(response), maxBytes }).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(AppError);
      expect((error as AppError).message).toContain('exceeds the 262144 byte limit');
      // 5 chunks (320 KiB) are needed to pass 256 KiB; one extra pull is the stream's own read-ahead.
      expect(pulls).toBeLessThanOrEqual(5 + 1);
    });

    it('accepts a body of exactly maxBytes raw bytes and rejects maxBytes + 1', async () => {
      const maxBytes = 1000;
      const ok = await fetchClaudeCodeDocPage(PAGE, {
        fetchImpl: fetchOf(streamResponse(chunkedStream([new Uint8Array(400).fill(98), new Uint8Array(600).fill(98)]))),
        maxBytes,
      });
      expect(ok.text).toBe('b'.repeat(1000));
      await expect(
        fetchClaudeCodeDocPage(PAGE, {
          fetchImpl: fetchOf(streamResponse(chunkedStream([new Uint8Array(400).fill(98), new Uint8Array(601).fill(98)]))),
          maxBytes,
        }),
      ).rejects.toBeInstanceOf(AppError);
    });

    it('decodes a multi-byte character split across two chunks exactly', async () => {
      const bytes = new TextEncoder().encode('a€b'); // € is 3 bytes: E2 82 AC
      const page = await fetchClaudeCodeDocPage(PAGE, {
        fetchImpl: fetchOf(streamResponse(chunkedStream([bytes.slice(0, 2), bytes.slice(2)]))),
      });
      expect(page.text).toBe('a€b');
    });

    it('decodes a UTF-8 BOM and invalid UTF-8 bytes identically to Response.text()', async () => {
      const bom = new Uint8Array([0xef, 0xbb, 0xbf, 0x68, 0x69]);
      const invalid = new Uint8Array([0x61, 0xff, 0x62, 0xc3, 0x28, 0x63]);
      for (const bytes of [bom, invalid]) {
        const expected = await new Response(bytes).text();
        const page = await fetchClaudeCodeDocPage(PAGE, {
          fetchImpl: fetchOf(streamResponse(chunkedStream([bytes.slice(0, 2), bytes.slice(2)]))),
        });
        expect(page.text).toBe(expected);
      }
      // Response.text() strips the BOM (TextDecoder ignoreBOM=false); pin that the helper does too.
      expect(await new Response(bom).text()).toBe('hi');
    });

    it('serves a real Response with a plain bytes body through the same path', async () => {
      const page = await fetchClaudeCodeDocPage(PAGE, { fetchImpl: fetchOf(bytesResponse(new TextEncoder().encode('# Hi'))) });
      expect(page.text).toBe('# Hi');
    });
  });

  describe('TRDD-WVPL9C17 increment 4 — conditional page fetch', () => {
    const PAGE_URL = 'https://code.claude.com/docs/en/changelog.md';
    const LM = 'Fri, 30 Oct 2026 10:00:00 GMT';

    it('sends If-Modified-Since on the first hop and returns notModified with empty text on a 304', async () => {
      fetchMock.mockResolvedValueOnce(makeResponse({ status: 304, url: PAGE_URL, body: '' }));
      const page = await fetchClaudeCodeDocPage(PAGE_URL, { fetchImpl: fetchMock as unknown as typeof fetch, ifModifiedSince: LM });
      expect(page).toEqual({ url: PAGE_URL, text: '', lastModified: LM, notModified: true });
      const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
      expect((init.headers as Record<string, string>)['If-Modified-Since']).toBe(LM);
      expect((init.headers as Record<string, string>)['Cache-Control']).toBe('no-cache');
    });

    it('returns the Last-Modified header of a 200 and sends no If-Modified-Since when the option is absent', async () => {
      const response = makeResponse({ url: PAGE_URL, body: '# Changelog' });
      response.headers.set('Last-Modified', LM);
      fetchMock.mockResolvedValueOnce(response);
      const page = await fetchClaudeCodeDocPage(PAGE_URL, { fetchImpl: fetchMock as unknown as typeof fetch });
      expect(page.lastModified).toBe(LM);
      expect(page.notModified).toBe(false);
      const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
      expect((init.headers as Record<string, string>)['If-Modified-Since']).toBeUndefined();
    });

    it('returns lastModified null when a 200 carries no Last-Modified', async () => {
      fetchMock.mockResolvedValueOnce(makeResponse({ url: PAGE_URL, body: '# Changelog' }));
      const page = await fetchClaudeCodeDocPage(PAGE_URL, { fetchImpl: fetchMock as unknown as typeof fetch });
      expect(page.lastModified).toBeNull();
    });

    it('fails fast with NETWORK_ERROR on a 304 to a request that sent no If-Modified-Since', async () => {
      fetchMock.mockResolvedValueOnce(makeResponse({ status: 304, url: PAGE_URL, body: '' }));
      const error = await fetchClaudeCodeDocPage(PAGE_URL, { fetchImpl: fetchMock as unknown as typeof fetch }).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(AppError);
      expect((error as AppError).type).toBe(ErrorType.NETWORK_ERROR);
      expect((error as AppError).message).toContain('304');
    });

    it('sends If-Modified-Since on the first hop only and treats a 304 on a later hop as an error', async () => {
      const redirect = makeResponse({ status: 302, url: PAGE_URL });
      redirect.headers.set('Location', 'https://code.claude.com/docs/en/renamed.md');
      fetchMock.mockResolvedValueOnce(redirect).mockResolvedValueOnce(makeResponse({ status: 304, url: 'https://code.claude.com/docs/en/renamed.md', body: '' }));
      const error = await fetchClaudeCodeDocPage(PAGE_URL, { fetchImpl: fetchMock as unknown as typeof fetch, ifModifiedSince: LM }).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(AppError);
      expect((error as AppError).type).toBe(ErrorType.NETWORK_ERROR);
      const [, second] = fetchMock.mock.calls[1] as [string, RequestInit];
      expect((second.headers as Record<string, string>)['If-Modified-Since']).toBeUndefined();
    });
  });
});
