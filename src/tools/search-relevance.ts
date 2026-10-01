/**
 * The relevance route of search_apple_docs: wide recall (the original search plus deterministic sub-queries plus the
 * hierarchy of the top hits), then Jev precision with the direct #1 pinned. One deadline bounds the whole call.
 */
import { AppError, ErrorType } from '../types/error.js';
import { WIDE_RECALL_CONFIG } from '../utils/constants.js';
import { formatJevUsage, pinDirectTop, selectWithJev, type JevResult, type JevRow } from '../utils/jev-select.js';
import { fetchAppleDocsSearch } from './apple-search-api.js';
import { deriveSubQueries, expandHierarchy, mergeByUrl } from './search-expand.js';
import { formatPoolLine, orderMembersGrouped } from './search-order.js';
import { formatSearchResultsResponse, type FormatOptions } from './search-parser.js';
import type { SearchResult } from './search-result-parser.js';

export interface Budget {
  signal: AbortSignal;
  /** Counts one Apple/Jev request for the deadline message. */
  track: <T>(p: Promise<T>) => Promise<T>;
}

/**
 * Runs `run` under the wide-recall deadline. Past it the call FAILS (fail fast, never a partial list presented as
 * complete) and the signal aborts the search and page fetches (the httpClient queue skips aborted tasks) and stops
 * the Jev workers from starting new batches. WHY a race as well as the signal: a Jev batch already in flight does
 * not take the signal, so only the race guarantees the caller is released at the deadline; every abandoned
 * request has its rejection handled.
 */
export async function withDeadline<T>(run: (budget: Budget) => Promise<T>, deadlineMs: number = WIDE_RECALL_CONFIG.DEADLINE_MS): Promise<T> {
  const controller = new AbortController();
  let started = 0;
  let finished = 0;
  const track = <U>(p: Promise<U>): Promise<U> => {
    started++;
    return p.finally(() => {
      finished++;
    });
  };
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new AppError({
        type: ErrorType.TIMEOUT,
        message: `Jev selection failed: wide-recall deadline (${deadlineMs / 1000} s) exceeded after ${finished} of ${started} requests`,
        suggestions: ['Retry with ranking: classic, or with select: false.'],
      }));
    }, deadlineMs);
  });
  try {
    return await Promise.race([run({ signal: controller.signal, track }), deadline]);
  } finally {
    clearTimeout(timer);
  }
}

const tag = (rows: SearchResult[], origin: string): SearchResult[] => rows.map(r => ({ ...r, origin }));
const reason = (err: unknown): string => (err instanceof Error ? err.message : String(err));

interface WideRecall {
  /** The original query's own results (origin "search"); [0] is the pinned direct #1. */
  original: SearchResult[];
  /** Original hits, sub-query hits, then hierarchy rows, merged by URL and capped. */
  pool: SearchResult[];
  incomplete: string[];
}

async function wideRecall(query: string, type: string, searchUrl: string, budget: Budget): Promise<WideRecall> {
  const subQueries = deriveSubQueries(query);
  const incomplete: string[] = [];
  // The original query is queued FIRST (latency: it must not wait behind the sub-queries on the small queue), then
  // the sub-queries; the httpClient queue and limiter pace them. The original's failure is fatal, as in the classic
  // route; its rejection is handled by the await below, in the same synchronous run as the sub-query starts.
  const originalRows = budget.track(fetchAppleDocsSearch(query, type, searchUrl, budget.signal));
  // A sub-query failure is named, not fatal; its handlers are attached here so an abandoned one can never become an
  // unhandled rejection.
  const subs = subQueries.map(q => budget.track(fetchAppleDocsSearch(q, type, searchUrl, budget.signal)).then(
    rows => tag(rows, `search: ${q}`),
    (err: unknown) => {
      incomplete.push(`"${q}" failed (${reason(err)})`);
      return [] as SearchResult[];
    },
  ));
  const original = tag(await originalRows, 'search');
  const subRows = await Promise.all(subs);
  // WHY: past the deadline the caller is already released; expansion and Jev would only spend requests nobody reads.
  budget.signal.throwIfAborted();
  const hits = mergeByUrl([original, ...subRows]);
  const expansion = type === 'sample'
    ? { rows: [], failures: [] }
    : await expandHierarchy(hits, { pinned: original[0], filterType: type, signal: budget.signal, track: budget.track });
  budget.signal.throwIfAborted();
  return {
    original,
    pool: mergeByUrl([original, ...subRows, expansion.rows]),
    incomplete: [...incomplete, ...expansion.failures],
  };
}

const toJevRow = (r: SearchResult): JevRow => ({
  title: r.title,
  // An empty description is omitted, not sent as an empty field.
  summary: r.description || undefined,
  url: r.url,
  // Expanded rows carry the page path ("WebKit > WKWebView > Executing JavaScript"); search rows the framework.
  topics: r.path ?? r.framework,
});

/** select off: the original search only (no expansion requests), pinned #1, members grouped by their type. */
export async function searchRelevanceUnselected(query: string, type: string, searchUrl: string) {
  const results = orderMembersGrouped(await fetchAppleDocsSearch(query, type, searchUrl));
  return formatSearchResultsResponse(results, query, searchUrl, type, { ranking: 'relevance', layout: 'members' });
}

/** select on: wide recall, then Jev with the direct #1 pinned. maxResults 1 skips recall and Jev: only #1 can win. */
export async function searchRelevanceSelected(query: string, type: string, searchUrl: string, maxResults: number | undefined) {
  return withDeadline(async budget => {
    const base: FormatOptions = { ranking: 'relevance', layout: 'flat' };
    if (maxResults === 1) {
      const original = tag(await budget.track(fetchAppleDocsSearch(query, type, searchUrl, budget.signal)), 'search');
      const results = original.slice(0, 1).map(r => ({ ...r, pinned: true }));
      return formatSearchResultsResponse(results, query, searchUrl, type, {
        ...base,
        scored: original.length,
        selectedNote: `Selected ${results.length} of ${original.length} (top search result pinned; Jev not called because maxResults is 1)`,
        usage: formatJevUsage(undefined),
      });
    }
    const { original, pool, incomplete } = await wideRecall(query, type, searchUrl, budget);
    if (pool.length === 0) {
      return formatSearchResultsResponse([], query, searchUrl, type, { ...base, incomplete });
    }
    const jev: JevResult = await budget.track(selectWithJev(query, pool.map(toJevRow), { maxResults, source: 'docs', signal: budget.signal }));
    // WHY pinDirectTop: pool[0] is the direct #1 of the original query and is kept first; without one there is nothing to pin.
    const picks = original.length > 0 ? pinDirectTop(jev, maxResults) : jev.selected;
    const results = picks.map((s, i) => ({ ...pool[s.index], score: s.score, pinned: original.length > 0 && i === 0 }));
    return formatSearchResultsResponse(results, query, searchUrl, type, {
      ...base,
      noStrongMatch: jev.noStrongMatch,
      weakMatch: jev.weakMatch,
      scored: jev.scored,
      usage: formatJevUsage(jev),
      poolLine: pool.length > results.length ? formatPoolLine(pool) : undefined,
      incomplete,
    });
  });
}
