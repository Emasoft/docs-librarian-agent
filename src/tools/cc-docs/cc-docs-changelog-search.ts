/**
 * TRDD-WVPL9C17 increment 2b — search_claude_code_changelog.
 *
 * The changelog page is fetched and split exactly as get_claude_code_changelog does (readClaudeCodeChangelog's path), the
 * selected version blocks are cut into scoring windows (a block over the row cap becomes several), ONE Jev pass scores every
 * window (scoreJevPool, shared with the docs search pass 2), and the response shows the best VERSIONS whole when they fit,
 * else by their selected windows, else only as a listing line with a ready get_claude_code_changelog call.
 *
 * Scope (user directive 4: do not check every block every time): the newest CC_CHANGELOG_SEARCH_DEFAULT_LATEST versions
 * unless the caller names latest, version, fromVersion/toVersion or allVersions (at most one of them), or a date bound
 * (fromDate/toDate), which is the scope on its own and narrows any of those as an AND.
 */

import { AppError, ErrorType } from '../../types/error.js';
import {
  CC_CHANGELOG_SEARCH_DEFAULT_LATEST,
  CC_DOCS_CHANGELOG_URL,
  CC_DOCS_RESPONSE_CHAR_LIMIT,
  CC_DOCS_RESPONSE_SEPARATOR,
  JEV_CONFIG,
} from '../../utils/constants.js';
import type { JevResult, JevRow } from '../../utils/jev-select.js';
import {
  applyBulletFilters,
  hasBulletFilter,
  assertBulletFilterArgs,
  assertSourceArgs,
  assertDateArgs,
  assertVersionArgs,
  compareBlocks,
  datesClause,
  filtersClause,
  hasDateBound,
  invalidInput,
  select,
  type BulletFilters,
  type ChangelogBlock,
  type ChangelogRequest,
} from './cc-docs-changelog.js';
import { assembleExtendedChangelogSearch } from './cc-changelog-extended-assemble.js';
import { scoreExtendedChangelog } from './cc-changelog-extended-search.js';
import { assertSelectedHaveText, loadChangelogBlocks } from './cc-docs-changelog-cache.js';
import { measureRow, scoreJevPool, windowToJevRow, type JevPoolMessages, type Pass2Options } from './cc-docs-pass2.js';
import { buildScoringWindows, DEFAULT_ROW_CAP_BYTES } from './scoring-windows.js';

const SEPARATOR = CC_DOCS_RESPONSE_SEPARATOR;

export interface ChangelogSearchRequest extends ChangelogRequest {
  /** Search every version block on the page. */
  allVersions?: boolean;
  /** Maximum number of VERSIONS shown (1 to JEV_CONFIG.MAX_RESULTS, default JEV_CONFIG.DEFAULT_MAX_RESULTS). */
  maxResults?: number;
}

export interface ChangelogSearchOptions extends Pass2Options {
  /** Defaults to CC_DOCS_RESPONSE_CHAR_LIMIT; injectable so boundary tests need no 50,000-character fixture. */
  charLimit?: number;
  /** Test seam: replaces the platform cache directory of the searched source (the official changelog cache, or the extended one for source "extended"). */
  cacheDir?: string;
}

/** The window the pool carries through scoring; the row and its measured bytes travel beside it, not inside it. */
export interface ChangelogWindowPayload {
  version: string;
  windowIndex: number;
  windowCount: number;
  /** `window N/M`. */
  label: string;
  /** UTF-16 range of the window content inside block.text. */
  range: { start: number; end: number };
  /** Repeated table header outside the range, '' otherwise; the shown window text is prefix + the slice at range. */
  prefix: string;
  block: ChangelogBlock;
}

interface ScoredWindow {
  payload: ChangelogWindowPayload;
  score: number;
}

export interface ChangelogSearchAssembleInput {
  /** The scope sentence (line 1 of the response). */
  scope: string;
  versionsSearched: number;
  /** Every scored window, in pool order; `selected[k].index` indexes this list. */
  scored: ScoredWindow[];
  jev: Pick<JevResult, 'selected' | 'weakMatch' | 'noStrongMatch'>;
  usage: string;
  maxResults: number;
  /** The active bullet filters: the shown text is already filtered, so the follow-up read must carry them to return the same bullets. */
  filters?: BulletFilters;
}

// The caller-worded Jev pool errors of this search (the pool logic is shared with the docs search).
const CHANGELOG_POOL_MESSAGES: JevPoolMessages = {
  messagePrefix: 'Claude Code changelog search',
  emptyMessage: 'Claude Code changelog search found no scoring windows in the selected versions; nothing to score.',
  poolWhat: 'the pool of scoring windows',
  entryNoun: 'windows',
  payloadWhat: 'the pool payload',
  dropSentence: 'Scoring fewer than every window would silently drop versions Jev must see.',
  suggestion: 'Search fewer versions: pass latest N, a fromVersion/toVersion range, fromDate/toDate or one version.',
};

// WHY separate from the fetch: request errors are raised before the 1.1 MB page is fetched or any Jev credit is spent.
export function validateSearchRequest(request: ChangelogSearchRequest): void {
  const { latest, version, fromVersion, toVersion, allVersions, maxResults } = request;
  // WHY before assertSourceArgs and for every source: paging is read-side only, and assertSourceArgs would send an official caller to source "extended" for a page the search cannot take.
  if (request.page !== undefined) {
    throw invalidInput('page is not accepted by search_claude_code_changelog: paging is read-side only.', [
      'Search without page, then read the pages of a version with get_claude_code_changelog {"version": "X.Y.Z", "source": "extended", "page": N}.',
    ]);
  }
  // WHY the same function as the read side: tags, categories, dates and badges raise one message wherever they are rejected.
  assertSourceArgs(request);
  const range = fromVersion !== undefined || toVersion !== undefined;
  const modes = [latest !== undefined, version !== undefined, range, allVersions === true].filter(Boolean).length;
  if (modes > 1) {
    throw invalidInput('More than one version scope given: latest, version, fromVersion/toVersion and allVersions are mutually exclusive.', [
      'Pass at most one of {"latest": N}, {"version": "X.Y.Z"}, {"fromVersion": "X.Y.Z", "toVersion": "X.Y.Z"} or {"allVersions": true}; with none, the newest versions are searched.',
    ]);
  }
  // No upper cap on latest: a value above the number of versions on the page means all of them.
  if (latest !== undefined && (!Number.isInteger(latest) || latest < 1)) {
    throw invalidInput('latest must be an integer of at least 1.', ['Pass {"latest": N} with N >= 1, or {"allVersions": true}.']);
  }
  assertVersionArgs({ version, fromVersion, toVersion });
  assertDateArgs(request);
  assertBulletFilterArgs(request);
  if (maxResults !== undefined && (!Number.isInteger(maxResults) || maxResults < 1 || maxResults > JEV_CONFIG.MAX_RESULTS)) {
    throw invalidInput(`maxResults must be an integer from 1 to ${JEV_CONFIG.MAX_RESULTS}.`, ['Lower maxResults.']);
  }
}

/** The ChangelogRequest select() takes for this search request: an empty one selects every block. */
function selectionOf(request: ChangelogSearchRequest): ChangelogRequest {
  const { latest, version, fromVersion, toVersion, allVersions, fromDate, toDate } = request;
  if (allVersions === true) {
    return { fromDate, toDate };
  }
  if (version !== undefined || fromVersion !== undefined || toVersion !== undefined) {
    return { version, fromVersion, toVersion, fromDate, toDate };
  }
  // WHY no default cut when a date bound is given: the dates are the scope the caller chose; newest-50 under a date range
  // would silently hide the older in-date versions (user directive 4 is about unscoped searches).
  if (latest === undefined && hasDateBound(request)) {
    return { fromDate, toDate };
  }
  return { latest: latest ?? CC_CHANGELOG_SEARCH_DEFAULT_LATEST, fromDate, toDate };
}

/** Line 1 of the response: which versions were searched, and how to widen the scope when the default cut it. */
export function scopeSentence(request: ChangelogSearchRequest, selected: ChangelogBlock[], total: number): string {
  // WHY the dates and the bullet filters replace the final full stop: they narrow every mode, so each sentence carries them in the same place.
  const clauses = `${hasDateBound(request) ? `; ${datesClause(request)}` : ''}${filtersClause(request)}`;
  const withClauses = (sentence: string): string => (clauses === '' ? sentence : `${sentence.slice(0, -1)}${clauses}.`);
  const newest = selected[0].version;
  const oldest = selected[selected.length - 1].version;
  const span = `${newest} to ${oldest}`;
  if (request.version !== undefined) {
    return withClauses(`Searched version ${newest}.`);
  }
  const isRange = request.fromVersion !== undefined || request.toVersion !== undefined;
  if (isRange) {
    return withClauses(`Searched versions ${span} (${selected.length} of ${total}, fromVersion ${request.fromVersion ?? 'oldest'} to toVersion ${request.toVersion ?? 'newest'}).`);
  }
  // WHY: "latest 50 of 4" would be wrong and its widen advice false; a latest value covering the whole page is all versions.
  // WHY allVersions only counts as "all" without a date bound: allVersions with dates searches the in-date versions, not every one.
  if ((request.allVersions === true && !hasDateBound(request)) || selected.length === total) {
    return withClauses(`Searched all ${total} versions, ${span}.`);
  }
  if (request.latest !== undefined) {
    // WHY: with dates, fewer than N versions may be in scope; "latest 5 of 432" would claim 5 were searched.
    if (hasDateBound(request) && selected.length < request.latest) {
      return withClauses(`Searched versions ${span} (${selected.length} in the dates, latest ${request.latest} requested, of ${total}).`);
    }
    return withClauses(`Searched versions ${span} (latest ${request.latest} of ${total}).`);
  }
  if (hasDateBound(request)) {
    return withClauses(`Searched versions ${span} (${selected.length} of ${total}).`);
  }
  // WHY the filters sit before the widen hint: the newest 50 are cut first (card R8), so with filters a caller must know older versions were not looked at.
  return `Searched versions ${span} (latest ${CC_CHANGELOG_SEARCH_DEFAULT_LATEST} of ${total})${clauses}; pass allVersions: true or a range to search older versions.`;
}

interface VersionGroup {
  block: ChangelogBlock;
  /** The best score among the version's selected windows. */
  score: number;
  /** The version's own selected windows, in selection order. */
  windows: ScoredWindow[];
}

/** Selected windows grouped per version, each version ranked by its best window (ties: the newer version first). */
function groupByVersion(input: ChangelogSearchAssembleInput): VersionGroup[] {
  const groups = new Map<string, VersionGroup>();
  for (const sel of input.jev.selected) {
    const w = input.scored[sel.index];
    if (w === undefined) {
      throw internal(`selected window index ${sel.index} is outside the ${input.scored.length} scored windows.`);
    }
    const prev = groups.get(w.payload.version);
    if (prev === undefined) {
      groups.set(w.payload.version, { block: w.payload.block, score: w.score, windows: [w] });
    } else {
      prev.windows.push(w);
      prev.score = Math.max(prev.score, w.score);
    }
  }
  return [...groups.values()].sort((a, b) => b.score - a.score || compareBlocks(b.block, a.block));
}

function internal(message: string): AppError {
  return new AppError({ type: ErrorType.UNKNOWN, message: `Claude Code changelog search: internal invariant: ${message}` });
}

const yesNo = (flag: boolean): string => (flag ? 'yes' : 'no');
const listHeader = 'Versions not shown whole (read each one with the instruction on its line):';

/** WHY the filters ride on the call: the search showed the filtered block, so an unfiltered read would return more text than any size stated here. */
function readCall(version: string, filters: BulletFilters | undefined): string {
  const parts = [`"version": ${JSON.stringify(version)}`];
  if (filters?.tags !== undefined && filters.tags.length > 0) {
    parts.push(`"tags": ${JSON.stringify(filters.tags)}`);
  }
  if (filters?.categories !== undefined && filters.categories.length > 0) {
    parts.push(`"categories": ${JSON.stringify(filters.categories)}`);
  }
  return `get_claude_code_changelog {${parts.join(', ')}}`;
}

const listingLine = (g: VersionGroup, filters: BulletFilters | undefined): string =>
  `- ${g.block.version} (${g.block.dateLine}) | score ${g.score.toFixed(3)} | ${readCall(g.block.version, filters)}`;

const windowText = (w: ScoredWindow): string => w.payload.prefix + w.payload.block.text.slice(w.payload.range.start, w.payload.range.end);

/**
 * The block of an over-budget version shown by some of its selected windows. WHY whole windows only: a window is the unit Jev
 * scored, and a text cut mid-window would show something Jev never saw.
 */
function partialBlock(g: VersionGroup, shown: ScoredWindow[], note: string, filtered: boolean): string {
  const M = shown[0].payload.windowCount;
  const lines = [
    `## ${g.block.version}${note} [partly shown: windows ${shown.map((w) => w.payload.windowIndex).join(', ')} of ${M}; the ${filtered ? 'filtered' : 'whole'} version is ${g.block.text.length.toLocaleString('en-US')} characters, listed below]`,
  ];
  for (const w of shown) {
    const { range } = w.payload;
    if (range.start < 0 || range.end > g.block.text.length || range.start > range.end) {
      throw internal(`the window ${w.payload.windowIndex} of ${g.block.version} has the range ${range.start}..${range.end}, outside the block (${g.block.text.length} characters).`);
    }
    lines.push('', `### window ${w.payload.windowIndex}/${M} (score ${w.score.toFixed(3)})`, windowText(w));
  }
  return lines.join('\n');
}

/**
 * Pure assembly: grouping, the maxResults cut over VERSIONS, then a budgeted fill. BUDGET (the docs assembler's approach):
 * the output is explicit chunks joined by SEPARATOR, a chunk costs its length plus the separator, and budget = limit - fixed
 * parts (rendered at worst-case count widths, listing header included) - the listing of ALL selected versions (an upper bound;
 * the listing line of each version shown whole is given back after pass A). Pass A shows whole versions best first; pass B shows by whole windows a
 * version whose block alone exceeds what pass A left; a version in neither is only listed. A partly shown version is also listed.
 */
export function assembleChangelogSearch(input: ChangelogSearchAssembleInput, opts: { charLimit?: number } = {}): string {
  const charLimit = opts.charLimit ?? CC_DOCS_RESPONSE_CHAR_LIMIT;
  const cost = (chunk: string): number => chunk.length + SEPARATOR.length;
  const matched = groupByVersion(input);
  const survivors = matched.slice(0, input.maxResults);
  if (survivors.length > JEV_CONFIG.MAX_RESULTS) {
    throw internal(`${survivors.length} versions survived the cut, above the selection cap ${JEV_CONFIG.MAX_RESULTS}.`);
  }
  const noStrongNote = input.jev.noStrongMatch ? ' [no strong match: the single best version]' : '';
  const wholeBlock = (g: VersionGroup): string =>
    [`## ${g.block.version} (${g.block.dateLine}) | score ${g.score.toFixed(3)}${noStrongNote}`, '', g.block.text].join('\n');

  const countsChunk = (whole: number, partly: number, listed: number, matchedCount: number): string =>
    [
      `Versions searched: ${input.versionsSearched}. Windows scored: ${input.scored.length}, selected by Jev: ${input.jev.selected.length}. Versions matched: ${matchedCount}, selected: ${survivors.length} (maxResults ${input.maxResults}), shown whole: ${whole}, shown partly: ${partly}, listed: ${listed}. Weak match: ${yesNo(input.jev.weakMatch)}. No strong match: ${yesNo(input.jev.noStrongMatch)}.`,
      input.usage,
    ].join('\n');

  // Worst-case widths: every count at the number of selected versions, matched at the number of selected windows.
  const worst = countsChunk(survivors.length, survivors.length, survivors.length, input.jev.selected.length);
  // Every chunk is charged its separator, but join() places one fewer separator than there are chunks: the last chunk's is given back, so a limit equal to an output's own length reproduces that output.
  const fixedCost = cost(input.scope) + cost(worst) + cost(listHeader) - SEPARATOR.length;
  const filtered = input.filters !== undefined && hasBulletFilter(input.filters);
  const listAllCost = survivors.reduce((sum, g) => sum + 1 + listingLine(g, input.filters).length, 0);
  if (fixedCost + listAllCost > charLimit) {
    throw new AppError({
      type: ErrorType.INVALID_INPUT,
      message: `Claude Code changelog search: the fixed parts (${fixedCost} characters) plus the listing of the selected versions (${listAllCost} characters) exceed the ${charLimit} limit; lower maxResults.`,
      suggestions: ['Lower maxResults.'],
    });
  }
  let remaining = charLimit - fixedCost - listAllCost;

  // Pass A: ONE best-first pass; a version that does not fit is skipped and the pass goes on (a smaller one may fit).
  const whole = new Set<VersionGroup>();
  for (const g of survivors) {
    const c = cost(wholeBlock(g));
    if (c <= remaining) {
      remaining -= c;
      whole.add(g);
    }
  }
  // A version shown whole has no listing line, so give back the listing cost reserved for it before pass B.
  for (const g of whole) {
    remaining += 1 + listingLine(g, input.filters).length;
  }
  // Pass B: over what pass A left. Whole windows only, best score first (ties: lower windowIndex); a window that does not
  // fit is skipped and the next one tried; the header grows with the list, so fit is re-checked on the final text.
  const partials = new Map<VersionGroup, string>();
  for (const g of survivors) {
    if (whole.has(g)) {
      continue;
    }
    const order = [...g.windows].sort((a, b) => b.score - a.score || a.payload.windowIndex - b.payload.windowIndex);
    let chosen: ScoredWindow[] = [];
    let chosenBlock = '';
    for (const w of order) {
      const trial = [...chosen, w].sort((a, b) => a.payload.windowIndex - b.payload.windowIndex);
      const block = partialBlock(g, trial, noStrongNote, filtered);
      if (cost(block) <= remaining) {
        chosen = trial;
        chosenBlock = block;
      }
    }
    if (chosen.length > 0) {
      remaining -= cost(chosenBlock);
      partials.set(g, chosenBlock);
    }
  }
  const listed = survivors.filter((g) => !whole.has(g));
  const chunks = [
    input.scope,
    countsChunk(whole.size, partials.size, listed.length, matched.length),
    ...survivors.flatMap((g) => (whole.has(g) ? [wholeBlock(g)] : partials.has(g) ? [partials.get(g) as string] : [])),
    ...(listed.length > 0 ? [[listHeader, ...listed.map((g) => listingLine(g, input.filters))].join('\n')] : []),
  ];
  const output = chunks.join(SEPARATOR);
  // Unreachable backstop for valid input (the gate above bounds fixed + listing, the fill bounds the rest): it fires only if cost accounting is wrong.
  if (output.length > charLimit) {
    throw internal(`the assembled response is ${output.length} characters, above the ${charLimit} limit.`);
  }
  return output;
}

/**
 * Validate, fetch, select, window, score once, assemble. Every failure propagates (all-or-nothing); the caller owns the
 * deadline and the preflights that must precede this (query, Jev on).
 */
export async function searchClaudeCodeChangelog(
  query: string,
  request: ChangelogSearchRequest,
  opts: ChangelogSearchOptions = {},
): Promise<string> {
  opts.signal?.throwIfAborted();
  validateSearchRequest(request);
  const maxResults = request.maxResults ?? JEV_CONFIG.DEFAULT_MAX_RESULTS;
  // WHY a separate path and not a source switch inside the official one: the extended changelog has its own loader, window builder and response (TRDD-JCCVRHSP increment 3), and the official path below must stay byte-identical for source "official".
  // WHY opts goes through whole: cacheDir is the cache directory of the source being searched, and the signal and Jev seams are shared.
  if (request.source === 'extended') {
    const { scored, jev, usage, scope } = await scoreExtendedChangelog(query, request, opts);
    return assembleExtendedChangelogSearch({ query, badges: request.badges, scope, scored, jev, usage, maxResults }, { charLimit: opts.charLimit });
  }
  const { blocks, warnings } = await loadChangelogBlocks(selectionOf(request), { fetchImpl: opts.fetchImpl, signal: opts.signal, cacheDir: opts.cacheDir });
  // A version, range or empty-range error is raised here, before any Jev call.
  const selected = select(blocks, selectionOf(request));
  assertSelectedHaveText(selected);
  // Card R8 step 3: the bullet filters run on the chosen versions only, so the rows below are built from kept text and Jev never sees a dropped bullet.
  const { kept, notes } = applyBulletFilters(selected, request);

  const pool: { payload: ChangelogWindowPayload; row: JevRow; rowBytes: number }[] = [];
  for (const block of kept) {
    // One page object per block, so measureRow sees exactly the title, summary and url the final row carries.
    const page = { title: 'Claude Code changelog', url: CC_DOCS_CHANGELOG_URL, summary: `Released ${block.dateLine}`, topicPaths: [] };
    const measure = (evidence: string, label: string): number => measureRow(windowToJevRow(page, [block.version], evidence, label));
    const windows = buildScoringWindows(block.text, { start: 0, end: block.text.length }, { measureRow: measure, rowCapBytes: DEFAULT_ROW_CAP_BYTES });
    for (const w of windows) {
      const row = windowToJevRow(page, [block.version], w.text, w.label);
      const rowBytes = measureRow(row);
      // Fail fast: buildScoringWindows measures rows while building them, so a final label that differs from its measured one could push a row over the cap.
      if (rowBytes > DEFAULT_ROW_CAP_BYTES) {
        throw internal(`the scoring row of ${block.version} (${w.label}) is ${rowBytes} B, above the row cap (${DEFAULT_ROW_CAP_BYTES} B).`);
      }
      pool.push({
        payload: { version: block.version, windowIndex: w.windowIndex, windowCount: w.windowCount, label: w.label, range: w.range, prefix: w.prefix, block },
        row,
        rowBytes,
      });
    }
  }
  const { scored, jev, usage } = await scoreJevPool(query, pool, {
    ...opts,
    source: 'cc-changelog-block',
    messages: CHANGELOG_POOL_MESSAGES,
  });
  return assembleChangelogSearch(
    { scope: [scopeSentence(request, selected, blocks.length), ...warnings, ...notes].join('\n'), versionsSearched: kept.length, scored, jev, usage, maxResults, filters: { tags: request.tags, categories: request.categories } },
    { charLimit: opts.charLimit },
  );
}