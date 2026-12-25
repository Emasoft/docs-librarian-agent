import { convertToJsonApiUrl } from "../utils/url-converter.js";
import { httpClient } from "../utils/http-client.js";
import { logger } from "../utils/logger.js";
import { PROCESSING_LIMITS } from "../utils/constants.js";
async function handleGetRelatedApis(apiUrl, includeInherited = true, includeConformance = true, includeSeeAlso = true) {
  try {
    logger.info(`Fetching related APIs for: ${apiUrl}`);
    const jsonApiUrl = convertToJsonApiUrl(apiUrl);
    if (!jsonApiUrl) {
      throw new Error("Invalid Apple Developer Documentation URL");
    }
    const data = await httpClient.getJson(jsonApiUrl);
    const relatedApis = [];
    if (data.relationshipsSections) {
      for (const section of data.relationshipsSections) {
        const shouldInclude = includeInherited && (section.type === "inheritsFrom" || section.type === "inheritedBy") || includeConformance && (section.type === "conformsTo" || section.type === "conformingTypes");
        if (shouldInclude && section.identifiers) {
          for (const identifier of section.identifiers) {
            const api = extractApiFromIdentifier(identifier, section.title, data.references);
            if (api) {
              relatedApis.push(api);
            }
          }
        }
      }
    }
    if (includeSeeAlso && data.seeAlsoSections) {
      for (const section of data.seeAlsoSections) {
        if (section.identifiers) {
          for (const identifier of section.identifiers) {
            const api = extractApiFromIdentifier(identifier, `See Also: ${section.title}`, data.references);
            if (api) {
              relatedApis.push(api);
            }
          }
        }
      }
    }
    if (data.topicSections) {
      for (const section of data.topicSections) {
        if (section.identifiers && section.identifiers.length > 0) {
          const limitedIdentifiers = section.identifiers.slice(0, PROCESSING_LIMITS.MAX_RELATED_APIS_PER_SECTION);
          for (const identifier of limitedIdentifiers) {
            const api = extractApiFromIdentifier(identifier, `Related: ${section.title}`, data.references);
            if (api) {
              relatedApis.push(api);
            }
          }
        }
      }
    }
    const uniqueApis = deduplicateApis(relatedApis);
    return formatRelatedApis(apiUrl, uniqueApis);
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    return `Error: Failed to get related APIs: ${errorMessage}`;
  }
}
function extractApiFromIdentifier(identifier, relationship, references) {
  if (references?.[identifier]) {
    const ref = references[identifier];
    return {
      title: ref.title || "Unknown",
      url: ref.url ? `https://developer.apple.com${ref.url}` : "#",
      identifier,
      type: ref.kind || ref.type || "unknown",
      relationship,
      abstract: ref.abstract ? ref.abstract.map((a) => a.text || "").join(" ").trim() : void 0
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
      type: "symbol",
      relationship
    };
  }
  return null;
}
function deduplicateApis(apis) {
  const seen = /* @__PURE__ */ new Set();
  return apis.filter((api) => {
    if (seen.has(api.identifier)) {
      return false;
    }
    seen.add(api.identifier);
    return true;
  });
}
function formatRelatedApis(originalUrl, relatedApis) {
  if (relatedApis.length === 0) {
    return `No related APIs found for: ${originalUrl}`;
  }
  const apiName = new URL(originalUrl).pathname.split("/").pop() || "API";
  let content = `# Related APIs for ${apiName}

`;
  content += `**Source:** [${originalUrl}](${originalUrl})

`;
  content += `**Found ${relatedApis.length} related APIs:**

`;
  const groupedApis = groupApisByRelationship(relatedApis);
  for (const [relationship, apis] of Object.entries(groupedApis)) {
    content += `## ${relationship}

`;
    for (const api of apis) {
      content += `### [${api.title}](${api.url})
`;
      if (api.abstract) {
        content += `${api.abstract}

`;
      }
      content += `*Type: ${api.type}*

`;
    }
  }
  content += `---

*Total: ${relatedApis.length} related APIs*`;
  return content;
}
function groupApisByRelationship(apis) {
  const groups = {};
  for (const api of apis) {
    if (!groups[api.relationship]) {
      groups[api.relationship] = [];
    }
    groups[api.relationship].push(api);
  }
  return groups;
}
export {
  handleGetRelatedApis
};
