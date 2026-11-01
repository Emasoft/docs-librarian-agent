/**
 * TRDD-U2RD1RG6 increment 3 - get_apple_sdk_changelog: modes, filters, size cap, prerelease labels, list indent, wording.
 *
 * The real selection, fetch, parse and render code runs against a fake Apple server injected through fetchImpl (no public
 * network). The fake source is an Xcode-shaped index of 8 pages: 27, 26.4, 26.3, 26.2.1, 26.2, 26, 25, 24.5.
 */

import { readFileSync } from 'node:fs';
import path from 'node:path';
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
  const fetchImpl = (async (input: string | URL, init?: RequestInit) => {
    const url = String(input);
    urls.push(url);
    inFlight += 1;
    max = Math.max(max, inFlight);
    try {
      if (spec.delayMs) {
        // WHY the signal is honoured: a real fetch rejects when its signal aborts, which is what stops queued and in-flight pages after a failure or a deadline.
        await new Promise<void>((resolve, reject) => {
          const timer = setTimeout(resolve, spec.delayMs);
          init?.signal?.addEventListener('abort', () => {
            clearTimeout(timer);
            reject(new DOMException('aborted', 'AbortError'));
          }, { once: true });
        });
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

  // WHY (TRDD-U2RD1RG6 review of acb1fdb, m2): removing the inner abort left every other test green, because nothing counted the requests after a failure.
  it('after the first page fails, the queued pages are not requested (latest 8 fetches fewer than 9 URLs)', async () => {
    const pages = Object.fromEntries(VERSIONS.filter(v => v !== '27').map(v => [slugOf(v), pageJson(`Xcode ${v} Release Notes`, 'x.', defaultSections(v))]));
    const server = makeServer({ slugs: VERSIONS.map(v => ({ slug: slugOf(v), title: `Xcode ${v} Release Notes` })), pages, delayMs: 30 });
    const error = await errorOf(run(server, { latest: 8 }));
    expect(error.type).toBe(ErrorType.NOT_FOUND);
    expect(error.message).toContain('the index lists 27.0, but its page answered 404');
    // The index plus the 4 pages in flight when the first answered; the other 4 stayed queued.
    expect(server.urls.length).toBeLessThan(9);
    expect(server.urls).toHaveLength(1 + APPLE_SDK_MAX_CONCURRENT_PAGE_FETCHES);
  });

  it('a call that outlives its total deadline fails with TIMEOUT, never a partial answer', async () => {
    const server = xcodeServer({}, 300);
    let error: AppError | undefined;
    try {
      await readAppleSdkChangelog({ platform: 'xcode', latest: 3 }, { fetchImpl: server.fetchImpl, timeoutMs: 40 });
    } catch (e) {
      error = e as AppError;
    }
    expect(error?.type).toBe(ErrorType.TIMEOUT);
    expect(error?.message).toContain('did not finish within 0.04 seconds');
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
    const out = await run(xcodeServer(extra), { latest: 1, swiftToolchain: true });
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

  // WHY (TRDD-U2RD1RG6 review of acb1fdb, m4): the flag replaced the old trigger "the caller passed all 12 toolchain titles".
  it('swiftToolchain is a flag: eleven of the twelve titles passed as framework give no versioned titles and no marker', async () => {
    const sections: Section[] = [...defaultSections('27'), { framework: 'Swift 6', kinds: { 'New Features': [[para('versioned toolchain entry')]] } }];
    const extra = { [slugOf('27')]: pageJson('Xcode 27 Release Notes', 'Xcode 27 includes updates.', sections) };
    const out = await run(xcodeServer(extra), { latest: 1, framework: SWIFT_TOOLCHAIN_TITLES.slice(1) });
    expect(out).toContain('### Swift Compiler');
    expect(out).not.toContain('### Swift 6');
    const union = await run(xcodeServer(extra), { latest: 1, swiftToolchain: true, framework: 'SwiftUI' });
    expect(union).toContain('### Swift 6');
    expect(union).toContain('### SwiftUI');
    expect(union).toContain('; swiftToolchain: true');
  });

  it('kind is a free string matched ignoring case and spaces, including a kind the four usual ones do not cover', async () => {
    const extra = { [slugOf('27')]: pageJson('Xcode 27 Release Notes', 'Overview.', [{ framework: 'SwiftUI', kinds: { 'New Features': [[para('feature')]], Notes: [[para('odd kind entry')]] } }]) };
    const odd = await run(xcodeServer(extra), { latest: 1, kind: '  nOtEs ' });
    expect(odd).toContain('odd kind entry');
    expect(odd).not.toContain('- feature');
    expect(await run(xcodeServer(extra), { latest: 1, kind: 'new features' })).toContain('- feature');
  });

  it('a framework title with surrounding spaces still matches', async () => {
    expect(await run(xcodeServer(), { latest: 1, framework: ' SwiftUI ' })).toContain('### SwiftUI');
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

  // WHY (review of 4e0e93b, A2): the old INVALID_INPUT told the model not to retry; the per-framework calls are the answer, so they come back as normal output.
  it('a single page that cannot fit alone returns normal output: header, a too-large line, frameworks with sizes, ready calls that each fit', async () => {
    const twoFrameworks = ['SwiftUI', 'Metal'].map(framework => ({ framework, kinds: { 'New Features': longBullet('27') } }));
    const server = xcodeServer({ [slugOf('27')]: pageJson('Xcode 27 Release Notes', 'Overview.', twoFrameworks) });
    const out = await run(server, { latest: 1 }, 5000);
    expect(out.length).toBeLessThanOrEqual(5000);
    expect(out).toContain('Xcode release notes, 0 pages of 1 selected;');
    expect(out).toContain('The page is too large to show whole (a page is never cut). Read it with:');
    expect(out).toContain('- 27.0 (too large alone:');
    expect(out).not.toContain('Not shown');
    expect(titlesIn(out)).toEqual([]);
    expect(out).toMatch(/ {2}- SwiftUI \(([\d,]+) characters\): get_apple_sdk_changelog \{"platform":"xcode","version":"27.0","framework":"SwiftUI"\}/);
    const calls = [...out.matchAll(/get_apple_sdk_changelog (\{.*\})$/gm)].map(m => JSON.parse(m[1]) as AppleSdkChangelogRequest);
    expect(calls.length).toBeGreaterThan(0);
    for (const call of calls) {
      const answer = await readAppleSdkChangelog(call, { fetchImpl: server.fetchImpl, charLimit: 5000 });
      expect(titlesIn(answer)).toEqual(['Xcode 27 Release Notes']);
    }
  });

  it('the single-page listing never offers a kind the caller already gave', async () => {
    const out = await run(bigServer(), { latest: 1, kind: 'New Features' }, 3500);
    expect(out).toContain('"framework":"SwiftUI"');
    // The kind in the call is the caller's own; no other kind is offered.
    expect(out.match(/"kind":"[^"]*"/g)?.every(k => k === '"kind":"New Features"')).toBe(true);
  });

  // WHY (TRDD-U2RD1RG6 review of acb1fdb, M1): the tests above use pages of equal size; real pages differ 30x (x.0 majors against point releases).
  describe('pages of very different sizes', () => {
    const hugeSections = (v: string): Section[] => ['SwiftUI', 'Metal'].map(framework => ({ framework, kinds: { 'New Features': longBullet(v) } }));
    const smallSections = (v: string): Section[] => [{ framework: 'SwiftUI', kinds: { 'New Features': [[para(`small ${v}`)]] } }];
    /** Runs every ready call found in the output with the same server and limit, and returns the outputs. */
    const runListedCalls = async (out: string, server: ReturnType<typeof makeServer>, limit: number): Promise<string[]> => {
      const calls = [...out.matchAll(/get_apple_sdk_changelog (\{.*\})$/gm)].map(m => JSON.parse(m[1]) as AppleSdkChangelogRequest);
      expect(calls.length).toBeGreaterThan(0);
      return Promise.all(calls.map(call => readAppleSdkChangelog(call, { fetchImpl: server.fetchImpl, charLimit: limit })));
    };

    it('a small page is not hidden behind a big one: it is shown, the big page is listed too large alone with working framework calls', async () => {
      const extra = {
        [slugOf('27')]: pageJson('Xcode 27 Release Notes', 'Overview.', smallSections('27')),
        [slugOf('26.4')]: pageJson('Xcode 26.4 Release Notes', 'Overview.', hugeSections('26.4')),
        [slugOf('26.3')]: pageJson('Xcode 26.3 Release Notes', 'Overview.', smallSections('26.3')),
      };
      const server = xcodeServer(extra);
      const out = await run(server, { latest: 3 }, 5000);
      expect(out.length).toBeLessThanOrEqual(5000);
      expect(titlesIn(out)).toEqual(['Xcode 27 Release Notes', 'Xcode 26.3 Release Notes']);
      expect(out).toContain('2 pages of 3 selected: 27, 26.3;');
      expect(out).toContain('- 26.4 (too large alone:');
      expect(out).toMatch(/ {2}- SwiftUI \([\d,]+ characters\): get_apple_sdk_changelog \{"platform":"xcode","version":"26.4","framework":"SwiftUI"\}/);
      expect(out).toMatch(/ {2}- Metal \([\d,]+ characters\): /);
      const outputs = await runListedCalls(out, server, 5000);
      expect(outputs).toHaveLength(2);
      for (const call of outputs) {
        expect(titlesIn(call)).toEqual(['Xcode 26.4 Release Notes']);
        expect(call.length).toBeLessThanOrEqual(5000);
      }
    });

    it('ios latest 2 with a huge 27.0 shows 27.2 and lists 27.0 with calls that work', async () => {
      const slugs = [
        { slug: 'ios-ipados-27_2-release-notes', title: 'iOS & iPadOS 27.2 Release Notes' },
        { slug: 'ios-ipados-27-release-notes', title: 'iOS & iPadOS 27 Release Notes' },
      ];
      const pages = {
        'ios-ipados-27_2-release-notes': pageJson('iOS & iPadOS 27.2 Release Notes', 'Overview.', smallSections('27.2')),
        'ios-ipados-27-release-notes': pageJson('iOS & iPadOS 27 Release Notes', 'Overview.', hugeSections('27.0')),
      };
      const server = makeServer({ source: 'ios-ipados', slugs, pages });
      const out = await run(server, { platform: 'ios', latest: 2 }, 5000);
      expect(titlesIn(out)).toEqual(['iOS & iPadOS 27.2 Release Notes']);
      expect(out).toContain('1 page of 2 selected: 27.2;');
      expect(out).toContain('- 27.0 (too large alone:');
      for (const call of await runListedCalls(out, server, 5000)) {
        expect(titlesIn(call)).toEqual(['iOS & iPadOS 27 Release Notes']);
      }
    });

    it('a framework still too large alone is offered kind by kind', async () => {
      const extra = { [slugOf('27')]: pageJson('Xcode 27 Release Notes', 'Overview.', [{ framework: 'SwiftUI', kinds: { 'New Features': longBullet('27'), 'Known Issues': longBullet('27') } }]) };
      const server = xcodeServer(extra);
      const out = await run(server, { latest: 2 }, 5000);
      expect(out).toMatch(/ {2}- SwiftUI \/ New Features \([\d,]+ characters\): .*"kind":"New Features"/);
      expect(out).toMatch(/ {2}- SwiftUI \/ Known Issues \([\d,]+ characters\): .*"kind":"Known Issues"/);
      for (const call of await runListedCalls(out, server, 5000)) {
        expect(call.length).toBeLessThanOrEqual(5000);
      }
    });

    it('when no selected page fits, the call still answers with the listing', async () => {
      const extra = Object.fromEntries(['27', '26.4'].map(v => [slugOf(v), pageJson(`Xcode ${v} Release Notes`, 'Overview.', hugeSections(v))]));
      const out = await run(xcodeServer(extra), { latest: 2 }, 5000);
      expect(out).toContain('0 pages of 2 selected;');
      expect(out).toContain('- 27.0 (too large alone:');
      expect(out).toContain('- 26.4 (too large alone:');
    });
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

  // WHY (D-PRERELEASE v3, review of 4e0e93b, B1/B2): a flagged older page gets neither a label nor a note.
  it('gives a flagged OLDER page no label and no note when the newest page is final', async () => {
    const out = await run(xcodeServer(extra), { version: '25' });
    expect(out).toContain('## Xcode 25 Release Notes\n');
    expect(out).not.toMatch(/release candidate|beta|stale/);
  });

  it('labels an older major only when the platform newest page is selected and flagged too (concurrent x.6 beta beside an (x+1).0 beta)', async () => {
    const concurrent = {
      [slugOf('27')]: pageJson('Xcode 27 Release Notes', 'Xcode 27 beta includes new features.', defaultSections('27')),
      [slugOf('26.6')]: pageJson('Xcode 26.6 Release Notes', 'Xcode 26.6 beta includes new features.', defaultSections('26.6')),
      [slugOf('25')]: pageJson('Xcode 25 Release Notes', 'Xcode 25 beta includes new features.', defaultSections('25')),
    };
    const server = makeServer({
      slugs: ['27', '26.6', '26.4', '25'].map(v => ({ slug: slugOf(v), title: `Xcode ${v} Release Notes` })),
      pages: { ...concurrent, [slugOf('26.4')]: pageJson('Xcode 26.4 Release Notes', 'Xcode 26.4 beta includes old words.', defaultSections('26.4')) },
    });
    const out = await run(server, { fromVersion: '25' });
    expect(out).toContain('## Xcode 27 Release Notes (beta)\n');
    expect(out).toContain('## Xcode 26.6 Release Notes (beta)\n');
    // 26.4 is flagged but is not the newest page of major 26 (26.6 is): no label. 25 is the newest page of its major and flagged: label.
    expect(out).toContain('## Xcode 26.4 Release Notes\n');
    expect(out).toContain('## Xcode 25 Release Notes (beta)\n');
  });

  it('does not label an older major when the platform newest page is not part of the answer', async () => {
    const out = await run(xcodeServer({ [slugOf('27')]: extra[slugOf('27')], [slugOf('26')]: pageJson('Xcode 26 Release Notes', 'Xcode 26 beta includes new features.', defaultSections('26')) }), { version: '26.0' });
    expect(out).toContain('## Xcode 26 Release Notes\n');
  });

  // Real page: the final iOS 27.2 notes keep "not included in this beta" in Known Issues but never say beta in the Overview.
  it('the real iOS 27.2 page as the newest gets NO label', async () => {
    const page = JSON.parse(readFileSync(path.join(__dirname, '../../fixtures/apple-sdk/ios-27_2.page.json'), 'utf8')) as unknown;
    const server = makeServer({ source: 'ios-ipados', slugs: [{ slug: 'ios-ipados-27_2-release-notes', title: 'iOS & iPadOS 27.2 Release Notes' }], pages: { 'ios-ipados-27_2-release-notes': page } });
    const out = await run(server, { platform: 'ios', latest: 1 });
    expect(out).toContain('## iOS & iPadOS 27.2 Release Notes\n');
    expect(out).not.toMatch(/\(beta\)|release candidate|stale/);
  });

  it('the real visionOS 1.3 page ("1.3 RC SDK") gets no label and no note', async () => {
    const page = JSON.parse(readFileSync(path.join(__dirname, '../../fixtures/apple-sdk/visionos-1_3.page.json'), 'utf8')) as unknown;
    const server = makeServer({
      source: 'visionos',
      slugs: [{ slug: 'visionos-26_6-release-notes', title: 'visionOS 26.6 Release Notes' }, { slug: 'visionos-1_3-release-notes', title: 'visionOS 1.3 Release Notes' }],
      pages: { 'visionos-1_3-release-notes': page },
    });
    const out = await run(server, { platform: 'visionos', version: '1.3' });
    expect(out).toMatch(/^## visionOS 1\.3[^\n(]*$/m);
    expect(out).not.toMatch(/\(beta\)|release candidate|stale/);
  });

  it('a Safari page whose abstract says "Released" is final although its Overview says beta', async () => {
    const mk = (abstract: boolean): ReturnType<typeof makeServer> => makeServer({
      source: 'safari',
      slugs: [{ slug: 'safari-99-release-notes', title: 'Safari 99 Release Notes' }],
      pages: { 'safari-99-release-notes': { ...(pageJson('Safari 99 Release Notes', 'Safari 99 beta includes new features.', defaultSections('99')) as object), ...(abstract ? { abstract: [text('Released October 26, 2026 — 99')] } : {}) } },
    });
    expect(await run(mk(false), { platform: 'safari' })).toContain('## Safari 99 Release Notes (beta)\n');
    expect(await run(mk(true), { platform: 'safari' })).toContain('## Safari 99 Release Notes\n');
  });

  it('the newest page is judged among the pages the PLATFORM is served: ios ignores a newer iPadOS-only page', async () => {
    const slugs = [
      { slug: 'ipados-17-release-notes', title: 'iPadOS 17 Release Notes' },
      { slug: 'ios-ipados-16-release-notes', title: 'iOS & iPadOS 16 Release Notes' },
    ];
    const pages = {
      'ipados-17-release-notes': pageJson('iPadOS 17 Release Notes', 'Overview.', defaultSections('17')),
      'ios-ipados-16-release-notes': pageJson('iOS & iPadOS 16 Release Notes', 'The iOS 16.1 beta includes new SDKs.', defaultSections('16')),
    };
    const out = await readAppleSdkChangelog({ platform: 'ios' }, { fetchImpl: makeServer({ source: 'ios-ipados', slugs, pages }).fetchImpl });
    expect(out).toContain('## iOS & iPadOS 16 Release Notes (beta)');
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
