import { AppError, ErrorType } from "../../types/error.js";
import {
  closesFence,
  findBlockEnd,
  findInlineSpans,
  findTableEnd,
  isHeadingShaped,
  isThematicBreak,
  listItemMarker,
  opensFence,
  scanLines
} from "./markdown-blocks.js";
const DEFAULT_ROW_CAP_BYTES = 12288;
const EXTENDED_ROW_CAP_BYTES = 6144;
const MAX_WINDOW_COUNT = 9999;
function windowLabel(windowIndex, windowCount) {
  return `window ${windowIndex}/${windowCount}`;
}
const SINGLE_WINDOW_LABEL = windowLabel(1, 1);
const WIDEST_LABEL = windowLabel(MAX_WINDOW_COUNT, MAX_WINDOW_COUNT);
function fail(message) {
  throw new AppError({
    type: ErrorType.VALIDATION_ERROR,
    message: `Scoring windows: ${message}`,
    suggestions: ["The unit cannot be scored without cutting an element in its middle; nothing was truncated."]
  });
}
function unitLines(text, start, end) {
  return scanLines(text.slice(start, end)).filter((line) => line.start < end - start).map((line) => ({
    start: line.start + start,
    contentEnd: line.contentEnd + start,
    nextStart: line.nextStart + start,
    content: line.content
  }));
}
function blockAt(lines, i) {
  const fence = opensFence(lines[i].content);
  if (fence !== null) {
    for (let j = i + 1; j < lines.length; j++) {
      if (closesFence(lines[j].content, fence)) {
        return { kind: "fence", last: j };
      }
    }
    return { kind: "fence", last: lines.length - 1 };
  }
  const blockEnd = findBlockEnd(lines, i, { count: 0 });
  if (blockEnd !== null) {
    return { kind: "html", last: blockEnd === "unclosed" ? i : blockEnd };
  }
  const tableEnd = findTableEnd(lines, i);
  return tableEnd === null ? null : { kind: "table", last: tableEnd };
}
function indentOf(content) {
  return content.length - content.trimStart().length;
}
const ATX_HEADING_PATTERN = /^ {0,3}#{1,6}(?:[ \t]|$)/;
function interruptsParagraph(content) {
  return ATX_HEADING_PATTERN.test(content) || isHeadingShaped(content) || isThematicBreak(content) || /^ {0,3}>/.test(content);
}
function walkList(lines, i) {
  const opener = listItemMarker(lines[i].content);
  if (opener === null) {
    return fail(`internal: line ${i} is not a list item start`);
  }
  const itemStarts = [{ line: i, indent: opener.indent }];
  const tables = [];
  const base = opener.indent;
  let contentIndent = opener.contentIndent;
  let last = i;
  let previousBlank = false;
  let previousParagraph = true;
  let j = i + 1;
  while (j < lines.length) {
    const content = lines[j].content;
    if (content.trim() === "") {
      previousBlank = true;
      previousParagraph = false;
      j++;
      continue;
    }
    const indented = indentOf(content) >= contentIndent;
    const marker = isThematicBreak(content) ? null : listItemMarker(content);
    const block = marker === null ? blockAt(lines, j) : null;
    const belongs = marker !== null ? marker.indent >= base : indented || !previousBlank && previousParagraph && block === null && !interruptsParagraph(content);
    if (!belongs) {
      break;
    }
    previousBlank = false;
    if (marker !== null) {
      itemStarts.push({ line: j, indent: marker.indent });
      if (marker.indent === base) {
        contentIndent = marker.contentIndent;
      }
      previousParagraph = true;
      last = j;
      j++;
    } else if (block !== null) {
      if (block.kind === "table") {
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
  return { kind: "list", first: i, last, itemStarts, tables };
}
function segmentScoringBlocks(lines) {
  const blocks = [];
  let paragraph = -1;
  const closeParagraph = (last) => {
    if (paragraph >= 0) {
      blocks.push({ kind: "paragraph", first: paragraph, last, itemStarts: [], tables: [] });
      paragraph = -1;
    }
  };
  let i = 0;
  while (i < lines.length) {
    if (lines[i].content.trim() === "") {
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
class Splitter {
  constructor(text, lines, measure, cap) {
    this.text = text;
    this.lines = lines;
    this.measure = measure;
    this.cap = cap;
  }
  text;
  lines;
  measure;
  cap;
  /** True when prefix + text[start, end) fits the cap measured with the widest label. */
  fits(prefix, start, end) {
    return this.measure(prefix + this.text.slice(start, end), WIDEST_LABEL) <= this.cap;
  }
  tooLarge(what, start, end) {
    const size = this.measure(this.text.slice(start, end), WIDEST_LABEL);
    return fail(
      `${what} at offset ${start} measures ${size} B with label "${WIDEST_LABEL}", over the row cap of ${this.cap} B, and has no split point left`
    );
  }
  /** The pieces of [start, end), cut at the starts of the given line indices (all after the first line). */
  cutAt(cutLines, start, end) {
    const bounds = [start, ...cutLines.map((line) => this.lines[line].start), end];
    return bounds.slice(0, -1).map((from, k) => ({ start: from, end: bounds[k + 1] }));
  }
  /** The index of the first line whose start is at or after `offset` (lines.length when none). */
  lineAt(offset, from) {
    let k = from;
    while (k < this.lines.length && this.lines[k].start < offset) {
      k++;
    }
    return k;
  }
  block(block, start, end) {
    if (this.fits("", start, end)) {
      return [{ kind: "atom", start, end }];
    }
    switch (block.kind) {
      case "fence":
        return this.tooLarge("a fenced code block", start, end);
      case "html":
        return this.tooLarge("an HTML/MDX block", start, end);
      case "table":
        return [this.table(block, start, end)];
      case "list":
        return this.items(block.first, block.last, start, end, block, -1);
      case "paragraph":
        return this.paragraph(block.first, block.last, start, end);
    }
  }
  /** Level 4: a table over the cap, split between rows (the header+delimiter repeat as a prefix). */
  table(block, start, end) {
    const header = block.first;
    const prefix = this.text.slice(this.lines[header].start, this.lines[header + 1].nextStart);
    const rowLines = [];
    for (let k = header + 2; k <= block.last; k++) {
      rowLines.push(k);
    }
    if (rowLines.length === 0) {
      return this.tooLarge("a table header and delimiter row", start, end);
    }
    const bounds = this.cutAt(rowLines, start, end);
    return { kind: "table", start, headerEnd: bounds[0].end, prefix, rows: bounds.slice(1) };
  }
  /**
   * Levels 2 and 2b: lines a..b do not fit; cut at the item starts of the
   * coarsest depth deeper than `outerIndent`, then recurse into each piece
   * that still does not fit. The head (before the first cut) recurses too.
   */
  items(a, b, start, end, list, outerIndent) {
    const inner = list.itemStarts.filter((s) => s.line > a && s.line <= b && s.indent > outerIndent);
    if (inner.length === 0) {
      return this.itemWithTables(a, b, start, end, list);
    }
    const level = Math.min(...inner.map((s) => s.indent));
    const cutLines = inner.filter((s) => s.indent === level).map((s) => s.line);
    const pieces = [];
    const lastLines = [...cutLines.map((line) => line - 1), b];
    this.cutAt(cutLines, start, end).forEach((piece, k) => {
      if (this.fits("", piece.start, piece.end)) {
        pieces.push({ kind: "atom", ...piece });
        return;
      }
      const first = k === 0 ? a : cutLines[k - 1];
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
  itemWithTables(a, b, start, end, list) {
    const lineStart = (line) => line < this.lines.length ? this.lines[line].start : end;
    const oversized = list.tables.filter(
      (t) => t.first > a && t.last <= b && !this.fits("", this.lines[t.first].start, Math.min(lineStart(t.last + 1), end))
    );
    if (oversized.length === 0) {
      return this.tooLarge("a list item (its marker line with its continuation lines)", start, end);
    }
    const pieces = [];
    let from = start;
    for (const t of oversized) {
      const tableStart = this.lines[t.first].start;
      const tableEnd = Math.min(lineStart(t.last + 1), end);
      if (!this.fits("", from, tableStart)) {
        return this.tooLarge("the list item text before a table inside it", from, tableStart);
      }
      pieces.push({ kind: "atom", start: from, end: tableStart });
      pieces.push(this.table({ kind: "table", first: t.first, last: t.last, itemStarts: [], tables: [] }, tableStart, tableEnd));
      from = tableEnd;
    }
    if (from < end) {
      if (!this.fits("", from, end)) {
        return this.tooLarge("the list item text after a table inside it", from, end);
      }
      pieces.push({ kind: "atom", start: from, end });
    }
    return pieces;
  }
  /** Level 3: a paragraph over the cap, cut at line breaks no inline construct spans. */
  paragraph(a, b, start, end) {
    const spans = findInlineSpans(this.lines, a, b);
    const cutLines = [];
    for (let k = a + 1; k <= b; k++) {
      const offset = this.lines[k].start;
      if (!spans.some((span) => span.start < offset && offset < span.end)) {
        cutLines.push(k);
      }
    }
    return this.cutAt(cutLines, start, end).map((piece) => {
      if (this.fits("", piece.start, piece.end)) {
        return { kind: "atom", ...piece };
      }
      const first = this.lineAt(piece.start, a);
      const last = this.lineAt(piece.end, first) - 1;
      if (first >= last) {
        return this.tooLarge("a single paragraph line", piece.start, piece.end);
      }
      const lineStarts = this.lines.slice(first + 1, last + 1).map((line) => line.start);
      const joining = spans.find((s) => lineStarts.some((offset) => s.start < offset && offset < s.end));
      const what = `paragraph lines joined by an inline ${joining?.kind ?? "construct"} spanning lines`;
      return this.tooLarge(what, piece.start, piece.end);
    });
  }
  /** Greedy fill of the pieces into window ranges. */
  pack(pieces) {
    const windows = [];
    let current = null;
    for (const piece of pieces) {
      if (piece.kind === "atom") {
        if (current !== null && this.fits("", current.start, piece.end)) {
          current.end = piece.end;
        } else {
          if (current !== null) {
            windows.push(current);
          }
          current = { start: piece.start, end: piece.end, prefix: "" };
        }
        continue;
      }
      if (current !== null) {
        windows.push(current);
      }
      let table = { start: piece.start, end: piece.headerEnd, prefix: "" };
      for (const row of piece.rows) {
        if (this.fits(table.prefix, table.start, row.end)) {
          table.end = row.end;
          continue;
        }
        if (table.end === piece.headerEnd) {
          return this.tooLarge("a table header, delimiter row and first body row", piece.start, row.end);
        }
        windows.push(table);
        table = { start: row.start, end: row.end, prefix: piece.prefix };
        if (!this.fits(piece.prefix, row.start, row.end)) {
          return fail(
            `a table row at offset ${row.start} with its repeated header prefix measures ${this.measure(piece.prefix + this.text.slice(row.start, row.end), WIDEST_LABEL)} B with label "${WIDEST_LABEL}", over the row cap of ${this.cap} B`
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
function buildScoringWindows(text, range, options) {
  const cap = options.rowCapBytes ?? DEFAULT_ROW_CAP_BYTES;
  if (!Number.isInteger(cap) || cap <= 0) {
    return fail(`rowCapBytes must be a positive integer, got ${cap}`);
  }
  if (!Number.isInteger(range.start) || !Number.isInteger(range.end) || range.start < 0 || range.start > range.end || range.end > text.length) {
    return fail(`invalid unit range ${range.start}..${range.end} for a text of length ${text.length}`);
  }
  const measure = (evidence, label) => {
    const size = options.measureRow(evidence, label);
    if (!Number.isFinite(size) || size < 0) {
      return fail(`measureRow returned ${size}, not a non-negative finite number`);
    }
    return size;
  };
  const whole = text.slice(range.start, range.end);
  if (measure(whole, SINGLE_WINDOW_LABEL) <= cap) {
    return [{ range: { ...range }, prefix: "", text: whole, windowIndex: 1, windowCount: 1, label: SINGLE_WINDOW_LABEL }];
  }
  const lines = unitLines(text, range.start, range.end);
  const blocks = segmentScoringBlocks(lines);
  if (blocks.length === 0) {
    return fail(`the unit at offset ${range.start} holds only blank lines yet exceeds the row cap of ${cap} B`);
  }
  const splitter = new Splitter(text, lines, measure, cap);
  const pieces = blocks.flatMap(
    (block, k) => splitter.block(
      block,
      k === 0 ? range.start : lines[block.first].start,
      k + 1 < blocks.length ? lines[blocks[k + 1].first].start : range.end
    )
  );
  const spans = splitter.pack(pieces);
  if (spans.length > MAX_WINDOW_COUNT) {
    return fail(
      `the unit at offset ${range.start} needs ${spans.length} windows, more than the ${MAX_WINDOW_COUNT} the label template supports`
    );
  }
  return spans.map((span, k) => {
    const label = windowLabel(k + 1, spans.length);
    const evidence = span.prefix + text.slice(span.start, span.end);
    const size = measure(evidence, label);
    if (size > cap) {
      return fail(`window ${k + 1} at offset ${span.start} measures ${size} B with label "${label}", over the cap of ${cap} B`);
    }
    return {
      range: { start: span.start, end: span.end },
      prefix: span.prefix,
      text: evidence,
      windowIndex: k + 1,
      windowCount: spans.length,
      label
    };
  });
}
function itemFail(message) {
  throw new AppError({ type: ErrorType.UNKNOWN, message: `Extended changelog item windows: ${message} (internal invariant).` });
}
function itemWindowText(item) {
  return (item.topic === null ? "" : `${item.topic}
`) + item.line;
}
function buildItemWindows(items, measure, rowCapBytes) {
  if (!Number.isInteger(rowCapBytes) || rowCapBytes <= 0) {
    return itemFail(`rowCapBytes must be a positive integer, got ${rowCapBytes}`);
  }
  const texts = [];
  let current = "";
  for (const item of items) {
    const itemText = itemWindowText(item);
    const joined = current === "" ? itemText : `${current}
${itemText}`;
    if (measure(joined, WIDEST_LABEL) <= rowCapBytes) {
      current = joined;
      continue;
    }
    const alone = measure(itemText, WIDEST_LABEL);
    if (alone > rowCapBytes) {
      return itemFail(`an item of ${item.version} measures ${alone} B with label "${WIDEST_LABEL}", over the row cap of ${rowCapBytes} B`);
    }
    texts.push(current);
    current = itemText;
  }
  if (current !== "") {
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
export {
  DEFAULT_ROW_CAP_BYTES,
  EXTENDED_ROW_CAP_BYTES,
  MAX_WINDOW_COUNT,
  buildItemWindows,
  buildScoringWindows,
  itemWindowText,
  segmentScoringBlocks,
  windowLabel
};
