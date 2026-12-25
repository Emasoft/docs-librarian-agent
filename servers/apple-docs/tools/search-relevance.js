import { AppError, ErrorType } from "../types/error.js";
import { WIDE_RECALL_CONFIG } from "../utils/constants.js";
import { formatJevUsage, pinDirectTop, selectWithJev } from "../utils/jev-select.js";
import { fetchAppleDocsSearch } from "./apple-search-api.js";
import { deriveSubQueries, expandHierarchy, mergeByUrl } from "./search-expand.js";
import { formatPoolLine, orderMembersGrouped } from "./search-order.js";
import { formatSearchResultsResponse } from "./search-parser.js";
async function withDeadline(run, deadlineMs = WIDE_RECALL_CONFIG.DEADLINE_MS) {
  const controller = new AbortController();
  let started = 0;
  let finished = 0;
  const track = (p) => {
    started++;
    return p.finally(() => {
      finished++;
    });
  };
  let timer;
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new AppError({
        type: ErrorType.TIMEOUT,
        message: `Jev selection failed: wide-recall deadline (${deadlineMs / 1e3} s) exceeded after ${finished} of ${started} requests`,
        suggestions: ["Retry with ranking: classic, or with select: false."]
      }));
    }, deadlineMs);
  });
  try {
    return await Promise.race([run({ signal: controller.signal, track }), deadline]);
  } finally {
    clearTimeout(timer);
  }
}
const tag = (rows, origin) => rows.map((r) => ({ ...r, origin }));
const reason = (err) => err instanceof Error ? err.message : String(err);
async function wideRecall(query, type, searchUrl, budget) {
  const subQueries = deriveSubQueries(query);
  const incomplete = [];
  const originalRows = budget.track(fetchAppleDocsSearch(query, type, searchUrl, budget.signal));
  const subs = subQueries.map((q) => budget.track(fetchAppleDocsSearch(q, type, searchUrl, budget.signal)).then(
    (rows) => tag(rows, `search: ${q}`),
    (err) => {
      incomplete.push(`"${q}" failed (${reason(err)})`);
      return [];
    }
  ));
  const original = tag(await originalRows, "search");
  const subRows = await Promise.all(subs);
  budget.signal.throwIfAborted();
  const hits = mergeByUrl([original, ...subRows]);
  const expansion = type === "sample" ? { rows: [], failures: [] } : await expandHierarchy(hits, { pinned: original[0], filterType: type, signal: budget.signal, track: budget.track });
  budget.signal.throwIfAborted();
  return {
    original,
    pool: mergeByUrl([original, ...subRows, expansion.rows]),
    incomplete: [...incomplete, ...expansion.failures]
  };
}
const toJevRow = (r) => ({
  title: r.title,
  // An empty description is omitted, not sent as an empty field.
  summary: r.description || void 0,
  url: r.url,
  // Expanded rows carry the page path ("WebKit > WKWebView > Executing JavaScript"); search rows the framework.
  topics: r.path ?? r.framework
});
async function searchRelevanceUnselected(query, type, searchUrl) {
  const results = orderMembersGrouped(await fetchAppleDocsSearch(query, type, searchUrl));
  return formatSearchResultsResponse(results, query, searchUrl, type, { ranking: "relevance", layout: "members" });
}
async function searchRelevanceSelected(query, type, searchUrl, maxResults) {
  return withDeadline(async (budget) => {
    const base = { ranking: "relevance", layout: "flat" };
    if (maxResults === 1) {
      const original2 = tag(await budget.track(fetchAppleDocsSearch(query, type, searchUrl, budget.signal)), "search");
      const results2 = original2.slice(0, 1).map((r) => ({ ...r, pinned: true }));
      return formatSearchResultsResponse(results2, query, searchUrl, type, {
        ...base,
        scored: original2.length,
        selectedNote: `Selected ${results2.length} of ${original2.length} (top search result pinned; Jev not called because maxResults is 1)`,
        usage: formatJevUsage(void 0)
      });
    }
    const { original, pool, incomplete } = await wideRecall(query, type, searchUrl, budget);
    if (pool.length === 0) {
      return formatSearchResultsResponse([], query, searchUrl, type, { ...base, incomplete });
    }
    const jev = await budget.track(selectWithJev(query, pool.map(toJevRow), { maxResults, source: "docs", signal: budget.signal }));
    const picks = original.length > 0 ? pinDirectTop(jev, maxResults) : jev.selected;
    const results = picks.map((s, i) => ({ ...pool[s.index], score: s.score, pinned: original.length > 0 && i === 0 }));
    return formatSearchResultsResponse(results, query, searchUrl, type, {
      ...base,
      noStrongMatch: jev.noStrongMatch,
      weakMatch: jev.weakMatch,
      scored: jev.scored,
      usage: formatJevUsage(jev),
      poolLine: pool.length > results.length ? formatPoolLine(pool) : void 0,
      incomplete
    });
  });
}
export {
  searchRelevanceSelected,
  searchRelevanceUnselected,
  withDeadline
};
