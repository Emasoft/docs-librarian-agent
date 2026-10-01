/**
 * Wide-recall expansion for search_apple_docs (relevance route). The documentation JSON is the REAL page captured
 * from developer.apple.com (tests/fixtures/apple-docjson-*.json); pages go through the fetch seam.
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import {
  childRows,
  deriveSubQueries,
  docDepth,
  expandHierarchy,
  mergeByUrl,
  parentUrl,
  relatedRows,
  type DocJson,
} from '../../src/tools/search-expand.js';
import type { SearchResult } from '../../src/tools/search-result-parser.js';
import { apiCache } from '../../src/utils/cache.js';
import { WIDE_RECALL_CONFIG } from '../../src/utils/constants.js';

const mockFetch = global.fetch as jest.Mock;
const doc = (name: string): DocJson =>
  JSON.parse(readFileSync(join(__dirname, '..', 'fixtures', `apple-docjson-${name}.json`), 'utf-8')) as DocJson;
const WKWEBVIEW = doc('wkwebview');
const DELEGATE = doc('uitableviewdelegate');
const SITE = 'https://developer.apple.com';
const WK_URL = `${SITE}/documentation/webkit/wkwebview`;

const row = (title: string, url: string, over: Partial<SearchResult> = {}): SearchResult =>
  ({ title, url, type: 'documentation', description: '', framework: 'WebKit', ...over });

const jsonResponse = (body: unknown) => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(body) });

beforeEach(() => {
  apiCache.clear();
  mockFetch.mockReset();
});

describe('deriveSubQueries', () => {
  it('splits the embedded-browser request into the content words and their pairs, dropping filler and "iOS"', () => {
    expect(deriveSubQueries('all apple docs on using the embedded browser to do a google search automatically for iOS')).toEqual([
      'embedded browser google search',
      'embedded browser',
      'browser google',
      'google search',
    ]);
  });

  it('puts an identifier first and the remaining words after it', () => {
    expect(deriveSubQueries('WKWebView load')).toEqual(['WKWebView', 'load']);
  });

  it('never returns the original query, and a lone identifier has no sub-query', () => {
    expect(deriveSubQueries('WKWebView')).toEqual([]);
    expect(deriveSubQueries('embedded browser')).toEqual([]);
  });

  it('keeps at most 3 identifiers and at most MAX_SUBQUERIES queries', () => {
    expect(deriveSubQueries('aB cD eF gH')).toEqual(['aB', 'cD', 'eF']);
    const many = deriveSubQueries('alpha beta gamma delta epsilon zeta eta theta');
    expect(many).toHaveLength(WIDE_RECALL_CONFIG.MAX_SUBQUERIES);
    expect(many[0]).toBe('alpha beta'); // the joined words equal the original query, so they are skipped
  });
});

describe('childRows on the captured pages', () => {
  const wkRows = childRows(WKWEBVIEW, { title: 'WKWebView', framework: 'WebKit' }, 'member of WKWebView');

  it('resolves all 95 WKWebView children from topicSections + references, without a duplicate URL', () => {
    expect(wkRows).toHaveLength(95);
    expect(new Set(wkRows.map(r => r.url)).size).toBe(95);
    expect(wkRows.every(r => r.url.startsWith(`${SITE}/documentation/`))).toBe(true);
    expect(wkRows.filter(r => !r.description)).toHaveLength(19);
  });

  it('includes load(_:) and evaluateJavaScript(_:completionHandler:) with absolute URLs and the section as context', () => {
    const loads = wkRows.filter(r => r.title === 'load(_:)');
    expect(loads).toHaveLength(2);
    expect(loads.every(r => r.url.startsWith(`${WK_URL}/load(_:)-`))).toBe(true);

    const evaluate = wkRows.find(r => r.title === 'evaluateJavaScript(_:completionHandler:)');
    expect(evaluate).toBeDefined();
    expect(evaluate?.description).not.toBe('');
    expect(evaluate?.type).toBe('documentation');
    expect(evaluate?.origin).toBe('member of WKWebView');
    expect(evaluate?.path).toMatch(/^WebKit > WKWebView > .+/);
    expect(evaluate?.hierarchy).toEqual(['WebKit', 'WKWebView', 'evaluateJavaScript(_:completionHandler:)']);
  });

  it('includes tableView(_:didSelectRowAt:) and the articles for UITableViewDelegate (56 children)', () => {
    const rows = childRows(DELEGATE, { title: 'UITableViewDelegate', framework: 'UIKit' }, 'member of UITableViewDelegate');

    expect(rows).toHaveLength(56);
    const selected = rows.find(r => r.title === 'tableView(_:didSelectRowAt:)');
    expect(selected?.description).not.toBe('');
    expect(selected?.url).toContain('/documentation/uikit/uitableviewdelegate/');
    expect(rows.find(r => r.title === 'Handling row selection in a table view')?.type).toBe('documentation-article');
  });

  it('keeps only the section that lists a given URL when asked', () => {
    const page: DocJson = {
      topicSections: [
        { title: 'A', identifiers: ['a1', 'a2'] },
        { title: 'B', identifiers: ['b1'] },
      ],
      references: {
        a1: { title: 'One', url: '/documentation/x/one' },
        a2: { title: 'Two', url: '/documentation/x/two' },
        b1: { title: 'Three', url: '/documentation/x/three' },
      },
    };

    const rows = childRows(page, { title: 'X' }, 'sibling of Three', `${SITE}/documentation/x/Three`);

    expect(rows.map(r => r.title)).toEqual(['Three']);
    expect(rows[0].path).toBe('X > B');
  });
});

describe('relatedRows', () => {
  it('keeps inheritsFrom, skips the 41 conformsTo entries', () => {
    const rows = relatedRows(WKWEBVIEW, { title: 'WKWebView', framework: 'WebKit' });

    expect(rows.map(r => r.title)).toEqual(['NSView', 'UIView']);
    expect(rows.every(r => r.origin === 'inheritsFrom of WKWebView')).toBe(true);
  });

  it('keeps conformingTypes (protocol adopters)', () => {
    const rows = relatedRows(DELEGATE, { title: 'UITableViewDelegate', framework: 'UIKit' });

    expect(rows.map(r => r.origin)).toContain('conformingTypes of UITableViewDelegate');
    expect(rows.map(r => r.title)).toContain('UITableViewController');
  });
});

describe('URL helpers', () => {
  it('finds the URL parent of a member and of a type, and none for a framework', () => {
    expect(parentUrl(`${WK_URL}/load(_:)-4xx8m`)).toBe(WK_URL);
    expect(parentUrl(WK_URL)).toBe(`${SITE}/documentation/webkit`);
    expect(parentUrl(`${SITE}/documentation/webkit`)).toBeUndefined();
    expect(docDepth(`${WK_URL}/load(_:)`)).toBe(3);
    expect(docDepth(`${SITE}/videos/play/wwdc2025/1/`)).toBe(0);
  });
});

describe('mergeByUrl', () => {
  it('keeps the first origin of a duplicate URL, ignoring case and a trailing slash', () => {
    const merged = mergeByUrl([
      [row('A', `${SITE}/documentation/x/a`, { origin: 'search' })],
      [row('A again', `${SITE}/documentation/X/A/`, { origin: 'member of X' }), row('B', `${SITE}/documentation/x/b`)],
    ]);

    expect(merged.map(r => r.title)).toEqual(['A', 'B']);
    expect(merged[0].origin).toBe('search');
  });

  it('cuts the pool at the 1024 cap, dropping the last (least related) rows', () => {
    const rows = Array.from({ length: 1100 }, (_, i) => row(`r${i}`, `${SITE}/documentation/x/${i}`));

    const merged = mergeByUrl([rows]);

    expect(merged).toHaveLength(WIDE_RECALL_CONFIG.MAX_CANDIDATES);
    expect(merged[0].title).toBe('r0');
    expect(merged.at(-1)?.title).toBe('r1023');
  });
});

describe('expandHierarchy through the fetch seam', () => {
  const framework: DocJson = {
    metadata: { title: 'WebKit' },
    topicSections: [{ title: 'Web views', identifiers: ['wk', 'wv'] }, { title: 'Other', identifiers: ['ot'] }],
    references: {
      wk: { title: 'WKWebView', url: '/documentation/webkit/wkwebview' },
      wv: { title: 'WebView', url: '/documentation/webkit/webview', abstract: [{ text: 'A legacy view.' }] },
      ot: { title: 'Unrelated', url: '/documentation/webkit/unrelated' },
    },
  };
  const hits = [row('WKWebView', WK_URL)];

  it('returns children, then the siblings listed beside the type, then relationship rows, and names nothing missing', async () => {
    mockFetch.mockImplementation((url: string) =>
      jsonResponse(url.endsWith('/documentation/webkit/wkwebview.json') ? WKWEBVIEW : framework));

    const { rows, failures } = await expandHierarchy(hits, { pinned: hits[0] });

    expect(failures).toEqual([]);
    const origins = rows.map(r => r.origin);
    expect(origins.filter(o => o === 'member of WKWebView')).toHaveLength(95);
    expect(rows.filter(r => r.origin === 'sibling of WKWebView').map(r => r.title)).toEqual(['WebView']);
    expect(rows.filter(r => r.origin === 'inheritsFrom of WKWebView')).toHaveLength(2);
    expect(origins.indexOf('sibling of WKWebView')).toBeGreaterThan(origins.lastIndexOf('member of WKWebView'));
    expect(origins.indexOf('inheritsFrom of WKWebView')).toBeGreaterThan(origins.lastIndexOf('sibling of WKWebView'));
    expect(mockFetch).toHaveBeenCalledTimes(2);

    mockFetch.mockClear();
    await expandHierarchy(hits, { pinned: hits[0] });
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('expands the parent type of a member hit: its children are the siblings', async () => {
    // The member page itself is empty here: only its parent type page carries the children.
    mockFetch.mockImplementation((url: string) => jsonResponse(url.includes('/load(_:)') ? {} : WKWEBVIEW));
    const member = row('load(_:)', `${WK_URL}/load(_:)-4xx8m`);

    const { rows } = await expandHierarchy([member], { pinned: member });

    expect(rows.some(r => r.origin === 'sibling of load(_:)' && r.title === 'evaluateJavaScript(_:completionHandler:)')).toBe(true);
    expect(rows.some(r => r.url === member.url)).toBe(false);
  });

  it('skips articles, tutorials and samples, and expands the pinned hit first', async () => {
    mockFetch.mockImplementation(() => jsonResponse({}));
    const article = row('An article', `${SITE}/documentation/webkit/an-article`, { type: 'documentation-article' });
    const sample = row('A sample', `${SITE}/documentation/webkit/a-sample`, { type: 'sample-code' });
    const type = row('WebView', `${SITE}/documentation/webkit/webview`);

    await expandHierarchy([article, sample, type], { pinned: type });

    const fetched = mockFetch.mock.calls.map(c => String(c[0]));
    expect(fetched.some(u => u.includes('an-article') || u.includes('a-sample'))).toBe(false);
    expect(fetched[0]).toContain('/webkit/webview.json');
  });

  it('limits the expansion to the top K hits', async () => {
    mockFetch.mockImplementation(() => jsonResponse({}));
    const many = Array.from({ length: 8 }, (_, i) => row(`T${i}`, `${SITE}/documentation/fw${i}/t${i}`));

    await expandHierarchy(many, { pinned: many[0] });

    // 5 hits and their (distinct) framework parents
    expect(mockFetch).toHaveBeenCalledTimes(WIDE_RECALL_CONFIG.EXPAND_TOP_K * 2);
  });

  it('names a page that cannot be fetched instead of failing, and still returns the rest', async () => {
    mockFetch.mockImplementation((url: string) =>
      url.endsWith('/documentation/webkit/wkwebview.json')
        ? jsonResponse(WKWEBVIEW)
        : Promise.resolve({ ok: false, status: 404, statusText: 'Not Found' }));

    const { rows, failures } = await expandHierarchy(hits, { pinned: hits[0] });

    expect(failures).toHaveLength(1);
    expect(failures[0]).toMatch(/^"WKWebView" failed \(/);
    expect(rows.filter(r => r.origin === 'member of WKWebView')).toHaveLength(95);
  });

  it('drops sample projects from the topic sections when the search type is documentation, and keeps them otherwise', async () => {
    const withSample: DocJson = {
      metadata: { title: 'WebKit' },
      topicSections: [{ title: 'Samples', identifiers: ['sm', 'sy'] }],
      references: {
        sm: { title: 'A sample project', url: '/documentation/webkit/a-sample', role: 'sampleCode' },
        sy: { title: 'WKUserScript', url: '/documentation/webkit/wkuserscript', role: 'symbol' },
      },
    };
    const fw = [row('WebKit', `${SITE}/documentation/webkit`)];
    mockFetch.mockImplementation(() => jsonResponse(withSample));

    const filtered = await expandHierarchy(fw, { pinned: fw[0], filterType: 'documentation' });
    expect(filtered.rows.map(r => r.title)).toEqual(['WKUserScript']);

    apiCache.clear();
    const all = await expandHierarchy(fw, { pinned: fw[0], filterType: 'all' });
    expect(all.rows.map(r => r.title)).toEqual(['A sample project', 'WKUserScript']);
  });

  it('K = 5: a type found by a sub-query is expanded even when every original hit is a member', async () => {
    mockFetch.mockImplementation(() => jsonResponse({}));
    const members = Array.from({ length: 6 }, (_, i) => row(`m${i}`, `${SITE}/documentation/fw/type${i}/m${i}`));
    const target = row('Target', `${SITE}/documentation/fw/target`);
    // The same pool wideRecall builds: the original list first, then the sub-query hits.
    const merged = mergeByUrl([members, [target]]);

    await expandHierarchy(merged, { pinned: members[0] });

    const fetched = mockFetch.mock.calls.map(c => String(c[0]));
    expect(fetched.some(u => u.endsWith('/documentation/fw/target.json'))).toBe(true);
  });
});
