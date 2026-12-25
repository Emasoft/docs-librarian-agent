import { AppError, ErrorType } from "../../types/error.js";
import { APPLE_SDK_MAX_CONCURRENT_PAGE_FETCHES, APPLE_SDK_MAX_PAGES, APPLE_SDK_RESPONSE_CHAR_LIMIT, REQUEST_CONFIG } from "../../utils/constants.js";
import { fetchAppleSdkJson } from "./apple-sdk-fetch.js";
import {
  APPLE_SDK_PLATFORM_SOURCE,
  formatExactKey,
  formatKey,
  loadPageList,
  parseVersionSpec,
  platformPages,
  selectLatest,
  selectRange,
  selectVersion
} from "./apple-sdk-index.js";
import { parseReleaseNotesPage } from "./apple-sdk-parse.js";
import { classifySwiftTitle, SWIFT_TOOLCHAIN_TITLES } from "./apple-sdk-swift-titles.js";
const PLATFORM_LABEL = {
  ios: "iOS",
  ipados: "iPadOS",
  macos: "macOS",
  watchos: "watchOS",
  tvos: "tvOS",
  visionos: "visionOS",
  xcode: "Xcode",
  safari: "Safari"
};
const MODE_SUGGESTION = 'Use exactly one mode: {"latest": N}, {"version": "X" | "X.Y" | "X.Y.Z"}, or {"fromVersion": "X", "toVersion": "Y"} (either bound may be omitted); with none, latest 1 is used.';
function invalid(message, suggestions = [MODE_SUGGESTION]) {
  return new AppError({ type: ErrorType.INVALID_INPUT, message, suggestions });
}
function frameworkList(request) {
  return request.framework === void 0 ? [] : Array.isArray(request.framework) ? request.framework : [request.framework];
}
function validateRequest(request) {
  const range = request.fromVersion !== void 0 || request.toVersion !== void 0;
  const modes = [request.latest !== void 0, request.version !== void 0, range].filter(Boolean).length;
  if (modes > 1) {
    throw invalid("Use exactly one of latest, version, or fromVersion/toVersion.");
  }
  if (request.latest !== void 0) {
    if (!Number.isInteger(request.latest) || request.latest < 1) {
      throw invalid(`latest must be a whole number of at least 1, got ${String(request.latest)}.`);
    }
    if (request.latest > APPLE_SDK_MAX_PAGES) {
      throw invalid(`latest ${request.latest} is above the limit of ${APPLE_SDK_MAX_PAGES} pages (one request per page); it is not clamped.`, [`Ask for latest ${APPLE_SDK_MAX_PAGES} or fewer, or narrow with fromVersion/toVersion.`]);
    }
  }
}
function selectPages(list, request) {
  if (request.version !== void 0) {
    return selectVersion(list, parseVersionSpec(request.version), request.platform);
  }
  if (request.fromVersion !== void 0 || request.toVersion !== void 0) {
    const from = request.fromVersion === void 0 ? null : parseVersionSpec(request.fromVersion);
    const to = request.toVersion === void 0 ? null : parseVersionSpec(request.toVersion);
    return selectRange(list, from, to, request.platform);
  }
  return selectLatest(list, request.latest ?? 1, request.platform);
}
async function mapWithLimit(items, limit, fn) {
  const results = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next;
      next += 1;
      results[index] = await fn(items[index]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}
function indentContinuation(text, width) {
  const pad = " ".repeat(width);
  return text.split("\n").map((line, index) => index === 0 || line === "" ? line : pad + line).join("\n");
}
function frameworkFilterOf(request) {
  const list = frameworkList(request);
  const swiftToolchain = request.swiftToolchain === true;
  if (list.length === 0 && !swiftToolchain) {
    return null;
  }
  const titles = new Set(list.map((t) => t.trim().toLowerCase()));
  if (swiftToolchain) {
    for (const title of SWIFT_TOOLCHAIN_TITLES) {
      titles.add(title.toLowerCase());
    }
  }
  return { titles, swiftToolchain };
}
function matchSection(section, filter) {
  const lower = section.framework.trim().toLowerCase();
  if (filter.titles.has(lower)) {
    return "match";
  }
  if (filter.swiftToolchain && lower.startsWith("swift")) {
    const kind = classifySwiftTitle(section.framework);
    if (kind === "toolchain") {
      return "match";
    }
    if (kind === "unclassified") {
      return "unclassified-swift";
    }
  }
  return null;
}
function renderSection(section, match, kindFilter) {
  const wanted = kindFilter?.trim().toLowerCase();
  const kinds = section.kinds.filter((k) => wanted === void 0 || k.kind.trim().toLowerCase() === wanted);
  if (kinds.length === 0) {
    return null;
  }
  const heading = section.area === void 0 ? section.framework : `${section.framework} (${section.area})`;
  const lines = [`### ${heading}`];
  if (match === "unclassified-swift") {
    lines.push(`[unclassified Swift section: "${section.framework}" is in neither the Swift toolchain list nor the Swift framework list; shown because the toolchain list was used]`);
  }
  const renderedKinds = [];
  for (const kind of kinds) {
    const kindLines = [`#### ${kind.kind}`];
    let previous = null;
    const body = [];
    for (const entry of kind.entries) {
      const text = entry.type === "bullet" ? `- ${indentContinuation(entry.text, 2)}` : entry.text;
      body.push(previous === "bullet" && entry.type === "bullet" ? `
${text}` : `

${text}`);
      previous = entry.type;
    }
    kindLines.push(body.join("").replace(/^\n+/, ""));
    const kindText = kindLines.join("\n\n");
    renderedKinds.push({ kind: kind.kind, text: kindText });
    lines.push(kindText);
  }
  return { name: section.framework, text: lines.join("\n\n"), kinds: renderedKinds };
}
function prereleaseSuffix(prerelease) {
  return prerelease === null ? "" : ` (${prerelease === "beta" ? "beta" : "release candidate"})`;
}
function prereleaseLabels(selected, parsed, served, platform) {
  const flagOf = (slug) => {
    const index = selected.findIndex((p) => p.slug === slug);
    const page = index < 0 ? void 0 : parsed[index];
    return page === void 0 || platform === "safari" && page.released ? null : page.prerelease;
  };
  const newest = served[0];
  const newestFlag = flagOf(newest.slug);
  const labels = /* @__PURE__ */ new Map();
  if (newestFlag === null) {
    return labels;
  }
  labels.set(newest.slug, newestFlag);
  for (const page of selected) {
    const flag = flagOf(page.slug);
    if (flag !== null && served.find((p) => p.key.major === page.key.major)?.slug === page.slug) {
      labels.set(page.slug, flag);
    }
  }
  return labels;
}
function renderPage(page, parsed, label, request, filter) {
  const parts = [`## ${parsed.title}${prereleaseSuffix(label ?? null)}`, `Source: ${page.pageUrl}`];
  if (page.note !== void 0) {
    parts.push(`Note: ${page.note}.`);
  }
  if (parsed.overview !== "") {
    parts.push(parsed.overview);
  }
  const sections = [];
  for (const section of parsed.sections) {
    const match = filter === null ? null : matchSection(section, filter);
    if (filter !== null && match === null) {
      continue;
    }
    const rendered = renderSection(section, match, request.kind);
    if (rendered !== null) {
      sections.push(rendered);
    }
  }
  const head = parts.join("\n\n");
  if (sections.length === 0) {
    parts.push(filter === null && request.kind === void 0 ? "This page has no framework sections." : "No section of this page matches the framework or kind filter.");
  }
  return { head, sections, text: [...parts, ...sections.map((s) => s.text)].join("\n\n") };
}
function filtersClause(request) {
  const frameworks = frameworkList(request);
  return `${frameworks.length > 0 ? `; framework: ${frameworks.join(", ")}` : ""}${request.swiftToolchain === true ? "; swiftToolchain: true" : ""}${request.kind === void 0 ? "" : `; kind: ${request.kind}`}`;
}
function readyCall(page, request, narrow = {}) {
  const args = [`"platform":"${request.platform}"`, `"version":"${formatExactKey(page.key)}"`];
  const framework = narrow.framework ?? request.framework;
  if (framework !== void 0) {
    args.push(`"framework":${JSON.stringify(framework)}`);
  }
  if (request.swiftToolchain === true && narrow.framework === void 0) {
    args.push('"swiftToolchain":true');
  }
  const kind = narrow.kind ?? request.kind;
  if (kind !== void 0) {
    args.push(`"kind":${JSON.stringify(kind)}`);
  }
  return `get_apple_sdk_changelog {${args.join(",")}}`;
}
function platformLine(platform) {
  if (platform === "ios") {
    return "Apple publishes one notes page for iOS and iPadOS; these pages cover both.";
  }
  if (platform === "ipados") {
    return "iPadOS notes are the shared iOS & iPadOS page of each version (an iPadOS-only page is used where Apple published one).";
  }
  return "";
}
function renderHeader(shown, total, list, request) {
  const label = PLATFORM_LABEL[request.platform];
  const excluded = list.excluded.length;
  const keys = shown.length === 0 ? "" : `: ${shown.map((p) => formatKey(p.key)).join(", ")}`;
  const base = `${label} release notes, ${shown.length} page${shown.length === 1 ? "" : "s"}${total > shown.length ? ` of ${total} selected` : ""}${keys}; source: https://developer.apple.com/documentation/${APPLE_SDK_PLATFORM_SOURCE[request.platform]}-release-notes; ${excluded} index ${excluded === 1 ? "entry" : "entries"} excluded${filtersClause(request)}.`;
  const line = platformLine(request.platform);
  return line === "" ? base : `${base}
${line}`;
}
function narrowingLines(page, rendered, header, request, charLimit) {
  const fixed = header.length + rendered.head.length + 4;
  const count = (n) => `${n.toLocaleString("en-US")} characters`;
  return rendered.sections.flatMap((section) => {
    if (fixed + section.text.length <= charLimit || request.kind !== void 0) {
      return [`  - ${section.name} (${count(section.text.length)}): ${readyCall(page, request, { framework: section.name })}`];
    }
    return section.kinds.map((k) => `  - ${section.name} / ${k.kind} (${count(k.text.length)}): ${readyCall(page, request, { framework: section.name, kind: k.kind })}`);
  });
}
function assemble(selected, rendered, list, request, charLimit) {
  const total = selected.length;
  const tooLarge = selected.map((page, i) => renderHeader([page], total, list, request).length + 2 + rendered[i].text.length > charLimit);
  const omittedLine = (i) => {
    const key = formatExactKey(selected[i].key);
    if (!tooLarge[i]) {
      return `- ${key}: ${readyCall(selected[i], request)}`;
    }
    const header = renderHeader([selected[i]], total, list, request);
    return [`- ${key} (too large alone: ${rendered[i].text.length.toLocaleString("en-US")} characters; read it one framework at a time):`, ...narrowingLines(selected[i], rendered[i], header, request, charLimit)].join("\n");
  };
  const build = (shown2) => {
    const parts = [renderHeader(shown2.map((i) => selected[i]), total, list, request), ...shown2.map((i) => rendered[i].text)];
    const omitted = selected.map((_, i) => i).filter((i) => !shown2.includes(i));
    if (omitted.length > 0) {
      const lead = total === 1 ? "The page is too large to show whole (a page is never cut). Read it with:" : `Not shown (size limit): ${omitted.length} page${omitted.length === 1 ? "" : "s"}. Read each with:`;
      parts.push(`${lead}
${omitted.map(omittedLine).join("\n")}`);
    }
    return parts.join("\n\n");
  };
  const shown = [];
  for (let i = 0; i < total; i += 1) {
    if (!tooLarge[i] && build([...shown, i]).length <= charLimit) {
      shown.push(i);
    }
  }
  const out = build(shown);
  if (out.length > charLimit) {
    throw invalid(`The not-shown list of ${total} pages alone does not fit the ${charLimit.toLocaleString("en-US")}-character response limit.`, ["Narrow the version selection, or add framework and kind."]);
  }
  return out;
}
async function fetchPages(selected, request, options, signal) {
  const inner = new AbortController();
  const joined = AbortSignal.any([signal, inner.signal]);
  try {
    return await mapWithLimit(selected, APPLE_SDK_MAX_CONCURRENT_PAGE_FETCHES, async (page) => {
      try {
        return parseReleaseNotesPage(await fetchAppleSdkJson(page.dataUrl, { fetchImpl: options.fetchImpl, signal: joined }), page.slug);
      } catch (error) {
        if (error instanceof AppError && error.type === ErrorType.NOT_FOUND) {
          const version = formatExactKey(page.key);
          throw new AppError({
            type: ErrorType.NOT_FOUND,
            message: `${PLATFORM_LABEL[request.platform]} ${version} notes could not be read: the index lists ${version}, but its page answered 404 (${page.dataUrl}).`,
            suggestions: ["Apple removed or moved the page after listing it; ask for another version."],
            originalError: error
          });
        }
        throw error;
      }
    });
  } catch (error) {
    inner.abort();
    throw error;
  }
}
async function readAppleSdkChangelog(request, options = {}) {
  validateRequest(request);
  const { charLimit = APPLE_SDK_RESPONSE_CHAR_LIMIT, timeoutMs = REQUEST_CONFIG.TIMEOUT } = options;
  const deadline = AbortSignal.timeout(timeoutMs);
  const signal = options.signal ? AbortSignal.any([options.signal, deadline]) : deadline;
  try {
    const list = await loadPageList(request.platform, { fetchImpl: options.fetchImpl, signal });
    const selected = selectPages(list, request);
    if (selected.length === 0) {
      throw new AppError({ type: ErrorType.NOT_FOUND, message: `Apple lists no ${PLATFORM_LABEL[request.platform]} release notes pages.` });
    }
    if (selected.length > APPLE_SDK_MAX_PAGES) {
      throw invalid(`The request selects ${selected.length} pages, above the limit of ${APPLE_SDK_MAX_PAGES} (one request per page).`, ["Narrow the version range, or ask for a smaller series."]);
    }
    const parsed = await fetchPages(selected, request, options, signal);
    const filter = frameworkFilterOf(request);
    const labels = prereleaseLabels(selected, parsed, platformPages(list, request.platform), request.platform);
    const rendered = selected.map((page, index) => renderPage(page, parsed[index], labels.get(page.slug), request, filter));
    return assemble(selected, rendered, list, request, charLimit);
  } catch (error) {
    if (deadline.aborted && !options.signal?.aborted) {
      throw new AppError({ type: ErrorType.TIMEOUT, message: `The Apple release notes read did not finish within ${timeoutMs / 1e3} seconds.`, suggestions: ["Retry the request."], originalError: error instanceof Error ? error : void 0 });
    }
    throw error;
  }
}
export {
  readAppleSdkChangelog
};
