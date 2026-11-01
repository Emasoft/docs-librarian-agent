/**
 * TRDD-U2RD1RG6 increment 3 - get_apple_sdk_changelog: modes, filters, size cap, prerelease labels, list indent, wording.
 *
 * The real selection, fetch, parse and render code runs against a fake Apple server injected through fetchImpl (no public
 * network). The fake source is an Xcode-shaped index of 8 pages: 27, 26.4, 26.3, 26.2.1, 26.2, 26, 25, 24.5.
 */

import { ErrorType, type AppError } from '../../../src/types/error.js';
import { APPLE_SDK_DATA_BASE } from '../../../src/tools/apple-sdk/apple-sdk-fetch.js';
import { readAppleSdkChangelog, type AppleSdkChangelogRequest } from '../../../src/tools/apple-sdk/apple-sdk-changelog.js';
import { SWIFT_TOOLCHAIN_TITLES } from '../../../src/tools/apple-sdk/apple-sdk-swift-titles.js';
import { APPLE_SDK_MAX_CONCURRENT_PAGE_FETCHES } from '../../../src/utils/constants.js';

const text = (t: string): unknown => ({ type: 'text', text: t });
const para = (t: string): unknown => ({ type: 'paragraph', inlineContent: [text(t)] });
const heading = (level: number, t: string): unknown => ({ type: 'heading', level, text: t, anchor: t.replace(/\W+/g, '-') });
type Section = { framework: string; kinds: Record<string, unknown[][]> };

/** A DocC-shaped release-notes page: Overview, then H3 framework, H4 kind, a list whose items are block arrays. */
function pageJson(title: string, overview: string, sections: Section[]): unknown {
  const content: unknown[] = [heading(2, 'Overview'), para(overview)];
  for (const section of sections) {
    content.push(heading(3, section.framework));
    for (const [kind, items] of Object.entries(section.kinds)) {
      content.push(heading(4, kind), { type: 'unorderedList', items: items.map(blocks => ({ content: blocks })) });
    }
  }
  return { metadata: { title }, primaryContentSections: [{ kind: 'content', content }], references: {} };
}

const slugOf = (v: string): string => `xcode-${v.replace(/\./g, '_')}-release-notes`;
const defaultSections = (v: string): Section[] => [
  { framework: 'SwiftUI', kinds: { 'New Features': [[para(`SwiftUI feature ${v}`)]], 'Resolved Issues': [[para(`SwiftUI fix ${v}`)]] } },
  { framework: 'Swift Compiler', kinds: { 'Known Issues': [[para(`compiler issue ${v}`)]] } },
];

interface FakeSpec {
  source?: string;
  slugs: { slug: string; title: string }[];
  /** Page JSON by slug; a missing slug is served as 404. */
  pages: Record<string, unknown>;
  delayMs?: number;
}

function makeServer(spec: FakeSpec): { fetchImpl: typeof fetch; urls: string[]; maxInFlight: () => number } {
  const source = spec.source ?? 'xcode';
  const dir = `${source}-release-notes`;
  const references: Record<string, unknown> = {};
  const identifiers = spec.slugs.map(({ slug, title }) => {
    const id = `doc://fake/documentation/${dir}/${slug}`;
    references[id] = { url: `/documentation/${dir}/${slug}`, title };
    return id;
  });
  const index = { topicSections: [{ identifiers }], references };
  const urls: string[] = [];
  let inFlight = 0;
  let max = 0;
  const fetchImpl = (async (input: string | URL) => {
    const url = String(input);
    urls.push(url);
    inFlight += 1;
    max = Math.max(max, inFlight);
    try {
      if (spec.delayMs) {
        await new Promise(resolve => setTimeout(resolve, spec.delayMs));
      }
      if (url === `${APPLE_SDK_DATA_BASE}${dir}.json`) {
        return new Response(JSON.stringify(index), { status: 200 });
      }
      const slug = url.slice(`${APPLE_SDK_DATA_BASE}${dir}/`.length).replace(/\.json$/, '');
      return spec.pages[slug] === undefined ? new Response('', { status: 404 }) : new Response(JSON.stringify(spec.pages[slug]), { status: 200 });
    } finally {
      inFlight -= 1;
    }
  }) as typeof fetch;
  return { fetchImpl, urls, maxInFlight: () => max };
}

const VERSIONS = ['27', '26.4', '26.3', '26.2.1', '26.2', '26', '25', '24.5'];

function xcodeServer(extra: Partial<Record<string, unknown>> = {}, delayMs?: number): ReturnType<typeof makeServer> {
  const pages: Record<string, unknown> = {};
  for (const v of VERSIONS) {
    pages[slugOf(v)] = pageJson(`Xcode ${v} Release Notes`, `Xcode ${v} includes updates.`, defaultSections(v));
  }
  Object.assign(pages, extra);
  return makeServer({ slugs: VERSIONS.map(v => ({ slug: slugOf(v), title: `Xcode ${v} Release Notes` })), pages, delayMs });
}

const run = (server: ReturnType<typeof makeServer>, request: Omit<AppleSdkChangelogRequest, 'platform'> & { platform?: AppleSdkChangelogRequest['platform'] }, charLimit?: number): Promise<string> =>
  readAppleSdkChangelog({ platform: 'xcode', ...request }, { fetchImpl: server.fetchImpl, charLimit });
const titlesIn = (out: string): string[] => out.split('\n').filter(l => l.startsWith('## ')).map(l => l.slice(3));
const errorOf = async (promise: Promise<unknown>): Promise<AppError> => {
  try {
    await promise;
  } catch (error) {
    return error as AppError;
  }
  throw new Error('expected the call to fail');
};

describe('modes on a fake source of 8 pages (request count = 1 + k)', () => {
  it('none given means latest 1: the newest page by numeric key, 2 requests', async () => {
    const server = xcodeServer();
    const out = await run(server, {});
    expect(titlesIn(out)).toEqual(['Xcode 27 Release Notes']);
    expect(server.urls).toHaveLength(2);
    expect(out).toContain('Xcode release notes, 1 page: 27;');
  });

  it('latest 3 returns the 3 newest pages, newest first, 4 requests', async () => {
    const server = xcodeServer();
    const out = await run(server, { latest: 3 });
    expect(titlesIn(out)).toEqual(['Xcode 27 Release Notes', 'Xcode 26.4 Release Notes', 'Xcode 26.3 Release Notes']);
    expect(server.urls).toHaveLength(4);
  });

  it('version X is the whole series, X.0 is the major page only, X.Y and X.Y.Z are the exact page', async () => {
    const series = xcodeServer();
    expect(titlesIn(await run(series, { version: '26' }))).toEqual(['Xcode 26.4 Release Notes', 'Xcode 26.3 Release Notes', 'Xcode 26.2.1 Release Notes', 'Xcode 26.2 Release Notes', 'Xcode 26 Release Notes']);
    expect(series.urls).toHaveLength(6);
    expect(titlesIn(await run(xcodeServer(), { version: '26.0' }))).toEqual(['Xcode 26 Release Notes']);
    expect(titlesIn(await run(xcodeServer(), { version: '26.2' }))).toEqual(['Xcode 26.2 Release Notes']);
    expect(titlesIn(await run(xcodeServer(), { version: '26.2.1' }))).toEqual(['Xcode 26.2.1 Release Notes']);
  });

  it('an x.y.z without a page is NOT_FOUND naming the nearest earlier page, with a ready call, after only the index request', async () => {
    const server = xcodeServer();
    const error = await errorOf(run(server, { version: '26.2.2' }));
    expect(error.type).toBe(ErrorType.NOT_FOUND);
    expect(error.message).toContain('Apple published no notes page for 26.2.2; the nearest earlier page is 26.2.1');
    expect(error.suggestions?.join(' ')).toContain('"version":"26.2.1"');
    expect(server.urls).toHaveLength(1);
  });

  it('a not-found spec with a minor prints 26.0, never 26 (26 would mean the whole series)', async () => {
    const error = await errorOf(run(xcodeServer(), { version: '28.0' }));
    expect(error.message).toContain('no notes page for 28.0;');
    expect(error.message).toContain('the nearest earlier page is 27.0,');
    expect(error.message).not.toMatch(/for 28;|page is 27,/);
    expect(error.suggestions?.join(' ')).toContain('"version":"27.0"');
  });

  it('closed, open and series-bound intervals', async () => {
    expect(titlesIn(await run(xcodeServer(), { fromVersion: '25', toVersion: '26.3' }))).toEqual(['Xcode 26.3 Release Notes', 'Xcode 26.2.1 Release Notes', 'Xcode 26.2 Release Notes', 'Xcode 26 Release Notes', 'Xcode 25 Release Notes']);
    expect(titlesIn(await run(xcodeServer(), { fromVersion: '26.4' }))).toEqual(['Xcode 27 Release Notes', 'Xcode 26.4 Release Notes']);
    expect(titlesIn(await run(xcodeServer(), { toVersion: '24' }))).toEqual(['Xcode 24.5 Release Notes']);
  });

  it('to X.Y includes its patch pages; a patch bound is exact', async () => {
    expect(titlesIn(await run(xcodeServer(), { fromVersion: '26.2', toVersion: '26.2' }))).toEqual(['Xcode 26.2.1 Release Notes', 'Xcode 26.2 Release Notes']);
    const out = await run(xcodeServer(), { fromVersion: '26.2', toVersion: '26.2.0' });
    expect(titlesIn(out)).toEqual(['Xcode 26.2 Release Notes']);
  });

  it('modes together are INVALID_INPUT and nothing is requested', async () => {
    const server = xcodeServer();
    const error = await errorOf(run(server, { latest: 2, version: '26' }));
    expect(error.type).toBe(ErrorType.INVALID_INPUT);
    expect(server.urls).toHaveLength(0);
    expect((await errorOf(run(server, { version: '26', fromVersion: '25' }))).type).toBe(ErrorType.INVALID_INPUT);
  });

  it('latest above 20 is an error, never clamped, and nothing is requested', async () => {
    const server = xcodeServer();
    const error = await errorOf(run(server, { latest: 21 }));
    expect(error.type).toBe(ErrorType.INVALID_INPUT);
    expect(error.message).toContain('not clamped');
    expect(server.urls).toHaveLength(0);
    expect((await errorOf(run(server, { latest: 0 }))).type).toBe(ErrorType.INVALID_INPUT);
  });

  it('a selection of more than 20 pages is rejected after the index request, not truncated', async () => {
    const versions = Array.from({ length: 21 }, (_, i) => String(i + 1));
    const server = makeServer({ slugs: versions.map(v => ({ slug: slugOf(v), title: `Xcode ${v} Release Notes` })), pages: {} });
    const error = await errorOf(run(server, { fromVersion: '1' }));
    expect(error.type).toBe(ErrorType.INVALID_INPUT);
    expect(error.message).toContain('selects 21 pages');
    expect(server.urls).toHaveLength(1);
  });

  it('a non-version bound is INVALID_INPUT with the beta explanation', async () => {
    const error = await errorOf(run(xcodeServer(), { version: '27 beta 3' }));
    expect(error.type).toBe(ErrorType.INVALID_INPUT);
    expect(error.suggestions?.join(' ')).toContain('in-place edit');
  });

  it('page fetches run at most 4 at a time, and do reach 4', async () => {
    const server = xcodeServer({}, 15);
    const out = await run(server, { fromVersion: '24' });
    expect(titlesIn(out)).toHaveLength(8);
    expect(server.maxInFlight()).toBe(APPLE_SDK_MAX_CONCURRENT_PAGE_FETCHES);
    expect(server.urls).toHaveLength(9);
  });

  it('a listed page that answers 404 reads: the index lists <version>, but its page answered 404', async () => {
    const pages = Object.fromEntries(VERSIONS.filter(v => v !== '26.3').map(v => [slugOf(v), pageJson(`Xcode ${v} Release Notes`, 'x.', defaultSections(v))]));
    const server = makeServer({ slugs: VERSIONS.map(v => ({ slug: slugOf(v), title: `Xcode ${v} Release Notes` })), pages });
    const error = await errorOf(run(server, { latest: 3 }));
    expect(error.type).toBe(ErrorType.NOT_FOUND);
    expect(error.message).toContain('the index lists 26.3, but its page answered 404');
  });

  it('the major page that answers 404 says 26.0', async () => {
    const pages = Object.fromEntries(VERSIONS.filter(v => v !== '26').map(v => [slugOf(v), pageJson(`Xcode ${v} Release Notes`, 'x.', defaultSections(v))]));
    const server = makeServer({ slugs: VERSIONS.map(v => ({ slug: slugOf(v), title: `Xcode ${v} Release Notes` })), pages });
    expect((await errorOf(run(server, { version: '26.0' }))).message).toContain('the index lists 26.0, but its page answered 404');
  });
});

describe('framework and kind filters', () => {
  it('framework is an exact, case-insensitive title match (not a prefix)', async () => {
    const out = await run(xcodeServer(), { latest: 1, framework: 'swiftui' });
    expect(out).toContain('### SwiftUI');
    expect(out).not.toContain('### Swift Compiler');
    expect(out).toContain('; framework: swiftui');
    const none = await run(xcodeServer(), { latest: 1, framework: 'Swift' });
    expect(none).toContain('No section of this page matches the framework or kind filter.');
    expect(none).not.toContain('### ');
  });

  it('framework accepts an array of titles', async () => {
    const out = await run(xcodeServer(), { latest: 1, framework: ['SwiftUI', 'Swift Compiler'] });
    expect(out).toContain('### SwiftUI');
    expect(out).toContain('### Swift Compiler');
  });

  it('kind keeps one kind and drops sections that have none', async () => {
    const out = await run(xcodeServer(), { latest: 1, kind: 'Known Issues' });
    expect(out).toContain('compiler issue 27');
    expect(out).not.toContain('SwiftUI feature 27');
    expect(out).not.toContain('### SwiftUI');
    expect(out).toContain('; kind: Known Issues');
  });

  it('framework and kind combine as an AND', async () => {
    const out = await run(xcodeServer(), { latest: 1, framework: 'SwiftUI', kind: 'Resolved Issues' });
    expect(out).toContain('SwiftUI fix 27');
    expect(out).not.toContain('SwiftUI feature 27');
    expect(out).not.toContain('compiler issue');
  });

  it('the Swift toolchain list shows versioned toolchain titles, marks an unclassified Swift section, and leaves frameworks out', async () => {
    const sections: Section[] = [
      ...defaultSections('27'),
      { framework: 'Swift 6', kinds: { 'New Features': [[para('versioned toolchain entry')]] } },
      { framework: 'Swift Zebra', kinds: { 'New Features': [[para('unknown swift entry')]] } },
      { framework: 'Swift Refactoring', kinds: { 'New Features': [[para('ide entry')]] } },
    ];
    const extra = { [slugOf('27')]: pageJson('Xcode 27 Release Notes', 'Xcode 27 includes updates.', sections) };
    const out = await run(xcodeServer(extra), { latest: 1, framework: [...SWIFT_TOOLCHAIN_TITLES] });
    expect(out).toContain('### Swift Compiler');
    expect(out).toContain('### Swift 6');
    expect(out).toContain('versioned toolchain entry');
    expect(out).toMatch(/### Swift Zebra\n\n\[unclassified Swift section: "Swift Zebra"/);
    expect(out).not.toContain('### SwiftUI');
    expect(out).not.toContain('### Swift Refactoring');
    // Without the Swift list the same title is shown by an exact match and carries no marker.
    const plain = await run(xcodeServer(extra), { latest: 1, framework: ['Swift Zebra'] });
    expect(plain).toContain('### Swift Zebra');
    expect(plain).not.toContain('unclassified Swift section');
  });
});

describe('size cap and omitted pages', () => {
  const longBullet = (v: string): unknown[][] => Array.from({ length: 30 }, (_, i) => [para(`entry ${i} of ${v} ${'x'.repeat(90)}`)]);
  const bigServer = (): ReturnType<typeof makeServer> => {
    const extra = Object.fromEntries(VERSIONS.map(v => [slugOf(v), pageJson(`Xcode ${v} Release Notes`, 'Overview.', [{ framework: 'SwiftUI', kinds: { 'New Features': longBullet(v) } }])]));
    return xcodeServer(extra);
  };

  it('keeps whole pages under the limit, lists each omitted page with a ready call carrying the filters, and never cuts silently', async () => {
    const out = await run(bigServer(), { fromVersion: '24', framework: 'SwiftUI' }, 7000);
    expect(out.length).toBeLessThanOrEqual(7000);
    const shown = titlesIn(out);
    expect(shown.length).toBeGreaterThanOrEqual(1);
    expect(shown.length).toBeLessThan(8);
    expect(out).toContain('of 8 selected');
    const omitted = 8 - shown.length;
    expect(out).toContain(`Not shown (size limit): ${omitted} page${omitted === 1 ? '' : 's'}. Read each with:`);
    // The oldest page is the major page 25 and 24.5: ready calls use the exact form.
    expect(out).toContain('- 25.0: get_apple_sdk_changelog {"platform":"xcode","version":"25.0","framework":"SwiftUI"}');
    expect(out).toContain('- 24.5: get_apple_sdk_changelog {"platform":"xcode","version":"24.5","framework":"SwiftUI"}');
    // A shown page is complete: its last entry is present.
    expect(out).toContain('entry 29 of 27');
  });

  it('a limit that fits everything has no not-shown line', async () => {
    const out = await run(bigServer(), { latest: 2 }, 50_000);
    expect(out).not.toContain('Not shown');
  });

  it('a first page that cannot fit even alone is INVALID_INPUT telling how to narrow, not a cut page', async () => {
    const error = await errorOf(run(bigServer(), { latest: 1 }, 500));
    expect(error.type).toBe(ErrorType.INVALID_INPUT);
    expect(error.message).toContain('a page is never cut');
    expect(error.suggestions?.join(' ')).toContain('"version":"27.0"');
  });
});

describe('prerelease label (D-PRERELEASE)', () => {
  const extra = {
    [slugOf('27')]: pageJson('Xcode 27 Release Notes', 'Xcode 27 beta includes new features.', defaultSections('27')),
    [slugOf('25')]: pageJson('Xcode 25 Release Notes', 'Xcode 25 RC includes the final features.', defaultSections('25')),
  };

  it('labels the flagged NEWEST page of the source', async () => {
    const out = await run(xcodeServer(extra), { latest: 1 });
    expect(out).toContain('## Xcode 27 Release Notes (beta)');
  });

  it('gives a flagged OLDER page no label', async () => {
    const out = await run(xcodeServer(extra), { version: '25' });
    expect(out).toContain('## Xcode 25 Release Notes\n');
    expect(out).not.toContain('(release candidate)');
    expect(out).not.toContain('(beta)');
  });

  it('labels a release candidate on the newest page', async () => {
    const rc = { [slugOf('27')]: pageJson('Xcode 27 Release Notes', 'Xcode 27 RC includes new features.', defaultSections('27')) };
    expect(await run(xcodeServer(rc), { latest: 1 })).toContain('## Xcode 27 Release Notes (release candidate)');
  });
});

describe('multi-line entries stay inside their list item', () => {
  it('indents every continuation line (second paragraph, code fence with a blank line) by the marker width', async () => {
    const item = [para('First paragraph.'), para('Second paragraph.'), { type: 'codeListing', syntax: 'swift', code: ['let a = 1', '', 'let b = 2'] }];
    const extra = { [slugOf('27')]: pageJson('Xcode 27 Release Notes', 'Overview.', [{ framework: 'SwiftUI', kinds: { 'New Features': [item, [para('Next item.')]] } }]) };
    const out = await run(xcodeServer(extra), { latest: 1 });
    expect(out).toContain('- First paragraph.\n\n  Second paragraph.\n\n  ```swift\n  let a = 1\n\n  let b = 2\n  ```\n- Next item.');
    // No fence line sits at column 0, so the fence cannot close the list.
    expect(out.split('\n').filter(l => l.startsWith('```'))).toEqual([]);
  });
});

describe('iOS and iPadOS share pages (D-VARIANT)', () => {
  const slugs = [
    { slug: 'ios-ipados-27-release-notes', title: 'iOS & iPadOS 27 Release Notes' },
    { slug: 'ios-ipados-16-release-notes', title: 'iOS & iPadOS 16 Release Notes' },
    { slug: 'ipados-16-release-notes', title: 'iPadOS 16 Release Notes' },
    { slug: 'ios-12_4-release-notes', title: 'iOS 12.4 Release Notes' },
  ];
  const pages = Object.fromEntries(slugs.map(s => [s.slug, pageJson(s.title, 'Overview.', defaultSections(s.slug))]));
  const server = (): ReturnType<typeof makeServer> => makeServer({ source: 'ios-ipados', slugs, pages });

  it('ios never serves the iPadOS-only page and says the pages cover both', async () => {
    const out = await run(server(), { platform: 'ios', fromVersion: '16', toVersion: '16' });
    expect(titlesIn(out)).toEqual(['iOS & iPadOS 16 Release Notes']);
    expect(out).toContain('Apple publishes one notes page for iOS and iPadOS; these pages cover both.');
  });

  it('ipados prefers its own page on a key and says the iOS & iPadOS pages are shared', async () => {
    const out = await run(server(), { platform: 'ipados', version: '16' });
    expect(titlesIn(out)).toEqual(['iPadOS 16 Release Notes']);
    expect(out).toContain('iPadOS notes are the shared iOS & iPadOS page');
  });

  it('ipados below 13.1 serves the iOS page with the label that iPadOS did not exist yet', async () => {
    const out = await run(server(), { platform: 'ipados', version: '12.4' });
    expect(titlesIn(out)).toEqual(['iOS 12.4 Release Notes']);
    expect(out).toContain('Note: iPadOS did not exist before 13.1; this is the iOS page.');
  });
});
