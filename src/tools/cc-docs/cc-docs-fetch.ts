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
 *   passed to each in-flight fetch;
 * - one whole-tool deadline: past it the search FAILS (fail fast, never a
 *   partial result) and the signal aborts the remaining fetches;
 * - any selected-page failure fails the whole search and identifies the page;
 * - fetched text flows through as inert data (see page-text.ts).
 *
 * No section trees, no scoring windows, no Jev pass 2, no response assembly —
 * later increments (see TRDD-WXJTXCAY).
 */

import { AppError, ErrorType } from '../../types/error.js';
import { WIDE_RECALL_CONFIG } from '../../utils/constants.js';
import { fetchClaudeCodeDocPage, type FetchedDocPage } from './live-index.js';
import { stripCcDocsPageText } from './page-text.js';
import type { SelectedPage } from './cc-docs-search.js';

/** How many selected pages may be in flight at once. */
export const CC_DOCS_MAX_CONCURRENT_PAGE_FETCHES = 4;

/** One selected page with its fetched (normalized, inert) text. */
export interface FetchedSelectedPage {
  /** Pass-1 index of the page in the candidate list. */
  index: number;
  /** Pass-1 Jev score. */
  score: number;
  /** The selected page (canonical URL, title, topic, summary). */
  page: SelectedPage['page'];
  /** The fetched page text, blockquote/widget-stripped, as inert data. */
  text: string;
}

export interface FetchSelectedPagesOptions {
  /** Injection seam for tests. */
  fetchPageImpl?: (url: string, options?: { signal?: AbortSignal }) => Promise<FetchedDocPage>;
  /** Cancellation signal shared by every in-flight fetch. */
  signal?: AbortSignal;
  /** One whole-tool deadline in ms (defaults to the shared wide-recall deadline). */
  deadlineMs?: number;
}

/**
 * Fail the whole search naming the page that failed. WHY identify the page:
 * the caller must be able to tell which selected page broke the search, not
 * just that "a fetch failed".
 */
function failSelectedPage(page: SelectedPage, cause: unknown): AppError {
  const reason = cause instanceof Error ? cause.message : String(cause);
  if (cause instanceof AppError && cause.type === ErrorType.TIMEOUT) {
    throw cause; // the whole-tool deadline rethrows as itself
  }
  return new AppError({
    type: ErrorType.NETWORK_ERROR,
    message: `Claude Code docs selected page failed: "${page.page.title}" (${page.page.url}): ${reason}`,
    suggestions: ['Retry the search; a selected page must succeed or the whole search fails (no partial results).'],
  });
}

/**
 * Fetch every selected page under bounded concurrency, cancellation and one
 * whole-tool deadline; any failure fails the whole search and identifies the
 * page. Returns the fetched pages in the selection's own order (score, then
 * index order — the pass-1 sort).
 */
export async function fetchSelectedPages(
  selected: SelectedPage[],
  options: FetchSelectedPagesOptions = {},
): Promise<FetchedSelectedPage[]> {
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
      fetchClaudeCodeDocPage(url, { signal: opts?.signal, inflight }));
  const deadlineMs = options.deadlineMs ?? WIDE_RECALL_CONFIG.DEADLINE_MS;

  // One whole-tool deadline: a timer that aborts the shared deadline signal at
  // the deadline and releases the caller with a TIMEOUT (fail fast, never a
  // partial list presented as complete). The caller's own signal is not ours
  // to abort; cancellation from both sources is honoured inside the workers
  // via throwIfAborted and by racing the deadline against the whole run.
  const deadlineController = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      deadlineController.abort();
      reject(
        new AppError({
          type: ErrorType.TIMEOUT,
          message: `Claude Code docs selected-page fetching exceeded the whole-tool deadline (${deadlineMs} ms)`,
          suggestions: ['Retry the search; the deadline bounds the whole tool call and no partial results are returned.'],
        }),
      );
    }, deadlineMs);
  });

  try {
    const run = (async (): Promise<FetchedSelectedPage[]> => {
      const results = new Map<number, FetchedSelectedPage>();
      let next = 0;
      let firstError: unknown = undefined;

      // Semaphore worker: pull the next selected page until none is left, a
      // fetch fails (all-or-nothing), or the caller/deadline signal aborts.
      const worker = async (): Promise<void> => {
        while (next < selected.length && firstError === undefined) {
          options.signal?.throwIfAborted();
          deadlineController.signal.throwIfAborted();
          const item = selected[next++];
          try {
            const fetched = await fetchPageImpl(item.page.url, { signal: deadlineController.signal });
            results.set(item.index, {
              index: item.index,
              score: item.score,
              page: item.page,
              text: stripCcDocsPageText(fetched.text),
            });
          } catch (error) {
            if (firstError === undefined) {
              firstError = error;
            }
            return;
          }
        }
      };

      await Promise.all(
        Array.from(
          { length: Math.min(CC_DOCS_MAX_CONCURRENT_PAGE_FETCHES, selected.length) },
          worker,
        ),
      );
      if (firstError !== undefined) {
        const failed =
          selected.find(s => !results.has(s.index)) ??
          selected[selected.length - 1];
        throw failSelectedPage(failed, firstError);
      }
      options.signal?.throwIfAborted();
      deadlineController.signal.throwIfAborted();
      // Preserve the selection's own order (score, then index order).
      return selected.map(s => results.get(s.index)!);
    });

    return await Promise.race([run(), deadline]);
  } finally {
    clearTimeout(timer);
    deadlineController.abort(); // release any in-flight fetch on early exit
  }
}
