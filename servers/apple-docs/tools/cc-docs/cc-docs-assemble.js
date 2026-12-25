import { AppError, ErrorType } from "../../types/error.js";
import {
  CC_DOCS_MAX_ENCODED_QUERY_CHARS,
  CC_DOCS_RESPONSE_CHAR_LIMIT,
  CC_DOCS_SEARCH_HEADER_PREFIX,
  JEV_CONFIG
} from "../../utils/constants.js";
import { windowText } from "./cc-docs-recall.js";
function ccDocsSearchHeader(query) {
  return `${CC_DOCS_SEARCH_HEADER_PREFIX}${JSON.stringify(query)}`;
}
function assertCcDocsQueryFits(query) {
  if (query.trim() === "") {
    throw new AppError({
      type: ErrorType.INVALID_INPUT,
      message: "Claude Code docs search: the query is blank (empty or whitespace only).",
      suggestions: ["Pass a query with non-whitespace text."]
    });
  }
  const encoded = JSON.stringify(query).length;
  if (encoded > CC_DOCS_MAX_ENCODED_QUERY_CHARS) {
    throw new AppError({
      type: ErrorType.INVALID_INPUT,
      message: `Claude Code docs search: the query is ${encoded} characters once JSON-encoded (escaped characters count twice, other control characters six times), above the ${CC_DOCS_MAX_ENCODED_QUERY_CHARS} limit.`,
      suggestions: ["Shorten the query."]
    });
  }
}
function ccDocsChangelogPointer(url, score) {
  return `Changelog: ${url} matched in pass 1 (score ${score.toFixed(3)}). Search versions with search_claude_code_changelog {"query": "...", "latest": N}; read with get_claude_code_changelog.`;
}
function bestMatchBand(score) {
  if (score >= JEV_CONFIG.WEAK_MATCH) {
    return "strong";
  }
  return score >= JEV_CONFIG.NO_STRONG_MATCH ? "weak" : "none";
}
function bestMatchLine(score) {
  return `Best match: ${bestMatchBand(score)} (best score ${score.toFixed(3)})`;
}
function assembleInlineOutput(input) {
  if (input.listed.length === 0) {
    throw new AppError({ type: ErrorType.UNKNOWN, message: "Claude Code docs search: internal invariant: no section to list." });
  }
  const lines = [
    ccDocsSearchHeader(input.query),
    bestMatchLine(input.bestScore),
    `Report: ${input.reportPath}  (grep it; full section text, code intact)`,
    ...input.listed.map(({ recalled, ranges }, i) => {
      const { section } = recalled;
      const where = [section.pageTitle, ...section.headingPath].join(" > ");
      return `${i + 1}. ${where} | ${section.id} | ${recalled.score.toFixed(3)} | report lines ${ranges.block.start}-${ranges.block.end} (best window ${ranges.bestWindow.start}-${ranges.bestWindow.end})`;
    })
  ];
  if (input.changelogPointer !== null) {
    lines.push(input.changelogPointer);
  }
  const top = input.listed[0];
  const output = [
    lines.join("\n"),
    `Best-scoring part of #1 (${top.recalled.bestWindow.label}; the answer may be elsewhere in the section, see report lines ${top.ranges.block.start}-${top.ranges.block.end}):
${windowText(top.recalled, top.recalled.bestWindow)}`,
    input.usage
  ].join("\n\n");
  if (output.length > CC_DOCS_RESPONSE_CHAR_LIMIT) {
    throw new AppError({
      type: ErrorType.UNKNOWN,
      message: `Claude Code docs search: internal invariant: the inline output is ${output.length} characters, above the ${CC_DOCS_RESPONSE_CHAR_LIMIT} limit.`
    });
  }
  return output;
}
export {
  assembleInlineOutput,
  assertCcDocsQueryFits,
  bestMatchBand,
  bestMatchLine,
  ccDocsChangelogPointer,
  ccDocsSearchHeader
};
