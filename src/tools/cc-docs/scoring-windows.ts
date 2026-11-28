/**
 * TRDD-WXJTXCAY increment 7b — scoring windows.
 *
 * Splits ONE section unit of the STRIPPED page text into scoring windows,
 * each small enough to be one Jev row under the row cap. Windows exist for
 * scoring only: the unit a caller receives is always whole. Spec:
 * design/tasks/WXJTXCAY-inc7-work-order.md sections 3 and 4 (section 4 also
 * rules that level-1 block edges apply only at the unit's top level: a block
 * inside a list item belongs to the item).
 *
 * SPLIT HIERARCHY, coarsest first (user decision 3: cut only at the start or
 * end of an element, never in its middle):
 * 1. top-level block edges: blank lines outside blocks, and the start and end
 *    of every top-level fence, HTML/MDX block (as findBlockEnd recognises it,
 *    the same code section-tree uses, so type 7 may interrupt a paragraph
 *    here too), GFM table and list. A list is ONE level-1 block: its blank
 *    lines and the fences, tables and HTML blocks inside its items are not
 *    level-1 edges, or a list item would be cut in its middle;
 * 2. top-level list-item starts inside an oversized list, then (2b) nested
 *    item starts inside an oversized item, coarsest depth first; never a
 *    continuation line;
 * 3. line breaks inside an oversized paragraph, except inside an inline
 *    element, tag, code span, comment or MDX expression that spans lines
 *    (findInlineSpans);
 * 4. body rows of a table that alone exceeds the cap (the work order's
 *    DECISION in section 3), at the top level or inside a list item with no
 *    item start left (work order section 4): every later window repeats the header
 *    row and the delimiter row as its PREFIX, outside every range.
 *
 * DELIBERATE DEVIATIONS FROM COMMONMARK AND GFM (each keeps the splitter on element
 * edges the section tree and the corpus agree on):
 * - any list marker interrupts a paragraph, including `1999.` and a lone `-`
 *   (CommonMark lets only an ordered list starting at 1, and a non-empty item,
 *   interrupt one); a cut there is still at a line edge;
 * - ATX headings other than H2 and H3 are paragraph lines, not level-1 edges
 *   (the section tree only splits at H2 and H3);
 * - every opener findBlockEnd recognises, HTML type 7 included, interrupts a
 *   paragraph, matching section-tree (CommonMark forbids it for type 7);
 * - a GFM table row indented less than its header row ends the table
 *   (stricter than GFM; see findTableEnd in markdown-blocks.ts).
 *
 * Behaviour note (standard CommonMark): a paragraph directly after a list with
 * no blank line is a lazy continuation of the last item.
 *
 * Pieces are filled greedily in document order; a split table flushes the
 * window before its header row and closes its last window at the table end,
 * so no prose shares a window with table rows. A piece with no split point
 * left that alone exceeds the cap throws AppError: never truncate, and one
 * failing unit fails the whole search (fail fast).
 *
 * BUDGET: the cost of a window is measureRow(prefix + slice, label), the
 * UTF-8 size of the real serialised Jev row, never an index difference (UTF-16
 * indices under-count non-ASCII text and ignore JSON escaping). A unit that
 * fits as one window is measured with its own label `window 1/1`; once it
 * needs more than one window, every split is measured with the WIDEST label
 * the module can emit (`window 9999/9999`), so the real label, known only
 * after the count, can never push a window over the cap (assuming measureRow
 * does not shrink as the label grows). Every final window is measured again
 * with its real label as a fail-fast check.
 *
 * COVERAGE: the windows are ordered and adjacent, the first starts at the
 * unit start (which may be an anchor line), the last ends at the unit end.
 * Ranges are UTF-16 indices into the stripped text, like the unit ranges.
 */

import { AppError, ErrorType } from '../../types/error.js';
import type { ExtendedItem } from './cc-changelog-extended.js';
import {
  closesFence,
  findBlockEnd,
  findInlineSpans,
  findTableEnd,
  isHeadingShaped,
  isThematicBreak,
  listItemMarker,
  opensFence,
  scanLines,
  type TextLine,
} from './markdown-blocks.js';

/** The card's conservative row cap (not a measured provider limit). */
export const DEFAULT_ROW_CAP_BYTES = 12288;

/**
 * Row cap of the extended changelog pool (TRDD-JCCVRHSP increment 3). WHY 6 KB and not DEFAULT_ROW_CAP_BYTES: measured
 * 2026-11-28 with whole-item windows, the top window held the target in 3 of 3 paraphrased queries, and every version of
 * the extended changelog fits the pool caps (665 of 1,024 windows, 3.59 MB). The official pool keeps DEFAULT_ROW_CAP_BYTES.
 */
export const EXTENDED_ROW_CAP_BYTES = 6144;

/** The largest windowCount the label template supports; increment 8 relies on it. */
export const MAX_WINDOW_COUNT = 9999;

/** The fixed label template, `window N/M`; the real measureRow must serialise exactly this. */
export function windowLabel(windowIndex: number, windowCount: number): string {
  return `window ${windowIndex}/${windowCount}`;
}

const SINGLE_WINDOW_LABEL = windowLabel(1, 1);
const WIDEST_LABEL = windowLabel(MAX_WINDOW_COUNT, MAX_WINDOW_COUNT);

/** The UTF-8 byte length of the real serialised Jev row for this unit, with this evidence and label. */
export type MeasureRow = (evidenceText: string, label: string) => number;

export interface ScoringWindowOptions {
  /** One unit's row serialiser measure: it carries that unit's breadcrumb, lead, url and topics. */
  measureRow: MeasureRow;
  /** The row cap in UTF-8 bytes (default DEFAULT_ROW_CAP_BYTES). */
  rowCapBytes?: number;
}

export interface ScoringWindow {
  /** The window's own content, as UTF-16 indices into the stripped text; start inclusive, end exclusive. */
  range: { start: number; end: number };
  /** The repeated table header (header row plus delimiter row), outside every range; '' otherwise. */
  prefix: string;
  /** prefix + text.slice(range.start, range.end): the evidence that was measured. */
  text: string;
  /** 1-based position of the window in its unit (the N of the label). */
  windowIndex: number;
  /** Number of windows of the unit (the M of the label). */
  windowCount: number;
  /** `window N/M`. */
  label: string;
}

/** A level-1 block: lines `first`..`last` of the unit. */
export interface ScoringBlock {
  kind: 'fence' | 'html' | 'table' | 'list' | 'paragraph';
  first: number;
  last: number;
  /** For a list: every item-start line outside nested blocks, with its marker indentation. */
  itemStarts: Array<{ line: number; indent: number }>;
  /** For a list: the tables inside its items (header line `first` to last row `last`). */
  tables: Array<{ first: number; last: number }>;
}

/** A piece that fits alone, or a table that must be split between rows. */
type Piece =
  | { kind: 'atom'; start: number; end: number }
  | { kind: 'table'; start: number; headerEnd: number; prefix: string; rows: Array<{ start: number; end: number }> };

function fail(message: string): never {
  throw new AppError({
    type: ErrorType.VALIDATION_ERROR,
    message: `Scoring windows: ${message}`,
    suggestions: ['The unit cannot be scored without cutting an element in its middle; nothing was truncated.'],
  });
}

/** The lines of the unit range, with offsets into the whole text; a trailing empty line is dropped. */
function unitLines(text: string, start: number, end: number): TextLine[] {
  return scanLines(text.slice(start, end))
    .filter((line) => line.start < end - start)
    .map((line) => ({
      start: line.start + start,
      contentEnd: line.contentEnd + start,
      nextStart: line.nextStart + start,
      content: line.content,
    }));
}

/** The fence, HTML/MDX block or table opened at line `i`, with its last line, or null. */
function blockAt(lines: TextLine[], i: number): { kind: 'fence' | 'html' | 'table'; last: number } | null {
  const fence = opensFence(lines[i].content);
  if (fence !== null) {
    for (let j = i + 1; j < lines.length; j++) {
      if (closesFence(lines[j].content, fence)) {
        return { kind: 'fence', last: j };
      }
    }
    // An unclosed fence swallows the rest, as in section-tree.
    return { kind: 'fence', last: lines.length - 1 };
  }
  const blockEnd = findBlockEnd(lines, i, { count: 0 });
  if (blockEnd !== null) {
    // FAIL-SAFE, as in section-tree: an unclosed block is its opener line only.
    return { kind: 'html', last: blockEnd === 'unclosed' ? i : blockEnd };
  }
  const tableEnd = findTableEnd(lines, i);
  return tableEnd === null ? null : { kind: 'table', last: tableEnd };
}

function indentOf(content: string): number {
  return content.length - content.trimStart().length;
}

/** An ATX heading of any level (the section tree only splits at levels 2 and 3). */
const ATX_HEADING_PATTERN = /^ {0,3}#{1,6}(?:[ \t]|$)/;

/**
 * True when the line interrupts a paragraph, so it can never be a lazy continuation of a list
 * item (work order section 4): an ATX heading, a raw heading, a thematic break or a blockquote
 * marker line. Such a line ends the list and starts a top-level level-1 block.
 */
function interruptsParagraph(content: string): boolean {
  return (
    ATX_HEADING_PATTERN.test(content) ||
    isHeadingShaped(content) ||
    isThematicBreak(content) ||
    /^ {0,3}>/.test(content)
  );
}

/**
 * The list that starts with the item-start line `i` (LIST MEMBERSHIP RULE, new
 * code in increment 7b, work order section 4): a line belongs to the
 * open item when it is indented at least to the item's content column (marker
 * width plus following spaces), or is a lazy continuation (a non-blank line
 * directly after a paragraph line of the item, opening no block). A blank
 * line followed by a line indented less than the content column ends the
 * list; a marker at the list's own indentation starts a sibling item (and
 * resets the content column), a deeper marker a nested item, a shallower one
 * ends the list. Fences, HTML blocks and tables inside the list are consumed
 * whole, so their blank lines and marker-shaped lines are content, never item
 * starts; the tables are recorded for level 4.
 */
function walkList(lines: TextLine[], i: number): ScoringBlock {
  const opener = listItemMarker(lines[i].content);
  if (opener === null) {
    return fail(`internal: line ${i} is not a list item start`);
  }
  const itemStarts = [{ line: i, indent: opener.indent }];
  const tables: Array<{ first: number; last: number }> = [];
  const base = opener.indent;
  let contentIndent = opener.contentIndent;
  let last = i;
  let previousBlank = false;
  // True when the previous line is a paragraph line of the item (a marker line or plain text):
  // only then may the next line be a lazy continuation.
  let previousParagraph = true;
  let j = i + 1;
  while (j < lines.length) {
    const content = lines[j].content;
    if (content.trim() === '') {
      previousBlank = true;
      previousParagraph = false;
      j++;
      continue;
    }
    // Work order section 4: indentation FIRST. A line indented to the content column belongs to
    // the item even when it opens a fence, table or HTML block; the block, marker and interrupter
    // tests apply only to lazy-continuation candidates indented less than the content column.
    const indented = indentOf(content) >= contentIndent;
    const marker = isThematicBreak(content) ? null : listItemMarker(content);
    const block = marker === null ? blockAt(lines, j) : null;
    const belongs =
      marker !== null
        ? marker.indent >= base
        : indented || (!previousBlank && previousParagraph && block === null && !interruptsParagraph(content));
    if (!belongs) {
      break;
    }
    previousBlank = false;
    if (marker !== null) {
      itemStarts.push({ line: j, indent: marker.indent });
      if (marker.indent === base) {
        // A sibling item: later continuation lines are measured against ITS content column.
        contentIndent = marker.contentIndent;
      }
      previousParagraph = true;
      last = j;
      j++;
    } else if (block !== null) {
      if (block.kind === 'table') {
        tables.push({ first: j, last: block.last });
      }
      previousParagraph = false;
      last = block.last;
      j = block.last + 1;
    } else {
      previousParagraph = true;
      last = j;
      j++;
    }
  }
  return { kind: 'list', first: i, last, itemStarts, tables };
}

/** The level-1 blocks of a unit's lines, in order. Exported for the corpus check. */
export function segmentScoringBlocks(lines: TextLine[]): ScoringBlock[] {
  const blocks: ScoringBlock[] = [];
  let paragraph = -1;
  const closeParagraph = (last: number): void => {
    if (paragraph >= 0) {
      blocks.push({ kind: 'paragraph', first: paragraph, last, itemStarts: [], tables: [] });
      paragraph = -1;
    }
  };
  let i = 0;
  while (i < lines.length) {
    if (lines[i].content.trim() === '') {
      closeParagraph(i - 1);
      i++;
      continue;
    }
    const block = blockAt(lines, i);
    if (block !== null) {
      closeParagraph(i - 1);
      blocks.push({ kind: block.kind, first: i, last: block.last, itemStarts: [], tables: [] });
      i = block.last + 1;
      continue;
    }
    if (!isThematicBreak(lines[i].content) && listItemMarker(lines[i].content) !== null) {
      closeParagraph(i - 1);
      const list = walkList(lines, i);
      blocks.push(list);
      i = list.last + 1;
      continue;
    }
    if (paragraph < 0) {
      paragraph = i;
    }
    i++;
  }
  closeParagraph(lines.length - 1);
  return blocks;
}

/** The splitter state of one buildScoringWindows call. */
class Splitter {
  constructor(
    private readonly text: string,
    private readonly lines: TextLine[],
    private readonly measure: MeasureRow,
    private readonly cap: number,
  ) {}

  /** True when prefix + text[start, end) fits the cap measured with the widest label. */
  fits(prefix: string, start: number, end: number): boolean {
    return this.measure(prefix + this.text.slice(start, end), WIDEST_LABEL) <= this.cap;
  }

  private tooLarge(what: string, start: number, end: number): never {
    const size = this.measure(this.text.slice(start, end), WIDEST_LABEL);
    return fail(
      `${what} at offset ${start} measures ${size} B with label "${WIDEST_LABEL}", over the row cap of ${this.cap} B, ` +
        'and has no split point left',
    );
  }

  /** The pieces of [start, end), cut at the starts of the given line indices (all after the first line). */
  private cutAt(cutLines: number[], start: number, end: number): Array<{ start: number; end: number }> {
    const bounds = [start, ...cutLines.map((line) => this.lines[line].start), end];
    return bounds.slice(0, -1).map((from, k) => ({ start: from, end: bounds[k + 1] }));
  }

  /** The index of the first line whose start is at or after `offset` (lines.length when none). */
  private lineAt(offset: number, from: number): number {
    let k = from;
    while (k < this.lines.length && this.lines[k].start < offset) {
      k++;
    }
    return k;
  }

  block(block: ScoringBlock, start: number, end: number): Piece[] {
    if (this.fits('', start, end)) {
      return [{ kind: 'atom', start, end }];
    }
    switch (block.kind) {
      case 'fence':
        return this.tooLarge('a fenced code block', start, end);
      case 'html':
        return this.tooLarge('an HTML/MDX block', start, end);
      case 'table':
        return [this.table(block, start, end)];
      case 'list':
        return this.items(block.first, block.last, start, end, block, -1);
      case 'paragraph':
        return this.paragraph(block.first, block.last, start, end);
    }
  }

  /** Level 4: a table over the cap, split between rows (the header+delimiter repeat as a prefix). */
  private table(block: ScoringBlock, start: number, end: number): Piece {
    const header = block.first;
    const prefix = this.text.slice(this.lines[header].start, this.lines[header + 1].nextStart);
    const rowLines = [];
    for (let k = header + 2; k <= block.last; k++) {
      rowLines.push(k);
    }
    if (rowLines.length === 0) {
      return this.tooLarge('a table header and delimiter row', start, end);
    }
    const bounds = this.cutAt(rowLines, start, end);
    return { kind: 'table', start, headerEnd: bounds[0].end, prefix, rows: bounds.slice(1) };
  }

  /**
   * Levels 2 and 2b: lines a..b do not fit; cut at the item starts of the
   * coarsest depth deeper than `outerIndent`, then recurse into each piece
   * that still does not fit. The head (before the first cut) recurses too.
   */
  private items(
    a: number,
    b: number,
    start: number,
    end: number,
    list: ScoringBlock,
    outerIndent: number,
  ): Piece[] {
    const inner = list.itemStarts.filter((s) => s.line > a && s.line <= b && s.indent > outerIndent);
    if (inner.length === 0) {
      return this.itemWithTables(a, b, start, end, list);
    }
    const level = Math.min(...inner.map((s) => s.indent));
    const cutLines = inner.filter((s) => s.indent === level).map((s) => s.line);
    const pieces: Piece[] = [];
    const lastLines = [...cutLines.map((line) => line - 1), b];
    this.cutAt(cutLines, start, end).forEach((piece, k) => {
      if (this.fits('', piece.start, piece.end)) {
        pieces.push({ kind: 'atom', ...piece });
        return;
      }
      const first = k === 0 ? a : cutLines[k - 1];
      // The head may hold deeper item starts than `level` only before the first cut; each
      // later piece starts with an item at `level`, so its own nested starts are deeper.
      pieces.push(...this.items(first, lastLines[k], piece.start, piece.end, list, level));
    });
    return pieces;
  }

  /**
   * A list item (lines a..b) over the cap with no item start left: the only
   * remaining cut points are the edges of a table inside it that alone
   * exceeds the cap (level 4, like a top-level table; work order section 4:
   * an item head's oversized table is still split). The item's text before
   * and after such a table forms its own pieces, which must fit; a fence or
   * HTML block inside the item is never cut.
   */
  private itemWithTables(a: number, b: number, start: number, end: number, list: ScoringBlock): Piece[] {
    const lineStart = (line: number): number => (line < this.lines.length ? this.lines[line].start : end);
    const oversized = list.tables.filter(
      (t) => t.first > a && t.last <= b && !this.fits('', this.lines[t.first].start, Math.min(lineStart(t.last + 1), end)),
    );
    if (oversized.length === 0) {
      return this.tooLarge('a list item (its marker line with its continuation lines)', start, end);
    }
    const pieces: Piece[] = [];
    let from = start;
    for (const t of oversized) {
      const tableStart = this.lines[t.first].start;
      const tableEnd = Math.min(lineStart(t.last + 1), end);
      if (!this.fits('', from, tableStart)) {
        return this.tooLarge('the list item text before a table inside it', from, tableStart);
      }
      pieces.push({ kind: 'atom', start: from, end: tableStart });
      pieces.push(this.table({ kind: 'table', first: t.first, last: t.last, itemStarts: [], tables: [] }, tableStart, tableEnd));
      from = tableEnd;
    }
    if (from < end) {
      if (!this.fits('', from, end)) {
        return this.tooLarge('the list item text after a table inside it', from, end);
      }
      pieces.push({ kind: 'atom', start: from, end });
    }
    return pieces;
  }

  /** Level 3: a paragraph over the cap, cut at line breaks no inline construct spans. */
  private paragraph(a: number, b: number, start: number, end: number): Piece[] {
    const spans = findInlineSpans(this.lines, a, b);
    const cutLines: number[] = [];
    for (let k = a + 1; k <= b; k++) {
      const offset = this.lines[k].start;
      if (!spans.some((span) => span.start < offset && offset < span.end)) {
        cutLines.push(k);
      }
    }
    return this.cutAt(cutLines, start, end).map((piece) => {
      if (this.fits('', piece.start, piece.end)) {
        return { kind: 'atom', ...piece };
      }
      const first = this.lineAt(piece.start, a);
      const last = this.lineAt(piece.end, first) - 1;
      if (first >= last) {
        return this.tooLarge('a single paragraph line', piece.start, piece.end);
      }
      // Name the span that actually joins these lines: one that crosses a line start inside the piece.
      const lineStarts = this.lines.slice(first + 1, last + 1).map((line) => line.start);
      const joining = spans.find((s) => lineStarts.some((offset) => s.start < offset && offset < s.end));
      const what = `paragraph lines joined by an inline ${joining?.kind ?? 'construct'} spanning lines`;
      return this.tooLarge(what, piece.start, piece.end);
    });
  }

  /** Greedy fill of the pieces into window ranges. */
  pack(pieces: Piece[]): Array<{ start: number; end: number; prefix: string }> {
    const windows: Array<{ start: number; end: number; prefix: string }> = [];
    let current: { start: number; end: number; prefix: string } | null = null;
    for (const piece of pieces) {
      if (piece.kind === 'atom') {
        if (current !== null && this.fits('', current.start, piece.end)) {
          current.end = piece.end;
        } else {
          if (current !== null) {
            windows.push(current);
          }
          current = { start: piece.start, end: piece.end, prefix: '' };
        }
        continue;
      }
      // A split table flushes the window before its header row and closes its last window at its end.
      if (current !== null) {
        windows.push(current);
      }
      let table = { start: piece.start, end: piece.headerEnd, prefix: '' };
      for (const row of piece.rows) {
        if (this.fits(table.prefix, table.start, row.end)) {
          table.end = row.end;
          continue;
        }
        if (table.end === piece.headerEnd) {
          return this.tooLarge('a table header, delimiter row and first body row', piece.start, row.end);
        }
        windows.push(table);
        table = { start: row.start, end: row.end, prefix: piece.prefix };
        if (!this.fits(piece.prefix, row.start, row.end)) {
          return fail(
            `a table row at offset ${row.start} with its repeated header prefix measures ` +
              `${this.measure(piece.prefix + this.text.slice(row.start, row.end), WIDEST_LABEL)} B with label ` +
              `"${WIDEST_LABEL}", over the row cap of ${this.cap} B`,
          );
        }
      }
      windows.push(table);
      current = null;
    }
    if (current !== null) {
      windows.push(current);
    }
    return windows;
  }
}

/**
 * Split ONE unit, `range` of the stripped page `text`, into scoring windows.
 * Throws AppError when a piece with no split point left exceeds the cap, or
 * when more than MAX_WINDOW_COUNT windows would be needed.
 */
export function buildScoringWindows(
  text: string,
  range: { start: number; end: number },
  options: ScoringWindowOptions,
): ScoringWindow[] {
  const cap = options.rowCapBytes ?? DEFAULT_ROW_CAP_BYTES;
  if (!Number.isInteger(cap) || cap <= 0) {
    return fail(`rowCapBytes must be a positive integer, got ${cap}`);
  }
  if (!Number.isInteger(range.start) || !Number.isInteger(range.end) || range.start < 0 || range.start > range.end ||
    range.end > text.length) {
    return fail(`invalid unit range ${range.start}..${range.end} for a text of length ${text.length}`);
  }
  const measure: MeasureRow = (evidence, label) => {
    const size = options.measureRow(evidence, label);
    if (!Number.isFinite(size) || size < 0) {
      return fail(`measureRow returned ${size}, not a non-negative finite number`);
    }
    return size;
  };
  const whole = text.slice(range.start, range.end);
  if (measure(whole, SINGLE_WINDOW_LABEL) <= cap) {
    return [{ range: { ...range }, prefix: '', text: whole, windowIndex: 1, windowCount: 1, label: SINGLE_WINDOW_LABEL }];
  }
  const lines = unitLines(text, range.start, range.end);
  const blocks = segmentScoringBlocks(lines);
  if (blocks.length === 0) {
    return fail(`the unit at offset ${range.start} holds only blank lines yet exceeds the row cap of ${cap} B`);
  }
  const splitter = new Splitter(text, lines, measure, cap);
  const pieces = blocks.flatMap((block, k) =>
    splitter.block(
      block,
      k === 0 ? range.start : lines[block.first].start,
      k + 1 < blocks.length ? lines[blocks[k + 1].first].start : range.end,
    ),
  );
  const spans = splitter.pack(pieces);
  if (spans.length > MAX_WINDOW_COUNT) {
    return fail(
      `the unit at offset ${range.start} needs ${spans.length} windows, more than the ${MAX_WINDOW_COUNT} the label ` +
        'template supports',
    );
  }
  return spans.map((span, k) => {
    const label = windowLabel(k + 1, spans.length);
    const evidence = span.prefix + text.slice(span.start, span.end);
    const size = measure(evidence, label);
    if (size > cap) {
      // Fail fast: only a measureRow that shrinks as the label grows can reach this.
      return fail(`window ${k + 1} at offset ${span.start} measures ${size} B with label "${label}", over the cap of ${cap} B`);
    }
    return {
      range: { start: span.start, end: span.end },
      prefix: span.prefix,
      text: evidence,
      windowIndex: k + 1,
      windowCount: spans.length,
      label,
    };
  });
}

/** One item window of the extended changelog: whole items only, in item order. */
export type ItemWindow = Pick<ScoringWindow, 'text' | 'windowIndex' | 'windowCount' | 'label'>;

function itemFail(message: string): never {
  throw new AppError({ type: ErrorType.UNKNOWN, message: `Extended changelog item windows: ${message} (internal invariant).` });
}

/**
 * The text one item contributes to a window: its topic line (when it has one) above its own line. WHY exported: the extended
 * search maps each window back to its first item by re-joining these texts, so the formula must live in one place.
 */
export function itemWindowText(item: ExtendedItem): string {
  return (item.topic === null ? '' : `${item.topic}\n`) + item.line;
}

/**
 * Split the items of ONE extended changelog block (from parseExtendedItems) into scoring windows of whole items.
 *
 * WHY item windows exist: the official window builder buildScoringWindows refuses the extended text. A <details> block of
 * 100,599 B has no split point (no blank line, list start or table row inside it), so it throws; the extended changelog
 * is windowed by ITEMS instead (TRDD-JCCVRHSP). An item is its topic line (when it has one) plus its own line.
 *
 * Greedy, in item order: the next item joins the window while measure(text, WIDEST_LABEL) stays at or under the cap.
 * The widest label is used while packing so the real label, known only after the count, can never push a row over the
 * cap; every final row is measured again with its real label as a fail-fast check. An item that alone exceeds the cap
 * throws an internal AppError naming the version and the measured bytes. No items: no windows. All items must come from
 * ONE block: parseExtendedItems stamps every item with the block's version, which the final-row error reads from items[0].
 */
export function buildItemWindows(items: ExtendedItem[], measure: MeasureRow, rowCapBytes: number): ItemWindow[] {
  if (!Number.isInteger(rowCapBytes) || rowCapBytes <= 0) {
    return itemFail(`rowCapBytes must be a positive integer, got ${rowCapBytes}`);
  }
  const texts: string[] = [];
  let current = '';
  for (const item of items) {
    const itemText = itemWindowText(item);
    // '' marks 'no window open'; safe because an item line is a non-empty source line (parseExtendedItems skips blank lines).
    const joined = current === '' ? itemText : `${current}\n${itemText}`;
    if (measure(joined, WIDEST_LABEL) <= rowCapBytes) {
      current = joined;
      continue;
    }
    const alone = measure(itemText, WIDEST_LABEL);
    if (alone > rowCapBytes) {
      return itemFail(`an item of ${item.version} measures ${alone} B with label "${WIDEST_LABEL}", over the row cap of ${rowCapBytes} B`);
    }
    // current is never '' here: an empty window plus one item that fits alone cannot have failed the check above.
    texts.push(current);
    current = itemText;
  }
  if (current !== '') {
    texts.push(current);
  }
  if (texts.length > MAX_WINDOW_COUNT) {
    return itemFail(`${texts.length} windows needed, more than the ${MAX_WINDOW_COUNT} the label template supports`);
  }
  return texts.map((text, k) => {
    const label = windowLabel(k + 1, texts.length);
    const size = measure(text, label);
    if (size > rowCapBytes) {
      return itemFail(`window ${k + 1} of ${items[0].version} measures ${size} B with label "${label}", over the row cap of ${rowCapBytes} B`);
    }
    return { text, windowIndex: k + 1, windowCount: texts.length, label };
  });
}
