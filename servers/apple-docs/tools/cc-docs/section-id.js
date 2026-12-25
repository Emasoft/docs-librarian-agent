import { CC_DOCS_BASE_PATH } from "./live-index.js";
const EMPTY_SLUG_PLACEHOLDER = "_";
const ORDINAL_MARKER = "~";
const SEGMENT_SEPARATOR = "--";
const PAGE_SEPARATOR = "/";
const PAGE_EXTENSION = ".md";
function slugSegment(text) {
  let out = "";
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0;
    if (code >= 65 && code <= 90) {
      out += String.fromCharCode(code + 32);
    } else if (code >= 97 && code <= 122 || code >= 48 && code <= 57) {
      out += char;
    } else {
      out += "-";
    }
  }
  const trimmed = out.replace(/-+/g, "-").replace(/^-+/, "").replace(/-+$/, "");
  return trimmed.length > 0 ? trimmed : EMPTY_SLUG_PLACEHOLDER;
}
function pagePart(corpusRelativePath) {
  let relative = corpusRelativePath;
  if (relative.startsWith(CC_DOCS_BASE_PATH)) {
    relative = relative.slice(CC_DOCS_BASE_PATH.length);
  }
  if (relative.endsWith(PAGE_EXTENSION)) {
    relative = relative.slice(0, -PAGE_EXTENSION.length);
  }
  const segments = relative.split(PAGE_SEPARATOR).filter((segment) => segment.length > 0).map((segment) => slugSegment(segment));
  const slugged = segments.join(PAGE_SEPARATOR);
  return slugged.length > 0 ? slugged : EMPTY_SLUG_PLACEHOLDER;
}
function sluggedHeadingPath(headingPath) {
  return headingPath.map((heading) => slugSegment(heading));
}
function deriveSectionId(pagePath, headingPath, occurrence) {
  const page = pagePart(pagePath);
  const segments = sluggedHeadingPath(headingPath);
  if (segments.length === 0) {
    return page;
  }
  const last = segments.length - 1;
  const ordinal = occurrence > 1 ? `${ORDINAL_MARKER}${occurrence}` : "";
  const chain = segments.map((segment, index) => index === last ? `${segment}${ordinal}` : segment).join(SEGMENT_SEPARATOR);
  return `${page}${SEGMENT_SEPARATOR}${chain}`;
}
function deriveSectionIds(pagePath, units) {
  const counts = /* @__PURE__ */ new Map();
  return units.map((unit) => {
    const segments = sluggedHeadingPath(unit.headingPath);
    const chain = segments.join(SEGMENT_SEPARATOR);
    const seen = (counts.get(chain) ?? 0) + 1;
    counts.set(chain, seen);
    return deriveSectionId(pagePath, unit.headingPath, seen);
  });
}
export {
  deriveSectionId,
  deriveSectionIds,
  slugSegment
};
