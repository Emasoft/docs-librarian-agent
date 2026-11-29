/**
 * Jev scoring of section windows: the window/row builder and the Jev pool scorer shared by the docs recall
 * (cc-docs-recall.ts) and the changelog searches (cc-docs-changelog-search.ts, cc-changelog-extended-search.ts).
 * Pure apart from the Jev call: it builds rows, runs both preflights, calls selectWithJev and returns the scores
 * aligned with the pool. It never selects units, never trims, never renders.
 *
 * ROW (D1): title = "<page title> > <heading path> (window N/M)" (the intro unit has no path), summary =
 * the page synopsis for every window (NOT the parent lead: an uncapped lead reached 30 KB and made 19
 * corpus units unwindowable), url = the canonical URL with no fragment (the corpus holds 0 captured
 * anchors, so none is synthesized), topics = every topic path joined " | ", evidence = the window text.
 *
 * IDS come from resolvePageSections ONLY (the pipeline direct read uses), so search and direct read can
 * never disagree on a sectionId. It also means an empty stripped page throws PARSE_ERROR from buildPageUnitWindows
 * exactly as in direct read: no page is silently skipped.
 *
 * PREFLIGHTS (D3), both before any request and both fail with the observed value and the cap: selectWithJev
 * silently slices candidates above WIDE_RECALL_CONFIG.MAX_CANDIDATES, and a partially scored pool is not
 * what the caller asked for, so an over-cap pool is an error, never a silent cut.
 */

import { AppError, ErrorType } from '../../types/error.js';
import { JEV_CONFIG, PASS2_PAYLOAD_CAP_BYTES, WIDE_RECALL_CONFIG } from '../../utils/constants.js';
import { formatJevUsage, selectWithJev, type JevResult, type JevRow, type JevSource } from '../../utils/jev-select.js';
import type { LiveIndexPage } from './live-index.js';
import { resolvePageSections } from './page-sections.js';
import { buildScoringWindows, DEFAULT_ROW_CAP_BYTES } from './scoring-windows.js';

export interface Pass2Options {
  /** Summed measured row bytes the pool may reach (default PASS2_PAYLOAD_CAP_BYTES); injectable so tests need no 4 MiB fixture. */
  payloadCapBytes?: number;
  env?: NodeJS.ProcessEnv;
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
  sleep?: (ms: number) => Promise<void>;
}

/**
 * The Jev row of one window. Explicit fields only; empty optional fields are omitted, not sent empty. WHY the narrow page
 * type: the changelog search builds a per-version page object with just these four fields (it has no index page).
 */
export function windowToJevRow(
  page: Pick<LiveIndexPage, 'title' | 'url' | 'summary' | 'topicPaths'>,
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

/**
 * The caller-worded texts of the Jev pool errors. They are parameters (not constants of the scorer) so every
 * caller keeps its own error wording: the pool logic is shared, the texts name the caller's own units.
 */
export interface JevPoolMessages {
  /** Leading words of every error message, e.g. "Claude Code docs recall". */
  messagePrefix: string;
  /** The whole message of the empty-pool error (it does not use the prefix: callers word it differently). */
  emptyMessage: string;
  /** Noun phrase for the pool in the window-cap error, e.g. "the pool of scoring windows". */
  poolWhat: string;
  /** Plural noun for a pool entry, used in the window-cap and alignment errors, e.g. "windows". */
  entryNoun: string;
  /** Noun phrase for the pool bytes in the payload-cap error, e.g. "the pool payload". */
  payloadWhat: string;
  /** Sentence after the cap text explaining why an over-cap pool is refused, e.g. "Scoring fewer than ... must see.". */
  dropSentence: string;
  /** The suggestion of both cap errors. */
  suggestion: string;
}

/** Options of the generic Jev pool scorer. */
export interface JevPoolOptions extends Pass2Options {
  source: JevSource;
  messages: JevPoolMessages;
}

function overCap(opts: JevPoolOptions, what: string, observed: string, cap: string): AppError {
  const { messages } = opts;
  return new AppError({
    type: ErrorType.INVALID_INPUT,
    message: `${messages.messagePrefix}: ${what} is ${observed}, above the cap (${cap}). ${messages.dropSentence}`,
    suggestions: [messages.suggestion],
  });
}

/**
 * Generic Jev pool scoring over pre-built entries: empty-pool check, candidate-count cap, payload cap
 * (all before any request), the selectWithJev call, and the one-to-one score alignment invariant. Shared by every
 * pool (the docs recall sections, the changelog version blocks): each reuses the preflights and the
 * alignment guard with their own payload type instead of copying them. `scored[i]` is `entries[i]`'s payload
 * with the score of `entries[i].row`.
 */
export async function scoreJevPool<T>(
  query: string,
  entries: { payload: T; row: JevRow; rowBytes: number }[],
  opts: JevPoolOptions,
): Promise<{ scored: { payload: T; score: number }[]; jev: JevResult; usage: string }> {
  opts.signal?.throwIfAborted();
  const { messages } = opts;
  const payloadCap = opts.payloadCapBytes ?? PASS2_PAYLOAD_CAP_BYTES;
  // Callers decide whether an empty pool is reachable; this check fails fast either way.
  if (entries.length === 0) {
    throw new AppError({
      type: ErrorType.INVALID_INPUT,
      message: messages.emptyMessage,
    });
  }
  if (entries.length > WIDE_RECALL_CONFIG.MAX_CANDIDATES) {
    throw overCap(
      opts,
      messages.poolWhat,
      `${entries.length} ${messages.entryNoun}`,
      `${WIDE_RECALL_CONFIG.MAX_CANDIDATES} ${messages.entryNoun}`,
    );
  }
  const payloadBytes = entries.reduce((sum, entry) => sum + entry.rowBytes, 0);
  if (payloadBytes > payloadCap) {
    throw overCap(opts, messages.payloadWhat, `${payloadBytes} B`, `${payloadCap} B`);
  }
  // maxResults is the window selection cap, NOT the caller's unit cap (D5): every window is scored whatever
  // the cap, and a cap equal to the user's would let one unit's many windows crowd out other units.
  const jev = await selectWithJev(query, entries.map((entry) => entry.row), {
    maxResults: JEV_CONFIG.MAX_RESULTS,
    source: opts.source,
    env: opts.env,
    fetchImpl: opts.fetchImpl,
    signal: opts.signal,
    sleep: opts.sleep,
  });
  // Fail fast: scored[i].score must be the score of entries[i]; a changed slicing or caching in selectWithJev
  // would otherwise reach the caller as undefined/NaN scores. A NaN that selectWithJev leaves for any unscored
  // row is deliberately turned into a thrown error here. selectWithJev throws on a missing answer
  // (jev-select.ts:167-169), so no legitimate path leaves a NaN.
  if (jev.scores.length !== entries.length || !jev.scores.every(Number.isFinite)) {
    throw new AppError({
      type: ErrorType.UNKNOWN,
      message: `${messages.messagePrefix}: internal invariant: Jev returned ${jev.scores.length} scores for ${entries.length} ${messages.entryNoun}, or a non-finite score; scores must align one-to-one with the pool.`,
    });
  }
  const scored = entries.map((entry, i) => ({ payload: entry.payload, score: jev.scores[i] }));
  return { scored, jev, usage: formatJevUsage(jev) };
}

/** The section unit of one page as the window builder returns it, with everything a caller needs to return the unit whole. */
export interface PageUnit {
  /** The sectionId, exactly as direct read accepts it. */
  id: string;
  /** The sectionId of this unit's level-2 lead unit, or null (intro, level 2, or a level-3 promoted under an empty-lead level-2). */
  parentId: string | null;
  headingPath: string[];
  level: number;
  /** UTF-16 range into the STRIPPED page text (not into the raw page text). */
  byteRange: { start: number; end: number };
  /** SectionUnit.body: the content after the heading line. */
  body: string;
  /** The whole unit as a slice of the stripped text (heading line included), the text a caller receives. */
  text: string;
}

/** One scoring window of a unit with its Jev row; rowBytes is the measured size of the row, already checked against the row cap. */
export interface PageUnitWindow {
  windowIndex: number;
  windowCount: number;
  label: string;
  range: { start: number; end: number };
  prefix: string;
  row: JevRow;
  rowBytes: number;
}

/** One unit of a page with all its scoring windows, in window order. */
export interface PageUnitWindows {
  unit: PageUnit;
  windows: PageUnitWindow[];
}

/**
 * The scoring windows of the units of ONE page: resolvePageSections over the page text, then buildScoringWindows per unit,
 * measuring each row exactly as it will be sent. One builder means a window is the same row wherever it is scored.
 *
 * `pageText` is the raw text resolvePageSections strips (the llms-full.txt body in the recall module). `keepIds`, when
 * given, limits the result to the units whose sectionId is in it (resolving still walks the whole page: ids are derived
 * from every unit); absent keeps every unit. Units come back in document order.
 */
export function buildPageUnitWindows(
  page: Pick<LiveIndexPage, 'title' | 'url' | 'summary' | 'topicPaths'>,
  pageText: string,
  keepIds?: ReadonlySet<string>,
): PageUnitWindows[] {
  const { text, units, ids, parentIds } = resolvePageSections(page.url, pageText);
  const out: PageUnitWindows[] = [];
  units.forEach((u, i) => {
    if (keepIds !== undefined && !keepIds.has(ids[i])) {
      return;
    }
    const measure = (evidence: string, label: string): number =>
      measureRow(windowToJevRow(page, u.headingPath, evidence, label));
    const windows = buildScoringWindows(text, u.byteRange, { measureRow: measure, rowCapBytes: DEFAULT_ROW_CAP_BYTES });
    const unit: PageUnit = {
      id: ids[i],
      parentId: parentIds[i],
      headingPath: u.headingPath,
      level: u.level,
      byteRange: u.byteRange,
      body: u.body,
      text: text.slice(u.byteRange.start, u.byteRange.end),
    };
    out.push({
      unit,
      windows: windows.map(w => {
        const row = windowToJevRow(page, u.headingPath, w.text, w.label);
        const rowBytes = measureRow(row);
        // Fail fast: buildScoringWindows measures rows while building them, so a final label that differs from its
        // measured one could push a row over the cap; callers must never receive an oversize row.
        if (rowBytes > DEFAULT_ROW_CAP_BYTES) {
          throw new AppError({
            type: ErrorType.UNKNOWN,
            message: `Claude Code docs: internal invariant: the scoring row of ${page.url} > ${u.headingPath.join(' > ')} (${w.label}) is ${rowBytes} B, above the row cap (${DEFAULT_ROW_CAP_BYTES} B).`,
          });
        }
        return { windowIndex: w.windowIndex, windowCount: w.windowCount, label: w.label, range: w.range, prefix: w.prefix, row, rowBytes };
      }),
    });
  });
  return out;
}
