/**
 * TRDD-WXJTXCAY increment 6 — the ONE pipeline from fetched page text to
 * sections and sectionIds.
 *
 * Direct read uses it now. Increment 8 search assembly MUST use it too, so the
 * ids direct read accepts are exactly the ids search returns. The id format is
 * public API: changing it is a breaking change (see the card).
 *
 * Pure: no network. Pipeline, in order: strip the injected blockquote and
 * widget sources, require a nonempty page, build the section tree, derive the
 * ids.
 *
 * THE RETURNED RANGES INDEX INTO THE RETURNED `text` (the STRIPPED text, as a
 * UTF-16 string index), NOT into the raw fetched body: stripping shifts the
 * offsets on most pages, so a consumer must always slice `text`.
 */

import { assertNonEmptyPageText, stripCcDocsPageText } from './page-text.js';
import { buildSectionTree, type SectionUnit } from './section-tree.js';
import { deriveSectionIds } from './section-id.js';

export interface ResolvedPageSections {
  /** The stripped page text; every unit's byteRange indexes into THIS string. */
  text: string;
  /** The section units, in tree (document) order. */
  units: SectionUnit[];
  /** The sectionId of each unit; `ids[i]` belongs to `units[i]`. */
  ids: string[];
}

export function resolvePageSections(canonicalUrl: string, rawText: string): ResolvedPageSections {
  const text = stripCcDocsPageText(rawText);
  assertNonEmptyPageText(canonicalUrl, text);
  const units = buildSectionTree(text);
  const ids = deriveSectionIds(new URL(canonicalUrl).pathname, units);
  return { text, units, ids };
}
