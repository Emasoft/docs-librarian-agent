import { convertToJsonApiUrl } from "../utils/url-converter.js";
import { httpClient } from "../utils/http-client.js";
import { logger } from "../utils/logger.js";
import { PROCESSING_LIMITS } from "../utils/constants.js";
async function handleGetPlatformCompatibility(apiUrl, compareMode = "single", includeRelated = false) {
  try {
    logger.info(`Analyzing platform compatibility for: ${apiUrl}`);
    if (compareMode === "framework") {
      return await analyzeFrameworkCompatibility(apiUrl, includeRelated);
    } else {
      return await analyzeSingleApiCompatibility(apiUrl, includeRelated);
    }
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    return `Error: Failed to analyze platform compatibility: ${errorMessage}`;
  }
}
async function analyzeSingleApiCompatibility(apiUrl, includeRelated) {
  const jsonApiUrl = convertToJsonApiUrl(apiUrl);
  if (!jsonApiUrl) {
    throw new Error("Invalid Apple Developer Documentation URL");
  }
  const data = await httpClient.getJson(jsonApiUrl);
  if (!data.metadata?.platforms) {
    const sampled = includeRelated && data.topicSections ? await analyzeRelatedCompatibility(data, PROCESSING_LIMITS.MAX_FRAMEWORK_SYMBOLS_SAMPLED, true) : [];
    if (sampled.length === 0) {
      return `No platform information available for: ${apiUrl}`;
    }
    let sampledResult = `# Platform Compatibility: ${data.metadata?.title || "Unknown API"}

`;
    sampledResult += `**API:** [${apiUrl}](${apiUrl})

`;
    sampledResult += `This page itself lists no platforms. Platforms of its first ${sampled.length} symbols follow.

`;
    sampledResult += "## Related APIs Compatibility\n\n";
    for (const sampledAnalysis of sampled) {
      sampledResult += formatCompatibilityAnalysis(sampledAnalysis, true) + "\n";
    }
    return sampledResult;
  }
  const analysis = analyzeCompatibility(
    data.metadata.title || "Unknown API",
    apiUrl,
    data.metadata.platforms
  );
  let result = formatCompatibilityAnalysis(analysis);
  if (includeRelated && data.topicSections) {
    const relatedAnalyses = await analyzeRelatedCompatibility(data, 3);
    if (relatedAnalyses.length > 0) {
      result += "\n\n## Related APIs Compatibility\n\n";
      for (const relatedAnalysis of relatedAnalyses) {
        result += formatCompatibilityAnalysis(relatedAnalysis, true) + "\n";
      }
    }
  }
  return result;
}
async function analyzeFrameworkCompatibility(frameworkUrl, includeRelated) {
  return await analyzeSingleApiCompatibility(frameworkUrl, includeRelated || true);
}
async function analyzeRelatedCompatibility(data, maxRelated = 3, symbolsOnly = false) {
  const analyses = [];
  if (!data.topicSections || !data.references) {
    return analyses;
  }
  let count = 0;
  let fetches = 0;
  let failures = 0;
  let lastError;
  const fetchesExhausted = () => symbolsOnly && fetches >= PROCESSING_LIMITS.MAX_FRAMEWORK_SYMBOL_FETCHES;
  for (const section of data.topicSections) {
    if (count >= maxRelated || fetchesExhausted()) {
      break;
    }
    const identifiers = symbolsOnly ? section.identifiers : section.identifiers.slice(0, PROCESSING_LIMITS.MAX_PLATFORM_COMPATIBILITY_ITEMS);
    for (const identifier of identifiers) {
      if (count >= maxRelated || fetchesExhausted()) {
        break;
      }
      const ref = data.references[identifier];
      if (symbolsOnly && ref?.role !== "symbol") {
        continue;
      }
      if (ref?.url) {
        try {
          const relatedUrl = `https://developer.apple.com${ref.url}`;
          const relatedJsonUrl = convertToJsonApiUrl(relatedUrl);
          if (!relatedJsonUrl) {
            logger.warn(`Failed to convert URL: ${relatedUrl}`);
            continue;
          }
          fetches++;
          const relatedData = await httpClient.getJson(relatedJsonUrl);
          if (relatedData.metadata?.platforms) {
            const analysis = analyzeCompatibility(
              ref.title || "Unknown",
              relatedUrl,
              relatedData.metadata.platforms
            );
            analyses.push(analysis);
            count++;
          }
        } catch (error) {
          failures++;
          lastError = error;
          logger.error(`Failed to fetch related API ${identifier}:`, error);
        }
      }
    }
  }
  if (symbolsOnly && fetches > 0 && failures === fetches) {
    const reason = lastError instanceof Error ? lastError.message : String(lastError);
    throw new Error(`All ${fetches} symbol page fetches failed: ${reason}`);
  }
  return analyses;
}
function analyzeCompatibility(apiName, apiUrl, platforms) {
  const supportedPlatforms = [];
  const betaPlatforms = [];
  const deprecatedPlatforms = [];
  const minVersions = {};
  for (const platform of platforms) {
    supportedPlatforms.push(platform.name);
    if (platform.beta) {
      betaPlatforms.push(platform.name);
    }
    if (platform.deprecated) {
      deprecatedPlatforms.push(platform.name);
    }
    if (platform.introducedAt) {
      minVersions[platform.name] = platform.introducedAt;
    }
  }
  return {
    apiName,
    apiUrl,
    platforms,
    supportedPlatforms,
    betaPlatforms,
    deprecatedPlatforms,
    minVersions,
    crossPlatformSupport: supportedPlatforms.length > 1
  };
}
function formatCompatibilityAnalysis(analysis, isRelated = false) {
  const prefix = isRelated ? "### " : "# ";
  let content = `${prefix}Platform Compatibility: ${analysis.apiName}

`;
  if (!isRelated) {
    content += `**API:** [${analysis.apiUrl}](${analysis.apiUrl})

`;
  }
  content += "## Platform Support Summary\n\n";
  content += `**Supported Platforms:** ${analysis.supportedPlatforms.join(", ")}
`;
  content += `**Cross-Platform:** ${analysis.crossPlatformSupport ? "Yes" : "No"}
`;
  if (analysis.betaPlatforms.length > 0) {
    content += `**Beta Platforms:** ${analysis.betaPlatforms.join(", ")}
`;
  }
  if (analysis.deprecatedPlatforms.length > 0) {
    content += `**Deprecated Platforms:** ${analysis.deprecatedPlatforms.join(", ")}
`;
  }
  content += "\n";
  content += "## Detailed Platform Information\n\n";
  for (const platform of analysis.platforms) {
    content += `**${platform.name}**
`;
    if (platform.introducedAt) {
      content += `- Introduced: ${platform.introducedAt}
`;
    }
    if (platform.deprecatedAt) {
      content += `- Deprecated: ${platform.deprecatedAt}
`;
    }
    if (platform.obsoletedAt) {
      content += `- Obsoleted: ${platform.obsoletedAt}
`;
    }
    const status = [];
    if (platform.beta) {
      status.push("Beta");
    }
    if (platform.deprecated) {
      status.push("Deprecated");
    }
    if (platform.unavailable) {
      status.push("Unavailable");
    }
    if (status.length > 0) {
      content += `- Status: ${status.join(", ")}
`;
    }
    if (platform.message) {
      content += `- Note: ${platform.message}
`;
    }
    content += "\n";
  }
  content += "## Compatibility Recommendations\n\n";
  if (analysis.crossPlatformSupport) {
    content += `\u2705 **Cross-platform compatible** - This API works across ${analysis.supportedPlatforms.length} platforms

`;
  } else {
    content += `\u26A0\uFE0F **Platform-specific** - This API is only available on ${analysis.supportedPlatforms[0]}

`;
  }
  if (analysis.betaPlatforms.length > 0) {
    content += "\u{1F6A7} **Beta platforms** - Some platforms are in beta, expect changes\n\n";
  }
  if (analysis.deprecatedPlatforms.length > 0) {
    content += "\u26A0\uFE0F **Deprecated platforms** - Consider migration plans for deprecated platforms\n\n";
  }
  if (Object.keys(analysis.minVersions).length > 0) {
    content += "## Minimum Version Requirements\n\n";
    for (const [platform, version] of Object.entries(analysis.minVersions)) {
      content += `- **${platform}:** ${version}+
`;
    }
    content += "\n";
  }
  return content;
}
export {
  handleGetPlatformCompatibility
};
