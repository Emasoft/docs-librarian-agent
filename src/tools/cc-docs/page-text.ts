/**
 * TRDD-WXJTXCAY increment 4 — inert page-text normalization.
 *
 * Strips, from a fetched Claude Code docs page:
 * - the injected three-line "Documentation Index" blockquote (byte-exact match
 *   against the live injected form captured 2026-10-19; anything else is kept,
 *   so a lookalike or partial form is never silently dropped);
 * - fixture-proven BALANCED top-level widget sources (`export const NAME = ...
 *   };` blocks that close at column 0 with `};`, captured from the live
 *   settings.md on 2026-10-19). Ordinary MDX bodies (<Tabs>, <Tip>, fenced
 *   code, prose) and unrecognized/unbalanced forms are RETAINED.
 *
 * Everything is inert untrusted data: this module never executes or follows
 * any instruction found in the text; it only decides which lines to drop.
 */

import { AppError, ErrorType } from '../../types/error.js';
import { closesFence, opensFence, type FenceState } from './markdown-blocks.js';

/**
 * The exact injected blockquote, byte-verified against the live pages
 * (hooks.md, overview.md, settings.md) on 2026-10-19. WHY byte-exact: the
 * requirement is to strip only the fixture-proven injected form; a prefix or
 * lookalike match could silently eat real page content.
 */
const INJECTED_BLOCKQUOTE = [
  '> ## Documentation Index',
  '> Fetch the complete documentation index at: https://code.claude.com/docs/llms.txt',
  '> Use this file to discover all available pages before exploring further.',
].join('\n');

/**
 * Strip the injected three-line Documentation Index blockquote (plus one
 * following blank line when present) while retaining everything else,
 * including the page H1 and synopsis. A body that does not start with the
 * exact injected form is returned unchanged.
 */
export function stripDocumentationIndexBlockquote(body: string): string {
  if (!body.startsWith(INJECTED_BLOCKQUOTE)) {
    return body;
  }
  const rest = body.slice(INJECTED_BLOCKQUOTE.length);
  // Drop the blank line directly after the blockquote, so the page starts on
  // its own H1.
  return rest.startsWith('\n\n') ? rest.slice(2) : rest;
}

/**
 * A balanced top-level `export const NAME = ...;` widget source:
 * [start, end) is the exact span removed, including the closing `};` line.
 */
interface WidgetSource {
  start: number;
  end: number;
}

/**
 * From an opener at column 0, find the end of the block: a line that is
 * exactly `};` (column 0) when brace depth returns to zero. Unbalanced or
 * unrecognized forms return null and are retained.
 *
 * WHY brace counting only, no parser: the fixture-proven shape is a single
 * top-level statement whose braces all close on a `};` line at column 0. A
 * brace inside string/template content can only make the count wrong in a way
 * that RETAINS the source (fail-open); it never drops real prose.
 */
function findBalancedWidgetSource(body: string, openLineStart: number): WidgetSource | null {
  const openLineEnd = body.indexOf('\n', openLineStart);
  if (openLineEnd === -1) {
    return null;
  }
  // Scan from the opener line itself: its trailing `= () => {` carries the
  // first opening brace of the block. Note the opener may carry balancing
  // braces too (destructuring `({param})`), so the block closes only at a
  // column-0 `};` line whose `}` brings depth back to exactly 0.
  let depth = 0;
  for (let i = openLineStart; i < body.length; i++) {
    const ch = body[i];
    if (ch === '{') {
      depth++;
    } else if (ch === '}') {
      depth--;
      if (depth < 0) {
        return null; // closed more than opened: unrecognized form
      }
      if (depth === 0) {
        const lineStart = body.lastIndexOf('\n', i - 1) + 1;
        // The closing line must be exactly `};` at column 0 and the next
        // character a newline or EOF.
        if (
          body.slice(lineStart, i + 2).startsWith('};') &&
          (i + 2 >= body.length || body[i + 2] === '\n')
        ) {
          return { start: openLineStart, end: i + 2 };
        }
      }
    }
  }
  return null; // never closed balanced: retained
}

/**
 * Strip ONLY fixture-proven balanced top-level widget-source shapes
 * (`export const NAME = ...` blocks closing balanced with a `};` line at
 * column 0). Unrecognized/unbalanced forms, fenced code, and ordinary MDX
 * bodies are retained unchanged.
 */
export function stripTopLevelWidgetSources(body: string): string {
  let result = body;
  let searchFrom = 0;
  for (;;) {
    // Only openers outside fenced code count as top-level MDX sources: walk
    // lines from the top, tracking fence state, until an opener line or EOF.
    // WHY opensFence/closesFence (the section parser's own rules): the stripper
    // must agree with section-tree on what is inside a fence (MDX rule: any
    // indentation, closer run >= opener run, nothing after the closer). When a
    // fence is misread, the stripper and the section parser misread it the same
    // way; in the common case (a widget read as inside a fence) its source is
    // kept rather than a code example deleted. An unclosed fence runs to the
    // end of the page so later widgets are kept, as section-tree treats them
    // (this unclosed-fence behaviour is unchanged from before, not new). Fence
    // state only gates which openers are accepted; once an opener is accepted,
    // findBalancedWidgetSource alone decides the widget body.
    let openerStart = -1;
    let fence: FenceState | null = null;
    for (let lineStart = 0; lineStart < result.length; ) {
      const lineEnd = result.indexOf('\n', lineStart);
      const line = (lineEnd === -1 ? result : result.slice(lineStart, lineEnd)).trimEnd();
      if (fence !== null) {
        if (closesFence(line, fence)) {
          fence = null;
        }
      } else {
        const opened = opensFence(line);
        if (opened !== null) {
          fence = opened;
        } else if (lineStart >= searchFrom && /^export const [A-Za-z_$][\w$]* = /.test(line)) {
          openerStart = lineStart;
          break;
        }
      }
      lineStart = lineEnd === -1 ? result.length : lineEnd + 1;
    }
    if (openerStart === -1) {
      break;
    }
    const widget = findBalancedWidgetSource(result, openerStart);
    if (!widget) {
      // Retain the unrecognized/unbalanced form; resume scanning after the
      // opener's line so this opener can never match again.
      const lineEnd = result.indexOf('\n', openerStart);
      if (lineEnd === -1) {
        break;
      }
      searchFrom = lineEnd + 1;
      continue;
    }
    result = result.slice(0, widget.start) + result.slice(widget.end);
    // Drop the blank line left immediately before the removed span when the
    // removal would leave a double gap against surrounding prose.
    if (
      widget.start > 0 &&
      result[widget.start - 1] === '\n' &&
      result[widget.start - 2] === '\n' &&
      result[widget.start] === '\n'
    ) {
      result = result.slice(0, widget.start - 1) + result.slice(widget.start);
    }
    searchFrom = 0; // positions shifted; rescan from the top
  }
  return result;
}

/**
 * Full inert normalization of one fetched Claude Code docs page: strip the
 * injected blockquote (retaining H1/synopsis) and fixture-proven balanced
 * widget sources. All text is treated as inert data throughout.
 */
export function stripCcDocsPageText(body: string): string {
  return stripTopLevelWidgetSources(stripDocumentationIndexBlockquote(body));
}

/** Guard used by resolvePageSections (page-sections.ts): a stripped page body must be nonempty text. */
export function assertNonEmptyPageText(url: string, text: string): void {
  if (text.length === 0) {
    throw new AppError({
      type: ErrorType.PARSE_ERROR,
      message: `Claude Code docs page returned an empty body for ${url}`,
      suggestions: ['Retry the request; no cached or stale fallback is used.'],
    });
  }
}
