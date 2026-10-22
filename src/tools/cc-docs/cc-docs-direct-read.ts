/**
 * TRDD-WXJTXCAY increment 6 — direct read (get_claude_code_doc_content).
 *
 * Contract (card, "Direct read"): re-fetch the CURRENT index and page,
 * require canonical current-index membership, accept only an EXACT sectionId
 * returned by search, and return a whole page or one whole unit.
 *
 * Order is load-bearing: index, then membership, then page. A page that is not
 * in the current index is never fetched. The text returned is the STRIPPED
 * text the section tree was built on (see page-sections.ts): slicing the raw
 * body with ranges computed on the stripped text would return the wrong span.
 *
 * Page identity is the REQUESTED canonical URL, the same as search: the
 * redirect-final URL of the page fetch is allowlist-checked but is not the
 * identity of the page.
 *
 * One whole-call deadline (the shared wide-recall deadline by default) bounds
 * the index fetch and the page fetch together; past it the call fails with
 * TIMEOUT, never NOT_FOUND.
 *
 * Concurrent callers coalesce only on the page fetch (live-index.ts keeps one
 * in-flight promise per canonical page URL; the index fetch is never
 * coalesced). A second caller for the same page therefore shares the first
 * caller's in-flight request and its abort signal: if the first caller's
 * deadline or cancellation fires, the shared page fetch rejects for both.
 */

import { AppError, ErrorType } from '../../types/error.js';
import { WIDE_RECALL_CONFIG } from '../../utils/constants.js';
import {
  fetchClaudeCodeDocPage,
  fetchLiveIndex,
  validateCcDocsUrl,
  type FetchOptions,
} from './live-index.js';
import { resolvePageSections } from './page-sections.js';

export async function readClaudeCodeDoc(
  url: string,
  sectionId: string | undefined,
  // No maxBytes: one cap cannot fit both the index and a page, so each fetch keeps its own default limit.
  options: Omit<FetchOptions, 'maxBytes'> & { deadlineMs?: number } = {},
): Promise<string> {
  const canonical = validateCcDocsUrl(url);
  const deadlineMs = options.deadlineMs ?? WIDE_RECALL_CONFIG.DEADLINE_MS;

  const controller = new AbortController();
  const signal = options.signal ? AbortSignal.any([controller.signal, options.signal]) : controller.signal;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(
        new AppError({
          type: ErrorType.TIMEOUT,
          message: `Claude Code docs direct read exceeded the whole-call deadline (${deadlineMs} ms) for ${canonical}`,
          suggestions: ['Retry the call; the deadline bounds the whole read and no partial text is returned.'],
        }),
      );
    }, deadlineMs);
  });

  const run = async (): Promise<string> => {
    const fetchOptions = { fetchImpl: options.fetchImpl, signal };
    const index = await fetchLiveIndex(fetchOptions);
    if (!index.pages.some(page => page.url === canonical)) {
      throw new AppError({
        type: ErrorType.NOT_FOUND,
        message: `Claude Code docs page is not in the current Claude Code docs index: ${canonical}`,
        suggestions: ['Re-run search_claude_code_docs to get a page URL that is in the current index.'],
      });
    }
    const fetched = await fetchClaudeCodeDocPage(canonical, fetchOptions);
    const resolved = resolvePageSections(canonical, fetched.text);
    if (sectionId === undefined) {
      return resolved.text;
    }
    // Strict equality, no normalization: only an id returned by search is accepted.
    const i = resolved.ids.findIndex(id => id === sectionId);
    if (i === -1) {
      throw new AppError({
        type: ErrorType.NOT_FOUND,
        message: `Claude Code docs section "${sectionId}" not found on ${canonical} (${resolved.units.length} sections on the page)`,
        suggestions: [
          'Omit sectionId to read the whole page.',
          'Re-run search_claude_code_docs to get the current sectionIds.',
          'A level-2 heading whose children are promoted has no own section; read its children\'s ids.',
        ],
      });
    }
    const { start, end } = resolved.units[i].byteRange;
    return resolved.text.slice(start, end);
  };

  try {
    return await Promise.race([run(), deadline]);
  } finally {
    clearTimeout(timer);
  }
}
