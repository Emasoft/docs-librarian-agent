import { AppError, ErrorType } from "../../types/error.js";
import { readBoundedText } from "../../utils/bounded-body.js";
const INDEX_URL = "https://code.claude.com/docs/llms.txt";
const CC_DOCS_HOST = "code.claude.com";
const CC_DOCS_BASE_PATH = "/docs/en/";
const MAX_INDEX_BYTES = 4 * 1024 * 1024;
const MAX_PAGE_BYTES = 4 * 1024 * 1024;
const TEXT_MIME_PREFIXES = ["text/", "application/markdown", "application/x-markdown"];
function isTextMime(contentType) {
  if (contentType === null) {
    return false;
  }
  const mime = contentType.split(";")[0]?.trim().toLowerCase() ?? "";
  return TEXT_MIME_PREFIXES.some((prefix) => mime === prefix || mime.startsWith(prefix));
}
class CcDocsOffHostRedirectError extends AppError {
  targetUrl;
  constructor(targetUrl, hostname) {
    super({
      type: ErrorType.INVALID_INPUT,
      message: `Claude Code docs URLs must be on ${CC_DOCS_HOST}, got ${hostname}`
    });
    this.name = "CcDocsOffHostRedirectError";
    this.targetUrl = targetUrl;
  }
}
function validateRedirectTarget(rawUrl) {
  const parsed = new URL(rawUrl);
  if (parsed.protocol === "https:" && parsed.hostname !== CC_DOCS_HOST) {
    throw new CcDocsOffHostRedirectError(rawUrl, parsed.hostname);
  }
  validateCcDocsUrl(rawUrl);
}
function cacheBuster() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
function validateCcDocsUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new AppError({
      type: ErrorType.INVALID_INPUT,
      message: `Invalid Claude Code docs URL: ${rawUrl}`,
      suggestions: ["Use an absolute https://code.claude.com/docs/en/... .md URL returned by search_claude_code_docs."]
    });
  }
  if (parsed.protocol !== "https:") {
    throw new AppError({
      type: ErrorType.INVALID_INPUT,
      message: `Claude Code docs URLs must use HTTPS, got ${parsed.protocol}: ${rawUrl}`
    });
  }
  if (parsed.hostname !== CC_DOCS_HOST) {
    throw new AppError({
      type: ErrorType.INVALID_INPUT,
      message: `Claude Code docs URLs must be on ${CC_DOCS_HOST}, got ${parsed.hostname}`
    });
  }
  if (!parsed.pathname.startsWith(CC_DOCS_BASE_PATH)) {
    throw new AppError({
      type: ErrorType.INVALID_INPUT,
      message: `Claude Code docs page URLs must be under ${CC_DOCS_BASE_PATH}, got ${parsed.pathname}`
    });
  }
  if (parsed.pathname.startsWith(`${CC_DOCS_BASE_PATH}whats-new/`)) {
    throw new AppError({
      type: ErrorType.INVALID_INPUT,
      message: `Claude Code docs What's New pages are excluded from this corpus: ${rawUrl}`
    });
  }
  if (!parsed.pathname.endsWith(".md")) {
    throw new AppError({
      type: ErrorType.INVALID_INPUT,
      message: `Claude Code docs page URLs must end in .md, got ${parsed.pathname}`
    });
  }
  parsed.search = "";
  parsed.hash = "";
  return parsed.toString();
}
function normalizeHeading(text) {
  return text.replace(/[’']/g, "").replace(/\s+/g, "").trim().toLowerCase();
}
const TOPIC_PATH_SEPARATOR = " | ";
function hasControlChar(text) {
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0;
    if (code < 32 || code === 127) {
      return true;
    }
  }
  return false;
}
function assertUsableTopicPath(path) {
  if (!path.includes(TOPIC_PATH_SEPARATOR) && !hasControlChar(path)) {
    return;
  }
  throw new AppError({
    type: ErrorType.PARSE_ERROR,
    message: `Claude Code docs index contains a malformed topic path: ${JSON.stringify(path)}`,
    suggestions: [
      `A topic path must not contain the ${JSON.stringify(TOPIC_PATH_SEPARATOR)} separator: it would merge two topics into one.`,
      "A topic path must not contain control characters: they break the Jev prompt line structure.",
      "Retry later; if the failure persists the live index format has changed and needs a source update."
    ]
  });
}
function parseLiveIndex(body) {
  const lines = body.split(/\r?\n/);
  const byUrl = /* @__PURE__ */ new Map();
  const seen = /* @__PURE__ */ new Set();
  let placements = 0;
  let excluded = 0;
  let totalEntries = 0;
  let h2 = null;
  let h3 = null;
  let h3Index = -1;
  let inWhatsNewSubtree = false;
  for (const line of lines) {
    const headingMatch = /^(#{2,5})\s+(.+)$/.exec(line);
    if (headingMatch) {
      const level = headingMatch[1]?.length ?? 0;
      const text = headingMatch[2]?.trim() ?? "";
      if (level === 2) {
        h2 = text;
        h3 = null;
        h3Index = -1;
        inWhatsNewSubtree = normalizeHeading(text) === "whatsnew";
      } else if (level === 3) {
        h3 = text;
        h3Index++;
      }
      continue;
    }
    const entryMatch = /^-\s+\[([^\]]+)\]\(([^)]+)\)/.exec(line);
    if (!entryMatch) {
      continue;
    }
    totalEntries++;
    const title = entryMatch[1]?.trim() ?? "";
    const rawUrl = entryMatch[2]?.trim() ?? "";
    const summary = /^-\s+\[[^\]]+\]\([^)]+\):\s+(.+)$/.exec(line)?.[1]?.trim();
    if (inWhatsNewSubtree) {
      excluded++;
      continue;
    }
    let canonical;
    try {
      canonical = validateCcDocsUrl(rawUrl);
    } catch {
      excluded++;
      continue;
    }
    placements++;
    const topicParts = [h2, h3].filter((p) => p !== null);
    const path = topicParts.join("/");
    assertUsableTopicPath(path);
    const index = h3 === null ? -1 : h3Index;
    const existing = byUrl.get(canonical);
    if (existing) {
      existing.placements.push({ h2, h3, path, h3Index: index });
      continue;
    }
    byUrl.set(canonical, {
      page: { url: canonical, title, topic: "", summary },
      placements: [{ h2, h3, path, h3Index: index }]
    });
    seen.add(canonical);
  }
  if (totalEntries === 0) {
    throw new AppError({
      type: ErrorType.PARSE_ERROR,
      message: "Claude Code docs index (llms.txt) has no entries \u2014 upstream structure changed. No fallback is used.",
      suggestions: ["Retry later; if the failure persists the live index format has changed and needs a source update."]
    });
  }
  const retained = [];
  for (const record of byUrl.values()) {
    const all = record.placements;
    let primary = all[0];
    for (const candidate of all) {
      if (candidate.h3Index > primary.h3Index) {
        primary = candidate;
      }
    }
    const topicPaths = [primary.path];
    for (const placement of all) {
      if (!topicPaths.includes(placement.path)) {
        topicPaths.push(placement.path);
      }
    }
    retained.push({ ...record.page, topic: primary.path, topicPaths });
  }
  return {
    pages: retained,
    counts: {
      totalEntries,
      retainedPages: seen.size,
      placements,
      excluded
    }
  };
}
async function fetchTextWithLimits(url, init, maxBytes, fetchImpl) {
  const response = await fetchImpl(url, init);
  if (!response.ok) {
    throw new AppError({
      type: response.status === 404 ? ErrorType.NOT_FOUND : ErrorType.NETWORK_ERROR,
      message: `Claude Code docs request failed with HTTP ${response.status} for ${url}`,
      suggestions: ["Retry the request; no cached or stale fallback is used."]
    });
  }
  const contentType = response.headers.get("Content-Type");
  if (!isTextMime(contentType)) {
    throw new AppError({
      type: ErrorType.NETWORK_ERROR,
      message: `Claude Code docs response has a non-text MIME type (${contentType ?? "none"}) for ${url}`
    });
  }
  const contentLength = response.headers.get("Content-Length");
  if (contentLength !== null) {
    const declared = Number(contentLength);
    if (Number.isFinite(declared) && declared > maxBytes) {
      throw new AppError({
        type: ErrorType.NETWORK_ERROR,
        message: `Claude Code docs response exceeds the ${maxBytes} byte limit (Content-Length: ${declared}) for ${url}`
      });
    }
  }
  let text;
  if (response.body === null || response.body === void 0) {
    text = await response.text();
    const bodyBytes = Buffer.byteLength(text, "utf8");
    if (bodyBytes > maxBytes) {
      throw new AppError({
        type: ErrorType.NETWORK_ERROR,
        message: `Claude Code docs response exceeds the ${maxBytes} byte limit (${bodyBytes} bytes) for ${url}`
      });
    }
  } else {
    text = await readBoundedText(
      response.body,
      maxBytes,
      `Claude Code docs response exceeds the ${maxBytes} byte limit (more than ${maxBytes} bytes received) for ${url}`
    );
  }
  const finalUrl = response.url || url;
  if (new URL(finalUrl).protocol !== "https:") {
    throw new AppError({
      type: ErrorType.NETWORK_ERROR,
      message: `Claude Code docs response redirected away from HTTPS: ${finalUrl}`
    });
  }
  return { text, finalUrl, redirected: response.redirected, lastModified: response.headers.get("Last-Modified") };
}
function noCacheHeaders() {
  return { "Cache-Control": "no-cache" };
}
async function fetchLiveIndex(options = {}) {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const url = `${INDEX_URL}?cb=${cacheBuster()}`;
  let result;
  try {
    result = await fetchTextWithLimits(url, { headers: noCacheHeaders(), redirect: "follow", signal: options.signal }, options.maxBytes ?? MAX_INDEX_BYTES, fetchImpl);
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }
    throw new AppError({
      type: ErrorType.NETWORK_ERROR,
      message: `Claude Code docs index fetch failed for ${INDEX_URL}: ${error instanceof Error ? error.message : String(error)}`,
      suggestions: ["Check network connectivity; the index is fetched live on every call with no cached fallback."]
    });
  }
  return parseLiveIndex(result.text);
}
async function fetchClaudeCodeDocPage(rawUrl, options = {}) {
  const canonical = validateCcDocsUrl(rawUrl);
  const existing = options.inflight?.get(canonical);
  if (existing) {
    return existing;
  }
  const promise = (async () => {
    options.signal?.throwIfAborted();
    const fetchImpl = options.fetchImpl ?? globalThis.fetch;
    const maxBytes = options.maxBytes ?? MAX_PAGE_BYTES;
    const bustUrl = `${canonical}?cb=${cacheBuster()}`;
    let currentUrl = bustUrl;
    let text;
    let lastModified = null;
    for (let hop = 0; hop < 5; hop++) {
      let response;
      options.signal?.throwIfAborted();
      try {
        response = await fetchImpl(currentUrl, {
          // WHY If-Modified-Since only on hop 0: a redirect resolves to a different URL, whose Last-Modified is unrelated.
          headers: hop === 0 && options.ifModifiedSince !== void 0 ? { ...noCacheHeaders(), "If-Modified-Since": options.ifModifiedSince } : noCacheHeaders(),
          redirect: "manual",
          signal: options.signal
        });
      } catch (error) {
        throw new AppError({
          type: ErrorType.NETWORK_ERROR,
          message: `Claude Code docs page fetch failed for ${canonical}: ${error instanceof Error ? error.message : String(error)}`,
          suggestions: ["Retry the request; no cached or stale fallback is used."]
        });
      }
      if (response.status === 304) {
        if (hop === 0 && options.ifModifiedSince !== void 0) {
          return { url: canonical, text: "", lastModified: options.ifModifiedSince, notModified: true };
        }
        throw new AppError({
          type: ErrorType.NETWORK_ERROR,
          message: `Claude Code docs page ${canonical} answered 304 Not Modified to a request that was not a first-hop conditional request.`,
          suggestions: ["Retry the request; no cached or stale fallback is used."]
        });
      }
      const isRedirect = response.status >= 300 && response.status < 400;
      const location = response.headers.get("Location");
      const target = location ?? (isRedirect && response.url && response.url !== currentUrl ? response.url : null);
      if (isRedirect && target) {
        const next = new URL(target, currentUrl);
        validateRedirectTarget(next.toString());
        currentUrl = next.toString();
        continue;
      }
      const { text: bodyText, finalUrl, lastModified: finalLastModified } = await fetchTextWithLimits(currentUrl, { headers: noCacheHeaders(), redirect: "follow" }, maxBytes, () => Promise.resolve(response));
      validateRedirectTarget(finalUrl);
      text = bodyText;
      lastModified = finalLastModified;
      break;
    }
    if (text === void 0) {
      throw new AppError({
        type: ErrorType.NETWORK_ERROR,
        message: `Claude Code docs page ${canonical} redirected 5 times on the docs host without settling (last target ${currentUrl}); a redirect loop, not retried.`,
        suggestions: ["Retry later; the docs host is redirecting in a loop.", "Check the URL with the cc-docs index for the page current location."]
      });
    }
    return { url: canonical, text, lastModified, notModified: false };
  })();
  options.inflight?.set(canonical, promise);
  try {
    return await promise;
  } finally {
    options.inflight?.delete(canonical);
  }
}
export {
  CC_DOCS_BASE_PATH,
  CC_DOCS_HOST,
  CcDocsOffHostRedirectError,
  INDEX_URL,
  fetchClaudeCodeDocPage,
  fetchLiveIndex,
  fetchTextWithLimits,
  parseLiveIndex,
  validateCcDocsUrl
};
