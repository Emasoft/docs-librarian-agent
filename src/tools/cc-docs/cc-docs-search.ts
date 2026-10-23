/**
 * TRDD-WXJTXCAY increment 3 — Jev pass 1: scoring of index pages.
 *
 * The pass-1 pool is the FULL deduplicated page list from the live index: Jev
 * must see every candidate it scores (reports/eval/20261002_185433+0200-jev-misses-root-cause.md),
 * so an index above the active candidate cap FAILS with the observed count and
 * the cap instead of being silently sliced. Unlike the Apple docs relevance
 * route there is no direct #1 to pin (the pool has no query-ranked order), so
 * Jev's own selection is used as-is and the selected pages are returned sorted
 * by score then index order. Fetching the selected pages is increment 4.
 *
 * Provider resolution, complete-row hashing, 16-row batches, bounded workers,
 * retries, the batch deadline, all-or-nothing failure and cost accounting are
 * the shared selectWithJev seam; the Claude Code source carries its own Jev
 * statement ('cc-docs') so its scores can never collide with the Apple docs or
 * WWDC cache namespaces.
 */

import { AppError, ErrorType } from '../../types/error.js';
import { WIDE_RECALL_CONFIG } from '../../utils/constants.js';
import { formatJevUsage, selectWithJev, type JevResult, type JevRow } from '../../utils/jev-select.js';
import type { LiveIndexPage } from './live-index.js';

/** One selected pass-1 page: score plus the page it was scored from. */
export interface SelectedPage {
  /** Index into the candidate page list passed to scoreIndexPagesWithJev. */
  index: number;
  /** Jev score for this page. */
  score: number;
  /** The scored page itself. */
  page: LiveIndexPage;
}

/** Result of Jev pass 1: selected pages (best first) plus the shared Jev accounting. */
export interface Pass1Result {
  selected: SelectedPage[];
  noStrongMatch: boolean;
  weakMatch: boolean;
  jev: JevResult;
  /** One-line Jev cost for the tool output (shared formatter). */
  usage: string;
}

/**
 * Explicit JevRow conversion from a live-index page: title, summary, canonical
 * URL and EVERY topic path of the page, joined by " | " (the primary path
 * first). Empty/missing optional fields are omitted, not sent as empty
 * strings. Explicit fields only: never spread the domain object.
 */
export function liveIndexPageToJevRow(page: LiveIndexPage): JevRow {
  const row: JevRow = { title: page.title, url: page.url };
  if (page.summary) {
    row.summary = page.summary;
  }
  // Every distinct placement path, primary first. The joined value is a LIST
  // of topic paths, not a single path: the separator is the literal " | ".
  const topics = page.topicPaths.join(' | ');
  if (topics) {
    row.topics = topics;
  }
  return row;
}

/**
 * Jev pass 1 over the deduplicated live-index pages. Any candidate-cap or Jev
 * failure propagates (all-or-nothing): a partially scored pool is never
 * returned as if complete.
 */
export async function scoreIndexPagesWithJev(
  query: string,
  pages: LiveIndexPage[],
  opts: {
    /** Pass-1 page cap; the handler asks for maxPages + 1 so a picked changelog needs no slot (work order D4, D10). */
    maxSelectedPages?: number;
    env?: NodeJS.ProcessEnv;
    fetchImpl?: typeof fetch;
    signal?: AbortSignal;
    sleep?: (ms: number) => Promise<void>;
  } = {},
): Promise<Pass1Result> {
  // Preflight the active candidate cap BEFORE any request: the pass-1 pool is
  // the full deduplicated page list, so an over-cap index is a hard error with
  // the observed count and the cap, never a silent slice of the tail.
  if (pages.length > WIDE_RECALL_CONFIG.MAX_CANDIDATES) {
    throw new AppError({
      type: ErrorType.INVALID_INPUT,
      message:
        `Claude Code docs index has ${pages.length} candidate pages, above the active Jev candidate cap ` +
        `(${WIDE_RECALL_CONFIG.MAX_CANDIDATES}). Scoring fewer than every candidate would silently drop pages Jev must see.`,
      suggestions: ['Retry later; if the index keeps growing, the cap needs a documented bump in the source.'],
    });
  }
  const rows = pages.map(liveIndexPageToJevRow);
  // No pinDirectTop here: the pool has no direct #1 to pin (see module comment).
  const jev = await selectWithJev(query, rows, {
    maxResults: opts.maxSelectedPages,
    source: 'cc-docs',
    env: opts.env,
    fetchImpl: opts.fetchImpl,
    signal: opts.signal,
    sleep: opts.sleep,
  });
  // Sort selected by score then index order (selectWithJev already does; the
  // mapping back to pages keeps the selection's own order).
  const selected = jev.selected.map(s => ({ index: s.index, score: s.score, page: pages[s.index] }));
  return {
    selected,
    noStrongMatch: jev.noStrongMatch,
    weakMatch: jev.weakMatch,
    jev,
    usage: formatJevUsage(jev),
  };
}
