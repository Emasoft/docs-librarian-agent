import type { SearchResult } from './search-result-parser.js';
import { memberParent } from './search-order.js';
import { JEV_CONFIG } from '../utils/constants.js';
import type { Ranking } from '../utils/ranking.js';
import { logger } from '../utils/logger.js';

export type SearchLayout = 'grouped' | 'flat' | 'members';

export interface FormatOptions {
  /** classic: the original output (grouped by type, pre-relevance header); relevance: candidates/usage/banners. */
  ranking?: Ranking;
  /** grouped = by type; flat = score order; members = types first, then "Members of X (N)" groups. Default grouped. */
  layout?: SearchLayout;
  noStrongMatch?: boolean;
  weakMatch?: boolean;
  /** Candidates Jev scored; present only when selection ran (or was skipped by maxResults 1, see selectedNote). */
  scored?: number;
  /** Replaces the "Selected N of M candidates by relevance (Jev)" line. */
  selectedNote?: string;
  /** formatJevUsage line (relevance route). */
  usage?: string;
  /** Pool summary printed after the results (relevance route). */
  poolLine?: string;
  /** Non-fatal expansion failures, each named in the output. */
  incomplete?: string[];
}

/**
 * Formats search results for display
 */
export function formatSearchResults(
  results: SearchResult[],
  query: string,
  filterType: string,
  searchUrl: string,
  opts: FormatOptions = {},
): string {
  const { ranking = 'classic', layout = 'grouped', noStrongMatch = false, scored } = opts;
  const relevance = ranking === 'relevance';
  let content = '';

  // Add header
  content += '# Apple Documentation Search Results\n\n';
  content += `**Query:** "${query}"\n`;
  content += `**Filter:** ${filterType}\n`;
  content += relevance && scored !== undefined
    ? `**Results found:** ${scored} candidates (${results.length} selected)\n\n`
    : `**Results found:** ${results.length}\n\n`;
  if (scored !== undefined) {
    content += `${opts.selectedNote ?? `Selected ${results.length} of ${scored} candidates by relevance (Jev)`}\n\n`;
  }
  if (opts.usage) {
    content += `${opts.usage}\n\n`;
  }
  for (const failure of opts.incomplete ?? []) {
    content += `> Expansion incomplete: ${failure}\n\n`;
  }
  if (noStrongMatch) {
    content += relevance ? formatNoStrongMatch(results) : formatClassicNoStrongMatch(results);
  } else if (opts.weakMatch) {
    const best = Math.max(...results.map(r => r.score ?? 0));
    content += `> **Weak match:** the best score is ${best.toFixed(2)} (below ${JEV_CONFIG.WEAK_MATCH.toFixed(2)}). These results are related to the query, not a confident answer; try shorter identifier-level queries.\n\n`;
  }

  // Check if query might be video-related
  const videoSuggestion = getVideoSuggestion(query);
  if (videoSuggestion) {
    content += videoSuggestion;
  }

  if (results.length === 0) {
    content += formatNoResultsMessage(query, filterType, searchUrl);
    return content;
  }

  if (layout === 'flat') {
    // Jev selection: one flat list (pinned top result first, then score order); the type stays inline per result.
    results.forEach((result, i) => {
      content += formatSingleResult(result, i + 1);
    });
  } else if (layout === 'members') {
    content += formatMemberGroups(results);
  } else {
    // Group results by type
    const groupedResults = groupResultsByType(results);

    // Format each group
    Object.entries(groupedResults).forEach(([type, typeResults]) => {
      content += formatResultGroup(type, typeResults);
    });
  }

  if (opts.poolLine) {
    content += `${opts.poolLine}\n\n`;
  }

  // Add footer
  content += formatSearchFooter(searchUrl);

  return content;
}

// Classic route text, kept byte-identical to the pre-relevance-route output (golden files in tests/fixtures/golden).
function formatClassicNoStrongMatch(results: SearchResult[]): string {
  return `> **No strong match:** no result scored above the relevance threshold; the best score is ${results[0]?.score?.toFixed(2)}. Treat the result below as a weak guess.\n\n`;
}

function formatNoStrongMatch(results: SearchResult[]): string {
  // The pinned direct #1 comes first and may score below the Jev best pick, so report the maximum.
  const best = Math.max(...results.map(r => r.score ?? 0));
  const entries = results.length > 1
    ? "The first entry is the top search result (pinned); the second is Jev's best guess. Treat both as weak guesses."
    : "The only entry is both the top search result and Jev's best guess. Treat it as a weak guess.";
  return `> **No strong match:** no result scored above ${JEV_CONFIG.NO_STRONG_MATCH.toFixed(2)}; the best score is ${best.toFixed(2)}. ${entries}\n\n`;
}

/** Non-members in order, then one "Members of <Type> (N)" section per type, numbering continuing through the list. */
function formatMemberGroups(results: SearchResult[]): string {
  // WHY the pinned row is outside the groups: orderMembersGrouped pins #1 into the head whatever its kind, so a member
  // there is not part of any "Members of X" section; counting it or opening a heading for it printed the heading twice
  // with a count that covered rows not under it.
  const grouped = (r: SearchResult): string | undefined => (r.pinned ? undefined : memberParent(r));
  const counts = new Map<string, number>();
  results.forEach(r => {
    const parent = grouped(r);
    if (parent !== undefined) {
      counts.set(parent, (counts.get(parent) ?? 0) + 1);
    }
  });
  let content = '';
  let current: string | undefined;
  results.forEach((result, i) => {
    const parent = grouped(result);
    if (parent !== undefined && parent !== current) {
      content += `## Members of ${parent} (${counts.get(parent)})\n\n`;
    }
    current = parent;
    content += formatSingleResult(result, i + 1);
  });
  return content;
}

/**
 * Format no results message
 */
function formatNoResultsMessage(query: string, filterType: string, searchUrl: string): string {
  let content = '## No Results Found\n\n';
  content += `No ${filterType === 'all' ? '' : filterType + ' '}results found for "${query}".\n\n`;
  content += '### Suggestions:\n';
  content += '- Try using different keywords\n';
  content += '- Check spelling\n';
  content += '- Use more general terms\n';
  content += '- Try searching for framework names (e.g., "SwiftUI", "UIKit")\n';

  // Add video-specific suggestion if applicable
  const videoSuggestion = getVideoSuggestion(query);
  if (videoSuggestion) {
    content += '- For WWDC videos, use the dedicated WWDC tools\n';
  }

  content += `\n[View search on Apple Developer](${searchUrl})`;
  return content;
}

/**
 * Group results by type
 */
function groupResultsByType(results: SearchResult[]): Record<string, SearchResult[]> {
  const groups: Record<string, SearchResult[]> = {};

  results.forEach(result => {
    const displayType = getDisplayType(result.type);
    if (!groups[displayType]) {
      groups[displayType] = [];
    }
    groups[displayType].push(result);
  });

  return groups;
}

/**
 * Get display type for result
 */
function getDisplayType(type: string): string {
  const typeDisplayNames: Record<string, string> = {
    'documentation': '📚 API Documentation',
    'documentation-article': '📄 Articles',
    'documentation-tutorial': '📖 Tutorials',
    'sample-code': '💻 Sample Code',
    'guide': '📋 Guides',
  };

  return typeDisplayNames[type] || '📝 Other';
}

/**
 * Format a group of results
 */
function formatResultGroup(type: string, results: SearchResult[]): string {
  let content = `## ${type}\n\n`;

  results.forEach((result, index) => {
    content += formatSingleResult(result, index + 1);
  });

  return content;
}

/**
 * Format a single search result
 */
function formatSingleResult(result: SearchResult, index: number): string {
  let content = `### ${index}. ${result.title}`;

  // Add badges
  const badges = [];
  if (result.pinned) {
    badges.push('📌 Top search result');
  }
  if (result.beta) {
    badges.push('🧪 Beta');
  }
  if (badges.length > 0) {
    content += ` ${badges.join(' ')}`;
  }

  content += '\n\n';

  // Add metadata
  if (result.framework) {
    content += `**Framework:** ${result.framework}\n`;
  }
  content += `**Type:** ${result.type.replace(/-/g, ' ')}\n`;
  if (result.score !== undefined) {
    content += `**Relevance score:** ${result.score.toFixed(2)}\n`;
  }
  if (result.origin) {
    content += `**Found via:** ${result.origin}\n`;
  }

  // Add description
  if (result.description) {
    content += `**Description:** ${result.description}\n`;
  }

  // Add URL
  content += `**URL:** ${result.url}\n\n`;

  return content;
}

/**
 * Format search footer
 */
function formatSearchFooter(searchUrl: string): string {
  return `---\n\n[View all results on Apple Developer](${searchUrl})`;
}

/**
 * Check if query might be video-related and provide WWDC tool suggestions
 */
function getVideoSuggestion(query: string): string | null {
  const videoKeywords = [
    'video', 'wwdc', 'session', 'presentation', 'talk', 'keynote',
    'demo', 'tutorial', 'walkthrough', 'overview', 'introduction',
    'deep dive', 'best practices', 'tips', 'tricks',
  ];

  const queryLower = query.toLowerCase();
  const hasVideoKeyword = videoKeywords.some(keyword => queryLower.includes(keyword));

  // Also check for year patterns (e.g., "2024", "2025", "wwdc24")
  const hasYearPattern = /\b(20[2-9][0-9]|wwdc[2-9][0-9])\b/i.test(query);

  if (hasVideoKeyword || hasYearPattern) {
    return `## 💡 Looking for WWDC Videos?

This search covers documentation and samples, but not WWDC videos. For WWDC content, try these tools:

- **\`list_wwdc_videos\`** - Browse WWDC videos by year, topic, or code availability
- **\`search_wwdc_content\`** - Search through video transcripts and code examples
- **\`browse_wwdc_topics\`** - Explore videos organized by topic categories

---

`;
  }

  return null;
}

/**
 * Build the MCP tool response from already-fetched/parsed search results.
 *
 * WHY this used to be `parseSearchResults(html, ...)`: the old implementation
 * scraped `.search-result` nodes out of the Apple search page's HTML with
 * cheerio. That page is now rendered client-side (issues #51, #43), so results
 * are fetched and parsed upstream by apple-search-api.ts / search-result-parser.ts
 * and handed in here already as SearchResult[] — this function only formats them.
 */
export function formatSearchResultsResponse(
  results: SearchResult[],
  query: string,
  searchUrl: string,
  filterType: string = 'all',
  opts: FormatOptions = {},
): { content: Array<{ type: string; text: string }> } {
  try {
    const formattedContent = formatSearchResults(results, query, filterType, searchUrl, opts);

    return {
      content: [{
        type: 'text',
        text: formattedContent,
      }],
    };
  } catch (error) {
    logger.error('Error formatting search results:', error);
    return {
      content: [{
        type: 'text',
        text: `Error formatting search results: ${error instanceof Error ? error.message : 'Unknown error'}`,
      }],
    };
  }
}