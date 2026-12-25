import { AppError, ErrorType } from "../../types/error.js";
import { logger } from "../../utils/logger.js";
import { APPLE_SDK_DATA_BASE, fetchAppleSdkJson } from "./apple-sdk-fetch.js";
const APPLE_SDK_SOURCES = {
  "ios-ipados": {
    prefix: "ios-ipados|ios|ipados",
    // WHY: ios-ipados-16_1 and ios-16_1 can name one version; the iOS & iPadOS page is the source's own convention.
    primaryPrefix: "ios-ipados-",
    excludes: []
  },
  macos: {
    // WHY any codename ([a-z-]+): Apple names a new one every year (big-sur, monterey, ...); a fixed list would silently drop the next release.
    // WHY [a-z][a-z-]* and not a nested repeated hyphen-word group: one character class is linear on any input and needs no ReDoS review (TRDD-MK1FVPR7).
    prefix: "macos(?:[-_][a-z][a-z-]*)?",
    excludes: [
      // WHY: the AppKit and Foundation sections are per-framework topic pages, not macOS versions.
      { test: /^(appkit|foundation)-/, reason: "AppKit/Foundation topic page, not an OS version" },
      // WHY: these two hang off macOS 11.0.1 and would otherwise collide with its page on key 11.0.1.
      { test: /^macos-big-sur-11_0_1-(universal-apps|ios-ipados-apps-on-mac)-/, reason: "sub-topic page of macOS 11.0.1, which has its own page" }
    ]
  },
  watchos: { prefix: "watchos", excludes: [] },
  tvos: {
    prefix: "tvos",
    // WHY: Apple lists this typo slug (tvos-26_6_beat) under the "Articles" section; tvOS 26.6 has its own regular page.
    excludes: [{ test: /_beat-/, reason: "typo slug listed under Articles, not a tvOS version page" }]
  },
  visionos: {
    prefix: "visionos",
    // WHY: visionOS 1.0 has no version in its slug (its page says the SDK ships with Xcode 15.2).
    bareSlugs: { "visionos-release-notes": { major: 1, minor: 0, patch: 0 } },
    excludes: []
  },
  xcode: { prefix: "xcode", excludes: [] },
  safari: { prefix: "safari", excludes: [] }
};
const APPLE_SDK_PLATFORM_SOURCE = {
  ios: "ios-ipados",
  ipados: "ios-ipados",
  macos: "macos",
  watchos: "watchos",
  tvos: "tvos",
  visionos: "visionos",
  xcode: "xcode",
  safari: "safari"
};
function appleSdkIndexUrl(source) {
  return `${APPLE_SDK_DATA_BASE}${source}-release-notes.json`;
}
function parseSlug(source, slug) {
  const def = APPLE_SDK_SOURCES[source];
  const lower = slug.toLowerCase();
  const bare = def.bareSlugs?.[lower];
  if (bare) {
    return { kind: "page", key: bare };
  }
  for (const rule of def.excludes) {
    if (rule.test.test(lower)) {
      return { kind: "excluded", reason: rule.reason };
    }
  }
  const match = new RegExp(`^(?:${def.prefix})[-_](\\d+(?:_\\d+){0,2})[-_]release[-_]notes$`).exec(lower);
  if (!match) {
    return { kind: "unparsed" };
  }
  const [major, minor = 0, patch = 0] = match[1].split("_").map(Number);
  return { kind: "page", key: { major, minor, patch } };
}
function formatKey(key) {
  if (key.patch !== 0) {
    return `${key.major}.${key.minor}.${key.patch}`;
  }
  return key.minor !== 0 ? `${key.major}.${key.minor}` : `${key.major}`;
}
function formatExactKey(key) {
  return key.patch !== 0 ? `${key.major}.${key.minor}.${key.patch}` : `${key.major}.${key.minor}`;
}
function compareKeys(a, b) {
  return a.major - b.major || a.minor - b.minor || a.patch - b.patch;
}
function parseVersionSpec(text) {
  const match = /^(\d+)(?:\.(\d+))?(?:\.(\d+))?$/.exec(text.trim());
  if (!match) {
    throw new AppError({
      type: ErrorType.INVALID_INPUT,
      message: `"${text}" is not a version. Accepted forms: X, X.Y or X.Y.Z (digits only).`,
      suggestions: ["Beta suffixes are not accepted: a beta is an in-place edit of the X.Y page, so ask for X.Y."]
    });
  }
  return { major: Number(match[1]), minor: match[2] === void 0 ? null : Number(match[2]), patch: match[3] === void 0 ? null : Number(match[3]) };
}
function variantOf(slug, title) {
  return /^ipados-/i.test(slug) || /^ipados\b/i.test(title) ? "ipados-only" : "shared";
}
function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function parseFail(source, detail) {
  return new AppError({ type: ErrorType.PARSE_ERROR, message: `Apple ${source} release-notes index has an unexpected shape: ${detail}.` });
}
function extractPageList(source, indexJson) {
  if (!isRecord(indexJson) || !Array.isArray(indexJson.topicSections) || !isRecord(indexJson.references)) {
    throw parseFail(source, "topicSections or references missing");
  }
  const def = APPLE_SDK_SOURCES[source];
  const references = indexJson.references;
  const kept = /* @__PURE__ */ new Map();
  const excluded = [];
  const seenIds = /* @__PURE__ */ new Set();
  for (const section of indexJson.topicSections) {
    if (!isRecord(section) || !Array.isArray(section.identifiers)) {
      logger.warn(`apple-sdk: a topic section of the ${source} index has no identifiers list; skipped`);
      continue;
    }
    for (const id of section.identifiers) {
      const idText = String(id);
      if (seenIds.has(idText)) {
        continue;
      }
      seenIds.add(idText);
      const ref = typeof id === "string" ? references[id] : void 0;
      const urlMatch = isRecord(ref) && typeof ref.url === "string" ? /^\/documentation\/([^/]+)\/([^/]+)$/.exec(ref.url) : null;
      if (!isRecord(ref) || !urlMatch || typeof ref.title !== "string") {
        logger.warn(`apple-sdk: identifier ${idText} in the ${source} index has no usable reference; skipped`);
        excluded.push({ slug: idText, reason: "unusable reference" });
        continue;
      }
      const [, dir, slug] = urlMatch;
      const parsed = parseSlug(source, slug);
      if (parsed.kind === "excluded") {
        excluded.push({ slug, reason: parsed.reason });
      } else if (parsed.kind === "unparsed") {
        logger.warn(`apple-sdk: slug "${slug}" in the ${source} index is not a recognised version page; skipped`);
        excluded.push({ slug, reason: "unparsed slug" });
      } else {
        const page = {
          slug,
          key: parsed.key,
          title: ref.title,
          variant: variantOf(slug, ref.title),
          pageUrl: `https://developer.apple.com/documentation/${dir}/${slug}`,
          dataUrl: `${APPLE_SDK_DATA_BASE}${dir}/${slug}.json`
        };
        const slotKey = `${page.variant}:${formatKey(page.key)}`;
        const current = kept.get(slotKey);
        if (!current) {
          kept.set(slotKey, page);
        } else if (!current.slug.startsWith(def.primaryPrefix ?? "\0") && page.slug.startsWith(def.primaryPrefix ?? "\0")) {
          kept.set(slotKey, page);
          excluded.push({ slug: current.slug, reason: `duplicate of ${page.slug} on ${formatKey(page.key)}` });
        } else {
          excluded.push({ slug: page.slug, reason: `duplicate of ${current.slug} on ${formatKey(page.key)}` });
        }
      }
    }
  }
  const pages = [...kept.values()].sort((a, b) => compareKeys(b.key, a.key));
  return { source, pages, excluded };
}
async function loadPageList(platform, options = {}) {
  const source = APPLE_SDK_PLATFORM_SOURCE[platform];
  return extractPageList(source, await fetchAppleSdkJson(appleSdkIndexUrl(source), options));
}
function platformPages(list, platform) {
  if (platform !== "ios" && platform !== "ipados") {
    return list.pages;
  }
  if (platform === "ios") {
    return list.pages.filter((p) => p.variant !== "ipados-only");
  }
  const own = new Set(list.pages.filter((p) => p.variant === "ipados-only").map((p) => formatKey(p.key)));
  const first13_1 = { major: 13, minor: 1, patch: 0 };
  return list.pages.filter((p) => p.variant === "ipados-only" || !own.has(formatKey(p.key))).map((p) => p.variant === "shared" && compareKeys(p.key, first13_1) < 0 ? { ...p, note: "iPadOS did not exist before 13.1; this is the iOS page" } : p);
}
function selectLatest(list, count, platform) {
  return platformPages(list, platform).slice(0, count);
}
function span(pages) {
  return pages.length === 0 ? "no pages are listed" : `listed pages span ${formatKey(pages[pages.length - 1].key)} to ${formatKey(pages[0].key)}`;
}
function notFound(message, suggestions) {
  return new AppError({ type: ErrorType.NOT_FOUND, message, suggestions });
}
function selectVersion(list, spec, platform) {
  const pages = platformPages(list, platform);
  if (spec.minor === null) {
    const series = pages.filter((p) => p.key.major === spec.major);
    if (series.length === 0) {
      throw notFound(`Apple published no ${platform} notes pages for ${spec.major}; ${span(pages)}.`, [`Ask for a listed version, e.g. {"platform":"${platform}","latest":1}.`]);
    }
    return series;
  }
  const key = { major: spec.major, minor: spec.minor, patch: spec.patch ?? 0 };
  const exact = pages.find((p) => compareKeys(p.key, key) === 0);
  if (exact) {
    return [exact];
  }
  const wanted = formatExactKey(key);
  const earlier = pages.find((p) => compareKeys(p.key, key) < 0);
  if (!earlier) {
    throw notFound(`Apple published no notes page for ${wanted}, and no earlier page is listed; ${span(pages)}.`, [`Ask for a listed version, e.g. {"platform":"${platform}","latest":1}.`]);
  }
  const nearest = formatExactKey(earlier.key);
  const sameMinor = earlier.key.major === key.major && earlier.key.minor === key.minor;
  const message = sameMinor ? `Apple published no notes page for ${wanted}; the nearest earlier page is ${nearest}, which belongs to the same ${key.major}.${key.minor} series (patch releases usually have no notes page of their own).` : `Apple published no notes page for ${wanted}; the nearest earlier page is ${nearest}, and it does not cover ${key.major}.${key.minor}.x.`;
  throw notFound(message, [`Ask for the nearest page: {"platform":"${platform}","version":"${nearest}"}.`]);
}
function selectRange(list, from, to, platform) {
  const pages = platformPages(list, platform);
  const lower = from && { major: from.major, minor: from.minor ?? 0, patch: from.patch ?? 0 };
  const upper = to && { major: to.major, minor: to.minor ?? Number.MAX_SAFE_INTEGER, patch: to.patch ?? Number.MAX_SAFE_INTEGER };
  if (from && to && lower && upper && compareKeys(lower, upper) > 0) {
    throw new AppError({
      type: ErrorType.INVALID_INPUT,
      message: `The range is reversed: from ${formatSpec(from)} is newer than to ${formatSpec(to)}.`,
      suggestions: ['Swap the bounds: "from" is the older version, "to" the newer one.']
    });
  }
  const picked = pages.filter((p) => (lower === null || compareKeys(p.key, lower) >= 0) && (upper === null || compareKeys(p.key, upper) <= 0));
  if (picked.length === 0) {
    throw notFound(`No ${platform} notes page falls in the requested range; ${span(pages)}.`, [`Ask for a range inside the listed span, e.g. {"platform":"${platform}","latest":3}.`]);
  }
  return picked;
}
function formatSpec(spec) {
  return [spec.major, spec.minor, spec.patch].filter((part) => part !== null).join(".");
}
export {
  APPLE_SDK_PLATFORM_SOURCE,
  APPLE_SDK_SOURCES,
  appleSdkIndexUrl,
  compareKeys,
  extractPageList,
  formatExactKey,
  formatKey,
  loadPageList,
  parseSlug,
  parseVersionSpec,
  platformPages,
  selectLatest,
  selectRange,
  selectVersion
};
