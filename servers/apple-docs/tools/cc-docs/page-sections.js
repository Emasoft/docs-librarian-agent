import { assertNonEmptyPageText, stripCcDocsPageText } from "./page-text.js";
import { buildSectionTree } from "./section-tree.js";
import { deriveSectionIds } from "./section-id.js";
import { AppError, ErrorType } from "../../types/error.js";
function resolvePageSections(canonicalUrl, rawText) {
  const text = stripCcDocsPageText(rawText);
  assertNonEmptyPageText(canonicalUrl, text);
  const tree = buildSectionTree(text);
  const introEnd = tree.length > 0 ? tree[0].byteRange.start : text.length;
  const intro = text.slice(0, introEnd);
  const units = intro.trim().length > 0 ? [{ headingPath: [], body: intro, byteRange: { start: 0, end: introEnd }, level: 1, parentStart: null }, ...tree] : tree;
  const ids = deriveSectionIds(new URL(canonicalUrl).pathname, units);
  const indexByStart = new Map(units.map((u, i) => [u.byteRange.start, i]));
  const parentIds = units.map((u, i) => {
    if (u.parentStart === null) {
      return null;
    }
    const parentIndex = indexByStart.get(u.parentStart);
    if (parentIndex === void 0) {
      throw new AppError({
        type: ErrorType.UNKNOWN,
        message: `Claude Code docs page sections: internal invariant: the level-3 unit ${ids[i]} of ${canonicalUrl} links to a lead starting at ${u.parentStart}, but no unit starts there.`
      });
    }
    return ids[parentIndex];
  });
  return { text, units, ids, parentIds };
}
export {
  resolvePageSections
};
