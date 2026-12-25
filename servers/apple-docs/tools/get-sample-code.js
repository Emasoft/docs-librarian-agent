import { ReadableStream } from "node:stream/web";
import { APPLE_URLS, ERROR_MESSAGES, HTTP_BODY_MAX_BYTES, REQUEST_CONFIG } from "../utils/constants.js";
import { AppError, ErrorType } from "../types/error.js";
import { readBoundedText } from "../utils/bounded-body.js";
import { httpClient } from "../utils/http-client.js";
import { sampleCodeCache, generateUrlCacheKey } from "../utils/cache.js";
import { normalizeFrameworkName } from "../utils/framework-mapper.js";
async function readJsonBodyBounded(response, timeoutMs = REQUEST_CONFIG.TIMEOUT) {
  let timer;
  const timedOut = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new AppError({ type: ErrorType.TIMEOUT, message: ERROR_MESSAGES.TIMEOUT })), timeoutMs);
  });
  timedOut.catch(() => void 0);
  if (!response.body) {
    try {
      return await Promise.race([response.json(), timedOut]);
    } finally {
      clearTimeout(timer);
    }
  }
  const source = response.body.getReader();
  const guarded = new ReadableStream({
    async pull(controller) {
      try {
        const { done, value } = await Promise.race([source.read(), timedOut]);
        if (done) {
          controller.close();
        } else {
          controller.enqueue(value);
        }
      } catch (error) {
        await source.cancel(error).catch(() => void 0);
        throw error;
      }
    },
    cancel: (reason) => source.cancel(reason)
  });
  try {
    const text = await readBoundedText(guarded, HTTP_BODY_MAX_BYTES, `Sample code response exceeds the ${HTTP_BODY_MAX_BYTES} byte limit.`);
    return JSON.parse(text);
  } finally {
    clearTimeout(timer);
  }
}
async function handleGetSampleCode(framework, beta = "include", searchQuery, limit = 50) {
  const cacheKey = generateUrlCacheKey("sample-code", {
    framework,
    beta,
    searchQuery,
    limit
  });
  const cachedResult = sampleCodeCache.get(cacheKey);
  if (cachedResult) {
    return cachedResult;
  }
  const [contentResponse, indexResponse] = await Promise.all([
    httpClient.get(APPLE_URLS.SAMPLE_CODE_JSON),
    httpClient.get(APPLE_URLS.SAMPLE_CODE_INDEX_JSON)
  ]);
  if (!contentResponse.ok) {
    throw new Error(`Failed to fetch sample code content: ${contentResponse.statusText}`);
  }
  if (!indexResponse.ok) {
    throw new Error(`Failed to fetch sample code index: ${indexResponse.statusText}`);
  }
  const bodyDeadline = Date.now() + REQUEST_CONFIG.TIMEOUT;
  const contentData = await readJsonBodyBounded(contentResponse, bodyDeadline - Date.now());
  const indexData = await readJsonBodyBounded(indexResponse, bodyDeadline - Date.now());
  const sampleCodes = parseSampleCodes(contentData, indexData);
  const filters = {
    framework,
    beta,
    searchQuery
  };
  const filteredSampleCodes = applySampleCodeFilters(sampleCodes, filters);
  const sortedSampleCodes = filteredSampleCodes.sort((a, b) => {
    if (a.featured && !b.featured) {
      return -1;
    }
    if (!a.featured && b.featured) {
      return 1;
    }
    return a.title.localeCompare(b.title);
  });
  const limitedSampleCodes = sortedSampleCodes.slice(0, limit);
  const result = formatSampleCodeResult(limitedSampleCodes, {
    framework,
    beta,
    searchQuery,
    totalFound: filteredSampleCodes.length,
    showing: limitedSampleCodes.length
  });
  sampleCodeCache.set(cacheKey, result);
  return result;
}
function parseSampleCodes(content, index) {
  const sampleCodes = [];
  const featuredIds = /* @__PURE__ */ new Set();
  if (content.primaryContentSections) {
    for (const section of content.primaryContentSections) {
      if (section.kind === "content" && section.content) {
        for (const contentItem of section.content) {
          if (contentItem.type === "links" && contentItem.items) {
            for (const item of contentItem.items) {
              featuredIds.add(item);
            }
          }
        }
      }
    }
  }
  const frameworkMap = /* @__PURE__ */ new Map();
  if (content.topicSections) {
    for (const section of content.topicSections) {
      for (const identifier of section.identifiers) {
        frameworkMap.set(identifier, section.title);
      }
    }
  }
  for (const [, nodes] of Object.entries(index.interfaceLanguages)) {
    processSampleCodeNodes(nodes, sampleCodes, frameworkMap, featuredIds, "", 0);
  }
  return deduplicateSampleCodes(sampleCodes);
}
function deduplicateSampleCodes(sampleCodes) {
  const uniqueCodes = /* @__PURE__ */ new Map();
  for (const code of sampleCodes) {
    const existing = uniqueCodes.get(code.path);
    if (!existing) {
      uniqueCodes.set(code.path, code);
    } else {
      uniqueCodes.set(code.path, {
        ...existing,
        framework: code.framework || existing.framework,
        featured: code.featured || existing.featured,
        beta: code.beta || existing.beta,
        depth: Math.min(code.depth, existing.depth)
      });
    }
  }
  return Array.from(uniqueCodes.values());
}
function processSampleCodeNodes(nodes, sampleCodes, frameworkMap, featuredIds, currentFramework, depth) {
  for (const node of nodes) {
    if (node.type === "groupMarker") {
      const framework = normalizeFrameworkName(node.title);
      if (node.children) {
        processSampleCodeNodes(node.children, sampleCodes, frameworkMap, featuredIds, framework, depth + 1);
      }
    } else if (node.type === "sampleCode" && node.path) {
      const frameworkFromPath = extractFrameworkFromPath(node.path);
      const docUrl = pathToDocUrl(node.path);
      const frameworkFromMap = frameworkMap.get(docUrl);
      const framework = normalizeFrameworkName(
        frameworkFromPath || frameworkFromMap || currentFramework
      );
      sampleCodes.push({
        id: node.path,
        title: node.title,
        framework: framework || void 0,
        description: void 0,
        // Could be extracted from the content if needed
        beta: node.beta || false,
        featured: featuredIds.has(docUrl),
        url: `https://developer.apple.com${node.path}`,
        path: node.path,
        depth
      });
    } else if (node.children) {
      processSampleCodeNodes(node.children, sampleCodes, frameworkMap, featuredIds, currentFramework, depth + 1);
    }
  }
}
function extractFrameworkFromPath(path) {
  const match = path.match(/^\/documentation\/([^/]+)\//);
  if (match) {
    const framework = match[1];
    if (framework === "samplecode" || framework === "documentation") {
      return null;
    }
    return normalizeFrameworkName(framework);
  }
  return null;
}
function pathToDocUrl(path) {
  return `doc://com.apple.documentation${path}`;
}
function applySampleCodeFilters(sampleCodes, filters) {
  return sampleCodes.filter((code) => {
    if (filters.framework) {
      const normalizedFilterFramework = normalizeFrameworkName(filters.framework);
      const normalizedCodeFramework = normalizeFrameworkName(code.framework || "");
      const frameworkLower = normalizedFilterFramework.toLowerCase();
      const codeFrameworkLower = normalizedCodeFramework.toLowerCase();
      const titleLower = code.title.toLowerCase();
      const pathLower = code.path.toLowerCase();
      const frameworkMatch = frameworkLower === codeFrameworkLower || codeFrameworkLower.includes(frameworkLower) || titleLower.includes(frameworkLower) || pathLower.includes(frameworkLower);
      if (!frameworkMatch) {
        return false;
      }
    }
    if (filters.beta === "exclude" && code.beta) {
      return false;
    } else if (filters.beta === "only" && !code.beta) {
      return false;
    }
    if (filters.searchQuery) {
      const query = filters.searchQuery.toLowerCase();
      let matchScore = 0;
      const titleLower = code.title.toLowerCase();
      if (titleLower === query) {
        matchScore += 10;
      } else if (titleLower.startsWith(query)) {
        matchScore += 5;
      } else if (titleLower.includes(query)) {
        matchScore += 3;
      }
      const frameworkLower = (code.framework || "").toLowerCase();
      if (frameworkLower.includes(query)) {
        matchScore += 2;
      }
      const pathLower = code.path.toLowerCase();
      if (pathLower.includes(query)) {
        matchScore += 1;
      }
      const descriptionLower = (code.description || "").toLowerCase();
      if (descriptionLower.includes(query)) {
        matchScore += 1;
      }
      if (matchScore === 0) {
        return false;
      }
    }
    return true;
  });
}
function formatSampleCodeResult(sampleCodes, options) {
  const lines = [];
  lines.push("# Apple Sample Code Library");
  lines.push("");
  const filterParts = [];
  if (options.framework) {
    filterParts.push(`Framework: ${normalizeFrameworkName(options.framework)}`);
  }
  if (options.beta && options.beta !== "include") {
    filterParts.push(`Beta: ${options.beta}`);
  }
  if (options.searchQuery) {
    filterParts.push(`Search: "${options.searchQuery}"`);
  }
  if (filterParts.length > 0) {
    lines.push("## Filters Applied");
    lines.push(filterParts.join(", "));
    lines.push("");
  }
  lines.push(`Found ${options.totalFound} sample code projects${options.showing < options.totalFound ? `, showing ${options.showing}` : ""}`);
  lines.push("");
  if (sampleCodes.length === 0) {
    lines.push("No sample code projects found matching your criteria.");
    return lines.join("\n");
  }
  const byCategory = /* @__PURE__ */ new Map();
  const noCategory = [];
  for (const code of sampleCodes) {
    const category = code.framework || "";
    if (category) {
      const normalizedCategory = category.match(/^WWDC\d+$/i) ? category.toUpperCase() : category;
      if (!byCategory.has(normalizedCategory)) {
        byCategory.set(normalizedCategory, []);
      }
      byCategory.get(normalizedCategory).push(code);
    } else {
      noCategory.push(code);
    }
  }
  const sortedCategories = Array.from(byCategory.keys()).sort((a, b) => {
    const aIsWWDC = a.match(/^WWDC(\d+)$/);
    const bIsWWDC = b.match(/^WWDC(\d+)$/);
    if (aIsWWDC && bIsWWDC) {
      return parseInt(bIsWWDC[1]) - parseInt(aIsWWDC[1]);
    } else if (aIsWWDC) {
      return -1;
    } else if (bIsWWDC) {
      return 1;
    }
    return a.localeCompare(b);
  });
  const featuredSamples = sampleCodes.filter((c) => c.featured);
  if (featuredSamples.length > 0) {
    lines.push("## \u2B50 Featured Samples");
    lines.push("");
    for (const code of featuredSamples) {
      lines.push(formatSampleCodeItem(code, false));
    }
    lines.push("");
  }
  for (const category of sortedCategories) {
    const codes = byCategory.get(category);
    const nonFeaturedCodes = codes.filter((c) => !c.featured);
    if (nonFeaturedCodes.length > 0) {
      lines.push(`## ${category}`);
      lines.push("");
      for (const code of nonFeaturedCodes) {
        lines.push(formatSampleCodeItem(code, false));
      }
      lines.push("");
    }
  }
  if (noCategory.length > 0) {
    const nonFeaturedOther = noCategory.filter((c) => !c.featured);
    if (nonFeaturedOther.length > 0) {
      lines.push("## Other");
      lines.push("");
      for (const code of nonFeaturedOther) {
        lines.push(formatSampleCodeItem(code, false));
      }
      lines.push("");
    }
  }
  return lines.join("\n").trim();
}
function formatSampleCodeItem(code, showFramework = true) {
  const badges = [];
  if (code.beta) {
    badges.push("\u{1F9EA} Beta");
  }
  const badgeStr = badges.length > 0 ? ` ${badges.join(" ")}` : "";
  const frameworkStr = showFramework && code.framework ? ` (${code.framework})` : "";
  let line = `### [${code.title}](${code.url})${badgeStr}${frameworkStr}`;
  if (code.description) {
    line += `
${code.description}`;
  }
  return line;
}
export {
  handleGetSampleCode,
  readJsonBodyBounded
};
