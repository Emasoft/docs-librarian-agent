/**
 * TRDD-WXJTXCAY increment 7b — scoring windows.
 *
 * Contract under test (design/tasks/WXJTXCAY-inc7-work-order.md section 5):
 * every window is within the row cap as measured by measureRow, the windows
 * cover the unit exactly, and no window boundary falls inside an element
 * (user decision 3). A FORCED FAULT is a deliberately wrong variant run in
 * the test (a wrong measureRow injected into the module, or a small wrong
 * splitter defined below) for which the same property must FAIL, so the
 * fixture is proven able to catch the fault. An INPUT VARIANT changes the
 * input, not the implementation (for example a line indented into a list
 * item). The list-membership tests name the real-module mutation they catch
 * (M1-M3, recorded in the 7b worker report).
 */

import { findTableEnd, scanLines, type TextLine } from '../../../src/tools/cc-docs/markdown-blocks.js';
import { AppError } from '../../../src/types/error.js';
import {
  buildScoringWindows,
  MAX_WINDOW_COUNT,
  segmentScoringBlocks,
  type MeasureRow,
  type ScoringWindow,
  windowLabel,
} from '../../../src/tools/cc-docs/scoring-windows.js';

/** Fixed per-row overhead of the stub (the url, summary and topics fields of the real row). */
const OVERHEAD = 32;
const TITLE = 'Page title > Section heading';
const WIDEST = windowLabel(MAX_WINDOW_COUNT, MAX_WINDOW_COUNT);

/** The increment 7 stub: UTF-8 bytes of JSON.stringify({title, label, evidence}) plus a fixed overhead. */
function stubMeasure(title: string): MeasureRow {
  return (evidence, label) => Buffer.byteLength(JSON.stringify({ title, label, evidence }), 'utf8') + OVERHEAD;
}

const measure = stubMeasure(TITLE);

/** The lines of a whole text, without the trailing empty line scanLines adds after a final newline. */
function linesOf(text: string): TextLine[] {
  return scanLines(text).filter((l) => l.start < text.length);
}

function whole(text: string): { start: number; end: number } {
  return { start: 0, end: text.length };
}

/** The internal window boundaries (every range start after the first). */
function boundariesOf(windows: ScoringWindow[]): number[] {
  return windows.slice(1).map((w) => w.range.start);
}

/** The start offset of every line after the first inside the range. */
function lineStarts(text: string, range: { start: number; end: number }): number[] {
  const starts: number[] = [];
  for (let k = range.start; k < range.end; k++) {
    if (text[k] === '\n' && k + 1 < range.end) {
      starts.push(k + 1);
    }
  }
  return starts;
}

/** The content of the line that starts at `offset`. */
function lineAt(text: string, offset: number): string {
  const end = text.indexOf('\n', offset);
  return text.slice(offset, end < 0 ? text.length : end);
}

/**
 * A WRONG splitter for forced faults: greedy fill that may cut at any of the
 * given candidate offsets, measured with the widest label like the module.
 * Returns the internal boundaries.
 */
function greedySplit(
  text: string,
  range: { start: number; end: number },
  candidates: number[],
  measureRow: MeasureRow,
  cap: number,
): number[] {
  const points = [...new Set(candidates)].filter((p) => p > range.start && p < range.end).sort((a, b) => a - b);
  points.push(range.end);
  const bounds: number[] = [];
  let start = range.start;
  let previous = range.start;
  for (const point of points) {
    if (measureRow(text.slice(start, point), WIDEST) > cap && previous > start) {
      bounds.push(previous);
      start = previous;
    }
    previous = point;
  }
  return bounds;
}

/** Boundaries strictly inside any of the [start, end) intervals. */
function boundariesInside(bounds: number[], intervals: Array<{ start: number; end: number }>): number[] {
  return bounds.filter((b) => intervals.some((iv) => iv.start < b && b < iv.end));
}

/** Exact coverage: ordered, adjacent, first start = unit start, last end = unit end, text = prefix + slice. */
function expectExactCoverage(text: string, range: { start: number; end: number }, windows: ScoringWindow[]): void {
  expect(windows.length).toBeGreaterThan(0);
  expect(windows[0].range.start).toBe(range.start);
  expect(windows[windows.length - 1].range.end).toBe(range.end);
  windows.forEach((w, k) => {
    expect(w.range.start).toBeLessThan(w.range.end);
    if (k > 0) {
      expect(w.range.start).toBe(windows[k - 1].range.end);
    }
    expect(w.text).toBe(w.prefix + text.slice(w.range.start, w.range.end));
    expect(w.windowIndex).toBe(k + 1);
    expect(w.windowCount).toBe(windows.length);
    expect(w.label).toBe(`window ${k + 1}/${windows.length}`);
  });
  expect(windows.map((w) => text.slice(w.range.start, w.range.end)).join('')).toBe(text.slice(range.start, range.end));
}

/** Every window measured with its own label is within the cap. */
function overBudget(windows: ScoringWindow[], measureRow: MeasureRow, cap: number): ScoringWindow[] {
  return windows.filter((w) => measureRow(w.text, w.label) > cap);
}

function filler(count: number, tag = 'filler'): string[] {
  return Array.from({ length: count }, (_, k) => `${tag} line ${k} with a few ordinary words`);
}

function bulletItem(k: number, continuationLines: number): string[] {
  return [
    `- item ${k} opens with some words`,
    ...Array.from({ length: continuationLines }, (_, c) => `  continuation ${c} of item ${k} with more words`),
  ];
}

describe('TRDD-WXJTXCAY increment 7b — scoring windows', () => {
  it('returns exactly one window, labelled window 1/1, for a unit under budget', () => {
    const text = '## Heading\n\nA short body.\n';
    const windows = buildScoringWindows(text, whole(text), { measureRow: measure });
    expect(windows).toHaveLength(1);
    expect(windows[0]).toEqual({
      range: { start: 0, end: text.length },
      prefix: '',
      text,
      windowIndex: 1,
      windowCount: 1,
      label: 'window 1/1',
    });
  });

  it('never splits at a blank line inside a fence near the cap; forced fault: a blank-line splitter cuts there', () => {
    const before = filler(12).join('\n');
    const fenceLines = ['```bash', 'echo one', '', 'echo two', 'echo three', '```'];
    const text = `${before}\n\n${fenceLines.join('\n')}\n\n${filler(12, 'after').join('\n')}\n`;
    const fenceStart = text.indexOf('```bash');
    const fenceEnd = text.indexOf('```\n', fenceStart + 3) + 4;
    const innerBlank = text.indexOf('\n\n', fenceStart) + 2;
    const cap = measure(text.slice(0, innerBlank), WIDEST);
    const windows = buildScoringWindows(text, whole(text), { measureRow: measure, rowCapBytes: cap });
    expectExactCoverage(text, whole(text), windows);
    expect(overBudget(windows, measure, cap)).toEqual([]);
    expect(boundariesInside(boundariesOf(windows), [{ start: fenceStart, end: fenceEnd }])).toEqual([]);

    const blankLineEnds = [...text.matchAll(/\n\n/g)].map((m) => m.index + 2);
    const faulty = greedySplit(text, whole(text), blankLineEnds, measure, cap);
    expect(boundariesInside(faulty, [{ start: fenceStart, end: fenceEnd }])).not.toEqual([]);
  });

  it('splits a long bullet run with no blank line only at top-level item starts; forced fault: a line splitter', () => {
    const lines = Array.from({ length: 40 }, (_, k) => bulletItem(k, 2)).flat();
    const text = `${lines.join('\n')}\n`;
    // The cap lands one line into item 6, so a line-level greedy fill cuts at a continuation line.
    const cap = measure(`${lines.slice(0, 5 * 3 + 2).join('\n')}\n`, WIDEST);
    const windows = buildScoringWindows(text, whole(text), { measureRow: measure, rowCapBytes: cap });
    expectExactCoverage(text, whole(text), windows);
    expect(overBudget(windows, measure, cap)).toEqual([]);
    expect(windows.length).toBeGreaterThan(2);
    expect(boundariesOf(windows).filter((b) => !/^- /.test(lineAt(text, b)))).toEqual([]);

    const faulty = greedySplit(text, whole(text), lineStarts(text, whole(text)), measure, cap);
    expect(faulty.filter((b) => !/^- /.test(lineAt(text, b)))).not.toEqual([]);
  });

  it('splits an oversized table between rows, keeps prose out of table windows, repeats the header', () => {
    const header = '| Name | Purpose |';
    const delimiter = '| --- | --- |';
    const rows = Array.from({ length: 40 }, (_, k) => `| VAR_${k} | Sets option ${k} for the tool |`);
    const before = filler(4, 'prose before').join('\n');
    const after = filler(4, 'prose after').join('\n');
    // The table directly follows a paragraph line (valid GFM): its start is still a block edge.
    const text = `${before}\n${header}\n${delimiter}\n${rows.join('\n')}\n\n${after}\n`;
    const tableStart = text.indexOf(header);
    const tableEnd = text.indexOf('prose after');
    const cap = measure(`${header}\n${delimiter}\n${rows.slice(0, 8).join('\n')}\n`, WIDEST);
    const windows = buildScoringWindows(text, whole(text), { measureRow: measure, rowCapBytes: cap });
    expectExactCoverage(text, whole(text), windows);
    expect(overBudget(windows, measure, cap)).toEqual([]);
    const prefix = `${header}\n${delimiter}\n`;
    const tableWindows = windows.filter((w) => w.range.start >= tableStart && w.range.end <= tableEnd);
    expect(tableWindows.length).toBeGreaterThan(2);
    // The table's start and end are forced boundaries.
    expect(boundariesOf(windows)).toEqual(expect.arrayContaining([tableStart, tableEnd]));
    tableWindows.forEach((w, k) => {
      expect(w.prefix).toBe(k === 0 ? '' : prefix);
      expect(w.text.startsWith(prefix)).toBe(true);
      const body = w.text.slice(prefix.length).split('\n').filter((line) => line !== '');
      expect(body.every((line) => rows.includes(line))).toBe(true);
    });
    // Prose windows hold no table line.
    windows
      .filter((w) => !tableWindows.includes(w))
      .forEach((w) => expect(w.text.includes('|')).toBe(false));
  });

  it('throws AppError when one table row plus its prefix is over budget', () => {
    const header = '| Name | Purpose |';
    const rows = Array.from({ length: 10 }, (_, k) => `| V${k} | short |`);
    rows[6] = `| HUGE | ${'x'.repeat(600)} |`;
    const text = `${header}\n| --- | --- |\n${rows.join('\n')}\n`;
    const cap = measure(`${header}\n| --- | --- |\n${rows.slice(0, 4).join('\n')}\n`, WIDEST);
    expect(() => buildScoringWindows(text, whole(text), { measureRow: measure, rowCapBytes: cap })).toThrow(AppError);
    expect(() => buildScoringWindows(text, whole(text), { measureRow: measure, rowCapBytes: cap })).toThrow(
      /table row at offset \d+/,
    );
  });

  it('keeps 2- and 3-byte text within the UTF-8 budget; forced fault: measuring by index difference overflows', () => {
    const lines = Array.from({ length: 60 }, (_, k) => `日本語のテキスト行 ${k} — ドキュメントの説明文です`);
    const text = `${lines.join('\n')}\n`;
    const cap = 2048;
    expect(text.length).toBeLessThan(cap - 200);
    expect(Buffer.byteLength(text, 'utf8')).toBeGreaterThan(cap);
    const windows = buildScoringWindows(text, whole(text), { measureRow: measure, rowCapBytes: cap });
    expectExactCoverage(text, whole(text), windows);
    expect(windows.length).toBeGreaterThan(1);
    expect(overBudget(windows, measure, cap)).toEqual([]);

    const indexDifference: MeasureRow = (evidence, label) => evidence.length + label.length + TITLE.length + OVERHEAD;
    const faulty = buildScoringWindows(text, whole(text), { measureRow: indexDifference, rowCapBytes: cap });
    expect(overBudget(faulty, measure, cap)).not.toEqual([]);
  });

  it('keeps a unit that starts at an anchor line in window 1', () => {
    const unit = `<a id="legacy"></a>\n\n## Heading\n\n${filler(30).join('\n')}\n`;
    const text = `Earlier page text.\n\n${unit}`;
    const range = { start: text.indexOf('<a id'), end: text.length };
    const cap = measure(filler(10).join('\n'), WIDEST);
    const windows = buildScoringWindows(text, range, { measureRow: measure, rowCapBytes: cap });
    expectExactCoverage(text, range, windows);
    expect(windows.length).toBeGreaterThan(1);
    expect(windows[0].range.start).toBe(range.start);
    expect(windows[0].text.startsWith('<a id="legacy"></a>')).toBe(true);
  });

  it('asserts adjacency and full coverage exactly on a mixed unit', () => {
    const text = [
      '## Mixed',
      '',
      ...filler(6),
      '',
      '```js',
      'const a = 1;',
      '```',
      '',
      ...bulletItem(1, 2),
      ...bulletItem(2, 2),
      '',
      '<Note>',
      'A note body.',
      '</Note>',
      '',
      ...filler(6, 'tail'),
      '',
    ].join('\n');
    const range = { start: 0, end: text.length };
    const cap = measure(filler(5).join('\n'), WIDEST);
    const windows = buildScoringWindows(text, range, { measureRow: measure, rowCapBytes: cap });
    expect(windows.length).toBeGreaterThan(2);
    expectExactCoverage(text, range, windows);
    for (let k = 1; k < windows.length; k++) {
      expect(windows[k].range.start).toBe(windows[k - 1].range.end);
    }
  });

  it('keeps JSON-escaping-heavy text within budget; forced fault: a measure without escaping overflows', () => {
    const lines = Array.from({ length: 50 }, (_, k) => `"quoted" \\path\\to\\file ${k} "more" \\"x\\"`);
    const text = `${lines.join('\n')}\n`;
    const cap = 1024;
    const windows = buildScoringWindows(text, whole(text), { measureRow: measure, rowCapBytes: cap });
    expectExactCoverage(text, whole(text), windows);
    expect(overBudget(windows, measure, cap)).toEqual([]);

    const noEscaping: MeasureRow = (evidence, label) =>
      Buffer.byteLength(TITLE + label + evidence, 'utf8') + OVERHEAD + 30;
    const faulty = buildScoringWindows(text, whole(text), { measureRow: noEscaping, rowCapBytes: cap });
    expect(overBudget(faulty, measure, cap)).not.toEqual([]);
  });

  it('never splits a table that fits the budget inside an oversized unit', () => {
    const table = ['| A | B |', '| - | - |', '| 1 | 2 |', '| 3 | 4 |', '| 5 | 6 |'];
    const text = `${filler(14).join('\n')}\n${table.join('\n')}\n\n${filler(14, 'after').join('\n')}\n`;
    const tableStart = text.indexOf('| A |');
    const tableEnd = text.indexOf('after line 0');
    // A greedy line fill would cut after the table's second body row.
    const cap = measure(text.slice(0, text.indexOf('| 5 |')), WIDEST);
    const windows = buildScoringWindows(text, whole(text), { measureRow: measure, rowCapBytes: cap });
    expectExactCoverage(text, whole(text), windows);
    expect(overBudget(windows, measure, cap)).toEqual([]);
    expect(boundariesInside(boundariesOf(windows), [{ start: tableStart, end: tableEnd }])).toEqual([]);
    expect(windows.every((w) => w.prefix === '')).toBe(true);
  });

  it('never splits a multi-line list item between its lines; forced fault: a line splitter cuts it', () => {
    const lines = Array.from({ length: 12 }, (_, k) => bulletItem(k, 3)).flat();
    const text = `${lines.join('\n')}\n`;
    // Item 3 (lines 12-15) straddles the fill point: the cap ends after its second line.
    const cap = measure(`${lines.slice(0, 14).join('\n')}\n`, WIDEST);
    const item3 = { start: text.indexOf('- item 3 '), end: text.indexOf('- item 4 ') };
    const windows = buildScoringWindows(text, whole(text), { measureRow: measure, rowCapBytes: cap });
    expectExactCoverage(text, whole(text), windows);
    expect(overBudget(windows, measure, cap)).toEqual([]);
    expect(boundariesInside(boundariesOf(windows), [item3])).toEqual([]);

    const faulty = greedySplit(text, whole(text), lineStarts(text, whole(text)), measure, cap);
    expect(boundariesInside(faulty, [item3])).not.toEqual([]);
  });

  it('keeps every window within budget at a 2-digit windowCount; forced fault: measuring with window 1/1', () => {
    const perWindow = 20;
    const text = 'x\n'.repeat(perWindow * 12);
    // A fill measured with `window 1/1` packs exactly perWindow lines at exactly the cap.
    const cap = measure('x\n'.repeat(perWindow), 'window 1/1');
    const windows = buildScoringWindows(text, whole(text), { measureRow: measure, rowCapBytes: cap });
    expectExactCoverage(text, whole(text), windows);
    expect(windows[0].windowCount).toBeGreaterThanOrEqual(10);
    expect(overBudget(windows, measure, cap)).toEqual([]);

    const shortLabel: MeasureRow = (evidence) => measure(evidence, 'window 1/1');
    const faulty = buildScoringWindows(text, whole(text), { measureRow: shortLabel, rowCapBytes: cap });
    expect(faulty[0].windowCount).toBeGreaterThanOrEqual(10);
    expect(overBudget(faulty, measure, cap)).not.toEqual([]);
  });

  it('counts escaping in non-evidence fields: a breadcrumb with quotes changes the split', () => {
    const quoted = 'Page "a" > "b" > "c" > "d" > "e"';
    const plain = 'Page  a  >  b  >  c  >  d  >  e ';
    expect(quoted.length).toBe(plain.length);
    const quotedMeasure = stubMeasure(quoted);
    const plainMeasure = stubMeasure(plain);
    expect(quotedMeasure('e', 'l') - plainMeasure('e', 'l')).toBe(10);

    const text = 'x\n'.repeat(400);
    const cap = 300;
    const windows = buildScoringWindows(text, whole(text), { measureRow: quotedMeasure, rowCapBytes: cap });
    expectExactCoverage(text, whole(text), windows);
    expect(overBudget(windows, quotedMeasure, cap)).toEqual([]);
    // Windows built for the plain breadcrumb overflow once the quotes are escaped.
    const plainWindows = buildScoringWindows(text, whole(text), { measureRow: plainMeasure, rowCapBytes: cap });
    expect(overBudget(plainWindows, quotedMeasure, cap)).not.toEqual([]);
  });

  it('throws AppError for a single HTML/MDX block over budget (an atomic block is never cut)', () => {
    const text = `Intro line.\n\n<Note>\n${filler(30).join('\n')}\n</Note>\n`;
    const cap = measure(filler(10).join('\n'), WIDEST);
    expect(() => buildScoringWindows(text, whole(text), { measureRow: measure, rowCapBytes: cap })).toThrow(
      /an HTML\/MDX block at offset 13/,
    );
  });

  it('throws AppError for a single fence over budget', () => {
    const text = `Intro line.\n\n\`\`\`bash\n${filler(30).join('\n')}\n\`\`\`\n`;
    const cap = measure(filler(10).join('\n'), WIDEST);
    expect(() => buildScoringWindows(text, whole(text), { measureRow: measure, rowCapBytes: cap })).toThrow(AppError);
    expect(() => buildScoringWindows(text, whole(text), { measureRow: measure, rowCapBytes: cap })).toThrow(
      /a fenced code block at offset 13/,
    );
  });

  it('throws AppError for a single paragraph line over budget', () => {
    const text = `Short line.\n${'word '.repeat(400)}\nAnother short line.\n`;
    expect(() => buildScoringWindows(text, whole(text), { measureRow: measure, rowCapBytes: 512 })).toThrow(
      /a single paragraph line at offset 12/,
    );
  });

  it('throws for a single list item over budget unless it has nested item starts to split at (level 2b)', () => {
    const flat = `${bulletItem(0, 40).join('\n')}\n`;
    const cap = measure(filler(10).join('\n'), WIDEST);
    expect(() => buildScoringWindows(flat, whole(flat), { measureRow: measure, rowCapBytes: cap })).toThrow(
      /a list item \(its marker line with its continuation lines\) at offset 0/,
    );

    const nestedLines = [
      '- parent item opens here',
      ...Array.from({ length: 20 }, (_, k) => [`  - nested ${k} opens`, `    nested ${k} continuation words`]).flat(),
    ];
    const nested = `${nestedLines.join('\n')}\n`;
    const windows = buildScoringWindows(nested, whole(nested), { measureRow: measure, rowCapBytes: cap });
    expectExactCoverage(nested, whole(nested), windows);
    expect(overBudget(windows, measure, cap)).toEqual([]);
    expect(windows.length).toBeGreaterThan(1);
    expect(boundariesOf(windows).filter((b) => !/^ {2}- nested/.test(lineAt(nested, b)))).toEqual([]);
  });

  it('throws AppError when more than 9999 windows would be needed (the label width contract)', () => {
    const line = 'abcdefghij';
    const text = `${line}\n`.repeat(MAX_WINDOW_COUNT + 2);
    const cap = measure(`${line}\n`, WIDEST);
    expect(() => buildScoringWindows(text, whole(text), { measureRow: measure, rowCapBytes: cap })).toThrow(
      /needs 10001 windows, more than the 9999/,
    );
  });

  it.each([
    ['an MDX block', ['<Note>', 'note line one', 'note line two', 'note line three', 'note line four', '</Note>']],
    ['a script block', ['<script>', 'const a = 1;', 'const b = 2;', 'const c = 3;', 'run(a, b, c);', '</script>']],
    ['a mermaid fence', ['```mermaid', 'graph TD', '  A --> B', '  B --> C', '  C --> D', '```']],
  ])('never puts a boundary inside %s; forced fault: a line splitter cuts it', (_name, block) => {
    const before = filler(20);
    const text = `${[...before, ...block, ...filler(20, 'after')].join('\n')}\n`;
    const blockStart = text.indexOf(block[0]);
    const blockEnd = text.indexOf('after line 0');
    // The block straddles the fill point: the cap ends after its second line.
    const cap = measure(`${[...before, block[0], block[1]].join('\n')}\n`, WIDEST);
    const windows = buildScoringWindows(text, whole(text), { measureRow: measure, rowCapBytes: cap });
    expectExactCoverage(text, whole(text), windows);
    expect(overBudget(windows, measure, cap)).toEqual([]);
    expect(boundariesInside(boundariesOf(windows), [{ start: blockStart, end: blockEnd }])).toEqual([]);

    const faulty = greedySplit(text, whole(text), lineStarts(text, whole(text)), measure, cap);
    expect(boundariesInside(faulty, [{ start: blockStart, end: blockEnd }])).not.toEqual([]);
  });

  it.each([
    ['a multi-line opening tag', 'see <Tooltip tip="a hint"', 'kind="info">the term</Tooltip> here'],
    ['an inline element spanning lines', 'this is <b>bold text that', 'continues</b> after the break'],
    ['a code span spanning lines', 'run `npm install', '--save-dev` before building'],
    ['an MDX expression spanning lines', 'value {props.items', '.length} is shown'],
  ])('never splits at a paragraph line break inside %s; forced fault: a line splitter cuts there', (_name, open, close) => {
    const first = `${'lorem ipsum '.repeat(30).trim()}`;
    const text = `${first}\n${open}\n${close}\ntail line one\ntail line two\n`;
    const inside = text.indexOf(close);
    const cap = measure(`${first}\n${open}\n`, WIDEST);
    const windows = buildScoringWindows(text, whole(text), { measureRow: measure, rowCapBytes: cap });
    expectExactCoverage(text, whole(text), windows);
    expect(overBudget(windows, measure, cap)).toEqual([]);
    expect(boundariesOf(windows)).not.toContain(inside);

    const faulty = greedySplit(text, whole(text), lineStarts(text, whole(text)), measure, cap);
    expect(faulty).toContain(inside);
  });

  it('never cuts a list item at the edge of a fence inside it; forced fault: a fence-edge splitter cuts there', () => {
    const items = [
      ...bulletItem(0, 2),
      ...bulletItem(1, 2),
      '- item 2 holds a fence',
      '  intro of item 2',
      '',
      '  ```bash',
      '  npm run build',
      '',
      '  npm test',
      '  ```',
      '',
      '  after the fence in item 2',
      ...bulletItem(3, 2),
      ...bulletItem(4, 2),
    ];
    const text = `${items.join('\n')}\n`;
    const item2 = { start: text.indexOf('- item 2 '), end: text.indexOf('- item 3 ') };
    const fenceStart = text.indexOf('  ```bash');
    const fenceEnd = text.indexOf('  after the fence');
    // Item 2 has no nested item start, its text before the fence is well under the cap, the whole
    // item fits one window, and the other items force the unit over the cap.
    const cap = measure(text.slice(0, fenceStart), WIDEST);
    expect(measure(text.slice(item2.start, fenceStart), WIDEST)).toBeLessThan(cap / 2);
    expect(measure(text.slice(item2.start, item2.end), WIDEST)).toBeLessThanOrEqual(cap);
    expect(measure(text, 'window 1/1')).toBeGreaterThan(cap);
    const windows = buildScoringWindows(text, whole(text), { measureRow: measure, rowCapBytes: cap });
    expectExactCoverage(text, whole(text), windows);
    expect(overBudget(windows, measure, cap)).toEqual([]);
    expect(windows.filter((w) => w.range.start <= item2.start && item2.end <= w.range.end)).toHaveLength(1);

    const itemStarts = [...text.matchAll(/^- /gm)].map((m) => m.index);
    const faulty = greedySplit(text, whole(text), [...itemStarts, fenceStart, fenceEnd], measure, cap);
    expect(boundariesInside(faulty, [item2])).not.toEqual([]);
  });

  it('splits a list item holding an oversized table at table rows, with the item text in separate windows', () => {
    const header = '  | Flag | Meaning |';
    const delimiter = '  | --- | --- |';
    const rows = Array.from({ length: 30 }, (_, k) => `  | --flag-${k} | Turns on behaviour ${k} |`);
    const items = [
      ...bulletItem(0, 2),
      '- item 1 holds a table',
      '  intro of item 1',
      '',
      header,
      delimiter,
      ...rows,
      '',
      '  after the table in item 1',
      ...bulletItem(2, 2),
    ];
    const text = `${items.join('\n')}\n`;
    const tableStart = text.indexOf(header);
    // The table ends at the start of the blank line after its last row.
    const tableEnd = text.indexOf('\n\n  after the table') + 1;
    const cap = measure(`${header}\n${delimiter}\n${rows.slice(0, 6).join('\n')}\n`, WIDEST);
    const windows = buildScoringWindows(text, whole(text), { measureRow: measure, rowCapBytes: cap });
    expectExactCoverage(text, whole(text), windows);
    expect(overBudget(windows, measure, cap)).toEqual([]);
    expect(boundariesOf(windows)).toEqual(expect.arrayContaining([tableStart, tableEnd]));
    const prefix = `${header}\n${delimiter}\n`;
    const tableWindows = windows.filter((w) => w.range.start >= tableStart && w.range.end <= tableEnd);
    expect(tableWindows.length).toBeGreaterThan(2);
    tableWindows.forEach((w, k) => {
      expect(w.prefix).toBe(k === 0 ? '' : prefix);
      expect(w.text.startsWith(prefix)).toBe(true);
    });
    windows
      .filter((w) => !tableWindows.includes(w))
      .forEach((w) => expect(w.text.includes('|')).toBe(false));
  });

  it('treats a top-level fence directly after a bullet line as its own level-1 block; input variant: indented, it is absorbed', () => {
    const item = bulletItem(0, 2);
    const fence = ['```bash', 'echo one', 'echo two', 'echo three', '```'];
    const build = (fenceLines: string[]): string => `${[...item, ...fenceLines, ...bulletItem(1, 1)].join('\n')}\n`;
    const text = build(fence);
    const fenceStart = text.indexOf('```bash');
    // The cap is pinned the way the splitter measures pieces (widest label): the bullet piece and
    // the fence piece each fit, bullet + fence does not.
    const cap = measure(`${[...item, fence[0], fence[1]].join('\n')}\n`, WIDEST);
    const fenceEndPiece = text.indexOf('- item 1 ');
    expect(measure(text.slice(0, fenceStart), WIDEST)).toBeLessThanOrEqual(cap);
    expect(measure(text.slice(fenceStart, fenceEndPiece), WIDEST)).toBeLessThanOrEqual(cap);
    expect(measure(text.slice(0, fenceEndPiece), WIDEST)).toBeGreaterThan(cap);
    expect(segmentScoringBlocks(linesOf(text)).map((b) => b.kind)).toEqual(['list', 'fence', 'list']);
    const windows = buildScoringWindows(text, whole(text), { measureRow: measure, rowCapBytes: cap });
    expectExactCoverage(text, whole(text), windows);
    expect(overBudget(windows, measure, cap)).toEqual([]);
    expect(boundariesOf(windows)).toContain(fenceStart);
    // Real-module mutation caught: M2 (a lazy continuation absorbs a line that opens a block).

    // Input variant, not an implementation fault: the same fence indented to the item's content
    // column belongs to the item (CommonMark), which then has no cut point left and fails.
    const absorbed = build(fence.map((line) => `  ${line}`));
    expect(segmentScoringBlocks(linesOf(absorbed)).map((b) => b.kind)).toEqual(['list']);
    expect(() => buildScoringWindows(absorbed, whole(absorbed), { measureRow: measure, rowCapBytes: cap })).toThrow(
      /a list item \(its marker line with its continuation lines\) at offset 0/,
    );
  });

  it('keeps a fence indented to the content column directly after a bullet line inside the item', () => {
    const bullet = bulletItem(0, 2);
    const fence = ['  ```bash', '  npm run build', '  npm test', '  ```'];
    const text = `${[...bullet, ...fence].join('\n')}\n`;
    const fenceStart = text.indexOf('  ```bash');
    // Pinned cap: the bullet fits, the fence fits, bullet + fence does not.
    const cap = Math.max(measure(text.slice(0, fenceStart), WIDEST), measure(text.slice(fenceStart), WIDEST));
    expect(measure(text, WIDEST)).toBeGreaterThan(cap);
    expect(segmentScoringBlocks(linesOf(text)).map((b) => b.kind)).toEqual(['list']);
    // Correct: the fence belongs to the item, which has no cut point left, so the build throws.
    expect(() => buildScoringWindows(text, whole(text), { measureRow: measure, rowCapBytes: cap })).toThrow(
      /a list item \(its marker line with its continuation lines\) at offset 0/,
    );
    // Real-module mutation caught: M1 (an item ends at a fence indented to its content column).
  });

  it('makes a table header directly after a bullet line a top-level table', () => {
    const table = ['| Flag | Meaning |', '| --- | --- |', '| --a | first |', '| --b | second |'];
    const text = `${[...bulletItem(0, 2), ...table].join('\n')}\n`;
    const headerStart = text.indexOf(table[0]);
    expect(segmentScoringBlocks(linesOf(text)).map((b) => b.kind)).toEqual(['list', 'table']);
    // Pinned cap: the bullet fits, the table fits, bullet + table does not.
    const cap = Math.max(measure(text.slice(0, headerStart), WIDEST), measure(text.slice(headerStart), WIDEST));
    expect(measure(text, WIDEST)).toBeGreaterThan(cap);
    const windows = buildScoringWindows(text, whole(text), { measureRow: measure, rowCapBytes: cap });
    expectExactCoverage(text, whole(text), windows);
    expect(overBudget(windows, measure, cap)).toEqual([]);
    // Exactly one cut, at the header start: never between header and delimiter.
    expect(boundariesOf(windows)).toEqual([headerStart]);
    // Real-module mutation caught: M2 (a lazy continuation absorbs a line that opens a block).
  });

  it.each([
    ['an ATX heading', '#### A minor heading'],
    ['a thematic break', '***'],
    ['a blockquote marker line', '> A quoted remark'],
  ])('ends the list item at %s directly after a bullet line; input variant: indented, it is absorbed', (_name, line) => {
    const build = (interrupter: string): string => `${[...bulletItem(0, 2), interrupter, 'after line'].join('\n')}\n`;
    const text = build(line);
    expect(segmentScoringBlocks(linesOf(text)).map((b) => b.kind)).toEqual(['list', 'paragraph']);
    const interrupterStart = text.indexOf(line);
    // Pinned cap: the bullet piece fits, the interrupter's paragraph piece fits, their sum does not.
    const bulletCost = measure(text.slice(0, interrupterStart), WIDEST);
    const paragraphCost = measure(text.slice(interrupterStart), WIDEST);
    const cap = Math.max(bulletCost, paragraphCost);
    expect(measure(text, WIDEST)).toBeGreaterThan(cap);
    const windows = buildScoringWindows(text, whole(text), { measureRow: measure, rowCapBytes: cap });
    expectExactCoverage(text, whole(text), windows);
    expect(overBudget(windows, measure, cap)).toEqual([]);
    expect(boundariesOf(windows)).toEqual([interrupterStart]);
    // Real-module mutation caught: M3 (a lazy continuation absorbs a paragraph interrupter).

    // Input variant, not an implementation fault: the same line indented to the item's content
    // column belongs to the item (CommonMark), which then has no cut point left and fails.
    const absorbed = build(`  ${line}`);
    expect(segmentScoringBlocks(linesOf(absorbed)).map((b) => b.kind)).toEqual(['list']);
    expect(() => buildScoringWindows(absorbed, whole(absorbed), { measureRow: measure, rowCapBytes: cap })).toThrow(
      /a list item \(its marker line with its continuation lines\) at offset 0/,
    );
  });

  it('throws AppError when the head of an item with nested starts alone exceeds the cap', () => {
    const lines = [
      ...bulletItem(0, 30),
      ...Array.from({ length: 6 }, (_, k) => [`  - nested ${k} opens`, `    nested ${k} continuation`]).flat(),
    ];
    const text = `${lines.join('\n')}\n`;
    const cap = measure(filler(10).join('\n'), WIDEST);
    expect(() => buildScoringWindows(text, whole(text), { measureRow: measure, rowCapBytes: cap })).toThrow(
      /a list item \(its marker line with its continuation lines\) at offset 0/,
    );
  });

  it('splits an oversized table in the head of an item that has nested starts at level 4, without throwing', () => {
    const header = '  | Key | Value |';
    const delimiter = '  | --- | --- |';
    const rows = Array.from({ length: 30 }, (_, k) => `  | key-${k} | value number ${k} |`);
    const lines = [
      '- item with a table in its head',
      '  intro of the item',
      '',
      header,
      delimiter,
      ...rows,
      '',
      '  after the table',
      ...Array.from({ length: 3 }, (_, k) => [`  - nested ${k} opens`, `    nested ${k} continuation`]).flat(),
    ];
    const text = `${lines.join('\n')}\n`;
    const tableStart = text.indexOf(header);
    const cap = measure(`${header}\n${delimiter}\n${rows.slice(0, 6).join('\n')}\n`, WIDEST);
    const windows = buildScoringWindows(text, whole(text), { measureRow: measure, rowCapBytes: cap });
    expectExactCoverage(text, whole(text), windows);
    expect(overBudget(windows, measure, cap)).toEqual([]);
    expect(boundariesOf(windows)).toContain(tableStart);
    const prefix = `${header}\n${delimiter}\n`;
    const tableWindows = windows.filter((w) => w.prefix !== '' || w.range.start === tableStart);
    expect(tableWindows.length).toBeGreaterThan(2);
    tableWindows.forEach((w, k) => {
      expect(w.prefix).toBe(k === 0 ? '' : prefix);
      expect(w.text.startsWith(prefix)).toBe(true);
    });
  });

  it('cuts at the coarsest nested depth first across three depths', () => {
    const mid = (k: number, deeps: number): string[] => [
      `  - mid ${k} opens here`,
      ...Array.from({ length: deeps }, (_, d) => `    - deep ${k}.${d} with some words`),
    ];
    const lines = ['- top item opens here', ...mid(0, 2), ...mid(1, 2), ...mid(2, 12), ...mid(3, 2)];
    const text = `${lines.join('\n')}\n`;
    const midStart = (k: number): number => text.indexOf(`  - mid ${k} `);
    const cap = measure(`${lines.slice(1, 6).join('\n')}\n`, WIDEST);
    // Every mid subtree but mid 2 fits; mid 2 does not, so only it may be cut at its deep starts.
    expect(measure(text.slice(midStart(1), midStart(2)), WIDEST)).toBeLessThanOrEqual(cap);
    expect(measure(text.slice(midStart(2), midStart(3)), WIDEST)).toBeGreaterThan(cap);
    const windows = buildScoringWindows(text, whole(text), { measureRow: measure, rowCapBytes: cap });
    expectExactCoverage(text, whole(text), windows);
    expect(overBudget(windows, measure, cap)).toEqual([]);
    const bounds = boundariesOf(windows);
    expect(bounds.filter((b) => !/^ {2}- mid|^ {4}- deep 2\./.test(lineAt(text, b)))).toEqual([]);
    expect(bounds.filter((b) => /^ {4}- deep 2\./.test(lineAt(text, b))).length).toBeGreaterThan(0);
  });

  it('keeps a sibling item directly after a table nested in an item as an item start and a cut point', () => {
    const lines = [
      '- item 0 holds a table',
      '  | A | B |',
      '  | - | - |',
      '  | 1 | 2 |',
      '- item 1 is a sibling',
      '  continuation of item 1',
    ];
    const text = `${lines.join('\n')}\n`;
    const siblingStart = text.indexOf('- item 1 ');
    const blocks = segmentScoringBlocks(linesOf(text));
    expect(blocks.map((b) => b.kind)).toEqual(['list']);
    expect(blocks[0].itemStarts).toEqual([
      { line: 0, indent: 0 },
      { line: 4, indent: 0 },
    ]);
    expect(blocks[0].tables).toEqual([{ first: 1, last: 3 }]);
    // Pinned cap: item 0 fits, item 1 fits, both do not.
    const cap = Math.max(measure(text.slice(0, siblingStart), WIDEST), measure(text.slice(siblingStart), WIDEST));
    expect(measure(text, WIDEST)).toBeGreaterThan(cap);
    const windows = buildScoringWindows(text, whole(text), { measureRow: measure, rowCapBytes: cap });
    expectExactCoverage(text, whole(text), windows);
    expect(boundariesOf(windows)).toEqual([siblingStart]);
  });

  describe('GFM table detector (markdown-blocks.ts, added in increment 7b)', () => {
    it('ends a top-level table at a bullet directly after it: segmentation [table, list]', () => {
      const text = '| a | b |\n|---|---|\n| 1 | 2 |\n- next\n- other\n';
      expect(findTableEnd(linesOf(text), 0)).toBe(2);
      expect(segmentScoringBlocks(linesOf(text)).map((b) => b.kind)).toEqual(['table', 'list']);
    });

    it('ends a table at a thematic break directly after a body row', () => {
      const text = '| a | b |\n|---|---|\n| 1 | 2 |\n---\nafter\n';
      expect(findTableEnd(linesOf(text), 0)).toBe(2);
    });

    it('ends a table at a line indented less than its header row', () => {
      const text = '  | a | b |\n  | - | - |\n  | 1 | 2 |\nlazy text\n';
      expect(findTableEnd(linesOf(text), 0)).toBe(2);
    });

    it('treats a pipe after an even run of backslashes as a real pipe, after an odd run as cell text', () => {
      // `\|` is an escaped pipe: one cell.
      expect(findTableEnd(linesOf('| a \\| b |\n| --- |\n'), 0)).toBe(1);
      expect(findTableEnd(linesOf('| a \\| b |\n| --- | --- |\n'), 0)).toBeNull();
      // `\\|` is an escaped backslash then a real pipe: two cells, also as the trailing edge.
      expect(findTableEnd(linesOf('| a \\\\| b |\n| --- | --- |\n'), 0)).toBe(1);
      expect(findTableEnd(linesOf('| a \\\\| b |\n| --- |\n'), 0)).toBeNull();
      expect(findTableEnd(linesOf('| a | b \\\\|\n| --- | --- |\n'), 0)).toBe(1);
      // A trailing `\|` (odd run) is cell text, not a third separator nor the trailing edge.
      expect(findTableEnd(linesOf('| a | b \\|\n| --- | --- |\n'), 0)).toBe(1);
      expect(findTableEnd(linesOf('| a | b \\|\n| --- | --- | --- |\n'), 0)).toBeNull();
    });
  });
});
