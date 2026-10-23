/**
 * TRDD-WXJTXCAY increment 6 — the ONE pipeline from fetched page text to
 * sections and sectionIds.
 *
 * Direct read uses it now. Increment 8 search assembly MUST use it too, so the
 * ids direct read accepts are exactly the ids search returns. The id format is
 * public API: changing it is a breaking change (see the card).
 *
 * Pure: no network. Pipeline, in order: strip the injected blockquote and
 * widget sources, require a nonempty page, build the section tree, prepend the
 * intro unit (work order section 7: the text before the first unit, id = the
 * bare page slug; buildSectionTree alone never yields it), derive the ids.
 *
 * THE RETURNED RANGES INDEX INTO THE RETURNED `text` (the STRIPPED text, as a
 * UTF-16 string index), NOT into the raw fetched body: stripping shifts the
 * offsets on most pages, so a consumer must always slice `text`.
 */

import { assertNonEmptyPageText, stripCcDocsPageText } from './page-text.js';
import { buildSectionTree, type SectionUnit } from './section-tree.js';
import { deriveSectionIds } from './section-id.js';
import { AppError, ErrorType } from '../../types/error.js';

export interface ResolvedPageSections {
  /** The stripped page text; every unit's byteRange indexes into THIS string. */
  text: string;
  /** The section units, in tree (document) order. */
  units: SectionUnit[];
  /** The sectionId of each unit; `ids[i]` belongs to `units[i]`. */
  ids: string[];
  /**
   * The sectionId of each unit's level-2 lead unit; `parentIds[i]` belongs to `units[i]`. null for the intro,
   * level-2 units and a level-3 promoted under an empty-lead level-2 (no lead unit exists).
   */
  parentIds: (string | null)[];
}

export function resolvePageSections(canonicalUrl: string, rawText: string): ResolvedPageSections {
  const text = stripCcDocsPageText(rawText);
  assertNonEmptyPageText(canonicalUrl, text);
  const tree = buildSectionTree(text);
  // Work order section 7, rules 2-4: the intro runs from 0 to the tree's first unit start (or the
  // end of the text), read from the tree and never from a fresh heading scan, so fences, HTML blocks,
  // level-3-first pages and anchor lines keep the tree's own rules. Whitespace-only range: no unit.
  // trim() drops every ECMAScript whitespace character (NBSP and BOM included) but not zero-width
  // characters (U+200B-U+200D, U+2060); an intro holding only those would still be emitted, accepted
  // because the 2026-10-23 corpus has none.
  const introEnd = tree.length > 0 ? tree[0].byteRange.start : text.length;
  const intro = text.slice(0, introEnd);
  const units: SectionUnit[] =
    intro.trim().length > 0
      ? [{ headingPath: [], body: intro, byteRange: { start: 0, end: introEnd }, level: 1, parentStart: null }, ...tree]
      : tree;
  const ids = deriveSectionIds(new URL(canonicalUrl).pathname, units);
  // The tree links by byteRange.start (SectionUnit.parentStart) because it has no ids; resolve to ids here.
  const indexByStart = new Map<number, number>(units.map((u, i) => [u.byteRange.start, i]));
  const parentIds = units.map((u, i) => {
    if (u.parentStart === null) {
      return null;
    }
    const parentIndex = indexByStart.get(u.parentStart);
    if (parentIndex === undefined) {
      throw new AppError({
        type: ErrorType.UNKNOWN,
        message: `Claude Code docs page sections: internal invariant: the level-3 unit ${ids[i]} of ${canonicalUrl} links to a lead starting at ${u.parentStart}, but no unit starts there.`,
      });
    }
    return ids[parentIndex];
  });
  return { text, units, ids, parentIds };
}
