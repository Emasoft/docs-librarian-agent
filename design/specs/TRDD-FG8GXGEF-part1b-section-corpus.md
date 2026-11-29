# TRDD-FG8GXGEF Part 1b: section bodies in the docs corpus, section-level BM25

Owner card: `design/tasks/TRDD-20261129_040403+0100-FG8GXGEF-*.md` (decisions 2026-11-29, parity check).
Not wired into the search yet; Part 3 does that.

## Facts this rests on (verified 2026-11-29)

- `resolvePageSections(url, text)` (`src/tools/cc-docs/page-sections.ts`) on a page body cut out of llms-full.txt gives
  the same sectionIds, in the same order, as on the live `.md` page: 43 of 43 sampled pages
  (`scripts_dev/check-llms-full-section-parity.ts`). The url passed was the llms.txt form (ending in `.md`).
- The page body used there: the `# Title` line, then every line after the `Source:` line up to the next page start.
- llms-full.txt writes site links root-relative, `](/docs/en/x)` and `](/docs/en/x#anchor)`. The live page writes them
  absolute and is itself inconsistent about `.md` before `#`, so no `.md` is added.

## Changes

### 1. `src/tools/cc-docs/docs-corpus.ts`

- `parseFullDocs(text)` returns `Map<url, { body: string; headings: PageHeadings }>`. `body` is as above, with every
  `](/docs/` rewritten to `](https://code.claude.com/docs/` (comment: why, and why no `.md`). Page splitting stays
  fence-aware exactly as today. Also decode the entity `&#xA;` to a newline (10 lines of the 2026-11-29 file carry
  it; the live page has a real newline there, so feature-availability footnotes otherwise merge into one line). Report
  how many of those sit inside a fenced block, and decode only outside fences. Count any other root-relative `/docs/` form left in the real file (for example
  `href="/docs/`) and put the count in the report; do not rewrite it.
- The 2026-11-29 file holds 226 page starts for 221 URLs: plugins/install, cloud-environments, model-config,
  permissions and terminal-config appear twice, and each pair is byte-identical. A repeated URL whose body equals the
  first copy is kept once; a repeated URL with a different body throws a PARSE_ERROR naming the URL (which copy is
  current is unknowable). Today's `pages.set` silently keeps the last copy; that must go. Add a test for both cases.
- `DocsCorpusPage` gains `sections: DocsSection[]` (`[]` for a page missing from llms-full.txt), built eagerly with
  `resolvePageSections(page.url, body)`:
  `DocsSection { id: string; parentId: string | null; headingPath: string[]; level: number; body: string }`.
  An empty body throws (resolvePageSections already does): format drift fails loudly.
- New `flattenSections(pages): DocsCorpusSection[]`, one entry per section carrying `pageUrl`, `pageTitle`, `slug`,
  `summary`, `topicPaths` plus the section fields.
- Cache: replace `headings.json` with two files in the same directory: `llms-full.txt` (the raw 200 body) and
  `meta.json` `{ lastModified: string | null, sha256: string, bytes: number }`. Write the text first, then the meta,
  each tmp + rename. Read: both present, meta well-formed, sha256 of the text equals the meta: else a cold start with a
  `logger.warn` (same policy as today). A 304 re-parses the cached text. A module-level memo keyed by sha256 holds the
  last parse result, so repeat calls in one process skip the parse. An old `headings.json` is ignored.
- Update the module doc comment: the "never the 11 MB text" rule is replaced, with the reason (a 304 needs the bodies).

### 2. `src/tools/cc-docs/docs-fuzzy-rank.ts`

- Extract the BM25F core into a generic function over a field extractor and a weight table (with K1, B). `rankDocsPages`
  keeps its exact signature and results: the existing tests in `tests/tools/cc-docs/docs-fuzzy-rank.test.ts` pass unchanged.
- New `rankDocsSections(query, sections, k)` over `{ pageTitle, slug, summary?, topicPaths, headingPath, body }`, fields
  `heading` (the section's own heading path joined), `pageTitle`, `slug`, `body`, `summary`, `topics`.
- `src/utils/constants.ts`: `CC_DOCS_SECTION_RANK_CONFIG = { WEIGHTS: { heading: 6, pageTitle: 2, slug: 2, body: 1,
  summary: 1, topics: 0.5 }, K1: 1.2, B: 0.75 }`, commented as initial values that the Part 2 measurement sets.

### 3. Tests (run only these files, never the full suite)

- `tests/tools/cc-docs/docs-corpus.test.ts`: bodies and link rewrite, a fenced `# x` / `Source:` pair that must not
  split a page, sections and ids from the fixture, missing page has `sections: []`, cache round trip (200 writes both
  files, 304 re-parses the cached text), sha256 mismatch is a cold start, memo hit. Extend
  `tests/fixtures/cc-docs-llms-full-slice.txt` as needed.
- `tests/tools/cc-docs/docs-fuzzy-rank.test.ts`: `rankDocsSections` finds a section by a body-only word, heading beats
  body, empty query gives `[]`.

### 4. Real-file check (no network)

`scripts_dev/check-section-bm25-real.ts`: parse `reports_dev/cc-docs/llms-full-cache/llms-full.txt`, report page and
section counts and parse time; for the user's query (card, query 1) and every query in
`scripts_dev/pass1-recall-labels.json`, the top 10 sections (`sectionId | score`) and the time per query. Output to
`reports_dev/cc-docs/<YYYYMMDD_HHMMSS±HHMM>-section-bm25-real-check.txt`.

## Checks

`npx jest tests/tools/cc-docs/docs-corpus.test.ts tests/tools/cc-docs/docs-fuzzy-rank.test.ts`,
`npx tsc --noEmit`, `npx eslint . --quiet`: all clean.
