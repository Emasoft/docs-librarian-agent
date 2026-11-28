/**
 * TRDD-U2RD1RG6 increment 1 - source table, slug parse, page-list extraction and selection.
 *
 * Fixtures in tests/fixtures/apple-sdk/ are the real index files recorded from developer.apple.com on 2026-11-01, trimmed
 * to identifier, title, topicSections and the references of the listed pages. No public network is used.
 */

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { ErrorType, type AppError } from '../../../src/types/error.js';
import {
  APPLE_SDK_PLATFORM_SOURCE,
  APPLE_SDK_SOURCES,
  extractPageList,
  formatKey,
  loadPageList,
  parseSlug,
  parseVersionSpec,
  selectLatest,
  selectRange,
  selectVersion,
  type AppleSdkPageList,
  type AppleSdkSourceId,
} from '../../../src/tools/apple-sdk/apple-sdk-index.js';
import { classifySwiftTitle, SWIFT_PREFIXED_NON_TOOLCHAIN_TITLES, SWIFT_TOOLCHAIN_TITLES } from '../../../src/tools/apple-sdk/apple-sdk-swift-titles.js';
import { logger } from '../../../src/utils/logger.js';

const FIXTURES = path.join(__dirname, '../../fixtures/apple-sdk');
const readFixture = (name: string): unknown => JSON.parse(readFileSync(path.join(FIXTURES, name), 'utf8')) as unknown;
const SOURCES = Object.keys(APPLE_SDK_SOURCES) as AppleSdkSourceId[];
const listOf = (source: AppleSdkSourceId): AppleSdkPageList => extractPageList(source, readFixture(`${source}-release-notes.index.json`));
const keys = (pages: { key: Parameters<typeof formatKey>[0] }[]): string[] => pages.map(p => formatKey(p.key));

/** Every index entry is either parsed or excluded with a named reason; the counts are what the fixtures hold today. */
const EXPECTED: Record<AppleSdkSourceId, { entries: number; excluded: number; newest: string; oldest: string }> = {
  'ios-ipados': { entries: 62, excluded: 0, newest: '27.2', oldest: '12' },
  macos: { entries: 62, excluded: 8, newest: '27.2', oldest: '10.14' },
  watchos: { entries: 55, excluded: 0, newest: '27.2', oldest: '5' },
  tvos: { entries: 57, excluded: 1, newest: '27.2', oldest: '12' },
  visionos: { entries: 20, excluded: 0, newest: '27.2', oldest: '1' },
  xcode: { entries: 61, excluded: 0, newest: '27.2', oldest: '10' },
  safari: { entries: 43, excluded: 0, newest: '27.2', oldest: '12' },
};

describe('all slugs of all seven recorded indexes', () => {
  it.each(SOURCES)('%s: every entry is parsed or excluded with a named reason, none unparsed', source => {
    const list = listOf(source);
    const want = EXPECTED[source];
    expect(list.pages.length + list.excluded.length).toBe(want.entries);
    expect(list.excluded).toHaveLength(want.excluded);
    expect(list.excluded.filter(e => e.reason === 'unparsed slug' || e.reason.trim() === '')).toEqual([]);
    expect(formatKey(list.pages[0].key)).toBe(want.newest);
    expect(formatKey(list.pages[list.pages.length - 1].key)).toBe(want.oldest);
  });

  it('names the exclusions and keeps the odd pages', () => {
    const macos = listOf('macos');
    expect(macos.excluded.map(e => e.slug).sort()).toEqual([
      'appkit-release-notes-for-macos-10_14',
      'appkit-release-notes-for-macos-11',
      'appkit-release-notes-for-macos-12',
      'appkit-release-notes-for-macos-13',
      'appkit-release-notes-for-macos-14',
      'foundation-release-notes',
      'macos-big-sur-11_0_1-ios-ipados-apps-on-mac-release-notes',
      'macos-big-sur-11_0_1-universal-apps-release-notes',
    ]);
    expect(keys(macos.pages)).toContain('10.14.4');
    expect(keys(macos.pages)).toContain('12.0.1');
    expect(listOf('tvos').excluded[0].slug).toBe('tvos-26_6_beat-release-notes');
    expect(listOf('ios-ipados').excluded).toEqual([]);
    expect(keys(listOf('safari').pages)).toContain('13.1');
    expect(listOf('visionos').pages.find(p => p.slug === 'visionos-release-notes')?.key).toEqual({ major: 1, minor: 0, patch: 0 });
  });

  it('builds page and data URLs from the index reference, in the directory Apple serves', () => {
    const page = listOf('xcode').pages[0];
    expect(page.pageUrl).toBe('https://developer.apple.com/documentation/xcode-release-notes/xcode-27_2-release-notes');
    expect(page.dataUrl).toBe('https://developer.apple.com/tutorials/data/documentation/xcode-release-notes/xcode-27_2-release-notes.json');
    expect(page.title).toMatch(/27\.2/);
  });

  it('logs a warning and reports an unknown slug as excluded instead of guessing', () => {
    const warn = jest.spyOn(logger, 'warn');
    try {
      const doc = {
        topicSections: [{ identifiers: ['doc://x/a', 'doc://x/b'] }],
        references: {
          'doc://x/a': { url: '/documentation/watchos-release-notes/watchos-9-release-notes', title: 'watchOS 9' },
          'doc://x/b': { url: '/documentation/watchos-release-notes/watchos-future-edition', title: 'odd' },
        },
      };
      const list = extractPageList('watchos', doc);
      expect(list.excluded).toEqual([{ slug: 'watchos-future-edition', reason: 'unparsed slug' }]);
      expect(warn).toHaveBeenCalledTimes(1);
    } finally {
      warn.mockRestore();
    }
  });

  it.each([{}, { topicSections: [], references: 3 }, { references: {} }])('rejects an index with no topicSections or references %#', doc => {
    expect(() => extractPageList('xcode', doc)).toThrow(expect.objectContaining({ type: ErrorType.PARSE_ERROR }));
  });
});

describe('parseSlug', () => {
  it.each([
    ['ios-ipados', 'ios-ipados-14_5_1-release-notes', '14.5.1'],
    ['ios-ipados', 'IOS-16_1-release-notes', '16.1'],
    ['macos', 'macos-mojave_10_14_4-release-notes', '10.14.4'],
    ['macos', 'macos-big-sur-11_5-release-notes', '11.5'],
    ['safari', 'safari-13_1-release_notes', '13.1'],
    ['xcode', 'xcode-26_0_1-release-notes', '26.0.1'],
  ] as const)('%s %s -> %s', (source, slug, expected) => {
    const parsed = parseSlug(source, slug);
    expect(parsed.kind === 'page' && formatKey(parsed.key)).toBe(expected);
  });

  it('keeps "26" distinct from "26.0" only in specs, both being the major page key', () => {
    const parsed = parseSlug('xcode', 'xcode-26-release-notes');
    expect(parsed).toEqual({ kind: 'page', key: { major: 26, minor: 0, patch: 0 } });
  });

  // WHY (TRDD-MK1FVPR7): the macOS prefix became macos(?:[-_][a-z][a-z-]*)? to drop a nested
  // repeated group. Checked against the live index on 2026-11-28 (63 slugs, 0 parse changes);
  // these pin the cases that rewrite could shift: a multi-word codename, a codename next to a
  // separator before the version, and the one deliberate widening (a doubled hyphen in the codename).
  it.each([
    ['macos-monterey-12_0_1-release-notes', '12.0.1'],
    ['macos-big-sur-11-release-notes', '11'],
    ['macos-sonoma-14_4-release_notes', '14.4'],
    ['macos-foo--bar-15-release-notes', '15'],
  ] as const)('macOS codename slug %s -> %s', (slug, expected) => {
    const parsed = parseSlug('macos', slug);
    expect(parsed.kind === 'page' && formatKey(parsed.key)).toBe(expected);
  });

  it('does not take a version-less codename slug as a page', () => {
    expect(parseSlug('macos', 'macos-big-sur-release-notes')).toEqual({ kind: 'unparsed' });
  });
});
describe('platform table', () => {
  it('maps iOS and iPadOS to one source and every platform to a known source', () => {
    expect(APPLE_SDK_PLATFORM_SOURCE.ios).toBe(APPLE_SDK_PLATFORM_SOURCE.ipados);
    for (const source of Object.values(APPLE_SDK_PLATFORM_SOURCE)) {
      expect(SOURCES).toContain(source);
    }
  });
});

describe('selection on the recorded iOS & iPadOS index', () => {
  const list = listOf('ios-ipados');

  it('latest is by numeric key, not index order', () => {
    expect(keys(selectLatest(list, 3, 'ios'))).toEqual(['27.2', '27', '26.6']);
  });

  it('X is the whole series; X.0 is the major page only', () => {
    expect(keys(selectVersion(list, parseVersionSpec('26'), 'ios'))).toEqual(['26.6', '26.5', '26.4', '26.3', '26.2', '26.1', '26']);
    expect(keys(selectVersion(list, parseVersionSpec('26.0'), 'ios'))).toEqual(['26']);
  });

  it('an exact X.Y.Z matches a listed patch page', () => {
    expect(keys(selectVersion(list, parseVersionSpec('14.5.1'), 'ios'))).toEqual(['14.5.1']);
  });

  it('NOT_FOUND for a patch with no page names the nearest earlier page and gives a ready call', () => {
    const error = (() => {
      try {
        selectVersion(list, parseVersionSpec('18.3.1'), 'ios');
      } catch (e) {
        return e as AppError;
      }
      throw new Error('expected a throw');
    })();
    expect(error.type).toBe(ErrorType.NOT_FOUND);
    expect(error.message).toContain('Apple published no notes page for 18.3.1; the nearest earlier page is 18.3');
    expect(error.suggestions?.[0]).toContain('"version":"18.3"');
  });

  it('uses the exact wording when the nearest earlier page is another minor', () => {
    expect(() => selectVersion(list, parseVersionSpec('26.7.2'), 'ios')).toThrow(
      'Apple published no notes page for 26.7.2; the nearest earlier page is 26.6, and it does not cover 26.7.x.',
    );
  });

  it('NOT_FOUND below the oldest page says no earlier page is listed', () => {
    expect(() => selectVersion(list, parseVersionSpec('9.1'), 'ios')).toThrow(/no earlier page is listed; listed pages span 12 to 27\.2/);
  });

  it('NOT_FOUND for a series nobody published', () => {
    expect(() => selectVersion(list, parseVersionSpec('99'), 'ios')).toThrow(expect.objectContaining({ type: ErrorType.NOT_FOUND }));
  });

  it('ranges are inclusive, a major bound covers its whole series, and ends may be open', () => {
    expect(keys(selectRange(list, parseVersionSpec('26.4'), parseVersionSpec('26.6'), 'ios'))).toEqual(['26.6', '26.5', '26.4']);
    expect(keys(selectRange(list, parseVersionSpec('26'), parseVersionSpec('26'), 'ios'))).toHaveLength(7);
    expect(keys(selectRange(list, parseVersionSpec('27'), null, 'ios'))).toEqual(['27.2', '27']);
    expect(keys(selectRange(list, null, parseVersionSpec('12.1'), 'ios'))).toEqual(['12.1.3', '12.1.1', '12.1', '12']);
  });

  it('an empty range is NOT_FOUND with the listed span', () => {
    expect(() => selectRange(list, parseVersionSpec('40'), null, 'ios')).toThrow(/listed pages span 12 to 27\.2/);
  });
});

describe('version spec parsing', () => {
  it.each(['26.4 beta 3', 'v26', '', 'latest', '26..27', '26.4.1.2', 'two'])('rejects "%s" without guessing', text => {
    expect(() => parseVersionSpec(text)).toThrow(expect.objectContaining({ type: ErrorType.INVALID_INPUT }));
  });
});

describe('loadPageList', () => {
  it('fetches the platform source index through the seam and extracts the list', async () => {
    const body = readFileSync(path.join(FIXTURES, 'watchos-release-notes.index.json'), 'utf8');
    const urls: string[] = [];
    const impl = (async (input: string | URL) => {
      urls.push(String(input));
      return new Response(body, { status: 200 });
    }) as typeof fetch;
    const list = await loadPageList('watchos', { fetchImpl: impl });
    expect(urls).toEqual(['https://developer.apple.com/tutorials/data/documentation/watchos-release-notes.json']);
    expect(formatKey(list.pages[0].key)).toBe('27.2');
  });
});

describe('Swift titles in the Xcode release notes', () => {
  const h3 = readFixture('xcode-h3-titles.json') as Record<string, string[]>;
  const swiftTitles = [...new Set(Object.values(h3).flat().filter(t => t.toLowerCase().startsWith('swift')))];

  it('covers all 61 Xcode pages and finds Swift-prefixed titles', () => {
    expect(Object.keys(h3)).toHaveLength(61);
    expect(swiftTitles.length).toBeGreaterThan(10);
  });

  it('classifies every Swift-prefixed H3 title as toolchain xor non-toolchain', () => {
    const toolchain: readonly string[] = SWIFT_TOOLCHAIN_TITLES;
    const other: readonly string[] = SWIFT_PREFIXED_NON_TOOLCHAIN_TITLES;
    const unclassified = swiftTitles.filter(t => classifySwiftTitle(t) === 'unclassified');
    expect(unclassified).toEqual([]);
    expect(toolchain.filter(t => other.includes(t))).toEqual([]);
  });

  it('lists no title that is absent from the fixtures', () => {
    for (const title of [...SWIFT_TOOLCHAIN_TITLES, ...SWIFT_PREFIXED_NON_TOOLCHAIN_TITLES]) {
      expect(swiftTitles).toContain(title);
    }
  });
});


describe('classifySwiftTitle', () => {
  it.each(['SwiftUI', 'SwiftData', 'Swift Refactoring'])('%s is not toolchain', title => {
    expect(classifySwiftTitle(title)).toBe('framework');
  });

  it.each(['Swift Compiler', 'Swift Package Manager', 'Swift 6', 'Swift 5.10', 'Swift'])('%s is toolchain', title => {
    expect(classifySwiftTitle(title)).toBe('toolchain');
  });

  it('reports a title in neither list as unclassified', () => {
    expect(classifySwiftTitle('Swift Testing')).toBe('unclassified');
  });
});

describe('platform variants on the recorded iOS & iPadOS index', () => {
  const list = listOf('ios-ipados');
  const titleOf = (platform: 'ios' | 'ipados', version: string): string[] => selectVersion(list, parseVersionSpec(version), platform).map(p => p.title);

  it('keeps both variants of 16 in the list with unique keys per variant', () => {
    expect(list.pages.filter(p => p.key.major === 16 && p.key.minor === 0).map(p => [p.slug, p.variant])).toEqual(
      expect.arrayContaining([
        ['ios-16-release-notes', 'shared'],
        ['ipados-16-release-notes', 'ipados-only'],
      ]),
    );
    expect(list.excluded).toEqual([]);
  });

  it('ipados 16 serves the iPadOS 16 page, ios 16 serves the iOS 16 page', () => {
    expect(titleOf('ipados', '16.0')).toEqual(['iPadOS 16 Release Notes']);
    expect(titleOf('ios', '16.0')).toEqual(['iOS 16 Release Notes']);
  });

  it('ios never gets an ipados-only page in any selection', () => {
    expect(selectLatest(list, 100, 'ios').some(p => p.variant === 'ipados-only')).toBe(false);
    expect(selectRange(list, parseVersionSpec('16'), parseVersionSpec('16'), 'ios').some(p => p.variant === 'ipados-only')).toBe(false);
  });

  it('ipados serves the shared page on a key with no iPadOS page and labels pages below 13.1', () => {
    expect(titleOf('ipados', '16.1')).toEqual(['iOS 16.1 Release Notes']);
    const old = selectVersion(list, parseVersionSpec('12.4'), 'ipados')[0];
    expect(old.note).toBe('iPadOS did not exist before 13.1; this is the iOS page');
    expect(selectVersion(list, parseVersionSpec('14.5.1'), 'ipados')[0].note).toBeUndefined();
  });
});

describe('range bounds are exact', () => {
  const list = listOf('ios-ipados');

  it('a patch bound is exact on both ends', () => {
    expect(keys(selectRange(list, parseVersionSpec('12.1.1'), parseVersionSpec('12.1.3'), 'ios'))).toEqual(['12.1.3', '12.1.1']);
    expect(keys(selectRange(list, parseVersionSpec('12.1.3'), parseVersionSpec('12.1.3'), 'ios'))).toEqual(['12.1.3']);
  });

  it('a reversed range is INVALID_INPUT', () => {
    expect(() => selectRange(list, parseVersionSpec('26.6'), parseVersionSpec('26.4'), 'ios')).toThrow(
      expect.objectContaining({ type: ErrorType.INVALID_INPUT, message: expect.stringContaining('range is reversed') }),
    );
  });
});

describe('extraction rules', () => {
  const ref = (slug: string, title = 't'): { url: string; title: string } => ({ url: `/documentation/s/${slug}`, title });

  it('keeps the primary-prefix page and names the duplicate, whatever the index order', () => {
    for (const order of [['a', 'b'], ['b', 'a']]) {
      const refs: Record<string, { url: string; title: string }> = { a: ref('ios-18-release-notes'), b: ref('ios-ipados-18-release-notes') };
      const list = extractPageList('ios-ipados', { topicSections: [{ identifiers: order }], references: refs });
      expect(list.pages.map(p => p.slug)).toEqual(['ios-ipados-18-release-notes']);
      expect(list.excluded).toEqual([{ slug: 'ios-18-release-notes', reason: 'duplicate of ios-ipados-18-release-notes on 18' }]);
    }
  });

  it('keeps the first listed page of a duplicate when neither is primary', () => {
    const doc = { topicSections: [{ identifiers: ['a', 'b'] }], references: { a: ref('xcode-9-release-notes'), b: ref('xcode-9_0-release-notes') } };
    const list = extractPageList('xcode', doc);
    expect(list.pages.map(p => p.slug)).toEqual(['xcode-9-release-notes']);
    expect(list.excluded).toEqual([{ slug: 'xcode-9_0-release-notes', reason: 'duplicate of xcode-9-release-notes on 9' }]);
  });

  it('excludes an unusable reference by name instead of throwing', () => {
    const doc = { topicSections: [{ identifiers: ['x', 'ok', 'bad-url'] }], references: { ok: ref('xcode-9-release-notes'), 'bad-url': { url: '/somewhere/else', title: 't' } } };
    const list = extractPageList('xcode', doc);
    expect(list.pages).toHaveLength(1);
    expect(list.excluded).toEqual([
      { slug: 'x', reason: 'unusable reference' },
      { slug: 'bad-url', reason: 'unusable reference' },
    ]);
  });

  it('accepts any macOS codename and still excludes AppKit and Foundation topic pages', () => {
    const doc = {
      topicSections: [{ identifiers: ['a', 'b', 'c', 'd'] }],
      references: {
        a: ref('macos-monterey-12_3-release-notes'),
        b: ref('macos-some-future-name-30_1-release-notes'),
        c: ref('appkit-release-notes-for-macos-30'),
        d: ref('foundation-release-notes'),
      },
    };
    const list = extractPageList('macos', doc);
    expect(keys(list.pages)).toEqual(['30.1', '12.3']);
    expect(list.excluded.map(e => e.slug)).toEqual(['appkit-release-notes-for-macos-30', 'foundation-release-notes']);
  });

  it('sorts by numeric key even when the index lists an older major first', () => {
    const doc = {
      topicSections: [{ identifiers: ['old'] }, { identifiers: ['new', 'mid'] }],
      references: { old: ref('xcode-9-release-notes'), new: ref('xcode-30_2-release-notes'), mid: ref('xcode-30-release-notes') },
    };
    const list = extractPageList('xcode', doc);
    expect(keys(list.pages)).toEqual(['30.2', '30', '9']);
    expect(keys(selectLatest(list, 1, 'xcode'))).toEqual(['30.2']);
    expect(keys(selectVersion(list, parseVersionSpec('30'), 'xcode'))).toEqual(['30.2', '30']);
  });

  it('lists tvOS 26.6 beside its excluded typo slug', () => {
    expect(keys(listOf('tvos').pages)).toContain('26.6');
  });
});
