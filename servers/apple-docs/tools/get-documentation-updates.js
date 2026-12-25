import { updatesCache, generateUrlCacheKey } from "../utils/cache.js";
import { APPLE_URLS } from "../utils/constants.js";
import { httpClient } from "../utils/http-client.js";
import { logger } from "../utils/logger.js";
async function handleGetDocumentationUpdates(category = "all", technology, year, searchQuery, includeBeta = true, limit = 50, signal) {
  try {
    logger.info("Fetching documentation updates...");
    const cacheKey = generateUrlCacheKey("documentation-updates", {
      category,
      technology,
      year,
      searchQuery,
      includeBeta,
      limit
    });
    const cachedResult = updatesCache.get(cacheKey);
    if (cachedResult) {
      logger.debug("Updates cache hit");
      return cachedResult;
    }
    const [updatesData, updatesIndex] = await Promise.all([
      httpClient.getJson(APPLE_URLS.UPDATES_JSON, signal ? { signal } : void 0),
      httpClient.getJson(APPLE_URLS.UPDATES_INDEX_JSON, signal ? { signal } : void 0)
    ]);
    const updates = parseUpdates(updatesData, updatesIndex);
    const filteredUpdates = applyUpdatesFilters(updates, {
      category,
      technology,
      year,
      searchQuery,
      includeBeta,
      limit
    });
    const result = formatUpdatesList(filteredUpdates);
    updatesCache.set(cacheKey, result);
    return result;
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : JSON.stringify(error);
    logger.error("Error fetching documentation updates:", error);
    return `Error: Failed to fetch documentation updates: ${errorMessage}`;
  }
}
function parseUpdates(updatesData, updatesIndex) {
  const updates = [];
  if (updatesData.topicSections) {
    updatesData.topicSections.forEach((section) => {
      const sectionCategory = getSectionCategory(section.title);
      section.identifiers.forEach((identifier) => {
        const reference = updatesData.references[identifier];
        if (reference) {
          const updateItem = {
            title: reference.title,
            url: reference.url ? `https://developer.apple.com${reference.url}` : "",
            description: reference.abstract?.[0]?.text ?? "",
            category: sectionCategory,
            type: reference.kind ?? "update",
            identifier,
            images: reference.images
          };
          if (sectionCategory === "wwdc" && reference.title) {
            const yearMatch = reference.title.match(/WWDC(\d{2,4})/);
            if (yearMatch) {
              updateItem.year = yearMatch[1].length === 2 ? `20${yearMatch[1]}` : yearMatch[1];
            }
          }
          updates.push(updateItem);
        }
      });
    });
  }
  if (updatesIndex.interfaceLanguages?.swift) {
    processIndexSection(updatesIndex.interfaceLanguages.swift, updates);
  }
  return updates;
}
function processIndexSection(sections, updates) {
  sections.forEach((section) => {
    const matchingUpdate = updates.find(
      (u) => u.url.includes(section.path) || u.title === section.title
    );
    if (matchingUpdate) {
      matchingUpdate.beta = section.beta ?? false;
      matchingUpdate.technology = extractTechnologyFromPath(section.path);
    }
    if (section.children) {
      processIndexSection(section.children, updates);
    }
  });
}
function getSectionCategory(title) {
  const lowerTitle = title.toLowerCase();
  if (lowerTitle.includes("wwdc")) {
    return "wwdc";
  }
  if (lowerTitle.includes("release notes")) {
    return "release-notes";
  }
  if (lowerTitle.includes("technology")) {
    return "technology";
  }
  return "other";
}
function extractTechnologyFromPath(path) {
  const match = path.match(/\/documentation\/updates\/([^/]+)/i);
  if (match?.[1]) {
    return match[1].replace(/-/g, " ").split(" ").map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join(" ");
  }
  return void 0;
}
function applyUpdatesFilters(updates, filters) {
  let filtered = [...updates];
  if (filters.category && filters.category !== "all") {
    filtered = filtered.filter((update) => update.category === filters.category);
  }
  if (filters.technology) {
    const techLower = filters.technology.toLowerCase();
    filtered = filtered.filter(
      (update) => update.technology?.toLowerCase().includes(techLower) || update.title.toLowerCase().includes(techLower) || update.description.toLowerCase().includes(techLower)
    );
  }
  if (filters.year) {
    filtered = filtered.filter((update) => update.year === filters.year);
  }
  if (filters.searchQuery) {
    const queryLower = filters.searchQuery.toLowerCase();
    filtered = filtered.filter(
      (update) => update.title.toLowerCase().includes(queryLower) || update.description.toLowerCase().includes(queryLower)
    );
  }
  if (!filters.includeBeta) {
    filtered = filtered.filter((update) => !update.beta);
  }
  if (filters.limit && filters.limit > 0) {
    filtered = filtered.slice(0, filters.limit);
  }
  return filtered;
}
function formatUpdatesList(updates) {
  if (updates.length === 0) {
    return "No documentation updates found matching the specified criteria.";
  }
  let content = "# Apple Developer Documentation Updates\n\n";
  const grouped = updates.reduce((acc, update) => {
    const category = update.category;
    if (!acc[category]) {
      acc[category] = [];
    }
    acc[category].push(update);
    return acc;
  }, {});
  const categoryTitles = {
    "wwdc": "WWDC",
    "technology": "Technology Updates",
    "release-notes": "Release Notes",
    "other": "Other Updates"
  };
  Object.entries(grouped).forEach(([category, items]) => {
    content += `## ${categoryTitles[category] ?? category}

`;
    if (category === "wwdc" && items.length > 0) {
      content += "> **\u{1F4A1} Tip:** For comprehensive WWDC video content with full transcripts and code examples, use the dedicated WWDC tools:\n";
      content += "> - `list_wwdc_videos` - Browse videos by year, topic, or code availability\n";
      content += "> - `search_wwdc_content` - Search through video transcripts and code\n";
      content += "> - `browse_wwdc_topics` - Explore videos by topic categories\n\n";
    }
    items.forEach((item) => {
      let titleLine = `### [${item.title}](${item.url})`;
      const badges = [];
      if (item.beta) {
        badges.push("Beta");
      }
      if (item.images?.some((img) => img.identifier === "new.svg")) {
        badges.push("New");
      }
      if (badges.length > 0) {
        titleLine += ` *${badges.join(" | ")}*`;
      }
      content += titleLine + "\n";
      if (item.description) {
        content += `${item.description}
`;
      }
      const metadata = [];
      if (item.technology && item.category !== "technology") {
        metadata.push(`Technology: ${item.technology}`);
      }
      if (item.year && item.category === "wwdc") {
        metadata.push(`Year: ${item.year}`);
      }
      if (metadata.length > 0) {
        content += `*${metadata.join(" | ")}*
`;
      }
      content += "\n";
    });
  });
  content += "\n---\n\n[View all updates on Apple Developer](https://developer.apple.com/documentation/updates)";
  return content;
}
export {
  handleGetDocumentationUpdates
};
