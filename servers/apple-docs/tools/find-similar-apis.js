import { convertToJsonApiUrl } from "../utils/url-converter.js";
import { httpClient } from "../utils/http-client.js";
import { logger } from "../utils/logger.js";
import { PROCESSING_LIMITS, SEARCH_DEPTH_LIMITS } from "../utils/constants.js";
async function handleFindSimilarApis(apiUrl, searchDepth = "medium", filterByCategory, includeAlternatives = true) {
  try {
    logger.info(`Finding similar APIs for: ${apiUrl}`);
    const jsonApiUrl = convertToJsonApiUrl(apiUrl);
    if (!jsonApiUrl) {
      throw new Error("Invalid Apple Developer Documentation URL");
    }
    const response = await httpClient.getJson(jsonApiUrl);
    let data;
    let references;
    if (response.data) {
      data = response.data;
      references = response.references || data.references;
    } else {
      data = response;
      references = data.references;
    }
    const similarApis = [];
    if (data.seeAlsoSections) {
      const seeAlsoApis = extractSeeAlsoApis(data.seeAlsoSections, references, filterByCategory);
      similarApis.push(...seeAlsoApis);
    }
    if (searchDepth === "medium" || searchDepth === "deep") {
      if (data.topicSections && includeAlternatives) {
        const topicApis = extractTopicApis(data.topicSections, references, filterByCategory);
        similarApis.push(...topicApis);
      }
    }
    if (searchDepth === "deep") {
      const deepApis = await extractDeepRelatedApis(similarApis.slice(0, PROCESSING_LIMITS.MAX_SIMILAR_APIS_FOR_DEEP_SEARCH));
      similarApis.push(...deepApis);
    }
    const uniqueApis = deduplicateAndScore(similarApis);
    uniqueApis.sort((a, b) => b.confidence - a.confidence);
    const maxResults = SEARCH_DEPTH_LIMITS[searchDepth] || SEARCH_DEPTH_LIMITS.medium;
    const limitedApis = uniqueApis.slice(0, maxResults);
    const title = data.title || data.metadata?.title || data.identifier?.split("/").pop() || "API";
    return formatSimilarApis(apiUrl, limitedApis, title, data);
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    if (errorMessage.includes("Invalid Apple Developer Documentation URL")) {
      throw error;
    }
    throw new Error(errorMessage, { cause: error });
  }
}
function extractSeeAlsoApis(seeAlsoSections, references, filterByCategory) {
  const apis = [];
  for (const section of seeAlsoSections) {
    if (filterByCategory && !section.title.toLowerCase().includes(filterByCategory.toLowerCase())) {
      continue;
    }
    for (const identifier of section.identifiers) {
      const api = createSimilarApi(
        identifier,
        section.title,
        "See Also",
        8,
        // 高相似度
        references
      );
      if (api) {
        apis.push(api);
      }
    }
  }
  return apis;
}
function extractTopicApis(topicSections, references, filterByCategory) {
  const apis = [];
  for (const section of topicSections) {
    if (filterByCategory && !section.title.toLowerCase().includes(filterByCategory.toLowerCase())) {
      continue;
    }
    const limitedIdentifiers = section.identifiers.slice(0, PROCESSING_LIMITS.MAX_TOPIC_IDENTIFIERS);
    for (const identifier of limitedIdentifiers) {
      const api = createSimilarApi(
        identifier,
        section.title,
        "Topic Group",
        6,
        // 中等相似度
        references
      );
      if (api) {
        apis.push(api);
      }
    }
  }
  return apis;
}
async function extractDeepRelatedApis(seedApis) {
  const deepApis = [];
  for (const seedApi of seedApis) {
    try {
      const jsonApiUrl = convertToJsonApiUrl(seedApi.url);
      if (!jsonApiUrl) {
        logger.warn(`Failed to convert URL: ${seedApi.url}`);
        continue;
      }
      const response = await httpClient.getJson(jsonApiUrl);
      let data;
      let references;
      if (response.data) {
        data = response.data;
        references = response.references || data.references;
      } else {
        data = response;
        references = data.references;
      }
      if (data.seeAlsoSections) {
        const relatedApis = extractSeeAlsoApis(data.seeAlsoSections, references);
        relatedApis.forEach((api) => {
          api.confidence = Math.max(api.confidence - 2, 3);
          api.similarityType = "Deep Related";
        });
        deepApis.push(...relatedApis);
      }
    } catch (error) {
      logger.error(`Failed to fetch deep related API ${seedApi.url}:`, error);
    }
  }
  return deepApis;
}
function createSimilarApi(identifier, category, similarityType, confidence, references) {
  if (references?.[identifier]) {
    const ref = references[identifier];
    return {
      title: ref.title || "Unknown",
      url: ref.url ? `https://developer.apple.com${ref.url}` : "#",
      identifier,
      abstract: ref.abstract ? ref.abstract.map((a) => a.text || "").join(" ").trim() : void 0,
      category,
      similarityType,
      symbolKind: ref.kind || ref.symbolKind,
      platforms: ref.platforms ? ref.platforms.map((p) => p.name) : void 0,
      confidence
    };
  }
  if (identifier.startsWith("doc://")) {
    const parts = identifier.split("/");
    const apiName = parts[parts.length - 1] || "Unknown";
    const pathPart = identifier.replace(/^doc:\/\/[^/]+\/documentation\//, "");
    return {
      title: apiName,
      url: `https://developer.apple.com/documentation/${pathPart}`,
      identifier,
      category,
      similarityType,
      confidence: confidence - 1
      // 略降相似度
    };
  }
  return null;
}
function deduplicateAndScore(apis) {
  const apiMap = /* @__PURE__ */ new Map();
  for (const api of apis) {
    const existing = apiMap.get(api.identifier);
    if (existing) {
      if (api.confidence > existing.confidence) {
        apiMap.set(api.identifier, api);
      }
    } else {
      apiMap.set(api.identifier, api);
    }
  }
  return Array.from(apiMap.values());
}
function formatSimilarApis(originalUrl, similarApis, originalApiName, originalData) {
  const apiName = originalApiName || new URL(originalUrl).pathname.split("/").pop() || "API";
  let content = `# Similar APIs to ${apiName}

`;
  if (similarApis.length === 0) {
    content += "No similar APIs found";
    return content;
  }
  if (originalData?.metadata) {
    const roleHeading = originalData.metadata.roleHeading || "";
    const platforms = originalData.metadata.platforms?.map((p) => `${p.name} ${p.introducedAt || ""}+`).join(", ") || "";
    if (roleHeading || platforms) {
      content += `${roleHeading}${platforms ? " \xB7 " + platforms : ""}

`;
    }
  }
  content += `**Source:** [${originalUrl}](${originalUrl})

`;
  content += `**Found ${similarApis.length} similar APIs (sorted by relevance):**

`;
  const groupedByCategory = /* @__PURE__ */ new Map();
  for (const api of similarApis) {
    const key = `${api.similarityType}: ${api.category}`;
    if (!groupedByCategory.has(key)) {
      groupedByCategory.set(key, []);
    }
    groupedByCategory.get(key).push(api);
  }
  for (const [categoryKey, apis] of groupedByCategory) {
    content += `## ${categoryKey}

`;
    for (const api of apis) {
      content += formatSingleSimilarApi(api);
    }
  }
  content += "## Similarity Analysis\n\n";
  const avgConfidence = similarApis.reduce((sum, api) => sum + api.confidence, 0) / similarApis.length;
  content += `**Average Similarity:** ${avgConfidence.toFixed(1)}/10
`;
  const highConfidenceApis = similarApis.filter((api) => api.confidence >= 7);
  if (highConfidenceApis.length > 0) {
    content += `**Highly Similar APIs:** ${highConfidenceApis.length}
`;
  }
  const categories = [...new Set(similarApis.map((api) => api.category))];
  content += `**Categories:** ${categories.join(", ")}

`;
  content += `---

*Total: ${similarApis.length} similar APIs found*`;
  return content;
}
function formatSingleSimilarApi(api) {
  let content = `### [${api.title}](${api.url})
`;
  if (api.abstract) {
    content += `${api.abstract}

`;
  }
  const metadata = [`Similarity: ${api.confidence}/10`];
  if (api.symbolKind) {
    metadata.push(`Type: ${api.symbolKind}`);
  }
  if (api.category !== api.similarityType) {
    metadata.push(`Category: ${api.category}`);
  }
  content += `*${metadata.join(" | ")}*

`;
  if (api.platforms && api.platforms.length > 0) {
    content += `**Platforms:** ${api.platforms.join(", ")}

`;
  }
  return content;
}
export {
  handleFindSimilarApis
};
