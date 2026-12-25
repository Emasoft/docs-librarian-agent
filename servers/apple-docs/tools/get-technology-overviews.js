import { technologyOverviewsCache, generateUrlCacheKey } from "../utils/cache.js";
import { APPLE_URLS } from "../utils/constants.js";
import { httpClient } from "../utils/http-client.js";
import { logger } from "../utils/logger.js";
async function handleGetTechnologyOverviews(category, platform = "all", searchQuery, includeSubcategories = true, limit = 50, signal) {
  try {
    logger.info("Fetching technology overviews...");
    const cacheKey = generateUrlCacheKey("technology-overviews", {
      category,
      platform,
      searchQuery,
      includeSubcategories,
      limit
    });
    const cachedResult = technologyOverviewsCache.get(cacheKey);
    if (cachedResult) {
      logger.debug("Technology overviews cache hit");
      return cachedResult;
    }
    const [overviewsData, overviewsIndex] = await Promise.all([
      httpClient.getJson(APPLE_URLS.TECHNOLOGY_OVERVIEWS_JSON, signal ? { signal } : void 0),
      httpClient.getJson(APPLE_URLS.TECHNOLOGY_OVERVIEWS_INDEX_JSON, signal ? { signal } : void 0)
    ]);
    const overviews = parseOverviews(overviewsData, overviewsIndex);
    const filteredOverviews = applyOverviewsFilters(overviews, {
      category,
      platform,
      searchQuery,
      includeSubcategories,
      limit
    });
    const result = formatOverviewsList(filteredOverviews);
    technologyOverviewsCache.set(cacheKey, result);
    return result;
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : JSON.stringify(error);
    logger.error("Error fetching technology overviews:", error);
    return `Error: Failed to fetch technology overviews: ${errorMessage}`;
  }
}
function parseOverviews(overviewsData, overviewsIndex) {
  const overviews = [];
  if (overviewsData.topicSections) {
    overviewsData.topicSections.forEach((section) => {
      section.identifiers.forEach((identifier) => {
        const reference = overviewsData.references[identifier];
        if (reference) {
          let description = "";
          if (reference.abstract && Array.isArray(reference.abstract)) {
            description = reference.abstract.map((part) => part.text || "").join("").trim();
          }
          const overviewItem = {
            title: reference.title,
            url: reference.url ? `https://developer.apple.com${reference.url}` : "",
            description,
            category: extractCategoryFromUrl(reference.url),
            type: reference.kind ?? "overview",
            identifier,
            sectionTitle: section.title,
            depth: 0
          };
          overviews.push(overviewItem);
        }
      });
    });
  }
  if (overviewsIndex.interfaceLanguages?.swift) {
    processIndexSection(overviewsIndex.interfaceLanguages.swift, overviews, 0, null);
  }
  return overviews;
}
function processIndexSection(sections, overviews, depth, parentSection) {
  let currentSection = parentSection;
  sections.forEach((section) => {
    if (section.type === "groupMarker") {
      currentSection = section.title;
      if (section.children) {
        processIndexSection(section.children, overviews, depth, currentSection);
      }
      return;
    }
    const existingOverview = overviews.find(
      (o) => o.url.includes(section.path) || o.title === section.title
    );
    if (existingOverview) {
      existingOverview.path = section.path;
      existingOverview.depth = depth;
      existingOverview.type = section.type;
      if (currentSection && !existingOverview.sectionTitle) {
        existingOverview.sectionTitle = currentSection;
      }
    } else {
      const newOverview = {
        title: section.title,
        url: `https://developer.apple.com${section.path}`,
        description: "",
        category: extractCategoryFromUrl(section.path),
        type: section.type,
        identifier: section.path,
        path: section.path,
        depth,
        sectionTitle: currentSection || ""
      };
      overviews.push(newOverview);
    }
    if (section.children) {
      processIndexSection(section.children, overviews, depth + 1, currentSection);
    }
  });
}
function extractCategoryFromUrl(url) {
  const match = url.match(/\/documentation\/technologyoverviews\/([^/]+)/i);
  return match?.[1] ?? "general";
}
function applyOverviewsFilters(overviews, filters) {
  let filtered = [...overviews];
  if (filters.category) {
    const categoryLower = filters.category.toLowerCase();
    const categoryItems = overviews.filter((overview) => {
      return overview.category.toLowerCase() === categoryLower || overview.title.toLowerCase() === categoryLower.replace(/-/g, " ") || overview.path?.toLowerCase().includes(`/${categoryLower}`);
    });
    if (categoryItems.length > 0) {
      const categoryPaths = categoryItems.map((item) => item.path || item.url);
      filtered = overviews.filter((overview) => {
        if (categoryItems.includes(overview)) {
          return true;
        }
        if (overview.path || overview.url) {
          const overviewPath = (overview.path || overview.url).replace("https://developer.apple.com", "");
          return categoryPaths.some((categoryPath) => {
            const cleanCategoryPath = categoryPath.replace("https://developer.apple.com", "");
            return overviewPath.startsWith(cleanCategoryPath) && overviewPath !== cleanCategoryPath;
          });
        }
        return false;
      });
    } else {
      filtered = [];
    }
  }
  if (filters.platform && filters.platform !== "all") {
    const platformLower = filters.platform.toLowerCase();
    filtered = filtered.filter(
      (overview) => overview.title.toLowerCase().includes(platformLower) || overview.description.toLowerCase().includes(platformLower) || overview.path?.toLowerCase().includes(platformLower)
    );
  }
  if (filters.searchQuery) {
    const queryLower = filters.searchQuery.toLowerCase();
    filtered = filtered.filter(
      (overview) => overview.title.toLowerCase().includes(queryLower) || overview.description.toLowerCase().includes(queryLower)
    );
  }
  if (!filters.includeSubcategories) {
    filtered = filtered.filter((overview) => overview.depth <= 1);
  }
  if (filters.limit && filters.limit > 0) {
    let topLevelCount = 0;
    const limitedResults = [];
    for (const item of filtered) {
      if (item.depth === 0) {
        if (topLevelCount >= filters.limit) {
          break;
        }
        topLevelCount++;
      }
      limitedResults.push(item);
    }
    filtered = limitedResults;
  }
  return filtered;
}
function formatOverviewsList(overviews) {
  if (overviews.length === 0) {
    return "No technology overviews found matching the specified criteria.";
  }
  let content = "# Apple Developer Technology Overviews\n\n";
  content += "*Comprehensive guides for Apple platforms and technologies*\n\n";
  const grouped = groupOverviewsByCategory(overviews);
  Object.entries(grouped).forEach(([category, items]) => {
    const categoryTitle = formatCategoryTitle(category);
    content += `## ${categoryTitle}

`;
    items.sort((a, b) => {
      if (a.depth !== b.depth) {
        return a.depth - b.depth;
      }
      return a.title.localeCompare(b.title);
    });
    items.forEach((item) => {
      const indent = "  ".repeat(item.depth);
      content += `${indent}### [${item.title}](${item.url})
`;
      if (item.type && item.type !== "overview") {
        content += `${indent}*Type: ${formatType(item.type)}*
`;
      }
      if (item.description) {
        content += `${indent}${item.description}
`;
      }
      content += "\n";
    });
  });
  content += "\n---\n\n[Explore all Technology Overviews](https://developer.apple.com/documentation/technologyoverviews)";
  return content;
}
function groupOverviewsByCategory(overviews) {
  return overviews.reduce((acc, overview) => {
    let groupKey = overview.sectionTitle;
    if (!groupKey && overview.depth > 0) {
      const pathParts = overview.category.split("-");
      groupKey = formatCategoryTitle(pathParts[0]);
    }
    if (!groupKey) {
      groupKey = formatCategoryTitle(overview.category);
    }
    if (!acc[groupKey]) {
      acc[groupKey] = [];
    }
    acc[groupKey].push(overview);
    return acc;
  }, {});
}
function formatCategoryTitle(category) {
  return category.replace(/-/g, " ").split(" ").map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join(" ");
}
function formatType(type) {
  const typeMap = {
    "collection": "Collection",
    "article": "Article",
    "module": "Module",
    "groupMarker": "Group"
  };
  return typeMap[type] ?? type;
}
export {
  handleGetTechnologyOverviews
};
