/**
 * TRDD-U2RD1RG6 increment 2 - release-notes page parser and renderInline.
 *
 * Fixtures in tests/fixtures/apple-sdk/*.page.json are real pages recorded from developer.apple.com on 2026-11-01, trimmed to
 * metadata.title, the content blocks of some H3 sections and the referenced titles. Expected counts are measured from the raw
 * JSON by the helpers below (not by the parser), so a parser that drops a heading or a list item turns a test red.
 */

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { ErrorType, type AppError } from '../../../src/types/error.js';
import { parseReleaseNotesPage, NO_FRAMEWORK_HEADING, NO_KIND_HEADING, type ParsedKind, type ParsedPage } from '../../../src/tools/apple-sdk/apple-sdk-parse.js';
import { renderInline } from '../../../src/tools/doc-formatter.js';
import { logger } from '../../../src/utils/logger.js';

const FIXTURES = path.join(__dirname, '../../fixtures/apple-sdk');
type Raw = { primaryContentSections: { content: Record<string, unknown>[] }[]; references: Record<string, { title?: string }> };
const readRaw = (name: string): Raw => JSON.parse(readFileSync(path.join(FIXTURES, name), 'utf8')) as Raw;
const parse = (name: string): ParsedPage => parseReleaseNotesPage(readRaw(name), name);

/** Every entry of one type under a kind; counts and filters derive from the one ordered entries list. */
const bulletsOf = (kind: ParsedKind): string[] => kind.entries.filter((e) => e.type === 'bullet').map((e) => e.text);
const notesOf = (kind: ParsedKind): string[] => kind.entries.filter((e) => e.type === 'note').map((e) => e.text);
const flatBullets = (page: ParsedPage): string[] => page.sections.flatMap((s) => s.kinds.flatMap(bulletsOf));
const flatEntryText = (page: ParsedPage): string => page.sections.flatMap((s) => s.kinds.flatMap((k) => k.entries.map((e) => e.text))).join('\n');

/** Independent raw measurement: H3 count, H4 count and list items per H4 text, read straight from the JSON blocks. */
function measure(raw: Raw): { h3: number; h4: number; itemsByKind: Record<string, number> } {
  let h3 = 0;
  let h4 = 0;
  let kind = '';
  const itemsByKind: Record<string, number> = {};
  for (const block of raw.primaryContentSections[0].content) {
    if (block.type === 'heading' && block.level === 3) {
      h3 += 1;
    }
    if (block.type === 'heading' && block.level === 4) {
      h4 += 1;
      kind = block.text as string;
    }
    if (block.type === 'unorderedList') {
      itemsByKind[kind] = (itemsByKind[kind] ?? 0) + (block.items as unknown[]).length;
    }
  }
  return { h3, h4, itemsByKind };
}

const FIXTURE_COUNTS: [string, number, number, number][] = [
  ['ios-27_2.page.json', 8, 10, 14],
  ['xcode-27_2.page.json', 10, 13, 33],
  ['visionos-26_6.page.json', 2, 2, 3],
  ['macos-27.page.json', 2, 5, 9],
  ['ios-17_5.page.json', 7, 7, 7],
  ['xcode-11_2.page.json', 1, 3, 9],
];

describe('parseReleaseNotesPage on real pages', () => {
  it.each(FIXTURE_COUNTS)('%s: section, kind and bullet counts equal the raw JSON counts', (name, h3, h4, items) => {
    const raw = readRaw(name);
    const measured = measure(raw);
    expect([measured.h3, measured.h4, Object.values(measured.itemsByKind).reduce((a, b) => a + b, 0)]).toEqual([h3, h4, items]);
    const page = parse(name);
    expect(page.sections).toHaveLength(measured.h3);
    expect(page.sections.reduce((n, s) => n + s.kinds.length, 0)).toBe(measured.h4);
    for (const [kind, count] of Object.entries(measured.itemsByKind)) {
      const parsed = page.sections.flatMap((s) => s.kinds).filter((k) => k.kind === kind).reduce((n, k) => n + bulletsOf(k).length, 0);
      expect({ kind, parsed }).toEqual({ kind, parsed: count });
    }
  });

  it('reads the title and the Overview of a page whose Overview says nothing about a beta', () => {
    const page = parse('ios-27_2.page.json');
    expect(page.title).toBe('iOS & iPadOS 27.2 Release Notes');
    expect(page.overview).toContain('27.2 SDK');
    expect(page.overview).not.toMatch(/beta/i);
  });

  // WHY (D-PRERELEASE v3, review of 4e0e93b, B1): the final iOS 27.2 page keeps "not included in this beta" in a Known Issues entry; entry text is not a signal.
  it('ios-27_2.page.json: "this beta" in an entry does NOT flag the page (real page, final release)', () => {
    expect(JSON.stringify(readRaw('ios-27_2.page.json').primaryContentSections[0].content)).toContain('this beta');
    expect(parse('ios-27_2.page.json').prerelease).toBeNull();
  });

  it('visionOS 26.6 has Resolved Issues only; macOS 27 has Deprecations', () => {
    const vision = parse('visionos-26_6.page.json');
    expect([...new Set(vision.sections.flatMap((s) => s.kinds.map((k) => k.kind)))]).toEqual(['Resolved Issues']);
    const mac = parse('macos-27.page.json');
    expect(mac.sections.flatMap((s) => s.kinds).filter((k) => k.kind === 'Deprecations').length).toBe(2);
    expect(mac.sections[0].framework).toBe('AirPort Utility');
  });

  it('renders every codeVoice API name of the page as backtick code', () => {
    const raw = readRaw('xcode-27_2.page.json');
    const codes: string[] = [];
    JSON.stringify(raw.primaryContentSections, (key, value: unknown) => {
      if (key === 'code' && typeof value === 'string') {
        codes.push(value);
      }
      return value;
    });
    const joined = flatBullets(parse('xcode-27_2.page.json')).join('\n');
    expect(codes.length).toBeGreaterThan(0);
    for (const code of codes) {
      expect(joined).toContain(`\`${code}\``);
    }
  });

  it('renders a reference as the backtick title from the references table', () => {
    const page = parse('xcode-11_2.page.json');
    expect(flatBullets(page).join('\n')).toContain('In `AVAssetExportSession`, the `allExportPresets()` type method');
  });

  it('renders a codeListing item as a fenced block between its paragraphs', () => {
    const bullet = flatBullets(parse('ios-17_5.page.json')).find((b) => b.includes('esimsetup.apple.com'));
    expect(bullet).toBeDefined();
    expect(bullet).toMatch(/^New Apple Universal Link for eSIM install:\n\n```\n https:\/\/esimsetup\.apple\.com\S+\n```\n\nUniversal Links should be all lower case/);
  });

  it('renders every paragraph of a multi-paragraph item', () => {
    const raw = readRaw('ios-17_5.page.json');
    const multi = raw.primaryContentSections[0].content
      .filter((b) => b.type === 'unorderedList')
      .flatMap((b) => b.items as { content: unknown[] }[])
      .filter((item) => item.content.length === 3 && item.content.every((c) => (c as { type: string }).type === 'paragraph'));
    expect(multi).toHaveLength(1);
    const bullet = flatBullets(parse('ios-17_5.page.json')).find((b) => b.startsWith('To respect users’ privacy'));
    expect(bullet?.split('\n\n')).toHaveLength(3);
  });

  it('renders an aside as a quote labelled with the aside own name', () => {
    const bullet = flatBullets(parse('xcode-11_2.page.json')).find((b) => b.includes('simctl video recording have changed'));
    expect(bullet).toContain('\n\n> Note: The flags and arguments supported by simctl video recording have changed. See `xcrun simctl help io` for more information.');
  });
});

describe('parseReleaseNotesPage edge cases', () => {
  const page = (content: Record<string, unknown>[], title = 'Test Release Notes') => ({ metadata: { title }, primaryContentSections: [{ kind: 'content', content }], references: {} });
  const heading = (level: number, text: string) => ({ type: 'heading', level, text, anchor: text });
  const item = (...content: Record<string, unknown>[]) => ({ content });
  const list = (...items: Record<string, unknown>[]) => ({ type: 'unorderedList', items });
  const para = (text: string) => ({ type: 'paragraph', inlineContent: [{ type: 'text', text }] });

  it('fails with PARSE_ERROR only when primaryContentSections is missing', () => {
    let error: AppError | undefined;
    try {
      parseReleaseNotesPage({ metadata: { title: 'x' } }, 'x-slug');
    } catch (e) {
      error = e as AppError;
    }
    expect(error?.type).toBe(ErrorType.PARSE_ERROR);
    expect(error?.message).toContain('x-slug');
    expect(parseReleaseNotesPage({ primaryContentSections: [] }, 'empty').sections).toEqual([]);
  });

  it('flags a beta when the title says beta, or the first sentence of the Overview announces a numbered beta', () => {
    expect(parseReleaseNotesPage(page([heading(2, 'Overview'), para('Plain text.')], 'iOS 99 Beta Release Notes'), 's').prerelease).toBe('beta');
    expect(parseReleaseNotesPage(page([heading(2, 'Overview'), para('The iOS 99.1 beta includes new SDKs. Later text.')]), 's').prerelease).toBe('beta');
    expect(parseReleaseNotesPage(page([heading(2, 'Overview'), para('Betamax is a tape.')]), 's').prerelease).toBeNull();
  });

  it('flags a release candidate after a version, in the title or in the first sentence', () => {
    expect(parseReleaseNotesPage(page([heading(2, 'Overview'), para('Plain text.')], 'Xcode 99.1 Release Candidate Release Notes'), 's').prerelease).toBe('release-candidate');
    expect(parseReleaseNotesPage(page([heading(2, 'Overview'), para('The visionOS 99.3 RC SDK provides support for apps. Later text.')]), 's').prerelease).toBe('release-candidate');
    expect(parseReleaseNotesPage(page([heading(2, 'Overview'), para('The RC wiring of the ARC runtime. A candidate is chosen.')]), 's').prerelease).toBeNull();
  });

  // WHY (TRDD-U2RD1RG6 review of acb1fdb, M2): the whole FIRST Overview paragraph counts, not only its first sentence; later paragraphs do not.
  it('flags a beta announced later in the first Overview paragraph, but not in a later paragraph (synthetic)', () => {
    const first = page([heading(2, 'Overview'), para('Xcode 9.9 includes SDKs. It needs the Xcode 10 beta.'), para('Plain.')]);
    expect(parseReleaseNotesPage(first, 's').prerelease).toBe('beta');
    const later = page([heading(2, 'Overview'), para('Xcode 9.9 includes SDKs.'), para('See also the 11 beta notes.')]);
    expect(parseReleaseNotesPage(later, 's').prerelease).toBeNull();
  });

  it('flags "this beta" in the first Overview paragraph, but never in an entry (synthetic)', () => {
    expect(parseReleaseNotesPage(page([heading(2, 'Overview'), para('Install this beta to test.')]), 's').prerelease).toBe('beta');
    const entry = page([heading(2, 'Overview'), para('Plain.'), heading(3, 'Foo'), heading(4, 'Known Issues'), list(item(para('Not in this beta.')))]);
    expect(parseReleaseNotesPage(entry, 's').prerelease).toBeNull();
    const other = page([heading(2, 'Overview'), para('Plain.'), heading(3, 'Foo'), heading(4, 'Known Issues'), list(item(para('The Xcode 10 beta is old.')))]);
    expect(parseReleaseNotesPage(other, 's').prerelease).toBeNull();
  });

  it('reads released from an abstract starting "Released ", and only then', () => {
    const base = page([heading(2, 'Overview'), para('Plain.')]);
    expect(parseReleaseNotesPage({ ...base, abstract: [{ type: 'text', text: 'Released October 26, 2026 — 27.2' }] }, 's').released).toBe(true);
    expect(parseReleaseNotesPage({ ...base, abstract: [{ type: 'text', text: 'Update your apps.' }] }, 's').released).toBe(false);
    expect(parseReleaseNotesPage(base, 's').released).toBe(false);
  });

  it.each(['watchos-6.page.json', 'xcode-13_4_1.page.json'])('%s: a final release whose first Overview paragraph mentions a beta is flagged by the parser (real page; the tool gives it no label)', (name) => {
    const raw = readRaw(name);
    const overviewText = JSON.stringify(raw.primaryContentSections[0].content.slice(0, 4));
    expect(overviewText).toMatch(/\b\d+(\.\d+)*\s+beta\b/i);
    expect(parse(name).prerelease).toBe('beta');
  });

  // WHY (TRDD-U2RD1RG6 live scan of 351 pages, 2026-11-01): visionOS 1.3's first sentence still says "1.3 RC SDK" long after the final
  // release, so text-only detection reports a release candidate for it; the tool labels only the newest page (v3) and says nothing about the others.
  it('visionos-1_3.page.json: the real first sentence "The visionOS 1.3 RC SDK" is flagged release-candidate (real page, stale wording)', () => {
    expect(JSON.stringify(readRaw('visionos-1_3.page.json').primaryContentSections[0].content)).toContain('1.3 RC SDK');
    expect(parse('visionos-1_3.page.json').prerelease).toBe('release-candidate');
  });

  it('keeps an H4 kind outside the four known ones, as found, and list content with no H4', () => {
    const parsed = parseReleaseNotesPage(page([heading(2, 'Overview'), heading(3, 'Foo'), heading(4, 'Notes'), list(item(para('a'))), heading(3, 'Bar'), list(item(para('b')))]), 's');
    expect(parsed.sections.map((s) => [s.framework, s.kinds.map((k) => [k.kind, bulletsOf(k)])])).toEqual([
      ['Foo', [['Notes', ['a']]]],
      ['Bar', [[NO_KIND_HEADING, ['b']]]],
    ]);
  });

  it('renders an unknown node with text as that text, with no warning', () => {
    const warn = jest.spyOn(logger, 'warn').mockImplementation(() => undefined);
    const parsed = parseReleaseNotesPage(page([heading(3, 'F'), heading(4, 'New Features'), list(item({ type: 'futureNode', inlineContent: [{ type: 'text', text: 'kept text' }] }))]), 's');
    expect(bulletsOf(parsed.sections[0].kinds[0])).toEqual(['kept text']);
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it('renders an unknown node without text as a visible marker and logs a warning', () => {
    const warn = jest.spyOn(logger, 'warn').mockImplementation(() => undefined);
    const parsed = parseReleaseNotesPage(page([heading(3, 'F'), heading(4, 'New Features'), list(item({ type: 'futureNode', payload: 1 }))]), 's');
    expect(bulletsOf(parsed.sections[0].kinds[0])).toEqual(['[unsupported Apple node: futureNode]']);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0][0])).toContain('futureNode');
    warn.mockRestore();
  });

  it('indents a nested list inside its item and numbers an ordered list', () => {
    const nested = { type: 'orderedList', items: [item(para('one')), item(para('two'))] };
    const parsed = parseReleaseNotesPage(page([heading(3, 'F'), heading(4, 'New Features'), list(item(para('top'), nested))]), 's');
    expect(bulletsOf(parsed.sections[0].kinds[0])).toEqual(['top\n\n1. one\n2. two']);
  });
});

describe('renderInline', () => {
  const refs = { 'doc://x/documentation/UIKit/UITextView': { title: 'UITextView' } };

  it('renders text, codeVoice, strong, emphasis and link', () => {
    const out = renderInline(
      [
        { type: 'text', text: 'Use ' },
        { type: 'codeVoice', code: 'foo()' },
        { type: 'text', text: ' and ' },
        { type: 'strong', inlineContent: [{ type: 'text', text: 'bold' }] },
        { type: 'text', text: ' ' },
        { type: 'emphasis', inlineContent: [{ type: 'text', text: 'it' }] },
        { type: 'text', text: ' ' },
        { type: 'link', destination: 'https://example.com', inlineContent: [{ type: 'text', text: 'site' }] },
      ],
      refs,
    );
    expect(out).toBe('Use `foo()` and **bold** *it* site (https://example.com)');
  });

  it('renders a reference with its table title, else the last path segment', () => {
    expect(renderInline([{ type: 'reference', identifier: 'doc://x/documentation/UIKit/UITextView' }], refs)).toBe('`UITextView`');
    expect(renderInline([{ type: 'reference', identifier: 'doc://x/documentation/UIKit/UILabel' }], refs)).toBe('`UILabel`');
  });

  it('renders an unknown inline node as text or as a marker with a warning', () => {
    const warn = jest.spyOn(logger, 'warn').mockImplementation(() => undefined);
    expect(renderInline([{ type: 'newInline', text: 'abc' }])).toBe('abc');
    expect(renderInline([{ type: 'newInline' }])).toBe('[unsupported Apple node: newInline]');
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });
});

describe('parseReleaseNotesPage structure fixes (TRDD-U2RD1RG6)', () => {
  const page = (content: Record<string, unknown>[], title = 'Test Release Notes') => ({ metadata: { title }, primaryContentSections: [{ kind: 'content', content }], references: {} });
  const heading = (level: number, text: string) => ({ type: 'heading', level, text, anchor: text });
  const item = (...content: Record<string, unknown>[]) => ({ content });
  const list = (...items: Record<string, unknown>[]) => ({ type: 'unorderedList', items });
  const para = (text: string) => ({ type: 'paragraph', inlineContent: [{ type: 'text', text }] });
  const kindsOf = (json: unknown) => parseReleaseNotesPage(json, 's').sections.flatMap((s) => s.kinds);
  const shape = (json: unknown) => parseReleaseNotesPage(json, 's').sections.map((s) => [s.framework, s.level, s.area, s.kinds.map((k) => [k.kind, bulletsOf(k)])]);

  it('keeps non-list blocks under a kind as note entries in page order, ahead of the list items that follow (synthetic)', () => {
    const kinds = kindsOf(page([heading(3, 'F'), heading(4, 'Known Issues'), para('Intro.'), { type: 'aside', style: 'important', name: 'Important', content: [para('Careful.')] }, list(item(para('a')), item(para('b')))]));
    expect(kinds).toEqual([
      {
        kind: 'Known Issues',
        entries: [
          { type: 'note', text: 'Intro.' },
          { type: 'note', text: '> Important: Careful.' },
          { type: 'bullet', text: 'a' },
          { type: 'bullet', text: 'b' },
        ],
      },
    ]);
  });

  it('keeps a note that follows a bullet after it, and a bullet that follows a note after it (synthetic)', () => {
    const kinds = kindsOf(page([heading(3, 'F'), heading(4, 'Resolved Issues'), list(item(para('a'))), para('Then a note.'), list(item(para('b')))]));
    expect(kinds[0].entries.map((e) => [e.type, e.text])).toEqual([['bullet', 'a'], ['note', 'Then a note.'], ['bullet', 'b']]);
  });

  it('skips a thematicBreak between kinds: it is neither a bullet nor a note', () => {
    const kinds = kindsOf(page([heading(3, 'F'), heading(4, 'New Features'), list(item(para('a'))), { type: 'thematicBreak' }, list(item(para('b')))]));
    expect(kinds).toEqual([{ kind: 'New Features', entries: [{ type: 'bullet', text: 'a' }, { type: 'bullet', text: 'b' }] }]);
  });

  it('turns an H5 or H6 into a bold sub-label note of the current kind, and into an Overview line before any section', () => {
    const parsed = parseReleaseNotesPage(page([heading(2, 'Overview'), heading(5, 'Intro label'), heading(3, 'F'), heading(4, 'New Features'), heading(6, 'Sub'), list(item(para('a')))]), 's');
    expect(parsed.overview).toBe('**Intro label**');
    expect(parsed.sections[0].kinds[0]).toEqual({ kind: 'New Features', entries: [{ type: 'note', text: '**Sub**' }, { type: 'bullet', text: 'a' }] });
  });

  it('puts an H4 before any H3 under the section "(no framework heading)"', () => {
    const parsed = parseReleaseNotesPage(page([heading(2, 'Overview'), heading(4, 'New Features'), list(item(para('a'))), heading(3, 'Later'), heading(4, 'Fixed'), list(item(para('b')))]), 's');
    expect(parsed.sections.map((s) => [s.framework, s.level, s.kinds.map((k) => k.kind)])).toEqual([
      [NO_FRAMEWORK_HEADING, 3, ['New Features']],
      ['Later', 3, ['Fixed']],
    ]);
  });

  it('opens a level-2 section for an H2 other than Overview, whose H3 headings without an H4 are kinds (synthetic)', () => {
    const json = page([heading(2, 'Overview'), para('o'), heading(2, 'CSS'), heading(3, 'New Features'), list(item(para('a'))), heading(3, 'Resolved Issues'), list(item(para('b'))), heading(2, 'Media'), list(item(para('c')))]);
    expect(shape(json)).toEqual([
      ['CSS', 2, undefined, [['New Features', ['a']], ['Resolved Issues', ['b']]]],
      ['Media', 2, undefined, [[NO_KIND_HEADING, ['c']]]],
    ]);
  });

  // WHY structural (review of df43527): an H4 after the H3 and before the next H2 or H3 makes the H3 a framework, whatever its title.
  it('an H2 followed by framework H3s with kind H4s keeps its frameworks as level-3 sections tagged with the H2 as area (synthetic)', () => {
    const json = page([
      heading(2, 'Overview'),
      para('o'),
      heading(2, 'Frameworks'),
      heading(3, 'SwiftUI'),
      heading(4, 'New Features'),
      list(item(para('a'))),
      heading(3, 'UIKit'),
      heading(4, 'Resolved Issues'),
      list(item(para('b'))),
      heading(3, 'Loose'),
      list(item(para('c'))),
      heading(2, 'CSS'),
      heading(3, 'New Features'),
      list(item(para('d'))),
    ]);
    expect(shape(json)).toEqual([
      ['SwiftUI', 3, 'Frameworks', [['New Features', ['a']]]],
      ['UIKit', 3, 'Frameworks', [['Resolved Issues', ['b']]]],
      ['Loose', 3, 'Frameworks', [[NO_KIND_HEADING, ['c']]]],
      ['CSS', 2, undefined, [['New Features', ['d']]]],
    ]);
  });

  it('an Overview H2 resets the open section and kind: later content does not attach to the previous section (synthetic)', () => {
    const json = page([heading(2, 'CSS'), heading(3, 'New Features'), list(item(para('a'))), heading(2, 'Overview'), para('back in the overview'), heading(4, 'Fixed'), list(item(para('b')))]);
    const parsed = parseReleaseNotesPage(json, 's');
    expect(parsed.overview).toBe('back in the overview');
    expect(shape(json)).toEqual([
      ['CSS', 2, undefined, [['New Features', ['a']]]],
      [NO_FRAMEWORK_HEADING, 3, undefined, [['Fixed', ['b']]]],
    ]);
  });

  it('safari-16_5.page.json: every H2 other than Overview is a level-2 section with no area, and its H3 count equals its kind count (real page)', () => {
    const content = readRaw('safari-16_5.page.json').primaryContentSections[0].content;
    const h2 = content.filter((b) => b.type === 'heading' && b.level === 2 && b.text !== 'Overview').length;
    const h3 = content.filter((b) => b.type === 'heading' && b.level === 3).length;
    const page = parse('safari-16_5.page.json');
    expect(h2).toBeGreaterThan(1);
    expect(page.sections).toHaveLength(h2);
    expect(page.sections.every((s) => s.level === 2 && s.area === undefined)).toBe(true);
    expect(page.sections.reduce((n, s) => n + s.kinds.length, 0)).toBe(h3);
  });

  it('macos-13.page.json: the Known Issues aside is a note and there are no bullets (real page)', () => {
    const kind = parse('macos-13.page.json').sections.flatMap((s) => s.kinds).find((k) => k.kind === 'Known Issues');
    expect(kind && bulletsOf(kind)).toEqual([]);
    expect(kind && notesOf(kind)).toHaveLength(1);
    expect(kind?.entries[0].text).toMatch(/^> Important: Update to macOS Ventura 13 beta 6/);
  });

  it('macos-13_1.page.json: the codeListing and the paragraph after the list keep their page position (real page)', () => {
    const raw = readRaw('macos-13_1.page.json').primaryContentSections[0].content;
    // Expected order measured from the raw blocks after the Resolved Issues heading: one bullet per list item, one note per other block.
    const start = raw.findIndex((b) => b.type === 'heading' && b.text === 'Resolved Issues');
    const expected = raw.slice(start + 1).flatMap((b) => (b.type === 'unorderedList' ? (b.items as unknown[]).map(() => 'bullet') : ['note']));
    const kind = parse('macos-13_1.page.json').sections.flatMap((s) => s.kinds).find((k) => k.kind === 'Resolved Issues');
    expect(expected).toEqual(['bullet', 'note', 'note']);
    expect(kind?.entries.map((e) => e.type)).toEqual(expected);
    expect(kind?.entries[1].text.startsWith('```')).toBe(true);
  });

  it('ios-16_3.page.json: paragraphs under an H3 with no H4 are notes of the unnamed kind (real page)', () => {
    const raw = readRaw('ios-16_3.page.json').primaryContentSections[0].content;
    const paragraphs = raw.filter((b, i) => b.type === 'paragraph' && i > raw.findIndex((x) => x.type === 'heading' && x.level === 3)).length;
    const kinds = parse('ios-16_3.page.json').sections.flatMap((s) => s.kinds);
    expect(paragraphs).toBeGreaterThan(0);
    expect(kinds.map((k) => k.kind)).toEqual([NO_KIND_HEADING]);
    expect(notesOf(kinds[0])).toHaveLength(paragraphs);
    expect(bulletsOf(kinds[0])).toEqual([]);
  });

  it('a primary content section of another kind leaves a visible marker in the overview and a warning', () => {
    const warn = jest.spyOn(logger, 'warn').mockImplementation(() => undefined);
    const json = { metadata: { title: 't' }, primaryContentSections: [{ kind: 'content', content: [heading(2, 'Overview'), para('o')] }, { kind: 'tasks', tasks: [] }], references: {} };
    expect(parseReleaseNotesPage(json, 's').overview).toBe('o\n\n[unsupported Apple node: section:tasks]');
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });
});

describe('renderInline references and code (TRDD-U2RD1RG6)', () => {
  const ref = (identifier: string, extra: Record<string, unknown> = {}) => ({ type: 'reference', identifier, ...extra });
  const refs = {
    sym: { title: 'UITextView', type: 'topic', kind: 'symbol', role: 'symbol', url: '/documentation/uikit/uitextview' },
    symKindOnly: { title: 'UILabel', type: 'topic', kind: 'symbol', url: '/documentation/uikit/uilabel' },
    symRoleOnly: { title: 'UIView', type: 'topic', role: 'symbol', url: '/documentation/uikit/uiview' },
    bare: { title: 'UIControl', type: 'topic', url: '/documentation/uikit/uicontrol' },
    art: { title: 'Xcode 27 Release Notes', type: 'topic', kind: 'article', role: 'article', url: '/documentation/xcode-release-notes/xcode-27-release-notes' },
    artRoleOnly: { title: 'Guide', type: 'topic', role: 'article', url: '/documentation/guide' },
    coll: { title: 'Collection', type: 'topic', role: 'collectionGroup', url: '/documentation/collection' },
    over: { title: 'Overview page', type: 'topic', kind: 'overview', url: '/documentation/overview' },
    tech: { title: 'Swift', type: 'topic', kind: 'technologies', url: '/documentation/swift' },
    mixed: { title: 'Odd', type: 'topic', kind: 'symbol', role: 'article', url: '/documentation/odd' },
    noUrl: { title: 'Orphan article', type: 'topic', kind: 'article' },
    lnk: { title: 'Beta Software Downloads', type: 'link', url: 'https://developer.apple.com/download/' },
    rel: { title: 'Xcode 27 Release Notes', type: 'link', url: '/documentation/Xcode-Release-Notes/xcode-27-release-notes' },
    ovr: { title: 'proposals/0006-system-stat.md', overridingTitle: 'SYS-0006', type: 'link', url: 'https://example.com/0006' },
  };

  it('renders a symbol (by kind, by role, or both) as backtick code', () => {
    expect(renderInline([ref('sym')], refs)).toBe('`UITextView`');
    expect(renderInline([ref('symKindOnly')], refs)).toBe('`UILabel`');
    expect(renderInline([ref('symRoleOnly')], refs)).toBe('`UIView`');
  });

  it('keeps a topic entry with neither kind nor role as code, and lets symbol win over a page role', () => {
    expect(renderInline([ref('bare')], refs)).toBe('`UIControl`');
    expect(renderInline([ref('mixed')], refs)).toBe('`Odd`');
  });

  it('renders an article, collection, overview or technologies entry as `title (absolute url)`, by kind or by role', () => {
    expect(renderInline([ref('art')], refs)).toBe('Xcode 27 Release Notes (https://developer.apple.com/documentation/xcode-release-notes/xcode-27-release-notes)');
    expect(renderInline([ref('artRoleOnly')], refs)).toBe('Guide (https://developer.apple.com/documentation/guide)');
    expect(renderInline([ref('coll')], refs)).toBe('Collection (https://developer.apple.com/documentation/collection)');
    expect(renderInline([ref('over')], refs)).toBe('Overview page (https://developer.apple.com/documentation/overview)');
    expect(renderInline([ref('tech')], refs)).toBe('Swift (https://developer.apple.com/documentation/swift)');
  });

  it('renders a page entry without a url as its bare title', () => {
    expect(renderInline([ref('noUrl')], refs)).toBe('Orphan article');
  });

  it('renders a link entry as `title (url)`, resolving a site-relative url against developer.apple.com', () => {
    expect(renderInline([ref('lnk')], refs)).toBe('Beta Software Downloads (https://developer.apple.com/download/)');
    expect(renderInline([ref('rel')], refs)).toBe('Xcode 27 Release Notes (https://developer.apple.com/documentation/Xcode-Release-Notes/xcode-27-release-notes)');
  });

  it.each([
    ['absolute', 'https://example.com/a/b', 'https://example.com/a/b'],
    ['site-relative with a leading slash', '/documentation/x', 'https://developer.apple.com/documentation/x'],
    ['protocol-relative', '//example.org/p', 'https://example.org/p'],
    ['relative', 'documentation/rel', 'https://developer.apple.com/documentation/rel'],
    ['the site root', '/', 'https://developer.apple.com/'],
  ])('resolves a %s url', (_form, raw, expected) => {
    expect(renderInline([ref('x')], { x: { title: 'T', type: 'link', url: raw } })).toBe(`T (${expected})`);
    expect(renderInline([ref('x')], { x: { title: 'T', type: 'topic', kind: 'article', url: raw } })).toBe(`T (${expected})`);
  });

  it('honours overridingTitle on the entry and on the node', () => {
    expect(renderInline([ref('ovr')], refs)).toBe('SYS-0006 (https://example.com/0006)');
    expect(renderInline([ref('lnk', { overridingTitle: 'Downloads' })], refs)).toBe('Downloads (https://developer.apple.com/download/)');
  });

  it('ios-27-overriding.page.json: the real overridingTitle replaces the table title (real page)', () => {
    const raw = readRaw('ios-27-overriding.page.json');
    const text = flatEntryText(parse('ios-27-overriding.page.json'));
    expect(JSON.stringify(raw.primaryContentSections)).toContain('"overridingTitle":"SYS-0006"');
    expect(text).toContain('SYS-0006 (https://github.com/apple/swift-system/blob/main/Proposals/0006-system-stat.md)');
  });

  it('ios-27-xlink.page.json: a site-relative link entry renders with the absolute Apple url (real page)', () => {
    expect(parse('ios-27-xlink.page.json').overview).toContain('Xcode 27 Release Notes (https://developer.apple.com/documentation/Xcode-Release-Notes/xcode-27-release-notes)');
  });

  it('xcode-11_2.page.json: a symbol reference stays backtick code (real page)', () => {
    expect(flatEntryText(parse('xcode-11_2.page.json'))).toContain('In `AVAssetExportSession`, the `allExportPresets()` type method');
  });

  it('wraps codeVoice in a backtick run longer than any run inside the code, and renders empty code as nothing', () => {
    expect(renderInline([{ type: 'codeVoice', code: 'foo()' }])).toBe('`foo()`');
    expect(renderInline([{ type: 'codeVoice', code: 'a`b' }])).toBe('``a`b``');
    expect(renderInline([{ type: 'codeVoice', code: '@``ObjectBinding' }])).toBe('```@``ObjectBinding```');
    expect(renderInline([{ type: 'codeVoice', code: '`x' }])).toBe('`` `x ``');
    expect(renderInline([{ type: 'codeVoice', code: '' }])).toBe('');
  });

  it('renders a reference whose title is empty and whose identifier is empty as nothing', () => {
    expect(renderInline([{ type: 'reference', identifier: '' }], {})).toBe('');
  });

  it('watchos-6.page.json: the real codeVoice with a double backtick is not cut short (real page)', () => {
    expect(flatEntryText(parse('watchos-6.page.json'))).toContain('```@``ObjectBinding```');
  });

  it('numbers an ordered list from its start value (synthetic)', () => {
    const para = (text: string) => ({ type: 'paragraph', inlineContent: [{ type: 'text', text }] });
    const ordered = { type: 'orderedList', start: 3, items: [{ content: [para('x')] }, { content: [para('y')] }] };
    const json = { metadata: { title: 't' }, primaryContentSections: [{ kind: 'content', content: [{ type: 'heading', level: 3, text: 'F' }, { type: 'heading', level: 4, text: 'K' }, { type: 'unorderedList', items: [{ content: [para('top'), ordered] }] }] }], references: {} };
    expect(bulletsOf(parseReleaseNotesPage(json, 's').sections[0].kinds[0])).toEqual(['top\n\n3. x\n4. y']);
  });

  it('xcode-26_5.page.json: the real ordered list that starts at 2 keeps its number (real page)', () => {
    const raw = JSON.stringify(readRaw('xcode-26_5.page.json').primaryContentSections);
    expect(raw).toContain('"start":2');
    expect(flatEntryText(parse('xcode-26_5.page.json'))).toMatch(/\n2\. /);
  });
});
