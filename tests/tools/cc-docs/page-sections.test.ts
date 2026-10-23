/**
 * TRDD-WXJTXCAY increment 6 — ID PIN for the one page-text-to-sections pipeline.
 *
 * Inc 8 search assembly must keep this green, or change it deliberately in the
 * same commit: the sectionIds are public API.
 */

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { resolvePageSections } from '../../../src/tools/cc-docs/page-sections.js';

const RAW = readFileSync(path.join(__dirname, '../../fixtures/cc-docs-page-hooks-sample.md'), 'utf8');
const URL_HOOKS = 'https://code.claude.com/docs/en/hooks.md';

describe('TRDD-WXJTXCAY increment 6 — resolvePageSections', () => {
  it('pins the exact id list of a realistic page (duplicate heading gets ~2; empty-lead H2 is promoted)', () => {
    expect(resolvePageSections(URL_HOOKS, RAW).ids).toEqual([
      'hooks',
      'hooks--overview',
      'hooks--overview--setup',
      'hooks--overview--setup~2',
      'hooks--reference',
      'hooks--empty-lead--child',
    ]);
  });

  it('returns text without the injected blockquote and the widget source', () => {
    const { text } = resolvePageSections(URL_HOOKS, RAW);
    expect(text).not.toContain('Documentation Index');
    expect(text).not.toContain('HookWidget');
    expect(text.startsWith('# Hooks sample')).toBe(true);
  });

  it('returns one id per unit and ranges that index into the returned text', () => {
    const { text, units, ids } = resolvePageSections(URL_HOOKS, RAW);
    expect(ids).toHaveLength(units.length);
    expect(text.slice(units[3].byteRange.start, units[3].byteRange.end)).toContain('Setup body two.');
  });

  it('fails with PARSE_ERROR when the stripped page is empty', () => {
    const blockquoteOnly = RAW.split('\n').slice(0, 3).join('\n');
    expect(() => resolvePageSections(URL_HOOKS, blockquoteOnly)).toThrow(/empty body/);
  });

  // Work order section 7 (7c): the intro unit. A page is the text under a stub URL.
  const URL_P = 'https://code.claude.com/docs/en/p.md';
  const resolve = (md: string) => resolvePageSections(URL_P, md);

  // Increment 8b: the structural parent link. The literals below were obtained by running the UNCHANGED
  // resolvePageSections (before parentStart existed) on DUP_SETUP; they are never recomputed from the code under test.
  const DUP_SETUP =
    '# Title\n\nIntro text here.\n\n## Setup\n\nLead of first setup.\n\n### X\n\nBody of X.\n\n## Setup\n\n### Y\n\nBody of Y.\n';

  it('8b: a level-3 under a nonempty lead links to that lead; a promoted level-3 and every other unit link to null', () => {
    const { ids, parentIds } = resolvePageSections(URL_P, DUP_SETUP);
    expect(ids).toEqual(['p', 'p--setup', 'p--setup--x', 'p--setup--y']);
    expect(parentIds).toEqual([null, null, 'p--setup', null]);
  });

  it('8b: duplicate-h2-empty-lead: adding the link changes no unit id and no byteRange (literals from the unchanged code)', () => {
    const { ids, units } = resolvePageSections(URL_P, DUP_SETUP);
    expect(ids).toEqual(['p', 'p--setup', 'p--setup--x', 'p--setup--y']);
    expect(units.map((u) => u.byteRange)).toEqual([
      { start: 0, end: 27 },
      { start: 27, end: 59 },
      { start: 59, end: 78 },
      { start: 88, end: 106 },
    ]);
  });

  it('7c: the hooks intro is units[0], id hooks, level 1, and is exactly the text before the first unit', () => {
    const { text, units, ids } = resolvePageSections(URL_HOOKS, RAW);
    expect(ids[0]).toBe('hooks');
    expect(units[0].level).toBe(1);
    expect(units[0].headingPath).toEqual([]);
    expect(units[0].byteRange).toEqual({ start: 0, end: units[1].byteRange.start });
    expect(text.slice(units[0].byteRange.start, units[0].byteRange.end)).toBe(units[0].body);
    expect(units[0].body.startsWith('# Hooks sample')).toBe(true);
  });

  it('7c: a ## line inside a fence before the first real heading stays inside the intro', () => {
    const md = '# T\n\n```md\n## Fake\n```\n\n## Real\n\nbody\n';
    const { text, units, ids } = resolve(md);
    expect(ids).toEqual(['p', 'p--real']);
    expect(text.slice(0, units[1].byteRange.start)).toContain('## Fake');
    expect(units[0].byteRange.end).toBe(text.indexOf('## Real'));
  });

  it('7c: a level-3 heading before the first level-2 heading stays inside the intro', () => {
    const md = '# T\n\n### Early\n\ntext\n\n## Real\n\nbody\n';
    const { text, units } = resolve(md);
    expect(units[0].body).toContain('### Early');
    expect(units[0].byteRange.end).toBe(text.indexOf('## Real'));
  });

  it('7c: an anchor line above the first heading ends the intro, adjacent to the first unit', () => {
    const md = '# T\n\nlead\n\n<a id="x"></a>\n\n## Real\n\nbody\n';
    const { text, units } = resolve(md);
    expect(units[0].byteRange.end).toBe(text.indexOf('<a id='));
    expect(units[0].byteRange.end).toBe(units[1].byteRange.start);
  });

  it('7c: a promoted level-3 first unit: the intro absorbs the empty-lead level-2 heading line', () => {
    const md = '# T\n\nlead\n\n## Empty\n\n### Child\n\nbody\n';
    const { text, units, ids } = resolve(md);
    expect(ids).toEqual(['p', 'p--empty--child']);
    expect(units[0].byteRange.end).toBe(text.indexOf('### Child'));
    expect(units[0].body).toContain('## Empty');
  });

  it('7c: a page with no unit has an intro covering the whole text', () => {
    const { text, units, ids } = resolve('# T\n\njust prose\n');
    expect(ids).toEqual(['p']);
    expect(units).toHaveLength(1);
    expect(units[0].byteRange).toEqual({ start: 0, end: text.length });
  });

  it('7c: a first unit at offset 0 yields no intro and unchanged ids', () => {
    const { units, ids } = resolve('## A\n\nbody\n');
    expect(ids).toEqual(['p--a']);
    expect(units[0].level).toBe(2);
  });

  it('7c: whitespace-only text before the first unit yields no intro', () => {
    // Rule 3: a range with no non-whitespace character emits no intro.
    const { ids, units } = resolve('  \t\n\n## A\n\nbody\n');
    expect(ids).toEqual(['p--a']);
    expect(units[0].byteRange.start).toBeGreaterThan(0);
    expect(units[0].level).toBe(2);
  });
});
