/**
 * TRDD-FG8GXGEF Part 3a — the recall module: the union of the Jev heading-page pass and the BM25 section ranker.
 *
 * What it answers: which SECTIONS of the Claude Code docs should the agent read for a query. Measured basis (Part 2, run 2,
 * arm U): 20 of 20 labelled sections found, hit@1 16 of 20, median 3410 characters read. Wired into search_claude_code_docs by
 * Part 3c (cc-docs-handlers.ts); this module is pure apart from the Jev calls.
 *
 * Steps: (1) page pass: every docs page is one Jev row (index fields plus "Sections: <H2-H4 headings>"), a page score is the
 * max over its rows, the top CC_DOCS_RECALL_CONFIG.PAGES pages are kept by a plain top-N; (2) the BM25 side adds the top
 * CC_DOCS_RECALL_CONFIG.BM25_SECTIONS sections of the whole corpus; (3) the union (BM25 first, then the kept pages' sections)
 * is windowed exactly as production pass 2 windows a unit (buildPageUnitWindows) and every window is scored by Jev in
 * chunks; (4) a section scores as its best window.
 */

import { AppError, ErrorType } from '../../types/error.js';
import { CC_DOCS_RECALL_CONFIG, WIDE_RECALL_CONFIG } from '../../utils/constants.js';
import { selectWithJev, type JevResult, type JevRow } from '../../utils/jev-select.js';
import { buildPageUnitWindows, measureRow, scoreJevPool, type JevPoolMessages, type PageUnit, type PageUnitWindow } from './cc-docs-pass2.js';
import { liveIndexPageToJevRow } from './cc-docs-search.js';
import { flattenSections, type DocsCorpus, type DocsCorpusPage, type DocsCorpusSection } from './docs-corpus.js';
import { rankDocsSections } from './docs-fuzzy-rank.js';
import { DEFAULT_ROW_CAP_BYTES, MAX_WINDOW_COUNT, windowLabel } from './scoring-windows.js';

/** The rows of one page pass and, per row, the index of its page in the corpus (a page split into several rows has several entries). */
export interface HeadingPageRows {
  rows: JevRow[];
  pageOf: number[];
}

// WHY the widest label while splitting: the final "window N/M" is only known after the split, and a wider label than the
// final one can only over-measure, so every split row stays under the cap whatever N and M turn out to be.
const WIDEST_PAGE_LABEL = windowLabel(MAX_WINDOW_COUNT, MAX_WINDOW_COUNT);

/**
 * The Jev rows of ONE page: "Sections: h1; h2; ..." as one row, or, when that row measures above the row cap, several rows
 * cut only on heading boundaries (no heading text is dropped), each titled "(window N/M)" like pass 2.
 */
function headingRowsOf(page: DocsCorpusPage): JevRow[] {
  // WHY the narrow page type: liveIndexPageToJevRow reads only title, url, summary and topicPaths, so the corpus page is passed as it is.
  const base = liveIndexPageToJevRow(page);
  const texts = page.headings.map(h => h.text);
  if (texts.length === 0) {
    // A page missing from llms-full.txt (or with no H2-H4) keeps its plain index row: Jev still scores it on title, summary and topics.
    return [base];
  }
  const make = (headingTexts: string[], label: string | null): JevRow => ({
    ...base,
    ...(label === null ? {} : { title: `${base.title} (${label})` }),
    evidence: 'Sections: ' + headingTexts.join('; '),
  });
  const whole = make(texts, null);
  if (measureRow(whole) <= DEFAULT_ROW_CAP_BYTES) {
    return [whole];
  }
  const groups: string[][] = [];
  let current: string[] = [];
  for (const text of texts) {
    const trial = [...current, text];
    if (measureRow(make(trial, WIDEST_PAGE_LABEL)) <= DEFAULT_ROW_CAP_BYTES) {
      current = trial;
      continue;
    }
    if (current.length === 0) {
      // Fail fast: a heading is never cut mid-text, so one that cannot fit alone means the llms-full.txt format drifted.
      throw new AppError({
        type: ErrorType.PARSE_ERROR,
        message: `Claude Code docs recall: the heading "${text.slice(0, 80)}" of ${page.url} does not fit one page row (cap ${DEFAULT_ROW_CAP_BYTES} B) on its own.`,
        suggestions: ['The llms-full.txt heading format has changed; the page row builder needs a source update.'],
      });
    }
    groups.push(current);
    current = [text];
  }
  groups.push(current);
  return groups.map((group, k) => make(group, windowLabel(k + 1, groups.length)));
}

/** One row per page (see headingRowsOf) in corpus order, with `pageOf` mapping each row back to its page index. */
export function buildHeadingPageRows(pages: readonly DocsCorpusPage[]): HeadingPageRows {
  const rows: JevRow[] = [];
  const pageOf: number[] = [];
  pages.forEach((page, pageIndex) => {
    for (const row of headingRowsOf(page)) {
      rows.push(row);
      pageOf.push(pageIndex);
    }
  });
  return { rows, pageOf };
}

/**
 * The indices of the n best scores, descending, ties by lower index.
 * WHY not pickTop: pickTop is a PRECISION cut (relative cutoff, gap stop, a single page below NO_STRONG_MATCH). It is the
 * root bug of TRDD-FG8GXGEF: it drops the page that holds the answer when the scores are flat. Recall wants a plain top-N.
 */
export function topPagesByScore(scores: readonly number[], n: number): number[] {
  return scores
    .map((score, index) => ({ score, index }))
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, n)
    .map(entry => entry.index);
}

/** The Jev cost of one pass (or the sum of several). */
export interface RecallCost {
  requests: number;
  inputTokens: number;
  costUsd: number;
  costEstimated: boolean;
  /** See JevResult.fallback. */
  fallback?: string;
}

const ZERO_COST: RecallCost = { requests: 0, inputTokens: 0, costUsd: 0, costEstimated: false };
const costOf = (jev: JevResult): RecallCost => ({ requests: jev.requests, inputTokens: jev.inputTokens, costUsd: jev.costUsd, costEstimated: jev.costEstimated, fallback: jev.fallback });
const addCost = (a: RecallCost, b: RecallCost): RecallCost => ({
  requests: a.requests + b.requests,
  inputTokens: a.inputTokens + b.inputTokens,
  costUsd: a.costUsd + b.costUsd,
  costEstimated: a.costEstimated || b.costEstimated,
  fallback: a.fallback ?? b.fallback,
});

/** One scored window of a section: its range in the STRIPPED page text (see Pass2Window.range), its label and its Jev score. */
export interface RecallWindow {
  windowIndex: number;
  windowCount: number;
  /** `window N/M`. */
  label: string;
  /** UTF-16 range of the window content in the stripped page text (resolvePageSections text of the page body). */
  range: { start: number; end: number };
  /** Repeated table header outside the range, '' otherwise. */
  prefix: string;
  score: number;
}

export interface RecalledSection {
  section: DocsCorpusSection;
  /** The unit the section resolves to: its text (stripped page text at byteRange, heading line included) is what the windows are cut from. */
  unit: PageUnit;
  /** The best window score. */
  score: number;
  /** Every window of the section, in window order. */
  windows: RecallWindow[];
  bestWindow: RecallWindow;
}

/**
 * The text of one window of a recalled section: the unit text sliced at the window range (both are UTF-16 ranges into the
 * stripped page text), with the repeated table header in front when there is one. It is exactly the evidence Jev scored.
 */
export function windowText(recalled: RecalledSection, window: RecallWindow): string {
  const { byteRange, text } = recalled.unit;
  if (window.range.start < byteRange.start || window.range.end > byteRange.end || window.range.start > window.range.end) {
    throw new AppError({
      type: ErrorType.UNKNOWN,
      message: `Claude Code docs recall: internal invariant: the window ${window.label} of ${recalled.section.id} has the range ${window.range.start}..${window.range.end}, outside the unit ${byteRange.start}..${byteRange.end}.`,
    });
  }
  return window.prefix + text.slice(window.range.start - byteRange.start, window.range.end - byteRange.start);
}

export interface RecallResult {
  /** The pool sections, best score first; ties keep pool order (BM25 sections first, then the kept pages' sections). */
  sections: RecalledSection[];
  /** The URLs of the kept pages, best page score first. */
  pageUrls: string[];
  /** The page-pass score of EVERY corpus page, in corpus order (an excluded page included): a page split into several rows has its best row's score. */
  pageScores: number[];
  pageCost: RecallCost;
  sectionCost: RecallCost;
  /** pageCost + sectionCost. */
  cost: RecallCost;
  /** Rows of the page pass (more than the page count when a page was split). */
  pageRows: number;
  poolSections: number;
  poolWindows: number;
  /** Section-pass scoreJevPool calls. */
  chunks: number;
}

export interface RecallOptions {
  env?: NodeJS.ProcessEnv;
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
  sleep?: (ms: number) => Promise<void>;
  /** Test seam: windows per section-pass chunk (default WIDE_RECALL_CONFIG.MAX_CANDIDATES). */
  chunkSize?: number;
  /** Test seam: sections the BM25 side adds (default CC_DOCS_RECALL_CONFIG.BM25_SECTIONS); 0 skips the BM25 side. */
  bm25Sections?: number;
  /** Pages the page pass keeps, by plain top-N (default CC_DOCS_RECALL_CONFIG.PAGES); the tool parameter maxPages. */
  pages?: number;
  /** Page URLs scored by the page pass but never searched by section (default none); the handler passes the changelog. */
  sectionsExclude?: readonly string[];
}

const RECALL_POOL_MESSAGES: JevPoolMessages = {
  messagePrefix: 'Claude Code docs recall',
  emptyMessage: 'Claude Code docs recall: no scoring windows to score.',
  poolWhat: 'a chunk of scoring windows',
  entryNoun: 'windows',
  payloadWhat: 'the chunk payload',
  dropSentence: 'Scoring fewer than every window would silently drop sections.',
  suggestion: 'Lower CC_DOCS_RECALL_CONFIG (PAGES or BM25_SECTIONS).',
};

/**
 * Recall sections for a query. Any Jev, window-building or invariant failure propagates (all-or-nothing); an aborted signal
 * fails the call with no partial result.
 */
export async function recallSections(query: string, corpus: DocsCorpus, opts: RecallOptions = {}): Promise<RecallResult> {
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

  // 1. Page pass.
  const { rows, pageOf } = buildHeadingPageRows(corpus.pages);
  if (rows.length === 0) {
    throw new AppError({ type: ErrorType.INVALID_INPUT, message: 'Claude Code docs recall: the corpus has no pages.' });
  }
  if (rows.length > WIDE_RECALL_CONFIG.MAX_CANDIDATES) {
    // selectWithJev silently slices above the cap, which would drop pages from the recall without a word.
    throw new AppError({
      type: ErrorType.INVALID_INPUT,
      message: `Claude Code docs recall: the page pass has ${rows.length} rows, above the cap (${WIDE_RECALL_CONFIG.MAX_CANDIDATES}).`,
    });
  }
  // maxResults 1: only the per-row scores are used; the selection pickTop makes from them is ignored (see topPagesByScore).
  const pageJev = await selectWithJev(query, rows, {
    source: 'cc-docs-page-headings',
    maxResults: 1,
    env: opts.env,
    fetchImpl: opts.fetchImpl,
    signal: opts.signal,
    sleep: opts.sleep,
  });
  if (pageJev.scores.length !== rows.length || !pageJev.scores.every(Number.isFinite)) {
    throw new AppError({
      type: ErrorType.UNKNOWN,
      message: `Claude Code docs recall: internal invariant: Jev returned ${pageJev.scores.length} scores for ${rows.length} page rows, or a non-finite score.`,
    });
  }
  // A page split into several rows is scored by its best row.
  const pageScores = new Array<number>(corpus.pages.length).fill(-Infinity);
  pageJev.scores.forEach((score, r) => {
    pageScores[pageOf[r]] = Math.max(pageScores[pageOf[r]], score);
  });
  // WHY the exclusion happens HERE and not on the scores: an excluded page (the changelog) keeps its page score (returned in
  // pageScores, the caller reads it), but must neither take one of the N slots nor add sections to the pool, so the kept pages
  // are the top N of the pages that remain.
  const excluded = new Set(opts.sectionsExclude ?? []);
  const searchableIndices = corpus.pages.flatMap((page, i) => (excluded.has(page.url) ? [] : [i]));
  const searchable = searchableIndices.map(i => corpus.pages[i]);
  const keptIndices = topPagesByScore(searchableIndices.map(i => pageScores[i]), pageCount).map(k => searchableIndices[k]);
  const keptPages = keptIndices.map(i => corpus.pages[i]);

  // 2. Union pool: BM25 sections first (their rank order), then the kept pages' sections (page rank order, document order
  // inside a page), deduplicated by sectionId (the first occurrence stays, so a section both sides found keeps its BM25 place).
  const bm25 = bm25Count === 0 ? [] : rankDocsSections(query, flattenSections(searchable), bm25Count).map(r => r.section);
  const seen = new Set<string>();
  const pool = [...bm25, ...flattenSections(keptPages)].filter(section => {
    if (seen.has(section.id)) {
      return false;
    }
    seen.add(section.id);
    return true;
  });

  // 3. Windows, built per page by the production builder from the page's llms-full.txt body; only the pool's units are kept.
  const idsOfPage = new Map<string, Set<string>>();
  for (const section of pool) {
    const ids = idsOfPage.get(section.pageUrl);
    if (ids === undefined) {
      idsOfPage.set(section.pageUrl, new Set([section.id]));
    } else {
      ids.add(section.id);
    }
  }
  const windowsOfId = new Map<string, PageUnitWindow[]>();
  const unitOfId = new Map<string, PageUnit>();
  for (const page of corpus.pages) {
    const ids = idsOfPage.get(page.url);
    if (ids === undefined) {
      continue;
    }
    for (const { unit, windows } of buildPageUnitWindows(page, page.body, ids)) {
      windowsOfId.set(unit.id, windows);
      unitOfId.set(unit.id, unit);
    }
  }
  const entries = pool.flatMap((section, sectionIndex) => {
    const windows = windowsOfId.get(section.id);
    if (windows === undefined) {
      // Fail fast: a corpus section the page body no longer resolves to means the corpus and its body disagree.
      throw new AppError({
        type: ErrorType.UNKNOWN,
        message: `Claude Code docs recall: internal invariant: section ${section.id} of ${section.pageUrl} has no unit in the page body.`,
      });
    }
    return windows.map(window => ({ payload: { sectionIndex, window }, row: window.row, rowBytes: window.rowBytes }));
  });

  // 4. Section pass in chunks. WHY chunk BEFORE scoreJevPool: it throws above WIDE_RECALL_CONFIG.MAX_CANDIDATES and
  // selectWithJev silently slices to it. Jev asks one question per row and caches per row, so chunks are more batches of
  // the same mechanism; that the batch composition never shifts a score is an ASSUMPTION (TRDD-FG8GXGEF Part 3a spec),
  // not measured. The cost is the sum of the chunks.
  const scoredWindows: RecallWindow[][] = pool.map(() => []);
  let sectionCost = ZERO_COST;
  let chunks = 0;
  for (let from = 0; from < entries.length; from += chunkSize) {
    const { scored, jev } = await scoreJevPool(query, entries.slice(from, from + chunkSize), {
      source: 'cc-docs-section',
      messages: RECALL_POOL_MESSAGES,
      env: opts.env,
      fetchImpl: opts.fetchImpl,
      signal: opts.signal,
      sleep: opts.sleep,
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
    // Strict > keeps the earliest window on a tie. Every pool section has at least one window (buildScoringWindows never returns none).
    const bestWindow = windows.reduce((best, w) => (w.score > best.score ? w : best));
    // WHY the unit rides along: the report writes the FULL unit text (stripped page text at the unit byteRange), and the inline output the best window text; both are cut from it (see windowText).
    return { index: i, entry: { section, unit: unitOfId.get(section.id) as PageUnit, score: bestWindow.score, windows, bestWindow } };
  });
  recalled.sort((a, b) => b.entry.score - a.entry.score || a.index - b.index);

  const pageCost = costOf(pageJev);
  return {
    sections: recalled.map(r => r.entry),
    pageUrls: keptPages.map(p => p.url),
    pageScores,
    pageCost,
    sectionCost,
    cost: addCost(pageCost, sectionCost),
    pageRows: rows.length,
    poolSections: pool.length,
    poolWindows: entries.length,
    chunks,
  };
}
