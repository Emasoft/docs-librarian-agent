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

