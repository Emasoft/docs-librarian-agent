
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
 *   the next heading; EXCEPT that for a RAW heading the body begins
 *   immediately after the closing tag, which may be on the heading's last
 *   line, so it can start with the rest of that line or with a newline;
 * - the byte range runs from the FIRST BYTE of the heading line (indentation
 *   included), or of its captured anchor line (see ANCHORS below), through
 *   the END of the body.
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
 * FENCES ARE RECOGNISED AT ANY INDENTATION (the MDX rule): the pages are
 * MDX-derived, `micromark-extension-mdx-md@2.0.0` disables `codeIndented`, and
 * micromark then recognises a fence opener, and its closer, after a line
 * prefix of unlimited width (citations at FENCE_PATTERN). So fence recognition
 * is a SUPERSET of every heading, block and anchor rule; therefore no heading-shaped
 * line can sit inside an unrecognised fence EXCEPT in the list-marker shape
 * named under STILL NOT RECOGNISED below. The former residual case (a
 * fence indented 4+ in a list item, with its content at column 0-3) is fixed
 * by increment 5c.
 *
 * THE HEADING, BLOCK AND ANCHOR PATTERNS KEEP `^ {0,3}`. That is a deliberate
 * DIVERGENCE from MDX: micromark `heading-atx.js` has no indent limit, so
 * `    ## x` is a heading in MDX. Indented headings are measured absent on the
 * 2026-10-22 download and are not recognised here; revisit if they appear.
 *
 * THE WIDENED CLOSER ALSO DIFFERS FROM COMMONMARK: inside a column-0 fence, an
 * indented run of the same kind and at least the same length now CLOSES it
 * (the MDX rule). Measured 0 occurrences on the 2026-10-21 cache (not
 * re-measured on the 2026-10-22 download).
 *
 * STILL NOT RECOGNISED: a fence behind a `>` blockquote marker (66 such lines
 * on the 2026-10-22 download; those lines are matched neither as fences nor
 * as headings), and a fence on the same line as a list marker (`1. ```bash`;
 * 0 such lines on the 2026-10-22 download). A heading-shaped line inside that
 * list-marker fence would be recognised as a heading: a recognition defect
 * left for a later increment. A fence left open at the end of the text
 * swallows every later heading, where MDX would close a list-item fence at
 * the end of its container. This is counted by `unclosedFences`.
 *
 * THE HEADING / BLOCK / ANCHOR LIMITS COINCIDE TODAY, AND NOTHING IN THE CODE
 * RELATES THEM: the ATX heading patterns' `^ {0,3}` and the HTML block /
 * raw-heading / anchor patterns' `^ {0,3}` (a THIRD GROUP of independent
 * `^ {0,3}` constants: RAW_HEADING_PATTERN, TYPE1_PATTERN,
 * GENERIC_OPENER_PATTERN, ANCHOR_PATTERN and ANCHOR_CLOSER_PATTERN) are
 * independent constants that happen to share a limit; the fence pattern no
 * longer shares it. A change to ANY of them MUST re-check the others. THE
 * CONCRETE FUTURE RISK: a later step that widens the heading patterns (the
 * card asks for "indented ATX H2/H3" recognition) would silently break the
 * coupling this header relies on, and NO TEST WOULD FAIL.
 *
 * INC 5b — BLOCK ATOMICITY (USER DECISION 3: split at the beginning or the
 * end of HTML/MDX elements, never in the middle). A block is recognised on a
 * line OUTSIDE fences whose first non-space character is `<`, at indent 0-3:
 * - type 1 `<script|pre|style|textarea` ends at the first line holding its
 *   closing tag; type 2 `<!--` at `-->`; `<?` at `?>`; `<![CDATA[` at `]]>`;
 *   `<!` + letter at `>`;
 * - types 6/7 (any other tag: HTML, `<details>`, MDX/JSX components) are
 *   BALANCED: the block ends where the nesting depth of that tag name returns
 *   to 0. Blank lines do NOT end it (MDX semantics). A tag whose opening tag
 *   ends in `/>` is self-closing, not an open. The opening tag extends to the
 *   first `>` outside quotes and `{...}` braces and may span lines; THAT SCAN
 *   IS BOUNDED: it never crosses a blank line, a fence opener or a
 *   heading-shaped line (an unterminated quote would otherwise swallow real
 *   headings with the fail-safe never firing);
 * - opener recognition needs the follow character (space, `>`, `/` or end of
 *   line) after `<name`, so autolinks (`<https://x>`) and `<- back` are not
 *   blocks; void elements are one-line blocks;
 * - every terminator/closer search is FENCE-AWARE: closers inside a fenced
 *   region are ignored, so an unclosed `<details>` cannot take the `</details>`
 *   of a later fenced example and swallow the headings between. This replaces
 *   the former known limit (a fence inside a block containing the tag name);
 * - inline code spans are masked (per line, length-preserving) before
 *   balanced-tag counting, so prose that names `<name>` or `</name>` in
 *   backticks neither opens nor closes the block; multi-line code spans are
 *   not masked;
 * - FAIL-SAFE: a block with no terminator before EOF is ONLY its opener line
 *   (`unclosedHtmlBlocks` counts it) and scanning resumes on the next line;
 *   it never swallows the page;
 * - inside a block nothing is a fence boundary, heading or anchor; a
 *   heading-shaped line there is content and counts in
 *   `headingLinesInsideBlocks` (never when it sits inside a fence).
 * OUT OF SCOPE: inline-element atomicity (an element mid-paragraph) belongs
 * to inc 7; container awareness and `{#id}` anchors are not handled.
 *
 * RAW HEADINGS: a `<h2>`/`<h3>` element (case-insensitive, indent 0-3,
 * follow character space/`>`/end of line) at a line start is a heading,
 * checked BEFORE the block rule; it may span lines up to its closing tag.
 * No closing tag before EOF -> ordinary content (`unclosedRawHeadings`).
 * THE HEADING TEXT NORMALISATION IS AN INPUT TO THE SLUG (section-id.ts): all
 * tags removed, entities left as-is, every whitespace run collapsed to one
 * space, trimmed — so ids are stable under how the author wrapped the tag.
 * Text after the closing tag on the same line belongs to the body.
 * ATX heading text is NOT tag-stripped while raw heading text is, so
 * `## A <code>x</code>` and `<h2>A <code>x</code></h2>` yield different
 * sectionIds; aligning them is out of scope for 5b; direct read (inc 6) accepts
 * the ids as given and search does not emit them until inc 8, so the ATX/raw
 * alignment must be settled BEFORE inc 8 emits sectionIds (ids are public API once emitted).
 * `<h1>` and `<h4>`-`<h6>` are ordinary blocks, never boundaries.
 *
 * ANCHORS: an `<a id="X">` / `<a name="X">` alone on a line (single-line
 * opening tag only; optional same-line or next-line `</a>`), separated from
 * the next heading by blank lines only, is captured as `anchor` and the
 * unit's byte range STARTS AT THE ANCHOR LINE (a deliberate amendment of the
 * "heading line + body" range convention). An anchor not followed by a
 * heading stays content; an anchor before an H3 with no enclosing H2 is
 * discarded. The anchor is not the sectionId.
 *
 * AN UNCLOSED FENCE SWALLOWS THE REST OF THE DOCUMENT, which is CommonMark's
 * rule, and it is worth stating because it is silent: a single unrecognised
 * closer costs the page its whole lower half as units — the TEXT is not lost,
 * it is preserved in the last unit's body; only the UNITS are lost.
 *
 * THE sectionId DERIVATION IS NOT IN THIS MODULE: it lives in
 * src/tools/cc-docs/section-id.ts, whose HEADER COMMENT carries the format's
 * rule — the authoritative statement of the format is in
 * design/tasks/WXJTXCAY-inc5-slice2-work-order.md, section "THE sectionId —
 * THE FORMAT IS DECIDED". This module stays a pure function of the page
 * TEXT: the derivation needs the page's corpus-relative path, which is not
 * derivable from the text, and the per-page occurrence ordinal, which the
 * derivation owns. So the tree does NOT attach a sectionId to a unit, and
 * this module does not know the corpus root.
 */

/** One section unit of a documentation page. */
export interface SectionUnit {
  /** The heading path (breadcrumb) of this unit, outermost first. */
  headingPath: string[];
  /**
   * The unit's body text: the content that FOLLOWS its heading, never including its own heading line.
   * For a RAW heading the body begins immediately after the closing tag, which
   * may be on the heading's last line, so it can start with the rest of that
   * line or with a newline.
   */
  body: string;
  /**
   * The unit's byte range in the page text: from the FIRST BYTE of its
   * captured anchor line (when an anchor was captured; see `anchor`), else of
   * its heading line (including any leading indentation), through the END of
   * its body. A slice of the range may therefore START WITH AN ANCHOR LINE
   * plus blank lines, NOT the heading: a consumer must not assume the first
   * line of a range is the heading line.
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
  /**
   * The value of the `<a id>` / `<a name>` anchor captured directly above this
   * unit's heading (separated from it by blank lines only), absent when none.
   * It is NOT the sectionId. A unit with an anchor has its byteRange START AT
   * THE ANCHOR LINE.
   */
  anchor?: string;
}

/** Diagnostic counters filled by buildSectionTree when the caller passes an object. */
export interface SectionTreeDiagnostics {
  rawHeadings: number;
  anchors: number;
  unclosedHtmlBlocks: number;
  unclosedRawHeadings: number;
  headingLinesInsideBlocks: number;
  /** Nested `<name` occurrences skipped (no bounded tag extent) inside blocks whose end was used: a possible mid-element mispairing. */
  skippedNestedOpeners: number;
  /** Fences opened with 4 or more leading whitespace characters (a tab counts as one character, not as a tab stop; 0 tabs measured on the 2026-10-21 cache). Counted only by the fence-opening branch of buildSectionTree itself; fences consumed inside an HTML block are not counted. */
  fencesOpenedAtIndent4Plus: number;
  /** 1 when a fence opened by buildSectionTree's main loop is still open at the end of the text: it swallowed every later line. MDX would close a fence opened inside a list item at the end of that container; this module has no container tracking, so it adopts MDX's any-indent opener but not its container-end close. A fence left open inside an HTML block makes that block unclosed (unclosedHtmlBlocks); the fail-safe then hands the lines back to the main loop, which opens the same fence, so it is counted here TOO (measured, pinned by test 5c-6). The value is a per-page 0/1 flag, so a corpus sum counts pages. */
  unclosedFences: number;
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

/**
 * A line that opens or closes a fenced code block, at ANY indentation.
 *
 * WHY any indentation: the pages are MDX-derived (Mintlify `theme={null}` fence
 * info strings, JSX attributes). `micromark-extension-mdx-md@2.0.0` disables
 * `codeIndented`; `micromark@4.0.2` `lib/initialize/flow.js` then consumes the
 * line prefix with no limit before trying the fenced-code construct, so an
 * OPENER is recognised at any indentation (`micromark-factory-space@2.0.1`:
 * with no max, the limit is `Number.POSITIVE_INFINITY`).
 * `micromark-core-commonmark@2.0.3` `lib/code-fenced.js` passes an undefined
 * (unlimited) prefix for the CLOSER when `codeIndented` is disabled. The parser
 * pipeline Mintlify uses is ASSUMED, not proven.
 */
const FENCE_PATTERN = /^[ \t]*(`{3,}|~{3,})(.*)$/;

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
  /** Offset where the unit starts: the captured anchor line, else the heading line (indentation included). */
  start: number;
  /** The heading text after "## ", trimmed. */
  headingText: string;
  /** Offset where the body starts — just past the heading line's terminator. */
  bodyStart: number;
  /** Whether a level-3 child has already been seen under this level-2 heading. */
  hasH3Child: boolean;
  /** The captured preceding anchor value, if any. */
  anchor: string | undefined;
}

/** The heading state of the level-3 unit currently open, if any. */
interface OpenChildUnit {
  /** Offset where the unit starts: the captured anchor line, else the heading line (indentation included). */
  start: number;
  /** The heading text after "### ", trimmed. */
  headingText: string;
  /** Offset where the body starts — just past the heading line's terminator. */
  bodyStart: number;
  /** The heading text of the enclosing level-2 heading. */
  parentHeadingText: string;
  /** The captured preceding anchor value, if any. */
  anchor: string | undefined;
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
    ...(open.anchor === undefined ? {} : { anchor: open.anchor }),
  };
}

/** Close the open level-3 unit at the given body end offset. */
function closeChildUnit(text: string, open: OpenChildUnit, bodyEnd: number): SectionUnit {
  return {
    headingPath: [open.parentHeadingText, open.headingText],
    body: text.slice(open.bodyStart, bodyEnd),
    byteRange: { start: open.start, end: bodyEnd },
    level: 3,
    ...(open.anchor === undefined ? {} : { anchor: open.anchor }),
  };
}

/**
 * A raw `<h2` / `<h3` element opener at indent 0-3 (one of the third GROUP of independent
 * `^ {0,3}` constants, with the ATX patterns and the block patterns
 * below — see the coupling paragraph in the header comment). The follow
 * character rule keeps `<h20>` and `<h2x>` out.
 */
const RAW_HEADING_PATTERN = /^ {0,3}<h([23])(?=[\s>]|$)/i;

/** HTML block type 1: script, pre, style, textarea. */
const TYPE1_PATTERN = /^ {0,3}<(script|pre|style|textarea)(?=[\s>]|$)/i;

/** HTML block types 6/7: any other opening tag (HTML, `<details>`, MDX/JSX components). */
const GENERIC_OPENER_PATTERN = /^ {0,3}<([A-Za-z][A-Za-z0-9-]*)(?=[\s>/]|$)/;

/** Void elements have no closer: a line opened by one is a one-line block. */
const VOID_ELEMENTS = new Set([
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr',
]);

/** An `<a id="X">` / `<a name="X">` element alone on its line (single-line opening tag), optionally with its `</a>`. */
const ANCHOR_PATTERN =
  /^ {0,3}<a\s(?:[^>]*\s)?(?:id|name)\s*=\s*(?:"([^"]*)"|'([^']*)')[^>]*>(?:\s*<\/a\s*>)?\s*$/i;

/** A `</a>` alone on its line (follows an anchor opener on the previous line). */
const ANCHOR_CLOSER_PATTERN = /^ {0,3}<\/a\s*>\s*$/i;

/** True for an ATX level-2/3 heading line or a raw `<h2`/`<h3` opener line. */
function isHeadingShaped(content: string): boolean {
  return H2_PATTERN.test(content) || H3_PATTERN.test(content) || RAW_HEADING_PATTERN.test(content);
}

/** A heading as the unit logic consumes it, whether ATX or raw. */
interface Heading {
  level: 2 | 3;
  text: string;
  /** First byte of the heading line (indentation included). */
  lineStart: number;
  /** Offset just past the heading's last line terminator. */
  bodyStart: number;
}

/**
 * Detect a raw `<h2>`/`<h3>` heading at line `i`.
 *
 * Returns the heading and its last line index, 'unclosed' when the closing
 * tag never appears before EOF (the line is then ordinary content), or null
 * when the line is not a raw heading candidate. The heading TEXT is part of
 * the sectionId contract (it feeds the slug): all tags removed, entities left
 * as-is, every whitespace run (newlines included) collapsed to one space,
 * trimmed — so a multi-line `<h2>` and its single-line equivalent get the
 * same id regardless of how the author wrapped it.
 */
function detectRawHeading(
  text: string,
  lines: TextLine[],
  i: number,
): { heading: Heading; end: number } | 'unclosed' | null {
  const match = RAW_HEADING_PATTERN.exec(lines[i].content);
  if (match === null) {
    return null;
  }
  const level = match[1] === '2' ? 2 : 3;
  const closer = new RegExp(`</h${level}\\s*>`, 'i');
  const tagStart = lines[i].start + match[0].length - 3;
  for (let k = i; k < lines.length; k++) {
    // BOUNDED like the opening-tag extent (ADDENDUM 4): an unclosed <h2> must
    // not pair with a far </h2> and turn every real heading in between into
    // heading text, silently. A legitimate multi-line <h2> holds none of these.
    if (
      k > i &&
      (lines[k].content.trim() === '' || isHeadingShaped(lines[k].content) || opensFence(lines[k].content) !== null)
    ) {
      return 'unclosed';
    }
    const from = k === i ? match[0].length : 0;
    const found = closer.exec(lines[k].content.slice(from));
    if (found === null) {
      continue;
    }
    const raw = text.slice(tagStart, lines[k].start + from + found.index);
    const openEnd = raw.indexOf('>');
    if (openEnd === -1) {
      return 'unclosed';
    }
    const headingText = raw
      .slice(openEnd + 1)
      .replace(/<[^>]*>/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    return {
      // WHY not lines[k].nextStart: text after the closing tag on the same
      // line (`<h2>T</h2> trailing`) is inside the byte range and must belong
      // to the body, not vanish from body-based scoring.
      heading: {
        level,
        text: headingText,
        lineStart: lines[i].start,
        bodyStart: lines[k].start + from + found.index + found[0].length,
      },
      end: k,
    };
  }
  return 'unclosed';
}

/**
 * Find the end of the opening tag that starts at (`startLine`, `startCol`):
 * the FIRST `>` outside quotes and outside `{...}` braces; it may be on a
 * later line. `selfClosing` is true when that `>` is preceded by `/`.
 *
 * THE SCAN IS BOUNDED: it never crosses a blank line, a fence opener or a
 * heading-shaped line (ATX or raw). WHY: an unterminated quote in an opening
 * tag would otherwise run to a later prose apostrophe and `>`, silently
 * swallowing real headings with the fail-safe never firing. Real multi-line
 * JSX tags contain none of these. Returns null when no end exists in bounds.
 */
function findTagExtent(
  lines: TextLine[],
  startLine: number,
  startCol: number,
): { line: number; col: number; selfClosing: boolean } | null {
  let quote: string | null = null;
  let braces = 0;
  for (let j = startLine; j < lines.length; j++) {
    const content = lines[j].content;
    if (
      j > startLine &&
      (content.trim() === '' || opensFence(content) !== null || isHeadingShaped(content))
    ) {
      return null;
    }
    for (let c = j === startLine ? startCol + 1 : 0; c < content.length; c++) {
      const ch = content[c];
      if (quote !== null) {
        if (ch === quote) {
          quote = null;
        }
        continue;
      }
      if (braces > 0) {
        if (ch === '{') {
          braces++;
        } else if (ch === '}') {
          braces--;
        }
        continue;
      }
      if (ch === '"' || ch === "'") {
        quote = ch;
      } else if (ch === '{') {
        braces = 1;
      } else if (ch === '>') {
        return { line: j, col: c + 1, selfClosing: content[c - 1] === '/' };
      }
    }
  }
  return null;
}

/**
 * Replace every inline code span of one line with spaces (same length, so
 * columns stay valid). A span is a backtick run of length N closed by the
 * next backtick run of exactly length N on the SAME line; an unmatched run is
 * not a span. Multi-line code spans are not masked.
 */
function maskInlineCode(content: string): string {
  const runs = [...content.matchAll(/`+/g)];
  let masked = content;
  for (let a = 0; a < runs.length; a++) {
    const open = runs[a];
    const close = runs.slice(a + 1).find((run) => run[0].length === open[0].length);
    if (close === undefined) {
      continue;
    }
    const from = open.index;
    const to = close.index + close[0].length;
    masked = masked.slice(0, from) + ' '.repeat(to - from) + masked.slice(to);
    a = runs.indexOf(close);
  }
  return masked;
}

/**
 * First line index at or after `i` whose text (the opener line is cut at
 * `from`) satisfies `isTerminated`, skipping every fenced region after the
 * opener line. WHY fence-aware: an unclosed block followed, sections later,
 * by a fenced example containing the closer would otherwise take that
 * example's closer and swallow every real heading in between.
 */
function findTerminator(
  lines: TextLine[],
  i: number,
  from: number,
  isTerminated: (segment: string) => boolean,
): number | null {
  let fence: FenceState | null = null;
  for (let j = i; j < lines.length; j++) {
    const content = lines[j].content;
    if (j > i) {
      if (fence !== null) {
        if (closesFence(content, fence)) {
          fence = null;
        }
        continue;
      }
      const opened = opensFence(content);
      if (opened !== null) {
        fence = opened;
        continue;
      }
    }
    if (isTerminated(j === i ? content.slice(from) : content)) {
      return j;
    }
  }
  return null;
}

/**
 * Types 6/7: the line index where the nesting depth of tag `name` returns to
 * 0, or null when the block is unclosed. Opens are counted per the opening
 * tag extent (a self-closing open is not an open); closes are `</name>`;
 * fenced regions after the opener are skipped; blank lines do NOT end the
 * block (MDX semantics: `<details>` spans blank lines routinely).
 */
function findBalancedEnd(
  lines: TextLine[],
  i: number,
  name: string,
  skips: { count: number },
): number | null {
  let skipped = 0;
  const tagPattern = new RegExp(`<(/?)${name}(?=[\\s>/]|$)`, 'gi');
  let depth = 0;
  let started = false;
  let fence: FenceState | null = null;
  let j = i;
  let col = 0;
  while (j < lines.length) {
    const rawContent = lines[j].content;
    if (col === 0 && j > i) {
      if (fence !== null) {
        if (closesFence(rawContent, fence)) {
          fence = null;
        }
        j++;
        continue;
      }
      const opened = opensFence(rawContent);
      if (opened !== null) {
        fence = opened;
        j++;
        continue;
      }
    }
    // WHY masked: prose such as "use `</details>` to close" mentions the tag
    // inside an inline code span; counting it would end the block early (a
    // mid-element cut). Masking keeps the length, so columns stay valid.
    // Per-line only: multi-line code spans are not masked. Fences above use
    // the raw line.
    const content = maskInlineCode(rawContent);
    tagPattern.lastIndex = col;
    const match = tagPattern.exec(content);
    if (match === null) {
      j++;
      col = 0;
      continue;
    }
    const nameEnd = match.index + match[0].length;
    if (match[1] === '/') {
      if (/^\s*>/.test(content.slice(nameEnd))) {
        depth--;
        if (depth <= 0) {
          skips.count = skipped;
          return j;
        }
      }
      col = nameEnd;
      continue;
    }
    const extent = findTagExtent(lines, j, match.index);
    if (extent === null) {
      if (started) {
        // WHY skip: a NESTED `<name` with no bounded extent (prose like
        // "see <details") must not void a properly closed outer block, or its
        // inner headings would split. Only the block's OWN opener may fail it.
        // Counted (not silent): the skip can hide a mispairing; the count is
        // reported only if this block's end is actually used.
        skipped++;
        col = nameEnd;
        continue;
      }
      return null;
    }
    if (!extent.selfClosing) {
      depth++;
    } else if (!started) {
      // A self-closing OPENER is a complete block ending at its extent end.
      skips.count = skipped;
      return extent.line;
    }
    started = true;
    j = extent.line;
    col = extent.col;
  }
  return null;
}

/**
 * The end line of the HTML block that opens at line `i`, 'unclosed' when it
 * opens but has no terminator (FAIL-SAFE: the caller treats only the opener
 * line as the block), or null when line `i` opens no block. `skips.count`
 * receives the nested openers skipped by a balanced block whose end is used.
 */
function findBlockEnd(lines: TextLine[], i: number, skips: { count: number }): number | 'unclosed' | null {
  const content = lines[i].content;
  const orUnclosed = (end: number | null): number | 'unclosed' => (end === null ? 'unclosed' : end);
  const type1 = TYPE1_PATTERN.exec(content);
  if (type1 !== null) {
    const closer = new RegExp(`</${type1[1]}\\s*>`, 'i');
    return orUnclosed(findTerminator(lines, i, type1[0].length, (s) => closer.test(s)));
  }
  const lt = content.indexOf('<');
  if (lt < 0 || lt > 3 || content.slice(0, lt).trim() !== '') {
    return null;
  }
  const rest = content.slice(lt);
  // `<!--` and `<![CDATA[` are tested BEFORE the generic `<!` + letter rule.
  if (rest.startsWith('<!--')) {
    return orUnclosed(findTerminator(lines, i, lt + 4, (s) => s.includes('-->')));
  }
  if (rest.startsWith('<![CDATA[')) {
    return orUnclosed(findTerminator(lines, i, lt + 9, (s) => s.includes(']]>')));
  }
  if (rest.startsWith('<?')) {
    return orUnclosed(findTerminator(lines, i, lt + 2, (s) => s.includes('?>')));
  }
  if (/^<![A-Za-z]/.test(rest)) {
    return orUnclosed(findTerminator(lines, i, lt + 2, (s) => s.includes('>')));
  }
  const generic = GENERIC_OPENER_PATTERN.exec(content);
  if (generic === null) {
    return null;
  }
  if (VOID_ELEMENTS.has(generic[1].toLowerCase())) {
    return i;
  }
  return orUnclosed(findBalancedEnd(lines, i, generic[1], skips));
}

/**
 * Count the heading-shaped lines strictly inside the block [i, end] that lie
 * OUTSIDE fences: these are the headings the block suppressed. A `##` inside a
 * fence is code, never counted, so shell comments in fenced samples cannot
 * flood the diagnostic.
 */
function countHeadingLinesInside(lines: TextLine[], i: number, end: number): number {
  let count = 0;
  let fence: FenceState | null = null;
  for (let k = i + 1; k <= end; k++) {
    const content = lines[k].content;
    if (fence !== null) {
      if (closesFence(content, fence)) {
        fence = null;
      }
      continue;
    }
    const opened = opensFence(content);
    if (opened !== null) {
      fence = opened;
      continue;
    }
    if (isHeadingShaped(content)) {
      count++;
    }
  }
  return count;
}

/**
 * Build the section tree of a page, in document order: a level-2 unit for
 * every level-2 heading, followed by the level-3 units nested under it.
 *
 * The heading path of a level-2 unit is just its own heading text; the
 * heading path of a level-3 unit is the enclosing level-2 heading text
 * followed by its own.
 *
 * `diagnostics`, when given, is reset and filled with the counters of this
 * call (an out-parameter, so the return type and the callers stay as they
 * were and the function stays pure).
 */
export function buildSectionTree(text: string, diagnostics?: SectionTreeDiagnostics): SectionUnit[] {
  const lines = scanLines(text);
  const units: SectionUnit[] = [];
  let open: OpenUnit | null = null;
  let openChild: OpenChildUnit | null = null;
  let fence: FenceState | null = null;
  let pendingAnchor: { value: string; start: number } | null = null;
  const counters: SectionTreeDiagnostics = {
    rawHeadings: 0,
    anchors: 0,
    unclosedHtmlBlocks: 0,
    unclosedRawHeadings: 0,
    headingLinesInsideBlocks: 0,
    skippedNestedOpeners: 0,
    fencesOpenedAtIndent4Plus: 0,
    unclosedFences: 0,
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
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
      if (line.content.length - line.content.trimStart().length >= 4) {
        counters.fencesOpenedAtIndent4Plus++;
      }
      fence = opened;
      pendingAnchor = null;
      continue;
    }
    // A blank line keeps a pending anchor (it may be separated from its
    // heading by blank lines only).
    if (line.content.trim() === '') {
      continue;
    }

    // Order of the remaining checks: anchor -> raw heading -> block -> ATX.
    // The anchor goes before the block rule or `<a id="x"></a>` would be
    // consumed as a one-line block; the raw heading goes before the block rule
    // or `<h2>` would be a balanced block and never a heading.
    const anchor = ANCHOR_PATTERN.exec(line.content);
    if (anchor !== null) {
      pendingAnchor = { value: anchor[1] ?? anchor[2], start: line.start };
      continue;
    }
    if (pendingAnchor !== null && ANCHOR_CLOSER_PATTERN.test(line.content)) {
      continue;
    }

    let heading: Heading;
    const raw = detectRawHeading(text, lines, i);
    if (raw === 'unclosed') {
      // Not a heading: ordinary content. The block rule is NOT run on it, so
      // the same line is never counted twice.
      counters.unclosedRawHeadings++;
      pendingAnchor = null;
      continue;
    }
    if (raw !== null) {
      counters.rawHeadings++;
      heading = raw.heading;
      i = raw.end;
    } else {
      const skips = { count: 0 };
      const blockEnd = findBlockEnd(lines, i, skips);
      if (blockEnd !== null) {
        pendingAnchor = null;
        if (blockEnd === 'unclosed') {
          // FAIL-SAFE: the block is ONLY its opener line and scanning resumes
          // on the next line, so an unclosed opener never swallows the page.
          counters.unclosedHtmlBlocks++;
        } else {
          counters.headingLinesInsideBlocks += countHeadingLinesInside(lines, i, blockEnd);
          counters.skippedNestedOpeners += skips.count;
          i = blockEnd;
        }
        continue;
      }
      // H3 is tested BEFORE H2: the H2 pattern would otherwise match the
      // first two hashes of a level-3 heading line.
      const h3 = H3_PATTERN.exec(line.content);
      const h2 = h3 === null ? H2_PATTERN.exec(line.content) : null;
      if (h3 !== null) {
        heading = { level: 3, text: h3[1].trim(), lineStart: line.start, bodyStart: line.nextStart };
      } else if (h2 !== null) {
        heading = { level: 2, text: h2[1].trim(), lineStart: line.start, bodyStart: line.nextStart };
      } else {
        // Ordinary content clears a pending anchor: only blank lines may
        // separate an anchor from its heading.
        pendingAnchor = null;
        continue;
      }
    }

    const captured = pendingAnchor;
    pendingAnchor = null;

    if (heading.level === 3) {
      if (open === null) {
        // No enclosing level-2 heading: an H3 alone carries no unit. Its
        // CONTENT IS NOT SILENTLY DROPPED — it is not an isolated paragraph
        // either (the rules forbid returning those), so it belongs to the
        // page's leading material, which the intro-as-overview step collects.
        // Until that step lands, this text is not returned by any unit; a
        // later step must carry it, and this comment says where. A captured
        // anchor is DISCARDED with it: no unit exists to claim its bytes.
        continue;
      }
      // The unit starts at the anchor line when one was captured, else at the
      // heading line; the previous unit ends at the SAME boundary so the
      // ranges stay adjacent.
      const boundary = captured === null ? heading.lineStart : captured.start;
      if (openChild === null) {
        // The first level-3 child of this level-2 heading: the H2 contributes
        // ONLY its lead, which ends where this H3 (or its anchor) starts.
        //
        // PROMOTE CHILDREN WHEN THE LEAD IS EMPTY: an H2 whose lead carries no
        // content contributes NO unit at all — an empty-bodied parent is
        // never emitted (it would be a unit with no text, and the rules forbid
        // one). Its H3 children stand on their own, and their heading path
        // still names the H2, so the breadcrumb is not lost.
        if (hasNonWhitespaceText(open.bodyStart, boundary, text)) {
          units.push(closeUnit(text, open, boundary));
        }
        open.hasH3Child = true;
      } else {
        units.push(closeChildUnit(text, openChild, boundary));
      }
      if (captured !== null) {
        counters.anchors++;
      }
      openChild = {
        start: boundary,
        headingText: heading.text,
        bodyStart: heading.bodyStart,
        parentHeadingText: open.headingText,
        anchor: captured?.value,
      };
      continue;
    }

    const boundary = captured === null ? heading.lineStart : captured.start;
    if (captured !== null) {
      counters.anchors++;
    }
    if (openChild !== null) {
      // The level-3 child runs up to this level-2 heading (or its anchor).
      units.push(closeChildUnit(text, openChild, boundary));
      openChild = null;
    }
    if (open !== null && !open.hasH3Child) {
      // A level-2 heading with no level-3 child is ONE WHOLE LEAF: its body
      // runs up to this heading line (or its anchor).
      units.push(closeUnit(text, open, boundary));
    }
    open = {
      start: boundary,
      headingText: heading.text,
      bodyStart: heading.bodyStart,
      hasH3Child: false,
      anchor: captured?.value,
    };
  }
  if (fence !== null) {
    // WHY: an unclosed fence swallowed every later line; MDX would have closed a
    // list-item fence at the end of its container, which this module cannot see.
    counters.unclosedFences = 1;
  }
  if (openChild !== null) {
    // The last level-3 child runs to the end of the text.
    units.push(closeChildUnit(text, openChild, text.length));
  }
  if (open !== null && !open.hasH3Child) {
    units.push(closeUnit(text, open, text.length));
  }
  if (diagnostics !== undefined) {
    Object.assign(diagnostics, counters);
  }
  return units;
}
