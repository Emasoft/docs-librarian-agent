/**
 * TRDD-WXJTXCAY increment 8a — Jev pass 2: scoring of section windows.
 *
 * Pass 2 scores EVERY scoring window of EVERY unit of the fetched pages (work order
 * design/tasks/WXJTXCAY-inc8-work-order.md D1-D3, D5, D11). This module is pure apart from the Jev call:
 * it builds the pool, runs both preflights, calls selectWithJev and hands the scored windows to the
 * assembly step (8b). It never selects units, never trims, never renders.
 *
 * ROW (D1): title = "<page title> > <heading path> (window N/M)" (the intro unit has no path), summary =
 * the page synopsis for every window (NOT the parent lead: an uncapped lead reached 30 KB and made 19
 * corpus units unwindowable), url = the canonical URL with no fragment (the corpus holds 0 captured
 * anchors, so none is synthesized), topics = every topic path joined " | ", evidence = the window text.
 *
 * IDS come from resolvePageSections ONLY (the pipeline direct read uses), so search and direct read can
 * never disagree on a sectionId. It also means an empty stripped page throws PARSE_ERROR here exactly as
 * in direct read: no page is silently skipped.
 *
 * PREFLIGHTS (D3), both before any request and both fail with the observed value and the cap: selectWithJev
 * silently slices candidates above WIDE_RECALL_CONFIG.MAX_CANDIDATES, and a partially scored pool is not
 * what the caller asked for, so an over-cap pool is an error, never a silent cut.
 */

import { AppError, ErrorType } from '../../types/error.js';
import { JEV_CONFIG, PASS2_PAYLOAD_CAP_BYTES, WIDE_RECALL_CONFIG } from '../../utils/constants.js';
import { formatJevUsage, selectWithJev, type JevResult, type JevRow } from '../../utils/jev-select.js';
import type { FetchedSelectedPage } from './cc-docs-fetch.js';
import { resolvePageSections } from './page-sections.js';
import { buildScoringWindows, DEFAULT_ROW_CAP_BYTES } from './scoring-windows.js';

/** The section unit a scored window belongs to, with everything assembly needs to return it whole. */
export interface Pass2Unit {
  /** The sectionId, exactly as direct read accepts it. */
  id: string;
  /** The sectionId of this unit's level-2 lead unit, or null (intro, level 2, or a level-3 promoted under an empty-lead level-2). */
  parentId: string | null;
  headingPath: string[];
  level: number;
  /** UTF-16 range into the STRIPPED page text (not into page.text). */
  byteRange: { start: number; end: number };
  /** SectionUnit.body: the content after the heading line. */
  body: string;
  /** The whole unit as a slice of the stripped text (heading line included), the text a caller receives. */
  text: string;
  /** The fetched page (carries the pass-1 index and score, the canonical URL and the page title). */
  page: FetchedSelectedPage;
}

export interface Pass2Window {
  unit: Pass2Unit;
  windowIndex: number;
  windowCount: number;
  /** `window N/M`. */
  label: string;
  /** UTF-16 range of the window content in the STRIPPED page text (inside unit.byteRange); WHY carried: assembly shows a window of an over-budget unit without re-windowing. */
  range: { start: number; end: number };
  /** Repeated table header outside the range, '' otherwise; the shown window text is prefix + the slice at range. */
  prefix: string;
  /** The Jev score of this window. */
  score: number;
}

export interface Pass2Result {
  /** Every scored window, in pool order (pages in input order, units in document order); `jev.selected[k].index` indexes this list. */
  windows: Pass2Window[];
  jev: JevResult;
  /** One-line Jev cost for the tool output (shared formatter). */
  usage: string;
}

export interface Pass2Options {
  /** Summed measured row bytes the pool may reach (default PASS2_PAYLOAD_CAP_BYTES); injectable so tests need no 4 MiB fixture. */
  payloadCapBytes?: number;
  env?: NodeJS.ProcessEnv;
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
  sleep?: (ms: number) => Promise<void>;
}

/** The Jev row of one window. Explicit fields only; empty optional fields are omitted, not sent empty. */
export function windowToJevRow(
  page: FetchedSelectedPage['page'],
  headingPath: string[],
  evidence: string,
  label: string,
): JevRow {
  const breadcrumb = [page.title, ...headingPath].join(' > ');
  const row: JevRow = { title: `${breadcrumb} (${label})` };
  if (page.summary) {
    row.summary = page.summary;
  }
  row.url = page.url;
  const topics = page.topicPaths.join(' | ');
  if (topics) {
    row.topics = topics;
  }
  row.evidence = evidence;
  return row;
}

/**
 * UTF-8 bytes of the row as postBatch serialises it. The id is the LONGEST one postBatch assigns
 * (`r${JEV_CONFIG.BATCH_SIZE - 1}`, the last row of a full batch, jev-select.ts), so a row measured under the
 * cap is under it in any batch position.
 */
export function measureRow(row: JevRow): number {
  return Buffer.byteLength(JSON.stringify({ ...row, id: `r${JEV_CONFIG.BATCH_SIZE - 1}` }), 'utf8');
}

interface PoolEntry {
  unit: Pass2Unit;
  windowIndex: number;
  windowCount: number;
  label: string;
  range: { start: number; end: number };
  prefix: string;
  row: JevRow;
  rowBytes: number;
}

function overCap(what: string, observed: string, cap: string, suggestion: string): AppError {
  return new AppError({
    type: ErrorType.INVALID_INPUT,
    message: `Claude Code docs pass 2: ${what} is ${observed}, above the cap (${cap}). Scoring fewer than every window would silently drop sections Jev must see.`,
    suggestions: [suggestion],
  });
}

/**
 * Jev pass 2 over the fetched pages. Any preflight, page-parsing, window-building or Jev failure
 * propagates (all-or-nothing); an aborted signal fails the call with no partial result.
 */
export async function scorePass2Windows(
  query: string,
  fetched: FetchedSelectedPage[],
  opts: Pass2Options = {},
): Promise<Pass2Result> {
  opts.signal?.throwIfAborted();
  const payloadCap = opts.payloadCapBytes ?? PASS2_PAYLOAD_CAP_BYTES;
  const pool: PoolEntry[] = [];
  for (const fetchedPage of fetched) {
    const { text, units, ids, parentIds } = resolvePageSections(fetchedPage.page.url, fetchedPage.text);
    units.forEach((u, i) => {
      const measure = (evidence: string, label: string): number =>
        measureRow(windowToJevRow(fetchedPage.page, u.headingPath, evidence, label));
      const windows = buildScoringWindows(text, u.byteRange, { measureRow: measure, rowCapBytes: DEFAULT_ROW_CAP_BYTES });
      const unit: Pass2Unit = {
        id: ids[i],
        parentId: parentIds[i],
        headingPath: u.headingPath,
        level: u.level,
        byteRange: u.byteRange,
        body: u.body,
        text: text.slice(u.byteRange.start, u.byteRange.end),
        page: fetchedPage,
      };
      for (const w of windows) {
        const row = windowToJevRow(fetchedPage.page, u.headingPath, w.text, w.label);
        const rowBytes = measureRow(row);
        // Fail fast: buildScoringWindows measures rows while building them, so a final label that differs from its
        // measured one could push a row over the cap; assembly must never receive an oversize row.
        if (rowBytes > DEFAULT_ROW_CAP_BYTES) {
          throw new AppError({
            type: ErrorType.UNKNOWN,
            message: `Claude Code docs pass 2: internal invariant: the scoring row of ${fetchedPage.page.url} > ${u.headingPath.join(' > ')} (${w.label}) is ${rowBytes} B, above the row cap (${DEFAULT_ROW_CAP_BYTES} B).`,
          });
        }
        pool.push({ unit, windowIndex: w.windowIndex, windowCount: w.windowCount, label: w.label, range: w.range, prefix: w.prefix, row, rowBytes });
      }
    });
  }
  // Defensive fail-fast: resolvePageSections already rejects an empty stripped page, and a nonempty one always yields at least one unit, so this should be unreachable.
  if (pool.length === 0) {
    throw new AppError({
      type: ErrorType.INVALID_INPUT,
      message: 'Claude Code docs pass 2 found no scoring windows in the fetched pages; nothing to score.',
    });
  }
  if (pool.length > WIDE_RECALL_CONFIG.MAX_CANDIDATES) {
    throw overCap(
      'the pool of scoring windows',
      `${pool.length} windows`,
      `${WIDE_RECALL_CONFIG.MAX_CANDIDATES} windows`,
      'Select fewer pages (lower maxPages) or narrow the query.',
    );
  }
  const payloadBytes = pool.reduce((sum, entry) => sum + entry.rowBytes, 0);
  if (payloadBytes > payloadCap) {
    throw overCap(
      'the pool payload',
      `${payloadBytes} B`,
      `${payloadCap} B`,
      'Select fewer pages (lower maxPages) or narrow the query.',
    );
  }
  // maxResults is the window selection cap, NOT the caller's unit cap (D5): every window is scored whatever
  // the cap, and a cap equal to the user's would let one unit's many windows crowd out other units.
  const jev = await selectWithJev(query, pool.map((entry) => entry.row), {
    maxResults: JEV_CONFIG.MAX_RESULTS,
    source: 'cc-docs-section',
    env: opts.env,
    fetchImpl: opts.fetchImpl,
    signal: opts.signal,
    sleep: opts.sleep,
  });
  // Fail fast: windows[i].score must be the score of pool[i]; a changed slicing or caching in selectWithJev
  // would otherwise reach assembly as undefined/NaN scores. A NaN that selectWithJev leaves for any unscored
  // row is deliberately turned into a thrown error here. selectWithJev throws on a missing answer
  // (jev-select.ts:167-169), so no legitimate path leaves a NaN.
  if (jev.scores.length !== pool.length || !jev.scores.every(Number.isFinite)) {
    throw new AppError({
      type: ErrorType.UNKNOWN,
      message: `Claude Code docs pass 2: internal invariant: Jev returned ${jev.scores.length} scores for ${pool.length} windows, or a non-finite score; scores must align one-to-one with the pool.`,
    });
  }
  const windows = pool.map((entry, i) => ({
    unit: entry.unit,
    windowIndex: entry.windowIndex,
    windowCount: entry.windowCount,
    label: entry.label,
    range: entry.range,
    prefix: entry.prefix,
    score: jev.scores[i],
  }));
  return { windows, jev, usage: formatJevUsage(jev) };
}
