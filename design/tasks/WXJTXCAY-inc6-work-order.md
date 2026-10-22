# WXJTXCAY increment 6 work order: direct read (get_claude_code_doc_content)

Governs TRDD-WXJTXCAY. Plain-prose spec of the six steps.

## Step 1: live-index.ts
Export the FetchOptions interface. Make fetchLiveIndex pass options.signal to its fetch exactly as fetchClaudeCodeDocPage does (in the request init). No other change.

## Step 2: page-sections.ts (pure, no network)
The ONE pipeline from fetched page text to sections and sectionIds. Direct read uses it now; inc 8 search assembly MUST use it too, so the ids direct read accepts are exactly the ids search returns. The id format is public API; changing it is a breaking change (card). Export resolvePageSections(canonicalUrl, rawText) returning { text, units, ids }: strip (stripCcDocsPageText), assertNonEmptyPageText, buildSectionTree on the stripped text, deriveSectionIds on the URL pathname. Returned ranges index into the returned (stripped) text. The comment on assertNonEmptyPageText names its real caller.

## Step 3: cc-docs-direct-read.ts
readClaudeCodeDoc(url, sectionId, options): validateCcDocsUrl, then fetchLiveIndex, then membership check (NOT_FOUND, message contains 'not in the current Claude Code docs index', before any page fetch), then fetchClaudeCodeDocPage, then resolvePageSections. No sectionId returns the whole stripped text. Otherwise the exact (strict equality) id match slices the stripped text by that unit's byteRange. No match is NOT_FOUND naming the sectionId, the canonical URL and the unit count (not the id list), with suggestions. One whole-call deadline (WIDE_RECALL_CONFIG.DEADLINE_MS, overridable by options.deadlineMs) using the controller + timer + race pattern of cc-docs-fetch.ts; expiry aborts and rejects with TIMEOUT naming the URL, never NOT_FOUND; the timer is cleared on settle; a caller signal is combined with the controller.

## Step 4: wiring
cc-docs-handlers.ts delegates to readClaudeCodeDoc. The schema and the tool definition describe sectionId as the exact id returned by search (format <page-slug>--<heading-slug>[--...][~N]), omit for the whole page; the content-tool description says the page is checked against the live index and returned with the injected index blockquote and widget source removed.

## Step 5: tests
section-tree test 5c-6 renamed [NEW][PINS KNOWN GAP] with a do-not-fix comment; tool-registration content dispatch rewritten for the new contract (still mocked, not de-mocked); page-sections.test.ts ID PIN on a realistic fixture page; direct-read.test.ts with only a Response-level fetchImpl, 15 cases.

## Step 6: checks and mutations
tsc (src and test configs), eslint, full jest; three mutations (case-insensitive id match, no membership check, slicing the raw text), each restored; a live smoke read of hooks.md.

## REVIEW AND MEASUREMENT ADJUDICATION (2026-10-22)
Adopted changes:
- Neutral module: the section pipeline lives in page-sections.ts, shared by direct read and (inc 8) search.
- A single Response-level fetchImpl seam; no module mocking in the new tests.
- Sequential index, then membership, then page: a non-member page is never fetched.
- Tests that can fail: each assertion is pinned to exact text and verified by mutation.
- The non-ASCII test (é and an emoji before the target section; ranges are UTF-16 indices).
- The empty-lead H2: its own id is NOT_FOUND, its child id resolves.
- A foreign-page id (valid format, from page B) on page A is NOT_FOUND.
- Freshness: every call re-fetches the index with no-cache and a fresh cache-buster.
- An empty stripped page gives PARSE_ERROR.
- Deadline gives TIMEOUT, not NOT_FOUND.
- OPEN, NOT satisfied here: "citation fallback is valid" is inc 8/9 response/citation work.
- Redirect limit: page identity is the requested canonical URL, same as search.
