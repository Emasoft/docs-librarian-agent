
/**
 * TRDD-WXJTXCAY increment 5 slice 2 — section tree.
 *
 * Splits a Claude Code documentation page into its top-level sections:
 * - an ATX level-2 heading (a line starting with "## ", up to 3 leading
 *   spaces of indentation allowed) opens ONE unit;
 * - the unit body is everything that FOLLOWS the heading line, up to the next
 *   level-2 heading line or the end of the text — never the heading line
 *   itself;
 * - the byte range runs from the FIRST BYTE of the heading line (indentation
 *   included) through the END of the body.
 *
 * Offsets are indices into the page text exactly as it was passed in, so a
 * caller can slice the very same string; documentation pages are ASCII, where
 * an index is also a byte offset.
 *
 * Slice scope: level-2 headings only, and EVERY level-2 heading yields a
 * unit, even one whose body is empty. Deeper levels and the empty-body
 * refinement are later increments (see TRDD-WXJTXCAY).
 */

/** One section unit of a documentation page. */
export interface SectionUnit {
  /** The heading path (breadcrumb) of this unit, outermost first. */
  headingPath: string[];
  /** The unit's body text: the content that FOLLOWS its heading, never including its own heading line. */
  body: string;
  /** The unit's byte range in the page text: from the FIRST BYTE of its heading line (including any leading indentation) through the END of its body. */
  byteRange: { start: number; end: number };
  /** The heading level (2 for an H2). */
  level: number;
}

/** One line of the page text, with the offsets the unit ranges are built from. */
interface TextLine {
  /** Index of the first character of the line. */
  start: number;
  /** Index just past the last character of the line, before its terminator. */
  contentEnd: number;
  /** Index just past the line terminator — the start of the next line. */
  nextStart: number;
  /** The line content, without its terminator. */
  content: string;
}

/** An ATX level-2 heading: "## " at the start of the line, up to 3 leading spaces. */
const H2_PATTERN = /^ {0,3}## (.*)$/;

/**
 * Split the text into lines, tracking the offsets of every line.
 *
 * A line ends at a CR, an LF, or a CRLF; the terminator is not part of the
 * line content.
 */
function scanLines(text: string): TextLine[] {
  const lines: TextLine[] = [];
  let start = 0;
  while (start <= text.length) {
    let contentEnd = start;
    while (contentEnd < text.length && text[contentEnd] !== '\n' && text[contentEnd] !== '\r') {
      contentEnd++;
    }
    let nextStart = contentEnd;
    if (nextStart < text.length && text[nextStart] === '\r') {
      nextStart++;
    }
    if (nextStart < text.length && text[nextStart] === '\n') {
      nextStart++;
    }
    lines.push({ start, contentEnd, nextStart, content: text.slice(start, contentEnd) });
    if (nextStart === start) {
      break;
    }
    start = nextStart;
  }
  return lines;
}

/** The heading state of the unit currently open, if any. */
interface OpenUnit {
  /** Offset of the first byte of the heading line (indentation included). */
  start: number;
  /** The heading text after "## ", trimmed. */
  headingText: string;
  /** Offset where the body starts — just past the heading line's terminator. */
  bodyStart: number;
}

/** Close the open unit at the given body end offset. */
function closeUnit(text: string, open: OpenUnit, bodyEnd: number): SectionUnit {
  return {
    headingPath: [open.headingText],
    body: text.slice(open.bodyStart, bodyEnd),
    byteRange: { start: open.start, end: bodyEnd },
    level: 2,
  };
}

/**
 * Build the section tree of a page: one unit per level-2 heading, in
 * document order.
 *
 * The heading path of a level-2 unit is just its own heading text; deeper
 * levels come in a later increment.
 */
export function buildSectionTree(text: string): SectionUnit[] {
  const lines = scanLines(text);
  const units: SectionUnit[] = [];
  let open: OpenUnit | null = null;

  for (const line of lines) {
    const match = H2_PATTERN.exec(line.content);
    if (match === null) {
      continue;
    }
    if (open !== null) {
      units.push(closeUnit(text, open, line.start));
    }
    open = { start: line.start, headingText: match[1].trim(), bodyStart: line.nextStart };
  }
  if (open !== null) {
    units.push(closeUnit(text, open, text.length));
  }
  return units;
}
