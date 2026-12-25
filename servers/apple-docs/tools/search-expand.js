import { apiCache } from "../utils/cache.js";
import { WIDE_RECALL_CONFIG } from "../utils/constants.js";
import { httpClient } from "../utils/http-client.js";
import { convertToJsonApiUrl } from "../utils/url-converter.js";
import { KIND_TO_TYPE } from "./search-result-parser.js";
const SITE = "https://developer.apple.com";
const FILLER = new Set(WIDE_RECALL_CONFIG.FILLER.split(" "));
const MAX_IDENTIFIERS = WIDE_RECALL_CONFIG.MAX_IDENTIFIERS;
const RELATED_SECTIONS = new Set(WIDE_RECALL_CONFIG.RELATED_SECTIONS);
const trimToken = (token) => token.replace(/^["'`]+|[,.;?!"'`]+$/g, "");
const isFiller = (token) => FILLER.has(token.toLowerCase());
const isIdentifier = (token) => !isFiller(token) && /.[A-Z]|\d|[(:.@]/.test(token);
function deriveSubQueries(query) {
  const tokens = query.split(/\s+/).map(trimToken).filter(Boolean);
  const identifiers = tokens.filter(isIdentifier).slice(0, MAX_IDENTIFIERS);
  const words = tokens.filter((t) => !isIdentifier(t) && !isFiller(t));
  const bigrams = words.slice(1).map((w, i) => `${words[i]} ${w}`);
  const seen = /* @__PURE__ */ new Set([query.trim().toLowerCase()]);
  const out = [];
  for (const candidate of [...identifiers, words.join(" "), ...bigrams]) {
    if (candidate && !seen.has(candidate.toLowerCase())) {
      seen.add(candidate.toLowerCase());
      out.push(candidate);
    }
  }
  return out.slice(0, WIDE_RECALL_CONFIG.MAX_SUBQUERIES);
}
const urlKey = (url) => url.toLowerCase().replace(/[?#].*$/, "").replace(/\/+$/, "");
function docDepth(url) {
  try {
    const segments = new URL(url).pathname.split("/").filter(Boolean);
    return segments[0] === "documentation" ? segments.length - 1 : 0;
  } catch {
    return 0;
  }
}
function parentUrl(url) {
  if (docDepth(url) < 2) {
    return void 0;
  }
  return url.replace(/[?#].*$/, "").replace(/\/+$/, "").replace(/\/[^/]*$/, "");
}
function mergeByUrl(lists, cap = WIDE_RECALL_CONFIG.MAX_CANDIDATES) {
  const seen = /* @__PURE__ */ new Set();
  const out = [];
  for (const row of lists.flat()) {
    const key = urlKey(row.url);
    if (!seen.has(key)) {
      seen.add(key);
      out.push(row);
    }
  }
  return out.slice(0, cap);
}
const pageInfo = (json, fallbackTitle, fallbackFramework) => ({
  title: json.metadata?.title ?? fallbackTitle,
  framework: json.metadata?.modules?.[0]?.name ?? fallbackFramework
});
function refToResult(ref, page, origin, section) {
  if (!ref?.title || !ref.url?.startsWith("/documentation/")) {
    return void 0;
  }
  const trail = [page.framework, page.title];
  return {
    title: ref.title,
    url: SITE + ref.url,
    type: KIND_TO_TYPE[ref.role ?? ""] ?? KIND_TO_TYPE[ref.kind ?? ""] ?? "documentation",
    description: (ref.abstract ?? []).map((a) => a.text ?? a.code ?? "").join("").trim(),
    framework: page.framework,
    hierarchy: [...trail, ref.title].filter((p) => !!p),
    origin,
    // Apple's own grouping of the row ("Executing JavaScript") is a relevance signal Jev gets for free.
    path: [...trail, section].filter(Boolean).join(" > ")
  };
}
function childRows(json, page, origin, onlySectionWith) {
  const rows = [];
  const refs = json.references ?? {};
  for (const section of json.topicSections ?? []) {
    const ids = section.identifiers ?? [];
    if (onlySectionWith && !ids.some((id) => refs[id]?.url && urlKey(SITE + refs[id].url) === urlKey(onlySectionWith))) {
      continue;
    }
    for (const id of ids) {
      const row = refToResult(refs[id], page, origin, section.title);
      if (row) {
        rows.push(row);
      }
    }
  }
  return rows;
}
function relatedRows(json, page) {
  const rows = [];
  for (const rel of json.relationshipsSections ?? []) {
    if (!rel.type || !RELATED_SECTIONS.has(rel.type)) {
      continue;
    }
    for (const id of rel.identifiers ?? []) {
      const row = refToResult(json.references?.[id], page, `${rel.type} of ${page.title}`, rel.type);
      if (row) {
        rows.push(row);
      }
    }
  }
  return rows;
}
async function fetchPage(url, signal) {
  const apiUrl = convertToJsonApiUrl(url);
  if (!apiUrl) {
    return void 0;
  }
  const hit = apiCache.get(apiUrl);
  if (hit) {
    return hit;
  }
  const json = await httpClient.getJson(apiUrl, { signal });
  apiCache.set(apiUrl, json);
  return json;
}
function pickTargets(hits, opts) {
  const expandable = (h) => (h.type === "documentation" || h.type === "guide") && docDepth(h.url) >= 1;
  const rest = hits.filter((h) => h !== opts.pinned && expandable(h));
  const types = rest.filter((h) => docDepth(h.url) <= 2);
  const members = rest.filter((h) => docDepth(h.url) > 2);
  const first = opts.pinned && docDepth(opts.pinned.url) >= 1 ? [opts.pinned] : [];
  return [...first, ...types, ...members].slice(0, opts.topK ?? WIDE_RECALL_CONFIG.EXPAND_TOP_K);
}
async function expandHierarchy(hits, opts = {}) {
  const targets = pickTargets(hits, opts);
  const track = opts.track ?? ((p) => p);
  const failures = [];
  const pages = /* @__PURE__ */ new Map();
  const load = (url, title) => {
    const key = urlKey(url);
    let page = pages.get(key);
    if (!page) {
      page = track(fetchPage(url, opts.signal)).catch((err) => {
        if (!opts.signal?.aborted) {
          failures.push(`"${title}" failed (${err instanceof Error ? err.message : String(err)})`);
        }
        return void 0;
      });
      pages.set(key, page);
    }
    return page;
  };
  const loaded = await Promise.all(targets.map(async (hit) => {
    const parent = parentUrl(hit.url);
    const [json, parentJson] = await Promise.all([load(hit.url, hit.title), parent ? load(parent, hit.title) : void 0]);
    return { hit, parent, json, parentJson };
  }));
  const children = [];
  const siblings = [];
  const related = [];
  for (const { hit, parent, json, parentJson } of loaded) {
    if (json) {
      const page = pageInfo(json, hit.title, hit.framework);
      children.push(...childRows(json, page, `member of ${page.title}`));
      related.push(...relatedRows(json, page));
    }
    if (parent && parentJson) {
      const page = pageInfo(parentJson, parent.split("/").pop() ?? hit.title, hit.framework);
      const atFramework = docDepth(parent) < 2;
      const rows = childRows(parentJson, page, `sibling of ${hit.title}`, atFramework ? hit.url : void 0);
      siblings.push(...rows.filter((r) => urlKey(r.url) !== urlKey(hit.url)));
    }
  }
  const keep = (r) => !(opts.filterType === "documentation" && r.type === "sample-code");
  return { rows: [...children, ...siblings, ...related].filter(keep), failures };
}
export {
  childRows,
  deriveSubQueries,
  docDepth,
  expandHierarchy,
  mergeByUrl,
  parentUrl,
  relatedRows,
  urlKey
};
