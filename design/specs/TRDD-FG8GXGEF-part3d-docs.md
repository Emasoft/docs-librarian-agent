# TRDD-FG8GXGEF Part 3d: docs for the new search_claude_code_docs (4.0.0)

Owner card: `design/tasks/TRDD-20261129_040403+0100-FG8GXGEF-*.md`. Code landed in 9c6f62a. The changelog sections
(get/search_claude_code_changelog) are UNCHANGED: never edit their text.

## The new contract (the only source for the edits)

- Sources: the llms.txt index and llms-full.txt (about 11 MB). llms-full.txt is cached on disk and revalidated with
  If-Modified-Since on every call (a cold start downloads it); the index is fetched live on every call. Pages are no
  longer fetched one by one, and there are no "moved" pages any more.
- Pipeline: one Jev pass over every page (scored by its headings) keeps the top `maxPages` pages; the 20 best sections
  of the whole docs by BM25 are added; one Jev pass scores the windows of all those sections.
- Answer (short): the query line; `Best match: strong | weak | none (best score X)`; `Report: <absolute path>`; one line
  per listed section `page > heading path | sectionId | score | report lines A-B (best window C-D)`; the changelog
  pointer line when the changelog matches; the verbatim best-scoring window of #1, labelled as a partial view; the Jev
  usage line.
- Bands: strong = best score >= 0.5 (the docs probably answer it); weak (>= 0.3) and none are indeterminate: read the
  pointed lines before concluding. It is a score band, never a verdict that the docs do not cover the topic.
- Report file: Markdown, the FULL text of every reported section, code blocks intact, never truncated, grouped by page.
  It holds every section scoring >= 0.3 (at least the best one, at most 4 x maxResults). Location:
  `APPLE_DOCS_MCP_REPORTS_DIR` (must be absolute), else `$CLAUDE_PROJECT_DIR/reports/cc-docs-search/`, else a folder
  under the system temporary directory. Name `<YYYYMMDD_HHMMSS+HHMM>-<query-slug>.md`, `-2`, `-3` on a clash. The
  server never deletes reports. A failed write fails the search. Limits: `$CLAUDE_PROJECT_DIR` is read when the server
  starts (the project at start); MCP clients other than Claude Code do not set it and get the temporary folder.
- Parameters: `maxPages` 1 to 10, default 3 (pages the Jev page pass keeps; the BM25 sections are added regardless).
  `maxResults` 1 to 20, default 5 (sections listed). Query limit unchanged (2,000 characters JSON-encoded).
- How a caller should use it: read the Best match line, then the #1 window; read the listed report line ranges (or
  grep the report) for the full text; call get_claude_code_doc_content only for a section not in the report.
- Measured 2026-11-29, 4 live queries (Jev-reported): 0.84 to 1.34 cents per search, 4.3 to 6.6 s per call; slower
  when the Jev provider is slow (two runs took 22 s).
- Failure: any fetch failure (no stale cache served), any Jev failure, a report write failure or the 120 s deadline
  fails the whole call; no partial result, no unranked fallback. Errors: `maxPages` outside 1 to 10;
  `APPLE_DOCS_MCP_REPORTS_DIR must be an absolute path`; `Cannot write the search report in <dir>` (set
  APPLE_DOCS_MCP_REPORTS_DIR to a writable absolute dir). The old pass-2 pool-cap error and the moved-page behaviour
  are gone: remove them. Jev requirement and its errors: unchanged.

## Files

1. `src/tools/definitions.ts` line 758, the search_claude_code_docs description: replace only the last sentence
   ("Cost: ... has not been measured yet.") with the measured figures above. Nothing else.
2. `skills/adm-cc-docs-search/SKILL.md`: rewrite the paragraph "The docs are always read live ...", Decision flow,
   the search rows and bullets of Tool routing, Writing queries, Cost and latency, Failure behaviour and the search
   entries of Error recovery to the contract. Keep the frontmatter, the Changelog section and the changelog rows as
   they are.
3. `skills/adm-the-skills-menu/SKILL.md` lines 30, 199, 201: `maxPages` 1 to 10 and `maxResults` 1 to 20; outputs =
   a short answer plus a report file with the full section text; "read live" only where still true (the index and the
   changelog are live; llms-full.txt is revalidated on every call).
4. `README.md` table row 239 and lines 347, 350, 352, 353; the same lines in `README.ja.md`, `README.ko.md`,
   `README.zh-CN.md` (table row and the matching paragraph and bullets, around lines 225/333-340 and 235/343-350),
   translated faithfully from the new English text. Line 348 (changelog search) stays.
