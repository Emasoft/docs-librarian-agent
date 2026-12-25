import { AppError, ErrorType } from "../../types/error.js";
import {
  CC_CHANGELOG_SEARCH_DEFAULT_LATEST,
  CC_DOCS_RESPONSE_CHAR_LIMIT,
  CC_DOCS_RESPONSE_SEPARATOR,
  JEV_CONFIG,
  PASS2_PAYLOAD_CAP_BYTES,
  WIDE_RECALL_CONFIG
} from "../../utils/constants.js";
import { EXTENDED_LEGEND_LINE, EXTENDED_SOURCE_LINE, extendedRevisionLine, layoutExtended } from "./cc-changelog-extended.js";
import { compareBlocks } from "./cc-docs-changelog.js";
const SEPARATOR = CC_DOCS_RESPONSE_SEPARATOR;
const NO_STRONG_NOTE = " [no strong match: the single best version]";
const LISTING_HEADER = "Versions found (read each one with the call on its line; page is the read page of its best hit):";
function internal(message) {
  return new AppError({ type: ErrorType.UNKNOWN, message: `Claude Code extended changelog search: internal invariant: ${message}` });
}
function groupByVersion(input) {
  const groups = /* @__PURE__ */ new Map();
  for (const sel of input.jev.selected) {
    const w = input.scored[sel.index];
    if (w === void 0) {
      throw internal(`selected window index ${sel.index} is outside the ${input.scored.length} scored windows.`);
    }
    const prev = groups.get(w.payload.version);
    if (prev === void 0) {
      groups.set(w.payload.version, { block: w.payload.block, score: w.score, windows: [w] });
    } else {
      prev.windows.push(w);
      prev.score = Math.max(prev.score, w.score);
    }
  }
  return [...groups.values()].sort((a, b) => b.score - a.score || compareBlocks(b.block, a.block));
}
function bestWindow(g) {
  return [...g.windows].sort((a, b) => b.score - a.score || a.payload.windowIndex - b.payload.windowIndex)[0];
}
function readPageOf(g, input) {
  const best = bestWindow(g);
  const { scope, badges } = input;
  const layout = layoutExtended([g.block], scope.allBlocks, scope.readmeEtag, badges, CC_DOCS_RESPONSE_CHAR_LIMIT);
  const page = layout.itemPage[best.payload.firstItem];
  if (page === void 0) {
    throw internal(`the first item ${best.payload.firstItem} of ${best.payload.label} of ${g.block.version} is outside its ${layout.kept.length} kept items.`);
  }
  return page;
}
function readCall(version, badges, page) {
  const parts = [`"version": ${JSON.stringify(version)}`, '"source": "extended"'];
  if (badges !== void 0) {
    parts.push(`"badges": ${JSON.stringify(badges)}`);
  }
  parts.push(`"page": ${page}`);
  return `get_claude_code_changelog {${parts.join(", ")}}`;
}
function olderSearchCall(input, nextOlder) {
  const parts = [`"query": ${JSON.stringify(input.query)}`, '"source": "extended"', `"toVersion": ${JSON.stringify(nextOlder)}`];
  if (input.badges !== void 0) {
    parts.push(`"badges": ${JSON.stringify(input.badges)}`);
  }
  return `search_claude_code_changelog {${parts.join(", ")}}`;
}
function headChunk(input) {
  const { scope, badges } = input;
  if (scope.searched.length === 0) {
    throw internal("no version was searched, yet a pool was scored.");
  }
  const newest = scope.searched[0].version;
  const oldest = scope.searched[scope.searched.length - 1].version;
  const span = newest === oldest ? `version ${newest}` : `versions ${newest} to ${oldest}`;
  const lines = [
    EXTENDED_SOURCE_LINE,
    EXTENDED_LEGEND_LINE,
    `Searched ${span} (${scope.searched.length} of ${scope.allBlocks.length} versions in the extended changelog)${badges === void 0 ? "" : `; badges ${badges.join(", ")}`}.`
  ];
  if (scope.readmeEtag !== null) {
    lines.push(extendedRevisionLine(scope.readmeEtag));
  }
  if (scope.stoppedBy !== null) {
    if (scope.nextOlder === null) {
      throw internal("the default scope stopped early but names no older version.");
    }
    const why = scope.stoppedBy === "count" ? `the default scope is the newest ${CC_CHANGELOG_SEARCH_DEFAULT_LATEST} versions` : `adding ${scope.nextOlder} would have pushed the scoring pool over its cap (${WIDE_RECALL_CONFIG.MAX_CANDIDATES} windows or ${PASS2_PAYLOAD_CAP_BYTES / (1024 * 1024)} MiB)`;
    lines.push(`Older versions were not searched: ${why}. Search ${scope.nextOlder} and older with ${olderSearchCall(input, scope.nextOlder)} (add fromVersion to narrow the range).`);
  }
  return lines.join("\n");
}
function partialBlock(g, shown, note) {
  const count = shown[0].payload.windowCount;
  const lines = [
    `## ${g.block.version} (completeness ${g.block.completeness})${note} [partly shown: windows ${shown.map((w) => w.payload.windowIndex).join(", ")} of ${count}; the call listed below reads the whole version]`
  ];
  for (const w of shown) {
    lines.push("", `### ${w.payload.label} (score ${w.score.toFixed(3)})`, w.payload.text);
  }
  return lines.join("\n");
}
const yesNo = (flag) => flag ? "yes" : "no";
function assembleExtendedChangelogSearch(input, opts = {}) {
  const charLimit = opts.charLimit ?? CC_DOCS_RESPONSE_CHAR_LIMIT;
  const cost = (chunk) => chunk.length + SEPARATOR.length;
  const matched = groupByVersion(input);
  const survivors = matched.slice(0, input.maxResults);
  if (survivors.length > JEV_CONFIG.MAX_RESULTS) {
    throw internal(`${survivors.length} versions survived the cut, above the selection cap ${JEV_CONFIG.MAX_RESULTS}.`);
  }
  const noStrongNote = input.jev.noStrongMatch ? NO_STRONG_NOTE : "";
  const head = headChunk(input);
  const listing = [
    LISTING_HEADER,
    ...survivors.map((g) => `- ${g.block.version} (completeness ${g.block.completeness}) | score ${g.score.toFixed(3)} | ${readCall(g.block.version, input.badges, readPageOf(g, input))}`)
  ].join("\n");
  const countsChunk = (shownCount, matchedCount) => [
    `Versions searched: ${input.scope.searched.length}. Windows scored: ${input.scored.length}, selected by Jev: ${input.jev.selected.length}. Versions matched: ${matchedCount}, selected: ${survivors.length} (maxResults ${input.maxResults}), shown with windows: ${shownCount}, all listed below. Weak match: ${yesNo(input.jev.weakMatch)}. No strong match: ${yesNo(input.jev.noStrongMatch)}.`,
    input.usage
  ].join("\n");
  const worst = countsChunk(survivors.length, input.jev.selected.length);
  const fixedCost = cost(head) + cost(worst) + cost(listing) - SEPARATOR.length;
  if (fixedCost > charLimit) {
    throw new AppError({
      type: ErrorType.INVALID_INPUT,
      message: `Claude Code extended changelog search: the fixed parts (${fixedCost} characters, the listing of the selected versions included) exceed the ${charLimit} limit; lower maxResults.`,
      suggestions: ["Lower maxResults."]
    });
  }
  let remaining = charLimit - fixedCost;
  const partials = [];
  for (const g of survivors) {
    const order = [...g.windows].sort((a, b) => b.score - a.score || a.payload.windowIndex - b.payload.windowIndex);
    let chosen = [];
    let chosenBlock = "";
    for (const w of order) {
      const trial = [...chosen, w].sort((a, b) => a.payload.windowIndex - b.payload.windowIndex);
      const block = partialBlock(g, trial, noStrongNote);
      if (cost(block) <= remaining) {
        chosen = trial;
        chosenBlock = block;
      }
    }
    if (chosen.length > 0) {
      remaining -= cost(chosenBlock);
      partials.push(chosenBlock);
    }
  }
  const output = [head, countsChunk(partials.length, matched.length), ...partials, listing].join(SEPARATOR);
  if (output.length > charLimit) {
    throw internal(`the assembled response is ${output.length} characters, above the ${charLimit} limit.`);
  }
  return output;
}
export {
  assembleExtendedChangelogSearch
};
