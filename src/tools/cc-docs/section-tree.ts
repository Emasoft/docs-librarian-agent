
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
 * Slice scope: level-2 and level-3 headings. A level-2 heading yields a
 * unit only when its lead carries content — an H2 whose lead is empty
 * contributes NO unit, and its H3 children stand alone (their heading path
 * still names the H2). A level-3 heading yields a unit only under an
 * enclosing level-2 heading. The sectionId derivation is a later increment
 * (see TRDD-WXJTXCAY).
 */

/** One section unit of a documentation page. */
export interface SectionUnit {
  /** The heading path (breadcrumb) of this unit, outermost first. */
  headingPath: string[];
  /** The unit's body text: the content that FOLLOWS its heading, never including its own heading line. */
  body: string;
  /**
   * The unit's byte range in the page text: from the FIRST BYTE of its heading
   * line (including any leading indentation) through the END of its body.
   *
   * `start` is INCLUSIVE and `end` is EXCLUSIVE, so
   * `text.slice(byteRange.start, byteRange.end)` is exactly the heading line
   * plus the body. WHY the end is exclusive and not "the last byte of the
   * body": a unit's body never includes the NEXT heading's heading line, and
   * ending the range at the next heading's FIRST BYTE is what keeps the
   * ranges of consecutive units adjacent (the previous unit's `end` equals the
   * next unit's `start`) without overlapping. A consumer that slices with
   * `end` INCLUSIVE would pick up the next heading's first byte.
   */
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

/**
 * True when the span [bodyStart, bodyEnd) carries CONTENT — that is, at
 * least one non-whitespace character.
 *
 * WHY a whitespace-only span counts as empty: an H2 whose lead is a single
 * blank line between its heading and its first H3 has no content to
 * contribute, and emitting it as a unit would produce a unit with an empty
 * body. Whitespace is not content.
 */
function hasContent(bodyStart: number, bodyEnd: number, text: string): boolean {
  return text.slice(bodyStart, bodyEnd).trim().length > 0;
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
        // No enclosing level-2 heading: an H3 alone carries no unit. Its
        // CONTENT IS NOT SILENTLY DROPPED — it is not an isolated paragraph
        // either (the rules forbid returning those), so it belongs to the
        // page's leading material, which the intro-as-overview step collects.
        // Until that step lands, this text is not returned by any unit; a
        // later step must carry it, and this comment says where.
        continue;
      }
      if (openChild === null) {
        // The first level-3 child of this level-2 heading: the H2 contributes
        // ONLY its lead, which ends where this H3 heading line starts.
        //
        // PROMOTE CHILDREN WHEN THE LEAD IS EMPTY: an H2 whose lead carries no
        // content contributes NO unit at all — an empty-bodied parent is
        // never emitted (it would be a unit with no text, and the rules forbid
        // one). Its H3 children stand on their own, and their heading path
        // still names the H2, so the breadcrumb is not lost.
        if (hasContent(open.bodyStart, line.start, text)) {
          units.push(closeUnit(text, open, line.start));
        }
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
