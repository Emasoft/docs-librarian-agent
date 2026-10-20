
/**
 * TRDD-WXJTXCAY increment 5 slice 2 — section tree.
 *
 * Contract under test (one rule per `it`):
 * - an H2 heading with no H3 children is ONE WHOLE LEAF: one unit whose body
 *   runs to the next H2 (or the end of the text) and NEVER includes its own
 *   heading line;
 * - the unit's byte range starts at the FIRST BYTE of the heading line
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
});
