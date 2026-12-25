import { AppError, ErrorType } from "../../types/error.js";
import {
  CC_CHANGELOG_SEARCH_DEFAULT_LATEST,
  CC_DOCS_CHANGELOG_URL,
  CC_DOCS_RESPONSE_CHAR_LIMIT,
  CC_DOCS_RESPONSE_SEPARATOR,
  JEV_CONFIG
} from "../../utils/constants.js";
import {
  applyBulletFilters,
  hasBulletFilter,
  assertBulletFilterArgs,
  assertSourceArgs,
  assertDateArgs,
  assertVersionArgs,
  compareBlocks,
  datesClause,
  filtersClause,
  hasDateBound,
  invalidInput,
  select
} from "./cc-docs-changelog.js";
import { assembleExtendedChangelogSearch } from "./cc-changelog-extended-assemble.js";
import { scoreExtendedChangelog } from "./cc-changelog-extended-search.js";
import { assertSelectedHaveText, loadChangelogBlocks } from "./cc-docs-changelog-cache.js";
import { measureRow, scoreJevPool, windowToJevRow } from "./cc-docs-pass2.js";
import { buildScoringWindows, DEFAULT_ROW_CAP_BYTES } from "./scoring-windows.js";
const SEPARATOR = CC_DOCS_RESPONSE_SEPARATOR;
const CHANGELOG_POOL_MESSAGES = {
  messagePrefix: "Claude Code changelog search",
  emptyMessage: "Claude Code changelog search found no scoring windows in the selected versions; nothing to score.",
  poolWhat: "the pool of scoring windows",
  entryNoun: "windows",
  payloadWhat: "the pool payload",
  dropSentence: "Scoring fewer than every window would silently drop versions Jev must see.",
  suggestion: "Search fewer versions: pass latest N, a fromVersion/toVersion range, fromDate/toDate or one version."
};
function validateSearchRequest(request) {
  const { latest, version, fromVersion, toVersion, allVersions, maxResults } = request;
  if (request.page !== void 0) {
    throw invalidInput("page is not accepted by search_claude_code_changelog: paging is read-side only.", [
      'Search without page, then read the pages of a version with get_claude_code_changelog {"version": "X.Y.Z", "source": "extended", "page": N}.'
    ]);
  }
  assertSourceArgs(request);
  const range = fromVersion !== void 0 || toVersion !== void 0;
  const modes = [latest !== void 0, version !== void 0, range, allVersions === true].filter(Boolean).length;
  if (modes > 1) {
    throw invalidInput("More than one version scope given: latest, version, fromVersion/toVersion and allVersions are mutually exclusive.", [
      'Pass at most one of {"latest": N}, {"version": "X.Y.Z"}, {"fromVersion": "X.Y.Z", "toVersion": "X.Y.Z"} or {"allVersions": true}; with none, the newest versions are searched.'
    ]);
  }
  if (latest !== void 0 && (!Number.isInteger(latest) || latest < 1)) {
    throw invalidInput("latest must be an integer of at least 1.", ['Pass {"latest": N} with N >= 1, or {"allVersions": true}.']);
  }
  assertVersionArgs({ version, fromVersion, toVersion });
  assertDateArgs(request);
  assertBulletFilterArgs(request);
  if (maxResults !== void 0 && (!Number.isInteger(maxResults) || maxResults < 1 || maxResults > JEV_CONFIG.MAX_RESULTS)) {
    throw invalidInput(`maxResults must be an integer from 1 to ${JEV_CONFIG.MAX_RESULTS}.`, ["Lower maxResults."]);
  }
}
function selectionOf(request) {
  const { latest, version, fromVersion, toVersion, allVersions, fromDate, toDate } = request;
  if (allVersions === true) {
    return { fromDate, toDate };
  }
  if (version !== void 0 || fromVersion !== void 0 || toVersion !== void 0) {
    return { version, fromVersion, toVersion, fromDate, toDate };
  }
  if (latest === void 0 && hasDateBound(request)) {
    return { fromDate, toDate };
  }
  return { latest: latest ?? CC_CHANGELOG_SEARCH_DEFAULT_LATEST, fromDate, toDate };
}
function scopeSentence(request, selected, total) {
  const clauses = `${hasDateBound(request) ? `; ${datesClause(request)}` : ""}${filtersClause(request)}`;
  const withClauses = (sentence) => clauses === "" ? sentence : `${sentence.slice(0, -1)}${clauses}.`;
  const newest = selected[0].version;
  const oldest = selected[selected.length - 1].version;
  const span = `${newest} to ${oldest}`;
  if (request.version !== void 0) {
    return withClauses(`Searched version ${newest}.`);
  }
  const isRange = request.fromVersion !== void 0 || request.toVersion !== void 0;
  if (isRange) {
    return withClauses(`Searched versions ${span} (${selected.length} of ${total}, fromVersion ${request.fromVersion ?? "oldest"} to toVersion ${request.toVersion ?? "newest"}).`);
  }
  if (request.allVersions === true && !hasDateBound(request) || selected.length === total) {
    return withClauses(`Searched all ${total} versions, ${span}.`);
  }
  if (request.latest !== void 0) {
    if (hasDateBound(request) && selected.length < request.latest) {
      return withClauses(`Searched versions ${span} (${selected.length} in the dates, latest ${request.latest} requested, of ${total}).`);
    }
    return withClauses(`Searched versions ${span} (latest ${request.latest} of ${total}).`);
  }
  if (hasDateBound(request)) {
    return withClauses(`Searched versions ${span} (${selected.length} of ${total}).`);
  }
  return `Searched versions ${span} (latest ${CC_CHANGELOG_SEARCH_DEFAULT_LATEST} of ${total})${clauses}; pass allVersions: true or a range to search older versions.`;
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
function internal(message) {
  return new AppError({ type: ErrorType.UNKNOWN, message: `Claude Code changelog search: internal invariant: ${message}` });
}
const yesNo = (flag) => flag ? "yes" : "no";
const listHeader = "Versions not shown whole (read each one with the instruction on its line):";
function readCall(version, filters) {
  const parts = [`"version": ${JSON.stringify(version)}`];
  if (filters?.tags !== void 0 && filters.tags.length > 0) {
    parts.push(`"tags": ${JSON.stringify(filters.tags)}`);
  }
  if (filters?.categories !== void 0 && filters.categories.length > 0) {
    parts.push(`"categories": ${JSON.stringify(filters.categories)}`);
  }
  return `get_claude_code_changelog {${parts.join(", ")}}`;
}
const listingLine = (g, filters) => `- ${g.block.version} (${g.block.dateLine}) | score ${g.score.toFixed(3)} | ${readCall(g.block.version, filters)}`;
const windowText = (w) => w.payload.prefix + w.payload.block.text.slice(w.payload.range.start, w.payload.range.end);
function partialBlock(g, shown, note, filtered) {
  const M = shown[0].payload.windowCount;
  const lines = [
    `## ${g.block.version}${note} [partly shown: windows ${shown.map((w) => w.payload.windowIndex).join(", ")} of ${M}; the ${filtered ? "filtered" : "whole"} version is ${g.block.text.length.toLocaleString("en-US")} characters, listed below]`
  ];
  for (const w of shown) {
    const { range } = w.payload;
    if (range.start < 0 || range.end > g.block.text.length || range.start > range.end) {
      throw internal(`the window ${w.payload.windowIndex} of ${g.block.version} has the range ${range.start}..${range.end}, outside the block (${g.block.text.length} characters).`);
    }
    lines.push("", `### window ${w.payload.windowIndex}/${M} (score ${w.score.toFixed(3)})`, windowText(w));
  }
  return lines.join("\n");
}
function assembleChangelogSearch(input, opts = {}) {
  const charLimit = opts.charLimit ?? CC_DOCS_RESPONSE_CHAR_LIMIT;
  const cost = (chunk) => chunk.length + SEPARATOR.length;
  const matched = groupByVersion(input);
  const survivors = matched.slice(0, input.maxResults);
  if (survivors.length > JEV_CONFIG.MAX_RESULTS) {
    throw internal(`${survivors.length} versions survived the cut, above the selection cap ${JEV_CONFIG.MAX_RESULTS}.`);
  }
  const noStrongNote = input.jev.noStrongMatch ? " [no strong match: the single best version]" : "";
  const wholeBlock = (g) => [`## ${g.block.version} (${g.block.dateLine}) | score ${g.score.toFixed(3)}${noStrongNote}`, "", g.block.text].join("\n");
  const countsChunk = (whole2, partly, listed2, matchedCount) => [
    `Versions searched: ${input.versionsSearched}. Windows scored: ${input.scored.length}, selected by Jev: ${input.jev.selected.length}. Versions matched: ${matchedCount}, selected: ${survivors.length} (maxResults ${input.maxResults}), shown whole: ${whole2}, shown partly: ${partly}, listed: ${listed2}. Weak match: ${yesNo(input.jev.weakMatch)}. No strong match: ${yesNo(input.jev.noStrongMatch)}.`,
    input.usage
  ].join("\n");
  const worst = countsChunk(survivors.length, survivors.length, survivors.length, input.jev.selected.length);
  const fixedCost = cost(input.scope) + cost(worst) + cost(listHeader) - SEPARATOR.length;
  const filtered = input.filters !== void 0 && hasBulletFilter(input.filters);
  const listAllCost = survivors.reduce((sum, g) => sum + 1 + listingLine(g, input.filters).length, 0);
  if (fixedCost + listAllCost > charLimit) {
    throw new AppError({
      type: ErrorType.INVALID_INPUT,
      message: `Claude Code changelog search: the fixed parts (${fixedCost} characters) plus the listing of the selected versions (${listAllCost} characters) exceed the ${charLimit} limit; lower maxResults.`,
      suggestions: ["Lower maxResults."]
    });
  }
  let remaining = charLimit - fixedCost - listAllCost;
  const whole = /* @__PURE__ */ new Set();
  for (const g of survivors) {
    const c = cost(wholeBlock(g));
    if (c <= remaining) {
      remaining -= c;
      whole.add(g);
    }
  }
  for (const g of whole) {
    remaining += 1 + listingLine(g, input.filters).length;
  }
  const partials = /* @__PURE__ */ new Map();
  for (const g of survivors) {
    if (whole.has(g)) {
      continue;
    }
    const order = [...g.windows].sort((a, b) => b.score - a.score || a.payload.windowIndex - b.payload.windowIndex);
    let chosen = [];
    let chosenBlock = "";
    for (const w of order) {
      const trial = [...chosen, w].sort((a, b) => a.payload.windowIndex - b.payload.windowIndex);
      const block = partialBlock(g, trial, noStrongNote, filtered);
      if (cost(block) <= remaining) {
        chosen = trial;
        chosenBlock = block;
      }
    }
    if (chosen.length > 0) {
      remaining -= cost(chosenBlock);
      partials.set(g, chosenBlock);
    }
  }
  const listed = survivors.filter((g) => !whole.has(g));
  const chunks = [
    input.scope,
    countsChunk(whole.size, partials.size, listed.length, matched.length),
    ...survivors.flatMap((g) => whole.has(g) ? [wholeBlock(g)] : partials.has(g) ? [partials.get(g)] : []),
    ...listed.length > 0 ? [[listHeader, ...listed.map((g) => listingLine(g, input.filters))].join("\n")] : []
  ];
  const output = chunks.join(SEPARATOR);
  if (output.length > charLimit) {
    throw internal(`the assembled response is ${output.length} characters, above the ${charLimit} limit.`);
  }
  return output;
}
async function searchClaudeCodeChangelog(query, request, opts = {}) {
  opts.signal?.throwIfAborted();
  validateSearchRequest(request);
  const maxResults = request.maxResults ?? JEV_CONFIG.DEFAULT_MAX_RESULTS;
  if (request.source === "extended") {
    const { scored: scored2, jev: jev2, usage: usage2, scope } = await scoreExtendedChangelog(query, request, opts);
    return assembleExtendedChangelogSearch({ query, badges: request.badges, scope, scored: scored2, jev: jev2, usage: usage2, maxResults }, { charLimit: opts.charLimit });
  }
  const { blocks, warnings } = await loadChangelogBlocks(selectionOf(request), { fetchImpl: opts.fetchImpl, signal: opts.signal, cacheDir: opts.cacheDir });
  const selected = select(blocks, selectionOf(request));
  assertSelectedHaveText(selected);
  const { kept, notes } = applyBulletFilters(selected, request);
  const pool = [];
  for (const block of kept) {
    const page = { title: "Claude Code changelog", url: CC_DOCS_CHANGELOG_URL, summary: `Released ${block.dateLine}`, topicPaths: [] };
    const measure = (evidence, label) => measureRow(windowToJevRow(page, [block.version], evidence, label));
    const windows = buildScoringWindows(block.text, { start: 0, end: block.text.length }, { measureRow: measure, rowCapBytes: DEFAULT_ROW_CAP_BYTES });
    for (const w of windows) {
      const row = windowToJevRow(page, [block.version], w.text, w.label);
      const rowBytes = measureRow(row);
      if (rowBytes > DEFAULT_ROW_CAP_BYTES) {
        throw internal(`the scoring row of ${block.version} (${w.label}) is ${rowBytes} B, above the row cap (${DEFAULT_ROW_CAP_BYTES} B).`);
      }
      pool.push({
        payload: { version: block.version, windowIndex: w.windowIndex, windowCount: w.windowCount, label: w.label, range: w.range, prefix: w.prefix, block },
        row,
        rowBytes
      });
    }
  }
  const { scored, jev, usage } = await scoreJevPool(query, pool, {
    ...opts,
    source: "cc-changelog-block",
    messages: CHANGELOG_POOL_MESSAGES
  });
  return assembleChangelogSearch(
    { scope: [scopeSentence(request, selected, blocks.length), ...warnings, ...notes].join("\n"), versionsSearched: kept.length, scored, jev, usage, maxResults, filters: { tags: request.tags, categories: request.categories } },
    { charLimit: opts.charLimit }
  );
}
export {
  assembleChangelogSearch,
  scopeSentence,
  searchClaudeCodeChangelog,
  validateSearchRequest
};
