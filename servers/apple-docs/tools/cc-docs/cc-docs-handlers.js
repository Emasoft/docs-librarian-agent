import { AppError, ErrorType } from "../../types/error.js";
import { CC_DOCS_CHANGELOG_URL, JEV_CONFIG, WIDE_RECALL_CONFIG } from "../../utils/constants.js";
import { formatJevUsage, isJevOutage, JEV_OFF_REASON, resolveJevBackend } from "../../utils/jev-select.js";
import { fetchLiveIndex } from "./live-index.js";
import { readClaudeCodeDoc } from "./cc-docs-direct-read.js";
import { readClaudeCodeChangelog } from "./cc-docs-changelog.js";
import { readExtendedChangelog } from "./cc-changelog-extended.js";
import { searchClaudeCodeChangelog, validateSearchRequest } from "./cc-docs-changelog-search.js";
import { loadDocsCorpus } from "./docs-corpus.js";
import { recallSections } from "./cc-docs-recall.js";
import { searchViaEndpoint } from "./cc-docs-endpoint.js";
import { resolveReportsDir, writeSearchReport } from "./cc-docs-report.js";
import { assembleInlineOutput, assertCcDocsQueryFits, bestMatchLine, ccDocsChangelogPointer } from "./cc-docs-assemble.js";
function assertJevOn(env, what) {
  if (resolveJevBackend(env) === void 0) {
    throw new AppError({
      type: ErrorType.INVALID_INPUT,
      message: `${what} requires Jev, which is off: ${JEV_OFF_REASON}.`,
      suggestions: [
        "Set a Jev provider key and unset DOCS_LIBRARIAN_JEV_RERANK=0, then retry.",
        "Without Jev, search the Apple developer documentation instead: search_apple_docs works with select: false."
      ]
    });
  }
}
async function runUnderDeadline(opts, what, work) {
  const deadlineMs = opts.deadlineMs ?? WIDE_RECALL_CONFIG.DEADLINE_MS;
  const controller = new AbortController();
  const signal = opts.signal ? AbortSignal.any([opts.signal, controller.signal]) : controller.signal;
  let timer;
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(() => {
      const timeout = new AppError({
        type: ErrorType.TIMEOUT,
        message: `${what} exceeded the whole-tool deadline (${deadlineMs} ms)`,
        suggestions: ["Retry the search; the deadline bounds the whole tool call and no partial results are returned."]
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
const REPORTED_PER_LISTED = 4;
async function handleSearchClaudeCodeDocs(query, maxPages, maxResults, opts = {}) {
  assertCcDocsQueryFits(query);
  resolveReportsDir({}, opts.reportsDir);
  const searchSite = (signal, jevFailure) => searchViaEndpoint(query, maxResults, { fetchImpl: opts.fetchImpl, signal, reportsDir: opts.reportsDir, jevFailure });
  if (resolveJevBackend(opts.env) === void 0) {
    return runUnderDeadline(opts, "Claude Code docs search", (signal) => searchSite(signal));
  }
  const run = async (signal) => {
    const index = await fetchLiveIndex({ fetchImpl: opts.fetchImpl, signal });
    const corpus = await loadDocsCorpus({ index, fetchImpl: opts.fetchImpl, signal });
    const recall = await recallSections(query, corpus, {
      env: opts.env,
      fetchImpl: opts.fetchImpl,
      signal,
      sleep: opts.sleep,
      pages: maxPages,
      sectionsExclude: [CC_DOCS_CHANGELOG_URL]
    });
    if (recall.sections.length === 0) {
      throw new AppError({ type: ErrorType.UNKNOWN, message: "Claude Code docs search: internal invariant: the recall returned no section." });
    }
    const bestScore = recall.sections[0].score;
    const passing = recall.sections.filter((s) => s.score >= JEV_CONFIG.NO_STRONG_MATCH);
    const reported = (passing.length > 0 ? passing : recall.sections.slice(0, 1)).slice(0, maxResults * REPORTED_PER_LISTED);
    const changelogIndex = corpus.pages.findIndex((p) => p.url === CC_DOCS_CHANGELOG_URL);
    const changelogScore = changelogIndex === -1 ? void 0 : recall.pageScores[changelogIndex];
    const changelogPointer = changelogScore !== void 0 && changelogScore >= JEV_CONFIG.WEAK_MATCH ? ccDocsChangelogPointer(CC_DOCS_CHANGELOG_URL, changelogScore) : null;
    const usage = formatJevUsage(recall.cost);
    const report = await writeSearchReport(
      { query, lastModified: corpus.lastModified, bestMatchLine: bestMatchLine(bestScore), usage, recall, sections: reported, changelogPointer },
      { dir: opts.reportsDir }
    );
    const listed = reported.slice(0, maxResults).map((recalled) => {
      const ranges = report.ranges.get(recalled.section.id);
      if (ranges === void 0) {
        throw new AppError({ type: ErrorType.UNKNOWN, message: `Claude Code docs search: internal invariant: the report has no ranges for ${recalled.section.id}.` });
      }
      return { recalled, ranges };
    });
    return assembleInlineOutput({ query, bestScore, reportPath: report.path, listed, changelogPointer, usage });
  };
  return runUnderDeadline(opts, "Claude Code docs search", async (signal) => {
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
async function handleSearchClaudeCodeChangelog(query, request, opts = {}) {
  assertCcDocsQueryFits(query);
  validateSearchRequest(request);
  assertJevOn(opts.env, "Claude Code changelog search");
  return runUnderDeadline(
    opts,
    "Claude Code changelog search",
    (signal) => searchClaudeCodeChangelog(query, request, { env: opts.env, fetchImpl: opts.fetchImpl, sleep: opts.sleep, signal })
  );
}
async function handleGetClaudeCodeDocContent(url, sectionId) {
  return readClaudeCodeDoc(url, sectionId);
}
async function handleGetClaudeCodeChangelog(request) {
  return request.source === "extended" ? readExtendedChangelog(request) : readClaudeCodeChangelog(request);
}
export {
  handleGetClaudeCodeChangelog,
  handleGetClaudeCodeDocContent,
  handleSearchClaudeCodeChangelog,
  handleSearchClaudeCodeDocs
};
