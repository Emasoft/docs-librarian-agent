# TRDD-FG8GXGEF Part 3c: wire the recall module into search_claude_code_docs, report file, short inline output

Owner card: `design/tasks/TRDD-20261129_040403+0100-FG8GXGEF-*.md`. User order 2026-11-29: "speedup and release as soon
as possible". Builds on b24431c (`recallSections`). Part 2b numbers may later change constants only, never this shape.

**Amended 2026-11-29 (as landed in 9c6f62a, b8fef93):** where this spec and the code differ, the code and the corrections
sent to the worker win: bands `Best match: strong | weak | none (best score X)` (no 'not covered' verdict); report dir
`APPLE_DOCS_MCP_REPORTS_DIR` > `$CLAUDE_PROJECT_DIR/reports/cc-docs-search` > tmpdir (never cwd), exclusive create with
-2/-3 suffixes, no retention; `sectionsExclude` (changelog) and `pageScores` in recallSections; maxPages 1-10, default 3;
no moved-page handling; listed sections give section and best-window line ranges; the #1 window is labelled partial.
The worker's confirmation of each correction: reports_dev/sonnet-worker/20261129_070253+0100-part3c-wire-search.md.

## New flow (`handleSearchClaudeCodeDocs`, `src/tools/cc-docs/cc-docs-handlers.ts`)
Keep: `assertCcDocsQueryFits`, `assertJevOn`, `runUnderDeadline`, the error contract (no partial result).
1. `fetchLiveIndex` (summaries, topic paths), then `loadDocsCorpus({ index, fetchImpl, signal })`.
2. The changelog page is NOT searched by section (it is 1.1 MB of version blocks). Remove it from the corpus passed to
   `recallSections`; give its page score from the same page pass instead: add an option to `recallSections` returning
   the full page score vector (`pageScores`), or exclude by url and score it in the same pass. If the changelog page
   scores at or above `JEV_CONFIG.WEAK_MATCH`, the inline output and the report carry the existing changelog pointer
   line (`ccDocsChangelogPointer`).
3. `recallSections(query, corpus, { env, fetchImpl, signal, sleep, pages: maxPages })`: add a `pages` option
   (default `CC_DOCS_RECALL_CONFIG.PAGES`) so the tool parameter `maxPages` sets how many pages the Jev page pass keeps.
4. Verdict from the best section score `s`: `answered` if `s >= JEV_CONFIG.WEAK_MATCH`, `weak` if
   `s >= JEV_CONFIG.NO_STRONG_MATCH`, else `not covered`. Constants, so Part 2b can move them.
5. Write the report (below), then return the inline output (below).

## Report file (new `src/tools/cc-docs/cc-docs-report.ts`)
- Directory: `APPLE_DOCS_MCP_REPORTS_DIR` if set, else `$CLAUDE_PROJECT_DIR/reports/cc-docs-search/`, else
  `<process.cwd()>/reports/cc-docs-search/`. `mkdir -p`. Name `<YYYYMMDD_HHMMSS±HHMM>-<slug>.md` (local time with offset,
  no colon; slug = query lowercased, non `[a-z0-9]` runs to `-`, trimmed, max 60 chars; empty slug = `query`). A name
  that exists gets `-2`, `-3`. Written via tmp file + rename. A write failure fails the call (no silent loss).
- Content, Markdown: title line with the query; lines for corpus `Last-Modified`, verdict, Jev cost (`formatJevUsage`
  style, both passes summed), pages kept by the page pass, pool sections/windows, chunks. Then one `## <page title>`
  block per page that has a reported section, pages ordered by their best section score; inside, every reported
  section in score order: `### <breadcrumb>`, a line `sectionId: <id> | score: <s> | best window: <label>`, the URL,
  then the FULL unit text (the stripped page text sliced by the unit byteRange, as `buildPageUnitWindows` builds it;
  code fences intact, never truncated). Reported sections = every section with score `>= JEV_CONFIG.NO_STRONG_MATCH`,
  at least the top 1, at most `maxResults` x 4.
- The writer returns the path and, per reported section, the 1-based line range of its block and of its best window
  inside the file.

## Inline output (replaces the old assembled body; `cc-docs-assemble.ts` reduced to what is still used)
```
Claude Code docs search: "<query>"
Verdict: answered | weak | not covered (best score 0.82)
Report: <absolute path>  (grep it; full section text, code intact)
1. <page title> > <heading path> | <sectionId> | 0.82 | report lines 40-75 (best window 52-70)
... up to maxResults lines, global score order, only sections >= NO_STRONG_MATCH (at least 1)
[changelog pointer line, when it applies]
<the best window text of the rank-1 section, verbatim, so a one-section answer needs no extra read>
Jev: <usage>
```
`maxResults` keeps its meaning (sections listed). `maxPages` now means pages kept by the Jev page pass (default 3; the
measured best, Part 2). Update the zod schema defaults and texts in `src/schemas/cc-docs.schema.ts` and the JSON schema
in `src/tools/definitions.ts` to say exactly this, plus the report path behaviour.

## Remove what this leaves unused
Moved-page handling, the pass-1 index scorer and selected-page fetch are no longer on the search path. For every
symbol, `tldr references <symbol> /Volumes/EmaUITEK4TBSSD/PROJECTS/apple-docs-mcp/src` and the tests dir: delete it only
if nothing else (changelog search, direct read) uses it; delete its tests with it. Move `liveIndexPageToJevRow` out of
`cc-docs-search.ts` if that file keeps anything else used, so `cc-docs-recall.ts` and the search path do not import
each other; take a `Pick<LiveIndexPage, "title" | "url" | "summary" | "topicPaths">` so the recall module no longer
passes a fake `topic`.

## Tests
`tests/tools/cc-docs/search-handler.test.ts` and `cc-docs-assemble.test.ts` rewritten for the new flow with fake fetch
(index, llms-full.txt from the fixture slice, Jev); new `tests/tools/cc-docs/cc-docs-report.test.ts`: directory
precedence (env, project dir, cwd), name collision suffix, full text with a fenced code block intact, line ranges point
at the right lines, verdict bands, changelog pointer, report written before the inline output is returned, write
failure fails the call. Every test writes under a temp dir via `APPLE_DOCS_MCP_REPORTS_DIR` (never the repo reports/),
and removes it. Never assert live Jev ranks.

## Checks
`npx jest tests/tools/cc-docs` (the directory), `npx tsc --noEmit`, `npx eslint . --quiet`.
