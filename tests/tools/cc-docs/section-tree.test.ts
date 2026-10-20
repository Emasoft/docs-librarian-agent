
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

import { buildSectionTree } from '../../../src/tools/cc-docs/section-tree.js';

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
    expect(units[1].headingPath).toEqual(['Guide', 'Real step']);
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
    // the unit above it — while the units on either side are still formed.
    expect(units.map((unit) => unit.headingPath)).toEqual([
      ['Guide'],
      ['Guide', 'Real step'],
    ]);
    expect(units[0].body).toContain('## not a heading');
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
