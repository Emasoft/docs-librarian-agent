/**
 * TRDD-FG8GXGEF Part 3c — the short inline answer of search_claude_code_docs.
 *
 * Contract under test:
 * - the score bands: strong at or above JEV_CONFIG.WEAK_MATCH, weak at or above NO_STRONG_MATCH, otherwise none (boundaries only, never which band a live query lands in);
 * - the inline shape: header, band line, report path, one numbered line per listed section with the whole-section and best-window line ranges, the changelog pointer when given, the labelled verbatim best window of #1, the Jev line;
 * - the query preflight (blank, JSON-encoded length cap) and the header escaping.
 *
 * Pure functions, no network and no disk.
 */

import { AppError, ErrorType } from '../../../src/types/error.js';
import {
  assembleInlineOutput,
  assertCcDocsQueryFits,
  bestMatchBand,
  bestMatchLine,
  ccDocsChangelogPointer,
  ccDocsSearchHeader,
  type InlineInput,
} from '../../../src/tools/cc-docs/cc-docs-assemble.js';
import { CC_DOCS_CHANGELOG_URL, CC_DOCS_MAX_ENCODED_QUERY_CHARS, CC_DOCS_RESPONSE_CHAR_LIMIT, JEV_CONFIG } from '../../../src/utils/constants.js';
import { fakeRecalled } from './recalled-fixture.js';

describe('bestMatchBand', () => {
  it('is strong at WEAK_MATCH and above, weak from NO_STRONG_MATCH up to WEAK_MATCH, none below NO_STRONG_MATCH', () => {
    const weak = JEV_CONFIG.WEAK_MATCH;
    const floor = JEV_CONFIG.NO_STRONG_MATCH;
    expect(bestMatchBand(1)).toBe('strong');
    expect(bestMatchBand(weak)).toBe('strong');
    expect(bestMatchBand(weak - 1e-9)).toBe('weak');
    expect(bestMatchBand(floor)).toBe('weak');
    expect(bestMatchBand(floor - 1e-9)).toBe('none');
    expect(bestMatchBand(0)).toBe('none');
  });

  it('prints the band and the score to three decimals', () => {
    expect(bestMatchLine(0.82)).toBe('Best match: strong (best score 0.820)');
    expect(bestMatchLine(0.4)).toBe('Best match: weak (best score 0.400)');
    expect(bestMatchLine(0.1)).toBe('Best match: none (best score 0.100)');
  });
});

describe('assembleInlineOutput', () => {
  const top = fakeRecalled({
    pageSlug: 'hooks',
    pageTitle: 'Hooks guide',
    headingPath: ['Hooks', 'Events'],
    id: 'hooks--hooks--events',
    text: '### Events\n\nFirst part.\n\nSecond part.\n',
    score: 0.82,
    window: { start: 'first '.length, end: 14 },
    prefix: 'REPEATED HEADER\n',
    label: 'window 2/3',
  });
  const second = fakeRecalled({ pageSlug: 'settings', pageTitle: 'Settings', headingPath: ['Scopes'], id: 'settings--scopes', text: '## Scopes\n\nScope text.\n', score: 0.41 });
  const base = (over: Partial<InlineInput> = {}): InlineInput => ({
    query: 'hooks events',
    bestScore: 0.82,
    reportPath: '/abs/reports/20261129_070509+0100-hooks-events.md',
    listed: [
      { recalled: top, ranges: { block: { start: 40, end: 75 }, bestWindow: { start: 52, end: 70 } } },
      { recalled: second, ranges: { block: { start: 80, end: 90 }, bestWindow: { start: 80, end: 90 } } },
    ],
    changelogPointer: null,
    usage: 'Jev: 2 requests, 20 input tokens, $0.0002',
    ...over,
  });

  it('prints the header, the band line, the report path, a numbered line per section with both line ranges, the labelled best window and the Jev line, in that order', () => {
    const out = assembleInlineOutput(base());
    const windowBody = 'REPEATED HEADER\n' + top.unit.text.slice('first '.length, 14);
    expect(out).toBe(
      [
        'Claude Code docs search: "hooks events"',
        'Best match: strong (best score 0.820)',
        'Report: /abs/reports/20261129_070509+0100-hooks-events.md  (grep it; full section text, code intact)',
        '1. Hooks guide > Hooks > Events | hooks--hooks--events | 0.820 | report lines 40-75 (best window 52-70)',
        '2. Settings > Scopes | settings--scopes | 0.410 | report lines 80-90 (best window 80-90)',
        '',
        'Best-scoring part of #1 (window 2/3; the answer may be elsewhere in the section, see report lines 40-75):',
        windowBody,
        '',
        'Jev: 2 requests, 20 input tokens, $0.0002',
      ].join('\n'),
    );
  });

  it('puts the changelog pointer line right after the section list when given, and nowhere otherwise', () => {
    const pointer = ccDocsChangelogPointer(CC_DOCS_CHANGELOG_URL, 0.9);
    const lines = assembleInlineOutput(base({ changelogPointer: pointer })).split('\n');
    expect(lines[5]).toBe(pointer);
    expect(assembleInlineOutput(base())).not.toContain('Changelog:');
  });

  it('lists a weak or no-match best section with its band instead of hiding it', () => {
    const out = assembleInlineOutput(base({ bestScore: 0.12 }));
    expect(out.split('\n')[1]).toBe('Best match: none (best score 0.120)');
    expect(out).toContain('1. Hooks guide > Hooks > Events');
  });

  it('fails on an empty list instead of printing an answer with nothing in it', () => {
    expect(() => assembleInlineOutput(base({ listed: [] }))).toThrow(AppError);
  });

  it('stays below the response limit with 20 listed sections and a window of 12 KB', () => {
    const big = fakeRecalled({ pageSlug: 'big', pageTitle: 'Big', headingPath: ['Huge'], id: 'big--huge', text: `## Huge\n${'x'.repeat(12 * 1024)}`, score: 0.9 });
    const listed = Array.from({ length: 20 }, () => ({ recalled: big, ranges: { block: { start: 1, end: 2 }, bestWindow: { start: 1, end: 2 } } }));
    const out = assembleInlineOutput(base({ listed, query: 'q'.repeat(CC_DOCS_MAX_ENCODED_QUERY_CHARS - 2) }));
    expect(out.length).toBeLessThan(CC_DOCS_RESPONSE_CHAR_LIMIT);
  });
});

describe('ccDocsSearchHeader and assertCcDocsQueryFits', () => {
  it('JSON-encodes the query in the header', () => {
    expect(ccDocsSearchHeader('quote " and \\ backslash')).toBe('Claude Code docs search: "quote \\" and \\\\ backslash"');
  });

  it('rejects a blank query and a query whose JSON-encoded length is above the cap, and accepts one exactly at the cap', () => {
    for (const query of ['', '   ', '\n\t']) {
      expect(() => assertCcDocsQueryFits(query)).toThrow(/blank/);
    }
    const atCap = 'q'.repeat(CC_DOCS_MAX_ENCODED_QUERY_CHARS - 2);
    expect(() => assertCcDocsQueryFits(atCap)).not.toThrow();
    let error: unknown;
    try {
      assertCcDocsQueryFits(atCap + 'q');
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).type).toBe(ErrorType.INVALID_INPUT);
    expect((error as AppError).message).toContain(`${CC_DOCS_MAX_ENCODED_QUERY_CHARS + 1} characters once JSON-encoded`);
  });

  it('counts an escaped character twice', () => {
    const query = '"'.repeat(CC_DOCS_MAX_ENCODED_QUERY_CHARS / 2);
    expect(() => assertCcDocsQueryFits(query)).toThrow(/characters once JSON-encoded/);
  });
});
