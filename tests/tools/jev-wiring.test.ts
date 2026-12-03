/**
 * Jev selection wiring in search_wwdc_content and search_apple_docs.
 * The Jev endpoint is faked at global.fetch (the seam tests/setup.ts already uses); the Apple search
 * response is the REAL captured jsonl fixture. WWDC data goes through the same data-source mock the
 * other WWDC handler tests use.
 */
import { readFileSync } from 'fs';
import { join } from 'path';

jest.mock('../../src/utils/wwdc-data-source', () => ({
  loadGlobalMetadata: jest.fn(),
  loadYearIndex: jest.fn(),
  loadVideoData: jest.fn(),
}));

import AppleDeveloperDocsMCPServer from '../../src/index.js';
import { handleSearchWWDCContent } from '../../src/tools/wwdc/wwdc-handlers.js';
import { loadGlobalMetadata, loadYearIndex, loadVideoData } from '../../src/utils/wwdc-data-source.js';
import { apiCache, jevScoreCache, searchCache } from '../../src/utils/cache.js';
import { fetchAppleDocsSearch } from '../../src/tools/apple-search-api.js';

const mockFetch = global.fetch as jest.Mock;
const ENV_KEYS = ['DOCS_LIBRARIAN_JEV_RERANK', 'DOCS_LIBRARIAN_JEV_PROVIDER', 'OPENROUTER_API_KEY', 'DOCS_LIBRARIAN_RANKING'];
const savedEnv: Record<string, string | undefined> = {};

const enableJev = (): void => {
  process.env.DOCS_LIBRARIAN_JEV_RERANK = '1';
  process.env.DOCS_LIBRARIAN_JEV_PROVIDER = 'openrouter';
  process.env.OPENROUTER_API_KEY = 'test-key';
};

interface Sent {
  state: { rows: Array<Record<string, unknown>> };
  questions: Record<string, { instructions: string }>;
}
const sentBodies: Sent[] = [];

/** Fake System One endpoint: answers each row with score(row). */
const jevResponse = (score: (row: Record<string, unknown>) => number, init: { status?: number } = {}) =>
  (_url: string, req: RequestInit): Response => {
    const body = JSON.parse(req.body as string) as Sent;
    sentBodies.push(body);
    if (init.status) {
      return new Response('upstream said no', { status: init.status });
    }
    const answers: Record<string, unknown> = {};
    body.state.rows.forEach(r => { // ubs:ignore -- not prototype pollution: rows come from this test's own request body, and every key ends in '.match', so none can be __proto__
      answers[String(r.id) + '.match'] = { type: 'noul', noul: score(r) };
    });
    return new Response(JSON.stringify({ answers, usage: { input_tokens: 10 }, cost: 0.0001 }), { status: 200 });
  };

const VIDEO_COUNT = 12;
const videoNo = (title: unknown): number => Number(String(title).replace('Video ', ''));

function mockWwdcCorpus(count: number = VIDEO_COUNT): void {
  (loadGlobalMetadata as jest.Mock).mockResolvedValue({ years: ['2025'] });
  (loadYearIndex as jest.Mock).mockResolvedValue({
    videos: Array.from({ length: count }, (_, i) => ({
      id: String(i), title: 'Video ' + i, topics: ['Swift'], hasCode: false, hasTranscript: true,
      dataFile: 'videos/2025-' + i + '.json',
    })),
  });
  (loadVideoData as jest.Mock).mockImplementation((year: string, id: string) => Promise.resolve({
    id, year, url: 'https://developer.apple.com/videos/play/wwdc2025/' + id + '/', title: 'Video ' + id,
    topics: ['Swift'], hasTranscript: true, hasCode: false, resources: {},
    transcript: { fullText: 'About concurrency in video ' + id, segments: [] },
  }));
}

const headingCount = (text: string): number => (text.match(/^## \[/gm) ?? []).length;

beforeEach(() => {
  ENV_KEYS.forEach(k => {
    savedEnv[k] = process.env[k];
    delete process.env[k];
  });
  jevScoreCache.clear();
  searchCache.clear();
  sentBodies.length = 0;
  mockFetch.mockReset();
  mockWwdcCorpus();
});

afterEach(() => {
  ENV_KEYS.forEach(k => {
    if (savedEnv[k] === undefined) {
      delete process.env[k];
    } else {
      process.env[k] = savedEnv[k];
    }
  });
});

describe('search_wwdc_content with Jev selection', () => {
  it('narrows 12 candidates to at most 5 and prints each score', async () => {
    enableJev();
    mockFetch.mockImplementation(jevResponse(r => 0.95 - videoNo(r.title) * 0.02));

    const text = await handleSearchWWDCContent('concurrency', 'transcript', undefined, undefined, 20);

    expect(headingCount(text)).toBeGreaterThan(0);
    expect(headingCount(text)).toBeLessThanOrEqual(5);
    expect(text).toContain('relevance score 0.95');
    expect(text).toContain('Video 0');
    expect(sentBodies[0].questions['r0.match'].instructions).toContain('This WWDC session is what a developer looking for');
    // explicit row fields only, with the evidence snippet
    expect(Object.keys(sentBodies[0].state.rows[0]).sort()).toEqual(['evidence', 'id', 'title', 'topics', 'url']);
  });

  it('honours maxResults', async () => {
    enableJev();
    mockFetch.mockImplementation(jevResponse(() => 0.9));

    const text = await handleSearchWWDCContent('concurrency', 'transcript', undefined, undefined, 20, undefined, 2);

    expect(headingCount(text)).toBe(2);
  });

  it('says so explicitly, with the best score, when nothing matches strongly', async () => {
    enableJev();
    mockFetch.mockImplementation(jevResponse(() => 0.12));

    const text = await handleSearchWWDCContent('concurrency', 'transcript', undefined, undefined, 20);

    expect(headingCount(text)).toBe(1);
    expect(text).toContain('No strong match');
    expect(text).toContain('0.12');
  });

  it('leaves the output unchanged and never calls Jev when selection is off', async () => {
    const text = await handleSearchWWDCContent('concurrency', 'transcript', undefined, undefined, 20);

    expect(headingCount(text)).toBe(VIDEO_COUNT);
    expect(text).not.toContain('relevance score');
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('select: false stays off even when Jev is enabled', async () => {
    enableJev();

    const text = await handleSearchWWDCContent('concurrency', 'transcript', undefined, undefined, 20, false);

    expect(headingCount(text)).toBe(VIDEO_COUNT);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('select: true while Jev is not enabled is an error naming DOCS_LIBRARIAN_JEV_RERANK', async () => {
    const text = await handleSearchWWDCContent('concurrency', 'transcript', undefined, undefined, 20, true);

    expect(text).toMatch(/^Error:/);
    expect(text).toContain('DOCS_LIBRARIAN_JEV_RERANK');
    expect(headingCount(text)).toBe(0);
  });

  it('enabled but misconfigured is an error, not an unranked list', async () => {
    process.env.DOCS_LIBRARIAN_JEV_RERANK = '1';

    const text = await handleSearchWWDCContent('concurrency', 'transcript', undefined, undefined, 20);

    expect(text).toMatch(/^Error:/);
    expect(text).toContain('DOCS_LIBRARIAN_JEV_PROVIDER');
    expect(headingCount(text)).toBe(0);
  });

  it('a Jev failure is an error, not an unranked fallback', async () => {
    enableJev();
    mockFetch.mockImplementation(jevResponse(() => 0, { status: 401 }));

    const text = await handleSearchWWDCContent('concurrency', 'transcript', undefined, undefined, 20);

    expect(text).toMatch(/^Error:/);
    expect(text).toContain('401');
    expect(headingCount(text)).toBe(0);
  });

  describe('recall width', () => {
    const scoredRows = (): number => sentBodies.reduce((n, b) => n + b.state.rows.length, 0);

    it('select on without limit scores every candidate, more than the old default of 20', async () => {
      mockWwdcCorpus(30);
      enableJev();
      mockFetch.mockImplementation(jevResponse(() => 0.5));

      const text = await handleSearchWWDCContent('concurrency', 'transcript');

      expect(scoredRows()).toBe(30);
      expect(text).toContain('Selected 5 of 30 candidates by relevance (Jev)');
    });

    it('select on with an explicit limit caps the recall width', async () => {
      mockWwdcCorpus(30);
      enableJev();
      mockFetch.mockImplementation(jevResponse(() => 0.5));

      const text = await handleSearchWWDCContent('concurrency', 'transcript', undefined, undefined, 10);

      expect(scoredRows()).toBe(10);
      // limit cut the 30 matching videos to 10 scored: the header must not pass 10 off as the whole match set
      expect(text).toContain('Selected 5 of 10 scored (of 30 matching) by relevance (Jev)');
    });

    it('select off without limit returns exactly 20 results and never calls Jev', async () => {
      mockWwdcCorpus(30);

      const text = await handleSearchWWDCContent('concurrency', 'transcript');

      expect(headingCount(text)).toBe(20);
      expect(text).not.toContain('Jev');
      expect(mockFetch).not.toHaveBeenCalled();
    });

    it('select off rejects a limit above 100 with the cap named in the message', async () => {
      const text = await handleSearchWWDCContent('concurrency', 'transcript', undefined, undefined, 101);

      expect(text).toBe('Error: Failed to search WWDC content: limit above 100 needs select on (Jev); with select off the maximum is 100');
    });
  });
});

describe('search_apple_docs with Jev selection', () => {
  const jsonl = readFileSync(join(__dirname, '..', 'fixtures', 'apple-search-navigationstack.jsonl'), 'utf-8');
  const routeFetch = (jev: (url: string, req: RequestInit) => Response): void => {
    mockFetch.mockImplementation((url: string, req: RequestInit) => {
      if (url.includes('systemone')) {
        return Promise.resolve(jev(url, req));
      }
      // Documentation JSON (hierarchy expansion): an empty page, so these tests exercise the search pool only.
      if (url.includes('/tutorials/data/')) {
        return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({}) });
      }
      return Promise.resolve({ ok: true, status: 200, text: () => Promise.resolve(jsonl) });
    });
  };
  const server = new AppleDeveloperDocsMCPServer();


  const resultUrls = (text: string): string[] => [...text.matchAll(/^\*\*URL:\*\* (.+)$/gm)].map(m => m[1]);
  // Row ids restart at r0 in every 16-row batch, so score by the row's position in the candidate list (by url).
  let candidateUrls: string[] = [];

  // The default route is relevance; this block pins the classic route's Jev wiring.
  beforeEach(() => {
    process.env.DOCS_LIBRARIAN_RANKING = 'classic';
  });

  const scoreByRow = (score: (rowIndex: number) => number) =>
    jevResponse(r => score(candidateUrls.indexOf(String(r.url))));
  beforeEach(async () => {
    routeFetch(jevResponse(() => 0.5));
    candidateUrls = (await fetchAppleDocsSearch('SwiftUI NavigationStack', 'all', 'https://developer.apple.com/search')).map(r => r.url);
    searchCache.clear();
    mockFetch.mockReset();
  });

  it('always keeps the direct #1 first, even when Jev scores it lowest, then fills by score', async () => {
    enableJev();
    routeFetch(scoreByRow(i => (i === 0 ? 0.1 : 0.9 - i * 0.01)));

    const res = await server.searchAppleDocs('SwiftUI NavigationStack', 'all', undefined, 3, 'relevance');
    const text = res.content[0].text;
    const rows = sentBodies[0].state.rows;

    expect(resultUrls(text)).toEqual([rows[0].url, rows[1].url, rows[2].url]);
    expect(text).toContain('Top search result');
    expect(text).toContain('**Relevance score:** 0.10');
    expect(text.indexOf('### 1.')).toBeLessThan(text.indexOf('Top search result') + 1);
    // flat list: no per-type section headings
    expect(text).not.toMatch(/^## /m);
  });

  it('does not repeat the direct #1 when Jev also picks it, and presents the rest in score order', async () => {
    enableJev();
    routeFetch(scoreByRow(i => (i === 0 ? 0.95 : i === 3 ? 0.9 : i === 1 ? 0.8 : 0.1)));

    const res = await server.searchAppleDocs('SwiftUI NavigationStack', 'all', undefined, 3, 'relevance');
    const urls = resultUrls(res.content[0].text);
    const rows = sentBodies[0].state.rows;

    expect(urls).toEqual([rows[0].url, rows[3].url, rows[1].url]);
    expect(new Set(urls).size).toBe(urls.length);
  });

  it('respects maxResults when the direct #1 is pinned', async () => {
    enableJev();
    routeFetch(scoreByRow(i => 0.9 - i * 0.001));

    const res = await server.searchAppleDocs('SwiftUI NavigationStack', 'all', undefined, 2, 'relevance');

    expect(resultUrls(res.content[0].text)).toHaveLength(2);
  });

  it('keeps only the best results and prints scores', async () => {
    enableJev();
    routeFetch(jevResponse(r => (r.title === 'NavigationStack' ? 0.9 : 0.1)));

    const res = await server.searchAppleDocs('SwiftUI NavigationStack', 'all', undefined, 3);
    const text = res.content[0].text;

    expect(text).toContain('**Results found:** 1');
    expect(text).toContain('NavigationStack');
    expect(text).toContain('**Relevance score:** 0.90');
    expect(sentBodies[0].questions['r0.match'].instructions).toContain('searching Apple developer documentation');
  });

  it('select off leaves the unscored list', async () => {
    routeFetch(jevResponse(() => 0.9));

    const res = await server.searchAppleDocs('SwiftUI NavigationStack', 'all');

    expect(res.content[0].text).not.toContain('Relevance score');
    expect(sentBodies).toHaveLength(0);
  });

  it('select: true while Jev is not enabled is a tool error', async () => {
    routeFetch(jevResponse(() => 0.9));

    const res = await server.searchAppleDocs('SwiftUI NavigationStack', 'all', true);

    expect(res).toHaveProperty('isError', true);
    expect(res.content[0].text).toContain('DOCS_LIBRARIAN_JEV_RERANK');
  });

  it('a Jev failure is a tool error, not an unranked list', async () => {
    enableJev();
    routeFetch(jevResponse(() => 0, { status: 401 }));

    const res = await server.searchAppleDocs('SwiftUI NavigationStack', 'all');

    expect(res).toHaveProperty('isError', true);
    expect(res.content[0].text).toContain('401');
    expect(res.content[0].text).not.toContain('Apple Documentation Search Results');
  });
});


describe('search_apple_docs ranking routes', () => {
  const DOCS = 'https://developer.apple.com/documentation';
  const fixture = (name: string): string => readFileSync(join(__dirname, '..', 'fixtures', name), 'utf-8');
  const navJsonl = fixture('apple-search-navigationstack.jsonl');
  const GOLDEN = fixture('golden/apple-docs-navigationstack-jev-select.classic.golden.txt');
  const server = new AppleDeveloperDocsMCPServer();

  /** A search response in the real streamed shape: one "search" diff line holding the whole results array. */
  const searchJsonl = (items: Array<{ title: string; permalink: string; hierarchy: string; description?: string }>): string =>
    JSON.stringify({
      kind: 'search',
      diff: {
        append: JSON.stringify({
          results: items.map(i => ({
            excerpt: i.description ?? '',
            value: { metadata: { kind: 'symbol', description: i.description ?? '', ...i } },
          })),
        }),
        removeLast: 0,
      },
    }) + '\n' + JSON.stringify({ kind: 'searchFinished' }) + '\n';

  interface Routes {
    jev?: (url: string, req: RequestInit) => Response;
    /** Response text for a search query, or an HTTP status number, or a promise that never settles. */
    search: (query: string) => string | number | Promise<never>;
    page?: (url: string) => unknown;
  }
  const searchedQueries: string[] = [];
  const route = (r: Routes): void => {
    mockFetch.mockImplementation((url: string, req: RequestInit) => {
      if (url.includes('systemone')) {
        return Promise.resolve((r.jev ?? jevResponse(() => 0.5))(url, req));
      }
      if (url.includes('/tutorials/data/')) {
        return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(r.page?.(url) ?? {}) });
      }
      const query = (JSON.parse(req.body as string) as { text: string }).text;
      searchedQueries.push(query);
      const out = r.search(query);
      if (typeof out === 'number') {
        return Promise.resolve({ ok: false, status: out, statusText: 'Service Unavailable' });
      }
      return typeof out === 'string' ? Promise.resolve({ ok: true, status: 200, text: () => Promise.resolve(out) }) : out;
    });
  };
  const titles = (text: string): string[] =>
    [...text.matchAll(/^### \d+\. (.+)$/gm)].map(m => m[1].replace(' 📌 Top search result', ''));
  const byTitle = (scores: Record<string, number>, fallback: number) => jevResponse(r => scores[String(r.title)] ?? fallback);

  // The default route is relevance; tests of the classic route and of the env switch pin it explicitly.
  beforeEach(() => {
    process.env.DOCS_LIBRARIAN_RANKING = 'classic';
  });

  beforeEach(() => {
    apiCache.clear();
    searchedQueries.length = 0;
    enableJev();
  });
  afterEach(() => {
    jest.useRealTimers();
    delete process.env.DOCS_LIBRARIAN_RANKING;
  });

  describe('classic', () => {
    it('select on prints the pre-relevance output byte for byte: unpinned, grouped, maxResults omitted', async () => {
      const scores: Record<string, number> = {
        [`${DOCS}/swiftui/navigationpath`]: 0.89,
        [`${DOCS}/swiftui/toolbarrole/navigationstack`]: 0.88,
        [`${DOCS}/swiftui/understanding-the-navigation-stack`]: 0.87,
      };
      route({ jev: jevResponse(r => scores[String(r.url)] ?? 0.1), search: () => navJsonl });

      const explicit = await server.searchAppleDocs('SwiftUI NavigationStack', 'all', true, undefined, 'classic');
      const byEnv = await server.searchAppleDocs('SwiftUI NavigationStack', 'all', true);

      expect(explicit.content[0].text).toBe(GOLDEN);
      expect(byEnv.content[0].text).toBe(GOLDEN);
    });

    it('keeps the pre-relevance no-strong-match sentence', async () => {
      route({ jev: byTitle({}, 0.12), search: () => navJsonl });

      const res = await server.searchAppleDocs('SwiftUI NavigationStack', 'all', true);

      expect(res.content[0].text).toContain('the best score is 0.12. Treat the result below as a weak guess.');
      expect(res.content[0].text).not.toContain('Jev:');
    });
  });

  describe('relevance, select on', () => {
    const Q = 'all apple docs on using the embedded browser to do a google search automatically for iOS';
    const embeddedBrowser = (): Routes => ({
      search: (q) => {
        if (q === Q) {
          return searchJsonl([{ title: 'SFSafariViewController', permalink: `${DOCS}/safariservices/sfsafariviewcontroller`, hierarchy: 'SafariServices > SFSafariViewController' }]);
        }
        if (q === 'embedded browser') {
          return searchJsonl([{ title: 'WKWebView', permalink: `${DOCS}/webkit/wkwebview`, hierarchy: 'WebKit > WKWebView' }]);
        }
        return searchJsonl([]);
      },
      page: url => (url.endsWith('/documentation/webkit/wkwebview.json') ? JSON.parse(fixture('apple-docjson-wkwebview.json')) : {}),
      jev: byTitle({
        'evaluateJavaScript(_:completionHandler:)': 0.95,
        WKWebView: 0.93,
        SFSafariViewController: 0.9,
        'load(_:)': 0.8,
      }, 0.1),
    });

    it('finds WKWebView through a sub-query and evaluateJavaScript through its children, with the direct #1 pinned', async () => {
      route(embeddedBrowser());

      const res = await server.searchAppleDocs(Q, 'all', true, 8, 'relevance');
      const text = res.content[0].text;

      expect(titles(text)).toEqual(['SFSafariViewController', 'evaluateJavaScript(_:completionHandler:)', 'WKWebView', 'load(_:)', 'load(_:)']);
      expect(text).toContain('### 1. SFSafariViewController 📌 Top search result');
      expect(text).toContain('**Found via:** search: embedded browser');
      expect(text).toContain('**Found via:** member of WKWebView');
      expect(text).not.toMatch(/^## /m); // one flat list
      expect([...new Set(searchedQueries)].sort()).toEqual(
        [Q, 'embedded browser', 'embedded browser google search', 'browser google', 'google search'].sort(),
      );
      const rows = sentBodies.flatMap(b => b.state.rows);
      expect(rows.find(r => r.title === 'evaluateJavaScript(_:completionHandler:)')?.topics).toMatch(/^WebKit > WKWebView > .+/);
    });

    it('prints the candidate count, the Jev cost line and the pool breakdown', async () => {
      route(embeddedBrowser());

      const text = (await server.searchAppleDocs(Q, 'all', true, 8, 'relevance')).content[0].text;

      // pool = 1 original + 1 sub-query hit + 95 WKWebView children + 2 inheritsFrom rows
      expect(text).toMatch(/\*\*Results found:\*\* 99 candidates \(5 selected\)/);
      expect(text).toMatch(/Selected 5 of 99 candidates by relevance \(Jev\)/);
      expect(text).toMatch(/^Jev: \d+ requests, [\d ]+ input tokens, \$0\.\d{4}$/m);
      expect(text).toMatch(/^Pool: 99 candidates \(.*95 member of WKWebView.*\); raise maxResults or use select: false to see more$/m);
    });

    it('prints the Jev request count, tokens and cost from the fake usage', async () => {
      route({ search: () => navJsonl });

      const text = (await server.searchAppleDocs('SwiftUI NavigationStack', 'all', true, 5, 'relevance')).content[0].text;

      expect(text).toContain('Jev: 2 requests, 20 input tokens, $0.0002');
    });

    it('maxResults 1 returns the pinned #1 without calling Jev or fetching anything else', async () => {
      route({ search: () => navJsonl });

      const text = (await server.searchAppleDocs('SwiftUI NavigationStack', 'all', true, 1, 'relevance')).content[0].text;

      expect(sentBodies).toHaveLength(0);
      expect(searchedQueries).toEqual(['SwiftUI NavigationStack']);
      expect(mockFetch).toHaveBeenCalledTimes(1);
      expect(titles(text)).toEqual(['NavigationStack']);
      expect(text).toContain('Selected 1 of 20 (top search result pinned; Jev not called because maxResults is 1)');
      expect(text).toContain('Jev: not called');
    });

    it('no strong match returns the pinned #1 plus the Jev best guess, with the explanatory banner', async () => {
      route({ jev: byTitle({ NavigationStack: 0.1, NavigationPath: 0.2 }, 0.1), search: () => navJsonl });

      const text = (await server.searchAppleDocs('SwiftUI NavigationStack', 'all', true, 5, 'relevance')).content[0].text;

      expect(titles(text)).toEqual(['NavigationStack', 'NavigationPath']);
      expect(text).toContain(
        "> **No strong match:** no result scored above 0.30; the best score is 0.20. The first entry is the top search result (pinned); the second is Jev's best guess. Treat both as weak guesses.",
      );
    });

    it('labels a best score under 0.50 as a weak match, and prints no label at 0.55', async () => {
      route({ jev: byTitle({ NavigationStack: 0.45 }, 0.1), search: () => navJsonl });
      const weak = (await server.searchAppleDocs('SwiftUI NavigationStack', 'all', true, 5, 'relevance')).content[0].text;
      expect(weak).toContain('> **Weak match:** the best score is 0.45 (below 0.50).');
      expect(weak).not.toContain('No strong match');

      jevScoreCache.clear();
      route({ jev: byTitle({ NavigationStack: 0.55 }, 0.1), search: () => navJsonl });
      const fine = (await server.searchAppleDocs('SwiftUI NavigationStack', 'all', true, 5, 'relevance')).content[0].text;
      expect(fine).not.toContain('Weak match');
    });

    it('a sub-query that fails with HTTP 503 is named in the output, not fatal', async () => {
      jest.useFakeTimers();
      route({ search: q => (q === 'NavigationStack' ? 503 : navJsonl) });

      const pending = server.searchAppleDocs('SwiftUI NavigationStack', 'all', true, 5, 'relevance');
      await jest.advanceTimersByTimeAsync(60000);
      const res = await pending;

      expect(res).not.toHaveProperty('isError');
      expect(res.content[0].text).toContain('> Expansion incomplete: "NavigationStack" failed (');
      expect(res.content[0].text).toContain('### 1. NavigationStack 📌 Top search result');
    });

    it('fails with the deadline message when a request never settles, and releases the caller at the deadline', async () => {
      jest.useFakeTimers();
      route({ search: q => (q === 'NavigationStack' ? new Promise<never>(() => undefined) : navJsonl) });

      const pending = server.searchAppleDocs('SwiftUI NavigationStack', 'all', true, 5, 'relevance');
      await jest.advanceTimersByTimeAsync(119000);
      const early = await Promise.race([pending, Promise.resolve('still waiting')]);
      expect(early).toBe('still waiting');
      await jest.advanceTimersByTimeAsync(2000);
      const res = await pending;

      expect(res).toHaveProperty('isError', true);
      expect(res.content[0].text).toContain('wide-recall deadline (120 s) exceeded after ');
      expect(res.content[0].text).not.toContain('Apple Documentation Search Results');
    });

    it('sends no Jev request when a sub-query settles after the deadline', async () => {
      jest.useFakeTimers();
      let settleSub: () => void = () => undefined;
      route({
        search: q => (q === 'NavigationStack'
          ? new Promise<never>(resolve => {
            // A late, otherwise valid response in the shape the fetch seam returns.
            settleSub = () => resolve({ ok: true, status: 200, text: () => Promise.resolve(navJsonl) } as never);
          })
          : navJsonl),
      });

      const pending = server.searchAppleDocs('SwiftUI NavigationStack', 'all', true, 5, 'relevance');
      await jest.advanceTimersByTimeAsync(121000);
      expect(await pending).toHaveProperty('isError', true);

      settleSub();
      await jest.advanceTimersByTimeAsync(60000);

      expect(mockFetch.mock.calls.filter(c => String(c[0]).includes('systemone'))).toHaveLength(0);
    });
  });

  describe('relevance, select off', () => {
    it('pins #1, keeps the order, groups members as "Members of X (N)", fetches nothing but the search, drops nothing', async () => {
      route({ search: () => navJsonl });

      const text = (await server.searchAppleDocs('SwiftUI NavigationStack', 'all', false, undefined, 'relevance')).content[0].text;

      expect(titles(text)).toHaveLength(20);
      expect(text).toContain('### 1. NavigationStack 📌 Top search result');
      expect([...text.matchAll(/^## (Members of .+)$/gm)].map(m => m[1])).toEqual([
        'Members of NavigationStack (4)',
        'Members of NavigationPath (11)',
        'Members of ToolbarRole (1)',
        'Members of View (1)',
      ]);
      expect(mockFetch).toHaveBeenCalledTimes(1);
      expect(sentBodies).toHaveLength(0);
    });
  });

  describe('ranking resolution', () => {
    it('DOCS_LIBRARIAN_RANKING=bogus is a tool error naming the value', async () => {
      process.env.DOCS_LIBRARIAN_RANKING = 'bogus';
      route({ search: () => navJsonl });

      const res = await server.searchAppleDocs('SwiftUI NavigationStack', 'all', false);

      expect(res).toHaveProperty('isError', true);
      expect(res.content[0].text).toContain('bogus');
      expect(mockFetch).not.toHaveBeenCalled();
    });

    it('DOCS_LIBRARIAN_RANKING=relevance switches the route when the argument is omitted', async () => {
      process.env.DOCS_LIBRARIAN_RANKING = 'relevance';
      route({ search: () => navJsonl });

      const text = (await server.searchAppleDocs('SwiftUI NavigationStack', 'all', false)).content[0].text;

      expect(text).toContain('## Members of NavigationStack (4)');
    });
  });
});
