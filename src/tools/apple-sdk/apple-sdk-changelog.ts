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
  kind?: string;
}

export interface AppleSdkChangelogOptions {
  /** Test seam; defaults to the global fetch. */
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
  /** Defaults to APPLE_SDK_RESPONSE_CHAR_LIMIT. */
  charLimit?: number;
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
  /** True when the caller passed every Swift toolchain title: the apple-swift-changelog skill's list. */
  swiftList: boolean;
}

function frameworkFilterOf(request: AppleSdkChangelogRequest): FrameworkFilter | null {
  const list = frameworkList(request);
  if (list.length === 0) {
    return null;
  }
  const titles = new Set(list.map(t => t.trim().toLowerCase()));
  return { titles, swiftList: SWIFT_TOOLCHAIN_TITLES.every(t => titles.has(t.toLowerCase())) };
}

function matchSection(section: ParsedSection, filter: FrameworkFilter): SectionMatch | null {
  const lower = section.framework.trim().toLowerCase();
  if (filter.titles.has(lower)) {
    return 'match';
  }
  if (filter.swiftList && lower.startsWith('swift')) {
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

function renderSection(section: ParsedSection, match: SectionMatch | null, kindFilter: string | undefined): string | null {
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
  for (const kind of kinds) {
    lines.push(`#### ${kind.kind}`);
    let previous: 'bullet' | 'note' | null = null;
    const body: string[] = [];
    for (const entry of kind.entries) {
      const text = entry.type === 'bullet' ? `- ${indentContinuation(entry.text, 2)}` : entry.text;
      // Consecutive bullets form one list; a note is its own block.
      body.push(previous === 'bullet' && entry.type === 'bullet' ? `\n${text}` : `\n\n${text}`);
      previous = entry.type;
    }
    lines.push(body.join('').replace(/^\n+/, ''));
  }
  return lines.join('\n\n');
}

function prereleaseLabel(prerelease: Prerelease | null, isNewest: boolean): string {
  // WHY the newest-page rule (D-PRERELEASE): a flagged older page (visionos-1_3 says "1.3 RC SDK") is stale wording, not a prerelease; only the newest page of a source can still be one.
  if (prerelease === null || !isNewest) {
    return '';
  }
  return prerelease === 'beta' ? ' (beta)' : ' (release candidate)';
}

function renderPage(page: AppleSdkPage, parsed: ParsedPage, newestSlug: string, request: AppleSdkChangelogRequest, filter: FrameworkFilter | null): string {
  const parts = [`## ${parsed.title}${prereleaseLabel(parsed.prerelease, page.slug === newestSlug)}`, `Source: ${page.pageUrl}`];
  if (page.note !== undefined) {
    parts.push(`Note: ${page.note}.`);
  }
  if (parsed.overview !== '') {
    parts.push(parsed.overview);
  }
  const sections: string[] = [];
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
  if (sections.length === 0) {
    parts.push(filter === null && request.kind === undefined ? 'This page has no framework sections.' : 'No section of this page matches the framework or kind filter.');
  }
  return [...parts, ...sections].join('\n\n');
}

function filtersClause(request: AppleSdkChangelogRequest): string {
  const frameworks = frameworkList(request);
  return `${frameworks.length > 0 ? `; framework: ${frameworks.join(', ')}` : ''}${request.kind === undefined ? '' : `; kind: ${request.kind}`}`;
}

function readyCall(page: AppleSdkPage, request: AppleSdkChangelogRequest): string {
  const args = [`"platform":"${request.platform}"`, `"version":"${formatExactKey(page.key)}"`];
  if (request.framework !== undefined) {
    args.push(`"framework":${JSON.stringify(request.framework)}`);
  }
  if (request.kind !== undefined) {
    args.push(`"kind":${JSON.stringify(request.kind)}`);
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
  const base = `${label} release notes, ${shown.length} page${shown.length === 1 ? '' : 's'}${total > shown.length ? ` of ${total} selected` : ''}: ${shown.map(p => formatKey(p.key)).join(', ')}; source: https://developer.apple.com/documentation/${APPLE_SDK_PLATFORM_SOURCE[request.platform]}-release-notes; ${excluded} index ${excluded === 1 ? 'entry' : 'entries'} excluded${filtersClause(request)}.`;
  const line = platformLine(request.platform);
  return line === '' ? base : `${base}\n${line}`;
}

/** Page sections newest first under the character budget; the header and the not-shown list count against it. */
function assemble(selected: AppleSdkPage[], sections: string[], list: AppleSdkPageList, request: AppleSdkChangelogRequest, charLimit: number): string {
  const build = (k: number): string => {
    const parts = [renderHeader(selected.slice(0, k), selected.length, list, request), ...sections.slice(0, k)];
    if (k < selected.length) {
      const omitted = selected.slice(k);
      parts.push(`Not shown (size limit): ${omitted.length} page${omitted.length === 1 ? '' : 's'}. Read each with:\n${omitted.map(p => `- ${formatExactKey(p.key)}: ${readyCall(p, request)}`).join('\n')}`);
    }
    return parts.join('\n\n');
  };
  for (let k = selected.length; k >= 1; k -= 1) {
    const out = build(k);
    if (out.length <= charLimit) {
      return out;
    }
  }
  throw invalid(
    `The newest selected page (${formatKey(selected[0].key)}), together with the header and the not-shown list, does not fit the ${charLimit.toLocaleString('en-US')}-character response limit; a page is never cut.`,
    ['Narrow it with framework or kind, e.g. {"platform":"' + request.platform + '","version":"' + formatExactKey(selected[0].key) + '","kind":"New Features"}.'],
  );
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
  const { charLimit = APPLE_SDK_RESPONSE_CHAR_LIMIT } = options;
  // WHY one total deadline: 1 + k requests at a cap of 4 in flight could otherwise run for several per-request timeouts in a row.
  const deadline = AbortSignal.timeout(REQUEST_CONFIG.TIMEOUT);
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
    const newestSlug = list.pages[0].slug;
    const sections = selected.map((page, index) => renderPage(page, parsed[index], newestSlug, request, filter));
    return assemble(selected, sections, list, request, charLimit);
  } catch (error) {
    if (deadline.aborted && !options.signal?.aborted) {
      throw new AppError({ type: ErrorType.TIMEOUT, message: `The Apple release notes read did not finish within ${REQUEST_CONFIG.TIMEOUT / 1000} seconds.`, suggestions: ['Retry the request.'], originalError: error instanceof Error ? error : undefined });
    }
    throw error;
  }
}
