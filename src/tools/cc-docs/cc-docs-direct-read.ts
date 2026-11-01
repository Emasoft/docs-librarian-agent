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
 * Direct read shares no page fetch with any other call: each call has its own
 * index fetch and page request (no registry is passed to the page fetch), so
 * another caller's deadline or cancellation can never fail this call.
 */

import { AppError, ErrorType } from '../../types/error.js';
import { CC_DOCS_CHANGELOG_URL, WIDE_RECALL_CONFIG } from '../../utils/constants.js';
import {
  fetchClaudeCodeDocPage,
  fetchLiveIndex,
  validateCcDocsUrl,
  type FetchOptions,
} from './live-index.js';
import { resolvePageSections, type ResolvedPageSections } from './page-sections.js';
import { deriveSectionId } from './section-id.js';

export type CcDocsReadOptions = Omit<FetchOptions, 'maxBytes'> & { deadlineMs?: number };

export interface FetchedAndResolved {
  /** The stripped page sections; null on a 304 (no body). */
  resolved: ResolvedPageSections | null;
  /** The Last-Modified of the 200 response, verbatim; on a 304 the value that was sent. */
  lastModified: string | null;
  notModified: boolean;
}

/**
 * Index, membership, page fetch and stripping under one whole-call deadline. Shared by the direct read and by
 * get_claude_code_changelog so both fetch and strip through the single code path (no second copy of the stripping
 * logic or of the deadline). `canonical` must already have passed validateCcDocsUrl.
 */
async function fetchWithinDeadline(canonical: string, options: CcDocsReadOptions, ifModifiedSince: string | undefined): Promise<FetchedAndResolved> {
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

  const run = async (): Promise<FetchedAndResolved> => {
    const fetchOptions = { fetchImpl: options.fetchImpl, signal };
    const index = await fetchLiveIndex(fetchOptions);
    if (!index.pages.some(page => page.url === canonical)) {
      throw new AppError({
        type: ErrorType.NOT_FOUND,
        message: `Claude Code docs page is not in the current Claude Code docs index: ${canonical}`,
        suggestions: ['Re-run search_claude_code_docs to get a page URL that is in the current index.'],
      });
    }
    // WHY ifModifiedSince reaches ONLY the page fetch: the index fetch is always unconditional (membership must be current).
    const fetched = await fetchClaudeCodeDocPage(canonical, { ...fetchOptions, ifModifiedSince });
    // A 304 has no body to strip: resolved is null and the caller serves its own stored copy.
    return {
      resolved: fetched.notModified ? null : resolvePageSections(canonical, fetched.text),
      lastModified: fetched.lastModified,
      notModified: fetched.notModified,
    };
  };

  try {
    return await Promise.race([run(), deadline]);
  } finally {
    clearTimeout(timer);
  }
}

/** The direct read is never conditional, so its page is always a 200 body. */
export async function fetchResolvedCcDocPage(canonical: string, options: CcDocsReadOptions = {}): Promise<ResolvedPageSections> {
  const { resolved } = await fetchWithinDeadline(canonical, options, undefined);
  if (resolved === null) {
    throw new AppError({ type: ErrorType.UNKNOWN, message: `Claude Code docs page ${canonical}: an unconditional fetch returned no body (internal invariant).` });
  }
  return resolved;
}

/**
 * The changelog cache's page fetch (TRDD-WVPL9C17 increment 4): the same index, membership, deadline and stripping as
 * fetchResolvedCcDocPage, plus the conditional request. `options.ifModifiedSince` makes the page request conditional;
 * on a 304 `resolved` is null. Sharing fetchWithinDeadline keeps one copy of the deadline.
 */
export function fetchChangelogPage(canonical: string, options: CcDocsReadOptions = {}): Promise<FetchedAndResolved> {
  return fetchWithinDeadline(canonical, options, options.ifModifiedSince);
}

export async function readClaudeCodeDoc(
  url: string,
  sectionId: string | undefined,
  // No maxBytes: one cap cannot fit both the index and a page, so each fetch keeps its own default limit.
  options: CcDocsReadOptions = {},
): Promise<string> {
  const canonical = validateCcDocsUrl(url);
  // WHY refuse before any request, for ANY sectionId: the changelog page has no headings, so its only section id
  // ("changelog") is the whole 1.1 MB page, far past the response limit every other tool respects. Search never
  // returns changelog sectionIds (the changelog is never searched by section), so no legitimate section read exists;
  // get_claude_code_changelog is the only read path (user directive 5, TRDD-WVPL9C17).
  if (canonical === CC_DOCS_CHANGELOG_URL) {
    throw new AppError({
      type: ErrorType.INVALID_INPUT,
      message:
        'The Claude Code changelog is about 1.1 MB; read specific versions with get_claude_code_changelog (latest, version, or fromVersion/toVersion).',
      suggestions: [
        'Call get_claude_code_changelog {"latest": 2}, {"version": "X.Y.Z"} or {"fromVersion": "X.Y.Z", "toVersion": "X.Y.Z"}.',
      ],
    });
  }
  const resolved = await fetchResolvedCcDocPage(canonical, options);
  if (sectionId === undefined) {
    return resolved.text;
  }
  // Strict equality, no normalization: only an id returned by search is accepted.
  const i = resolved.ids.findIndex(id => id === sectionId);
  if (i === -1) {
    // WHY: a page whose text before its first section is blank has no intro unit, so its bare page slug (the id the
    // docs advertise for the intro) names nothing; without this hint the generic suggestions would not explain why.
    const bareSlug = deriveSectionId(new URL(canonical).pathname, [], 1);
    const suggestions = [
      'Omit sectionId to read the whole page.',
      'Re-run search_claude_code_docs to get the current sectionIds.',
      'A level-2 heading whose children are promoted has no own section; read its children\'s ids.',
    ];
    if (sectionId === bareSlug) {
      suggestions.push(
        'This page has no text before its first section, so its bare page slug names no section; read a section by its sectionId, or omit sectionId to read the whole page.',
      );
    }
    throw new AppError({
      type: ErrorType.NOT_FOUND,
      message: `Claude Code docs section "${sectionId}" not found on ${canonical} (${resolved.units.length} sections on the page)`,
      suggestions,
    });
  }
  const { start, end } = resolved.units[i].byteRange;
  return resolved.text.slice(start, end);
}
