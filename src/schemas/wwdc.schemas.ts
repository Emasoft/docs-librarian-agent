/**
 * Zod schemas for WWDC tools
 */

import * as z from '../utils/schema.js';
import { API_LIMITS, JEV_CONFIG } from '../utils/constants.js';
import { RANKINGS } from '../utils/ranking.js';

/**
 * Schema for list_wwdc_videos
 */
export const listWWDCVideosSchema = z.object({
  // TRDD-3TQ6K93M: year reaches a file path (by-year/<year>/index.json); 'all' means no filter.
  year: z.string().regex(/^(\d{4}|all)$/, 'year must be four digits (for example 2025) or "all"').optional().describe('Filter by WWDC year'),
  // No pattern on topic: it is a FREE KEYWORD. The handler tries it as a topic id only when it holds a '-',
  // inside catch {}, then falls back to a keyword match; the loader itself refuses a bad id.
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
  // TRDD-3TQ6K93M: no 'all' here, the handler does not treat it as no filter.
  year: z.string().regex(/^\d{4}$/, 'year must be four digits (for example 2025)').optional().describe('Filter by WWDC year'),
  language: z.string().optional().describe('Filter code by language'),
  // No schema default: the handler must tell 'limit omitted' (Jev scores every candidate) from an explicit limit.
  // Max is the Jev cap; the handler rejects limit > WWDC_SEARCH_MAX_LIMIT when select is off (that cap is not knowable here).
  limit: z.number().min(1).max(JEV_CONFIG.MAX_CANDIDATES).optional().describe(
    `Maximum number of results (default ${API_LIMITS.WWDC_SEARCH_DEFAULT_LIMIT}, max ${API_LIMITS.WWDC_SEARCH_MAX_LIMIT}). With select on: the recall width scored by Jev (max ${JEV_CONFIG.MAX_CANDIDATES}); omitted = every candidate up to ${JEV_CONFIG.MAX_CANDIDATES}`,
  ),
  select: z.boolean().optional()
    .describe('Jev semantic selection: keep only the best-matching videos. Default: on when a Jev key is found (see DOCS_LIBRARIAN_JEV_RERANK=0 to turn off); true while it is off is an error'),
  maxResults: z.number().int().min(1).max(JEV_CONFIG.MAX_RESULTS).default(JEV_CONFIG.DEFAULT_MAX_RESULTS)
    .describe(`With select on: how many videos to return at most (1-${JEV_CONFIG.MAX_RESULTS}, default ${JEV_CONFIG.DEFAULT_MAX_RESULTS})`),
  ranking: z.enum(RANKINGS).optional()
    .describe('Ranking route: classic = the original substring match; relevance = relaxed matching (any query word, prefixes, typos) ranked by coverage, then Jev. Default follows DOCS_LIBRARIAN_RANKING, else relevance'),
});

/**
 * Schema for get_wwdc_video
 */
export const getWWDCVideoSchema = z.object({
  // TRDD-3TQ6K93M: year and videoId are interpolated into videos/<year>-<videoId>.json.
  year: z.string().regex(/^\d{4}$/, 'year must be four digits (for example 2025)').describe('WWDC year'),
  videoId: z.string().regex(/^\d+$/, 'videoId must be digits only').describe('Video ID'),
  includeTranscript: z.boolean().default(true).describe('Include transcript'),
  includeCode: z.boolean().default(true).describe('Include code examples'),
});

/**
 * Schema for get_wwdc_code_examples
 */
export const getWWDCCodeExamplesSchema = z.object({
  framework: z.string().optional().describe('Filter by framework'),
  // No pattern on topic: free keyword (see listWWDCVideosSchema).
  topic: z.string().optional().describe('Filter by topic'),
  // TRDD-3TQ6K93M: no 'all' here, the handler does not treat it as no filter.
  year: z.string().regex(/^\d{4}$/, 'year must be four digits (for example 2025)').optional().describe('Filter by WWDC year'),
  language: z.string().optional().describe('Filter by programming language'),
  limit: z.number().min(1).max(100).default(30).describe('Maximum number of examples'),
});

/**
 * Schema for browse_wwdc_topics
 */
export const browseWWDCTopicsSchema = z.object({
  // TRDD-3TQ6K93M: topicId is interpolated into by-topic/<topicId>/index.json.
  topicId: z.string().regex(/^[a-z0-9-]+$/, 'topicId must be lowercase letters, digits and hyphens').optional().describe('Specific topic ID to browse'),
  includeVideos: z.boolean().default(true).describe('Include video list'),
  year: z.string().regex(/^(\d{4}|all)$/, 'year must be four digits (for example 2025) or "all"').optional().describe('Filter videos by year'),
  limit: z.number().min(1).max(100).default(20).describe('Maximum number of videos per topic'),
});

/**
 * Schema for find_related_wwdc_videos
 */
export const findRelatedWWDCVideosSchema = z.object({
  // TRDD-3TQ6K93M: videoId and year are interpolated into file paths.
  videoId: z.string().regex(/^\d+$/, 'videoId must be digits only').describe('Video ID to find related videos for'),
  year: z.string().regex(/^\d{4}$/, 'year must be four digits (for example 2025)').describe('Year of the source video'),
  includeExplicitRelated: z.boolean().default(true).describe('Include explicitly related videos'),
  includeTopicRelated: z.boolean().default(true).describe('Include videos from same topics'),
  includeYearRelated: z.boolean().default(false).describe('Include videos from same year'),
  limit: z.number().min(1).max(50).default(15).describe('Maximum number of related videos'),
});

/**
 * Schema for list_wwdc_years
 */
export const listWWDCYearsSchema = z.object({});