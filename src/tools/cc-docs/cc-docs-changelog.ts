/**
 * TRDD-WVPL9C17 increment 1 — get_claude_code_changelog, a deterministic reader.
 *
 * No Jev, no cost, no cache: the live changelog page is fetched and stripped through the same path as the direct read
 * (fetchResolvedCcDocPage), split into version blocks, and only the requested blocks are returned verbatim
 * (user directive 5: "make it to return only the requested versions changelog.").
 *
 * The whole page is validated on every call (zero blocks, duplicate version, versions not strictly descending are
 * errors): `latest` takes the first N blocks, so a wrong order would make it silently wrong.
 */

import { AppError, ErrorType } from '../../types/error.js';
import { CC_DOCS_CHANGELOG_URL, CC_DOCS_RESPONSE_CHAR_LIMIT, JEV_CONFIG } from '../../utils/constants.js';
import { fetchResolvedCcDocPage, type CcDocsReadOptions } from './cc-docs-direct-read.js';
import { validateCcDocsUrl } from './live-index.js';

export interface ChangelogBlock {
  version: string;
  major: number;
  minor: number;
  patch: number;
  /** First non-empty line after the version line, kept as text; parsed only when a date filter is given (see blockDate). */
  dateLine: string;
  /** From the version line up to the next version line, trailing whitespace removed. */
  text: string;
}

export interface SplitChangelog {
  intro: string;
  blocks: ChangelogBlock[];
}

export interface ChangelogRequest {
  latest?: number;
  version?: string;
  fromVersion?: string;
  toVersion?: string;
  /** YYYY-MM-DD, inclusive; release dates as printed on the page, compared as calendar dates. */
  fromDate?: string;
  toDate?: string;
}

export type ChangelogReadOptions = CcDocsReadOptions & { charLimit?: number };

// WHY the line must be exactly **X.Y.Z**: lines such as **16 improvements** or **Added** sit INSIDE blocks.
const VERSION_LINE = /^\*\*(\d+)\.(\d+)\.(\d+)\*\*$/gm;
// Loose twin of VERSION_LINE (tolerates surrounding whitespace and a trailing CR); used only to detect version lines the strict one misses.
const LOOSE_VERSION_LINE = /^\s*\*\*\s*\d+\.\d+\.\d+\s*\*\*\s*$/gm;
const VERSION_ARG = /^\d+\.\d+\.\d+$/;
// A partial range bound; anchored, so "2", "2.1." and "2.1.x" never match.
const PARTIAL_ARG = /^\d+\.\d+$/;

export function compareBlocks(a: Pick<ChangelogBlock, 'major' | 'minor' | 'patch'>, b: Pick<ChangelogBlock, 'major' | 'minor' | 'patch'>): number {
  return a.major - b.major || a.minor - b.minor || a.patch - b.patch;
}

function parseVersion(version: string): Pick<ChangelogBlock, 'major' | 'minor' | 'patch'> {
  const [major, minor, patch] = version.split('.').map(Number);
  return { major, minor, patch };
}

/** patch null = a partial X.Y range bound, which covers every X.Y.z (card decision E2). */
interface VersionBound {
  major: number;
  minor: number;
  patch: number | null;
}

function parseBound(value: string): VersionBound {
  const parts = value.split('.').map(Number);
  return { major: parts[0], minor: parts[1], patch: parts.length === 3 ? parts[2] : null };
}

/** The lowest version a from-bound admits: X.Y.0 for a partial X.Y. */
function fromEdge(from: VersionBound): Pick<ChangelogBlock, 'major' | 'minor' | 'patch'> {
  return { major: from.major, minor: from.minor, patch: from.patch ?? 0 };
}

// WHY (major, minor) only for a partial to-bound: "2.1" must admit 2.1.0 up to the last 2.1.z, whatever z is on the page.
function isAboveTo(version: Pick<ChangelogBlock, 'major' | 'minor' | 'patch'>, to: VersionBound): boolean {
  if (to.patch === null) {
    return version.major - to.major > 0 || (version.major === to.major && version.minor > to.minor);
  }
  return compareBlocks(version, { major: to.major, minor: to.minor, patch: to.patch }) > 0;
}


const DATE_ARG = /^(\d{4})-(\d{2})-(\d{2})$/;
// The page prints "October 27, 2026"; full English month names, as measured on all 432 blocks.
const PAGE_DATE_LINE = /^([A-Za-z]+) (\d{1,2}), (\d{4})$/;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/**
 * YYYYMMDD as an integer for a real calendar date, null otherwise.
 * WHY integers and no Date object: new Date() works in UTC or local time and can shift a calendar date by a day; a date
 * here is only a label, so two integers compare exactly.
 */
function toYmd(year: number, month: number, day: number): number | null {
  if (month < 1 || month > 12 || day < 1) {
    return null;
  }
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const daysInMonth = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
  return day > daysInMonth ? null : year * 10000 + month * 100 + day;
}

function parseDateArg(name: string, value: string): number {
  const m = DATE_ARG.exec(value);
  const parsed = m === null ? null : toYmd(Number(m[1]), Number(m[2]), Number(m[3]));
  if (parsed === null) {
    throw invalidInput(`${name} "${value}" is not a date: use YYYY-MM-DD with a real calendar date, e.g. 2026-10-27.`, ['Both date bounds are inclusive and use the YYYY-MM-DD form; 2026-02-30 and 26-10-01 are rejected.']);
  }
  return parsed;
}

/** Validates fromDate and toDate before any fetch (also used by the changelog search). */
export function assertDateArgs(request: Pick<ChangelogRequest, 'fromDate' | 'toDate'>): void {
  const from = request.fromDate === undefined ? undefined : parseDateArg('fromDate', request.fromDate);
  const to = request.toDate === undefined ? undefined : parseDateArg('toDate', request.toDate);
  if (from !== undefined && to !== undefined && from > to) {
    throw invalidInput('fromDate must be <= toDate.', ['Swap the two bounds; both are inclusive and the earlier date goes in fromDate.']);
  }
}

/** A date bound is a scope on its own in both changelog tools. */
export function hasDateBound(request: Pick<ChangelogRequest, 'fromDate' | 'toDate'>): boolean {
  return request.fromDate !== undefined || request.toDate !== undefined;
}

/** "dates 2026-10-01 to latest": the one wording of the active date filter in headers and scope sentences. */
export function datesClause(request: Pick<ChangelogRequest, 'fromDate' | 'toDate'>): string {
  return `dates ${request.fromDate ?? 'earliest'} to ${request.toDate ?? 'latest'}`;
}

/**
 * The release date of a block as YYYYMMDD. WHY lazy (called only when a date filter is given, and only on versions in
 * scope): parsing every date in splitChangelog would let one odd date line on the page break every call, including the
 * ones that never ask for a date.
 */
function blockDate(block: ChangelogBlock): number {
  const m = PAGE_DATE_LINE.exec(block.dateLine.trim());
  const month = m === null ? -1 : MONTHS.indexOf(m[1]);
  const parsed = m === null || month < 0 ? null : toYmd(Number(m[3]), month + 1, Number(m[2]));
  if (parsed === null) {
    throw new AppError({
      type: ErrorType.PARSE_ERROR,
      message: `Version ${block.version} on the Claude Code changelog page has a date line that is not "Month D, YYYY": ${JSON.stringify(block.dateLine)}; the date filter cannot place it.`,
      suggestions: ['The page format may have changed; report it. Without fromDate and toDate the page still reads. The full page is at https://code.claude.com/docs/en/changelog.'],
    });
  }
  return parsed;
}

function inDates(block: ChangelogBlock, request: Pick<ChangelogRequest, 'fromDate' | 'toDate'>): boolean {
  const date = blockDate(block);
  return (request.fromDate === undefined || date >= parseDateArg('fromDate', request.fromDate)) && (request.toDate === undefined || date <= parseDateArg('toDate', request.toDate));
}

export function splitChangelog(text: string): SplitChangelog {
  const starts = [...text.matchAll(VERSION_LINE)].map(m => ({
    index: m.index,
    version: `${m[1]}.${m[2]}.${m[3]}`,
    major: Number(m[1]),
    minor: Number(m[2]),
    patch: Number(m[3]),
  }));
  // WHY: a version line the strict pattern misses (trailing spaces, a CR from CRLF, indentation) would otherwise be glued
  // onto the previous block and returned under the wrong version with no error. Every loose match must be a strict one.
  const strictIndexes = new Set(starts.map(s => s.index));
  const looseLines = [...text.matchAll(LOOSE_VERSION_LINE)];
  if (looseLines.length !== starts.length) {
    const odd = looseLines.find(m => !strictIndexes.has(m.index + m[0].search(/\S/)));
    throw new AppError({
      type: ErrorType.PARSE_ERROR,
      message: `The Claude Code changelog page has a version line that does not match **X.Y.Z** exactly: ${JSON.stringify(odd === undefined ? '' : odd[0].trim())}; the version line format changed.`,
      suggestions: ['The page format may have changed; report it. The full page is at https://code.claude.com/docs/en/changelog.'],
    });
  }
  if (starts.length === 0) {
    throw new AppError({
      type: ErrorType.PARSE_ERROR,
      message: 'The Claude Code changelog page has no version blocks (no line of the form **X.Y.Z**); the page format may have changed.',
      suggestions: ['The page format may have changed; report it. The full page is at https://code.claude.com/docs/en/changelog.'],
    });
  }
  const blocks: ChangelogBlock[] = starts.map((s, i) => {
    const blockText = text.slice(s.index, i + 1 < starts.length ? starts[i + 1].index : text.length).trimEnd();
    const dateLine = blockText.split('\n').slice(1).find(line => line.trim() !== '') ?? '';
    return { version: s.version, major: s.major, minor: s.minor, patch: s.patch, dateLine, text: blockText };
  });
  const seen = new Set<string>();
  for (let i = 0; i < blocks.length; i++) {
    if (seen.has(blocks[i].version)) {
      throw new AppError({
        type: ErrorType.PARSE_ERROR,
        message: `The Claude Code changelog page lists version ${blocks[i].version} more than once; the page format may have changed.`,
      });
    }
    seen.add(blocks[i].version);
    if (i > 0 && compareBlocks(blocks[i - 1], blocks[i]) <= 0) {
      throw new AppError({
        type: ErrorType.PARSE_ERROR,
        message: `The Claude Code changelog page is not in strictly descending version order: ${blocks[i - 1].version} is followed by ${blocks[i].version}.`,
      });
    }
  }
  return { intro: text.slice(0, starts[0].index), blocks };
}

const MODE_SUGGESTION = 'Use exactly one mode: {"latest": N}, {"version": "X.Y.Z"}, or {"fromVersion": "X.Y.Z", "toVersion": "X.Y.Z"} (either bound may be omitted); {"fromDate": "YYYY-MM-DD", "toDate": "YYYY-MM-DD"} stands alone or narrows any one mode.';

export function invalidInput(message: string, suggestions: string[]): AppError {
  return new AppError({ type: ErrorType.INVALID_INPUT, message, suggestions });
}

function assertVersionArg(name: string, value: string): void {
  if (VERSION_ARG.test(value)) {
    return;
  }
  if (name === 'version') {
    if (PARTIAL_ARG.test(value)) {
      // WHY a dedicated message: a caller who passes "2.1" as version almost always wants the whole 2.1.x series, which is a range.
      throw invalidInput(`version must be an exact X.Y.Z version; for every ${value}.x pass {"fromVersion": "${value}", "toVersion": "${value}"}.`, [
        `Pass {"fromVersion": "${value}", "toVersion": "${value}"} for every ${value}.x, or {"latest": N} for the newest versions.`,
      ]);
    }
    throw invalidInput(`version "${value}" is not a version: use an exact X.Y.Z version, e.g. 2.1.311.`, ['Pass {"latest": N} for the newest versions, or a fromVersion/toVersion range.']);
  }
  if (!PARTIAL_ARG.test(value)) {
    throw invalidInput(`${name} "${value}" is not a version: use X.Y.Z or X.Y, e.g. 2.1.311 or 2.1.`, ['A partial X.Y covers every X.Y.z; "2", "2.1." and "2.1.x" are not accepted.']);
  }
}

/** The shared X.Y.Z checks of version, fromVersion and toVersion (also used by the changelog search). */
/** The shared X.Y.Z / X.Y checks of version, fromVersion and toVersion (also used by the changelog search). */
export function assertVersionArgs(request: Pick<ChangelogRequest, 'version' | 'fromVersion' | 'toVersion'>): void {
  const { version, fromVersion, toVersion } = request;
  if (version !== undefined) {
    assertVersionArg('version', version);
  }
  if (fromVersion !== undefined) {
    assertVersionArg('fromVersion', fromVersion);
  }
  if (toVersion !== undefined) {
    assertVersionArg('toVersion', toVersion);
  }
  // WHY the lowest version of the from-edge against the highest of the to-edge: "2.1.5" to "2.1" and "2.1" to "2.1.5" are
  // valid ranges, while "2.2" to "2.1.5" is empty by construction.
  if (fromVersion !== undefined && toVersion !== undefined && isAboveTo(fromEdge(parseBound(fromVersion)), parseBound(toVersion))) {
    throw invalidInput('fromVersion must be <= toVersion.', ['Swap the two bounds; both are inclusive and the older version goes in fromVersion.']);
  }
}

// WHY separate from select(): request errors are raised before the 1.1 MB page is fetched.
function validateRequest(request: ChangelogRequest): void {
  const { latest, version, fromVersion, toVersion } = request;
  const range = fromVersion !== undefined || toVersion !== undefined;
  const modes = [latest !== undefined, version !== undefined, range].filter(Boolean).length;
  // WHY dates satisfy "no mode": a date bound is a scope on its own (all versions released in the dates); with a mode it is an AND.
  if (modes === 0 && !hasDateBound(request)) {
    throw invalidInput('No mode given: pass latest, version, fromVersion/toVersion, or fromDate/toDate.', [MODE_SUGGESTION]);
  }
  if (modes > 1) {
    throw invalidInput('More than one mode given: latest, version and fromVersion/toVersion are mutually exclusive.', [MODE_SUGGESTION]);
  }
  if (latest !== undefined && (!Number.isInteger(latest) || latest < 1 || latest > JEV_CONFIG.MAX_RESULTS)) {
    throw invalidInput(`latest must be an integer from 1 to ${JEV_CONFIG.MAX_RESULTS}.`, [MODE_SUGGESTION]);
  }
  assertVersionArgs({ version, fromVersion, toVersion });
  assertDateArgs(request);
}

/** WHY exported: search_claude_code_changelog selects its blocks with the same rules (an empty request selects every block). */
export function select(blocks: ChangelogBlock[], request: ChangelogRequest): ChangelogBlock[] {
  const { latest, version, fromVersion, toVersion } = request;
  const dated = hasDateBound(request);
  const pageSpan = `The page lists versions ${blocks[0].version} (newest) to ${blocks[blocks.length - 1].version} (oldest).`;
  // The empty-result error of a date filter: the page's own date lines (as printed) show the caller where the data is.
  const noDates = (within: string): AppError =>
    new AppError({
      type: ErrorType.NOT_FOUND,
      message: `No version${within} on the Claude Code changelog page was released in ${datesClause(request)}. The page's releases run from ${blocks[blocks.length - 1].dateLine} (${blocks[blocks.length - 1].version}) to ${blocks[0].dateLine} (${blocks[0].version}).`,
      suggestions: ['Widen fromDate/toDate, or drop them; both are inclusive YYYY-MM-DD dates.'],
    });

  if (version !== undefined) {
    const wanted = parseVersion(version);
    const found = blocks.find(b => compareBlocks(b, wanted) === 0);
    if (found === undefined) {
      throw new AppError({
        type: ErrorType.NOT_FOUND,
        message: `Version ${version} is not on the Claude Code changelog page. ${pageSpan}`,
        suggestions: ['Pass {"latest": N} to cover the newest versions.'],
      });
    }
    if (dated && !inDates(found, request)) {
      throw noDates(` ${version}`);
    }
    return [found];
  }
  if (latest !== undefined) {
    if (!dated) {
      return blocks.slice(0, latest);
    }
    // WHY the dates are applied before the cut: "latest 3 with toDate 2026-01-01" means the three newest versions released
    // by then; cutting first would almost always leave nothing. Stops at N hits, so older date lines are never parsed.
    const hits: ChangelogBlock[] = [];
    for (const b of blocks) {
      if (inDates(b, request)) {
        hits.push(b);
        if (hits.length === latest) {
          break;
        }
      }
    }
    if (hits.length === 0) {
      throw noDates('');
    }
    return hits;
  }
  const from = fromVersion === undefined ? undefined : fromEdge(parseBound(fromVersion));
  const to = toVersion === undefined ? undefined : parseBound(toVersion);
  const matched = blocks.filter(b => (from === undefined || compareBlocks(b, from) >= 0) && (to === undefined || !isAboveTo(b, to)));
  if (matched.length === 0) {
    const partialNote = [fromVersion, toVersion].some(bound => bound !== undefined && PARTIAL_ARG.test(bound)) ? ' (a partial X.Y covers every X.Y.z)' : '';
    throw new AppError({
      type: ErrorType.NOT_FOUND,
      message: `No version on the Claude Code changelog page is in the range ${fromVersion ?? 'oldest'} to ${toVersion ?? 'newest'}${partialNote}. ${pageSpan}`,
      suggestions: ['Pass {"latest": N} to cover the newest versions.'],
    });
  }
  if (!dated) {
    return matched;
  }
  const inScope = matched.filter(b => inDates(b, request));
  if (inScope.length === 0) {
    throw noDates(fromVersion !== undefined || toVersion !== undefined ? ' in the selected version range' : '');
  }
  return inScope;
}

function renderHeader(returned: ChangelogBlock[], total: number, newestOnPage: string, request: ChangelogRequest): string {
  const base = `Claude Code changelog: versions ${returned[0].version} to ${returned[returned.length - 1].version}, ${returned.length} of ${total} versions on the page (newest ${newestOnPage})`;
  return hasDateBound(request) ? `${base}; ${datesClause(request)}.` : `${base}.`;
}

function renderNotShown(remaining: ChangelogBlock[], request: ChangelogRequest): string {
  const newestRemaining = remaining[0].version;
  const oldestRemaining = remaining[remaining.length - 1].version;
  // WHY the dates ride in the suggested call: without them the call would return the unfiltered versions of that span.
  const dateArgs = [request.fromDate === undefined ? '' : `, "fromDate": "${request.fromDate}"`, request.toDate === undefined ? '' : `, "toDate": "${request.toDate}"`].join('');
  return `Not shown (size limit): ${remaining.length} versions, ${newestRemaining} to ${oldestRemaining}. Read them with get_claude_code_changelog {"fromVersion": "${oldestRemaining}", "toVersion": "${newestRemaining}"${dateArgs}}.`;
}

/** Blocks newest first under the character budget; the header and the not-shown line count against it. */
function render(selected: ChangelogBlock[], total: number, newestOnPage: string, charLimit: number, request: ChangelogRequest): string {
  const build = (k: number): string => {
    const returned = selected.slice(0, k);
    const parts = [renderHeader(returned, total, newestOnPage, request), ...returned.map(b => b.text)];
    let out = parts.join('\n\n');
    if (k < selected.length) {
      out += `\n\n${renderNotShown(selected.slice(k), request)}`;
    }
    return out;
  };
  // Fast path: everything fits and no not-shown line is needed.
  let k = selected.length;
  if (build(k).length <= charLimit) {
    return build(k);
  }
  // WHY a reserve first: the not-shown line is part of the budget, so the worst-case one (all but the first block
  // remaining) is charged before blocks are added; the exact re-check below absorbs a version string one digit longer.
  const reserve = selected.length > 1 ? renderNotShown(selected.slice(1), request).length + 2 : 0;
  let used = renderHeader(selected, total, newestOnPage, request).length + reserve;
  k = 0;
  while (k < selected.length && used + 2 + selected[k].text.length <= charLimit) {
    used += 2 + selected[k].text.length;
    k++;
  }
  while (k >= 1 && build(k).length > charLimit) {
    k--;
  }
  if (k === 0) {
    throw new AppError({
      type: ErrorType.INVALID_INPUT,
      message: `The newest selected version (${selected[0].version}) block, together with the header and the not-shown line, does not fit the ${charLimit.toLocaleString('en-US')}-character response limit; a block is never truncated.`,
      suggestions: ['Request a different version; the block is larger than one response can carry.'],
    });
  }
  return build(k);
}

export async function readClaudeCodeChangelog(request: ChangelogRequest, options: ChangelogReadOptions = {}): Promise<string> {
  validateRequest(request);
  const canonical = validateCcDocsUrl(CC_DOCS_CHANGELOG_URL);
  const { charLimit = CC_DOCS_RESPONSE_CHAR_LIMIT, ...readOptions } = options;
  const resolved = await fetchResolvedCcDocPage(canonical, readOptions);
  const { blocks } = splitChangelog(resolved.text);
  const selected = select(blocks, request);
  return render(selected, blocks.length, blocks[0].version, charLimit, request);
}
