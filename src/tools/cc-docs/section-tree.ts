
/**
 * TRDD-WXJTXCAY increment 5 slice 2 — section tree.
 *
 * Splits a Claude Code documentation page into its sections:
 * - an ATX level-2 heading (a line starting with "## ", up to 3 leading
 *   spaces of indentation allowed) opens a level-2 unit;
 * - an ATX level-3 heading (a line starting with "### ", up to 3 leading
 *   spaces) opens a level-3 unit nested under the enclosing level-2 heading;
 * - a level-2 heading with NO level-3 child is ONE WHOLE LEAF: its body runs
 *   to the next level-2 heading or the end of the text;
 * - a level-2 heading WITH level-3 children contributes ONLY ITS LEAD: a unit
 *   whose body is the level-2 body up to the first level-3 heading line;
 * - each level-3 heading is ONE WHOLE LEAF: its body runs to the next level-3
 *   heading, the next level-2 heading, or the end of the text — whichever comes
 *   first, so the content after the LAST level-3 child belongs to that child;
 * - a unit body NEVER includes its own heading line, nor the heading line of
 *   the next heading;
 * - the byte range runs from the FIRST BYTE of the heading line (indentation
 *   included) through the END of the body.
 *
 * Offsets are indices into the page text exactly as it was passed in, so a
 * caller can slice the very same string; documentation pages are ASCII, where
 * an index is also a byte offset.
 *
 * Slice scope: level-2 and level-3 headings. A level-2 heading ALWAYS
 * yields a unit, even one whose lead body is empty, and a level-3 heading
 * yields a unit only under an enclosing level-2 heading. The "promote the
 * children when the lead is empty" refinement and the sectionId derivation
 * are later increments (see TRDD-WXJTXCAY).
 */

/** One section unit of a documentation page. */
export interface SectionUnit {
  /** The heading path (breadcrumb) of this unit, outermost first. */
  headingPath: string[];
  /** The unit's body text: the content that FOLLOWS its heading, never including its own heading line. */
  body: string;
  /** The unit's byte range in the page text: from the FIRST BYTE of its heading line (including any leading indentation) through the END of its body. */
  byteRange: { start: number; end: number };
  /** The heading level: 2 for a level-2 unit, 3 for a level-3 unit. */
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

/** An ATX level-3 heading: "### " at the start of the line, up to 3 leading spaces. */
const H3_PATTERN = /^ {0,3}### (.*)$/;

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
  /** Whether a level-3 child has already been seen under this level-2 heading. */
  hasH3Child: boolean;
}

/** The heading state of the level-3 unit currently open, if any. */
interface OpenChildUnit {
  /** Offset of the first byte of the heading line (indentation included). */
  start: number;
  /** The heading text after "### ", trimmed. */
  headingText: string;
  /** Offset where the body starts — just past the heading line's terminator. */
  bodyStart: number;
  /** The heading text of the enclosing level-2 heading. */
  parentHeadingText: string;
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

/** Close the open level-3 unit at the given body end offset. */
function closeChildUnit(text: string, open: OpenChildUnit, bodyEnd: number): SectionUnit {
  return {
    headingPath: [open.parentHeadingText, open.headingText],
    body: text.slice(open.bodyStart, bodyEnd),
    byteRange: { start: open.start, end: bodyEnd },
    level: 3,
  };
}

/**
 * Build the section tree of a page, in document order: a level-2 unit for
 * every level-2 heading, followed by the level-3 units nested under it.
 *
 * The heading path of a level-2 unit is just its own heading text; the
 * heading path of a level-3 unit is the enclosing level-2 heading text
 * followed by its own.
 */
export function buildSectionTree(text: string): SectionUnit[] {
  const lines = scanLines(text);
  const units: SectionUnit[] = [];
  let open: OpenUnit | null = null;
  let openChild: OpenChildUnit | null = null;

  for (const line of lines) {
    // H3 is tested BEFORE H2: the H2 pattern would otherwise match the first
    // two hashes of a level-3 heading line.
    const h3 = H3_PATTERN.exec(line.content);
    if (h3 !== null) {
      if (open === null) {
        // No enclosing level-2 heading: an H3 alone carries no unit.
        continue;
      }
      if (openChild === null) {
        // The first level-3 child of this level-2 heading: the H2 contributes
        // ONLY its lead, which ends where this H3 heading line starts.
        units.push(closeUnit(text, open, line.start));
        open.hasH3Child = true;
      } else {
        units.push(closeChildUnit(text, openChild, line.start));
      }
      openChild = {
        start: line.start,
        headingText: h3[1].trim(),
        bodyStart: line.nextStart,
        parentHeadingText: open.headingText,
      };
      continue;
    }

    const h2 = H2_PATTERN.exec(line.content);
    if (h2 === null) {
      continue;
    }
    if (openChild !== null) {
      // The level-3 child runs up to this level-2 heading line.
      units.push(closeChildUnit(text, openChild, line.start));
      openChild = null;
    }
    if (open !== null && !open.hasH3Child) {
      // A level-2 heading with no level-3 child is ONE WHOLE LEAF: its body
      // runs up to this heading line.
      units.push(closeUnit(text, open, line.start));
    }
    open = {
      start: line.start,
      headingText: h2[1].trim(),
      bodyStart: line.nextStart,
      hasH3Child: false,
    };
  }
  if (openChild !== null) {
    // The last level-3 child runs to the end of the text.
    units.push(closeChildUnit(text, openChild, text.length));
  }
  if (open !== null && !open.hasH3Child) {
    units.push(closeUnit(text, open, text.length));
  }
  return units;
}
