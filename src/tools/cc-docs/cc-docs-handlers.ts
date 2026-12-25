/**
 * TRDD-WXJTXCAY increment 2+4+6+8c, TRDD-FG8GXGEF Part 3c — orchestration handlers for the Claude Code docs tools.
 *
 * Search (Part 3c): live index, docs corpus (llms.txt joined with llms-full.txt), recallSections (Jev page pass + BM25
 * sections, then Jev section windows), a report file with the full text of the reported sections, and a short inline answer
 * (maxResults counts listed SECTIONS, maxPages the pages the Jev page pass keeps). One whole-tool deadline and AbortController,
 * owned here, covers every network stage.
 *
 * The content handler delegates to the direct read (live index membership,
 * stripped text, exact-sectionId unit slice, see cc-docs-direct-read.ts).
 */

import { AppError, ErrorType } from '../../types/error.js';
import { CC_DOCS_CHANGELOG_URL, JEV_CONFIG, WIDE_RECALL_CONFIG } from '../../utils/constants.js';
import { formatJevUsage, isJevOutage, JEV_OFF_REASON, resolveJevBackend } from '../../utils/jev-select.js';
import { fetchLiveIndex } from './live-index.js';
import { readClaudeCodeDoc } from './cc-docs-direct-read.js';
import { readClaudeCodeChangelog, type ChangelogRequest } from './cc-docs-changelog.js';
import { readExtendedChangelog } from './cc-changelog-extended.js';
import { searchClaudeCodeChangelog, validateSearchRequest, type ChangelogSearchRequest } from './cc-docs-changelog-search.js';
import { loadDocsCorpus } from './docs-corpus.js';
import { recallSections } from './cc-docs-recall.js';
import { searchViaEndpoint } from './cc-docs-endpoint.js';
import { resolveReportsDir, writeSearchReport } from './cc-docs-report.js';
import { assembleInlineOutput, assertCcDocsQueryFits, bestMatchLine, ccDocsChangelogPointer } from './cc-docs-assemble.js';

export interface SearchClaudeCodeDocsOptions {
  /** Network seam shared by the index fetch, the llms-full.txt revalidation and both Jev passes. */
  fetchImpl?: typeof fetch;
  env?: NodeJS.ProcessEnv;
  sleep?: (ms: number) => Promise<void>;
  /** Caller cancellation. */
  signal?: AbortSignal;
  /** Whole-tool deadline in ms (defaults to the shared wide-recall deadline). */
  deadlineMs?: number;
  /** The reportsDir argument of search_claude_code_docs: an absolute folder for this search report (search only). */
  reportsDir?: string;
}


// WHY: a Jev search is useless without Jev (no unranked fallback), so a Jev-off configuration must fail before any request;
// the same resolver as selectWithJev decides, so a misconfiguration also surfaces here instead of after the first fetch.
function assertJevOn(env: NodeJS.ProcessEnv | undefined, what: string): void {
  if (resolveJevBackend(env) === undefined) {
    throw new AppError({
      type: ErrorType.INVALID_INPUT,
      message: `${what} requires Jev, which is off: ${JEV_OFF_REASON}.`,
      suggestions: [
        'Set a Jev provider key and unset DOCS_LIBRARIAN_JEV_RERANK=0, then retry.',
        'Without Jev, search the Apple developer documentation instead: search_apple_docs works with select: false.',
      ],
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

/** Reported sections per listed section: the report keeps more than the inline list shows, so a caller can read past the first answers without a second search. */
const REPORTED_PER_LISTED = 4;

/**
 * Handle search_claude_code_docs (TRDD-FG8GXGEF Part 3c).
 *
 * Flow: live index, then the docs corpus (llms.txt joined with llms-full.txt, revalidated live on every call), then
 * recallSections (Jev page pass over page headings + BM25 sections, section windows scored by Jev), then the report file,
 * then the short inline answer. The changelog page is scored by the page pass but never searched by section.
 *
 * Error contract: the whole-tool deadline fails the call with TIMEOUT; a caller abort fails it with the caller's own
 * reason; when Jev gives no answer, and llm-ext neither, the docs site's own search answers and says so; every other stage
 * error (preflight, corpus fetch, report write failure) passes through unwrapped.
 * There is never a partial result and never a stale-cache fallback.
 */
export async function handleSearchClaudeCodeDocs(
  query: string,
  maxPages: number,
  maxResults: number,
  opts: SearchClaudeCodeDocsOptions = {},
): Promise<string> {
  // WHY first, before the Jev-off check, the deadline timer and the controller: a bad input is reported before a
  // configuration problem, and a rejected query must arm nothing and make no request (no index fetch, no Jev call).
  assertCcDocsQueryFits(query);
  // WHY here: a relative reportsDir is rejected before any request is made, not after the Jev passes were paid for.
  resolveReportsDir({}, opts.reportsDir);
  // WHY no failure without Jev: the docs site's own search needs no key, so a machine without one still gets results.
  const searchSite = (signal: AbortSignal, jevFailure?: string): Promise<string> =>
    searchViaEndpoint(query, maxResults, { fetchImpl: opts.fetchImpl, signal, reportsDir: opts.reportsDir, jevFailure });
  if (resolveJevBackend(opts.env) === undefined) {
    return runUnderDeadline(opts, 'Claude Code docs search', signal => searchSite(signal));
  }
  const run = async (signal: AbortSignal): Promise<string> => {
    const index = await fetchLiveIndex({ fetchImpl: opts.fetchImpl, signal });
    const corpus = await loadDocsCorpus({ index, fetchImpl: opts.fetchImpl, signal });
    // WHY sectionsExclude: the changelog (1.1 MB of version blocks) is never searched by section, and must not take one of the
    // maxPages slots either; recallSections still scores it in the page pass, which gives the pointer line below its score.
    const recall = await recallSections(query, corpus, {
      env: opts.env,
      fetchImpl: opts.fetchImpl,
      signal,
      sleep: opts.sleep,
      pages: maxPages,
      sectionsExclude: [CC_DOCS_CHANGELOG_URL],
    });
    if (recall.sections.length === 0) {
      throw new AppError({ type: ErrorType.UNKNOWN, message: 'Claude Code docs search: internal invariant: the recall returned no section.' });
    }
    const bestScore = recall.sections[0].score;
    // Sections at or above NO_STRONG_MATCH; when none reaches it the best one is still reported, labelled by the band line.
    const passing = recall.sections.filter(s => s.score >= JEV_CONFIG.NO_STRONG_MATCH);
    const reported = (passing.length > 0 ? passing : recall.sections.slice(0, 1)).slice(0, maxResults * REPORTED_PER_LISTED);
    const changelogIndex = corpus.pages.findIndex(p => p.url === CC_DOCS_CHANGELOG_URL);
    const changelogScore = changelogIndex === -1 ? undefined : recall.pageScores[changelogIndex];
    const changelogPointer =
      changelogScore !== undefined && changelogScore >= JEV_CONFIG.WEAK_MATCH ? ccDocsChangelogPointer(CC_DOCS_CHANGELOG_URL, changelogScore) : null;
    const usage = formatJevUsage(recall.cost);

    // WHY the report is written BEFORE the inline text is built: the inline text prints the report path and line ranges, and a
    // failed write must fail the call instead of returning an answer that points at nothing.
    // WHY no { env: opts.env }: opts.env is the Jev configuration seam only; file locations (this report dir, the llms-full.txt cache dir) come from process.env, like loadDocsCorpus above.
    const report = await writeSearchReport(
      { query, lastModified: corpus.lastModified, bestMatchLine: bestMatchLine(bestScore), usage, recall, sections: reported, changelogPointer },
      { dir: opts.reportsDir },
    );
    const listed = reported.slice(0, maxResults).map(recalled => {
      const ranges = report.ranges.get(recalled.section.id);
      if (ranges === undefined) {
        throw new AppError({ type: ErrorType.UNKNOWN, message: `Claude Code docs search: internal invariant: the report has no ranges for ${recalled.section.id}.` });
      }
      return { recalled, ranges };
    });
    return assembleInlineOutput({ query, bestScore, reportPath: report.path, listed, changelogPointer, usage });
  };

  return runUnderDeadline(opts, 'Claude Code docs search', async (signal) => {
    try {
      return await run(signal);
    } catch (error) {
      if (!isJevOutage(error)) {
        throw error;
      }
      return await searchSite(signal, error.message);
    }
  });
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
