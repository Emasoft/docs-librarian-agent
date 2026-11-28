/**
 * TRDD-JCCVRHSP increment 3 step (a) — the extended changelog item windows.
 *
 * Also guards that the official window builder is untouched: buildScoringWindows on the fixture of scoring-windows.test.ts
 * ('splits a long bullet run...') must equal the output captured BEFORE buildItemWindows was added (a scratch tsx
 * script printed the ranges, labels and the SHA-256 of JSON.stringify(windows); recorded below).
 */

import { createHash } from 'node:crypto';
import type { ExtendedItem } from '../../../src/tools/cc-docs/cc-changelog-extended.js';
import {
  buildItemWindows,
  buildScoringWindows,
  MAX_WINDOW_COUNT,
  windowLabel,
  type MeasureRow,
} from '../../../src/tools/cc-docs/scoring-windows.js';
import { AppError } from '../../../src/types/error.js';

const WIDEST = windowLabel(MAX_WINDOW_COUNT, MAX_WINDOW_COUNT);

/** UTF-8 bytes of the evidence plus the label: grows with both, like the real row. */
const measure: MeasureRow = (text, label) => Buffer.byteLength(text, 'utf8') + Buffer.byteLength(label, 'utf8');

function item(line: string, topic: string | null = null, version = '2.1.1'): ExtendedItem {
  return { version, section: null, topic, badge: 'documented', line };
}

const A = item('- 🟢 first change');
const B = item('- 🟢 second change');
const AB = `${A.line}\n${B.line}`;

describe('TRDD-JCCVRHSP increment 3 (a): buildItemWindows', () => {
  it('keeps two items in one window when the row is exactly at the cap', () => {
    const windows = buildItemWindows([A, B], measure, measure(AB, WIDEST));
    expect(windows).toEqual([{ text: AB, windowIndex: 1, windowCount: 1, label: 'window 1/1' }]);
  });

  it('splits into two windows when the row is one byte over the cap', () => {
    const windows = buildItemWindows([A, B], measure, measure(AB, WIDEST) - 1);
    expect(windows.map((w) => w.text)).toEqual([A.line, B.line]);
    expect(windows.map((w) => w.label)).toEqual(['window 1/2', 'window 2/2']);
    expect(windows.map((w) => [w.windowIndex, w.windowCount])).toEqual([[1, 2], [2, 2]]);
  });

  it('measures with the widest label while packing', () => {
    // At the real label `window 1/1` the pair fits this cap; at the widest label it does not, so it must split.
    const cap = measure(AB, windowLabel(1, 1));
    expect(cap).toBeLessThan(measure(AB, WIDEST));
    expect(buildItemWindows([A, B], measure, cap).map((w) => w.text)).toEqual([A.line, B.line]);
  });

  it('puts the topic line above its item inside the window text', () => {
    const child = item('  - 🟢 child change', '- topic line');
    const windows = buildItemWindows([child, B], measure, 10_000);
    expect(windows[0].text).toBe(`- topic line\n  - 🟢 child change\n${B.line}`);
  });

  it('throws an internal AppError naming the version and bytes for an item over the cap', () => {
    const big = item(`- 🟢 ${'x'.repeat(200)}`, null, '2.1.77');
    const bytes = measure(big.line, WIDEST);
    const cap = bytes - 1;
    expect(() => buildItemWindows([A, big], measure, cap)).toThrow(AppError);
    expect(() => buildItemWindows([A, big], measure, cap)).toThrow(`2.1.77 measures ${bytes} B`);
    expect(() => buildItemWindows([big], measure, cap)).toThrow('internal invariant');
  });

  it('throws when the final row with its real label is over the cap (a measure that shrinks as the label grows)', () => {
    const shrinking: MeasureRow = (text, label) => Buffer.byteLength(text, 'utf8') + (label === WIDEST ? 0 : 1000);
    expect(() => buildItemWindows([A], shrinking, Buffer.byteLength(A.line, 'utf8') + 10)).toThrow(AppError);
  });

  it('keeps the item order and covers every item exactly once', () => {
    const items = Array.from({ length: 25 }, (_, k) => item(`- 🟢 change number ${k} with some words`));
    const cap = measure(items.slice(0, 4).map((i) => i.line).join('\n'), WIDEST);
    const windows = buildItemWindows(items, measure, cap);
    expect(windows.length).toBeGreaterThan(3);
    expect(windows.map((w) => w.text).join('\n')).toBe(items.map((i) => i.line).join('\n'));
    expect(windows.map((w) => w.windowIndex)).toEqual(windows.map((_, k) => k + 1));
    windows.forEach((w) => {
      expect(w.windowCount).toBe(windows.length);
      expect(w.label).toBe(windowLabel(w.windowIndex, windows.length));
      expect(measure(w.text, w.label)).toBeLessThanOrEqual(cap);
    });
  });

  it('returns no windows for an empty item list', () => {
    expect(buildItemWindows([], measure, 100)).toEqual([]);
  });

  it('rejects a cap that is not a positive integer', () => {
    expect(() => buildItemWindows([A], measure, 0)).toThrow(AppError);
    expect(() => buildItemWindows([A], measure, 10.5)).toThrow('rowCapBytes must be a positive integer');
  });

  it('throws when more than 9999 windows would be needed', () => {
    const items = Array.from({ length: MAX_WINDOW_COUNT + 1 }, () => A);
    expect(() => buildItemWindows(items, measure, measure(A.line, WIDEST))).toThrow('more than the 9999');
  });
});

describe('TRDD-JCCVRHSP increment 3 (a): the official window builder is unchanged', () => {
  it('buildScoringWindows gives the pre-change output on the bullet-run fixture', () => {
    const overhead = 32;
    const official: MeasureRow = (evidence, label) =>
      Buffer.byteLength(JSON.stringify({ title: 'Page title > Section heading', label, evidence }), 'utf8') + overhead;
    const bullet = (k: number): string[] => [
      `- item ${k} opens with some words`,
      ...Array.from({ length: 2 }, (_, c) => `  continuation ${c} of item ${k} with more words`),
    ];
    const lines = Array.from({ length: 40 }, (_, k) => bullet(k)).flat();
    const text = `${lines.join('\n')}\n`;
    const cap = official(`${lines.slice(0, 5 * 3 + 2).join('\n')}\n`, WIDEST);
    const windows = buildScoringWindows(text, { start: 0, end: text.length }, { measureRow: official, rowCapBytes: cap });
    expect(cap).toBe(789);
    expect(windows.map((w) => [w.range.start, w.range.end, w.label])).toEqual([
      [0, 585, 'window 1/8'],
      [585, 1170, 'window 2/8'],
      [1170, 1770, 'window 3/8'],
      [1770, 2370, 'window 4/8'],
      [2370, 2970, 'window 5/8'],
      [2970, 3570, 'window 6/8'],
      [3570, 4170, 'window 7/8'],
      [4170, 4770, 'window 8/8'],
    ]);
    expect(createHash('sha256').update(JSON.stringify(windows)).digest('hex')).toBe(
      '4294c53980ead9d41efe366e1ecba512ae7b5458cf8da74050a7a6e80fe4072f',
    );
  });
});
