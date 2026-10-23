/**
 * Zod schemas for the Claude Code docs tools (TRDD-WXJTXCAY).
 *
 * Public surface (card Requirements): search_claude_code_docs { query,
 * maxPages?, maxResults? } and get_claude_code_doc_content { url, sectionId? }.
 * Both limits default to 5; Jev capping is a later increment — this increment
 * only validates shape.
 */

import { z } from 'zod';

/**
 * Shared public-contract text for the search parameters. definitions.ts imports
 * these so the JSON schema and the zod .describe cannot drift.
 * TODO(TRDD-WXJTXCAY Q2): the maximum wording for both parameters goes here once the user answers Q2.
 */
export const CC_DOCS_MAX_PAGES_TEXT =
  'Maximum number of documentation PAGES fetched and searched by section (default 5). Counts pages, not sections; the changelog is never searched by section and does not use one of these slots except when maxPages is 20.';
export const CC_DOCS_MAX_RESULTS_TEXT =
  'Maximum number of SECTIONS (units) returned (default 5). Counts sections, not pages; a context lead shown with a section does not count.';

/** Schema for search_claude_code_docs */
export const searchClaudeCodeDocsSchema = z.object({
  query: z.string().min(1).describe('Search query against the live Claude Code documentation index'),
  maxPages: z.number().int().min(1).default(5).describe(CC_DOCS_MAX_PAGES_TEXT),
  maxResults: z.number().int().min(1).default(5).describe(CC_DOCS_MAX_RESULTS_TEXT),
});

/** Schema for get_claude_code_doc_content */
export const getClaudeCodeDocContentSchema = z.object({
  url: z.string().min(1).describe('Claude Code docs page URL (https://code.claude.com/docs/en/... .md) returned by search_claude_code_docs'),
  sectionId: z.string().optional().describe('Exact sectionId returned by search_claude_code_docs (format <page-slug>--<heading-slug>[--...][~N]); omit it to read the whole page.'),
});
