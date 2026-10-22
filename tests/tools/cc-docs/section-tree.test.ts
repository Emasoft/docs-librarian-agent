
/**
 * TRDD-WXJTXCAY increment 5 slice 2 — section tree.
 *
 * Contract under test (one rule per `it`):
 * - an H2 heading with no H3 children is ONE WHOLE LEAF: one unit whose body
 *   runs to the next H2 (or the end of the text) and NEVER includes its own
 *   heading line;
 * - an H2 heading WITH H3 children contributes ONLY ITS LEAD, and each H3 is
 *   ONE WHOLE LEAF;
 * - a unit's byte range starts at the FIRST BYTE of the heading line
 *   (leading indentation included) and ends at the END of the body.
 */

import * as fs from 'node:fs';
import * as path from 'node:path';

import { deriveSectionIds } from '../../../src/tools/cc-docs/section-id.js';
import {
  buildSectionTree,
  type SectionTreeDiagnostics,
  type SectionUnit,
} from '../../../src/tools/cc-docs/section-tree.js';

describe('TRDD-WXJTXCAY increment 5 slice 2 — section tree', () => {
  it('treats an H2 with no H3 children as one whole leaf unit', () => {
    const text = [
      '## First',
      '',
      'Body of first.',
      '',
      '## Second',
      '',
      'Body of second.',
    ].join('\n');

    const units = buildSectionTree(text);

    expect(units).toHaveLength(2);
    expect(units[0].headingPath).toEqual(['First']);
    expect(units[0].body).toContain('Body of first.');
    expect(units[0].body).not.toContain('## First');
    expect(units[1].headingPath).toEqual(['Second']);
    expect(units[1].body).toContain('Body of second.');
    expect(units[1].body).not.toContain('## Second');

    // The byte range starts at the heading line's first byte and ends after the body.
    const first = units[0];
    expect(text.slice(first.byteRange.start, first.byteRange.end)).toContain('## First');
    expect(text.slice(first.byteRange.start, first.byteRange.end)).toContain('Body of first.');

    // The second unit starts at the second heading.
    const second = units[1];
    expect(text.slice(second.byteRange.start)).toMatch(/^## Second/);
  });

  it('recognises an indented H2 and starts its byte range at the indentation', () => {
    const text = [
      '## Plain',
      '',
      'Body of plain.',
      '',
      '   ## Indented',
      '',
      'Body of indented.',
    ].join('\n');

    const units = buildSectionTree(text);

    expect(units).toHaveLength(2);
    const indented = units[1];
    expect(indented.headingPath).toEqual(['Indented']);
    expect(indented.body).toContain('Body of indented.');
    expect(text.slice(indented.byteRange.start)).toMatch(/^ {3}## Indented/);
    expect(text.slice(indented.byteRange.start, indented.byteRange.end)).toContain('Body of indented.');
  });

  it('gives an H2 with H3 children only its lead, and each H3 is a whole leaf', () => {
    const text = [
      '## Guide',
      '',
      'Lead text of guide.',
      '',
      '### First step',
      '',
      'Body of first step.',
      '',
      '### Second step',
      '',
      'Body of second step.',
      '',
      '## Next',
      '',
      'Body of next.',
    ].join('\n');

    const units = buildSectionTree(text);

    expect(units).toHaveLength(4);
    expect(units[0].headingPath).toEqual(['Guide']);
    expect(units[0].body).toContain('Lead text of guide.');
    expect(units[0].body).not.toContain('Body of first step.');
    expect(units[1].headingPath).toEqual(['Guide', 'First step']);
    expect(units[1].body).toContain('Body of first step.');
    expect(units[1].body).not.toContain('Body of second step.');
    expect(units[2].headingPath).toEqual(['Guide', 'Second step']);
    expect(units[2].body).toContain('Body of second step.');
    expect(units[3].headingPath).toEqual(['Next']);
    expect(units[3].body).toContain('Body of next.');
    expect(units[0].level).toBe(2);
    expect(units[1].level).toBe(3);
    for (const unit of units) {
      expect(unit.body).not.toMatch(/^ {0,3}#{2,3} /m);
    }
  });

  it('gives the trailing content after an H2\'s last H3 to that H3, not to the H2', () => {
    const text = [
      '## Guide',
      '',
      'Lead text of guide.',
      '',
      '### Only step',
      '',
      'Body of only step.',
      '',
      'Trailing content of the H2 section.',
      '',
      '## Next',
      '',
      'Body of next.',
    ].join('\n');

    const units = buildSectionTree(text);

    expect(units).toHaveLength(3);
    expect(units[0].headingPath).toEqual(['Guide']);
    expect(units[0].body).not.toContain('Trailing content of the H2 section.');
    expect(units[1].headingPath).toEqual(['Guide', 'Only step']);
    expect(units[1].body).toContain('Body of only step.');
    expect(units[1].body).toContain('Trailing content of the H2 section.');
  });

  it('recognises an indented H3 and starts its byte range at the indentation', () => {
    const text = [
      '## Guide',
      '',
      'Lead text of guide.',
      '',
      '   ### Indented',
      '',
      'Body of indented.',
    ].join('\n');

    const units = buildSectionTree(text);

    const indented = units[1];
    expect(indented.headingPath).toEqual(['Guide', 'Indented']);
    expect(indented.level).toBe(3);
    expect(indented.body).toContain('Body of indented.');
    expect(text.slice(indented.byteRange.start)).toMatch(/^ {3}### Indented/);
  });

  it('does not recognise a heading inside a backtick fence', () => {
    const text = [
      '## Guide',
      '',
      'Lead text of guide.',
      '',
      '```bash',
      '## not a heading',
      '### also not a heading',
      '```',
      '',
      '### Real step',
      '',
      'Body of real step.',
    ].join('\n');

    const units = buildSectionTree(text);

    // The fenced lines are CONTENT: they belong to the 'Guide' lead, and they
    // do not open units of their own.
    expect(units.map((unit) => unit.headingPath)).toEqual([
      ['Guide'],
      ['Guide', 'Real step'],
    ]);
    expect(units[0].body).toContain('## not a heading');
    expect(units[0].body).toContain('### also not a heading');
    // The lead therefore has content, so the H2 is not promoted away.
    expect(units[0].body).toContain('Lead text of guide.');
  });

  it('does not recognise a heading inside a tilde fence', () => {
    const text = [
      '## Guide',
      '',
      '~~~',
      '## not a heading',
      '~~~',
      '',
      '### Real step',
      '',
      'Body of real step.',
    ].join('\n');

    const units = buildSectionTree(text);

    expect(units.map((unit) => unit.headingPath)).toEqual([
      ['Guide'],
      ['Guide', 'Real step'],
    ]);
    expect(units[0].body).toContain('## not a heading');
  });

  it('does not close a fence on a run shorter than the opener', () => {
    const text = [
      '## Guide',
      '',
      '````',
      '```',
      '## still content',
      '````',
      '',
      '### Real step',
      '',
      'Body of real step.',
    ].join('\n');

    const units = buildSectionTree(text);

    // The inner ``` does NOT close the ```` block — it is SHORTER, so it is
    // content — so the '## still content' line is content too, and the block
    // ends at the ```` closer.
    expect(units.map((unit) => unit.headingPath)).toEqual([
      ['Guide'],
      ['Guide', 'Real step'],
    ]);
    expect(units[0].body).toContain('## still content');
  });

  it('closes a fence on a run longer than the opener', () => {
    const text = [
      '## Guide',
      '',
      '```',
      '## still content',
      '````',
      '',
      '### Real step',
      '',
      'Body of real step.',
    ].join('\n');

    const units = buildSectionTree(text);

    // The closing run is LONGER than the opener's, and that IS allowed: the
    // block closes at the ```` and the '### Real step' heading after it is a
    // heading. (This is the other half of the rule the previous test did not
    // pin.)
    expect(units.map((unit) => unit.headingPath)).toEqual([
      ['Guide'],
      ['Guide', 'Real step'],
    ]);
    expect(units[0].body).toContain('## still content');
  });

  it('does not close a fence on a line carrying an info string', () => {
    const text = [
      '## Guide',
      '',
      '```',
      '```js',
      '## still content',
      '```',
      '',
      '### Real step',
      '',
      'Body of real step.',
    ].join('\n');

    const units = buildSectionTree(text);

    // '```js' carries text after the marker, so it is CONTENT, not a
    // closer: the block continues and the heading inside it is content.
    expect(units.map((unit) => unit.headingPath)).toEqual([
      ['Guide'],
      ['Guide', 'Real step'],
    ]);
    expect(units[0].body).toContain('## still content');
  });

  it('keeps a fenced block inside its unit body and byte range', () => {
    const text = [
      '## Guide',
      '',
      '```bash',
      'echo hello',
      '```',
      '',
      '### Real step',
      '',
      'Body of real step.',
    ].join('\n');

    const units = buildSectionTree(text);

    // The fenced lines are in the unit's BODY...
    expect(units[0].body).toContain('echo hello');
    // The fence's OPENING MARKER LINE is in the body too: the module keeps
    // the fence verbatim, so an implementation that STRIPPED the fence
    // markers from a body would fail here.
    expect(units[0].body).toContain('```bash');
    // ...AND in its byte range: the range covers the heading line and the
    // body, so the fenced text is inside the slice as well.
    const slice = text.slice(units[0].byteRange.start, units[0].byteRange.end);
    expect(slice).toContain('echo hello');
    // And the range still ends at the NEXT heading's first byte, exclusive.
    expect(text[units[0].byteRange.end]).toBe('#');
  });

  it('treats a heading inside a fence that straddles it as content', () => {
    const text = [
      '## Guide',
      '',
      '```markdown',
      '## not a heading',
      '```',
      '',
      '### Real step',
      '',
      'Body of real step.',
    ].join('\n');

    const units = buildSectionTree(text);

    // The fence opens and closes around the '## not a heading' line. That
    // line must be CONTENT — it must not open a unit, and it must not split
    // the unit above it — while the unit that FOLLOWS the fence is still
    // formed. NOTE: there is NO unit strictly BEFORE the fence: it sits
    // inside the 'Guide' unit's lead, so 'Guide' CONTAINS the fence rather
    // than preceding it.
    expect(units.map((unit) => unit.headingPath)).toEqual([
      ['Guide'],
      ['Guide', 'Real step'],
    ]);
    expect(units[0].body).toContain('## not a heading');
  });

  it('[FIXED 5c] a column-0 heading inside a fence indented 4+ is code, not a heading', () => {
    // INCREMENT 5c FIXED THIS. It used to be a skipped KNOWN DEFECT: FENCE_PATTERN
    // was `^ {0,3}`, so a fence indented 4+ never opened and the column-0
    // heading inside it opened a unit. FENCE_PATTERN now recognises a fence at
    // ANY indentation (the MDX rule, cited at FENCE_PATTERN), so the fence
    // opens and the heading line is content.
    //
    // THE SHAPE: a list item, then a fence indented 4, then a `## ` heading at
    // column 0, then the closing fence indented 4.
    //
    // WHAT HAPPENS (the assertion below): the line is code inside a fence, so
    // it opens no unit and the page yields NO units at all.
    //
    // DO NOT fix this expectation if it fails for a reason unrelated to the
    // fence handling. The '[]' is a property of THIS SHAPE — a page whose only
    // content is a fence — and later increments change the unit shape on
    // purpose: inc 7 re-derives bodies at safe block boundaries and inc 8
    // assembles them, so the set of units this page yields may legitimately
    // change. IF THE UNIT SHAPE CHANGES, RE-DERIVE this expectation and say in
    // the commit WHY it moved. A failing expectation that is not about the
    // fence is a SIGNAL about the shape, not a bug in the fence handling.
    const text = [
      '- item',
      '    ```bash',
      '## not a heading',
      '    ```',
    ].join('\n');

    const diag = freshDiagnostics();
    const units = buildSectionTree(text, diag);

    expect(units.map((unit) => unit.headingPath)).toEqual([]);
    expect(diag.fencesOpenedAtIndent4Plus).toBe(1);
  });

  it('promotes the children when the lead is empty, and never emits an empty parent', () => {
    const text = [
      '## Overview',
      '',
      '### Install',
      '',
      'Body of install.',
      '',
      '### Configure',
      '',
      'Body of configure.',
    ].join('\n');

    const units = buildSectionTree(text);

    // NO unit for the 'Overview' H2: its lead is empty, so it contributes
    // nothing, and an empty-bodied unit is never emitted.
    expect(units.map((unit) => unit.headingPath)).toEqual([
      ['Overview', 'Install'],
      ['Overview', 'Configure'],
    ]);
    // THE RULE, NAMED: the H2 contributes NO unit of its own — it is not
    // merely absent from the expectation above, it is DROPPED.
    expect(units.some((unit) => unit.headingPath.length === 1)).toBe(false);
    // No unit anywhere has an empty body — an empty-bodied parent is never
    // emitted.
    for (const unit of units) {
      expect(unit.body.trim().length).toBeGreaterThan(0);
    }
  });

  it('treats a whitespace-only lead as empty', () => {
    const text = [
      '## Overview',
      '   ',
      '\t',
      '### Install',
      '',
      'Body of install.',
    ].join('\n');

    const units = buildSectionTree(text);

    expect(units.map((unit) => unit.headingPath)).toEqual([['Overview', 'Install']]);
  });

  it('keeps the H2 unit when its lead has content', () => {
    const text = [
      '## Overview',
      '',
      'A real lead.',
      '',
      '### Install',
      '',
      'Body of install.',
    ].join('\n');

    const units = buildSectionTree(text);

    expect(units.map((unit) => unit.headingPath)).toEqual([
      ['Overview'],
      ['Overview', 'Install'],
    ]);
    expect(units[0].body).toContain('A real lead.');
  });

  it('pins the byte-range convention: start inclusive, end exclusive, slice equals heading plus body', () => {
    const text = [
      '## Guide',
      '',
      'Lead text of guide.',
      '',
      '### Only step',
      '',
      'Body of only step.',
    ].join('\n');

    const units = buildSectionTree(text);

    for (const unit of units) {
      const slice = text.slice(unit.byteRange.start, unit.byteRange.end);
      // The slice is the unit's heading line, ITS TERMINATOR, and its body —
      // nothing else. The terminator is part of the range because the body
      // starts just past it.
      const headingLine = text.slice(unit.byteRange.start).split('\n')[0].replace(/\r$/, '');
      // The slice is the heading line, ITS TERMINATOR, and the body — and
      // nothing else. The terminator form is not asserted: the rule does not
      // pin a line ending, and a CRLF page would break a test that did.
      expect(slice.startsWith(headingLine)).toBe(true);
      expect(slice.endsWith(unit.body)).toBe(true);
      // The terminator's length is DERIVED from the slice, not assumed: it
      // is one byte for LF and two for CRLF, and the rule pins neither.
      const terminatorLength = slice.length - headingLine.length - unit.body.length;
      expect(terminatorLength).toBeGreaterThan(0);
      expect(slice.slice(headingLine.length, headingLine.length + terminatorLength)).toMatch(/^\r?\n$/);
    }
    // The H2's range does NOT reach into the H3's heading line: it ends at
    // that line's FIRST BYTE, exclusively. (The H3's own range does contain
    // its own heading line — that is what the range is for.)
    expect(text.slice(units[0].byteRange.start, units[0].byteRange.end)).not.toContain('### Only step');
    expect(text[units[0].byteRange.end]).toBe('#');
    // Consecutive units are ADJACENT: the previous unit's end is the next
    // unit's start, and the ranges do not overlap.
    expect(units[0].byteRange.end).toBe(units[1].byteRange.start);
    expect(text.slice(units[0].byteRange.start, units[0].byteRange.end)).not.toContain('### Only step');
    expect(text.slice(units[1].byteRange.start, units[1].byteRange.end)).toContain('Body of only step.');
  });

  it('lists the units in document order with their full heading paths', () => {
    const text = [
      '## Guide',
      '',
      'Lead text of guide.',
      '',
      '### First step',
      '',
      'Body of first step.',
      '',
      '### Second step',
      '',
      'Body of second step.',
      '',
      '## Next',
      '',
      'Body of next.',
    ].join('\n');

    const units = buildSectionTree(text);

    // The ORDERED list of heading paths is the shape the consumers rely on:
    // the H2's lead comes first, then its children in document order, then
    // the next H2. A count alone would not catch the children being swapped.
    expect(units.map((unit) => unit.headingPath)).toEqual([
      ['Guide'],
      ['Guide', 'First step'],
      ['Guide', 'Second step'],
      ['Next'],
    ]);
    expect(units.map((unit) => unit.level)).toEqual([2, 3, 3, 2]);
  });

  it('does not treat a level-3 heading as a level-2 heading', () => {
    const onlyH3 = [
      '### Lonely',
      '',
      'Body of lonely.',
    ].join('\n');

    expect(buildSectionTree(onlyH3)).toHaveLength(0);

    const withH4 = [
      '## Guide',
      '',
      'Lead text of guide.',
      '',
      '#### H4',
      '',
      'Body of h4.',
    ].join('\n');

    const units = buildSectionTree(withH4);

    expect(units).toHaveLength(1);
    expect(units[0].headingPath).toEqual(['Guide']);
    expect(units[0].body).toContain('Body of h4.');
  });
});

/** Fresh diagnostics object pre-filled with the sentinel -1: a stub that writes nothing fails every `toBe(0)` honestly. */
function freshDiagnostics(): SectionTreeDiagnostics {
  return {
    rawHeadings: -1,
    anchors: -1,
    unclosedHtmlBlocks: -1,
    unclosedRawHeadings: -1,
    headingLinesInsideBlocks: -1,
    skippedNestedOpeners: -1,
    fencesOpenedAtIndent4Plus: -1,
    unclosedFences: -1,
  };
}

const paths = (units: SectionUnit[]): string[][] => units.map((unit) => unit.headingPath);
const rangeText = (text: string, unit: SectionUnit): string =>
  text.slice(unit.byteRange.start, unit.byteRange.end);

describe('TRDD-WXJTXCAY increment 5b — block atomicity, raw headings, anchors', () => {
  // ---- Block atomicity ----------------------------------------------------
  it.each([
    ['script', '<script>', '</script>'],
    ['pre', '<pre>', '</pre>'],
    ['style', '<style>', '</style>'],
  ])('[NEW] test 1: a type-1 <%s> element is atomic', (_name, open, close) => {
    const text = ['## Intro', '', 'Intro text.', '', open, '## Fake', '### Fake', 'var a;', close, '', '## Next', '', 'Next text.'].join('\n');
    const diag = freshDiagnostics();
    const units = buildSectionTree(text, diag);
    expect(units).toHaveLength(2);
    expect(paths(units)).toEqual([['Intro'], ['Next']]);
    expect(rangeText(text, units[0])).toContain(close);
    expect(rangeText(text, units[0])).toContain('## Fake');
    expect(diag.headingLinesInsideBlocks).toBe(2);
    expect(diag.unclosedHtmlBlocks).toBe(0);
  });

  it('[NEW] test 2: a multi-line HTML comment is atomic', () => {
    const text = ['## Intro', '', '<!--', '## Fake', '-->', '', '## Next', '', 'x'].join('\n');
    const diag = freshDiagnostics();
    const units = buildSectionTree(text, diag);
    expect(paths(units)).toEqual([['Intro'], ['Next']]);
    expect(rangeText(text, units[0])).toContain('-->');
    expect(diag.headingLinesInsideBlocks).toBe(1);
  });

  it.each([
    ['processing instruction', '<?php', '?>'],
    ['CDATA', '<![CDATA[', ']]>'],
  ])('[NEW] test 3: a %s block is atomic', (_name, open, close) => {
    const text = ['## Intro', '', open, '## Fake', close, '', '## Next', '', 'x'].join('\n');
    const diag = freshDiagnostics();
    const units = buildSectionTree(text, diag);
    expect(paths(units)).toEqual([['Intro'], ['Next']]);
    expect(rangeText(text, units[0])).toContain(close);
    expect(diag.headingLinesInsideBlocks).toBe(1);
  });

  it('[NEW] test 3b: a <!DOCTYPE html> one-liner moves no unclosed counter and a following heading splits (NEW, not GUARD, because the -1 sentinel makes the counter assertion red before)', () => {
    const text = ['## Intro', '', '<!DOCTYPE html>', '', '## H', '', 'x'].join('\n');
    const diag = freshDiagnostics();
    const units = buildSectionTree(text, diag);
    expect(paths(units)).toEqual([['Intro'], ['H']]);
    expect(diag.unclosedHtmlBlocks).toBe(0);
  });

  it('[NEW] test 4: a balanced <details> with blank lines, headings and a nested <details> is atomic', () => {
    const text = [
      '## Intro', '', 'Lead.', '', '<details>', '<summary>x</summary>', '', '## Fake', '',
      '<details>', 'inner', '</details>', '', '### Fake3', '', 'after inner', '</details>', '', '## Next', '', 'n',
    ].join('\n');
    const diag = freshDiagnostics();
    const units = buildSectionTree(text, diag);
    expect(paths(units)).toEqual([['Intro'], ['Next']]);
    expect(rangeText(text, units[0])).toContain('after inner');
    expect(diag.headingLinesInsideBlocks).toBe(2);
    expect(diag.unclosedHtmlBlocks).toBe(0);
  });

  it('[NEW] test 5: an MDX component is atomic', () => {
    const text = ['## Intro', '', '<Note>', '## Fake', '</Note>', '', '## Next', '', 'n'].join('\n');
    const units = buildSectionTree(text);
    expect(paths(units)).toEqual([['Intro'], ['Next']]);
    expect(rangeText(text, units[0])).toContain('</Note>');
  });

  it('[NEW] test 6: a one-line block and a void element do not set the unclosed counter', () => {
    const text = ['## A', '', '<div>x</div>', '', '<br>', '<img src="a.png">', '', '## B', '', 'b'].join('\n');
    const diag = freshDiagnostics();
    const units = buildSectionTree(text, diag);
    expect(paths(units)).toEqual([['A'], ['B']]);
    expect(diag.unclosedHtmlBlocks).toBe(0);
  });

  it('[NEW] test 7: an unclosed <details> is only its opener line and a following heading still splits', () => {
    const text = ['## Intro', '', '<details>', 'text', '', '## Next', '', 'n'].join('\n');
    const diag = freshDiagnostics();
    const units = buildSectionTree(text, diag);
    expect(paths(units)).toEqual([['Intro'], ['Next']]);
    expect(diag.unclosedHtmlBlocks).toBe(1);
  });

  it('[NEW] test 8: a heading-shaped line inside a block does not give its H2 an H3 child, and is counted', () => {
    const text = ['## Intro', '', 'Lead.', '', '<div>', '### Fake', '</div>', '', 'tail'].join('\n');
    const diag = freshDiagnostics();
    const units = buildSectionTree(text, diag);
    expect(units).toHaveLength(1);
    expect(units[0].headingPath).toEqual(['Intro']);
    expect(units[0].body).toContain('tail');
    expect(diag.headingLinesInsideBlocks).toBe(1);
  });

  it('[NEW] test 8b: a heading-shaped line inside a FENCE that is itself inside a block is never counted', () => {
    const text = ['## Intro', '', '<div>', '## Inside', '', '```sh', '## x', '```', '</div>', '', '## Next', '', 'n'].join('\n');
    const diag = freshDiagnostics();
    const units = buildSectionTree(text, diag);
    expect(paths(units)).toEqual([['Intro'], ['Next']]);
    expect(diag.headingLinesInsideBlocks).toBe(1);
  });

  it('[GUARD] test 9: a mermaid fence containing heading-shaped lines does not split', () => {
    const text = ['## Intro', '', '```mermaid', '## x', '### y', '```', '', '## Next', '', 'n'].join('\n');
    expect(paths(buildSectionTree(text))).toEqual([['Intro'], ['Next']]);
  });

  it('[GUARD] test 10 (M15): a block opened at indent 4+ is not a block', () => {
    const text = ['## Intro', '', '    <details>', '', '## Real', '', '    </details>', '', 'tail'].join('\n');
    expect(paths(buildSectionTree(text))).toEqual([['Intro'], ['Real']]);
  });

  // ---- Raw headings -------------------------------------------------------
  it('[NEW] test 11: single-line <h2> and <h3> are headings', () => {
    const text = ['<h2>Title</h2>', '', 'lead', '', '<h3>Sub</h3>', '', 'sub body'].join('\n');
    const diag = freshDiagnostics();
    const units = buildSectionTree(text, diag);
    expect(paths(units)).toEqual([['Title'], ['Title', 'Sub']]);
    expect(units.map((unit) => unit.level)).toEqual([2, 3]);
    expect(rangeText(text, units[0]).startsWith('<h2>')).toBe(true);
    expect(units[1].body).toContain('sub body');
    expect(diag.rawHeadings).toBe(2);
  });

  it('[NEW] test 12: a multi-line <h2> has its text normalised', () => {
    const text = ['<h2>', '  Hello <code>x</code>', '  world', '</h2> trailing', 'Body here'].join('\n');
    const units = buildSectionTree(text);
    expect(units).toHaveLength(1);
    expect(units[0].headingPath).toEqual(['Hello x world']);
    expect(units[0].body).toBe(' trailing\nBody here');
  });

  it('[NEW] test 13: a multi-line <h2> and the equivalent single-line one give the same sectionId', () => {
    const multi = buildSectionTree(['<h2>', '  Hello <code>x</code>', '  world', '</h2>', 'b'].join('\n'));
    const single = buildSectionTree('<h2>Hello <code>x</code> world</h2>\nb');
    expect(multi).toHaveLength(1);
    expect(single).toHaveLength(1);
    expect(deriveSectionIds('p.md', multi)).toEqual(deriveSectionIds('p.md', single));
    expect(multi[0].headingPath).toEqual(single[0].headingPath);
  });

  it('[NEW] test 14: an unclosed <h2> is not a heading and is not a block', () => {
    const text = ['## Intro', '', '<h2>Open', '', 'still content'].join('\n');
    const diag = freshDiagnostics();
    const units = buildSectionTree(text, diag);
    expect(units).toHaveLength(1);
    expect(units[0].body).toContain('<h2>Open');
    expect(diag.unclosedRawHeadings).toBe(1);
    expect(diag.unclosedHtmlBlocks).toBe(0);
  });

  it('[GUARD] test 15 (M16): <h4> stays inside its H3 and <h1> is not a boundary', () => {
    const text = ['## A', '', '### B', '', '<h4>x</h4>', '', '<h4>', 'multi', '</h4>', '', '<h1>t</h1>', '', 'tail'].join('\n');
    const units = buildSectionTree(text);
    expect(paths(units)).toEqual([['A', 'B']]);
    expect(units[0].body).toContain('tail');
  });

  it('[NEW] test 16: raw and ATX headings nest across kinds; raw headings in a fence or block are not headings', () => {
    const rawUnder = buildSectionTree(['## A', '', 'lead', '', '<h3>Sub</h3>', '', 'b'].join('\n'));
    expect(paths(rawUnder)).toEqual([['A'], ['A', 'Sub']]);
    const atxUnder = buildSectionTree(['<h2>A</h2>', '', 'lead', '', '### Sub', '', 'b'].join('\n'));
    expect(paths(atxUnder)).toEqual([['A'], ['A', 'Sub']]);
    const diag = freshDiagnostics();
    const text = ['## A', '', '```', '<h2>X</h2>', '```', '', '<div>', '<h2>Y</h2>', '</div>', '', 'tail'].join('\n');
    const units = buildSectionTree(text, diag);
    expect(paths(units)).toEqual([['A']]);
    expect(diag.rawHeadings).toBe(0);
    expect(diag.headingLinesInsideBlocks).toBe(1);
  });

  it('[GUARD] test 17 (M17): <h20> and <h2x> are not headings', () => {
    // <h2x>t</h2> is the shape that discriminates M17: a lax follow-character check would accept <h2x> and pair it with </h2>.
    const text = ['## A', '', '<h2x>t</h2>', '', '<h20>u</h20>', '', 'tail'].join('\n');
    expect(paths(buildSectionTree(text))).toEqual([['A']]);
  });

  it('[NEW] test 17b: <H2> is a heading (case-insensitive)', () => {
    const units = buildSectionTree(['<H2>Title</H2>', 'b'].join('\n'));
    expect(paths(units)).toEqual([['Title']]);
  });

  // ---- Anchors ------------------------------------------------------------
  it('[NEW] test 18: an anchor directly above an ATX heading travels with it', () => {
    const text = ['## A', '', 'body a', '', '<a id="x">', '## B', '', 'body b'].join('\n');
    const diag = freshDiagnostics();
    const units = buildSectionTree(text, diag);
    expect(paths(units)).toEqual([['A'], ['B']]);
    expect(units[1].anchor).toBe('x');
    expect(text.slice(units[1].byteRange.start).startsWith('<a id="x">')).toBe(true);
    expect(units[0].byteRange.end).toBe(units[1].byteRange.start);
    expect(units[0].body).not.toContain('id="x"');
    expect(diag.anchors).toBe(1);
  });

  it('[NEW] test 19: an anchor separated from the heading by blank lines is captured', () => {
    const text = ['## A', '', 'body a', '', '<a id="x">', '', '', '## B', '', 'body b'].join('\n');
    const units = buildSectionTree(text);
    expect(units[1].anchor).toBe('x');
    expect(text.slice(units[1].byteRange.start).startsWith('<a id="x">')).toBe(true);
    expect(units[0].byteRange.end).toBe(units[1].byteRange.start);
  });

  it.each([
    ['name attribute', '<a name="x">'],
    ['single quotes', "<a id='x'>"],
    ['one-line with closer', '<a id="x"></a>'],
    ['other attributes', '<a class="c" id="x" href="#">'],
  ])('[NEW] test 20: the anchor form %s is captured', (_name, anchor) => {
    const text = ['## A', '', 'body a', '', anchor, '## B', '', 'body b'].join('\n');
    expect(buildSectionTree(text)[1].anchor).toBe('x');
  });

  it('[NEW] test 20b: a </a> alone on the next line keeps the pending anchor', () => {
    const text = ['## A', '', 'body a', '', '<a id="x">', '</a>', '## B', '', 'body b'].join('\n');
    const units = buildSectionTree(text);
    expect(units[1].anchor).toBe('x');
    expect(text.slice(units[1].byteRange.start).startsWith('<a id="x">')).toBe(true);
  });

  it('[NEW] test 21: an anchor above a raw heading is captured', () => {
    const text = ['## A', '', 'body a', '', '<a id="x">', '<h2>B</h2>', 'body b'].join('\n');
    const units = buildSectionTree(text);
    expect(paths(units)).toEqual([['A'], ['B']]);
    expect(units[1].anchor).toBe('x');
    expect(units[0].byteRange.end).toBe(units[1].byteRange.start);
  });

  it('[NEW] test 22: an anchor followed by a text line before the heading is not captured', () => {
    const text = ['## A', '', '<a id="x">', 'a text line', '', '## B', '', 'body b'].join('\n');
    const diag = freshDiagnostics();
    const units = buildSectionTree(text, diag);
    expect(units[1].anchor).toBeUndefined();
    expect(diag.anchors).toBe(0);
    expect(units[0].body).toContain('<a id="x">');
  });

  it('[NEW] test 22b: an anchor at EOF with no heading after it stays content', () => {
    const text = ['## A', '', 'body', '', '<a id="x">', ''].join('\n');
    const diag = freshDiagnostics();
    const units = buildSectionTree(text, diag);
    expect(units).toHaveLength(1);
    expect(units[0].anchor).toBeUndefined();
    expect(diag.anchors).toBe(0);
    expect(units[0].body).toContain('<a id="x">');
  });

  it('[GUARD] test 23 (M18): an anchored unit has the same sectionId as the same unit without the anchor', () => {
    const plain = buildSectionTree(['## A', '', 'a', '', '## B', 'b'].join('\n'));
    const anchored = buildSectionTree(['## A', '', 'a', '', '<a id="zzz">', '## B', 'b'].join('\n'));
    expect(deriveSectionIds('p.md', anchored)).toEqual(deriveSectionIds('p.md', plain));
  });

  it('[NEW] test 24: an anchor before a heading keeps range adjacency when the lead is empty', () => {
    const promoted = ['## A', '', '<a id="x">', '### B', '', 'body'].join('\n');
    const units = buildSectionTree(promoted);
    expect(paths(units)).toEqual([['A', 'B']]);
    expect(units[0].anchor).toBe('x');
    expect(units[0].byteRange.start).toBe(promoted.indexOf('<a id'));
    const adjacent = ['## A', '', '<a id="y">', '## B', 'body'].join('\n');
    const two = buildSectionTree(adjacent);
    expect(two[0].byteRange.start).toBe(0);
    expect(two[0].byteRange.end).toBe(two[1].byteRange.start);
    expect(two[0].byteRange.end).toBeGreaterThan(two[0].byteRange.start);
  });

  // ---- Diagnostics --------------------------------------------------------
  it('[NEW] test 25: the diagnostics object is reset on every call', () => {
    const diag = freshDiagnostics();
    buildSectionTree(['<h2>A</h2>', '<a id="x">', '## B', '<details>', 'x'].join('\n'), diag);
    expect(diag.rawHeadings).toBe(1);
    buildSectionTree('## plain\nbody', diag);
    expect(diag).toEqual({
      rawHeadings: 0,
      anchors: 0,
      unclosedHtmlBlocks: 0,
      unclosedRawHeadings: 0,
      headingLinesInsideBlocks: 0,
      skippedNestedOpeners: 0,
      fencesOpenedAtIndent4Plus: 0,
      unclosedFences: 0,
    });
  });

  it('[NEW] test 27: an anchor before an H3 with no enclosing H2 is discarded', () => {
    const text = ['<a id="z">', '### Lonely', '', 'body', '', '## Real', '', 'r'].join('\n');
    const diag = freshDiagnostics();
    const units = buildSectionTree(text, diag);
    expect(paths(units)).toEqual([['Real']]);
    expect(units[0].anchor).toBeUndefined();
    expect(diag.anchors).toBe(0);
    expect(units[0].byteRange.start).toBe(text.indexOf('## Real'));
  });

  // ---- Block-closer and tag-extent rules ----------------------------------
  it('[NEW] test 28: an unclosed <details> does not take a closer from a later fence', () => {
    const text = ['## Intro', '', '<details>', '', '## Real', '', 'text', '', '```html', '</details>', '```'].join('\n');
    const diag = freshDiagnostics();
    const units = buildSectionTree(text, diag);
    expect(paths(units)).toEqual([['Intro'], ['Real']]);
    expect(diag.unclosedHtmlBlocks).toBe(1);
  });

  it.each([['<https://x>'], ['<user@x.com>'], ['<- back'], ['< 5']])('[NEW] test 29: the line %s opens no block', (line) => {
    const text = ['## A', '', line, '', '## H', '', 'h'].join('\n');
    const diag = freshDiagnostics();
    const units = buildSectionTree(text, diag);
    expect(paths(units)).toEqual([['A'], ['H']]);
    expect(diag.unclosedHtmlBlocks).toBe(0);
  });

  it('[NEW] test 30: a multi-line self-closing JSX tag is one block with no unclosed counter', () => {
    const text = ['## A', '', '<Image', '  src="a"', '/>', '', '## B', '', 'b'].join('\n');
    const diag = freshDiagnostics();
    const units = buildSectionTree(text, diag);
    expect(paths(units)).toEqual([['A'], ['B']]);
    expect(rangeText(text, units[0])).toContain('/>');
    expect(diag.unclosedHtmlBlocks).toBe(0);
  });

  it('[NEW] test 31: a single-line <video ... /> moves no counter', () => {
    const text = ['## A', '', '<video src="x" controls />', '', '## B', '', 'b'].join('\n');
    const diag = freshDiagnostics();
    const units = buildSectionTree(text, diag);
    expect(paths(units)).toEqual([['A'], ['B']]);
    expect(diag.unclosedHtmlBlocks).toBe(0);
  });

  it('[NEW] test 32: a ">" inside a brace attribute does not end the opening tag early', () => {
    const text = ['## A', '', '<Foo cond={a > b}>', '## Fake', '</Foo>', '', '## B', '', 'b'].join('\n');
    const diag = freshDiagnostics();
    const units = buildSectionTree(text, diag);
    expect(paths(units)).toEqual([['A'], ['B']]);
    expect(rangeText(text, units[0])).toContain('## Fake');
    expect(diag.headingLinesInsideBlocks).toBe(1);
  });

  it('[NEW] test 33: the real-corpus fixture splits where it should and cuts no block', () => {
    const text = fs.readFileSync(path.join(__dirname, '../../fixtures/cc-docs-5b-blocks.md'), 'utf8');
    const diag = freshDiagnostics();
    const units = buildSectionTree(text, diag);
    expect(paths(units)).toEqual([['Streaming sessions'], ['Streaming sessions', 'Basic session'], ['Availability']]);
    // (a) the <details> stays in ONE unit, and the synthetic heading inside it does not split
    const first = rangeText(text, units[0]);
    expect(first).toContain('<summary>');
    expect(first).toContain('## Synthetic heading inside details');
    expect(first).toContain('</details>');
    // (b) ### Basic session splits as its own heading
    expect(text.slice(units[1].byteRange.start)).toMatch(/^### Basic session/);
    // (c) the whole table lies within one unit
    const last = rangeText(text, units[2]);
    expect(last).toContain('<table>');
    expect(last).toContain('</table>');
    // (d) the <video ... /> line and (e) the harmless one-line <sup> paragraph move no counter
    expect(last).toContain('<video ');
    expect(last).toContain('<sup>1</sup>');
    expect(diag.unclosedHtmlBlocks).toBe(0);
    expect(diag.unclosedRawHeadings).toBe(0);
    expect(diag.headingLinesInsideBlocks).toBe(1);
  });

  it('[NEW] test 34: an unterminated quote in an opening tag does not cross a blank line and swallow a heading', () => {
    // The trailing </Foo> is what makes M14 discriminating: without the bound the
    // extent would end at "don't > go" and the closer would swallow ## Real.
    const text = ['## A', '', "<Foo bar='x", 'prose line', '', '## Real', '', "don't > go", '</Foo>'].join('\n');
    const diag = freshDiagnostics();
    const units = buildSectionTree(text, diag);
    expect(paths(units)).toEqual([['A'], ['Real']]);
    expect(diag.unclosedHtmlBlocks).toBe(1);
  });

  it.each([
    ['prose line', 'prose'],
    ['blank line', ''],
  ])('[NEW] test 35: an unclosed <h2> does not pair with a far </h2> (%s first)', (_name, first) => {
    const text = ['## A', '', '<h2>Broken', first, '## Real', 'prose', '</h2>'].join('\n');
    const diag = freshDiagnostics();
    const units = buildSectionTree(text, diag);
    expect(paths(units)).toEqual([['A'], ['Real']]);
    expect(diag.unclosedRawHeadings).toBe(1);
  });

  it('[NEW] test 34b: the same with NO blank line: the extent scan also stops at a heading-shaped line', () => {
    const text = ['## A', '', "<Foo bar='x", 'prose line', '## Real', "don't > go", '</Foo>'].join('\n');
    const diag = freshDiagnostics();
    const units = buildSectionTree(text, diag);
    expect(paths(units)).toEqual([['A'], ['Real']]);
    expect(diag.unclosedHtmlBlocks).toBe(1);
  });

  it('[NEW] test 36: a nested "<details" with no bounded extent does not void a closed outer block', () => {
    const text = ['## Intro', '', '<details>', 'see <details', '', '## Fake', '</details>', '', '## Next', '', 'n'].join('\n');
    const diag = freshDiagnostics();
    const units = buildSectionTree(text, diag);
    expect(paths(units)).toEqual([['Intro'], ['Next']]);
    expect(diag.unclosedHtmlBlocks).toBe(0);
    expect(diag.headingLinesInsideBlocks).toBe(1);
    expect(diag.skippedNestedOpeners).toBe(1);
  });

  it('[NEW] test 36b: a skipped nested opener that is really a multi-line tag is counted, exposing the mispair', () => {
    // KNOWN MISPAIR the counter exists to expose: the bounded extent scan stops
    // at the blank line inside the nested multi-line `<details`, so that
    // opener is skipped and the first `</details>` closes the outer block early.
    const text = [
      '## A', '', '<details>', '<details', '', 'x="y">', 'inner', '</details>', '## Fake', '</details>', '', '## B', 'b',
    ].join('\n');
    const diag = freshDiagnostics();
    const units = buildSectionTree(text, diag);
    expect(paths(units)).toEqual([['A'], ['Fake'], ['B']]);
    expect(diag.skippedNestedOpeners).toBe(1);
  });

  it('[NEW] test 37: a closing tag named inside an inline code span does not end the block', () => {
    const text = [
      '## Intro', '', '<details>', 'use `</details>` to close', '', '## Fake', '</details>', '', '## Next', '', 'n',
    ].join('\n');
    const diag = freshDiagnostics();
    const units = buildSectionTree(text, diag);
    expect(paths(units)).toEqual([['Intro'], ['Next']]);
    expect(rangeText(text, units[0])).toContain('## Fake');
    expect(diag.headingLinesInsideBlocks).toBe(1);
  });

  it('[NEW] test 37b: an opening tag named inside an inline code span is not counted as an open', () => {
    const text = [
      '## Intro', '', '<details>', 'mention `<details>` here', '', '## Fake', '</details>', '', '## Next', '', 'n',
    ].join('\n');
    const diag = freshDiagnostics();
    const units = buildSectionTree(text, diag);
    expect(paths(units)).toEqual([['Intro'], ['Next']]);
    expect(diag.unclosedHtmlBlocks).toBe(0);
  });
});

describe('TRDD-WXJTXCAY increment 5c — fences at any indentation (MDX semantics)', () => {
  it('[NEW] test 5c-1: a heading inside a fence opened by an indented list-item fence is content', () => {
    const text = [
      '## Guide', '', '1. Step', '', '    ```bash', '## not a heading', '    ```', '', '## Next', '', 'n',
    ].join('\n');
    const diag = freshDiagnostics();
    const units = buildSectionTree(text, diag);
    expect(paths(units)).toEqual([['Guide'], ['Next']]);
    expect(units[0].body).toContain('## not a heading');
    expect(diag.fencesOpenedAtIndent4Plus).toBe(1);
    expect(diag.unclosedFences).toBe(0);
  });

  it('[NEW] test 5c-2: PINS THE MDX CLOSER RULE (differs from CommonMark): an indented run closes a column-0 fence', () => {
    // Under CommonMark the 4-space-indented run would be CONTENT of the
    // column-0 fence (it is indented 4+, so it cannot close it), and
    // `## Real` would be code. Under MDX (`codeIndented` disabled) the closer
    // is recognised at any indentation, so the indented run CLOSES the fence
    // and `## Real` IS a heading. This test pins the MDX rule, on purpose.
    // There is deliberately NO second closing fence after `## Real`: under the
    // MDX rule the indented run already closed the fence, so a later column-0
    // run would OPEN a new one and swallow `## B`.
    const text = [
      '## A', '', '```', 'x', '    ```', '## Real', '', '## B', 'b',
    ].join('\n');
    const units = buildSectionTree(text);
    expect(paths(units)).toEqual([['A'], ['Real'], ['B']]);
  });

  it('[GUARD] test 5c-3: a 4-backtick fence is not closed by an indented 3-backtick run (closer LENGTH rule; passes before and after 5c)', () => {
    const text = [
      '## A', '', '````', '    ```', '## x', '````', '', '## B', 'b',
    ].join('\n');
    const units = buildSectionTree(text);
    expect(paths(units)).toEqual([['A'], ['B']]);
    expect(units[0].body).toContain('## x');
  });

  it('[NEW] test 5c-4: an indented fence is recognised during the (5b) HTML block closer search', () => {
    // The indented fence is now recognised during the (5b) block closer search,
    // so the `</div>` inside the code does not close the block. Before 5c (HEAD)
    // that `</div>` closed the block and `## inside` became a heading:
    // measured on HEAD, paths [A, inside, B]; with 5c, [A, B].
    const text = [
      '## A', '', '<div>', '    ```html', '    </div>', '## inside', '    ```', '</div>', '', '## B', 'b',
    ].join('\n');
    const diag = freshDiagnostics();
    const units = buildSectionTree(text, diag);
    expect(paths(units)).toEqual([['A'], ['B']]);
    expect(diag.unclosedHtmlBlocks).toBe(0);
  });

  it('[NEW][PINS KNOWN GAP] test 5c-5: an unclosed list-item fence swallows every later heading and is counted', () => {
    // Do NOT "fix" this expectation: it turns red ON PURPOSE when container tracking lands.
    // This pins the half-adoption. MDX would end the fence at the end of the
    // list item, and this module swallows `## B`.
    const text = [
      '## A', '', '- item', '    ```bash', 'x', '', '## B', 'b',
    ].join('\n');
    const diag = freshDiagnostics();
    const units = buildSectionTree(text, diag);
    expect(paths(units)).toEqual([['A']]);
    expect(diag.unclosedFences).toBe(1);
  });

  it('[NEW][PINS KNOWN GAP] test 5c-6: an unclosed indented fence inside an HTML block trips both the block fail-safe and unclosedFences', () => {
    // Do NOT "fix" this expectation: it turns red ON PURPOSE when the block fail-safe or container tracking changes.
    // The block fail-safe returns the lines to the main loop, which opens the fence.
    const text = [
      '## A', '', '<div>', '    ```html', 'x', '', '## B', 'b',
    ].join('\n');
    const diag = freshDiagnostics();
    const units = buildSectionTree(text, diag);
    expect(paths(units)).toEqual([['A']]);
    expect(diag.unclosedHtmlBlocks).toBe(1);
    expect(diag.fencesOpenedAtIndent4Plus).toBe(1);
    expect(diag.unclosedFences).toBe(1);
  });
});
