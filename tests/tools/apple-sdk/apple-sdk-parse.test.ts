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
import { parseReleaseNotesPage, NO_KIND_HEADING, type ParsedPage } from '../../../src/tools/apple-sdk/apple-sdk-parse.js';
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

  it('marks the page beta when the title or the Overview says beta', () => {
    expect(parseReleaseNotesPage(page([heading(2, 'Overview'), para('Plain text.')], 'iOS 99 Beta Release Notes'), 's').isBeta).toBe(true);
    expect(parseReleaseNotesPage(page([heading(2, 'Overview'), para('This SDK is in beta 3.')]), 's').isBeta).toBe(true);
    expect(parseReleaseNotesPage(page([heading(2, 'Overview'), para('Betamax is a tape.')]), 's').isBeta).toBe(false);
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
