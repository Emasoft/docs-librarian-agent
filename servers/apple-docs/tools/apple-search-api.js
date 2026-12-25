import { REQUEST_CONFIG, API_LIMITS } from "../utils/constants.js";
import { searchCache } from "../utils/cache.js";
import { handleFetchError } from "../utils/error-handler.js";
import { httpClient } from "../utils/http-client.js";
import { logger } from "../utils/logger.js";
import { parseSearchResult } from "./search-result-parser.js";
const SEARCH_API_URL = "https://devintserv.msc.sbz.apple.com/api/v1/query";
function buildSearchScope(filterType) {
  if (filterType === "sample") {
    return { kind: "documentationRole", value: "sampleCode" };
  }
  return void 0;
}
function reconstructResults(jsonl) {
  let buffer = "";
  for (const rawLine of jsonl.split("\n")) {
    const line = rawLine.trim();
    if (!line) {
      continue;
    }
    let parsedLine;
    try {
      parsedLine = JSON.parse(line);
    } catch {
      continue;
    }
    if (parsedLine.kind !== "search" || !parsedLine.diff) {
      continue;
    }
    const { append = "", removeLast = 0 } = parsedLine.diff;
    if (removeLast > 0) {
      buffer = buffer.slice(0, -removeLast);
    }
    buffer += append;
  }
  if (!buffer) {
    return [];
  }
  const parsedBuffer = JSON.parse(buffer);
  return parsedBuffer.results ?? [];
}
async function readJsonlBody(response) {
  const reader = response.body?.getReader();
  if (!reader) {
    return response.text();
  }
  const decoder = new TextDecoder();
  let full = "";
  let lineBuffer = "";
  try {
    for (; ; ) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      const chunk = decoder.decode(value, { stream: true });
      full += chunk;
      lineBuffer += chunk;
      let newlineIndex;
      while ((newlineIndex = lineBuffer.indexOf("\n")) !== -1) {
        const line = lineBuffer.slice(0, newlineIndex).trim();
        lineBuffer = lineBuffer.slice(newlineIndex + 1);
        if (!line) {
          continue;
        }
        try {
          if (JSON.parse(line).kind === "searchFinished") {
            await reader.cancel();
            return full;
          }
        } catch {
        }
      }
    }
  } finally {
    reader.releaseLock();
  }
  return full;
}
async function fetchAppleDocsSearch(query, filterType, searchUrl, signal) {
  const cacheKey = `search:${filterType}:${query}`;
  const cached = searchCache.get(cacheKey);
  if (cached) {
    return cached;
  }
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_CONFIG.TIMEOUT);
  const onAbort = () => controller.abort(signal?.reason);
  if (signal?.aborted) {
    onAbort();
  } else {
    signal?.addEventListener("abort", onAbort, { once: true });
  }
  try {
    const requestBody = {
      text: query,
      targetResultLocale: "en-US",
      includedResponses: ["search"]
    };
    const searchScope = buildSearchScope(filterType);
    if (searchScope) {
      requestBody.searchScope = searchScope;
    }
    const response = await httpClient.post(SEARCH_API_URL, JSON.stringify(requestBody), {
      headers: {
        "Content-Type": "application/json",
        Accept: "application/jsonl",
        // WHY Origin and Referer: this POST goes to the undocumented endpoint that
        // the developer.apple.com search page calls from its own JavaScript, and
        // Apple publishes no contract for it, so the request is sent the way that
        // page sends it. This reason is inferred from the page; no test shows the
        // endpoint refusing a request without these headers.
        Origin: "https://developer.apple.com",
        Referer: searchUrl
      },
      signal: controller.signal
    });
    const jsonl = await readJsonlBody(response);
    const rawResults = reconstructResults(jsonl);
    const results = [];
    for (const item of rawResults) {
      const result = parseSearchResult(item, filterType);
      if (result) {
        results.push(result);
      }
      if (results.length >= API_LIMITS.MAX_SEARCH_RESULTS) {
        break;
      }
    }
    if (rawResults.length > 0 && results.length === 0) {
      throw new Error(
        `Apple search response format changed: ${rawResults.length} items, none parseable`
      );
    }
    searchCache.set(cacheKey, results);
    return results;
  } catch (error) {
    logger.error("Apple search API request failed:", error);
    throw handleFetchError(error, searchUrl);
  } finally {
    clearTimeout(timeoutId);
    signal?.removeEventListener("abort", onAbort);
  }
}
export {
  fetchAppleDocsSearch
};
