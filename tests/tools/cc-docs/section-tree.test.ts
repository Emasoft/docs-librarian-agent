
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

    expect(units).toHaveLength(2);
    const indented = units[1];
    expect(indented.headingPath).toEqual(['Guide', 'Indented']);
    expect(indented.level).toBe(3);
    expect(indented.body).toContain('Body of indented.');
    expect(text.slice(indented.byteRange.start)).toMatch(/^ {3}### Indented/);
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
