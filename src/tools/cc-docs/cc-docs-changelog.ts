/**
 * TRDD-WVPL9C17 increment 1 — get_claude_code_changelog, a deterministic reader.
 *
 * No Jev, no cost: the live changelog page is fetched and stripped through the same path as the direct read
 * (fetchChangelogPage, via the per-version cache in cc-docs-changelog-cache.ts, increment 4), split into version blocks, and only the requested blocks are returned verbatim
 * (user directive 5: "make it to return only the requested versions changelog.").
 *
 * The whole page is validated on every call (zero blocks, duplicate version, versions not strictly descending are
 * errors): `latest` takes the first N blocks, so a wrong order would make it silently wrong.
 */

import { AppError, ErrorType } from '../../types/error.js';
import { CC_DOCS_RESPONSE_CHAR_LIMIT, JEV_CONFIG } from '../../utils/constants.js';
import { assertSelectedHaveText, loadChangelogBlocks } from './cc-docs-changelog-cache.js';
import { type CcDocsReadOptions } from './cc-docs-direct-read.js';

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
  /** Keep only bullets whose leading bracketed tag matches one of these (whole token, case-insensitive); applied after the version-set scope and the latest cut (card R8). */
  tags?: string[];
  /** Keep only bullets under one of these category headings: Added, Changed, Improved, Fixed (card R8). */
  categories?: string[];
  /** Which source to read; absent means 'official'. 'extended' is the unofficial Piebald-AI changelog (TRDD-JCCVRHSP): it has no dates, tags or Added/Fixed headings. */
  source?: 'official' | 'extended';
  /** Extended source only: keep only items with these badges (🟢 documented, 🟡 documented in another version, 🔴 not documented). */
  badges?: ('documented' | 'wrong-version' | 'undocumented')[];
  /** Extended source only: 1-based page of the paged response; absent means page 1. */
  page?: number;
}

export type ChangelogReadOptions = CcDocsReadOptions & { charLimit?: number; cacheDir?: string };

// WHY the line must be exactly **X.Y.Z**: lines such as **16 improvements** or **Added** sit INSIDE blocks. A line that merely LOOKS like a version fails fast instead (TRDD-7A2WHAHV).
const VERSION_LINE = /^\*\*(\d+)\.(\d+)\.(\d+)\*\*$/;
// Version-SHAPED: a bold line holding ONLY a version (optional v prefix, 2-4 numeric parts, optional pre-release/build suffix, optional parenthesised note), or an ATX heading starting with one. Anything of this shape that is not VERSION_LINE is a format change and fails fast.
// WHY narrow (TRDD-7A2WHAHV review): the earlier `[^*]*` also matched in-block bold lines like **1.5x faster startup**, which would have made the whole page unreadable.
const VERSION_SHAPED_LINE = /^\s*\*\*\s*v?\d+(?:\.\d+){1,3}(?:[-+][0-9A-Za-z.-]+)?(?:\s*\([^)]*\))?\s*\*\*\s*$/;
// WHY (TRDD-7A2WHAHV): a version rendered as a heading would otherwise be glued onto the previous block silently. Measured 0 such lines outside fences on the live page 2026-11-01.
const VERSION_HEADING_LINE = /^ {0,3}#{1,6}\s+v?\d+\.\d+/;
// Opening or closing code fence: up to 3 spaces of indent, then 3 or more backticks or tildes.
const FENCE_LINE = /^ {0,3}(`{3,}|~{3,})(.*)$/;
// Exported: the changelog cache validates manifest versions with this same grammar (splitChangelog only ever yields X.Y.Z versions).
export const VERSION_ARG = /^\d+\.\d+\.\d+$/;
// A partial range bound; anchored, so "2", "2.1." and "2.1.x" never match.
const PARTIAL_ARG = /^\d+\.\d+$/;

export function compareBlocks(a: Pick<ChangelogBlock, 'major' | 'minor' | 'patch'>, b: Pick<ChangelogBlock, 'major' | 'minor' | 'patch'>): number {
  return a.major - b.major || a.minor - b.minor || a.patch - b.patch;
}

/**
 * The newest n versions by highest semver (not page order). WHY one shared helper: the cache plan and the cache writer must
 * agree exactly on which versions are "the newest 4" (directive 3), and E6 defines newest as highest semver.
 */
export function newestVersions(blocks: Pick<ChangelogBlock, 'version' | 'major' | 'minor' | 'patch'>[], n: number): Set<string> {
  return new Set([...blocks].sort((a, b) => compareBlocks(b, a)).slice(0, n).map(b => b.version));
}

/**
 * The version scope of a request (version, range, latest, dates) without the bullet filters. WHY: the cache plans from the
 * manifest, whose blocks have no text; the tag and category filters read block text, so they must never take part in the plan.
 */
export function versionScopeOf(request: ChangelogRequest): ChangelogRequest {
  const { latest, version, fromVersion, toVersion, fromDate, toDate } = request;
  return { latest, version, fromVersion, toVersion, fromDate, toDate };
}
function parseVersion(version: string): Pick<ChangelogBlock, 'major' | 'minor' | 'patch'> {
  const [major, minor, patch] = version.split('.').map(Number);
  return { major, minor, patch };
}

/** patch null = a partial X.Y range bound, which covers every X.Y.z (card decision E2). */
export interface VersionBound {
  major: number;
  minor: number;
  patch: number | null;
}

export function parseBound(value: string): VersionBound {
  const parts = value.split('.').map(Number);
  return { major: parts[0], minor: parts[1], patch: parts.length === 3 ? parts[2] : null };
}

/** The lowest version a from-bound admits: X.Y.0 for a partial X.Y. */
export function fromEdge(from: VersionBound): Pick<ChangelogBlock, 'major' | 'minor' | 'patch'> {
  return { major: from.major, minor: from.minor, patch: from.patch ?? 0 };
}

// WHY (major, minor) only for a partial to-bound: "2.1" must admit 2.1.0 up to the last 2.1.z, whatever z is on the page.
export function isAboveTo(version: Pick<ChangelogBlock, 'major' | 'minor' | 'patch'>, to: VersionBound): boolean {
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

// ---- Tag and category bullet filters (card decisions E2, R4, R8) ----

const CATEGORIES = ['Added', 'Changed', 'Improved', 'Fixed'] as const;
type Category = (typeof CATEGORIES)[number];
// WHY [^*]+: a category heading is a bold-only line; the version line **X.Y.Z** has the same shape but is line 0 of a block and is never tested.
const HEADING_LINE = /^\*\*([^*]+)\*\*$/;
// WHY two spellings: the page prints **Fixed** 5 times but **N bug fixes** 172 times, **Improved** 97 times and **N improvements** 56 times (measured 2026-10-27); each pair is one category.
const BUG_FIXES_HEADING = /^\d+ bug fixes?$/;
const IMPROVEMENTS_HEADING = /^\d+ improvements?$/;
// WHY both bracket forms: the page escapes the opening bracket (\[VSCode]); an unescaped [ is accepted as well (card R4).
const BULLET_TAG = /^\\?\[([^\]\\\n]+)\\?\]/;

export interface BulletFilters {
  tags?: string[];
  categories?: string[];
}

interface BulletGroup {
  /** The heading line as printed, null for bullets before any heading (no heading is ever invented for them). */
  heading: string | null;
  category: Category | null;
  /** Each bullet whole: its first line plus its continuation lines. */
  bullets: string[];
}

interface ParsedBlock {
  /** The version line, the date line and anything else before the first bullet or heading. */
  header: string;
  groups: BulletGroup[];
}

function categoryOf(name: string): Category | null {
  const lower = name.trim().toLowerCase();
  const exact = CATEGORIES.find(c => c.toLowerCase() === lower);
  if (exact !== undefined) {
    return exact;
  }
  if (BUG_FIXES_HEADING.test(lower)) {
    return 'Fixed';
  }
  return IMPROVEMENTS_HEADING.test(lower) ? 'Improved' : null;
}

function parseBlock(block: ChangelogBlock): ParsedBlock {
  const lines = block.text.split('\n');
  const header = [lines[0]];
  const groups: BulletGroup[] = [];
  let current: BulletGroup | null = null;
  for (const line of lines.slice(1)) {
    // WHY the line is not trimmed at the left: headings start at column 0; an indented bold-only phrase is a continuation line of the bullet above, not a new category.
    const heading = HEADING_LINE.exec(line.trimEnd());
    if (heading !== null) {
      current = { heading: line.trim(), category: categoryOf(heading[1]), bullets: [] };
      groups.push(current);
    } else if (line.startsWith('* ')) {
      if (current === null) {
        current = { heading: null, category: null, bullets: [] };
        groups.push(current);
      }
      current.bullets.push(line);
    } else if (current !== null && current.bullets.length > 0) {
      // WHY: a line that is neither a bullet nor a heading continues the bullet above; blank lines end up trimmed at output.
      current.bullets[current.bullets.length - 1] += `\n${line}`;
    } else if (current === null) {
      header.push(line);
    } else if (line.trim() !== '') {
      // Text between a heading and its first bullet has no bullet to belong to; dropping it silently would lose content.
      throw new AppError({
        type: ErrorType.PARSE_ERROR,
        message: `Version ${block.version} on the Claude Code changelog page has text under a category heading that is not a bullet: ${JSON.stringify(line)}; the tag and category filters cannot place it.`,
        suggestions: ['The page format may have changed; report it. Without tags and categories the page still reads.'],
      });
    }
  }
  return { header: header.join('\n').trimEnd(), groups };
}

function renderParsed(header: string, groups: BulletGroup[]): string {
  const parts = [header];
  for (const g of groups) {
    const bullets = g.bullets.map(b => b.trimEnd()).join('\n');
    parts.push(g.heading === null ? bullets : `${g.heading}\n\n${bullets}`);
  }
  return parts.join('\n\n');
}

/** The leading bracketed token of a bullet ("VSCode" for "* \\[VSCode] Added ..."), null when the bullet has none. */
function bulletTag(bullet: string): string | null {
  const m = BULLET_TAG.exec(bullet.slice(2));
  return m === null ? null : m[1].trim();
}

const normalised = (values: string[] | undefined): string[] => (values ?? []).map(v => v.trim().toLowerCase());

/**
 * The block with only the bullets that match every given filter, or null when no bullet is left. Pure.
 * Keeps the version line, the date line and, above each kept bullet, its category heading (a heading with no kept bullet goes).
 * A bullet matches a tag when its leading bracketed token equals the tag as a whole, ignoring case (card R4: "Code" does not
 * match "[Code Review]"; an unbracketed "VSCode:" prefix is not a tag). A bullet matches a category when the nearest heading
 * above it is that category (**N bug fixes** is Fixed, **N improvements** is Improved); a bullet before any heading has no
 * category, so a category filter drops it and a tag-only filter keeps it.
 */
export function filterBlockBullets(block: ChangelogBlock, filters: BulletFilters): ChangelogBlock | null {
  const tags = normalised(filters.tags);
  const categories = normalised(filters.categories);
  if (tags.length === 0 && categories.length === 0) {
    return block;
  }
  const { header, groups } = parseBlock(block);
  const kept: BulletGroup[] = [];
  for (const g of groups) {
    if (categories.length > 0 && (g.category === null || !categories.includes(g.category.toLowerCase()))) {
      continue;
    }
    const bullets = tags.length === 0 ? g.bullets : g.bullets.filter(b => {
      const tag = bulletTag(b);
      return tag !== null && tags.includes(tag.toLowerCase());
    });
    if (bullets.length > 0) {
      kept.push({ ...g, bullets });
    }
  }
  return kept.length === 0 ? null : { ...block, text: renderParsed(header, kept) };
}

/** Validates tags and categories before any fetch (also used by the changelog search). */
export function assertBulletFilterArgs(request: Pick<ChangelogRequest, 'tags' | 'categories'>): void {
  const { tags, categories } = request;
  if (tags !== undefined && (tags.length === 0 || tags.some(t => t.trim() === ''))) {
    throw invalidInput('tags must be a non-empty list of non-blank tag names.', ['Pass {"tags": ["VSCode"]}; a tag is the bracketed word at the start of a bullet, e.g. [VSCode], given without brackets.']);
  }
  if (categories !== undefined) {
    const unknown = categories.filter(c => !CATEGORIES.some(k => k.toLowerCase() === c.trim().toLowerCase()));
    if (categories.length === 0 || unknown.length > 0) {
      throw invalidInput(`categories ${JSON.stringify(unknown.length > 0 ? unknown : categories)} not accepted: use ${CATEGORIES.join(', ')} (case-insensitive).`, ['Fixed also matches the page headings "N bug fixes" and Improved matches "N improvements".']);
    }
  }
}

export function hasBulletFilter(request: Pick<ChangelogRequest, 'tags' | 'categories'>): boolean {
  return (request.tags?.length ?? 0) > 0 || (request.categories?.length ?? 0) > 0;
}

/** "; tags VSCode, SDK; categories Fixed": the one wording of the active bullet filters in headers and scope sentences, "" when none. */
export function filtersClause(request: Pick<ChangelogRequest, 'tags' | 'categories'>): string {
  const clauses: string[] = [];
  if (request.tags !== undefined && request.tags.length > 0) {
    clauses.push(`tags ${request.tags.join(', ')}`);
  }
  if (request.categories !== undefined && request.categories.length > 0) {
    clauses.push(`categories ${request.categories.join(', ')}`);
  }
  return clauses.map(c => `; ${c}`).join('');
}

const versionsOf = (n: number): string => `${n} version${n === 1 ? '' : 's'}`;

/** "VSCode (12), SDK (1)": every tag carried by a bullet of these blocks, commonest first; "" when none. */
function tagsPresent(blocks: ChangelogBlock[]): string {
  // Keyed by lower case so [VSCode] and [vscode] are one tag; the first spelling met is the one shown.
  const counts = new Map<string, { tag: string; n: number }>();
  for (const b of blocks) {
    for (const g of parseBlock(b).groups) {
      for (const bullet of g.bullets) {
        const tag = bulletTag(bullet);
        if (tag !== null) {
          const entry = counts.get(tag.toLowerCase()) ?? { tag, n: 0 };
          entry.n++;
          counts.set(tag.toLowerCase(), entry);
        }
      }
    }
  }
  return [...counts.values()]
    .sort((a, b) => b.n - a.n || a.tag.localeCompare(b.tag))
    .map(({ tag, n }) => `${tag} (${n})`)
    .join(', ');
}

export interface BulletFilterOutcome {
  /** The blocks with only their matching bullets, newest first; versions left with no bullet are gone. */
  kept: ChangelogBlock[];
  /** Count lines for the response header, empty when nothing was removed or filtered. */
  notes: string[];
}

/**
 * Card R8 step 3: the tag and category filters run on the versions the scope and the latest cut already chose, so
 * "latest 10 with tags VSCode" is the VSCode bullets of the newest 10 versions (fewer than 10 versions may come back).
 * An empty result is NOT_FOUND; when tags were given it lists the tags present in the scope, so a typo like "VSCod" gets a hint.
 */
export function applyBulletFilters(selected: ChangelogBlock[], request: ChangelogRequest): BulletFilterOutcome {
  if (!hasBulletFilter(request)) {
    return { kept: selected, notes: [] };
  }
  const kept = selected.flatMap(b => {
    const filtered = filterBlockBullets(b, request);
    return filtered === null ? [] : [filtered];
  });
  // WHY said plainly: a version without category headings (253 of 432 on 2026-10-27, the old ones) can never match a category filter, which would otherwise look like "no such change".
  let noHeadings = '';
  if ((request.categories?.length ?? 0) > 0) {
    const bare = selected.filter(b => !parseBlock(b).groups.some(g => g.heading !== null));
    if (bare.length === 1) {
      noHeadings = `1 version in scope (${bare[0].version}) has no category headings and is excluded by any category filter; search it without categories.`;
    } else if (bare.length > 1) {
      // WHY newest and oldest as labels, not a span: the versions without headings are not contiguous (a recent one can lack them too, 2.1.308 did), so "X to Y" would read as a run.
      noHeadings = `${bare.length} versions in scope have no category headings (newest ${bare[0].version}, oldest ${bare[bare.length - 1].version}) and are excluded by any category filter; search them without categories.`;
    }
  }
  if (kept.length === 0) {
    const present = (request.tags?.length ?? 0) === 0 ? '' : tagsPresent(selected) === '' ? ' No bullet in those versions carries a tag.' : ` Tags present in those versions: ${tagsPresent(selected)}.`;
    throw new AppError({
      type: ErrorType.NOT_FOUND,
      message: `No bullet in the ${versionsOf(selected.length)} in scope (${selected[0].version} to ${selected[selected.length - 1].version}) matches ${filtersClause(request).slice(2)}.${present}${noHeadings === '' ? '' : ` ${noHeadings}`}`,
      suggestions: ['A tag is matched as a whole word, ignoring case ("Code" does not match [Code Review]); drop a filter, or widen the scope (a larger latest, a range, dates, or allVersions on the search).'],
    });
  }
  const notes: string[] = [];
  if (kept.length < selected.length) {
    notes.push(`${kept.length} of ${selected.length} versions in scope had matching bullets.`);
  }
  if (noHeadings !== '') {
    notes.push(noHeadings);
  }
  return { kept, notes };
}
interface VersionStart {
  index: number;
  version: string;
  major: number;
  minor: number;
  patch: number;
}

/**
 * The version-line starts of the page, scanning line by line and skipping fenced code.
 * WHY (TRDD-7A2WHAHV, follow-up of TRDD-WVPL9C17): a regex over the whole text would start a block at a version line inside a
 * ``` or ~~~ fence, and would glue a pre-release or 4-part version line (**2.2.0-beta.1**, **2.1.3.1**) onto the previous block
 * with no error. Fenced text is content; outside fences a version-SHAPED line that is not the strict X.Y.Z fails fast.
 */
function scanVersionStarts(text: string): VersionStart[] {
  const starts: VersionStart[] = [];
  let fence: { char: string; length: number; line: number } | undefined;
  let offset = 0;
  const lines = text.split('\n');
  for (let n = 0; n < lines.length; n++) {
    const line = lines[n];
    const lineStart = offset;
    offset += line.length + 1;
    const fenceMatch = FENCE_LINE.exec(line);
    if (fence !== undefined) {
      // A closing fence uses the same character, at least as long as the opener, with nothing after it.
      if (fenceMatch !== null && fenceMatch[1][0] === fence.char && fenceMatch[1].length >= fence.length && fenceMatch[2].trim() === '') {
        fence = undefined;
      }
      continue;
    }
    // WHY (CommonMark, TRDD-7A2WHAHV): a backtick opener whose info string contains a backtick is inline code, not a fence ("```foo``` text").
    if (fenceMatch !== null && !(fenceMatch[1][0] === '`' && fenceMatch[2].includes('`'))) {
      fence = { char: fenceMatch[1][0], length: fenceMatch[1].length, line: n + 1 };
      continue;
    }
    const strict = VERSION_LINE.exec(line);
    if (strict !== null) {
      starts.push({ index: lineStart, version: `${strict[1]}.${strict[2]}.${strict[3]}`, major: Number(strict[1]), minor: Number(strict[2]), patch: Number(strict[3]) });
    } else if (VERSION_SHAPED_LINE.test(line) || VERSION_HEADING_LINE.test(line)) {
      throw new AppError({
        type: ErrorType.PARSE_ERROR,
        message: `The Claude Code changelog page has a version line that does not match **X.Y.Z** exactly, at line ${n + 1}: ${JSON.stringify(line.trim())}; the version line format changed.`,
        suggestions: ['The parser does not support this format yet: read the page with get_claude_code_doc_content (the changelog page) until it does, and report it. The full page is at https://code.claude.com/docs/en/changelog.'],
      });
    }
  }
  // WHY (TRDD-7A2WHAHV review): an unclosed fence would swallow every later version line and silently drop those blocks; fail fast instead.
  if (fence !== undefined) {
    throw new AppError({
      type: ErrorType.PARSE_ERROR,
      message: `The Claude Code changelog page is malformed: code fence opened at line ${fence.line} is never closed.`,
      suggestions: ['The full page is at https://code.claude.com/docs/en/changelog; report it.'],
    });
  }
  return starts;
}

export function splitChangelog(rawText: string): SplitChangelog {
  // WHY (TRDD-7A2WHAHV review): normalise CRLF once, before scanning, so block text and offsets never carry "\r".
  const text = rawText.replace(/\r\n/g, '\n');
  const starts = scanVersionStarts(text);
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
    // WHY asserted: the cache stores and re-parses block text by its version line; a slice that lost its heading would be cached under the wrong version.
    if (!blockText.startsWith(`**${s.version}**`)) {
      throw new AppError({ type: ErrorType.UNKNOWN, message: `Changelog split: internal invariant: the block of ${s.version} does not start with its version line.` });
    }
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

/**
 * The source-specific argument rules, before any fetch. WHY each rejection: the extended source prints no release dates, no
 * [tags] and no Added/Fixed headings, so those filters could only ever match nothing, silently; badges and page exist only there.
 */
export function assertSourceArgs(request: ChangelogRequest): void {
  if (request.source === 'extended') {
    if (hasDateBound(request)) {
      throw invalidInput('fromDate and toDate are not accepted with source "extended": the extended changelog has no release dates.', ['Choose versions with latest, version or fromVersion/toVersion instead.']);
    }
    if (request.tags !== undefined) {
      throw invalidInput('tags is not accepted with source "extended": the extended changelog has no [tags].', ['Use badges (documented, wrong-version, undocumented) to filter extended items.']);
    }
    if (request.categories !== undefined) {
      throw invalidInput('categories is not accepted with source "extended": the extended changelog has no Added/Fixed headings.', ['Use badges (documented, wrong-version, undocumented) to filter extended items.']);
    }
    return;
  }
  if (request.badges !== undefined) {
    throw invalidInput('badges is only accepted with source "extended".', ['Pass {"source": "extended"} to read the extended changelog, or drop badges.']);
  }
  if (request.page !== undefined) {
    throw invalidInput('page is only accepted with source "extended": the official reader never pages.', ['Pass {"source": "extended"} to read the extended changelog, or drop page.']);
  }
}

const EXTENDED_MODE_SUGGESTION = 'Use exactly one mode: {"latest": N}, {"version": "X.Y.Z"}, or {"fromVersion": "X.Y.Z", "toVersion": "X.Y.Z"} (either bound may be omitted).';

// WHY separate from select(): request errors are raised before the 1.1 MB page is fetched.
export function validateRequest(request: ChangelogRequest): void {
  assertSourceArgs(request);
  const { latest, version, fromVersion, toVersion } = request;
  const extended = request.source === 'extended';
  const modeSuggestion = extended ? EXTENDED_MODE_SUGGESTION : MODE_SUGGESTION;
  const range = fromVersion !== undefined || toVersion !== undefined;
  const modes = [latest !== undefined, version !== undefined, range].filter(Boolean).length;
  // WHY dates satisfy "no mode": a date bound is a scope on its own (all versions released in the dates); with a mode it is an AND. The extended source has no dates, so there a mode is always required.
  if (modes === 0 && !hasDateBound(request)) {
    throw invalidInput(
      extended
        ? 'No mode given: pass latest, version, or fromVersion/toVersion.'
        : hasBulletFilter(request)
          ? 'No mode given: tags and categories only filter bullets inside a scope; also pass latest, version, fromVersion/toVersion, or fromDate/toDate.'
          : 'No mode given: pass latest, version, fromVersion/toVersion, or fromDate/toDate.',
      [modeSuggestion],
    );
  }
  if (modes > 1) {
    throw invalidInput('More than one mode given: latest, version and fromVersion/toVersion are mutually exclusive.', [modeSuggestion]);
  }
  if (latest !== undefined && (!Number.isInteger(latest) || latest < 1 || latest > JEV_CONFIG.MAX_RESULTS)) {
    throw invalidInput(`latest must be an integer from 1 to ${JEV_CONFIG.MAX_RESULTS}.`, [modeSuggestion]);
  }
  assertVersionArgs({ version, fromVersion, toVersion });
  assertDateArgs(request);
  assertBulletFilterArgs(request);
}

// WHY pageLabel on select(): the NOT_FOUND texts name the source they came from; the extended reader passes its own label so its errors never say "Claude Code changelog page". The default keeps the official wording byte-identical.
const OFFICIAL_PAGE_LABEL = 'the Claude Code changelog page';

/** WHY exported: search_claude_code_changelog selects its blocks with the same rules (an empty request selects every block). */
export function select<T extends ChangelogBlock>(blocks: T[], request: ChangelogRequest, pageLabel: string = OFFICIAL_PAGE_LABEL): T[] {
  const { latest, version, fromVersion, toVersion } = request;
  const dated = hasDateBound(request);
  const subject = pageLabel === OFFICIAL_PAGE_LABEL ? 'The page' : `${pageLabel[0].toUpperCase()}${pageLabel.slice(1)}`;
  const pageSpan = `${subject} lists versions ${blocks[0].version} (newest) to ${blocks[blocks.length - 1].version} (oldest).`;
  // The empty-result error of a date filter: the page's own date lines (as printed) show the caller where the data is.
  const noDates = (within: string): AppError =>
    new AppError({
      type: ErrorType.NOT_FOUND,
      message: `No version${within} on ${pageLabel} was released in ${datesClause(request)}. The page's releases run from ${blocks[blocks.length - 1].dateLine} (${blocks[blocks.length - 1].version}) to ${blocks[0].dateLine} (${blocks[0].version}).`,
      suggestions: ['Widen fromDate/toDate, or drop them; both are inclusive YYYY-MM-DD dates.'],
    });

  if (version !== undefined) {
    const wanted = parseVersion(version);
    const found = blocks.find(b => compareBlocks(b, wanted) === 0);
    if (found === undefined) {
      throw new AppError({
        type: ErrorType.NOT_FOUND,
        message: `Version ${version} is not on ${pageLabel}. ${pageSpan}`,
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
    const hits: T[] = [];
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
      message: `No version on ${pageLabel} is in the range ${fromVersion ?? 'oldest'} to ${toVersion ?? 'newest'}${partialNote}. ${pageSpan}`,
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

function renderHeader(returned: ChangelogBlock[], total: number, newestOnPage: string, request: ChangelogRequest, notes: string[]): string {
  const base = `Claude Code changelog: versions ${returned[0].version} to ${returned[returned.length - 1].version}, ${returned.length} of ${total} versions on the page (newest ${newestOnPage})`;
  const clauses = `${hasDateBound(request) ? `; ${datesClause(request)}` : ''}${filtersClause(request)}`;
  return [`${base}${clauses}.`, ...notes].join('\n');
}

function renderNotShown(remaining: ChangelogBlock[], request: ChangelogRequest): string {
  const newestRemaining = remaining[0].version;
  const oldestRemaining = remaining[remaining.length - 1].version;
  // WHY the dates and the bullet filters ride in the suggested call: without them the call would return the unfiltered versions of that span.
  const dateArgs = [request.fromDate === undefined ? '' : `, "fromDate": "${request.fromDate}"`, request.toDate === undefined ? '' : `, "toDate": "${request.toDate}"`].join('');
  const filterArgs = [request.tags === undefined ? '' : `, "tags": ${JSON.stringify(request.tags)}`, request.categories === undefined ? '' : `, "categories": ${JSON.stringify(request.categories)}`].join('');
  return `Not shown (size limit): ${remaining.length} versions, ${newestRemaining} to ${oldestRemaining}. Read them with get_claude_code_changelog {"fromVersion": "${oldestRemaining}", "toVersion": "${newestRemaining}"${dateArgs}${filterArgs}}.`;
}

/** Blocks newest first under the character budget; the header and the not-shown line count against it. */
function render(selected: ChangelogBlock[], total: number, newestOnPage: string, charLimit: number, request: ChangelogRequest, notes: string[]): string {
  const build = (k: number): string => {
    const returned = selected.slice(0, k);
    const parts = [renderHeader(returned, total, newestOnPage, request, notes), ...returned.map(b => b.text)];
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
  let used = renderHeader(selected, total, newestOnPage, request, notes).length + reserve;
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
  // WHY: the official reader must never answer a source: "extended" request with official text; the handler routes it to readExtendedChangelog.
  if (request.source === 'extended') {
    throw invalidInput('readClaudeCodeChangelog reads only the official changelog; source "extended" is read by readExtendedChangelog.', ['Call readExtendedChangelog for source "extended".']);
  }
  validateRequest(request);
  const { charLimit = CC_DOCS_RESPONSE_CHAR_LIMIT, ...readOptions } = options;
  // WHY the whole request is the selection: the cache plans from it, and a request that selects the newest 4 is sent unconditionally.
  const { blocks, total, newestOnPage, warnings } = await loadChangelogBlocks(request, readOptions);
  const selected = select(blocks, request);
  assertSelectedHaveText(selected);
  const { kept, notes } = applyBulletFilters(selected, request);
  return render(kept, total, newestOnPage, charLimit, request, [...warnings, ...notes]);
}
