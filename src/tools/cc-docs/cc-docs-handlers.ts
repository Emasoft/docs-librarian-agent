/**
 * TRDD-WXJTXCAY increment 2+4+6 — orchestration handlers for the Claude Code
 * docs tools.
 *
 * Increment 4 scope: the search handler now wires Jev pass 1 (page selection)
 * and selected-page fetching into the orchestration: fetch+parse the live
 * index, score every page with Jev (all-or-nothing), fetch ONLY the selected
 * pages under bounded concurrency/cancellation/one whole-tool deadline (any
 * selected-page failure fails the whole search and identifies the page), and
 * normalize the fetched text (strip the injected Documentation Index
 * blockquote and fixture-proven balanced widget sources; source is inert).
 * The SEARCH handler builds NO section trees, NO scoring windows, NO Jev
 * pass 2 and NO response assembly; those are later increments. Increment 6:
 * the content handler delegates to the direct read (live index membership,
 * stripped text, exact-sectionId unit slice), which does build the section
 * tree (via page-sections.ts) to resolve the id.
 */

import { fetchLiveIndex } from './live-index.js';
import { readClaudeCodeDoc } from './cc-docs-direct-read.js';
import { scoreIndexPagesWithJev } from './cc-docs-search.js';
import { fetchSelectedPages } from './cc-docs-fetch.js';

/**
 * Handle search_claude_code_docs.
 * Orchestration: live index → Jev pass 1 → fetch selected pages (inert).
 */
export async function handleSearchClaudeCodeDocs(
  query: string,
  maxPages?: number,
  maxResults?: number,
): Promise<string> {
  const index = await fetchLiveIndex();
  // Jev pass 1 selects from the FULL deduplicated page list (all-or-nothing;
  // maxResults bounds the selection size).
  const pass1 = await scoreIndexPagesWithJev(query, index.pages, { maxResults });
  // maxPages caps how many selected pages are fetched (user-provided limit;
  // the pass-1 order is score-then-index, so the cut is deterministic).
  const toFetch = pass1.selected.slice(0, maxPages);
  const fetched = await fetchSelectedPages(toFetch);

  const lines: string[] = [
    `# Claude Code documentation search: ${query}`,
    '',
    `Pass 1: ${index.pages.length} candidate pages scored, ${pass1.selected.length} selected, ${fetched.length} fetched.`,
  ];
  if (pass1.weakMatch) {
    lines.push('> **Weak match:** the best pass-1 score is low.');
  }
  if (pass1.noStrongMatch) {
    lines.push('> **No strong match** in the Claude Code documentation for this query.');
  }
  lines.push('', `Jev usage: ${pass1.usage}`, '');
  for (const page of fetched) {
    lines.push(`## ${page.page.title} (score ${page.score.toFixed(2)})`, '', `Source: ${page.page.url}`, '', page.text, '');
  }
  lines.push(
    `Diagnostics: totalEntries=${index.counts.totalEntries}, retainedPages=${index.counts.retainedPages}, placements=${index.counts.placements}, excluded=${index.counts.excluded}.`,
  );
  return lines.join('\n');
}

/**
 * Handle get_claude_code_doc_content.
 * Direct read (increment 6): re-fetch the live index, require current-index
 * membership, fetch the page, and return the stripped whole page or the one
 * unit named by the exact sectionId (see cc-docs-direct-read.ts).
 */
export async function handleGetClaudeCodeDocContent(url: string, sectionId?: string): Promise<string> {
  return readClaudeCodeDoc(url, sectionId);
}
