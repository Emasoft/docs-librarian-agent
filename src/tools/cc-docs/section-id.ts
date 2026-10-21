/**
 * TRDD-WXJTXCAY increment 5a — the sectionId DERIVATION.
 *
 * THIS COMMENT IS A COPY of the format's definition, whose AUTHORING HOME is
 * design/tasks/WXJTXCAY-inc5-slice2-work-order.md, section "### THE sectionId
 * — THE FORMAT IS DECIDED (2026-10-20, slice 2 step 1 review) and FIXED".
 * A change to the definition must reach EVERY COPY IN THE SAME EDIT, and the
 * copies are a growing SET, not a fixed count: SEARCH FOR THE RULE'S WORDING,
 * not for a file list. The copies today are the format home itself, the spec's
 * coverage-map entry (design/requirements/WXJTXCAY-cc-docs-increment-traps.md
 * line 142), trap T3 in that same file (line 40), the card's STATE block and
 * the card's `IDs and citations:` requirement line. This comment is the
 * IMPLEMENTING MODULE's copy of the rule.
 *
 * THE FORMAT: `<pageSlug>` ALONE for a unit with an EMPTY heading path (the
 * page intro), otherwise `<pageSlug>--<pathSegment>--<pathSegment>…`.
 * - `pageSlug` is the page's FULL CORPUS-RELATIVE PATH minus the `.md`
 *   extension, each path segment slugified and the segments joined with `/`.
 *   The FULL relative path, NOT the last segment alone: two pages can share a
 *   last segment (`plugin/overview.md` and `overview.md`), and an id built
 *   from the last segment alone would collide across pages.
 * - one `pathSegment` per level of the unit's HEADING PATH, outermost first,
 *   each being that heading's text slugified, the segments joined by `--`.
 * - A UNIT WITH AN EMPTY HEADING PATH has the id `<pageSlug>` ALONE — no `--`,
 *   no path segment. It is distinct from every other unit on the page, because
 *   every other unit's id contains `--`. A consumer PARSING an id must treat an
 *   id with NO `--` as "this unit has no heading path", NOT as a malformed id.
 *
 * THE SLUG RULE, PINNED EXACTLY so two implementers produce byte-identical
 * ids: A-Z mapped to a-z; every character outside [a-z0-9] becomes `-`; runs
 * of `-` collapse to one; leading and trailing `-` are trimmed; ASCII ONLY —
 * a non-ASCII character such as `é` becomes `-`, never `e`. The rule is
 * applied to each path segment of the page and to each heading SEPARATELY,
 * never to a joined string.
 *
 * `_` AND `~` ARE RESERVED MARKERS the slug rule can NEVER produce: `_` is
 * the empty-slug placeholder and `~` prefixes the occurrence ordinal. Neither
 * is in [a-z0-9], so the slug rule maps both to `-` and a heading can never
 * yield either. THIS IS A STANDING CONSTRAINT ON THE SLUG FUNCTION, not a
 * property of the current rule: if a future change to the slug rule emitted
 * `_` or `~`, every id on the corpus would silently change meaning (a `~`
 * inside a slug would be read as an ordinal marker). Changing that reservation
 * is a BREAKING CHANGE to the id format, exactly like changing the format
 * itself.
 *
 * AN EMPTY SLUG: a heading whose text slugifies to nothing (e.g. `## !!!`)
 * yields the segment `_`, NOT an empty segment — an empty segment would make
 * the id's structure ambiguous, and `_` cannot be confused with an ordinary
 * heading (`## Section` slugifies to `section`, not `_`). The placeholder
 * still counts as a segment: it participates in the chain and in the ordinal
 * counting.
 *
 * THE OCCURRENCE ORDINAL: when the same SLUGGED heading path occurs more than
 * once on a page, the 2nd, 3rd, … occurrence appends `~2`, `~3`, … to that
 * path's LAST segment. The ordinal counts occurrences of the SLUGGED HEADING
 * PATH — the FULL `--`-joined chain of slugged heading segments (NOT the last
 * segment alone, and NOT the raw heading text). An ordinal is per full chain,
 * never per last segment. The ordinal is attached to the LAST segment, not
 * appended as a trailing `--` element: `p--a--setup~2`, never
 * `p--a--setup--~2`. THE WORKED EXAMPLE: on a page whose corpus-relative path
 * is `p.md` (so its page part is `p`), with `## Setup` twice under `## A` and
 * once under `## B`, the ids are `p--a--setup`, `p--a--setup~2` and
 * `p--b--setup` — the third unit gets NO ordinal, because its full chain
 * differs. And because `~` is unproducible by the slug rule, an ordinal can
 * never be confused with a naturally-numbered heading (`## Example workflows
 * 2` slugifies to `example-workflows-2`, NOT `example-workflows~2`).
 *
 * DOCUMENT ORDER IS A RECORDED DEVIATION from the card's literal requirement
 * text: the id uses page identity, heading path and occurrence ordinal, and
 * carries NO positional document index. Document order is satisfied by the
 * TREE's order, not by an id component. THE REASON IS STABILITY: a within-page
 * positional index would change every later id when an unrelated section is
 * added earlier. A stable id and a globally string-sortable id are mutually
 * incompatible in general; STABILITY is the stated requirement. THE ONE
 * EXCEPTION, STATED: adding a unit whose SLUGGED path ALIASES an existing one
 * (two different heading texts with the same slug, e.g. `## C++` and `## C#`)
 * shifts the ordinals within that aliasing group, because the ordinal counts
 * the slugged path.
 *
 * THE ID IS URL- AND JSON-SAFE (lowercase ASCII; the separators are `/`,
 * `--` and `~`, plus the reserved `_`; no spaces, no `#`, nothing that needs
 * escaping), INJECTIVE as a string (within a page, the pair (slugged heading
 * path, occurrence ordinal) is unique by construction; across pages, the page
 * part is the full corpus-relative path), LOCALE-INDEPENDENT (the rule maps
 * A-Z to a-z and never `toLocaleLowerCase`, and never compares with
 * `localeCompare`), and NOT an inferred browser slug — the fragment is
 * SYNTHETIC and always resolvable by the tool. The id does not DECODE the
 * heading text, which the slug necessarily loses; the unit's `headingPath`
 * carries the real text.
 *
 * THE CORPUS ROOT IS PART OF THE PAGE PART, and that is a CONSCIOUS TRADE: a
 * change to the corpus root changes EVERY id at once, because a path that does
 * not name its root cannot distinguish two pages differing only in the root.
 * It is a corpus-WIDE event, not a per-page one: every page's URL changes at
 * the same moment, so every page is a new page by URL identity.
 *
 * TWO LIMITS THE TREE IMPOSES TODAY, STATED SO A CONSUMER DOES NOT DISCOVER
 * THEM:
 * - the tree produces NO unit with an empty heading path yet (the page intro
 *   is not a unit), so the `<pageSlug>`-alone id shape is RESERVED and
 *   currently unreachable through the tree. The derivation implements it
 *   anyway, because the format mandates it;
 * - the slug is applied to the heading's RAW text (after the hashes, trimmed).
 *   Markdown inline markup is NOT stripped, so a heading written as
 *   ``## `code` **bold** `` slugifies to `code-bold`. The format says nothing
 *   about stripping markup, so stripping it would change every id.
 *
 * THE `CC_DOCS_BASE_PATH` IMPORT is a CONSTANT-ONLY, side-effect-free
 * dependency: it exists so the corpus root lives in ONE place, because a
 * duplicated literal would make a corpus-root change a silent two-place edit.
 */

import { CC_DOCS_BASE_PATH } from './live-index.js';

/**
 * A unit as the derivation consumes it: the RAW heading path, outermost
 * first. The tree's `SectionUnit` satisfies this shape, and the derivation
 * does not need anything else from a unit.
 */
export interface SectionIdUnit {
  /** The heading path (breadcrumb) of the unit, outermost first, RAW text. */
  headingPath: string[];
}

/**
 * The reserved marker a heading yields when its text slugifies to nothing.
 *
 * The slug rule can never produce `_` (it is not in [a-z0-9]), so the
 * placeholder can never be confused with an ordinary heading's slug.
 */
const EMPTY_SLUG_PLACEHOLDER = '_';

/**
 * The reserved marker that prefixes the occurrence ordinal.
 *
 * The slug rule can never produce `~` (it is not in [a-z0-9]), so an ordinal
 * can never be confused with a naturally-numbered heading's slug.
 */
const ORDINAL_MARKER = '~';

/**
 * The separator between the page part and the heading path's segments, and
 * between those segments.
 *
 * A slugified segment can never contain `--` (a run of non-alphanumerics
 * collapses to a single `-`), so the FIRST `--` in an id IS the page/heading
 * boundary for every id that HAS a heading path.
 */
const SEGMENT_SEPARATOR = '--';

/**
 * The separator between the page's own path segments.
 */
const PAGE_SEPARATOR = '/';

/**
 * The extension a corpus page's path carries, and which the page part drops.
 */
const PAGE_EXTENSION = '.md';

/**
 * The slug rule, pinned exactly.
 *
 * A-Z mapped to a-z; every character outside [a-z0-9] becomes `-`; runs of
 * `-` collapse to one; leading and trailing `-` are trimmed; ASCII ONLY — a
 * non-ASCII character such as `é` becomes `-`, never `e`.
 *
 * THE CHARACTER CLASS IS WRITTEN EXPLICITLY, NOT AS A RANGE WITH A NEGATED
 * FLAG, so the rule does not depend on the runtime's Unicode tables: a
 * character outside the class becomes `-` whatever it is, and no character
 * above U+007F can reach the output.
 *
 * WHY REPLACING AND NOT DELETING: a filter that DROPPED the non-alphanumerics
 * would turn `naïve` into `nave`, and `nave` is a DIFFERENT word's slug. The
 * rule replaces them with `-`, so `naïve` is `na-ve` and the two cannot
 * collide. THE TRAILING TRIM IS PART OF THE PINNED RULE AND IT HAS A
 * CONSEQUENCE WORTH NAMING: a non-ASCII character at the END of a heading is
 * trimmed away, so `café` slugifies to `caf` — the same slug as a heading
 * written `caf`. That is inherent to the pinned rule, not an oversight, and
 * the two units are still separated by the occurrence ordinal — because the
 * ordinal counts the SLUGGED path, not the raw text.
 */
export function slugSegment(text: string): string {
  let out = '';
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0;
    if (code >= 0x41 && code <= 0x5a) {
      // A-Z maps to a-z.
      out += String.fromCharCode(code + 0x20);
    } else if (
      (code >= 0x61 && code <= 0x7a) ||
      (code >= 0x30 && code <= 0x39)
    ) {
      out += char;
    } else {
      out += '-';
    }
  }
  // Runs of `-` collapse to one, and leading and trailing `-` are trimmed.
  const trimmed = out.replace(/-+/g, '-').replace(/^-+/, '').replace(/-+$/, '');
  // A heading that slugifies to nothing yields the placeholder, so an EMPTY
  // segment can never reach an id and make its structure ambiguous.
  return trimmed.length > 0 ? trimmed : EMPTY_SLUG_PLACEHOLDER;
}

/**
 * The page's corpus-relative path: the page part of an id.
 *
 * The corpus root (`/docs/en/`) is stripped when the path starts with it, and
 * the WHOLE path is used otherwise, so the rule is TOTAL and has no undefined
 * case. The `.md` extension is dropped, and each remaining path segment is
 * slugified on its own and the segments are joined with `/`.
 *
 * AN EMPTY PATH SEGMENT IS NOT A SEGMENT: a leading `/` (a path-root marker)
 * and a doubled `/` produce empty components, and they are DROPPED before the
 * slugging, so `/other/root/page.md` is the three segments `other`, `root`,
 * `page` and not four. A segment that is NOT empty but slugifies to nothing
 * (a segment of only dots, say) yields the `_` placeholder like any other.
 */
function pagePart(corpusRelativePath: string): string {
  let relative = corpusRelativePath;
  if (relative.startsWith(CC_DOCS_BASE_PATH)) {
    relative = relative.slice(CC_DOCS_BASE_PATH.length);
  }
  if (relative.endsWith(PAGE_EXTENSION)) {
    relative = relative.slice(0, -PAGE_EXTENSION.length);
  }
  const segments = relative
    .split(PAGE_SEPARATOR)
    .filter((segment) => segment.length > 0)
    .map((segment) => slugSegment(segment));
  const slugged = segments.join(PAGE_SEPARATOR);
  return slugged.length > 0 ? slugged : EMPTY_SLUG_PLACEHOLDER;
}

/**
 * The slugged heading path: one slugged segment per level of the unit's
 * heading path, outermost first.
 *
 * Each heading is slugified SEPARATELY, never as a joined string, and a
 * heading that slugifies to nothing contributes the `_` placeholder — which is
 * still a segment, so it participates in the chain and in the ordinal counting.
 */
function sluggedHeadingPath(headingPath: readonly string[]): string[] {
  return headingPath.map((heading) => slugSegment(heading));
}

/**
 * Derive ONE sectionId, given the page's corpus-relative path, the unit's
 * heading path, and the unit's occurrence ordinal within its page.
 *
 * The occurrence ordinal is the Nth occurrence (1-based) of the unit's
 * SLUGGED heading path on the page, counted over the FULL `--`-joined chain.
 * The FIRST occurrence of a chain has no ordinal; the second and later ones
 * carry `~2`, `~3`, … on the chain's LAST segment.
 *
 * `pagePath` is the page's corpus-relative path, with or without the `.md`
 * extension; the extension is dropped here so no caller can get it wrong.
 */
export function deriveSectionId(
  pagePath: string,
  headingPath: readonly string[],
  occurrence: number,
): string {
  const page = pagePart(pagePath);
  const segments = sluggedHeadingPath(headingPath);
  if (segments.length === 0) {
    return page;
  }
  const last = segments.length - 1;
  const ordinal = occurrence > 1 ? `${ORDINAL_MARKER}${occurrence}` : '';
  const chain = segments
    .map((segment, index) => (index === last ? `${segment}${ordinal}` : segment))
    .join(SEGMENT_SEPARATOR);
  return `${page}${SEGMENT_SEPARATOR}${chain}`;
}

/**
 * Derive the sectionIds of a page's units, in the units' order.
 *
 * The units are consumed in the order given, which is the TREE's document
 * order — the ids are ASSIGNED in that order, and the id STRINGS do not sort
 * into it (the recorded deviation; see the header comment).
 *
 * THE OCCURRENCE COUNTER IS OWNED HERE, NOT BY THE CALLER, because the
 * ordinal is a property of the PAGE: a single-unit function cannot know how
 * many times its slugged chain occurred earlier on the page. The counter is
 * keyed by the FULL `--`-joined chain of slugged heading segments, so two
 * chains that share a last segment are counted SEPARATELY, and it is reset
 * for every call — a module-level counter would be a cross-page bug.
 */
export function deriveSectionIds(
  pagePath: string,
  units: readonly SectionIdUnit[],
): string[] {
  const counts = new Map<string, number>();
  return units.map((unit) => {
    const segments = sluggedHeadingPath(unit.headingPath);
    const chain = segments.join(SEGMENT_SEPARATOR);
    const seen = (counts.get(chain) ?? 0) + 1;
    counts.set(chain, seen);
    return deriveSectionId(pagePath, unit.headingPath, seen);
  });
}
