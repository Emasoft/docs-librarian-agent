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
    expect(text.slice(units[2].byteRange.start, units[2].byteRange.end)).toContain('Setup body two.');
  });

  it('fails with PARSE_ERROR when the stripped page is empty', () => {
    const blockquoteOnly = RAW.split('\n').slice(0, 3).join('\n');
    expect(() => resolvePageSections(URL_HOOKS, blockquoteOnly)).toThrow(/empty body/);
  });
});
