/**
 * Relevance-route ordering (select off): the REAL captured Apple search fixtures go through the fetch seam, so the
 * order is checked on the same items the live tool returns. Nothing may be dropped.
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { fetchAppleDocsSearch } from '../../src/tools/apple-search-api.js';
import { formatSearchResults } from '../../src/tools/search-parser.js';
import { formatPoolLine, memberParent, orderMembersGrouped } from '../../src/tools/search-order.js';
import type { SearchResult } from '../../src/tools/search-result-parser.js';
import { searchCache } from '../../src/utils/cache.js';

const mockFetch = global.fetch as jest.Mock;
const fixture = (name: string): string => readFileSync(join(__dirname, '..', 'fixtures', name), 'utf-8');
const SEARCH_URL = 'https://developer.apple.com/search';

async function searchFixture(name: string, query: string): Promise<SearchResult[]> {
  mockFetch.mockImplementation(() => Promise.resolve({ ok: true, status: 200, text: () => Promise.resolve(fixture(name)) }));
  return fetchAppleDocsSearch(query, 'all', SEARCH_URL);
}

beforeEach(() => {
  searchCache.clear();
  mockFetch.mockReset();
});

describe('orderMembersGrouped on the NavigationStack fixture', () => {
  it('pins the direct #1, keeps types and articles next, then groups members by their type, dropping nothing', async () => {
    const results = await searchFixture('apple-search-navigationstack.jsonl', 'SwiftUI NavigationStack');
    const ordered = orderMembersGrouped(results);

    expect(results).toHaveLength(20);
    expect(ordered).toHaveLength(20);
    expect(new Set(ordered.map(r => r.url))).toEqual(new Set(results.map(r => r.url)));
    expect(ordered[0]).toMatchObject({ title: 'NavigationStack', pinned: true });
    expect(ordered.slice(1, 3).map(r => r.title)).toEqual(['NavigationPath', 'Understanding the navigation stack']);
    expect(ordered.slice(1).filter(r => r.pinned)).toHaveLength(0);

    const firstMember = ordered.findIndex(r => memberParent(r) !== undefined);
    expect(ordered.slice(0, firstMember).every(r => memberParent(r) === undefined)).toBe(true);
    // each types members are contiguous: the sequence of parents never revisits one
    const parents = ordered.slice(firstMember).map(r => memberParent(r));
    const runs = parents.filter((p, i) => p !== parents[i - 1]);
    expect(new Set(runs).size).toBe(runs.length);
    expect(runs).toEqual(['NavigationStack', 'NavigationPath', 'ToolbarRole', 'View']);
  });

  it('prints "Members of <Type> (N)" headings with the counts and numbering that continues', async () => {
    const results = await searchFixture('apple-search-navigationstack.jsonl', 'SwiftUI NavigationStack');
    const text = formatSearchResults(orderMembersGrouped(results), 'SwiftUI NavigationStack', 'all', SEARCH_URL, {
      ranking: 'relevance',
      layout: 'members',
    });

    expect([...text.matchAll(/^## (Members of .+)$/gm)].map(m => m[1])).toEqual([
      'Members of NavigationStack (4)',
      'Members of NavigationPath (11)',
      'Members of ToolbarRole (1)',
      'Members of View (1)',
    ]);
    expect([...text.matchAll(/^### (\d+)\. /gm)].map(m => Number(m[1]))).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
    expect(text).toContain('### 1. NavigationStack 📌 Top search result');
    expect(text).toContain('**Results found:** 20');
  });
});

describe('orderMembersGrouped on the UICornerCurve fixture', () => {
  it('returns every result (21 in, 21 out)', async () => {
    const results = await searchFixture('apple-search-uicornercurve.jsonl', 'UICornerCurve');

    expect(results).toHaveLength(21);
    expect(orderMembersGrouped(results)).toHaveLength(21);
  });
});

describe('a member pinned as #1', () => {
  const base = 'https://developer.apple.com/documentation/webkit/wkwebview';
  const entry = (title: string, path: string, hierarchy: string[]): SearchResult =>
    ({ title, url: `${base}${path}`, type: 'documentation', description: '', hierarchy });

  it('prints one "Members of X" heading, counted without the pinned row', () => {
    const results = [
      entry('evaluateJavaScript(_:)', '/evaluatejavascript(_:)', ['WebKit', 'WKWebView', 'evaluateJavaScript(_:)']),
      entry('WKWebView', '', ['WebKit', 'WKWebView']),
      entry('load(_:)', '/load(_:)', ['WebKit', 'WKWebView', 'load(_:)']),
      entry('reload()', '/reload()', ['WebKit', 'WKWebView', 'reload()']),
    ];

    const text = formatSearchResults(orderMembersGrouped(results), 'evaluateJavaScript', 'all', SEARCH_URL, {
      ranking: 'relevance',
      layout: 'members',
    });

    expect([...text.matchAll(/^## (Members of .+)$/gm)].map(m => m[1])).toEqual(['Members of WKWebView (2)']);
    expect(text.indexOf('### 1. evaluateJavaScript(_:)')).toBeLessThan(text.indexOf('## Members of WKWebView'));
  });
});

describe('orderMembersGrouped edge cases', () => {
  it('returns [] for no results', () => {
    expect(orderMembersGrouped([])).toEqual([]);
  });

  it('takes the member parent from the URL when the breadcrumb is missing, and treats articles as non-members', () => {
    const member: SearchResult = { title: 'load(_:)', url: 'https://developer.apple.com/documentation/webkit/wkwebview/load(_:)', type: 'documentation', description: '' };
    const article: SearchResult = { ...member, title: 'An article', url: 'https://developer.apple.com/documentation/webkit/wkwebview/an-article', type: 'documentation-article' };

    expect(memberParent(member)).toBe('wkwebview');
    expect(memberParent(article)).toBeUndefined();
  });
});

describe('formatPoolLine', () => {
  it('summarizes the pool by origin, largest first, and says how to see more', () => {
    const row = (origin: string, i: number): SearchResult => ({ title: origin, url: `https://developer.apple.com/documentation/x/${i}`, type: 'documentation', description: '', origin });
    const origins = ['member of WKWebView', 'member of WKWebView', 'member of WKWebView', 'search', 'search', 'sibling of A', 'inheritsFrom of B', 'search: x'];

    expect(formatPoolLine(origins.map(row))).toBe(
      'Pool: 8 candidates (3 member of WKWebView, 2 search, 1 sibling of A, 1 inheritsFrom of B, 1 more origins); raise maxResults or use select: false to see more',
    );
  });
});
