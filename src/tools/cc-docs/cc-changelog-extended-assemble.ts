/**
 * TRDD-JCCVRHSP increment 3 step (c) — the response of search_claude_code_changelog on source "extended".
 *
 * A sibling of assembleChangelogSearch, not a reuse of it: the official assembly shows a version WHOLE from block.text and cuts a
 * partly shown one by UTF-16 ranges and a repeated table header, while an extended block is 100 KB of items that a badges filter
 * thins, so its text is not what Jev scored. Here a version is only ever shown by the whole item windows Jev scored, and the rules
 * that must match the official output are the same inputs: the maxResults cut over VERSIONS, the best-first fill of
 * CC_DOCS_RESPONSE_CHAR_LIMIT with the chunk-plus-separator accounting, the score format and the unreachable-by-design backstop.
 *
 * The response: the read side header texts, the scope line (with a ready call for older versions when the default scope stopped
 * early), the counts and the Jev usage, the hit windows grouped per version, and a listing that gives every selected version a
 * ready get_claude_code_changelog call whose page is the read side's own page of the version's best hit.
 */

import { AppError, ErrorType } from '../../types/error.js';
import {
  CC_CHANGELOG_SEARCH_DEFAULT_LATEST,
  CC_DOCS_RESPONSE_CHAR_LIMIT,
  CC_DOCS_RESPONSE_SEPARATOR,
  JEV_CONFIG,
  PASS2_PAYLOAD_CAP_BYTES,
  WIDE_RECALL_CONFIG,
} from '../../utils/constants.js';
import type { JevResult } from '../../utils/jev-select.js';
import { EXTENDED_LEGEND_LINE, EXTENDED_SOURCE_LINE, extendedRevisionLine, layoutExtended, type ExtendedBadge, type ExtendedChangelogBlock } from './cc-changelog-extended.js';
import type { ExtendedScopeFacts, ExtendedWindowPayload } from './cc-changelog-extended-search.js';
import { compareBlocks } from './cc-docs-changelog.js';

const SEPARATOR = CC_DOCS_RESPONSE_SEPARATOR;
const NO_STRONG_NOTE = ' [no strong match: the single best version]';
const LISTING_HEADER = 'Versions found (read each one with the call on its line; page is the read page of its best hit):';

interface ScoredExtendedWindow {
  payload: ExtendedWindowPayload;
  score: number;
}

export interface ExtendedSearchAssembleInput {
  /** The caller's query, repeated in the ready call that searches the older versions. */
  query: string;
  badges: ExtendedBadge[] | undefined;
  scope: ExtendedScopeFacts;
  /** Every scored window, in pool order; `jev.selected[k].index` indexes this list. */
  scored: ScoredExtendedWindow[];
  jev: Pick<JevResult, 'selected' | 'weakMatch' | 'noStrongMatch'>;
  usage: string;
  maxResults: number;
}

interface VersionGroup {
  block: ExtendedChangelogBlock;
  /** The best score among the version's selected windows. */
  score: number;
  /** The version's own selected windows, in selection order. */
  windows: ScoredExtendedWindow[];
}

function internal(message: string): AppError {
  return new AppError({ type: ErrorType.UNKNOWN, message: `Claude Code extended changelog search: internal invariant: ${message}` });
}

/** Selected windows grouped per version, each version ranked by its best window (ties: the newer version first), like the official output. */
function groupByVersion(input: ExtendedSearchAssembleInput): VersionGroup[] {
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

/** The best-scored window of a version (ties: the lower windowIndex), the "hit" the ready call points at. */
function bestWindow(g: VersionGroup): ScoredExtendedWindow {
  return [...g.windows].sort((a, b) => b.score - a.score || a.payload.windowIndex - b.payload.windowIndex)[0];
}

/**
 * The page get_claude_code_changelog returns for the first item of the version's best window, from the read side's own page plan.
 * WHY CC_DOCS_RESPONSE_CHAR_LIMIT and not the search's charLimit: the ready call carries no limit, so the read side pages at its default.
 * WHY allBlocks and the ETag of THIS search: the page budget depends on the header length, which holds the coverage sentence over every README block and the ETag.
 */
function readPageOf(g: VersionGroup, input: ExtendedSearchAssembleInput): number {
  const best = bestWindow(g);
  const { scope, badges } = input;
  const layout = layoutExtended([g.block], scope.allBlocks, scope.readmeEtag, badges, CC_DOCS_RESPONSE_CHAR_LIMIT);
  const page = layout.itemPage[best.payload.firstItem];
  if (page === undefined) {
    throw internal(`the first item ${best.payload.firstItem} of ${best.payload.label} of ${g.block.version} is outside its ${layout.kept.length} kept items.`);
  }
  return page;
}

/** The ready read call of a version. WHY the badges ride on it only when given: the page number belongs to the filtered item list, so the read must filter the same way. */
function readCall(version: string, badges: ExtendedBadge[] | undefined, page: number): string {
  const parts = [`"version": ${JSON.stringify(version)}`, '"source": "extended"'];
  if (badges !== undefined) {
    parts.push(`"badges": ${JSON.stringify(badges)}`);
  }
  parts.push(`"page": ${page}`);
  return `get_claude_code_changelog {${parts.join(', ')}}`;
}

/** The ready call that searches the versions older than a default scope that stopped early. WHY toVersion: the range bounds are inclusive and toVersion is the newer bound, so it reaches every version from nextOlder down. */
function olderSearchCall(input: ExtendedSearchAssembleInput, nextOlder: string): string {
  const parts = [`"query": ${JSON.stringify(input.query)}`, '"source": "extended"', `"toVersion": ${JSON.stringify(nextOlder)}`];
  if (input.badges !== undefined) {
    parts.push(`"badges": ${JSON.stringify(input.badges)}`);
  }
  return `search_claude_code_changelog {${parts.join(', ')}}`;
}

/** The read side header texts, then the scope line, and for a default scope that stopped early why and the ready call for the older versions. */
function headChunk(input: ExtendedSearchAssembleInput): string {
  const { scope, badges } = input;
  if (scope.searched.length === 0) {
    throw internal('no version was searched, yet a pool was scored.');
  }
  const newest = scope.searched[0].version;
  const oldest = scope.searched[scope.searched.length - 1].version;
  const span = newest === oldest ? `version ${newest}` : `versions ${newest} to ${oldest}`;
  const lines = [
    EXTENDED_SOURCE_LINE,
    EXTENDED_LEGEND_LINE,
    `Searched ${span} (${scope.searched.length} of ${scope.allBlocks.length} versions in the extended changelog)${badges === undefined ? '' : `; badges ${badges.join(', ')}`}.`,
  ];
  // WHY the revision line: each ready read call's page is valid for this README revision, which the tool description promises the header names.
  if (scope.readmeEtag !== null) {
    lines.push(extendedRevisionLine(scope.readmeEtag));
  }
  if (scope.stoppedBy !== null) {
    if (scope.nextOlder === null) {
      throw internal('the default scope stopped early but names no older version.');
    }
    const why =
      scope.stoppedBy === 'count'
        ? `the default scope is the newest ${CC_CHANGELOG_SEARCH_DEFAULT_LATEST} versions`
        : `adding ${scope.nextOlder} would have pushed the scoring pool over its cap (${WIDE_RECALL_CONFIG.MAX_CANDIDATES} windows or ${PASS2_PAYLOAD_CAP_BYTES / (1024 * 1024)} MiB)`;
    lines.push(`Older versions were not searched: ${why}. Search ${scope.nextOlder} and older with ${olderSearchCall(input, scope.nextOlder)} (add fromVersion to narrow the range).`);
  }
  return lines.join('\n');
}

/**
 * The block of a version shown by some of its selected windows. WHY whole windows only: a window is the unit Jev scored, and a
 * text cut mid-window would show something Jev never saw.
 */
function partialBlock(g: VersionGroup, shown: ScoredExtendedWindow[], note: string): string {
  const count = shown[0].payload.windowCount;
  const lines = [
    `## ${g.block.version} (completeness ${g.block.completeness})${note} [partly shown: windows ${shown.map(w => w.payload.windowIndex).join(', ')} of ${count}; the call listed below reads the whole version]`,
  ];
  for (const w of shown) {
    lines.push('', `### ${w.payload.label} (score ${w.score.toFixed(3)})`, w.payload.text);
  }
  return lines.join('\n');
}

const yesNo = (flag: boolean): string => (flag ? 'yes' : 'no');

/**
 * Pure assembly: grouping, the maxResults cut over VERSIONS, then a budgeted fill with the budget logic of the official assembler:
 * the output is explicit chunks joined by SEPARATOR, a chunk costs its length plus the separator, and budget = limit - fixed
 * parts (head, counts at worst-case widths, the listing of ALL selected versions) = what whole item windows may use, best score
 * first. A version none of whose windows fits is only listed; every selected version is listed with its ready read call.
 */
export function assembleExtendedChangelogSearch(
  input: ExtendedSearchAssembleInput,
  opts: { charLimit?: number } = {},
): string {
  const charLimit = opts.charLimit ?? CC_DOCS_RESPONSE_CHAR_LIMIT;
  const cost = (chunk: string): number => chunk.length + SEPARATOR.length;
  const matched = groupByVersion(input);
  const survivors = matched.slice(0, input.maxResults);
  if (survivors.length > JEV_CONFIG.MAX_RESULTS) {
    throw internal(`${survivors.length} versions survived the cut, above the selection cap ${JEV_CONFIG.MAX_RESULTS}.`);
  }
  const noStrongNote = input.jev.noStrongMatch ? NO_STRONG_NOTE : '';
  const head = headChunk(input);
  const listing = [
    LISTING_HEADER,
    ...survivors.map(g => `- ${g.block.version} (completeness ${g.block.completeness}) | score ${g.score.toFixed(3)} | ${readCall(g.block.version, input.badges, readPageOf(g, input))}`),
  ].join('\n');
  const countsChunk = (shownCount: number, matchedCount: number): string =>
    [
      `Versions searched: ${input.scope.searched.length}. Windows scored: ${input.scored.length}, selected by Jev: ${input.jev.selected.length}. Versions matched: ${matchedCount}, selected: ${survivors.length} (maxResults ${input.maxResults}), shown with windows: ${shownCount}, all listed below. Weak match: ${yesNo(input.jev.weakMatch)}. No strong match: ${yesNo(input.jev.noStrongMatch)}.`,
      input.usage,
    ].join('\n');

  // Worst-case widths: the shown count at the number of selected versions, matched at the number of selected windows.
  const worst = countsChunk(survivors.length, input.jev.selected.length);
  // The listing is the last chunk, so its separator is given back: join() places one fewer separator than there are chunks.
  const fixedCost = cost(head) + cost(worst) + cost(listing) - SEPARATOR.length;
  if (fixedCost > charLimit) {
    throw new AppError({
      type: ErrorType.INVALID_INPUT,
      message: `Claude Code extended changelog search: the fixed parts (${fixedCost} characters, the listing of the selected versions included) exceed the ${charLimit} limit; lower maxResults.`,
      suggestions: ['Lower maxResults.'],
    });
  }
  let remaining = charLimit - fixedCost;

  // Best group first; inside a group the best window first (ties: lower windowIndex). A window that does not fit is skipped and
  // the next one tried; the heading grows with the window list, so fit is re-checked on the final block text.
  const partials: string[] = [];
  for (const g of survivors) {
    const order = [...g.windows].sort((a, b) => b.score - a.score || a.payload.windowIndex - b.payload.windowIndex);
    let chosen: ScoredExtendedWindow[] = [];
    let chosenBlock = '';
    for (const w of order) {
      const trial = [...chosen, w].sort((a, b) => a.payload.windowIndex - b.payload.windowIndex);
      const block = partialBlock(g, trial, noStrongNote);
      if (cost(block) <= remaining) {
        chosen = trial;
        chosenBlock = block;
      }
    }
    if (chosen.length > 0) {
      remaining -= cost(chosenBlock);
      partials.push(chosenBlock);
    }
  }
  const output = [head, countsChunk(partials.length, matched.length), ...partials, listing].join(SEPARATOR);
  // Unreachable backstop for valid input (the gate above bounds fixed + listing, the fill bounds the rest): it fires only if cost accounting is wrong.
  if (output.length > charLimit) {
    throw internal(`the assembled response is ${output.length} characters, above the ${charLimit} limit.`);
  }
  return output;
}
