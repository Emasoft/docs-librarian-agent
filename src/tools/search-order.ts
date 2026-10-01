/**
 * Ordering and summaries for the relevance route of search_apple_docs (select off, and the pool line).
 * Nothing here drops a result: members are grouped and counted, never hidden.
 */
import { docDepth } from './search-expand.js';
import type { SearchResult } from './search-result-parser.js';

/** The type a member belongs to ("NavigationStack" for ".../navigationstack/init(root:)"), or undefined for a non-member. */
export function memberParent(result: SearchResult): string | undefined {
  if (result.type !== 'documentation' || docDepth(result.url) < 3) {
    return undefined;
  }
  return result.hierarchy?.at(-2) ?? new URL(result.url).pathname.split('/').filter(Boolean).at(-2);
}

/**
 * The first result of the original query is pinned; then types, articles and samples in Apple's order; then the
 * members, grouped by the type they belong to (groups in order of first appearance, members in Apple's order).
 */
/**
 * The first result of the original query is pinned; then types, articles and samples in Apple's order; then the
 * members, grouped by the type they belong to. Groups of a type that is itself in the results come first, in that
 * type's rank; the other groups follow in order of first appearance. Members keep Apple's order inside a group.
 */
export function orderMembersGrouped(results: SearchResult[]): SearchResult[] {
  const [top, ...rest] = results;
  if (!top) {
    return [];
  }
  const head = [{ ...top, pinned: true }, ...rest.filter(r => memberParent(r) === undefined)];
  const groups = new Map<string, SearchResult[]>();
  for (const r of rest) {
    const parent = memberParent(r);
    if (parent !== undefined) {
      groups.set(parent, [...(groups.get(parent) ?? []), r]);
    }
  }
  const rank = (parent: string): number => {
    const at = head.findIndex(r => r.title === parent);
    return at === -1 ? Infinity : at;
  };
  // Array.sort is stable: groups that tie (not in the results) keep their first-appearance order.
  const ordered = [...groups].sort(([a], [b]) => rank(a) - rank(b));
  return [...head, ...ordered.flatMap(([, members]) => members)];
}

const POOL_BREAKDOWN_SHOWN = 4;

/** `Pool: 430 candidates (95 member of WKWebView, 22 search, ...); raise maxResults or use select: false to see more`. */
export function formatPoolLine(pool: SearchResult[]): string {
  const counts = new Map<string, number>();
  for (const r of pool) {
    const origin = r.origin ?? 'search';
    counts.set(origin, (counts.get(origin) ?? 0) + 1);
  }
  const sorted = [...counts].sort((a, b) => b[1] - a[1]);
  const shown = sorted.slice(0, POOL_BREAKDOWN_SHOWN).map(([origin, n]) => `${n} ${origin}`);
  if (sorted.length > POOL_BREAKDOWN_SHOWN) {
    shown.push(`${sorted.length - POOL_BREAKDOWN_SHOWN} more origins`);
  }
  return `Pool: ${pool.length} candidates (${shown.join(', ')}); raise maxResults or use select: false to see more`;
}
