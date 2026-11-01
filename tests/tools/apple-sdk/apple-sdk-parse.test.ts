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
import { parseReleaseNotesPage, NO_FRAMEWORK_HEADING, NO_KIND_HEADING, type ParsedPage } from '../../../src/tools/apple-sdk/apple-sdk-parse.js';
import { renderInline } from '../../../src/tools/doc-formatter.js';
import { logger } from '../../../src/utils/logger.js';

const FIXTURES = path.join(__dirname, '../../fixtures/apple-sdk');
type Raw = { primaryContentSections: { content: Record<string, unknown>[] }[]; references: Record<string, { title?: string }> };
const readRaw = (name: string): Raw => JSON.parse(readFileSync(path.join(FIXTURES, name), 'utf8')) as Raw;
const parse = (name: string): ParsedPage => parseReleaseNotesPage(readRaw(name), name);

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

const flatBullets = (page: ParsedPage): string[] => page.sections.flatMap((s) => s.kinds.flatMap((k) => k.bullets));

describe('parseReleaseNotesPage on real pages', () => {
  it.each(FIXTURE_COUNTS)('%s: section, kind and bullet counts equal the raw JSON counts', (name, h3, h4, items) => {
    const raw = readRaw(name);
    const measured = measure(raw);
    expect([measured.h3, measured.h4, Object.values(measured.itemsByKind).reduce((a, b) => a + b, 0)]).toEqual([h3, h4, items]);
    const page = parse(name);
    expect(page.sections).toHaveLength(measured.h3);
    expect(page.sections.reduce((n, s) => n + s.kinds.length, 0)).toBe(measured.h4);
    for (const [kind, count] of Object.entries(measured.itemsByKind)) {
      const parsed = page.sections.flatMap((s) => s.kinds).filter((k) => k.kind === kind).reduce((n, k) => n + k.bullets.length, 0);
      expect({ kind, parsed }).toEqual({ kind, parsed: count });
    }
  });

  it('reads the title and the Overview, and is not beta for a final release', () => {
    const page = parse('ios-27_2.page.json');
    expect(page.title).toBe('iOS & iPadOS 27.2 Release Notes');
    expect(page.overview).toContain('27.2 SDK');
    expect(page.isBeta).toBe(false);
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

  it('marks the page beta when the title says beta, or the first sentence of the Overview announces a numbered beta', () => {
    expect(parseReleaseNotesPage(page([heading(2, 'Overview'), para('Plain text.')], 'iOS 99 Beta Release Notes'), 's').isBeta).toBe(true);
    expect(parseReleaseNotesPage(page([heading(2, 'Overview'), para('The iOS 99.1 beta includes new SDKs. Later text.')]), 's').isBeta).toBe(true);
    expect(parseReleaseNotesPage(page([heading(2, 'Overview'), para('Betamax is a tape.')]), 's').isBeta).toBe(false);
  });

  // WHY (TRDD-U2RD1RG6 live scan): a final release mentions a beta of another product later in its Overview; only the first sentence counts.
  it('is not beta when the Overview mentions a beta after its first sentence (synthetic)', () => {
    const later = page([heading(2, 'Overview'), para('Xcode 9.9 includes SDKs. It needs the Xcode 10 beta.'), para('See also the 11 beta notes.')]);
    expect(parseReleaseNotesPage(later, 's').isBeta).toBe(false);
  });

  it.each(['watchos-6.page.json', 'xcode-13_4_1.page.json'])('%s: a final release whose Overview mentions a beta elsewhere is not beta (real page)', (name) => {
    const raw = readRaw(name);
    const overviewText = JSON.stringify(raw.primaryContentSections[0].content.slice(0, 4));
    expect(overviewText).toMatch(/\b\d+(\.\d+)*\s+beta\b/i);
    expect(parse(name).isBeta).toBe(false);
  });

  it('keeps an H4 kind outside the four known ones, as found, and list content with no H4', () => {
    const parsed = parseReleaseNotesPage(page([heading(2, 'Overview'), heading(3, 'Foo'), heading(4, 'Notes'), list(item(para('a'))), heading(3, 'Bar'), list(item(para('b')))]), 's');
    expect(parsed.sections.map((s) => [s.framework, s.kinds.map((k) => [k.kind, k.bullets])])).toEqual([
      ['Foo', [['Notes', ['a']]]],
      ['Bar', [[NO_KIND_HEADING, ['b']]]],
    ]);
  });

  it('renders an unknown node with text as that text, with no warning', () => {
    const warn = jest.spyOn(logger, 'warn').mockImplementation(() => undefined);
    const parsed = parseReleaseNotesPage(page([heading(3, 'F'), heading(4, 'New Features'), list(item({ type: 'futureNode', inlineContent: [{ type: 'text', text: 'kept text' }] }))]), 's');
    expect(parsed.sections[0].kinds[0].bullets).toEqual(['kept text']);
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it('renders an unknown node without text as a visible marker and logs a warning', () => {
    const warn = jest.spyOn(logger, 'warn').mockImplementation(() => undefined);
    const parsed = parseReleaseNotesPage(page([heading(3, 'F'), heading(4, 'New Features'), list(item({ type: 'futureNode', payload: 1 }))]), 's');
    expect(parsed.sections[0].kinds[0].bullets).toEqual(['[unsupported Apple node: futureNode]']);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0][0])).toContain('futureNode');
    warn.mockRestore();
  });

  it('indents a nested list inside its item and numbers an ordered list', () => {
    const nested = { type: 'orderedList', items: [item(para('one')), item(para('two'))] };
    const parsed = parseReleaseNotesPage(page([heading(3, 'F'), heading(4, 'New Features'), list(item(para('top'), nested))]), 's');
    expect(parsed.sections[0].kinds[0].bullets).toEqual(['top\n\n1. one\n2. two']);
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

  it('keeps non-list blocks under a kind as notes, not bullets (synthetic)', () => {
    const kinds = kindsOf(page([heading(3, 'F'), heading(4, 'Known Issues'), para('Intro.'), { type: 'aside', style: 'important', name: 'Important', content: [para('Careful.')] }, list(item(para('a')), item(para('b')))]));
    expect(kinds).toEqual([{ kind: 'Known Issues', notes: ['Intro.', '> Important: Careful.'], bullets: ['a', 'b'] }]);
  });

  it('skips a thematicBreak between kinds: it is neither a bullet nor a note', () => {
    const kinds = kindsOf(page([heading(3, 'F'), heading(4, 'New Features'), list(item(para('a'))), { type: 'thematicBreak' }, list(item(para('b')))]));
    expect(kinds).toEqual([{ kind: 'New Features', notes: [], bullets: ['a', 'b'] }]);
  });

  it('turns an H5 or H6 into a bold sub-label note of the current kind, and into an Overview line before any section', () => {
    const parsed = parseReleaseNotesPage(page([heading(2, 'Overview'), heading(5, 'Intro label'), heading(3, 'F'), heading(4, 'New Features'), heading(6, 'Sub'), list(item(para('a')))]), 's');
    expect(parsed.overview).toBe('**Intro label**');
    expect(parsed.sections[0].kinds[0]).toEqual({ kind: 'New Features', notes: ['**Sub**'], bullets: ['a'] });
  });

  it('puts an H4 before any H3 under the section "(no framework heading)"', () => {
    const parsed = parseReleaseNotesPage(page([heading(2, 'Overview'), heading(4, 'New Features'), list(item(para('a'))), heading(3, 'Later'), heading(4, 'Fixed'), list(item(para('b')))]), 's');
    expect(parsed.sections.map((s) => [s.framework, s.level, s.kinds.map((k) => k.kind)])).toEqual([
      [NO_FRAMEWORK_HEADING, 3, ['New Features']],
      ['Later', 3, ['Fixed']],
    ]);
  });

  it('opens a level-2 section for an H2 other than Overview, whose H3 headings are kinds (synthetic)', () => {
    const parsed = parseReleaseNotesPage(page([heading(2, 'Overview'), para('o'), heading(2, 'CSS'), heading(3, 'New Features'), list(item(para('a'))), heading(3, 'Resolved Issues'), list(item(para('b'))), heading(2, 'Media'), list(item(para('c')))]), 's');
    expect(parsed.sections.map((s) => [s.framework, s.level, s.kinds.map((k) => [k.kind, k.bullets])])).toEqual([
      ['CSS', 2, [['New Features', ['a']], ['Resolved Issues', ['b']]]],
      ['Media', 2, [[NO_KIND_HEADING, ['c']]]],
    ]);
  });

  it('safari-16_5.page.json: every H2 other than Overview is a level-2 section and its H3 count equals its kind count (real page)', () => {
    const content = readRaw('safari-16_5.page.json').primaryContentSections[0].content;
    const h2 = content.filter((b) => b.type === 'heading' && b.level === 2 && b.text !== 'Overview').length;
    const h3 = content.filter((b) => b.type === 'heading' && b.level === 3).length;
    const page = parse('safari-16_5.page.json');
    expect(h2).toBeGreaterThan(1);
    expect(page.sections).toHaveLength(h2);
    expect(page.sections.every((s) => s.level === 2)).toBe(true);
    expect(page.sections.reduce((n, s) => n + s.kinds.length, 0)).toBe(h3);
  });

  it('macos-13.page.json: the Known Issues aside is a note and there are no bullets (real page)', () => {
    const kind = parse('macos-13.page.json').sections.flatMap((s) => s.kinds).find((k) => k.kind === 'Known Issues');
    expect(kind?.bullets).toEqual([]);
    expect(kind?.notes).toHaveLength(1);
    expect(kind?.notes[0]).toMatch(/^> Important: Update to macOS Ventura 13 beta 6/);
  });

  it('macos-13_1.page.json: a codeListing and a paragraph directly under a kind are notes, in page order (real page)', () => {
    const raw = readRaw('macos-13_1.page.json').primaryContentSections[0].content;
    const rawNonList = raw.filter((b) => !['heading', 'unorderedList', 'orderedList'].includes(b.type as string)).slice(1);
    const kind = parse('macos-13_1.page.json').sections.flatMap((s) => s.kinds).find((k) => k.kind === 'Resolved Issues');
    expect(rawNonList.length).toBeGreaterThan(1);
    expect(kind?.notes).toHaveLength(rawNonList.length);
    expect(kind?.notes.some((n) => n.startsWith('```'))).toBe(true);
    expect(kind?.bullets).toHaveLength(1);
  });

  it('ios-16_3.page.json: paragraphs under an H3 with no H4 are notes of the unnamed kind (real page)', () => {
    const raw = readRaw('ios-16_3.page.json').primaryContentSections[0].content;
    const paragraphs = raw.filter((b, i) => b.type === 'paragraph' && i > raw.findIndex((x) => x.type === 'heading' && x.level === 3)).length;
    const kinds = parse('ios-16_3.page.json').sections.flatMap((s) => s.kinds);
    expect(paragraphs).toBeGreaterThan(0);
    expect(kinds.map((k) => k.kind)).toEqual([NO_KIND_HEADING]);
    expect(kinds[0].notes).toHaveLength(paragraphs);
    expect(kinds[0].bullets).toEqual([]);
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
    sym: { title: 'UITextView', type: 'topic', kind: 'symbol', url: '/documentation/uikit/uitextview' },
    art: { title: 'Xcode 27 Release Notes', type: 'topic', kind: 'article', url: '/documentation/xcode-release-notes/xcode-27-release-notes' },
    tech: { title: 'Swift', type: 'topic', kind: 'technologies', url: '/documentation/swift' },
    lnk: { title: 'Beta Software Downloads', type: 'link', url: 'https://developer.apple.com/download/' },
    rel: { title: 'Xcode 27 Release Notes', type: 'link', url: '/documentation/Xcode-Release-Notes/xcode-27-release-notes' },
    ovr: { title: 'proposals/0006-system-stat.md', overridingTitle: 'SYS-0006', type: 'link', url: 'https://example.com/0006' },
  };

  it('renders a symbol as backtick code, an article or technology as `title (absolute url)`', () => {
    expect(renderInline([ref('sym')], refs)).toBe('`UITextView`');
    expect(renderInline([ref('art')], refs)).toBe('Xcode 27 Release Notes (https://developer.apple.com/documentation/xcode-release-notes/xcode-27-release-notes)');
    expect(renderInline([ref('tech')], refs)).toBe('Swift (https://developer.apple.com/documentation/swift)');
  });

  it('renders a link entry as `title (url)`, resolving a site-relative url against developer.apple.com', () => {
    expect(renderInline([ref('lnk')], refs)).toBe('Beta Software Downloads (https://developer.apple.com/download/)');
    expect(renderInline([ref('rel')], refs)).toBe('Xcode 27 Release Notes (https://developer.apple.com/documentation/Xcode-Release-Notes/xcode-27-release-notes)');
  });

  it('honours overridingTitle on the entry and on the node', () => {
    expect(renderInline([ref('ovr')], refs)).toBe('SYS-0006 (https://example.com/0006)');
    expect(renderInline([ref('lnk', { overridingTitle: 'Downloads' })], refs)).toBe('Downloads (https://developer.apple.com/download/)');
  });

  it('ios-27-overriding.page.json: the real overridingTitle replaces the table title (real page)', () => {
    const raw = readRaw('ios-27-overriding.page.json');
    const text = flatBulletsOf(parse('ios-27-overriding.page.json'));
    expect(JSON.stringify(raw.primaryContentSections)).toContain('"overridingTitle":"SYS-0006"');
    expect(text).toContain('SYS-0006 (https://github.com/apple/swift-system/blob/main/Proposals/0006-system-stat.md)');
  });

  it('ios-27-xlink.page.json: a site-relative link entry renders with the absolute Apple url (real page)', () => {
    expect(parse('ios-27-xlink.page.json').overview).toContain('Xcode 27 Release Notes (https://developer.apple.com/documentation/Xcode-Release-Notes/xcode-27-release-notes)');
  });

  it('xcode-11_2.page.json: a symbol reference stays backtick code (real page)', () => {
    expect(flatBulletsOf(parse('xcode-11_2.page.json'))).toContain('In `AVAssetExportSession`, the `allExportPresets()` type method');
  });

  it('wraps codeVoice in a backtick run longer than any run inside the code', () => {
    expect(renderInline([{ type: 'codeVoice', code: 'foo()' }])).toBe('`foo()`');
    expect(renderInline([{ type: 'codeVoice', code: 'a`b' }])).toBe('``a`b``');
    expect(renderInline([{ type: 'codeVoice', code: '@``ObjectBinding' }])).toBe('```@``ObjectBinding```');
    expect(renderInline([{ type: 'codeVoice', code: '`x' }])).toBe('`` `x ``');
  });

  it('watchos-6.page.json: the real codeVoice with a double backtick is not cut short (real page)', () => {
    expect(flatBulletsOf(parse('watchos-6.page.json'))).toContain('```@``ObjectBinding```');
  });

  it('numbers an ordered list from its start value (synthetic)', () => {
    const para = (text: string) => ({ type: 'paragraph', inlineContent: [{ type: 'text', text }] });
    const ordered = { type: 'orderedList', start: 3, items: [{ content: [para('x')] }, { content: [para('y')] }] };
    const json = { metadata: { title: 't' }, primaryContentSections: [{ kind: 'content', content: [{ type: 'heading', level: 3, text: 'F' }, { type: 'heading', level: 4, text: 'K' }, { type: 'unorderedList', items: [{ content: [para('top'), ordered] }] }] }], references: {} };
    expect(parseReleaseNotesPage(json, 's').sections[0].kinds[0].bullets).toEqual(['top\n\n3. x\n4. y']);
  });

  it('xcode-26_5.page.json: the real ordered list that starts at 2 keeps its number (real page)', () => {
    const raw = JSON.stringify(readRaw('xcode-26_5.page.json').primaryContentSections);
    expect(raw).toContain('"start":2');
    expect(flatBulletsOf(parse('xcode-26_5.page.json'))).toMatch(/\n2\. /);
  });
});

function flatBulletsOf(page: ParsedPage): string {
  return page.sections.flatMap((s) => s.kinds.flatMap((k) => [...k.notes, ...k.bullets])).join('\n');
}
