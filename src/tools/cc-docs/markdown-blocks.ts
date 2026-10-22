/**
 * TRDD-WXJTXCAY increment 7a — Markdown block recognition.
 *
 * Shared by section-tree.ts and the increment 7 scoring-window splitter, so
 * both agree on where a fence or an HTML/MDX block starts and ends. The code
 * below was moved verbatim from section-tree.ts in increment 7a (the comments
 * carry the WHY of each rule), with no behaviour change; code added later says
 * so in its own comment. The coupling paragraph in the section-tree.ts header
 * (the independent `^ {0,3}` constants) covers the patterns in
 * markdown-blocks.ts. No module-level RegExp constant carries the g or y flag,
 * so none keeps a lastIndex between calls; the exported ones are pinned by
 * tests/tools/cc-docs/markdown-blocks.test.ts, the private ones are not shared
 * across modules. Keep it that way.
 */

/** One line of the page text, with the offsets the unit ranges are built from. */
export interface TextLine {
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
export const H2_PATTERN = /^ {0,3}## (.*)$/;

/** An ATX level-3 heading: "### " at the start of the line, up to 3 leading spaces. */
export const H3_PATTERN = /^ {0,3}### (.*)$/;

/**
 * Split the text into lines, tracking the offsets of every line.
 *
 * A line ends at a CR, an LF, or a CRLF; the terminator is not part of the
 * line content.
 */
export function scanLines(text: string): TextLine[] {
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
 * `marker` is the fence's opening marker (``` or ~~~); a closing fence must be a run
 * of the same character AT LEAST as long as the marker, so it may be LONGER than the opener.
 */
export interface FenceState {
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
export function closesFence(line: string, fence: FenceState): boolean {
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
export function opensFence(line: string): FenceState | null {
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

/**
 * A raw `<h2` / `<h3` element opener at indent 0-3 (one of the third GROUP of independent
 * `^ {0,3}` constants, with the ATX patterns and the block patterns
 * below — see the coupling paragraph in the header comment). The follow
 * character rule keeps `<h20>` and `<h2x>` out.
 */
export const RAW_HEADING_PATTERN = /^ {0,3}<h([23])(?=[\s>]|$)/i;

/** HTML block type 1: script, pre, style, textarea. */
const TYPE1_PATTERN = /^ {0,3}<(script|pre|style|textarea)(?=[\s>]|$)/i;

/** HTML block types 6/7: any other opening tag (HTML, `<details>`, MDX/JSX components). */
const GENERIC_OPENER_PATTERN = /^ {0,3}<([A-Za-z][A-Za-z0-9-]*)(?=[\s>/]|$)/;

/** Void elements have no closer: a line opened by one is a one-line block. */
const VOID_ELEMENTS: ReadonlySet<string> = new Set([
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr',
]);

/** True for an ATX level-2/3 heading line or a raw `<h2`/`<h3` opener line. */
export function isHeadingShaped(content: string): boolean {
  return H2_PATTERN.test(content) || H3_PATTERN.test(content) || RAW_HEADING_PATTERN.test(content);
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
export function findTagExtent(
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
export function maskInlineCode(content: string): string {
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
export function findBlockEnd(lines: TextLine[], i: number, skips: { count: number }): number | 'unclosed' | null {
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
 * A list-item marker line: its marker indentation and the column where the
 * item's content starts. Added in increment 7b.
 *
 * A marker is `-`, `*` or `+`, or 1-9 digits followed by `.` or `)`, then
 * whitespace or the end of the line (CommonMark list items). The content
 * column is the marker end plus the spaces after it (1-4; 5 or more, or an
 * empty item, count as 1, since the rest would be indented content). A tab
 * counts as one character, as in the fence diagnostics. WHY: the scoring
 * windows cut a long blank-line-free bullet run only at an item start, never
 * at a continuation line, so a list item is never cut in its middle (user
 * decision 3). `**bold**` and `1.5` are not markers (no whitespace after).
 */
export interface ListItemMarker {
  /** Leading whitespace characters before the marker. */
  indent: number;
  /** Column where the item's content starts. */
  contentIndent: number;
}

/** The list-item marker shape (added in increment 7b; see ListItemMarker). */
const LIST_MARKER_PATTERN = /^([ \t]*)([-*+]|\d{1,9}[.)])(?:([ \t]+)(.*))?$/;

/** The list-item marker of a line, or null (added in increment 7b; see ListItemMarker). */
export function listItemMarker(content: string): ListItemMarker | null {
  const match = LIST_MARKER_PATTERN.exec(content);
  if (match === null) {
    return null;
  }
  const indent = match[1].length;
  const markerEnd = indent + match[2].length;
  const spaces = match[3]?.length ?? 0;
  const rest = match[4] ?? '';
  const gap = spaces === 0 || spaces >= 5 || rest === '' ? 1 : spaces;
  return { indent, contentIndent: markerEnd + gap };
}

/**
 * A thematic break (`***`, `- - -`, `___`). Added in increment 7b. WHY here:
 * it takes precedence over a list marker (CommonMark), it ends a table, and it
 * interrupts a list item's lazy continuation, so the table detector and the
 * scoring windows share this one pattern.
 */
const THEMATIC_BREAK_PATTERN = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/;

/** True for a thematic break line (added in increment 7b; see THEMATIC_BREAK_PATTERN). */
export function isThematicBreak(content: string): boolean {
  return THEMATIC_BREAK_PATTERN.test(content);
}

/**
 * The cells of a GFM table row, or null when the line holds no unescaped
 * pipe. Added in increment 7b. One leading and one trailing pipe are
 * optional edges, not separators; a backslash escapes the next character, so
 * `\|` is cell content. WHY pipes inside code spans still separate: GFM says
 * a pipe inside a code span must be escaped too.
 */
function splitTableCells(content: string): string[] | null {
  let line = content.trim();
  let sawPipe = false;
  if (line.startsWith('|')) {
    line = line.slice(1);
    sawPipe = true;
  }
  const cells: string[] = [];
  let cell = '';
  // True when the last character consumed was a real (unescaped) pipe: then it is the optional
  // trailing edge and opens no empty last cell. WHY pairwise: a backslash escapes the NEXT
  // character, so `\\|` (an even run of backslashes) is an escaped backslash plus a real pipe,
  // while `\|` (an odd run) is an escaped pipe that belongs to the cell.
  let endsWithPipe = false;
  for (let c = 0; c < line.length; c++) {
    const ch = line[c];
    endsWithPipe = false;
    if (ch === '\\' && c + 1 < line.length) {
      cell += ch + line[c + 1];
      c++;
    } else if (ch === '|') {
      sawPipe = true;
      endsWithPipe = true;
      cells.push(cell);
      cell = '';
    } else {
      cell += ch;
    }
  }
  if (!endsWithPipe) {
    cells.push(cell);
  }
  return sawPipe ? cells : null;
}

/** One delimiter-row cell: hyphens, with an optional colon at either end. Added in increment 7b. */
const DELIMITER_CELL_PATTERN = /^\s*:?-+:?\s*$/;

/**
 * The cell count of a GFM delimiter row, or null when the line is not one.
 * Added in increment 7b. A delimiter row must hold an unescaped pipe: WHY,
 * "Text" followed by "---" is a setext heading or a thematic break, never a
 * table.
 */
export function tableDelimiterCellCount(content: string): number | null {
  const cells = splitTableCells(content);
  if (cells === null || cells.length === 0 || !cells.every((cell) => DELIMITER_CELL_PATTERN.test(cell))) {
    return null;
  }
  return cells.length;
}

/**
 * The last line index of the GFM table whose header row is line `i`, or null
 * when line `i` opens no table. Added in increment 7b.
 *
 * The header row needs an unescaped pipe, the next line must be a delimiter
 * row (WHY: a pipe-led paragraph is not a table), and both must have the SAME
 * cell count. A leading pipe is optional (valid GFM). Body rows run until a
 * blank line or the start of another block: a fence opener, an HTML/MDX block
 * opener as findBlockEnd recognises it (the same code section-tree uses), a
 * heading-shaped line, a `>` blockquote line, a thematic break, a list-item
 * marker line, or a line indented less than the header row itself. WHY the
 * list-marker and thematic-break stops: GFM ends a table at the start of
 * another block-level structure; without them a bullet directly after a table
 * became a table row, and a sibling list item directly after a table nested in
 * an item lost its item start. The indentation stop is a DELIBERATE DEVIATION,
 * stricter than GFM: GFM ignores 0-3 spaces at the top level and, inside a
 * list item, compares with the item's content column, which this function does
 * not know; so a row indented less than the header ends the table (0 tables
 * in the 2026-10-23 docs are affected). A row without a pipe is still a row
 * (GFM). A header line that is itself a list marker or a thematic break is not
 * excluded (GFM would likely parse a list there); that shape does not occur in
 * the 2026-10-23 docs.
 */
export function findTableEnd(lines: TextLine[], i: number): number | null {
  if (i + 1 >= lines.length) {
    return null;
  }
  const header = lines[i].content;
  if (header.trim() === '' || isHeadingShaped(header)) {
    return null;
  }
  const headerCells = splitTableCells(header);
  const delimiterCells = tableDelimiterCellCount(lines[i + 1].content);
  if (headerCells === null || delimiterCells === null || headerCells.length !== delimiterCells) {
    return null;
  }
  const headerIndent = header.length - header.trimStart().length;
  let last = i + 1;
  for (let j = i + 2; j < lines.length; j++) {
    const content = lines[j].content;
    if (
      content.trim() === '' ||
      content.length - content.trimStart().length < headerIndent ||
      opensFence(content) !== null ||
      isHeadingShaped(content) ||
      isThematicBreak(content) ||
      listItemMarker(content) !== null ||
      /^ {0,3}>/.test(content) ||
      findBlockEnd(lines, j, { count: 0 }) !== null
    ) {
      break;
    }
    last = j;
  }
  return last;
}

/** An inline construct of a paragraph (added in increment 7b; see findInlineSpans). */
export interface InlineSpan {
  kind: 'code span' | 'tag' | 'element' | 'comment' | 'expression';
  /** Text index of the first character. */
  start: number;
  /** Text index just past the last character. */
  end: number;
}

/** An inline opening or closing tag name at the start of a string. Added in increment 7b. */
const INLINE_TAG_PATTERN = /^<(\/?)([A-Za-z][A-Za-z0-9.-]*)(?=[\s>/]|$)/;

/** The position just past `needle`, searched from (line j, column c) through line `last`. Added in increment 7b. */
function findAcrossLines(
  lines: TextLine[],
  j: number,
  c: number,
  last: number,
  needle: string,
): { line: number; col: number } | null {
  for (let k = j; k <= last; k++) {
    const at = lines[k].content.indexOf(needle, k === j ? c : 0);
    if (at >= 0) {
      return { line: k, col: at + needle.length };
    }
  }
  return null;
}

/** The position just past the backtick run of EXACTLY `n` that closes a code span opened before (j, c). Added in increment 7b. */
function findClosingBackticks(
  lines: TextLine[],
  j: number,
  c: number,
  last: number,
  n: number,
): { line: number; col: number } | null {
  for (let k = j; k <= last; k++) {
    const runs = /`+/g;
    runs.lastIndex = k === j ? c : 0;
    for (let run = runs.exec(lines[k].content); run !== null; run = runs.exec(lines[k].content)) {
      if (run[0].length === n) {
        return { line: k, col: run.index + n };
      }
    }
  }
  return null;
}

/** The position just past the `}` that balances the `{` at (j, c), or null. Added in increment 7b. */
function findClosingBrace(lines: TextLine[], j: number, c: number, last: number): { line: number; col: number } | null {
  let depth = 0;
  for (let k = j; k <= last; k++) {
    const content = lines[k].content;
    for (let col = k === j ? c : 0; col < content.length; col++) {
      if (content[col] === '{') {
        depth++;
      } else if (content[col] === '}') {
        depth--;
        if (depth === 0) {
          return { line: k, col: col + 1 };
        }
      }
    }
  }
  return null;
}

/**
 * The inline constructs of the paragraph on lines `first`..`last`, as text
 * index spans. Added in increment 7b. WHY: a soft line break inside a
 * paragraph is a scoring-window split point only when no inline element
 * spans it (user decision 3 names inline HTML and `<br>`); a cut is refused
 * strictly inside any span returned here.
 *
 * Found left to right: a backslash escapes the next character; a code span is
 * a backtick run closed by the next run of EXACTLY the same length, possibly
 * on a later line (maskInlineCode handles one line only, so this is new
 * code), an unmatched run is literal; `<!--` to `-->` is a comment; a tag is
 * `<name` or `</name` with the follow character rule, ending at the first `>`
 * outside quotes and braces (findTagExtent, possibly on a later line); an
 * opening tag that is neither self-closing nor void is paired with the most
 * recent unclosed opening tag of the same name by its closing tag, giving an
 * `element` span (an opener never closed protects only its own tag); a `{`
 * starts an MDX expression ending at its balancing `}` (unbalanced: literal).
 */
export function findInlineSpans(lines: TextLine[], first: number, last: number): InlineSpan[] {
  const spans: InlineSpan[] = [];
  const openElements: Array<{ name: string; start: number }> = [];
  const at = (line: number, col: number): number => lines[line].start + col;
  let j = first;
  let c = 0;
  while (j <= last) {
    const content = lines[j].content;
    if (c >= content.length) {
      j++;
      c = 0;
      continue;
    }
    const ch = content[c];
    let end: { line: number; col: number } | null = null;
    let kind: InlineSpan['kind'] = 'code span';
    if (ch === '\\') {
      c += 2;
      continue;
    } else if (ch === '`') {
      const n = /^`+/.exec(content.slice(c))?.[0].length ?? 1;
      end = findClosingBackticks(lines, j, c + n, last, n);
      if (end === null) {
        c += n;
        continue;
      }
    } else if (content.startsWith('<!--', c)) {
      kind = 'comment';
      end = findAcrossLines(lines, j, c + 4, last, '-->');
    } else if (ch === '<') {
      const tag = INLINE_TAG_PATTERN.exec(content.slice(c));
      const extent = tag === null ? null : findTagExtent(lines, j, c);
      if (tag !== null && extent !== null && extent.line <= last) {
        kind = 'tag';
        end = { line: extent.line, col: extent.col };
        const start = at(j, c);
        const name = tag[2];
        if (tag[1] === '/') {
          const index = openElements.map((open) => open.name).lastIndexOf(name);
          if (index >= 0) {
            spans.push({ kind: 'element', start: openElements[index].start, end: at(end.line, end.col) });
            openElements.length = index;
          }
        } else if (!extent.selfClosing && !VOID_ELEMENTS.has(name.toLowerCase())) {
          openElements.push({ name, start });
        }
      }
    } else if (ch === '{') {
      kind = 'expression';
      end = findClosingBrace(lines, j, c, last);
    }
    if (end === null) {
      c++;
      continue;
    }
    spans.push({ kind, start: at(j, c), end: at(end.line, end.col) });
    j = end.line;
    c = end.col;
  }
  return spans;
}

