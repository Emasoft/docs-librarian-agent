/**
 * TRDD-WXJTXCAY increment 2+4+6+8c — orchestration handlers for the Claude Code
 * docs tools.
 *
 * Search (increment 8c, work order design/tasks/WXJTXCAY-inc8-work-order.md):
 * fetch+parse the live index, Jev pass 1 scores every page (all-or-nothing),
 * the changelog is dropped from the selection (D4) and the rest sliced to
 * maxPages, ONLY those pages are fetched (raw text), Jev pass 2 scores every
 * section window of the fetched pages, and assembleCcDocsSearch renders the
 * response (maxResults counts UNITS, D5/D10). One whole-tool deadline and
 * AbortController, owned here, covers all four network stages (D9).
 *
 * The content handler delegates to the direct read (live index membership,
 * stripped text, exact-sectionId unit slice, see cc-docs-direct-read.ts).
 */

import { AppError, ErrorType } from '../../types/error.js';
import { CC_DOCS_CHANGELOG_URL, WIDE_RECALL_CONFIG } from '../../utils/constants.js';
import { JEV_OFF_REASON, resolveJevBackend } from '../../utils/jev-select.js';
import { fetchLiveIndex } from './live-index.js';
import { readClaudeCodeDoc } from './cc-docs-direct-read.js';
import { readClaudeCodeChangelog, type ChangelogRequest } from './cc-docs-changelog.js';
import { readExtendedChangelog } from './cc-changelog-extended.js';
import { searchClaudeCodeChangelog, validateSearchRequest, type ChangelogSearchRequest } from './cc-docs-changelog-search.js';
import { scoreIndexPagesWithJev } from './cc-docs-search.js';
import { fetchSelectedPages } from './cc-docs-fetch.js';
import { scorePass2Windows } from './cc-docs-pass2.js';
import { assembleCcDocsSearch, assertCcDocsQueryFits } from './cc-docs-assemble.js';

export interface SearchClaudeCodeDocsOptions {
  /** Network seam shared by the index fetch, both Jev passes and the page fetches. */
  fetchImpl?: typeof fetch;
  env?: NodeJS.ProcessEnv;
  sleep?: (ms: number) => Promise<void>;
  /** Caller cancellation. */
  signal?: AbortSignal;
  /** Whole-tool deadline in ms (defaults to the shared wide-recall deadline). */
  deadlineMs?: number;
}


// WHY: a Jev search is useless without Jev (no unranked fallback), so a Jev-off configuration must fail before any request;
// the same resolver as selectWithJev decides, so a misconfiguration also surfaces here instead of after the first fetch.
function assertJevOn(env: NodeJS.ProcessEnv | undefined, what: string): void {
  if (resolveJevBackend(env) === undefined) {
    throw new AppError({
      type: ErrorType.INVALID_INPUT,
      message: `${what} requires Jev, which is off: ${JEV_OFF_REASON}.`,
      suggestions: ['Set a Jev provider key and unset APPLE_DOCS_MCP_JEV_RERANK=0, then retry.'],
    });
  }
}

// Same deadline shape as cc-docs-direct-read.ts: one controller whose signal reaches every stage, plus a timer that
// aborts it with a TIMEOUT reason and releases the caller by rejecting a race against the work.
async function runUnderDeadline(
  opts: SearchClaudeCodeDocsOptions,
  what: string,
  work: (signal: AbortSignal) => Promise<string>,
): Promise<string> {
  const deadlineMs = opts.deadlineMs ?? WIDE_RECALL_CONFIG.DEADLINE_MS;
  const controller = new AbortController();
  const signal = opts.signal ? AbortSignal.any([opts.signal, controller.signal]) : controller.signal;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      const timeout = new AppError({
        type: ErrorType.TIMEOUT,
        message: `${what} exceeded the whole-tool deadline (${deadlineMs} ms)`,
        suggestions: ['Retry the search; the deadline bounds the whole tool call and no partial results are returned.'],
      });
      controller.abort(timeout);
      reject(timeout);
    }, deadlineMs);
  });
  try {
    return await Promise.race([work(signal), deadline]);
  } finally {
    clearTimeout(timer);
    controller.abort();
  }
}

/**
 * Handle search_claude_code_docs.
 *
 * Error contract: the whole-tool deadline fails the call with TIMEOUT; a caller abort fails it with the caller's own
 * reason; a selected page that redirects off the docs host is reported as moved and the search continues; every other
 * stage error (preflight, selected-page failure, Jev failure, assembly invariant) passes through
 * unwrapped. There is never a partial result.
 */
export async function handleSearchClaudeCodeDocs(
  query: string,
  maxPages: number,
  maxResults: number,
  opts: SearchClaudeCodeDocsOptions = {},
): Promise<string> {
  // WHY first, before the Jev-off check, the deadline timer and the controller: a bad input is reported before a
  // configuration problem, and a rejected query must arm nothing and make no request (no index fetch, no Jev call);
  // the late gate in the assembler would only fire after paid pass-1 and pass-2 calls.
  assertCcDocsQueryFits(query);
  assertJevOn(opts.env, 'Claude Code docs search');
  const run = async (signal: AbortSignal): Promise<string> => {
    const index = await fetchLiveIndex({ fetchImpl: opts.fetchImpl, signal });
    // D4/D10: ask pass 1 for one spare pick so a selected changelog consumes no maxPages slot. With maxPages 20 the
    // request is 21 and selectWithJev clamps it to 20 (JEV_CONFIG.MAX_RESULTS), so a picked changelog then costs one
    // of the 20 slots: maxPages 20 gets no spare pick.
    const pass1 = await scoreIndexPagesWithJev(query, index.pages, {
      maxSelectedPages: maxPages + 1,
      env: opts.env,
      fetchImpl: opts.fetchImpl,
      signal,
      sleep: opts.sleep,
    });
    const changelogPick = pass1.selected.find(s => s.page.url === CC_DOCS_CHANGELOG_URL);
    const changelog = changelogPick ? { url: CC_DOCS_CHANGELOG_URL, score: changelogPick.score } : undefined;
    // Remove the changelog BEFORE the slice so it never takes a maxPages slot (the pass-1 order is score-then-index,
    // so the cut is deterministic).
    const toFetch = pass1.selected.filter(s => s.page.url !== CC_DOCS_CHANGELOG_URL).slice(0, maxPages);

    const { fetched, moved } =
      toFetch.length > 0 ? await fetchSelectedPages(toFetch, { fetchImpl: opts.fetchImpl, signal }) : { fetched: [], moved: [] };
    // WHY two reasons: pass 2 runs on the fetched pages only, so an empty `fetched` has two distinct causes and the
    // response must say which (a moved page is not the same as nothing selected).
    const pass2 =
      fetched.length > 0
        ? await scorePass2Windows(query, fetched, { env: opts.env, fetchImpl: opts.fetchImpl, signal, sleep: opts.sleep })
        : { notRun: moved.length > 0 ? 'every selected page moved outside the docs host' : 'only the changelog was selected' };

    return assembleCcDocsSearch({
      query,
      pass1: {
        candidatePages: index.pages.length,
        // WHY not pass1.selected.length: that also counts the spare pick (maxPages + 1) and the changelog, which the search
        // never keeps as a page. Report the pages the search kept: the fetched candidates, plus the changelog pointer.
        selectedPages: toFetch.length + (changelog ? 1 : 0),
        fetchedPages: fetched.length,
        weakMatch: pass1.weakMatch,
        noStrongMatch: pass1.noStrongMatch,
        usage: pass1.usage,
      },
      fetched,
      moved: moved.map(m => ({ title: m.page.title, url: m.page.url, target: m.targetUrl })),
      pass2,
      maxResults,
      changelog,
      diagnostics: `Diagnostics: totalEntries=${index.counts.totalEntries}, retainedPages=${index.counts.retainedPages}, placements=${index.counts.placements}, excluded=${index.counts.excluded}.`,
    });
  };

  return runUnderDeadline(opts, 'Claude Code docs search', run);
}


/**
 * Handle search_claude_code_changelog (TRDD-WVPL9C17 increment 2b): one Jev pass over the windows of the selected
 * version blocks (see cc-docs-changelog-search.ts). Same error contract as handleSearchClaudeCodeDocs.
 */
export async function handleSearchClaudeCodeChangelog(
  query: string,
  request: ChangelogSearchRequest,
  opts: SearchClaudeCodeDocsOptions = {},
): Promise<string> {
  // WHY this order: the query and the request are rejected before the Jev-off check and before the deadline timer, so a bad
  // input is reported before a configuration problem and arms nothing (no page fetch, no Jev call).
  assertCcDocsQueryFits(query);
  validateSearchRequest(request);
  assertJevOn(opts.env, 'Claude Code changelog search');
  return runUnderDeadline(opts, 'Claude Code changelog search', (signal) =>
    searchClaudeCodeChangelog(query, request, { env: opts.env, fetchImpl: opts.fetchImpl, sleep: opts.sleep, signal }),
  );
}

/**
 * Handle get_claude_code_doc_content.
 * Direct read (increment 6): re-fetch the live index, require current-index
 * membership, fetch the page, and return the stripped whole page or the one
 * unit named by the exact sectionId (see cc-docs-direct-read.ts).
 */
export async function handleGetClaudeCodeDocContent(url: string, sectionId?: string): Promise<string> {
  return readClaudeCodeDoc(url, sectionId);
}

/**
 * Handle get_claude_code_changelog (TRDD-WVPL9C17 increment 1; source 'extended' is TRDD-JCCVRHSP): the requested version blocks only, no Jev
 * (see cc-docs-changelog.ts).
 */
export async function handleGetClaudeCodeChangelog(request: ChangelogRequest): Promise<string> {
  return request.source === 'extended' ? readExtendedChangelog(request) : readClaudeCodeChangelog(request);
}
