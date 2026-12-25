import { AppError, ErrorType } from "../../types/error.js";
import { CC_DOCS_CHANGELOG_URL, CC_DOCS_RESPONSE_CHAR_LIMIT, WIDE_RECALL_CONFIG } from "../../utils/constants.js";
import {
  fetchClaudeCodeDocPage,
  fetchLiveIndex,
  validateCcDocsUrl
} from "./live-index.js";
import { resolvePageSections } from "./page-sections.js";
import { deriveSectionId } from "./section-id.js";
async function fetchWithinDeadline(canonical, options, ifModifiedSince) {
  const deadlineMs = options.deadlineMs ?? WIDE_RECALL_CONFIG.DEADLINE_MS;
  const controller = new AbortController();
  const signal = options.signal ? AbortSignal.any([controller.signal, options.signal]) : controller.signal;
  let timer;
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(
        new AppError({
          type: ErrorType.TIMEOUT,
          message: `Claude Code docs direct read exceeded the whole-call deadline (${deadlineMs} ms) for ${canonical}`,
          suggestions: ["Retry the call; the deadline bounds the whole read and no partial text is returned."]
        })
      );
    }, deadlineMs);
  });
  const run = async () => {
    const fetchOptions = { fetchImpl: options.fetchImpl, signal };
    const index = await fetchLiveIndex(fetchOptions);
    if (!index.pages.some((page) => page.url === canonical)) {
      throw new AppError({
        type: ErrorType.NOT_FOUND,
        message: `Claude Code docs page is not in the current Claude Code docs index: ${canonical}`,
        suggestions: ["Re-run search_claude_code_docs to get a page URL that is in the current index."]
      });
    }
    const fetched = await fetchClaudeCodeDocPage(canonical, { ...fetchOptions, ifModifiedSince });
    return {
      resolved: fetched.notModified ? null : resolvePageSections(canonical, fetched.text),
      lastModified: fetched.lastModified,
      notModified: fetched.notModified
    };
  };
  try {
    return await Promise.race([run(), deadline]);
  } finally {
    clearTimeout(timer);
  }
}
async function fetchResolvedCcDocPage(canonical, options = {}) {
  const { resolved } = await fetchWithinDeadline(canonical, options, void 0);
  if (resolved === null) {
    throw new AppError({ type: ErrorType.UNKNOWN, message: `Claude Code docs page ${canonical}: an unconditional fetch returned no body (internal invariant).` });
  }
  return resolved;
}
function fetchChangelogPage(canonical, options = {}) {
  return fetchWithinDeadline(canonical, options, options.ifModifiedSince);
}
const CAPPED_READ_MAX_LISTED_IDS = 40;
function capWholePageRead(canonical, resolved) {
  const limit = CC_DOCS_RESPONSE_CHAR_LIMIT;
  const { text, units, ids } = resolved;
  if (text.length <= limit) {
    return text;
  }
  let fit = 0;
  while (fit < units.length && units[fit].byteRange.end <= limit) {
    fit++;
  }
  const firstUnitOver = fit === 0;
  const kept = firstUnitOver ? 1 : fit;
  const note = firstUnitOver ? `Note: the first section (${ids[0]}) alone is ${units[0].byteRange.end} characters, above the ${limit}-character response limit; it is returned whole, never cut.` : void 0;
  if (kept >= units.length) {
    return note === void 0 ? text : `${text}${text.endsWith("\n") ? "" : "\n"}
${note}
`;
  }
  const body = text.slice(0, units[kept - 1].byteRange.end);
  const remaining = ids.slice(kept);
  const listed = remaining.slice(0, CAPPED_READ_MAX_LISTED_IDS);
  const lines = [
    "---",
    ...note === void 0 ? [] : [note],
    `Truncated: this page is ${text.length} characters, above the ${limit}-character response limit; returned the first ${kept} of ${units.length} sections whole. The remaining ${remaining.length} sectionIds:`,
    ...listed.map((id) => `- ${id}`),
    // WHY a pointer and not the full list: the spec asks for a short list, and an uncapped list on a page with hundreds of sections could itself pass the limit.
    ...remaining.length > listed.length ? [`- ... and ${remaining.length - listed.length} more; search_claude_code_docs returns their sectionIds.`] : [],
    `Read the next one: docs-librarian get_claude_code_doc_content --url ${canonical} --sectionId ${remaining[0]}`
  ];
  const separator = body.endsWith("\n\n") ? "" : body.endsWith("\n") ? "\n" : "\n\n";
  return `${body}${separator}${lines.join("\n")}
`;
}
async function readClaudeCodeDoc(url, sectionId, options = {}) {
  const canonical = validateCcDocsUrl(url);
  if (canonical === CC_DOCS_CHANGELOG_URL) {
    throw new AppError({
      type: ErrorType.INVALID_INPUT,
      message: "The Claude Code changelog is about 1.1 MB; read specific versions with get_claude_code_changelog (latest, version, or fromVersion/toVersion).",
      suggestions: [
        'Call get_claude_code_changelog {"latest": 2}, {"version": "X.Y.Z"} or {"fromVersion": "X.Y.Z", "toVersion": "X.Y.Z"}.'
      ]
    });
  }
  const resolved = await fetchResolvedCcDocPage(canonical, options);
  if (sectionId === void 0) {
    return capWholePageRead(canonical, resolved);
  }
  const i = resolved.ids.findIndex((id) => id === sectionId);
  if (i === -1) {
    const bareSlug = deriveSectionId(new URL(canonical).pathname, [], 1);
    const suggestions = [
      "Omit sectionId to read the whole page.",
      "Re-run search_claude_code_docs to get the current sectionIds.",
      "A level-2 heading whose children are promoted has no own section; read its children's ids."
    ];
    if (sectionId === bareSlug) {
      suggestions.push(
        "This page has no text before its first section, so its bare page slug names no section; read a section by its sectionId, or omit sectionId to read the whole page."
      );
    }
    throw new AppError({
      type: ErrorType.NOT_FOUND,
      message: `Claude Code docs section "${sectionId}" not found on ${canonical} (${resolved.units.length} sections on the page)`,
      suggestions
    });
  }
  const { start, end } = resolved.units[i].byteRange;
  return resolved.text.slice(start, end);
}
export {
  fetchChangelogPage,
  fetchResolvedCcDocPage,
  readClaudeCodeDoc
};
