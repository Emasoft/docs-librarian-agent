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
  /** First non-empty line after the version line, kept as text (no date parsing, no date filter yet). */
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

const MODE_SUGGESTION = 'Use exactly one mode: {"latest": N}, {"version": "X.Y.Z"}, or {"fromVersion": "X.Y.Z", "toVersion": "X.Y.Z"} (either bound may be omitted).';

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
  if (modes === 0) {
    throw invalidInput('No mode given: pass latest, version, or fromVersion/toVersion.', [MODE_SUGGESTION]);
  }
  if (modes > 1) {
    throw invalidInput('More than one mode given: latest, version and fromVersion/toVersion are mutually exclusive.', [MODE_SUGGESTION]);
  }
  if (latest !== undefined && (!Number.isInteger(latest) || latest < 1 || latest > JEV_CONFIG.MAX_RESULTS)) {
    throw invalidInput(`latest must be an integer from 1 to ${JEV_CONFIG.MAX_RESULTS}.`, [MODE_SUGGESTION]);
  }
  assertVersionArgs({ version, fromVersion, toVersion });
}

/** WHY exported: search_claude_code_changelog selects its blocks with the same rules (an empty request selects every block). */
export function select(blocks: ChangelogBlock[], request: ChangelogRequest): ChangelogBlock[] {
  const { latest, version, fromVersion, toVersion } = request;
  const pageSpan = `The page lists versions ${blocks[0].version} (newest) to ${blocks[blocks.length - 1].version} (oldest).`;

  if (latest !== undefined) {
    return blocks.slice(0, latest);
  }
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
    return [found];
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
  return matched;
}

function renderHeader(returned: ChangelogBlock[], total: number, newestOnPage: string): string {
  return `Claude Code changelog: versions ${returned[0].version} to ${returned[returned.length - 1].version}, ${returned.length} of ${total} versions on the page (newest ${newestOnPage}).`;
}

function renderNotShown(remaining: ChangelogBlock[]): string {
  const newestRemaining = remaining[0].version;
  const oldestRemaining = remaining[remaining.length - 1].version;
  return `Not shown (size limit): ${remaining.length} versions, ${newestRemaining} to ${oldestRemaining}. Read them with get_claude_code_changelog {"fromVersion": "${oldestRemaining}", "toVersion": "${newestRemaining}"}.`;
}

/** Blocks newest first under the character budget; the header and the not-shown line count against it. */
function render(selected: ChangelogBlock[], total: number, newestOnPage: string, charLimit: number): string {
  const build = (k: number): string => {
    const returned = selected.slice(0, k);
    const parts = [renderHeader(returned, total, newestOnPage), ...returned.map(b => b.text)];
    let out = parts.join('\n\n');
    if (k < selected.length) {
      out += `\n\n${renderNotShown(selected.slice(k))}`;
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
  const reserve = selected.length > 1 ? renderNotShown(selected.slice(1)).length + 2 : 0;
  let used = renderHeader(selected, total, newestOnPage).length + reserve;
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
  return render(selected, blocks.length, blocks[0].version, charLimit);
}
