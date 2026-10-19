/**
 * TRDD-WXJTXCAY increment 2 — thin orchestration handlers for the Claude Code
 * docs tools.
 *
 * Scope of THIS increment only: registration-level wiring. The search handler
 * fetches the live index (which parses it inside fetchLiveIndex) and returns
 * the parsed entries; the content handler fetches one allowlisted page and
 * returns its text. NO Jev, NO section trees, NO scoring — later increments.
 */

import { fetchLiveIndex, fetchClaudeCodeDocPage } from './live-index.js';

/**
 * Handle search_claude_code_docs.
 * Thin orchestration: fetch+parse the live index and report the parsed entries.
 */
export async function handleSearchClaudeCodeDocs(
  _query: string,
  _maxPages?: number,
  _maxResults?: number,
): Promise<string> {
  const index = await fetchLiveIndex();
  const lines: string[] = [
    `# Claude Code documentation index (${index.pages.length} pages)`,
    '',
  ];
  for (const page of index.pages) {
    lines.push(`- ${page.title} — ${page.url} (${page.topic})`);
  }
  lines.push(
    '',
    `Diagnostics: totalEntries=${index.counts.totalEntries}, retainedPages=${index.counts.retainedPages}, duplicatesDropped=${index.counts.duplicatesDropped}, excluded=${index.counts.excluded}.`,
  );
  return lines.join('\n');
}

/**
 * Handle get_claude_code_doc_content.
 * Thin orchestration: fetch the allowlisted page and return its text as-is.
 */
export async function handleGetClaudeCodeDocContent(url: string, _sectionId?: string): Promise<string> {
  const page = await fetchClaudeCodeDocPage(url);
  return page.text;
}
