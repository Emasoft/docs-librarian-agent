# TRDD-FG8GXGEF Part 3a: the recall module (union of Jev heading pages and BM25 sections)

Owner card: `design/tasks/TRDD-20261129_040403+0100-FG8GXGEF-*.md` (decision 05:55: build arm U). Not wired into the
tool yet (Part 3c does that). Measured basis: Part 2 run 2 (U found 20/20, hit@1 16/20, median 3410 chars read).

## Facts this rests on (read in the code 2026-11-29; line numbers approximate, locate with tldr)

- Jev asks one question per row (`src/utils/jev-select.ts` postBatch, "Look only at the row with id rN"), caches scores
  per row (`cacheKey(model, statement, row)`), and already splits rows into batches (`selectWithJev`). Chunking a pool
  into consecutive pieces of at most `WIDE_RECALL_CONFIG.MAX_CANDIDATES` rows is therefore more batches of the same
  mechanism. ASSUMPTION, not measured: rows of one batch share a request, so batch composition could still shift a
  score; the multi-chunk path never ran in Part 2 (max 1 chunk), and the fake-fetch test cannot test model behaviour.
  `scoreJevPool` (`cc-docs-pass2.ts`) throws above the cap and `selectWithJev` silently slices to it, so chunking must
  happen BEFORE either is called.
- U beat J3 on hit@1 mostly by noise (5 of 6 better ranks were sections J3 also had); BM25 added one real rescue. Keep
  the BM25 size a constant; 0 must disable the BM25 side cleanly.

## Changes

### 1. `src/tools/cc-docs/docs-corpus.ts`
`DocsCorpusPage` gains `body: string` (the `parseFullDocs` body; `""` for a page missing from llms-full.txt), so the
section pass can window the exact stripped unit text that production pass 2 windows.

### 2. `src/tools/cc-docs/cc-docs-pass2.ts`
Extract the per-page window building of `scorePass2Windows` (lines 233-269) into an exported function used by both
`scorePass2Windows` and the new module, taking the page metadata (`title`, `url`, `summary`, `topicPaths`) and the page
text, and an optional set of sectionIds to keep. `scorePass2Windows` behaviour and its tests stay unchanged.

### 3. New `src/tools/cc-docs/cc-docs-recall.ts`
- `buildHeadingPageRows(pages)`: one row per page like `liveIndexPageToJevRow` plus `evidence = "Sections: " + H2-H4
  heading texts joined "; "`. A page whose row exceeds `DEFAULT_ROW_CAP_BYTES` (measured with `measureRow`) is split
  into several rows, cut only on heading boundaries, titles suffixed ` (window N/M)`; returns `rows` and `pageOf`
  (row index to page index). A single heading too long for one row throws (format drift).
- `topPagesByScore(scores, n)`: indices by score descending, ties by index, first n. NOT pickTop (precision cut, the
  root bug of this TRDD).
- `recallSections(query, corpus, opts)`: page pass (`selectWithJev`, source `cc-docs-page-headings`, page score = max
  over its rows), top `CC_DOCS_RECALL_CONFIG.PAGES` pages; BM25 side `rankDocsSections(query, sections,
  CC_DOCS_RECALL_CONFIG.BM25_SECTIONS)` (0 = skip); union = BM25 sections first, then the chosen pages sections in
  document order, deduplicated by sectionId; window them (function of change 2); score in chunks of at most
  `MAX_CANDIDATES` with `scoreJevPool` (source `cc-docs-section`); section score = max window score. Returns ranked
  sections with, per section, every window (range, label, score) and the best window; Jev cost of both passes
  (requests, inputTokens, costUsd, costEstimated); pool sizes; chunk count. `opts`: `env`, `fetchImpl`, `signal`,
  `sleep`, and `chunkSize` (test seam, default `MAX_CANDIDATES`).
- `src/utils/constants.ts`: `CC_DOCS_RECALL_CONFIG = { PAGES: 3, BM25_SECTIONS: 20 }` with a comment citing Part 2.

### 4. Tests (`tests/tools/cc-docs/cc-docs-recall.test.ts`; reuse the fake Jev fetch style of the existing pass-2 tests)
Row split on heading boundaries and `pageOf`; one heading over the cap throws; `topPagesByScore` ties; union order and
dedupe; `BM25_SECTIONS` 0 (via an option or a stubbed constant read) gives only page sections; chunking with
`chunkSize: 2` gives the same scores as one chunk and sums the cost; section score = max window; `body` present on
corpus pages. Existing `cc-docs-pass2` and `docs-corpus` tests still pass. NEVER assert exact live Jev ranks.

## Checks
The three test files above, `npx tsc --noEmit`, `npx eslint . --quiet`.
