/**
 * TRDD-WXJTXCAY increment 4 — selected-page fetching wired into orchestration.
 *
 * Fetches ONLY the pages Jev pass 1 selected, under the card's
 * "Selected-page fetching" contract:
 * - per-call cache busting, Markdown/text MIME, byte limits, and redirect
 *   revalidation come from the increment-1 seam fetchClaudeCodeDocPage
 *   (reused, not duplicated);
 * - bounded concurrency: a fixed-size semaphore, never more than
 *   CC_DOCS_MAX_CONCURRENT_PAGE_FETCHES pages in flight;
 * - cancellation: the caller's signal aborts before any fetch starts and is
 *   combined into the signal of every in-flight fetch;
 * - NO deadline of its own: the search handler owns the single whole-tool
 *   deadline and passes its signal here (increment 8c, work order D9);
 * - any selected-page failure fails the whole search and identifies the page, EXCEPT one case (Q8 option 2, card User
 *   decisions item 4; amended 2026-10-27): a page whose fetch redirects off the docs host (typed CcDocsOffHostRedirectError) is a RESULT,
 *   returned in `moved` with its target; it sets no failure and aborts no sibling. HTTPS downgrade, a non-docs path on
 *   the right host and every network error still fail the search;
 * - the text is returned RAW (not stripped): resolvePageSections strips it
 *   exactly once, on search and on direct read alike (work order D11).
 *
 * No section trees, no scoring windows, no Jev pass 2, no response assembly —
 * those live in other modules (see TRDD-WXJTXCAY).
 */

import { AppError, ErrorType } from '../../types/error.js';
import { CcDocsOffHostRedirectError, fetchClaudeCodeDocPage, type FetchedDocPage } from './live-index.js';
import type { SelectedPage } from './cc-docs-search.js';
import { CC_DOCS_MAX_CONCURRENT_PAGE_FETCHES } from '../../utils/constants.js';

/** One selected page with its fetched RAW text. */
export interface FetchedSelectedPage {
  /** Pass-1 index of the page in the candidate list. */
  index: number;
  /** Pass-1 Jev score. */
  score: number;
  /** The selected page (canonical URL, title, topic, summary). */
  page: SelectedPage['page'];
  /** The fetched page text, RAW (injected blockquote and widgets still present); resolvePageSections strips it, once. */
  text: string;
}

/** A selected page whose fetch redirected off the docs host: reported, never searched, the target never fetched. */
export interface MovedSelectedPage {
  /** Pass-1 index of the page in the candidate list. */
  index: number;
  /** Pass-1 Jev score. */
  score: number;
  /** The selected page (canonical URL, title, topic, summary). */
  page: SelectedPage['page'];
  /** The off-host redirect target, display text only. */
  targetUrl: string;
}

/** Result of fetchSelectedPages: both lists keep the selection's own order. */
export interface FetchSelectedPagesResult {
  fetched: FetchedSelectedPage[];
  moved: MovedSelectedPage[];
}

export interface FetchSelectedPagesOptions {
  /** Injection seam for tests (replaces the whole page fetch). */
  fetchPageImpl?: (url: string, options?: { signal?: AbortSignal }) => Promise<FetchedDocPage>;
  /** Test seam below the page fetch: the real redirect and host checks of fetchClaudeCodeDocPage still run. */
  fetchImpl?: typeof fetch;
  /** Cancellation signal (the handler's deadline-plus-caller signal) shared by every in-flight fetch. */
  signal?: AbortSignal;
}

/**
 * Fail the whole search naming the page that failed. WHY identify the page:
 * the caller must be able to tell which selected page broke the search, not
 * just that "a fetch failed".
 */
function failSelectedPage(page: SelectedPage, cause: unknown): AppError {
  const reason = cause instanceof Error ? cause.message : String(cause);
  return new AppError({
    type: ErrorType.NETWORK_ERROR,
    message: `Claude Code docs selected page failed: "${page.page.title}" (${page.page.url}): ${reason}`,
    suggestions: ['Retry the search; a selected page must succeed or the whole search fails (no partial results).'],
  });
}

/**
 * Fetch every selected page under bounded concurrency and cancellation; any
 * failure fails the whole search and identifies the page, except an off-host redirect (a moved page is a result). Returns the fetched
 * pages in the selection's own order (score, then index order — the pass-1
 * sort), with the RAW text, and the moved pages in the same order.
 */
export async function fetchSelectedPages(
  selected: SelectedPage[],
  options: FetchSelectedPagesOptions = {},
): Promise<FetchSelectedPagesResult> {
  if (selected.length === 0) {
    throw new AppError({
      type: ErrorType.INVALID_INPUT,
      message: 'Claude Code docs search selected no pages; nothing to fetch.',
    });
  }
  options.signal?.throwIfAborted();

  // One in-flight registry per invocation. The live index is deduplicated by
  // canonical URL and Jev selects distinct indices, so duplicate pages do not
  // arise today; the registry enforces the within-call coalescing contract if
  // that ever changes. It must never outlive this call.
  const inflight = new Map<string, Promise<FetchedDocPage>>();
  const fetchPageImpl =
    options.fetchPageImpl ??
    ((url: string, opts?: { signal?: AbortSignal }) =>
      fetchClaudeCodeDocPage(url, { signal: opts?.signal, inflight, fetchImpl: options.fetchImpl }));

  // Gap (g): a local controller releases any in-flight fetch on early exit, and the caller's signal is combined into
  // EVERY in-flight fetch (not only checked between fetches), so a caller abort or the handler's deadline cancels
  // the requests that are already running.
  const local = new AbortController();
  const fetchSignal = options.signal ? AbortSignal.any([options.signal, local.signal]) : local.signal;

  try {
    const results = new Map<number, FetchedSelectedPage>();
    const movedResults = new Map<number, MovedSelectedPage>();
    let next = 0;
    let failure: { item: SelectedPage; error: unknown } | undefined;

    // Semaphore worker: pull the next selected page until none is left, a
    // fetch fails (all-or-nothing), or the caller's signal aborts.
    const worker = async (): Promise<void> => {
      while (next < selected.length && failure === undefined) {
        options.signal?.throwIfAborted();
        const item = selected[next++];
        try {
          const fetched = await fetchPageImpl(item.page.url, { signal: fetchSignal });
          results.set(item.index, { index: item.index, score: item.score, page: item.page, text: fetched.text });
        } catch (error) {
          // WHY the signal is checked first: fetchClaudeCodeDocPage wraps an aborted in-flight fetch as
          // NETWORK_ERROR, so a caller abort (or the handler's TIMEOUT deadline) would otherwise be reported as a
          // page failure naming a healthy page. An abort is the caller's, never the page's: rethrow its reason.
          if (options.signal?.aborted) {
            throw options.signal.reason;
          }
          // Q8 option 2: an off-host redirect is a RESULT. It must set no failure and abort no sibling: the page is
          // reported as moved and the healthy pages still get searched. Keyed on the typed error, never on message text.
          if (error instanceof CcDocsOffHostRedirectError) {
            movedResults.set(item.index, { index: item.index, score: item.score, page: item.page, targetUrl: error.targetUrl });
            continue;
          }
          // Gap (h): record the item that actually failed. WHY: with concurrent workers the first selected page
          // without a result may not have started or may still be in flight, so selected.find named a healthy page.
          if (failure === undefined) {
            failure = { item, error };
            // WHY abort now: the search fails as a whole on the first page failure, so sibling in-flight fetches are
            // wasted work; without this they run to their own per-fetch timeout before Promise.all settles and delay
            // the failure. Later sibling errors (caused by this abort) cannot overwrite `failure`: it is already set.
            // A caller abort (or the deadline) that races this page failure wins: a sibling then rethrows the signal's reason.
            local.abort();
          }
          return;
        }
      }
    };

    await Promise.all(
      Array.from({ length: Math.min(CC_DOCS_MAX_CONCURRENT_PAGE_FETCHES, selected.length) }, worker),
    );
    if (failure !== undefined) {
      throw failSelectedPage(failure.item, failure.error);
    }
    options.signal?.throwIfAborted();
    // Preserve the selection's own order (score, then index order).
    return {
      fetched: selected.filter(s => results.has(s.index)).map(s => results.get(s.index)!),
      moved: selected.filter(s => movedResults.has(s.index)).map(s => movedResults.get(s.index)!),
    };
  } finally {
    local.abort(); // release any in-flight fetch on early exit
  }
}
