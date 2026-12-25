import { AppError, ErrorType } from "../../types/error.js";
import { CC_DOCS_RECALL_CONFIG, WIDE_RECALL_CONFIG } from "../../utils/constants.js";
import { selectWithJev } from "../../utils/jev-select.js";
import { buildPageUnitWindows, measureRow, scoreJevPool } from "./cc-docs-pass2.js";
import { liveIndexPageToJevRow } from "./cc-docs-search.js";
import { flattenSections } from "./docs-corpus.js";
import { rankDocsSections } from "./docs-fuzzy-rank.js";
import { DEFAULT_ROW_CAP_BYTES, MAX_WINDOW_COUNT, windowLabel } from "./scoring-windows.js";
const WIDEST_PAGE_LABEL = windowLabel(MAX_WINDOW_COUNT, MAX_WINDOW_COUNT);
function headingRowsOf(page) {
  const base = liveIndexPageToJevRow(page);
  const texts = page.headings.map((h) => h.text);
  if (texts.length === 0) {
    return [base];
  }
  const make = (headingTexts, label) => ({
    ...base,
    ...label === null ? {} : { title: `${base.title} (${label})` },
    evidence: "Sections: " + headingTexts.join("; ")
  });
  const whole = make(texts, null);
  if (measureRow(whole) <= DEFAULT_ROW_CAP_BYTES) {
    return [whole];
  }
  const groups = [];
  let current = [];
  for (const text of texts) {
    const trial = [...current, text];
    if (measureRow(make(trial, WIDEST_PAGE_LABEL)) <= DEFAULT_ROW_CAP_BYTES) {
      current = trial;
      continue;
    }
    if (current.length === 0) {
      throw new AppError({
        type: ErrorType.PARSE_ERROR,
        message: `Claude Code docs recall: the heading "${text.slice(0, 80)}" of ${page.url} does not fit one page row (cap ${DEFAULT_ROW_CAP_BYTES} B) on its own.`,
        suggestions: ["The llms-full.txt heading format has changed; the page row builder needs a source update."]
      });
    }
    groups.push(current);
    current = [text];
  }
  groups.push(current);
  return groups.map((group, k) => make(group, windowLabel(k + 1, groups.length)));
}
function buildHeadingPageRows(pages) {
  const rows = [];
  const pageOf = [];
  pages.forEach((page, pageIndex) => {
    for (const row of headingRowsOf(page)) {
      rows.push(row);
      pageOf.push(pageIndex);
    }
  });
  return { rows, pageOf };
}
function topPagesByScore(scores, n) {
  return scores.map((score, index) => ({ score, index })).sort((a, b) => b.score - a.score || a.index - b.index).slice(0, n).map((entry) => entry.index);
}
const ZERO_COST = { requests: 0, inputTokens: 0, costUsd: 0, costEstimated: false };
const costOf = (jev) => ({ requests: jev.requests, inputTokens: jev.inputTokens, costUsd: jev.costUsd, costEstimated: jev.costEstimated, fallback: jev.fallback });
const addCost = (a, b) => ({
  requests: a.requests + b.requests,
  inputTokens: a.inputTokens + b.inputTokens,
  costUsd: a.costUsd + b.costUsd,
  costEstimated: a.costEstimated || b.costEstimated,
  fallback: a.fallback ?? b.fallback
});
function windowText(recalled, window) {
  const { byteRange, text } = recalled.unit;
  if (window.range.start < byteRange.start || window.range.end > byteRange.end || window.range.start > window.range.end) {
    throw new AppError({
      type: ErrorType.UNKNOWN,
      message: `Claude Code docs recall: internal invariant: the window ${window.label} of ${recalled.section.id} has the range ${window.range.start}..${window.range.end}, outside the unit ${byteRange.start}..${byteRange.end}.`
    });
  }
  return window.prefix + text.slice(window.range.start - byteRange.start, window.range.end - byteRange.start);
}
const RECALL_POOL_MESSAGES = {
  messagePrefix: "Claude Code docs recall",
  emptyMessage: "Claude Code docs recall: no scoring windows to score.",
  poolWhat: "a chunk of scoring windows",
  entryNoun: "windows",
  payloadWhat: "the chunk payload",
  dropSentence: "Scoring fewer than every window would silently drop sections.",
  suggestion: "Lower CC_DOCS_RECALL_CONFIG (PAGES or BM25_SECTIONS)."
};
async function recallSections(query, corpus, opts = {}) {
  opts.signal?.throwIfAborted();
  const chunkSize = opts.chunkSize ?? WIDE_RECALL_CONFIG.MAX_CANDIDATES;
  if (!Number.isInteger(chunkSize) || chunkSize < 1) {
    throw new AppError({ type: ErrorType.INVALID_INPUT, message: `Claude Code docs recall: chunkSize must be an integer of at least 1, got ${chunkSize}.` });
  }
  const bm25Count = opts.bm25Sections ?? CC_DOCS_RECALL_CONFIG.BM25_SECTIONS;
  const pageCount = opts.pages ?? CC_DOCS_RECALL_CONFIG.PAGES;
  if (!Number.isInteger(pageCount) || pageCount < 1) {
    throw new AppError({ type: ErrorType.INVALID_INPUT, message: `Claude Code docs recall: pages must be an integer of at least 1, got ${pageCount}.` });
  }
  const { rows, pageOf } = buildHeadingPageRows(corpus.pages);
  if (rows.length === 0) {
    throw new AppError({ type: ErrorType.INVALID_INPUT, message: "Claude Code docs recall: the corpus has no pages." });
  }
  if (rows.length > WIDE_RECALL_CONFIG.MAX_CANDIDATES) {
    throw new AppError({
      type: ErrorType.INVALID_INPUT,
      message: `Claude Code docs recall: the page pass has ${rows.length} rows, above the cap (${WIDE_RECALL_CONFIG.MAX_CANDIDATES}).`
    });
  }
  const pageJev = await selectWithJev(query, rows, {
    source: "cc-docs-page-headings",
    maxResults: 1,
    env: opts.env,
    fetchImpl: opts.fetchImpl,
    signal: opts.signal,
    sleep: opts.sleep
  });
  if (pageJev.scores.length !== rows.length || !pageJev.scores.every(Number.isFinite)) {
    throw new AppError({
      type: ErrorType.UNKNOWN,
      message: `Claude Code docs recall: internal invariant: Jev returned ${pageJev.scores.length} scores for ${rows.length} page rows, or a non-finite score.`
    });
  }
  const pageScores = new Array(corpus.pages.length).fill(-Infinity);
  pageJev.scores.forEach((score, r) => {
    pageScores[pageOf[r]] = Math.max(pageScores[pageOf[r]], score);
  });
  const excluded = new Set(opts.sectionsExclude ?? []);
  const searchableIndices = corpus.pages.flatMap((page, i) => excluded.has(page.url) ? [] : [i]);
  const searchable = searchableIndices.map((i) => corpus.pages[i]);
  const keptIndices = topPagesByScore(searchableIndices.map((i) => pageScores[i]), pageCount).map((k) => searchableIndices[k]);
  const keptPages = keptIndices.map((i) => corpus.pages[i]);
  const bm25 = bm25Count === 0 ? [] : rankDocsSections(query, flattenSections(searchable), bm25Count).map((r) => r.section);
  const seen = /* @__PURE__ */ new Set();
  const pool = [...bm25, ...flattenSections(keptPages)].filter((section) => {
    if (seen.has(section.id)) {
      return false;
    }
    seen.add(section.id);
    return true;
  });
  const idsOfPage = /* @__PURE__ */ new Map();
  for (const section of pool) {
    const ids = idsOfPage.get(section.pageUrl);
    if (ids === void 0) {
      idsOfPage.set(section.pageUrl, /* @__PURE__ */ new Set([section.id]));
    } else {
      ids.add(section.id);
    }
  }
  const windowsOfId = /* @__PURE__ */ new Map();
  const unitOfId = /* @__PURE__ */ new Map();
  for (const page of corpus.pages) {
    const ids = idsOfPage.get(page.url);
    if (ids === void 0) {
      continue;
    }
    for (const { unit, windows } of buildPageUnitWindows(page, page.body, ids)) {
      windowsOfId.set(unit.id, windows);
      unitOfId.set(unit.id, unit);
    }
  }
  const entries = pool.flatMap((section, sectionIndex) => {
    const windows = windowsOfId.get(section.id);
    if (windows === void 0) {
      throw new AppError({
        type: ErrorType.UNKNOWN,
        message: `Claude Code docs recall: internal invariant: section ${section.id} of ${section.pageUrl} has no unit in the page body.`
      });
    }
    return windows.map((window) => ({ payload: { sectionIndex, window }, row: window.row, rowBytes: window.rowBytes }));
  });
  const scoredWindows = pool.map(() => []);
  let sectionCost = ZERO_COST;
  let chunks = 0;
  for (let from = 0; from < entries.length; from += chunkSize) {
    const { scored, jev } = await scoreJevPool(query, entries.slice(from, from + chunkSize), {
      source: "cc-docs-section",
      messages: RECALL_POOL_MESSAGES,
      env: opts.env,
      fetchImpl: opts.fetchImpl,
      signal: opts.signal,
      sleep: opts.sleep
    });
    sectionCost = addCost(sectionCost, costOf(jev));
    chunks++;
    for (const { payload, score } of scored) {
      const { windowIndex, windowCount, label, range, prefix } = payload.window;
      scoredWindows[payload.sectionIndex].push({ windowIndex, windowCount, label, range, prefix, score });
    }
  }
  const recalled = pool.map((section, i) => {
    const windows = scoredWindows[i];
    const bestWindow = windows.reduce((best, w) => w.score > best.score ? w : best);
    return { index: i, entry: { section, unit: unitOfId.get(section.id), score: bestWindow.score, windows, bestWindow } };
  });
  recalled.sort((a, b) => b.entry.score - a.entry.score || a.index - b.index);
  const pageCost = costOf(pageJev);
  return {
    sections: recalled.map((r) => r.entry),
    pageUrls: keptPages.map((p) => p.url),
    pageScores,
    pageCost,
    sectionCost,
    cost: addCost(pageCost, sectionCost),
    pageRows: rows.length,
    poolSections: pool.length,
    poolWindows: entries.length,
    chunks
  };
}
export {
  buildHeadingPageRows,
  recallSections,
  topPagesByScore,
  windowText
};
