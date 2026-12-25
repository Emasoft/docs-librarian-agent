import { technologiesCache, generateUrlCacheKey } from "../utils/cache.js";
import { APPLE_URLS, API_LIMITS } from "../utils/constants.js";
import { httpClient } from "../utils/http-client.js";
import { logger } from "../utils/logger.js";
async function handleListTechnologies(category, language, includeBeta = true, limit = API_LIMITS.DEFAULT_TECHNOLOGIES_LIMIT, signal) {
  try {
    logger.info("Fetching technologies list...");
    const cacheKey = generateUrlCacheKey("technologies", { category, language, includeBeta, limit });
    const cachedResult = technologiesCache.get(cacheKey);
    if (cachedResult) {
      logger.debug("Technologies cache hit");
      return cachedResult;
    }
    const data = await httpClient.getJson(APPLE_URLS.TECHNOLOGIES_JSON, signal ? { signal } : void 0);
    const technologies = parseTechnologies(data);
    const filteredTechnologies = applyTechnologyFilters(technologies, {
      category,
      language,
      includeBeta,
      limit
    });
    const result = formatTechnologiesList(filteredTechnologies);
    technologiesCache.set(cacheKey, result);
    return result;
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    return `Error: Failed to list technologies: ${errorMessage}`;
  }
}
function parseTechnologies(data) {
  const groups = [];
  if (data.sections) {
    data.sections.forEach((section) => {
      if (section.kind === "technologies" && section.groups) {
        section.groups.forEach((group) => {
          if (group.technologies && Array.isArray(group.technologies)) {
            const technologies = group.technologies.map((tech) => ({
              title: tech.title || "",
              identifier: tech.destination?.identifier || tech.identifier || "",
              tags: tech.tags || [],
              languages: tech.languages || [],
              url: tech.destination?.identifier ? tech.destination.identifier.replace("doc://com.apple.documentation/documentation/", "https://developer.apple.com/documentation/") : void 0
            }));
            groups.push({
              name: group.name,
              technologies
            });
          }
        });
      }
    });
  }
  return groups;
}
function applyTechnologyFilters(groups, filters) {
  let filteredGroups = groups.map((group) => {
    if (filters.category && !group.name.toLowerCase().includes(filters.category.toLowerCase())) {
      return null;
    }
    const filteredTechnologies = group.technologies.filter((tech) => {
      if (!filters.includeBeta && tech.tags.includes("Beta")) {
        return false;
      }
      if (filters.language && !tech.languages.includes(filters.language)) {
        return false;
      }
      return true;
    });
    return filteredTechnologies.length > 0 ? { ...group, technologies: filteredTechnologies } : null;
  }).filter((group) => group !== null);
  if (filters.limit !== void 0 && filters.limit >= 0) {
    if (filters.limit === 0) {
      return [];
    }
    let totalCount = 0;
    filteredGroups = filteredGroups.map((group) => {
      const availableSlots = filters.limit - totalCount;
      if (availableSlots <= 0) {
        return null;
      }
      const limitedTechnologies = group.technologies.slice(0, availableSlots);
      totalCount += limitedTechnologies.length;
      return {
        ...group,
        technologies: limitedTechnologies
      };
    }).filter((group) => group !== null && group.technologies.length > 0);
  }
  return filteredGroups;
}
function formatTechnologiesList(groups) {
  if (groups.length === 0) {
    return "No technologies found matching the specified criteria.";
  }
  let content = "# Apple Developer Technologies\n\n";
  const totalTechs = groups.reduce((sum, group) => sum + group.technologies.length, 0);
  const betaTechs = groups.reduce((sum, group) => sum + group.technologies.filter((tech) => tech.tags.includes("Beta")).length, 0);
  content += `*Found ${totalTechs} technologies`;
  if (betaTechs > 0) {
    content += ` (${betaTechs} in beta)`;
  }
  content += "*\n\n";
  groups.forEach((group) => {
    content += `## ${group.name}

`;
    group.technologies.forEach((tech) => {
      const isBeta = tech.tags.includes("Beta");
      const titleWithStatus = isBeta ? `${tech.title} (Beta)` : tech.title;
      content += `### [${titleWithStatus}](${tech.url || "#"})
`;
      const metadata = [];
      if (tech.languages.length > 0) {
        metadata.push(`Languages: ${tech.languages.join(", ")}`);
      }
      const nonBetaTags = tech.tags.filter((tag) => tag !== "Beta");
      if (nonBetaTags.length > 0) {
        metadata.push(`Categories: ${nonBetaTags.join(", ")}`);
      }
      if (metadata.length > 0) {
        content += `*${metadata.join(" | ")}*
`;
      }
      content += "\n";
    });
  });
  content += "\n---\n\n[View all technologies on Apple Developer](https://developer.apple.com/documentation/technologies)";
  return content;
}
export {
  handleListTechnologies
};
