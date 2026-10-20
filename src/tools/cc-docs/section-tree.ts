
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
 * enclosing level-2 heading.
 *
 * A CONSEQUENCE OF THE PROMOTION RULE A CONSUMER MUST KNOW: a promoted
 * child reports `level` 3 while NO level-2 unit for its parent exists in
 * the array, so walking `level` to rebuild the hierarchy finds an orphan.
 * The hierarchy is carried by `headingPath`, which still names the parent —
 * `level` is the heading's own depth, not the tree's shape.
 *
 * HEADINGS ARE RECOGNISED OUTSIDE FENCES ONLY: a `#` line inside a
 * backtick or tilde fence is CONTENT, not a heading. A closing fence may be
 * LONGER than the one that opened the block (the threshold is AT LEAST AS
 * LONG), and a shorter run of the same character is content, not a closer.
 *
 * THE FENCES THIS MODULE RECOGNISES, AND WHY THAT IS ENOUGH FOR THE
 * HEADINGS IT RECOGNISES: a fence is recognised at column 0-3, and a heading
 * is recognised at column 0-3 — THE SAME LIMIT. So a heading inside a fence
 * the module does not recognise (a fence indented 4+ inside a list item, or
 * one behind a blockquote marker) is ALSO not heading-shaped, and is
 * therefore not recognised as a heading either. MEASURED, not assumed: a
 * blockquote fence, a 4-space-indented fence, a fence indented 2 with an
 * unindented heading inside it, and a fence at column 0 with a 4-space
 * heading inside it all yield the same correct units.
 *
 * AN UNCLOSED FENCE SWALLOWS THE REST OF THE DOCUMENT, which is CommonMark's
 * rule, and it is worth stating because it is silent: a single unrecognised
 * closer costs the page its whole lower half as units.
 *
 * The sectionId derivation is a later increment (see TRDD-WXJTXCAY).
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
   *
   * THE ONE GAP IN THAT ADJACENCY, STATED: a level-2 heading whose lead is
   * EMPTY contributes no unit at all (see the promotion rule below), so its
   * heading line and its empty lead are covered by NO unit's range — the
   * first promoted child starts at the level-3 heading. A consumer mapping
   * units back onto the page will find that gap; the parent's heading TEXT
   * is not lost, it survives in the promoted children's `headingPath`.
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

/**
 * The fence state at a point in the document.
 *
 * `marker` is the fence's opening marker (``` or ~~~), and its LENGTH IS THE
 * length in characters, so a closing fence may be LONGER than the opener.
 * MARKER'S LENGTH, so a closing fence may be LONGER than the opener.
 */
interface FenceState {
  /** The opening fence's marker text, e.g. "```". */
  marker: string;
  /** True when the fence was opened with a tilde. */
  tilde: boolean;
}

/** A line that opens or closes a fenced code block. */
const FENCE_PATTERN = /^ {0,3}(`{3,}|~{3,})(.*)$/;

/**
 * True when the line CLOSES the open fence: it is a fence of the same kind
 * (backtick or tilde) whose run is AT LEAST AS LONG as the opener's (a
 * longer closing run is allowed, a shorter one is content), and it carries
 * nothing but whitespace after the marker.
 *
 * WHY the length rule: CommonMark lets a closing fence be LONGER than the
 * one that opened the block, and a shorter run of the same character is
 * CONTENT, not a closer. WHY the "nothing but whitespace" rule: a line
 * like "```js" inside a fenced block is content (it does not close it),
 * and treating it as a closer would end the block early and make the
 * headings after it be mis-read as headings.
 */
function closesFence(line: string, fence: FenceState): boolean {
  const match = FENCE_PATTERN.exec(line);
  if (match === null) {
    return false;
  }
  const marker = match[1];
  const rest = match[2];
  if (rest.trim().length > 0) {
    return false;
  }
  // The closing run must be AT LEAST AS LONG as the opener's: a shorter run
  // of the same character is CONTENT, not a closer.
  if (marker.length < fence.marker.length) {
    return false;
  }
  if (fence.tilde) {
    return marker.startsWith('~~~');
  }
  return marker.startsWith('```');
}

/**
 * The opening fence's marker text for a line that opens a fence, or null if
 * the line does not open one.
 *
 * A BACKTICK fence's info string may not contain a backtick; a tilde
 * fence's may. The backtick restriction matters because "``` `code` ```"
 * style content must not be mistaken for a fence.
 */
function opensFence(line: string): FenceState | null {
  const match = FENCE_PATTERN.exec(line);
  if (match === null) {
    return null;
  }
  const marker = match[1];
  const info = match[2];
  const tilde = marker.startsWith('~~~');
  if (!tilde && info.includes('`')) {
    return null;
  }
  return { marker, tilde };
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
 * True when the span [bodyStart, bodyEnd) holds any non-whitespace text.
 *
 * THE RULE THIS ENFORCES, STATED EXPLICITLY: a lead that holds ANY
 * non-whitespace text counts as content, and only a lead that is entirely
 * whitespace is empty. So a lead holding only a Markdown construct — a `---`
 * separator, an image, a link reference definition — COUNTS AS CONTENT and
 * the H2 keeps its unit, whose body is then that construct. That is a
 * RECORDED LIMITATION, not an oversight, and it is OPEN: deciding whether a
 * span holds PROSE rather than syntax needs a Markdown-aware notion of
 * content, which is a rule decision this slice has NOT made. A later step
 * may raise the predicate to the prose level — and IF IT DOES, THE EMPTINESS
 * RULE CHANGES, so this text must be changed with it. The shape is
 * common in the corpus's MDX pages (a `---` between a section heading and
 * its first subheading), so the limitation is real and is stated here
 * rather than left to a caller to discover.
 *
 * WHY the name says what it checks: this predicate answers "is there
 * non-whitespace text here", NOT "does this lead have anything to say" — a
 * caller needing the latter must not infer it from this one.
 */
function hasNonWhitespaceText(bodyStart: number, bodyEnd: number, text: string): boolean {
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
  let fence: FenceState | null = null;

  for (const line of lines) {
    // FENCE STATE COMES FIRST: a heading line inside a fenced code block is
    // CONTENT, not a heading. Recognising it would open a unit and split the
    // real unit above it — and the corpus's pages are MDX, which uses fenced
    // code blocks liberally.
    if (fence !== null) {
      if (closesFence(line.content, fence)) {
        fence = null;
      }
      continue;
    }
    const opened = opensFence(line.content);
    if (opened !== null) {
      fence = opened;
      continue;
    }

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
        if (hasNonWhitespaceText(open.bodyStart, line.start, text)) {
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
