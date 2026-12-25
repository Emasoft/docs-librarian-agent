/**
 * TRDD-FG8GXGEF Part 3c — the SHORT inline answer of search_claude_code_docs (the full text goes to the report file, see
 * cc-docs-report.ts). Pure: no network, no clock, no disk. The old assembler (budget fill, context leads, partial windows,
 * moved-page lines) is gone: the inline output no longer carries section text, except the best window of the rank-1 section.
 *
 * Output shape:
 *   Claude Code docs search: "<query>"
 *   Best match: strong | weak | none (best score 0.820)
 *   Report: <absolute path>  (grep it; full section text, code intact)
 *   1. <page title> > <heading path> | <sectionId> | 0.820 | report lines 40-75 (best window 52-70)
 *   ...
 *   [changelog pointer line]
 *
 *   Best-scoring part of #1 (window 2/3; the answer may be elsewhere in the section, see report lines 40-75):
 *   <the window text, verbatim>
 *
 *   Jev: <usage>
 */

import { AppError, ErrorType } from '../../types/error.js';
import {
  CC_DOCS_MAX_ENCODED_QUERY_CHARS,
  CC_DOCS_RESPONSE_CHAR_LIMIT,
  CC_DOCS_SEARCH_HEADER_PREFIX,
  JEV_CONFIG,
} from '../../utils/constants.js';
import { windowText, type RecalledSection } from './cc-docs-recall.js';
import type { SectionRanges } from './cc-docs-report.js';

/** The first line of the response. */
export function ccDocsSearchHeader(query: string): string {
  return `${CC_DOCS_SEARCH_HEADER_PREFIX}${JSON.stringify(query)}`;
}

/**
 * Preflight for the query, run before any network work. The query is rendered once, in the header, as its JSON
 * encoding (escaped characters cost 2, other control characters 6), so the encoded length is what is bounded, never
 * query.length.
 */
export function assertCcDocsQueryFits(query: string): void {
  // WHY first: a blank query (empty or whitespace only) has nothing to rank, yet the schema's min(1) lets "   " through and it
  // would otherwise spend a paid Jev pass on no content.
  if (query.trim() === '') {
    throw new AppError({
      type: ErrorType.INVALID_INPUT,
      message: 'Claude Code docs search: the query is blank (empty or whitespace only).',
      suggestions: ['Pass a query with non-whitespace text.'],
    });
  }
  // TRDD-WXJTXCAY Q9 (answered: cap about 2,000): CC_DOCS_MAX_ENCODED_QUERY_CHARS is min(cost cap, response ceiling), always
  // the cost cap today; it is the one number enforced here and printed by CC_DOCS_QUERY_TEXT, so the description never
  // advertises a limit that is not enforced.
  const encoded = JSON.stringify(query).length;
  if (encoded > CC_DOCS_MAX_ENCODED_QUERY_CHARS) {
    throw new AppError({
      type: ErrorType.INVALID_INPUT,
      message: `Claude Code docs search: the query is ${encoded} characters once JSON-encoded (escaped characters count twice, other control characters six times), above the ${CC_DOCS_MAX_ENCODED_QUERY_CHARS} limit.`,
      suggestions: ['Shorten the query.'],
    });
  }
}

/**
 * The changelog pointer line. WHY it names search_claude_code_changelog and get_claude_code_changelog and not a whole-page
 * read: the direct read refuses the 1.1 MB changelog without a sectionId. The line is part of the worst-case fixed cost behind
 * CC_DOCS_QUERY_RESERVE_CHARS, which was measured with a length of at most 217 characters at score width 5, URL 44: do not
 * lengthen it.
 */
export function ccDocsChangelogPointer(url: string, score: number): string {
  return `Changelog: ${url} matched in pass 1 (score ${score.toFixed(3)}). Search versions with search_claude_code_changelog {"query": "...", "latest": N}; read with get_claude_code_changelog.`;
}

export type BestMatchBand = 'strong' | 'weak' | 'none';

/**
 * The score band of the best section. WHY a band and not a claim: a Jev score says how well a section matches the query, not
 * that the docs answer it. The two thresholds are JEV_CONFIG constants so a later measurement can move them.
 */
export function bestMatchBand(score: number): BestMatchBand {
  if (score >= JEV_CONFIG.WEAK_MATCH) {
    return 'strong';
  }
  return score >= JEV_CONFIG.NO_STRONG_MATCH ? 'weak' : 'none';
}

/** `Best match: strong (best score 0.820)`, shared by the inline output and the report. */
export function bestMatchLine(score: number): string {
  return `Best match: ${bestMatchBand(score)} (best score ${score.toFixed(3)})`;
}

export interface InlineListedSection {
  recalled: RecalledSection;
  ranges: SectionRanges;
}

export interface InlineInput {
  query: string;
  bestScore: number;
  reportPath: string;
  /** The sections to list, global score order, at least one. */
  listed: InlineListedSection[];
  changelogPointer: string | null;
  usage: string;
}

/** The inline answer. Throws on an empty list (the caller always reports at least the top section). */
export function assembleInlineOutput(input: InlineInput): string {
  if (input.listed.length === 0) {
    throw new AppError({ type: ErrorType.UNKNOWN, message: 'Claude Code docs search: internal invariant: no section to list.' });
  }
  const lines = [
    ccDocsSearchHeader(input.query),
    bestMatchLine(input.bestScore),
    `Report: ${input.reportPath}  (grep it; full section text, code intact)`,
    ...input.listed.map(({ recalled, ranges }, i) => {
      const { section } = recalled;
      const where = [section.pageTitle, ...section.headingPath].join(' > ');
      return `${i + 1}. ${where} | ${section.id} | ${recalled.score.toFixed(3)} | report lines ${ranges.block.start}-${ranges.block.end} (best window ${ranges.bestWindow.start}-${ranges.bestWindow.end})`;
    }),
  ];
  if (input.changelogPointer !== null) {
    lines.push(input.changelogPointer);
  }
  const top = input.listed[0];
  // WHY the label: the window is only the best-scoring part of the section, so the reader must not take it for the whole
  // answer. Its size is bounded: a window is one Jev row, at most DEFAULT_ROW_CAP_BYTES (12 KB) after the page row fields
  // (enforced by buildPageUnitWindows), so the inline output stays far below CC_DOCS_RESPONSE_CHAR_LIMIT.
  const output = [
    lines.join('\n'),
    `Best-scoring part of #1 (${top.recalled.bestWindow.label}; the answer may be elsewhere in the section, see report lines ${top.ranges.block.start}-${top.ranges.block.end}):\n${windowText(top.recalled, top.recalled.bestWindow)}`,
    input.usage,
  ].join('\n\n');
  // Unreachable backstop (query <= 2,000 characters, at most 20 listing lines, one 12 KB window): fires only if a bound above is wrong.
  if (output.length > CC_DOCS_RESPONSE_CHAR_LIMIT) {
    throw new AppError({
      type: ErrorType.UNKNOWN,
      message: `Claude Code docs search: internal invariant: the inline output is ${output.length} characters, above the ${CC_DOCS_RESPONSE_CHAR_LIMIT} limit.`,
    });
  }
  return output;
}
