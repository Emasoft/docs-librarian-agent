import { AppError, ErrorType } from "../../types/error.js";
import { CC_DOCS_RESPONSE_CHAR_LIMIT, JEV_CONFIG } from "../../utils/constants.js";
import { assertSelectedHaveText, loadChangelogBlocks } from "./cc-docs-changelog-cache.js";
const VERSION_LINE = /^\*\*(\d+)\.(\d+)\.(\d+)\*\*$/;
const VERSION_SHAPED_LINE = /^\s*\*\*\s*v?\d+(?:\.\d+){1,3}(?:[-+][0-9A-Za-z.-]+)?(?:\s*\([^)]*\))?\s*\*\*\s*$/;
const VERSION_HEADING_LINE = /^ {0,3}#{1,6}\s+v?\d+\.\d+/;
const FENCE_LINE = /^ {0,3}(`{3,}|~{3,})(.*)$/;
const VERSION_ARG = /^\d+\.\d+\.\d+$/;
const PARTIAL_ARG = /^\d+\.\d+$/;
function compareBlocks(a, b) {
  return a.major - b.major || a.minor - b.minor || a.patch - b.patch;
}
function newestVersions(blocks, n) {
  return new Set([...blocks].sort((a, b) => compareBlocks(b, a)).slice(0, n).map((b) => b.version));
}
function versionScopeOf(request) {
  const { latest, version, fromVersion, toVersion, fromDate, toDate } = request;
  return { latest, version, fromVersion, toVersion, fromDate, toDate };
}
function parseVersion(version) {
  const [major, minor, patch] = version.split(".").map(Number);
  return { major, minor, patch };
}
function parseBound(value) {
  const parts = value.split(".").map(Number);
  return { major: parts[0], minor: parts[1], patch: parts.length === 3 ? parts[2] : null };
}
function fromEdge(from) {
  return { major: from.major, minor: from.minor, patch: from.patch ?? 0 };
}
function isAboveTo(version, to) {
  if (to.patch === null) {
    return version.major - to.major > 0 || version.major === to.major && version.minor > to.minor;
  }
  return compareBlocks(version, { major: to.major, minor: to.minor, patch: to.patch }) > 0;
}
const DATE_ARG = /^(\d{4})-(\d{2})-(\d{2})$/;
const PAGE_DATE_LINE = /^([A-Za-z]+) (\d{1,2}), (\d{4})$/;
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
function toYmd(year, month, day) {
  if (month < 1 || month > 12 || day < 1) {
    return null;
  }
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const daysInMonth = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
  return day > daysInMonth ? null : year * 1e4 + month * 100 + day;
}
function parseDateArg(name, value) {
  const m = DATE_ARG.exec(value);
  const parsed = m === null ? null : toYmd(Number(m[1]), Number(m[2]), Number(m[3]));
  if (parsed === null) {
    throw invalidInput(`${name} "${value}" is not a date: use YYYY-MM-DD with a real calendar date, e.g. 2026-10-27.`, ["Both date bounds are inclusive and use the YYYY-MM-DD form; 2026-02-30 and 26-10-01 are rejected."]);
  }
  return parsed;
}
function assertDateArgs(request) {
  const from = request.fromDate === void 0 ? void 0 : parseDateArg("fromDate", request.fromDate);
  const to = request.toDate === void 0 ? void 0 : parseDateArg("toDate", request.toDate);
  if (from !== void 0 && to !== void 0 && from > to) {
    throw invalidInput("fromDate must be <= toDate.", ["Swap the two bounds; both are inclusive and the earlier date goes in fromDate."]);
  }
}
function hasDateBound(request) {
  return request.fromDate !== void 0 || request.toDate !== void 0;
}
function datesClause(request) {
  return `dates ${request.fromDate ?? "earliest"} to ${request.toDate ?? "latest"}`;
}
function blockDate(block) {
  const m = PAGE_DATE_LINE.exec(block.dateLine.trim());
  const month = m === null ? -1 : MONTHS.indexOf(m[1]);
  const parsed = m === null || month < 0 ? null : toYmd(Number(m[3]), month + 1, Number(m[2]));
  if (parsed === null) {
    throw new AppError({
      type: ErrorType.PARSE_ERROR,
      message: `Version ${block.version} on the Claude Code changelog page has a date line that is not "Month D, YYYY": ${JSON.stringify(block.dateLine)}; the date filter cannot place it.`,
      suggestions: ["The page format may have changed; report it. Without fromDate and toDate the page still reads. The full page is at https://code.claude.com/docs/en/changelog."]
    });
  }
  return parsed;
}
function inDates(block, request) {
  const date = blockDate(block);
  return (request.fromDate === void 0 || date >= parseDateArg("fromDate", request.fromDate)) && (request.toDate === void 0 || date <= parseDateArg("toDate", request.toDate));
}
const CATEGORIES = ["Added", "Changed", "Improved", "Fixed"];
const HEADING_LINE = /^\*\*([^*]+)\*\*$/;
const BUG_FIXES_HEADING = /^\d+ bug fixes?$/;
const IMPROVEMENTS_HEADING = /^\d+ improvements?$/;
const BULLET_TAG = /^\\?\[([^\]\\\n]+)\\?\]/;
function categoryOf(name) {
  const lower = name.trim().toLowerCase();
  const exact = CATEGORIES.find((c) => c.toLowerCase() === lower);
  if (exact !== void 0) {
    return exact;
  }
  if (BUG_FIXES_HEADING.test(lower)) {
    return "Fixed";
  }
  return IMPROVEMENTS_HEADING.test(lower) ? "Improved" : null;
}
function parseBlock(block) {
  const lines = block.text.split("\n");
  const header = [lines[0]];
  const groups = [];
  let current = null;
  for (const line of lines.slice(1)) {
    const heading = HEADING_LINE.exec(line.trimEnd());
    if (heading !== null) {
      current = { heading: line.trim(), category: categoryOf(heading[1]), bullets: [] };
      groups.push(current);
    } else if (line.startsWith("* ")) {
      if (current === null) {
        current = { heading: null, category: null, bullets: [] };
        groups.push(current);
      }
      current.bullets.push(line);
    } else if (current !== null && current.bullets.length > 0) {
      current.bullets[current.bullets.length - 1] += `
${line}`;
    } else if (current === null) {
      header.push(line);
    } else if (line.trim() !== "") {
      throw new AppError({
        type: ErrorType.PARSE_ERROR,
        message: `Version ${block.version} on the Claude Code changelog page has text under a category heading that is not a bullet: ${JSON.stringify(line)}; the tag and category filters cannot place it.`,
        suggestions: ["The page format may have changed; report it. Without tags and categories the page still reads."]
      });
    }
  }
  return { header: header.join("\n").trimEnd(), groups };
}
function renderParsed(header, groups) {
  const parts = [header];
  for (const g of groups) {
    const bullets = g.bullets.map((b) => b.trimEnd()).join("\n");
    parts.push(g.heading === null ? bullets : `${g.heading}

${bullets}`);
  }
  return parts.join("\n\n");
}
function bulletTag(bullet) {
  const m = BULLET_TAG.exec(bullet.slice(2));
  return m === null ? null : m[1].trim();
}
const normalised = (values) => (values ?? []).map((v) => v.trim().toLowerCase());
function filterBlockBullets(block, filters) {
  const tags = normalised(filters.tags);
  const categories = normalised(filters.categories);
  if (tags.length === 0 && categories.length === 0) {
    return block;
  }
  const { header, groups } = parseBlock(block);
  const kept = [];
  for (const g of groups) {
    if (categories.length > 0 && (g.category === null || !categories.includes(g.category.toLowerCase()))) {
      continue;
    }
    const bullets = tags.length === 0 ? g.bullets : g.bullets.filter((b) => {
      const tag = bulletTag(b);
      return tag !== null && tags.includes(tag.toLowerCase());
    });
    if (bullets.length > 0) {
      kept.push({ ...g, bullets });
    }
  }
  return kept.length === 0 ? null : { ...block, text: renderParsed(header, kept) };
}
function assertBulletFilterArgs(request) {
  const { tags, categories } = request;
  if (tags !== void 0 && (tags.length === 0 || tags.some((t) => t.trim() === ""))) {
    throw invalidInput("tags must be a non-empty list of non-blank tag names.", ['Pass {"tags": ["VSCode"]}; a tag is the bracketed word at the start of a bullet, e.g. [VSCode], given without brackets.']);
  }
  if (categories !== void 0) {
    const unknown = categories.filter((c) => !CATEGORIES.some((k) => k.toLowerCase() === c.trim().toLowerCase()));
    if (categories.length === 0 || unknown.length > 0) {
      throw invalidInput(`categories ${JSON.stringify(unknown.length > 0 ? unknown : categories)} not accepted: use ${CATEGORIES.join(", ")} (case-insensitive).`, ['Fixed also matches the page headings "N bug fixes" and Improved matches "N improvements".']);
    }
  }
}
function hasBulletFilter(request) {
  return (request.tags?.length ?? 0) > 0 || (request.categories?.length ?? 0) > 0;
}
function filtersClause(request) {
  const clauses = [];
  if (request.tags !== void 0 && request.tags.length > 0) {
    clauses.push(`tags ${request.tags.join(", ")}`);
  }
  if (request.categories !== void 0 && request.categories.length > 0) {
    clauses.push(`categories ${request.categories.join(", ")}`);
  }
  return clauses.map((c) => `; ${c}`).join("");
}
const versionsOf = (n) => `${n} version${n === 1 ? "" : "s"}`;
function tagsPresent(blocks) {
  const counts = /* @__PURE__ */ new Map();
  for (const b of blocks) {
    for (const g of parseBlock(b).groups) {
      for (const bullet of g.bullets) {
        const tag = bulletTag(bullet);
        if (tag !== null) {
          const entry = counts.get(tag.toLowerCase()) ?? { tag, n: 0 };
          entry.n++;
          counts.set(tag.toLowerCase(), entry);
        }
      }
    }
  }
  return [...counts.values()].sort((a, b) => b.n - a.n || a.tag.localeCompare(b.tag)).map(({ tag, n }) => `${tag} (${n})`).join(", ");
}
function applyBulletFilters(selected, request) {
  if (!hasBulletFilter(request)) {
    return { kept: selected, notes: [] };
  }
  const kept = selected.flatMap((b) => {
    const filtered = filterBlockBullets(b, request);
    return filtered === null ? [] : [filtered];
  });
  let noHeadings = "";
  if ((request.categories?.length ?? 0) > 0) {
    const bare = selected.filter((b) => !parseBlock(b).groups.some((g) => g.heading !== null));
    if (bare.length === 1) {
      noHeadings = `1 version in scope (${bare[0].version}) has no category headings and is excluded by any category filter; search it without categories.`;
    } else if (bare.length > 1) {
      noHeadings = `${bare.length} versions in scope have no category headings (newest ${bare[0].version}, oldest ${bare[bare.length - 1].version}) and are excluded by any category filter; search them without categories.`;
    }
  }
  if (kept.length === 0) {
    const present = (request.tags?.length ?? 0) === 0 ? "" : tagsPresent(selected) === "" ? " No bullet in those versions carries a tag." : ` Tags present in those versions: ${tagsPresent(selected)}.`;
    throw new AppError({
      type: ErrorType.NOT_FOUND,
      message: `No bullet in the ${versionsOf(selected.length)} in scope (${selected[0].version} to ${selected[selected.length - 1].version}) matches ${filtersClause(request).slice(2)}.${present}${noHeadings === "" ? "" : ` ${noHeadings}`}`,
      suggestions: ['A tag is matched as a whole word, ignoring case ("Code" does not match [Code Review]); drop a filter, or widen the scope (a larger latest, a range, dates, or allVersions on the search).']
    });
  }
  const notes = [];
  if (kept.length < selected.length) {
    notes.push(`${kept.length} of ${selected.length} versions in scope had matching bullets.`);
  }
  if (noHeadings !== "") {
    notes.push(noHeadings);
  }
  return { kept, notes };
}
function scanVersionStarts(text) {
  const starts = [];
  let fence;
  let offset = 0;
  const lines = text.split("\n");
  for (let n = 0; n < lines.length; n++) {
    const line = lines[n];
    const lineStart = offset;
    offset += line.length + 1;
    const fenceMatch = FENCE_LINE.exec(line);
    if (fence !== void 0) {
      if (fenceMatch !== null && fenceMatch[1][0] === fence.char && fenceMatch[1].length >= fence.length && fenceMatch[2].trim() === "") {
        fence = void 0;
      }
      continue;
    }
    if (fenceMatch !== null && !(fenceMatch[1][0] === "`" && fenceMatch[2].includes("`"))) {
      fence = { char: fenceMatch[1][0], length: fenceMatch[1].length, line: n + 1 };
      continue;
    }
    const strict = VERSION_LINE.exec(line);
    if (strict !== null) {
      starts.push({ index: lineStart, version: `${strict[1]}.${strict[2]}.${strict[3]}`, major: Number(strict[1]), minor: Number(strict[2]), patch: Number(strict[3]) });
    } else if (VERSION_SHAPED_LINE.test(line) || VERSION_HEADING_LINE.test(line)) {
      throw new AppError({
        type: ErrorType.PARSE_ERROR,
        message: `The Claude Code changelog page has a version line that does not match **X.Y.Z** exactly, at line ${n + 1}: ${JSON.stringify(line.trim())}; the version line format changed.`,
        suggestions: ["The parser does not support this format yet: read the page with get_claude_code_doc_content (the changelog page) until it does, and report it. The full page is at https://code.claude.com/docs/en/changelog."]
      });
    }
  }
  if (fence !== void 0) {
    throw new AppError({
      type: ErrorType.PARSE_ERROR,
      message: `The Claude Code changelog page is malformed: code fence opened at line ${fence.line} is never closed.`,
      suggestions: ["The full page is at https://code.claude.com/docs/en/changelog; report it."]
    });
  }
  return starts;
}
function splitChangelog(rawText) {
  const text = rawText.replace(/\r\n/g, "\n");
  const starts = scanVersionStarts(text);
  if (starts.length === 0) {
    throw new AppError({
      type: ErrorType.PARSE_ERROR,
      message: "The Claude Code changelog page has no version blocks (no line of the form **X.Y.Z**); the page format may have changed.",
      suggestions: ["The page format may have changed; report it. The full page is at https://code.claude.com/docs/en/changelog."]
    });
  }
  const blocks = starts.map((s, i) => {
    const blockText = text.slice(s.index, i + 1 < starts.length ? starts[i + 1].index : text.length).trimEnd();
    const dateLine = blockText.split("\n").slice(1).find((line) => line.trim() !== "") ?? "";
    if (!blockText.startsWith(`**${s.version}**`)) {
      throw new AppError({ type: ErrorType.UNKNOWN, message: `Changelog split: internal invariant: the block of ${s.version} does not start with its version line.` });
    }
    return { version: s.version, major: s.major, minor: s.minor, patch: s.patch, dateLine, text: blockText };
  });
  const seen = /* @__PURE__ */ new Set();
  for (let i = 0; i < blocks.length; i++) {
    if (seen.has(blocks[i].version)) {
      throw new AppError({
        type: ErrorType.PARSE_ERROR,
        message: `The Claude Code changelog page lists version ${blocks[i].version} more than once; the page format may have changed.`
      });
    }
    seen.add(blocks[i].version);
    if (i > 0 && compareBlocks(blocks[i - 1], blocks[i]) <= 0) {
      throw new AppError({
        type: ErrorType.PARSE_ERROR,
        message: `The Claude Code changelog page is not in strictly descending version order: ${blocks[i - 1].version} is followed by ${blocks[i].version}.`
      });
    }
  }
  return { intro: text.slice(0, starts[0].index), blocks };
}
const MODE_SUGGESTION = 'Use exactly one mode: {"latest": N}, {"version": "X.Y.Z"}, or {"fromVersion": "X.Y.Z", "toVersion": "X.Y.Z"} (either bound may be omitted); {"fromDate": "YYYY-MM-DD", "toDate": "YYYY-MM-DD"} stands alone or narrows any one mode.';
function invalidInput(message, suggestions) {
  return new AppError({ type: ErrorType.INVALID_INPUT, message, suggestions });
}
function assertVersionArg(name, value) {
  if (VERSION_ARG.test(value)) {
    return;
  }
  if (name === "version") {
    if (PARTIAL_ARG.test(value)) {
      throw invalidInput(`version must be an exact X.Y.Z version; for every ${value}.x pass {"fromVersion": "${value}", "toVersion": "${value}"}.`, [
        `Pass {"fromVersion": "${value}", "toVersion": "${value}"} for every ${value}.x, or {"latest": N} for the newest versions.`
      ]);
    }
    throw invalidInput(`version "${value}" is not a version: use an exact X.Y.Z version, e.g. 2.1.311.`, ['Pass {"latest": N} for the newest versions, or a fromVersion/toVersion range.']);
  }
  if (!PARTIAL_ARG.test(value)) {
    throw invalidInput(`${name} "${value}" is not a version: use X.Y.Z or X.Y, e.g. 2.1.311 or 2.1.`, ['A partial X.Y covers every X.Y.z; "2", "2.1." and "2.1.x" are not accepted.']);
  }
}
function assertVersionArgs(request) {
  const { version, fromVersion, toVersion } = request;
  if (version !== void 0) {
    assertVersionArg("version", version);
  }
  if (fromVersion !== void 0) {
    assertVersionArg("fromVersion", fromVersion);
  }
  if (toVersion !== void 0) {
    assertVersionArg("toVersion", toVersion);
  }
  if (fromVersion !== void 0 && toVersion !== void 0 && isAboveTo(fromEdge(parseBound(fromVersion)), parseBound(toVersion))) {
    throw invalidInput("fromVersion must be <= toVersion.", ["Swap the two bounds; both are inclusive and the older version goes in fromVersion."]);
  }
}
function assertSourceArgs(request) {
  if (request.source === "extended") {
    if (hasDateBound(request)) {
      throw invalidInput('fromDate and toDate are not accepted with source "extended": the extended changelog has no release dates.', ["Choose versions with latest, version or fromVersion/toVersion instead."]);
    }
    if (request.tags !== void 0) {
      throw invalidInput('tags is not accepted with source "extended": the extended changelog has no [tags].', ["Use badges (documented, wrong-version, undocumented) to filter extended items."]);
    }
    if (request.categories !== void 0) {
      throw invalidInput('categories is not accepted with source "extended": the extended changelog has no Added/Fixed headings.', ["Use badges (documented, wrong-version, undocumented) to filter extended items."]);
    }
    return;
  }
  if (request.badges !== void 0) {
    throw invalidInput('badges is only accepted with source "extended".', ['Pass {"source": "extended"} to read the extended changelog, or drop badges.']);
  }
  if (request.page !== void 0) {
    throw invalidInput('page is only accepted with source "extended": the official reader never pages.', ['Pass {"source": "extended"} to read the extended changelog, or drop page.']);
  }
}
const EXTENDED_MODE_SUGGESTION = 'Use exactly one mode: {"latest": N}, {"version": "X.Y.Z"}, or {"fromVersion": "X.Y.Z", "toVersion": "X.Y.Z"} (either bound may be omitted).';
function validateRequest(request) {
  assertSourceArgs(request);
  const { latest, version, fromVersion, toVersion } = request;
  const extended = request.source === "extended";
  const modeSuggestion = extended ? EXTENDED_MODE_SUGGESTION : MODE_SUGGESTION;
  const range = fromVersion !== void 0 || toVersion !== void 0;
  const modes = [latest !== void 0, version !== void 0, range].filter(Boolean).length;
  if (modes === 0 && !hasDateBound(request)) {
    throw invalidInput(
      extended ? "No mode given: pass latest, version, or fromVersion/toVersion." : hasBulletFilter(request) ? "No mode given: tags and categories only filter bullets inside a scope; also pass latest, version, fromVersion/toVersion, or fromDate/toDate." : "No mode given: pass latest, version, fromVersion/toVersion, or fromDate/toDate.",
      [modeSuggestion]
    );
  }
  if (modes > 1) {
    throw invalidInput("More than one mode given: latest, version and fromVersion/toVersion are mutually exclusive.", [modeSuggestion]);
  }
  if (latest !== void 0 && (!Number.isInteger(latest) || latest < 1 || latest > JEV_CONFIG.MAX_RESULTS)) {
    throw invalidInput(`latest must be an integer from 1 to ${JEV_CONFIG.MAX_RESULTS}.`, [modeSuggestion]);
  }
  assertVersionArgs({ version, fromVersion, toVersion });
  assertDateArgs(request);
  assertBulletFilterArgs(request);
}
const OFFICIAL_PAGE_LABEL = "the Claude Code changelog page";
function select(blocks, request, pageLabel = OFFICIAL_PAGE_LABEL) {
  const { latest, version, fromVersion, toVersion } = request;
  const dated = hasDateBound(request);
  const subject = pageLabel === OFFICIAL_PAGE_LABEL ? "The page" : `${pageLabel[0].toUpperCase()}${pageLabel.slice(1)}`;
  const pageSpan = `${subject} lists versions ${blocks[0].version} (newest) to ${blocks[blocks.length - 1].version} (oldest).`;
  const noDates = (within) => new AppError({
    type: ErrorType.NOT_FOUND,
    message: `No version${within} on ${pageLabel} was released in ${datesClause(request)}. The page's releases run from ${blocks[blocks.length - 1].dateLine} (${blocks[blocks.length - 1].version}) to ${blocks[0].dateLine} (${blocks[0].version}).`,
    suggestions: ["Widen fromDate/toDate, or drop them; both are inclusive YYYY-MM-DD dates."]
  });
  if (version !== void 0) {
    const wanted = parseVersion(version);
    const found = blocks.find((b) => compareBlocks(b, wanted) === 0);
    if (found === void 0) {
      throw new AppError({
        type: ErrorType.NOT_FOUND,
        message: `Version ${version} is not on ${pageLabel}. ${pageSpan}`,
        suggestions: ['Pass {"latest": N} to cover the newest versions.']
      });
    }
    if (dated && !inDates(found, request)) {
      throw noDates(` ${version}`);
    }
    return [found];
  }
  if (latest !== void 0) {
    if (!dated) {
      return blocks.slice(0, latest);
    }
    const hits = [];
    for (const b of blocks) {
      if (inDates(b, request)) {
        hits.push(b);
        if (hits.length === latest) {
          break;
        }
      }
    }
    if (hits.length === 0) {
      throw noDates("");
    }
    return hits;
  }
  const from = fromVersion === void 0 ? void 0 : fromEdge(parseBound(fromVersion));
  const to = toVersion === void 0 ? void 0 : parseBound(toVersion);
  const matched = blocks.filter((b) => (from === void 0 || compareBlocks(b, from) >= 0) && (to === void 0 || !isAboveTo(b, to)));
  if (matched.length === 0) {
    const partialNote = [fromVersion, toVersion].some((bound) => bound !== void 0 && PARTIAL_ARG.test(bound)) ? " (a partial X.Y covers every X.Y.z)" : "";
    throw new AppError({
      type: ErrorType.NOT_FOUND,
      message: `No version on ${pageLabel} is in the range ${fromVersion ?? "oldest"} to ${toVersion ?? "newest"}${partialNote}. ${pageSpan}`,
      suggestions: ['Pass {"latest": N} to cover the newest versions.']
    });
  }
  if (!dated) {
    return matched;
  }
  const inScope = matched.filter((b) => inDates(b, request));
  if (inScope.length === 0) {
    throw noDates(fromVersion !== void 0 || toVersion !== void 0 ? " in the selected version range" : "");
  }
  return inScope;
}
function renderHeader(returned, total, newestOnPage, request, notes) {
  const base = `Claude Code changelog: versions ${returned[0].version} to ${returned[returned.length - 1].version}, ${returned.length} of ${total} versions on the page (newest ${newestOnPage})`;
  const clauses = `${hasDateBound(request) ? `; ${datesClause(request)}` : ""}${filtersClause(request)}`;
  return [`${base}${clauses}.`, ...notes].join("\n");
}
function renderNotShown(remaining, request) {
  const newestRemaining = remaining[0].version;
  const oldestRemaining = remaining[remaining.length - 1].version;
  const dateArgs = [request.fromDate === void 0 ? "" : `, "fromDate": "${request.fromDate}"`, request.toDate === void 0 ? "" : `, "toDate": "${request.toDate}"`].join("");
  const filterArgs = [request.tags === void 0 ? "" : `, "tags": ${JSON.stringify(request.tags)}`, request.categories === void 0 ? "" : `, "categories": ${JSON.stringify(request.categories)}`].join("");
  return `Not shown (size limit): ${remaining.length} versions, ${newestRemaining} to ${oldestRemaining}. Read them with get_claude_code_changelog {"fromVersion": "${oldestRemaining}", "toVersion": "${newestRemaining}"${dateArgs}${filterArgs}}.`;
}
function render(selected, total, newestOnPage, charLimit, request, notes) {
  const build = (k2) => {
    const returned = selected.slice(0, k2);
    const parts = [renderHeader(returned, total, newestOnPage, request, notes), ...returned.map((b) => b.text)];
    let out = parts.join("\n\n");
    if (k2 < selected.length) {
      out += `

${renderNotShown(selected.slice(k2), request)}`;
    }
    return out;
  };
  let k = selected.length;
  if (build(k).length <= charLimit) {
    return build(k);
  }
  const reserve = selected.length > 1 ? renderNotShown(selected.slice(1), request).length + 2 : 0;
  let used = renderHeader(selected, total, newestOnPage, request, notes).length + reserve;
  k = 0;
  while (k < selected.length && used + 2 + selected[k].text.length <= charLimit) {
    used += 2 + selected[k].text.length;
    k++;
  }
  while (k >= 1 && build(k).length > charLimit) {
    k--;
  }
  if (k === 0) {
    throw new AppError({
      type: ErrorType.INVALID_INPUT,
      message: `The newest selected version (${selected[0].version}) block, together with the header and the not-shown line, does not fit the ${charLimit.toLocaleString("en-US")}-character response limit; a block is never truncated.`,
      suggestions: ["Request a different version; the block is larger than one response can carry."]
    });
  }
  return build(k);
}
async function readClaudeCodeChangelog(request, options = {}) {
  if (request.source === "extended") {
    throw invalidInput('readClaudeCodeChangelog reads only the official changelog; source "extended" is read by readExtendedChangelog.', ['Call readExtendedChangelog for source "extended".']);
  }
  validateRequest(request);
  const { charLimit = CC_DOCS_RESPONSE_CHAR_LIMIT, ...readOptions } = options;
  const { blocks, total, newestOnPage, warnings } = await loadChangelogBlocks(request, readOptions);
  const selected = select(blocks, request);
  assertSelectedHaveText(selected);
  const { kept, notes } = applyBulletFilters(selected, request);
  return render(kept, total, newestOnPage, charLimit, request, [...warnings, ...notes]);
}
export {
  VERSION_ARG,
  applyBulletFilters,
  assertBulletFilterArgs,
  assertDateArgs,
  assertSourceArgs,
  assertVersionArgs,
  compareBlocks,
  datesClause,
  filterBlockBullets,
  filtersClause,
  fromEdge,
  hasBulletFilter,
  hasDateBound,
  invalidInput,
  isAboveTo,
  newestVersions,
  parseBound,
  readClaudeCodeChangelog,
  select,
  splitChangelog,
  validateRequest,
  versionScopeOf
};
