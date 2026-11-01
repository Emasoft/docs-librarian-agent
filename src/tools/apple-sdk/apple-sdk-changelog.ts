/**
 * TRDD-U2RD1RG6 increment 3 - get_apple_sdk_changelog: mode selection, page fetches, filters and the size-capped output.
 *
 * Flow per call: fetch the source index fresh, select pages from it (a selection error is raised here), fetch only the selected
 * pages (at most APPLE_SDK_MAX_CONCURRENT_PAGE_FETCHES in flight), parse and render. Exactly 1 + k requests, k <= APPLE_SDK_MAX_PAGES.
 * Any failure fails the whole call: no retry, no stale fallback, no partial answer.
 */

import { AppError, ErrorType } from '../../types/error.js';
import { APPLE_SDK_MAX_CONCURRENT_PAGE_FETCHES, APPLE_SDK_MAX_PAGES, APPLE_SDK_RESPONSE_CHAR_LIMIT, REQUEST_CONFIG } from '../../utils/constants.js';
import { fetchAppleSdkJson } from './apple-sdk-fetch.js';
import {
  APPLE_SDK_PLATFORM_SOURCE,
  formatExactKey,
  formatKey,
  loadPageList,
  parseVersionSpec,
  platformPages,
  selectLatest,
  selectRange,
  selectVersion,
  type AppleSdkPage,
  type AppleSdkPageList,
  type AppleSdkPlatform,
} from './apple-sdk-index.js';
import { parseReleaseNotesPage, type ParsedPage, type ParsedSection, type Prerelease } from './apple-sdk-parse.js';
import { classifySwiftTitle, SWIFT_TOOLCHAIN_TITLES } from './apple-sdk-swift-titles.js';

export interface AppleSdkChangelogRequest {
  platform: AppleSdkPlatform;
  latest?: number;
  version?: string;
  fromVersion?: string;
  toVersion?: string;
  /** Exact title (case-insensitive) or a list of titles. */
  framework?: string | string[];
  /** Also keep the Swift toolchain sections and mark an unclassified "Swift..." one (TRDD-U2RD1RG6 review of acb1fdb, m4). */
  swiftToolchain?: boolean;
  kind?: string;
}

export interface AppleSdkChangelogOptions {
  /** Test seam; defaults to the global fetch. */
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
  /** Defaults to APPLE_SDK_RESPONSE_CHAR_LIMIT. */
  charLimit?: number;
  /** Total deadline for the whole call; defaults to REQUEST_CONFIG.TIMEOUT. Test seam so the TIMEOUT path can run without waiting a minute. */
  timeoutMs?: number;
}

const PLATFORM_LABEL: Record<AppleSdkPlatform, string> = {
  ios: 'iOS',
  ipados: 'iPadOS',
  macos: 'macOS',
  watchos: 'watchOS',
  tvos: 'tvOS',
  visionos: 'visionOS',
  xcode: 'Xcode',
  safari: 'Safari',
};

const MODE_SUGGESTION = 'Use exactly one mode: {"latest": N}, {"version": "X" | "X.Y" | "X.Y.Z"}, or {"fromVersion": "X", "toVersion": "Y"} (either bound may be omitted); with none, latest 1 is used.';

function invalid(message: string, suggestions: string[] = [MODE_SUGGESTION]): AppError {
  return new AppError({ type: ErrorType.INVALID_INPUT, message, suggestions });
}

function frameworkList(request: AppleSdkChangelogRequest): string[] {
  return request.framework === undefined ? [] : Array.isArray(request.framework) ? request.framework : [request.framework];
}

function validateRequest(request: AppleSdkChangelogRequest): void {
  const range = request.fromVersion !== undefined || request.toVersion !== undefined;
  const modes = [request.latest !== undefined, request.version !== undefined, range].filter(Boolean).length;
  if (modes > 1) {
    throw invalid('Use exactly one of latest, version, or fromVersion/toVersion.');
  }
  if (request.latest !== undefined) {
    if (!Number.isInteger(request.latest) || request.latest < 1) {
      throw invalid(`latest must be a whole number of at least 1, got ${String(request.latest)}.`);
    }
    // WHY an error and not a clamp: a silently shorter answer would look like the whole answer (same rule as the Claude Code changelog tool).
    if (request.latest > APPLE_SDK_MAX_PAGES) {
      throw invalid(`latest ${request.latest} is above the limit of ${APPLE_SDK_MAX_PAGES} pages (one request per page); it is not clamped.`, [`Ask for latest ${APPLE_SDK_MAX_PAGES} or fewer, or narrow with fromVersion/toVersion.`]);
    }
  }
}

function selectPages(list: AppleSdkPageList, request: AppleSdkChangelogRequest): AppleSdkPage[] {
  if (request.version !== undefined) {
    return selectVersion(list, parseVersionSpec(request.version), request.platform);
  }
  if (request.fromVersion !== undefined || request.toVersion !== undefined) {
    const from = request.fromVersion === undefined ? null : parseVersionSpec(request.fromVersion);
    const to = request.toVersion === undefined ? null : parseVersionSpec(request.toVersion);
    return selectRange(list, from, to, request.platform);
  }
  return selectLatest(list, request.latest ?? 1, request.platform);
}

/** Run fn over items with at most limit in flight; results keep the input order. */
async function mapWithLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const worker = async (): Promise<void> => {
    while (next < items.length) {
      const index = next;
      next += 1;
      results[index] = await fn(items[index]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

/** Indent every line after the first by the list-marker width, so a code fence or a second paragraph stays inside its item. Blank lines stay empty. */
function indentContinuation(text: string, width: number): string {
  const pad = ' '.repeat(width);
  return text
    .split('\n')
    .map((line, index) => (index === 0 || line === '' ? line : pad + line))
    .join('\n');
}

/** Why a section is shown for the framework filter: a listed title, or a Swift title the Swift toolchain list could not classify. */
type SectionMatch = 'match' | 'unclassified-swift';

interface FrameworkFilter {
  titles: Set<string>;
  /** True when the caller asked for the Swift toolchain sections (swiftToolchain). */
  swiftToolchain: boolean;
}

function frameworkFilterOf(request: AppleSdkChangelogRequest): FrameworkFilter | null {
  const list = frameworkList(request);
  const swiftToolchain = request.swiftToolchain === true;
  if (list.length === 0 && !swiftToolchain) {
    return null;
  }
  const titles = new Set(list.map(t => t.trim().toLowerCase()));
  if (swiftToolchain) {
    // WHY an explicit flag (TRDD-U2RD1RG6 review of acb1fdb, m4): the previous trigger was "the caller passed all 12 toolchain titles", which 11 of 12 silently missed.
    for (const title of SWIFT_TOOLCHAIN_TITLES) {
      titles.add(title.toLowerCase());
    }
  }
  return { titles, swiftToolchain };
}

function matchSection(section: ParsedSection, filter: FrameworkFilter): SectionMatch | null {
  const lower = section.framework.trim().toLowerCase();
  if (filter.titles.has(lower)) {
    return 'match';
  }
  if (filter.swiftToolchain && lower.startsWith('swift')) {
    // WHY here: toolchain titles that are versioned ("Swift 6") are not in the list; an unclassified title must be visible, never dropped or guessed.
    const kind = classifySwiftTitle(section.framework);
    if (kind === 'toolchain') {
      return 'match';
    }
    if (kind === 'unclassified') {
      return 'unclassified-swift';
    }
  }
  return null;
}

/** One rendered section, kept apart so a page too large alone can be offered framework by framework. */
interface RenderedSection {
  name: string;
  text: string;
  kinds: { kind: string; text: string }[];
}

interface RenderedPage {
  /** Title, source, note and Overview: what every call for this page carries. */
  head: string;
  sections: RenderedSection[];
  text: string;
}

function renderSection(section: ParsedSection, match: SectionMatch | null, kindFilter: string | undefined): RenderedSection | null {
  const wanted = kindFilter?.trim().toLowerCase();
  const kinds = section.kinds.filter(k => wanted === undefined || k.kind.trim().toLowerCase() === wanted);
  if (kinds.length === 0) {
    return null;
  }
  const heading = section.area === undefined ? section.framework : `${section.framework} (${section.area})`;
  const lines = [`### ${heading}`];
  if (match === 'unclassified-swift') {
    lines.push(`[unclassified Swift section: "${section.framework}" is in neither the Swift toolchain list nor the Swift framework list; shown because the toolchain list was used]`);
  }
  const renderedKinds: { kind: string; text: string }[] = [];
  for (const kind of kinds) {
    const kindLines = [`#### ${kind.kind}`];
    let previous: 'bullet' | 'note' | null = null;
    const body: string[] = [];
    for (const entry of kind.entries) {
      const text = entry.type === 'bullet' ? `- ${indentContinuation(entry.text, 2)}` : entry.text;
      // Consecutive bullets form one list; a note is its own block.
      body.push(previous === 'bullet' && entry.type === 'bullet' ? `\n${text}` : `\n\n${text}`);
      previous = entry.type;
    }
    kindLines.push(body.join('').replace(/^\n+/, ''));
    const kindText = kindLines.join('\n\n');
    renderedKinds.push({ kind: kind.kind, text: kindText });
    lines.push(kindText);
  }
  return { name: section.framework, text: lines.join('\n\n'), kinds: renderedKinds };
}

function prereleaseSuffix(prerelease: Prerelease | null): string {
  return prerelease === null ? '' : ` (${prerelease === 'beta' ? 'beta' : 'release candidate'})`;
}

/**
 * Which selected pages get a (beta) / (release candidate) label (D-PRERELEASE v3, TRDD-U2RD1RG6 review of 4e0e93b, B1/B2). WHY so narrow: the wording
 * of a final page goes stale (iOS 26.4, visionOS 1.3, watchOS 6 still say beta or RC), and a wrong label on a shipped release is worse than none.
 * Only (a) the platform's newest page, or (b) the newest page of an older major when the platform's newest page is selected and flagged too (an x.6 beta
 * beside an (x+1).0 beta), can be a prerelease. Every other flagged page gets nothing. (b) needs the newest page's text, so it is judged only when that
 * page is part of the selection: no extra request is made to decide a label. A Safari page whose abstract says "Released ..." is final whatever its text says.
 */
function prereleaseLabels(selected: AppleSdkPage[], parsed: ParsedPage[], served: AppleSdkPage[], platform: AppleSdkPlatform): Map<string, Prerelease> {
  const flagOf = (slug: string): Prerelease | null => {
    const index = selected.findIndex(p => p.slug === slug);
    const page = index < 0 ? undefined : parsed[index];
    return page === undefined || (platform === 'safari' && page.released) ? null : page.prerelease;
  };
  const newest = served[0];
  const newestFlag = flagOf(newest.slug);
  const labels = new Map<string, Prerelease>();
  if (newestFlag === null) {
    return labels;
  }
  labels.set(newest.slug, newestFlag);
  for (const page of selected) {
    const flag = flagOf(page.slug);
    if (flag !== null && served.find(p => p.key.major === page.key.major)?.slug === page.slug) {
      labels.set(page.slug, flag);
    }
  }
  return labels;
}

function renderPage(page: AppleSdkPage, parsed: ParsedPage, label: Prerelease | undefined, request: AppleSdkChangelogRequest, filter: FrameworkFilter | null): RenderedPage {
  const parts = [`## ${parsed.title}${prereleaseSuffix(label ?? null)}`, `Source: ${page.pageUrl}`];
  if (page.note !== undefined) {
    parts.push(`Note: ${page.note}.`);
  }
  if (parsed.overview !== '') {
    parts.push(parsed.overview);
  }
  const sections: RenderedSection[] = [];
  for (const section of parsed.sections) {
    const match = filter === null ? null : matchSection(section, filter);
    if (filter !== null && match === null) {
      continue;
    }
    const rendered = renderSection(section, match, request.kind);
    if (rendered !== null) {
      sections.push(rendered);
    }
  }
  const head = parts.join('\n\n');
  if (sections.length === 0) {
    parts.push(filter === null && request.kind === undefined ? 'This page has no framework sections.' : 'No section of this page matches the framework or kind filter.');
  }
  return { head, sections, text: [...parts, ...sections.map(s => s.text)].join('\n\n') };
}

function filtersClause(request: AppleSdkChangelogRequest): string {
  const frameworks = frameworkList(request);
  return `${frameworks.length > 0 ? `; framework: ${frameworks.join(', ')}` : ''}${request.swiftToolchain === true ? '; swiftToolchain: true' : ''}${request.kind === undefined ? '' : `; kind: ${request.kind}`}`;
}

/** A call that reads one page with the caller's filters; narrow replaces the framework and/or kind to make a too-large page fit. */
function readyCall(page: AppleSdkPage, request: AppleSdkChangelogRequest, narrow: { framework?: string; kind?: string } = {}): string {
  const args = [`"platform":"${request.platform}"`, `"version":"${formatExactKey(page.key)}"`];
  const framework = narrow.framework ?? request.framework;
  if (framework !== undefined) {
    args.push(`"framework":${JSON.stringify(framework)}`);
  }
  // WHY dropped when a framework is named: the section is then selected by its own title, and the flag would add the toolchain sections back.
  if (request.swiftToolchain === true && narrow.framework === undefined) {
    args.push('"swiftToolchain":true');
  }
  const kind = narrow.kind ?? request.kind;
  if (kind !== undefined) {
    args.push(`"kind":${JSON.stringify(kind)}`);
  }
  return `get_apple_sdk_changelog {${args.join(',')}}`;
}

function platformLine(platform: AppleSdkPlatform): string {
  if (platform === 'ios') {
    return 'Apple publishes one notes page for iOS and iPadOS; these pages cover both.';
  }
  if (platform === 'ipados') {
    return 'iPadOS notes are the shared iOS & iPadOS page of each version (an iPadOS-only page is used where Apple published one).';
  }
  return '';
}

function renderHeader(shown: AppleSdkPage[], total: number, list: AppleSdkPageList, request: AppleSdkChangelogRequest): string {
  const label = PLATFORM_LABEL[request.platform];
  const excluded = list.excluded.length;
  const keys = shown.length === 0 ? '' : `: ${shown.map(p => formatKey(p.key)).join(', ')}`;
  const base = `${label} release notes, ${shown.length} page${shown.length === 1 ? '' : 's'}${total > shown.length ? ` of ${total} selected` : ''}${keys}; source: https://developer.apple.com/documentation/${APPLE_SDK_PLATFORM_SOURCE[request.platform]}-release-notes; ${excluded} index ${excluded === 1 ? 'entry' : 'entries'} excluded${filtersClause(request)}.`;
  const line = platformLine(request.platform);
  return line === '' ? base : `${base}\n${line}`;
}

/** Ready calls that read one too-large page framework by framework; a framework still too large alone is offered kind by kind (unless the caller already chose a kind). */
function narrowingLines(page: AppleSdkPage, rendered: RenderedPage, header: string, request: AppleSdkChangelogRequest, charLimit: number): string[] {
  const fixed = header.length + rendered.head.length + 4;
  const count = (n: number): string => `${n.toLocaleString('en-US')} characters`;
  return rendered.sections.flatMap(section => {
    if (fixed + section.text.length <= charLimit || request.kind !== undefined) {
      return [`  - ${section.name} (${count(section.text.length)}): ${readyCall(page, request, { framework: section.name })}`];
    }
    return section.kinds.map(k => `  - ${section.name} / ${k.kind} (${count(k.text.length)}): ${readyCall(page, request, { framework: section.name, kind: k.kind })}`);
  });
}

/**
 * Page by page under the character budget, newest first. WHY not a newest-first prefix (TRDD-U2RD1RG6 review of acb1fdb, M1): one large page
 * (iOS 27.0 is 153 KB) hid every small page behind it, and its own "ready call" failed. A page that does not fit is skipped and the next one is tried;
 * a page too large even alone is listed with its frameworks and sizes and calls that add framework (and kind). The header and the not-shown list
 * count against the budget. Each decision builds the output with every undecided page counted as not shown, so the last accepted build is the answer.
 */
function assemble(selected: AppleSdkPage[], rendered: RenderedPage[], list: AppleSdkPageList, request: AppleSdkChangelogRequest, charLimit: number): string {
  const total = selected.length;
  const tooLarge = selected.map((page, i) => renderHeader([page], total, list, request).length + 2 + rendered[i].text.length > charLimit);
  const omittedLine = (i: number): string => {
    const key = formatExactKey(selected[i].key);
    if (!tooLarge[i]) {
      return `- ${key}: ${readyCall(selected[i], request)}`;
    }
    const header = renderHeader([selected[i]], total, list, request);
    return [`- ${key} (too large alone: ${rendered[i].text.length.toLocaleString('en-US')} characters; read it one framework at a time):`, ...narrowingLines(selected[i], rendered[i], header, request, charLimit)].join('\n');
  };
  const build = (shown: number[]): string => {
    const parts = [renderHeader(shown.map(i => selected[i]), total, list, request), ...shown.map(i => rendered[i].text)];
    const omitted = selected.map((_, i) => i).filter(i => !shown.includes(i));
    if (omitted.length > 0) {
      // WHY a normal listing for a single page too large alone (review of 4e0e93b, A2): an INVALID_INPUT told the model not to retry, yet the narrower calls are the answer.
      const lead = total === 1 ? 'The page is too large to show whole (a page is never cut). Read it with:' : `Not shown (size limit): ${omitted.length} page${omitted.length === 1 ? '' : 's'}. Read each with:`;
      parts.push(`${lead}\n${omitted.map(omittedLine).join('\n')}`);
    }
    return parts.join('\n\n');
  };
  const shown: number[] = [];
  for (let i = 0; i < total; i += 1) {
    if (!tooLarge[i] && build([...shown, i]).length <= charLimit) {
      shown.push(i);
    }
  }
  const out = build(shown);
  if (out.length > charLimit) {
    throw invalid(`The not-shown list of ${total} pages alone does not fit the ${charLimit.toLocaleString('en-US')}-character response limit.`, ['Narrow the version selection, or add framework and kind.']);
  }
  return out;
}

async function fetchPages(selected: AppleSdkPage[], request: AppleSdkChangelogRequest, options: AppleSdkChangelogOptions, signal: AbortSignal): Promise<ParsedPage[]> {
  // WHY an inner abort: the first failed page fails the whole call, so the pages still queued must not be requested.
  const inner = new AbortController();
  const joined = AbortSignal.any([signal, inner.signal]);
  try {
    return await mapWithLimit(selected, APPLE_SDK_MAX_CONCURRENT_PAGE_FETCHES, async page => {
      try {
        return parseReleaseNotesPage(await fetchAppleSdkJson(page.dataUrl, { fetchImpl: options.fetchImpl, signal: joined }), page.slug);
      } catch (error) {
        if (error instanceof AppError && error.type === ErrorType.NOT_FOUND) {
          const version = formatExactKey(page.key);
          throw new AppError({
            type: ErrorType.NOT_FOUND,
            message: `${PLATFORM_LABEL[request.platform]} ${version} notes could not be read: the index lists ${version}, but its page answered 404 (${page.dataUrl}).`,
            suggestions: ['Apple removed or moved the page after listing it; ask for another version.'],
            originalError: error,
          });
        }
        throw error;
      }
    });
  } catch (error) {
    inner.abort();
    throw error;
  }
}

export async function readAppleSdkChangelog(request: AppleSdkChangelogRequest, options: AppleSdkChangelogOptions = {}): Promise<string> {
  validateRequest(request);
  const { charLimit = APPLE_SDK_RESPONSE_CHAR_LIMIT, timeoutMs = REQUEST_CONFIG.TIMEOUT } = options;
  // WHY one total deadline: 1 + k requests at a cap of 4 in flight could otherwise run for several per-request timeouts in a row.
  const deadline = AbortSignal.timeout(timeoutMs);
  const signal = options.signal ? AbortSignal.any([options.signal, deadline]) : deadline;
  try {
    const list = await loadPageList(request.platform, { fetchImpl: options.fetchImpl, signal });
    const selected = selectPages(list, request);
    if (selected.length === 0) {
      throw new AppError({ type: ErrorType.NOT_FOUND, message: `Apple lists no ${PLATFORM_LABEL[request.platform]} release notes pages.` });
    }
    if (selected.length > APPLE_SDK_MAX_PAGES) {
      throw invalid(`The request selects ${selected.length} pages, above the limit of ${APPLE_SDK_MAX_PAGES} (one request per page).`, ['Narrow the version range, or ask for a smaller series.']);
    }
    const parsed = await fetchPages(selected, request, options, signal);
    const filter = frameworkFilterOf(request);
    // WHY the platform's own pages, not list.pages (review M2): an ipados-only page can head the source list yet never be served to ios.
    const labels = prereleaseLabels(selected, parsed, platformPages(list, request.platform), request.platform);
    const rendered = selected.map((page, index) => renderPage(page, parsed[index], labels.get(page.slug), request, filter));
    return assemble(selected, rendered, list, request, charLimit);
  } catch (error) {
    if (deadline.aborted && !options.signal?.aborted) {
      throw new AppError({ type: ErrorType.TIMEOUT, message: `The Apple release notes read did not finish within ${timeoutMs / 1000} seconds.`, suggestions: ['Retry the request.'], originalError: error instanceof Error ? error : undefined });
    }
    throw error;
  }
}
