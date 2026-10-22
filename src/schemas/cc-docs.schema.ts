/**
 * Zod schemas for the Claude Code docs tools (TRDD-WXJTXCAY).
 *
 * Public surface (card Requirements): search_claude_code_docs { query,
 * maxPages?, maxResults? } and get_claude_code_doc_content { url, sectionId? }.
 * Both limits default to 5; Jev capping is a later increment — this increment
 * only validates shape.
 */

import { z } from 'zod';

/** Schema for search_claude_code_docs */
export const searchClaudeCodeDocsSchema = z.object({
  query: z.string().min(1).describe('Search query against the live Claude Code documentation index'),
  maxPages: z.number().int().min(1).default(5).describe('Maximum number of index pages considered (default 5)'),
  maxResults: z.number().int().min(1).default(5).describe('Maximum number of results returned (default 5)'),
});

/** Schema for get_claude_code_doc_content */
export const getClaudeCodeDocContentSchema = z.object({
  url: z.string().min(1).describe('Claude Code docs page URL (https://code.claude.com/docs/en/... .md) returned by search_claude_code_docs'),
  sectionId: z.string().optional().describe('Exact sectionId returned by search_claude_code_docs (format <page-slug>--<heading-slug>[--...][~N]); omit it to read the whole page.'),
});
