/**
 * Tool handlers for Apple Developer Documentation MCP Server
 */

import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import {
  searchAppleDocsSchema,
  getAppleDocContentSchema,
  listTechnologiesSchema,
  searchFrameworkSymbolsSchema,
  getRelatedApisSchema,
  resolveReferencesBatchSchema,
  getPlatformCompatibilitySchema,
  findSimilarApisSchema,
  getDocumentationUpdatesSchema,
  getTechnologyOverviewsSchema,
  getSampleCodeSchema,
  searchAppleDesignDocsSchema,
  getAppleDesignContentSchema,
  listAppleDesignResourcesSchema,
  downloadAppleDesignResourceSchema,
  getAppleDesignExamplesSchema,
  searchClaudeCodeDocsSchema,
  getClaudeCodeDocContentSchema,
  getClaudeCodeChangelogSchema,
  getAppleSdkChangelogSchema,
  searchClaudeCodeChangelogSchema,
} from '../schemas/index.js';
import {
  listWWDCVideosSchema,
  searchWWDCContentSchema,
  getWWDCVideoSchema,
  getWWDCCodeExamplesSchema,
  browseWWDCTopicsSchema,
  findRelatedWWDCVideosSchema,
} from '../schemas/wwdc.schemas.js';
import {
  handleListWWDCVideos,
  handleSearchWWDCContent,
  handleGetWWDCVideo,
  handleGetWWDCCodeExamples,
  handleBrowseWWDCTopics,
  handleFindRelatedWWDCVideos,
  handleListWWDCYears,
} from './wwdc/wwdc-handlers.js';
import {
  handleSearchClaudeCodeDocs,
  handleGetClaudeCodeDocContent,
  handleGetClaudeCodeChangelog,
  handleSearchClaudeCodeChangelog,
} from './cc-docs/cc-docs-handlers.js';
import { readAppleSdkChangelog } from './apple-sdk/apple-sdk-changelog.js';
import { warmUpCaches, schedulePeriodicCacheRefresh } from '../utils/cache-warmer.js';
import { cleanupLegacyCaches } from '../utils/legacy-cache-cleanup.js';
import { logger } from '../utils/logger.js';

/**
 * Tool handler function type
 */
export type ToolHandler = (
  args: unknown,
  server: any
) => Promise<CallToolResult>;

/**
 * Map of tool names to their handlers
 */
export const toolHandlers: Record<string, ToolHandler> = {
  get_performance_report: async () => {
    const { httpClient } = await import('../utils/http-client.js');
    const { getCacheWarmUpStatus } = await import('../utils/cache-warmer.js');
    const { globalRateLimiter } = await import('../utils/rate-limiter.js');

    let report = '# Performance Report\n\n';

    // HTTP Client Performance
    report += httpClient.getPerformanceReport();
    report += '\n\n';

    // Cache Warm-up Status
    const warmUpStatus = getCacheWarmUpStatus();
    report += '## Cache Warm-up Status\n\n';
    report += `- **Total Cache Entries:** ${warmUpStatus.totalCacheEntries}\n`;
    report += `- **API Cache:** ${warmUpStatus.apiCacheSize} entries\n`;
    report += `- **Technologies Cache:** ${warmUpStatus.technologiesCacheSize} entries\n`;
    report += `- **Updates Cache:** ${warmUpStatus.updatesCacheSize} entries\n`;
    report += `- **Overviews Cache:** ${warmUpStatus.overviewsCacheSize} entries\n\n`;

    // Rate Limiter Status
    const rateLimiterStats = globalRateLimiter.getStats();
    report += '## Rate Limiter Status\n\n';
    report += `- **Current Requests:** ${rateLimiterStats.currentRequests}/${rateLimiterStats.maxRequests}\n`;
    report += `- **Utilization:** ${rateLimiterStats.utilizationRate}\n`;
    report += `- **Window:** ${rateLimiterStats.windowMs / 1000}s\n`;

    return {
      content: [
        {
          type: 'text',
          text: report,
        },
      ],
    };
  },

  get_cache_stats: async () => {
    const {
      apiCache,
      searchCache,
      indexCache,
      technologiesCache,
      updatesCache,
      sampleCodeCache,
      technologyOverviewsCache,
      designContentCache,
      designResourcesCache,
    } = await import('../utils/cache.js');

    const stats = {
      apiCache: apiCache.getStats(),
      searchCache: searchCache.getStats(),
      indexCache: indexCache.getStats(),
      technologiesCache: technologiesCache.getStats(),
      updatesCache: updatesCache.getStats(),
      sampleCodeCache: sampleCodeCache.getStats(),
      technologyOverviewsCache: technologyOverviewsCache.getStats(),
      designContentCache: designContentCache.getStats(),
      designResourcesCache: designResourcesCache.getStats(),
    };

    let report = '# Cache Statistics Report\n\n';

    Object.entries(stats).forEach(([name, stat]) => {
      report += `## ${name}\n`;
      report += `- Size: ${stat.size}/${stat.maxSize}\n`;
      report += `- Hit Rate: ${stat.hitRate}\n`;
      report += `- Hits: ${stat.hits}\n`;
      report += `- Misses: ${stat.misses}\n\n`;
    });

    return {
      content: [
        {
          type: 'text',
          text: report,
        },
      ],
    };
  },

  search_apple_docs: async (args, server) => {
    const validatedArgs = searchAppleDocsSchema.parse(args);
    return await server.searchAppleDocs(validatedArgs.query, validatedArgs.type, validatedArgs.select, validatedArgs.maxResults, validatedArgs.ranking);
  },

  get_apple_doc_content: async (args, server) => {
    const validatedArgs = getAppleDocContentSchema.parse(args);
    return await server.getAppleDocContent(
      validatedArgs.url,
      validatedArgs.includeRelatedApis,
      validatedArgs.includeReferences,
      validatedArgs.includeSimilarApis,
      validatedArgs.includePlatformAnalysis,
    );
  },

  search_apple_design_docs: async (args, server) => {
    const validatedArgs = searchAppleDesignDocsSchema.parse(args);
    return await server.searchAppleDesignDocs(
      validatedArgs.query,
      validatedArgs.contentType,
      validatedArgs.platform,
      validatedArgs.limit,
    );
  },

  get_apple_design_content: async (args, server) => {
    const validatedArgs = getAppleDesignContentSchema.parse(args);
    return await server.getAppleDesignContent(validatedArgs.url);
  },

  list_apple_design_resources: async (args, server) => {
    const validatedArgs = listAppleDesignResourcesSchema.parse(args ?? {});
    return await server.listAppleDesignResources(
      validatedArgs.category,
      validatedArgs.platform,
      validatedArgs.format,
      validatedArgs.searchQuery,
      validatedArgs.limit,
    );
  },

  download_apple_design_resource: async (args, server) => {
    const validatedArgs = downloadAppleDesignResourceSchema.parse(args ?? {});
    return await server.downloadAppleDesignResource(
      validatedArgs.resourceId,
      validatedArgs.url,
      validatedArgs.maxBytes,
    );
  },

  get_apple_design_examples: async (args, server) => {
    const validatedArgs = getAppleDesignExamplesSchema.parse(args ?? {});
    return await server.getAppleDesignExamples(
      validatedArgs.url,
      validatedArgs.resourceId,
      validatedArgs.query,
      validatedArgs.limit,
    );
  },

  list_technologies: async (args, server) => {
    const validatedArgs = listTechnologiesSchema.parse(args);
    return await server.listTechnologies(
      validatedArgs.category,
      validatedArgs.language,
      validatedArgs.includeBeta,
      validatedArgs.limit,
    );
  },

  search_framework_symbols: async (args, server) => {
    const validatedArgs = searchFrameworkSymbolsSchema.parse(args);
    return await server.searchFrameworkSymbols(
      validatedArgs.framework,
      validatedArgs.symbolType,
      validatedArgs.namePattern,
      validatedArgs.language,
      validatedArgs.limit,
    );
  },

  get_related_apis: async (args, server) => {
    const validatedArgs = getRelatedApisSchema.parse(args);
    return await server.getRelatedApis(
      validatedArgs.apiUrl,
      validatedArgs.includeInherited,
      validatedArgs.includeConformance,
      validatedArgs.includeSeeAlso,
    );
  },

  resolve_references_batch: async (args, server) => {
    const validatedArgs = resolveReferencesBatchSchema.parse(args);
    return await server.resolveReferencesBatch(
      validatedArgs.sourceUrl,
      validatedArgs.maxReferences,
      validatedArgs.filterByType,
    );
  },

  get_platform_compatibility: async (args, server) => {
    const validatedArgs = getPlatformCompatibilitySchema.parse(args);
    return await server.getPlatformCompatibility(
      validatedArgs.apiUrl,
      validatedArgs.compareMode,
      validatedArgs.includeRelated,
    );
  },

  find_similar_apis: async (args, server) => {
    const validatedArgs = findSimilarApisSchema.parse(args);
    return await server.findSimilarApis(
      validatedArgs.apiUrl,
      validatedArgs.searchDepth,
      validatedArgs.filterByCategory,
      validatedArgs.includeAlternatives,
    );
  },

  get_documentation_updates: async (args, server) => {
    const validatedArgs = getDocumentationUpdatesSchema.parse(args);
    return await server.getDocumentationUpdates(
      validatedArgs.category,
      validatedArgs.technology,
      validatedArgs.year,
      validatedArgs.searchQuery,
      validatedArgs.includeBeta,
      validatedArgs.limit,
    );
  },

  get_technology_overviews: async (args, server) => {
    const validatedArgs = getTechnologyOverviewsSchema.parse(args);
    return await server.getTechnologyOverviews(
      validatedArgs.category,
      validatedArgs.platform,
      validatedArgs.searchQuery,
      validatedArgs.includeSubcategories,
      validatedArgs.limit,
    );
  },

  get_sample_code: async (args, server) => {
    const validatedArgs = getSampleCodeSchema.parse(args);
    return await server.getSampleCode(
      validatedArgs.framework,
      validatedArgs.beta,
      validatedArgs.searchQuery,
      validatedArgs.limit,
    );
  },

  // WWDC tools
  list_wwdc_videos: async (args, _server) => {
    const validatedArgs = listWWDCVideosSchema.parse(args);
    const result = await handleListWWDCVideos(
      validatedArgs.year,
      validatedArgs.topic,
      validatedArgs.hasCode,
      validatedArgs.limit,
    );
    return { content: [{ type: 'text', text: result }] };
  },

  search_wwdc_content: async (args, _server) => {
    const validatedArgs = searchWWDCContentSchema.parse(args);
    const result = await handleSearchWWDCContent(
      validatedArgs.query,
      validatedArgs.searchIn,
      validatedArgs.year,
      validatedArgs.language,
      validatedArgs.limit,
      validatedArgs.select,
      validatedArgs.maxResults,
      validatedArgs.ranking,
    );
    return { content: [{ type: 'text', text: result }] };
  },

  get_wwdc_video: async (args, _server) => {
    const validatedArgs = getWWDCVideoSchema.parse(args);
    const result = await handleGetWWDCVideo(
      validatedArgs.year,
      validatedArgs.videoId,
      validatedArgs.includeTranscript,
      validatedArgs.includeCode,
    );
    return { content: [{ type: 'text', text: result }] };
  },

  get_wwdc_code_examples: async (args, _server) => {
    const validatedArgs = getWWDCCodeExamplesSchema.parse(args);
    const result = await handleGetWWDCCodeExamples(
      validatedArgs.framework,
      validatedArgs.topic,
      validatedArgs.year,
      validatedArgs.language,
      validatedArgs.limit,
    );
    return { content: [{ type: 'text', text: result }] };
  },

  browse_wwdc_topics: async (args, _server) => {
    const validatedArgs = browseWWDCTopicsSchema.parse(args);
    const result = await handleBrowseWWDCTopics(
      validatedArgs.topicId,
      validatedArgs.includeVideos,
      validatedArgs.year,
      validatedArgs.limit,
    );
    return { content: [{ type: 'text', text: result }] };
  },

  find_related_wwdc_videos: async (args, _server) => {
    const validatedArgs = findRelatedWWDCVideosSchema.parse(args);
    const result = await handleFindRelatedWWDCVideos(
      validatedArgs.videoId,
      validatedArgs.year,
      validatedArgs.includeExplicitRelated,
      validatedArgs.includeTopicRelated,
      validatedArgs.includeYearRelated,
      validatedArgs.limit,
    );
    return { content: [{ type: 'text', text: result }] };
  },

  list_wwdc_years: async (_args, _server) => {
    const result = await handleListWWDCYears();
    return { content: [{ type: 'text', text: result }] };
  },

  // Claude Code docs tools
  search_claude_code_docs: async (args, _server) => {
    const validatedArgs = searchClaudeCodeDocsSchema.parse(args);
    const result = await handleSearchClaudeCodeDocs(
      validatedArgs.query,
      validatedArgs.maxPages,
      validatedArgs.maxResults,
      { reportsDir: validatedArgs.reportsDir },
    );
    return { content: [{ type: 'text', text: result }] };
  },

  get_claude_code_doc_content: async (args, _server) => {
    const validatedArgs = getClaudeCodeDocContentSchema.parse(args);
    const result = await handleGetClaudeCodeDocContent(validatedArgs.url, validatedArgs.sectionId);
    return { content: [{ type: 'text', text: result }] };
  },

  get_claude_code_changelog: async (args, _server) => {
    const validatedArgs = getClaudeCodeChangelogSchema.parse(args);
    const result = await handleGetClaudeCodeChangelog(validatedArgs);
    return { content: [{ type: 'text', text: result }] };
  },

  get_apple_sdk_changelog: async (args, _server) => {
    const validatedArgs = getAppleSdkChangelogSchema.parse(args);
    const result = await readAppleSdkChangelog(validatedArgs);
    return { content: [{ type: 'text', text: result }] };
  },
  search_claude_code_changelog: async (args, _server) => {
    const validatedArgs = searchClaudeCodeChangelogSchema.parse(args);
    const { query, ...request } = validatedArgs;
    const result = await handleSearchClaudeCodeChangelog(query, request);
    return { content: [{ type: 'text', text: result }] };
  },
};

// TRDD-ENI8BEI9: tools that must not start the Apple cache warm-up. WHY: the four Claude Code
// docs tools talk to GitHub/Anthropic hosts, not developer.apple.com, and the two stats tools
// (get_performance_report, get_cache_stats) only report in-process state; a session using only
// these must never cause developer.apple.com warm-up traffic.
const NO_WARMUP_TOOLS: ReadonlySet<string> = new Set([
  'search_claude_code_docs',
  'get_claude_code_doc_content',
  'get_claude_code_changelog',
  'search_claude_code_changelog',
  'get_performance_report',
  'get_cache_stats',
]);

// Once-guard of the legacy cache cleanup (legacy-cache-cleanup.ts): started on the first tool call of any kind, never at startup.
let legacyCleanupStarted = false;
// Test seam: replaces cleanupLegacyCaches so a test can observe the trigger without touching any folder.
let legacyCleanupOverride: (() => Promise<unknown>) | null = null;

/**
 * Test-only: replace the legacy cache cleanup with `fn` (null restores the real one) and re-arm its once-guard. WHY a seam and not a
 * NODE_ENV switch: the wiring (first tool call runs it once, a rejection never fails the call) must be testable without the real
 * cleanup, which deletes folders in the real home.
 */
export function setLegacyCleanupForTests(fn: (() => Promise<unknown>) | null): void {
  legacyCleanupOverride = fn;
  legacyCleanupStarted = false;
}

/**
 * Delete the cache folders of earlier versions, once per process (and once per machine: the cleanup itself writes a marker file).
 * Fire-and-forget: it never delays or fails the tool call. WHY the first tool call and not startup: startup must stay network- and
 * disk-quiet (TRDD-ENI8BEI9). WHY skipped under Jest unless a test installed its own cleanup: the real cleanup deletes folders in the
 * real home folder, which a test must never touch; its own test passes a temporary home.
 */
function startLegacyCacheCleanup(): void {
  if (legacyCleanupStarted || (legacyCleanupOverride === null && process.env.NODE_ENV === 'test')) {
    return;
  }
  legacyCleanupStarted = true;
  const run = legacyCleanupOverride ?? cleanupLegacyCaches;
  // The async wrapper turns a synchronous throw of `run` into a rejection too, so no failure can escape into the tool call.
  (async () => run())().catch((error: unknown) => {
    logger.warn(`Legacy cache cleanup failed: ${error instanceof Error ? error.message : String(error)}`);
  });
}

// TRDD-ENI8BEI9: once-guard so the warm-up and its 30-minute refresh timer start at most once per
// process; a second start would stack timers and repeat the downloads.
let warmUpStarted = false;

/** Test-only: re-arm the once-guard so a test can observe a fresh first start. */
export function resetLazyWarmUpForTests(): void {
  warmUpStarted = false;
}

/** For the one-shot command line: it exits right after its tool call, so a warm-up would only be downloaded and thrown away. */
export function disableLazyWarmUp(): void {
  warmUpStarted = true;
}

/**
 * Start the Apple cache warm-up and its periodic refresh, once, on the first Apple tool call.
 * Fire-and-forget: it never delays or fails the tool call (errors are logged only). WHY lazy
 * (TRDD-ENI8BEI9): the old startup warm-up hit developer.apple.com at every session start, also
 * for users who only use the Claude Code docs tools.
 */
function startLazyWarmUp(toolName: string): void {
  if (warmUpStarted || NO_WARMUP_TOOLS.has(toolName)) {
    return;
  }
  warmUpStarted = true;
  try {
    warmUpCaches().catch((error: unknown) => {
      logger.error('Background cache warm-up failed:', error);
    });
    schedulePeriodicCacheRefresh();
  } catch (error) {
    logger.error('Failed to start cache warm-up:', error);
  }
}

/**
 * Handle tool call with the appropriate handler
 */
export async function handleToolCall(
  toolName: string,
  args: unknown,
  server: any,
): Promise<CallToolResult> {
  try {
    const handler = toolHandlers[toolName];
    if (!handler) {
      throw new Error(`Unknown tool: ${toolName}`);
    }

    // TRDD-ENI8BEI9: lazy warm-up trigger (no-op after the first Apple tool call).
    startLazyWarmUp(toolName);
    startLegacyCacheCleanup();

    return await handler(args, server);
  } catch (error) {
    // Return error response for validation errors and unknown tools
    return {
      content: [{
        type: 'text',
        text: `Error: ${error instanceof Error ? error.message : String(error)}`,
      }],
      isError: true,
    };
  }
}
