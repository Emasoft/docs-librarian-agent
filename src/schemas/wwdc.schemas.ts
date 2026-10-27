/**
 * Zod schemas for WWDC tools
 */

import { z } from 'zod';
import { API_LIMITS, JEV_CONFIG } from '../utils/constants.js';
import { RANKINGS } from '../utils/ranking.js';

/**
 * Schema for list_wwdc_videos
 */
export const listWWDCVideosSchema = z.object({
  year: z.string().optional().describe('Filter by WWDC year'),
  topic: z.string().optional().describe('Filter by topic keyword'),
  hasCode: z.boolean().optional().describe('Filter by code availability'),
  limit: z.number().min(1).max(200).default(50).describe('Maximum number of videos'),
});

/**
 * Schema for search_wwdc_content
 */
export const searchWWDCContentSchema = z.object({
  query: z.string().min(1).describe('Search query'),
  searchIn: z.enum(['transcript', 'code', 'both']).default('both').describe('Where to search'),
  year: z.string().optional().describe('Filter by WWDC year'),
  language: z.string().optional().describe('Filter code by language'),
  // No zod default: the handler must tell 'limit omitted' (Jev scores every candidate) from an explicit limit.
  // Max is the Jev cap; the handler rejects limit > WWDC_SEARCH_MAX_LIMIT when select is off (that cap is not knowable here).
  limit: z.number().min(1).max(JEV_CONFIG.MAX_CANDIDATES).optional().describe(
    `Maximum number of results (default ${API_LIMITS.WWDC_SEARCH_DEFAULT_LIMIT}, max ${API_LIMITS.WWDC_SEARCH_MAX_LIMIT}). With select on: the recall width scored by Jev (max ${JEV_CONFIG.MAX_CANDIDATES}); omitted = every candidate up to ${JEV_CONFIG.MAX_CANDIDATES}`,
  ),
  select: z.boolean().optional()
    .describe('Jev semantic selection: keep only the best-matching videos. Default: on when a Jev key is found (see APPLE_DOCS_MCP_JEV_RERANK=0 to turn off); true while it is off is an error'),
  maxResults: z.number().int().min(1).max(JEV_CONFIG.MAX_RESULTS).default(JEV_CONFIG.DEFAULT_MAX_RESULTS)
    .describe(`With select on: how many videos to return at most (1-${JEV_CONFIG.MAX_RESULTS}, default ${JEV_CONFIG.DEFAULT_MAX_RESULTS})`),
  ranking: z.enum(RANKINGS).optional()
    .describe('Ranking route: classic = the original substring match; relevance = relaxed matching (any query word, prefixes, typos) ranked by coverage, then Jev. Default follows APPLE_DOCS_MCP_RANKING, else relevance'),
});

/**
 * Schema for get_wwdc_video
 */
export const getWWDCVideoSchema = z.object({
  year: z.string().describe('WWDC year'),
  videoId: z.string().describe('Video ID'),
  includeTranscript: z.boolean().default(true).describe('Include transcript'),
  includeCode: z.boolean().default(true).describe('Include code examples'),
});

/**
 * Schema for get_wwdc_code_examples
 */
export const getWWDCCodeExamplesSchema = z.object({
  framework: z.string().optional().describe('Filter by framework'),
  topic: z.string().optional().describe('Filter by topic'),
  year: z.string().optional().describe('Filter by WWDC year'),
  language: z.string().optional().describe('Filter by programming language'),
  limit: z.number().min(1).max(100).default(30).describe('Maximum number of examples'),
});

/**
 * Schema for browse_wwdc_topics
 */
export const browseWWDCTopicsSchema = z.object({
  topicId: z.string().optional().describe('Specific topic ID to browse'),
  includeVideos: z.boolean().default(true).describe('Include video list'),
  year: z.string().optional().describe('Filter videos by year'),
  limit: z.number().min(1).max(100).default(20).describe('Maximum number of videos per topic'),
});

/**
 * Schema for find_related_wwdc_videos
 */
export const findRelatedWWDCVideosSchema = z.object({
  videoId: z.string().describe('Video ID to find related videos for'),
  year: z.string().describe('Year of the source video'),
  includeExplicitRelated: z.boolean().default(true).describe('Include explicitly related videos'),
  includeTopicRelated: z.boolean().default(true).describe('Include videos from same topics'),
  includeYearRelated: z.boolean().default(false).describe('Include videos from same year'),
  limit: z.number().min(1).max(50).default(15).describe('Maximum number of related videos'),
});

/**
 * Schema for list_wwdc_years
 */
export const listWWDCYearsSchema = z.object({});