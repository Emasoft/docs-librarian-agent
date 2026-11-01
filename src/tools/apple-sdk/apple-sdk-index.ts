/**
 * TRDD-U2RD1RG6 increment 1 - the source table, the slug-to-version parse, page-list extraction from Apple's release-notes
 * index, and latest / series / exact / range selection.
 *
 * WHY slugs come from the index and are never constructed: they are irregular (macos-big-sur-11_5, macos-mojave_10_14_4,
 * safari-13_1-release_notes, ipados-16, a tvOS typo slug), so the only safe URL is the one the index lists.
 */

import { AppError, ErrorType } from '../../types/error.js';
import { logger } from '../../utils/logger.js';
import { APPLE_SDK_DATA_BASE, fetchAppleSdkJson, type AppleSdkFetchOptions } from './apple-sdk-fetch.js';

/** Numeric version of a notes page. WHY numeric (major, minor, patch) and not index order: the index lists newest first per major, so "first entry" is not "latest". */
export interface VersionKey {
  major: number;
  minor: number;
  patch: number;
}

/** A version typed by the user: missing parts are null so "26" (the whole series) differs from "26.0" (the major page). */
export interface VersionSpec {
  major: number;
  minor: number | null;
  patch: number | null;
}

interface SourceDef {
  /** Regex source (without anchors) of the slug prefix that precedes the version, e.g. `ios-ipados|ios`. */
  prefix: string;
  /** Slugs with no version in them and the version they stand for. */
  bareSlugs?: Record<string, VersionKey>;
  /** Slugs that are in the index but are not one version's notes page; each carries the named reason shown to the user. */
  excludes: { test: RegExp; reason: string }[];
}

/** One entry per source index file `<id>-release-notes.json`. iOS and iPadOS share one source because Apple publishes one page for both. */
export const APPLE_SDK_SOURCES = {
  'ios-ipados': {
    prefix: 'ios-ipados|ios',
    excludes: [
      // WHY: ipados-16-release-notes sits beside ios-16-release-notes, which already owns key 16.0; two pages on one key would make "version 16" ambiguous.
      { test: /^ipados-/, reason: 'iPadOS-only companion page; the iOS & iPadOS page of the same version is listed' },
    ],
  },
  macos: {
    prefix: 'macos(?:[-_](?:big-sur|catalina|mojave))?',
    excludes: [
      // WHY: the AppKit and Foundation sections are per-framework topic pages, not macOS versions.
      { test: /^(appkit|foundation)-/, reason: 'AppKit/Foundation topic page, not an OS version' },
      // WHY: these two hang off macOS 11.0.1 and would otherwise collide with its page on key 11.0.1.
      { test: /^macos-big-sur-11_0_1-(universal-apps|ios-ipados-apps-on-mac)-/, reason: 'sub-topic page of macOS 11.0.1, which has its own page' },
    ],
  },
  watchos: { prefix: 'watchos', excludes: [] },
  tvos: {
    prefix: 'tvos',
    // WHY: Apple lists this typo slug (tvos-26_6_beat) under the "Articles" section; tvOS 26.6 has its own regular page.
    excludes: [{ test: /_beat-/, reason: 'typo slug listed under Articles, not a tvOS version page' }],
  },
  visionos: {
    prefix: 'visionos',
    // WHY: visionOS 1.0 has no version in its slug (its page says the SDK ships with Xcode 15.2).
    bareSlugs: { 'visionos-release-notes': { major: 1, minor: 0, patch: 0 } },
    excludes: [],
  },
  xcode: { prefix: 'xcode', excludes: [] },
  safari: { prefix: 'safari', excludes: [] },
} as const satisfies Record<string, SourceDef>;

export type AppleSdkSourceId = keyof typeof APPLE_SDK_SOURCES;

/** Tool `platform` value to source. WHY iOS and iPadOS map to one source: Apple serves one page titled "iOS & iPadOS x.y Release Notes". */
export const APPLE_SDK_PLATFORM_SOURCE = {
  ios: 'ios-ipados',
  ipados: 'ios-ipados',
  macos: 'macos',
  watchos: 'watchos',
  tvos: 'tvos',
  visionos: 'visionos',
  xcode: 'xcode',
  safari: 'safari',
} as const satisfies Record<string, AppleSdkSourceId>;

export type AppleSdkPlatform = keyof typeof APPLE_SDK_PLATFORM_SOURCE;

export function appleSdkIndexUrl(source: AppleSdkSourceId): string {
  return `${APPLE_SDK_DATA_BASE}${source}-release-notes.json`;
}

export type SlugParse = { kind: 'page'; key: VersionKey } | { kind: 'excluded'; reason: string } | { kind: 'unparsed' };

/**
 * Tolerant slug parse: case-insensitive, `-` or `_` as separator (safari-13_1-release_notes), optional codename
 * (macos-big-sur-11_5), version of 1 to 3 numeric parts with missing parts 0. Anything else is `unparsed`, never guessed.
 */
export function parseSlug(source: AppleSdkSourceId, slug: string): SlugParse {
  const def: SourceDef = APPLE_SDK_SOURCES[source];
  const lower = slug.toLowerCase();
  const bare = def.bareSlugs?.[lower];
  if (bare) {
    return { kind: 'page', key: bare };
  }
  for (const rule of def.excludes) {
    if (rule.test.test(lower)) {
      return { kind: 'excluded', reason: rule.reason };
    }
  }
  const match = new RegExp(`^(?:${def.prefix})[-_](\\d+(?:_\\d+){0,2})[-_]release[-_]notes$`).exec(lower);
  if (!match) {
    return { kind: 'unparsed' };
  }
  const [major, minor = 0, patch = 0] = match[1].split('_').map(Number);
  return { kind: 'page', key: { major, minor, patch } };
}

/** "27", "27.2", "26.4.1": the patch is shown only when non-zero, the minor whenever the key is not a major page. */
export function formatKey(key: VersionKey): string {
  if (key.patch !== 0) {
    return `${key.major}.${key.minor}.${key.patch}`;
  }
  return key.minor !== 0 ? `${key.major}.${key.minor}` : `${key.major}`;
}

export function compareKeys(a: VersionKey, b: VersionKey): number {
  return a.major - b.major || a.minor - b.minor || a.patch - b.patch;
}

/** Parse "26", "26.4" or "26.4.1"; anything else is INVALID_INPUT (no guessing of betas, words or dates). */
export function parseVersionSpec(text: string): VersionSpec {
  const match = /^(\d+)(?:\.(\d+))?(?:\.(\d+))?$/.exec(text.trim());
  if (!match) {
    throw new AppError({
      type: ErrorType.INVALID_INPUT,
      message: `"${text}" is not a version. Accepted forms: X, X.Y or X.Y.Z (digits only).`,
      suggestions: ['Beta suffixes are not accepted: a beta is an in-place edit of the X.Y page, so ask for X.Y.'],
    });
  }
  return { major: Number(match[1]), minor: match[2] === undefined ? null : Number(match[2]), patch: match[3] === undefined ? null : Number(match[3]) };
}

/** One notes page of one source. */
export interface AppleSdkPage {
  slug: string;
  key: VersionKey;
  /** Title from the index reference, e.g. "iOS & iPadOS 27.2 Release Notes". */
  title: string;
  /** Human-openable page URL. */
  pageUrl: string;
  /** JSON data URL of the page. */
  dataUrl: string;
}

export interface AppleSdkPageList {
  source: AppleSdkSourceId;
  /** Newest first by numeric key. */
  pages: AppleSdkPage[];
  /** Index entries that are not one version's page, each with its named reason. */
  excluded: { slug: string; reason: string }[];
}

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseFail(source: AppleSdkSourceId, detail: string): AppError {
  return new AppError({ type: ErrorType.PARSE_ERROR, message: `Apple ${source} release-notes index has an unexpected shape: ${detail}.` });
}

/**
 * Extract the page list from an index document: every identifier of `topicSections[]`, resolved through `references`
 * (WHY the reference url and not the doc:// id: the url carries the exact directory and slug case Apple serves).
 * A slug that is neither a page nor a known exclusion is logged and reported as excluded 'unparsed slug', never guessed.
 * Two pages on one key throw: selection by version would be ambiguous.
 */
export function extractPageList(source: AppleSdkSourceId, indexJson: unknown): AppleSdkPageList {
  if (!isRecord(indexJson) || !Array.isArray(indexJson.topicSections) || !isRecord(indexJson.references)) {
    throw parseFail(source, 'topicSections or references missing');
  }
  const references = indexJson.references;
  const pages: AppleSdkPage[] = [];
  const excluded: { slug: string; reason: string }[] = [];
  const seenIds = new Set<string>();
  for (const section of indexJson.topicSections) {
    if (!isRecord(section) || !Array.isArray(section.identifiers)) {
      throw parseFail(source, 'a topic section has no identifiers list');
    }
    for (const id of section.identifiers) {
      if (typeof id !== 'string') {
        throw parseFail(source, 'a topic identifier is not a string');
      }
      if (seenIds.has(id)) {
        continue;
      }
      seenIds.add(id);
      const ref = references[id];
      const urlMatch = isRecord(ref) && typeof ref.url === 'string' ? /^\/documentation\/([^/]+)\/([^/]+)$/.exec(ref.url) : null;
      if (!isRecord(ref) || !urlMatch || typeof ref.title !== 'string') {
        throw parseFail(source, `identifier ${id} has no usable reference (url /documentation/<dir>/<slug> and title)`);
      }
      const [, dir, slug] = urlMatch;
      const parsed = parseSlug(source, slug);
      if (parsed.kind === 'excluded') {
        excluded.push({ slug, reason: parsed.reason });
      } else if (parsed.kind === 'unparsed') {
        logger.warn(`apple-sdk: slug "${slug}" in the ${source} index is not a recognised version page; skipped`);
        excluded.push({ slug, reason: 'unparsed slug' });
      } else {
        pages.push({ slug, key: parsed.key, title: ref.title, pageUrl: `https://developer.apple.com/documentation/${dir}/${slug}`, dataUrl: `${APPLE_SDK_DATA_BASE}${dir}/${slug}.json` });
      }
    }
  }
  pages.sort((a, b) => compareKeys(b.key, a.key));
  for (let i = 1; i < pages.length; i++) {
    if (compareKeys(pages[i - 1].key, pages[i].key) === 0) {
      throw parseFail(source, `pages ${pages[i - 1].slug} and ${pages[i].slug} share version ${formatKey(pages[i].key)}`);
    }
  }
  return { source, pages, excluded };
}

/** Fetch the live index of a platform's source and extract its page list. */
export async function loadPageList(platform: AppleSdkPlatform, options: AppleSdkFetchOptions = {}): Promise<AppleSdkPageList> {
  const source: AppleSdkSourceId = APPLE_SDK_PLATFORM_SOURCE[platform];
  return extractPageList(source, await fetchAppleSdkJson(appleSdkIndexUrl(source), options));
}

/** The newest `count` pages by numeric key. */
export function selectLatest(list: AppleSdkPageList, count: number): AppleSdkPage[] {
  return list.pages.slice(0, count);
}

function span(list: AppleSdkPageList): string {
  const { pages } = list;
  return pages.length === 0 ? 'no pages are listed' : `listed pages span ${formatKey(pages[pages.length - 1].key)} to ${formatKey(pages[0].key)}`;
}

function notFound(message: string, suggestions: string[]): AppError {
  return new AppError({ type: ErrorType.NOT_FOUND, message, suggestions });
}

/**
 * Select by version spec. `X` is the whole series (every X.* page, newest first); `X.Y` and `X.Y.Z` are the exact page
 * with that key (`X.0` is the major page; missing parts are 0). Otherwise NOT_FOUND names the nearest earlier page and
 * gives a ready call. WHY exact and no rounding to the minor page: Apple lists a patch page only when it published one,
 * so serving 18.3 for a request of 18.3.1 would present other text as the answer.
 */
export function selectVersion(list: AppleSdkPageList, spec: VersionSpec, platform: AppleSdkPlatform): AppleSdkPage[] {
  if (spec.minor === null) {
    const series = list.pages.filter(p => p.key.major === spec.major);
    if (series.length === 0) {
      throw notFound(`Apple published no ${platform} notes pages for ${spec.major}; ${span(list)}.`, [`Ask for a listed version, e.g. {"platform":"${platform}","latest":1}.`]);
    }
    return series;
  }
  const key: VersionKey = { major: spec.major, minor: spec.minor, patch: spec.patch ?? 0 };
  const exact = list.pages.find(p => compareKeys(p.key, key) === 0);
  if (exact) {
    return [exact];
  }
  const wanted = formatKey(key);
  const earlier = list.pages.find(p => compareKeys(p.key, key) < 0);
  if (!earlier) {
    throw notFound(`Apple published no notes page for ${wanted}, and no earlier page is listed; ${span(list)}.`, [`Ask for a listed version, e.g. {"platform":"${platform}","latest":1}.`]);
  }
  const nearest = formatKey(earlier.key);
  const sameMinor = earlier.key.major === key.major && earlier.key.minor === key.minor;
  const message = sameMinor
    ? `Apple published no notes page for ${wanted}; the nearest earlier page is ${nearest}, which belongs to the same ${key.major}.${key.minor} series (patch releases usually have no notes page of their own).`
    : `Apple published no notes page for ${wanted}; the nearest earlier page is ${nearest}, and it does not cover ${key.major}.${key.minor}.x.`;
  throw notFound(message, [`Ask for the nearest page: {"platform":"${platform}","version":"${nearest}"}.`]);
}

/**
 * Inclusive range over listed pages, newest first. A bound `X` means the whole series: from X starts at X.0, to X ends
 * after the last X.* page. `X.Y` as `to` includes X.Y and its patch pages; a patch bound is rounded to its minor (the
 * caller reports the rounding). WHY open ends are allowed: "from 26" and "to 18" are natural asks.
 */
export function selectRange(list: AppleSdkPageList, from: VersionSpec | null, to: VersionSpec | null, platform: AppleSdkPlatform): AppleSdkPage[] {
  const lower: VersionKey | null = from && { major: from.major, minor: from.minor ?? 0, patch: 0 };
  const upper: VersionKey | null = to && { major: to.major, minor: to.minor ?? Number.MAX_SAFE_INTEGER, patch: Number.MAX_SAFE_INTEGER };
  const picked = list.pages.filter(p => (lower === null || compareKeys(p.key, lower) >= 0) && (upper === null || compareKeys(p.key, upper) <= 0));
  if (picked.length === 0) {
    throw notFound(`No ${platform} notes page falls in the requested range; ${span(list)}.`, [`Ask for a range inside the listed span, e.g. {"platform":"${platform}","latest":3}.`]);
  }
  return picked;
}
