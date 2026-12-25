import { memberParent } from "./search-order.js";
import { JEV_CONFIG } from "../utils/constants.js";
import { logger } from "../utils/logger.js";
function formatSearchResults(results, query, filterType, searchUrl, opts) {
  const { ranking, layout = "grouped", noStrongMatch = false, scored } = opts;
  const relevance = ranking === "relevance";
  let content = "";
  content += "# Apple Documentation Search Results\n\n";
  content += `**Query:** "${query}"
`;
  content += `**Filter:** ${filterType}
`;
  content += relevance && scored !== void 0 ? `**Results found:** ${scored} candidates (${results.length} selected)

` : `**Results found:** ${results.length}

`;
  if (scored !== void 0) {
    content += `${opts.selectedNote ?? `Selected ${results.length} of ${scored} candidates by relevance (Jev)`}

`;
  }
  if (opts.usage) {
    content += `${opts.usage}

`;
  }
  for (const failure of opts.incomplete ?? []) {
    content += `> Expansion incomplete: ${failure}

`;
  }
  if (noStrongMatch) {
    content += relevance ? formatNoStrongMatch(results) : formatClassicNoStrongMatch(results);
  } else if (opts.weakMatch) {
    const best = Math.max(...results.map((r) => r.score ?? 0));
    content += `> **Weak match:** the best score is ${best.toFixed(2)} (below ${JEV_CONFIG.WEAK_MATCH.toFixed(2)}). These results are related to the query, not a confident answer; try shorter identifier-level queries.

`;
  }
  const videoSuggestion = getVideoSuggestion(query);
  if (videoSuggestion) {
    content += videoSuggestion;
  }
  if (results.length === 0) {
    content += formatNoResultsMessage(query, filterType, searchUrl);
    return content;
  }
  if (layout === "flat") {
    results.forEach((result, i) => {
      content += formatSingleResult(result, i + 1);
    });
  } else if (layout === "members") {
    content += formatMemberGroups(results);
  } else {
    const groupedResults = groupResultsByType(results);
    Object.entries(groupedResults).forEach(([type, typeResults]) => {
      content += formatResultGroup(type, typeResults);
    });
  }
  if (opts.poolLine) {
    content += `${opts.poolLine}

`;
  }
  content += formatSearchFooter(searchUrl);
  return content;
}
function formatClassicNoStrongMatch(results) {
  return `> **No strong match:** no result scored above the relevance threshold; the best score is ${results[0]?.score?.toFixed(2)}. Treat the result below as a weak guess.

`;
}
function formatNoStrongMatch(results) {
  const best = Math.max(...results.map((r) => r.score ?? 0));
  const entries = results.length > 1 ? "The first entry is the top search result (pinned); the second is Jev's best guess. Treat both as weak guesses." : "The only entry is both the top search result and Jev's best guess. Treat it as a weak guess.";
  return `> **No strong match:** no result scored above ${JEV_CONFIG.NO_STRONG_MATCH.toFixed(2)}; the best score is ${best.toFixed(2)}. ${entries}

`;
}
function formatMemberGroups(results) {
  const grouped = (r) => r.pinned ? void 0 : memberParent(r);
  const counts = /* @__PURE__ */ new Map();
  results.forEach((r) => {
    const parent = grouped(r);
    if (parent !== void 0) {
      counts.set(parent, (counts.get(parent) ?? 0) + 1);
    }
  });
  let content = "";
  let current;
  results.forEach((result, i) => {
    const parent = grouped(result);
    if (parent !== void 0 && parent !== current) {
      content += `## Members of ${parent} (${counts.get(parent)})

`;
    }
    current = parent;
    content += formatSingleResult(result, i + 1);
  });
  return content;
}
function formatNoResultsMessage(query, filterType, searchUrl) {
  let content = "## No Results Found\n\n";
  content += `No ${filterType === "all" ? "" : filterType + " "}results found for "${query}".

`;
  content += "### Suggestions:\n";
  content += "- Try using different keywords\n";
  content += "- Check spelling\n";
  content += "- Use more general terms\n";
  content += '- Try searching for framework names (e.g., "SwiftUI", "UIKit")\n';
  const videoSuggestion = getVideoSuggestion(query);
  if (videoSuggestion) {
    content += "- For WWDC videos, use the dedicated WWDC tools\n";
  }
  content += `
[View search on Apple Developer](${searchUrl})`;
  return content;
}
function groupResultsByType(results) {
  const groups = {};
  results.forEach((result) => {
    const displayType = getDisplayType(result.type);
    if (!groups[displayType]) {
      groups[displayType] = [];
    }
    groups[displayType].push(result);
  });
  return groups;
}
function getDisplayType(type) {
  const typeDisplayNames = {
    "documentation": "\u{1F4DA} API Documentation",
    "documentation-article": "\u{1F4C4} Articles",
    "documentation-tutorial": "\u{1F4D6} Tutorials",
    "sample-code": "\u{1F4BB} Sample Code",
    "guide": "\u{1F4CB} Guides"
  };
  return typeDisplayNames[type] || "\u{1F4DD} Other";
}
function formatResultGroup(type, results) {
  let content = `## ${type}

`;
  results.forEach((result, index) => {
    content += formatSingleResult(result, index + 1);
  });
  return content;
}
function formatSingleResult(result, index) {
  let content = `### ${index}. ${result.title}`;
  const badges = [];
  if (result.pinned) {
    badges.push("\u{1F4CC} Top search result");
  }
  if (result.beta) {
    badges.push("\u{1F9EA} Beta");
  }
  if (badges.length > 0) {
    content += ` ${badges.join(" ")}`;
  }
  content += "\n\n";
  if (result.framework) {
    content += `**Framework:** ${result.framework}
`;
  }
  content += `**Type:** ${result.type.replace(/-/g, " ")}
`;
  if (result.score !== void 0) {
    content += `**Relevance score:** ${result.score.toFixed(2)}
`;
  }
  if (result.origin) {
    content += `**Found via:** ${result.origin}
`;
  }
  if (result.description) {
    content += `**Description:** ${result.description}
`;
  }
  content += `**URL:** ${result.url}

`;
  return content;
}
function formatSearchFooter(searchUrl) {
  return `---

[View all results on Apple Developer](${searchUrl})`;
}
function getVideoSuggestion(query) {
  const videoKeywords = [
    "video",
    "wwdc",
    "session",
    "presentation",
    "talk",
    "keynote",
    "demo",
    "tutorial",
    "walkthrough",
    "overview",
    "introduction",
    "deep dive",
    "best practices",
    "tips",
    "tricks"
  ];
  const queryLower = query.toLowerCase();
  const hasVideoKeyword = videoKeywords.some((keyword) => queryLower.includes(keyword));
  const hasYearPattern = /\b(20[2-9][0-9]|wwdc[2-9][0-9])\b/i.test(query);
  if (hasVideoKeyword || hasYearPattern) {
    return `## \u{1F4A1} Looking for WWDC Videos?

This search covers documentation and samples, but not WWDC videos. For WWDC content, try these tools:

- **\`list_wwdc_videos\`** - Browse WWDC videos by year, topic, or code availability
- **\`search_wwdc_content\`** - Search through video transcripts and code examples
- **\`browse_wwdc_topics\`** - Explore videos organized by topic categories

---

`;
  }
  return null;
}
function formatSearchResultsResponse(results, query, searchUrl, filterType, opts) {
  try {
    const formattedContent = formatSearchResults(results, query, filterType, searchUrl, opts);
    return {
      content: [{
        type: "text",
        text: formattedContent
      }]
    };
  } catch (error) {
    logger.error("Error formatting search results:", error);
    return {
      content: [{
        type: "text",
        text: `Error formatting search results: ${error instanceof Error ? error.message : "Unknown error"}`
      }]
    };
  }
}
export {
  formatSearchResults,
  formatSearchResultsResponse
};
