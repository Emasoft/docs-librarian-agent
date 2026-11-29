# TRDD-FG8GXGEF Part 2: section-level recall and reading-cost measurement

Owner card: `design/tasks/TRDD-20261129_040403+0100-FG8GXGEF-*.md`. Plan: the approved plan of 2026-11-29 (pipeline steps 2-4).
Builds on Part 1b (`loadDocsCorpus`, `flattenSections`, `rankDocsSections`). Output decides Part 3 sizes and floors.

## Question

For each labelled query: which recall arm puts an expected SECTION in front of the agent, at what Jev cost and latency,
and how many characters must the agent read (pointer lines + pointed section text) before the first expected section?

## Changes

### 1. `src/utils/jev-select.ts`: one new JevSource

Add `cc-docs-page-headings` to `JevSource` and to `matchStatement`:
`This Claude Code documentation page is what a developer looking for <query JSON> should read. Its "topics" value is a list
of the topic paths the page is filed under, separated by " | " (the first one is the primary path), and its "evidence"
lists the page section headings in document order, after "Sections: ", separated by "; ".`
WHY: the row evidence (headings) reaches Jev; a statement that does not name it leaves Jev to guess what it is.
Test in the existing jev-select test file: the statement names `evidence` and quotes the query with JSON.stringify.

### 2. `scripts_dev/measure-pass1-recall.ts`: rewrite (gitignored scratch)

Keep: `stamp()`, labels loading, `jevScoreCache.clear()` before EVERY Jev pass, JSON + Markdown output to
`reports_dev/cc-docs/<stamp>-section-recall.{json,md}`, `--dry-run` (no Jev; prints pool sizes and row bytes per arm).
Drop: its own llms-full fetch and heading parser; use `loadDocsCorpus({ cacheDir: <ROOT>/reports_dev/cc-docs/corpus-cache })`
and `flattenSections`.

Labels (`scripts_dev/pass1-recall-labels.json`): each has `query`, `expected` (page urls), `expectedSections`
(sectionIds; `[]` for negatives), `why`. Fail fast if any expected sectionId is absent from the corpus or appears twice.

Arms (each a ranked list of sections; S = all sections of the given pages, in document order):
- `T`: today. Jev pass over 221 page rows built with `liveIndexPageToJevRow` (source `cc-docs`), `pickTop(scores, 5)` pages,
  then the section pass over S(those pages).
- `B10`, `B20`, `B40`: `rankDocsSections(query, sections, K)`; no Jev. Section order = BM25 order.
- `J3`, `J5`: Jev pass over 221 page rows with `evidence = "Sections: " + H2-H4 headings joined "; "` (source
  `cc-docs-page-headings`; no cap: report max row bytes, fail fast above `DEFAULT_ROW_CAP_BYTES`), top 3 / top 5 pages by
  score, then the section pass over S(those pages). This is the user page-first order.
- `U`: union of `B20` sections and S(top 3 pages of the J pass), deduplicated by sectionId, then ONE section pass.
  Section-first order. Reuse the J pass scores of the same query (do not pay for it twice).

Section pass (shared): for each section build windows with
`buildScoringWindows(body, { start: 0, end: body.length }, { measureRow, rowCapBytes: DEFAULT_ROW_CAP_BYTES })`, rows with
`windowToJevRow(page, headingPath, w.text, w.label)`, score with `scoreJevPool(query, entries, { source: "cc-docs-section",
messages })`. Section score = its best window score. Rank sections by score, ties in pool order.

Metrics per (query, arm), all in the JSON:
- `rank`: 1-based rank of the first expected section (null when absent); `hitAt1`, `hitAt3`, `hitAt5`.
- `readChars`: sum of `body.length` of every ranked section up to and including the first expected one, plus 120 chars per
  pointer line above it (null when absent). The cost the agent pays to reach the answer.
- `poolSections`, `poolWindows`, Jev `requests`, `inputTokens`, `costUsd`, `costEstimated`, `ms` (page pass + section pass).
- Negatives: `bestScore` and whether it is below `JEV_CONFIG.NO_STRONG_MATCH` (verdict "not covered").
Markdown: one summary table per arm (hit@1/3/5 over positives, median and max readChars, mean cost, mean ms, negatives
below the no-strong-match floor), then a per-query table.

### 3. Run

`npx tsx scripts_dev/measure-pass1-recall.ts --dry-run`, then the paid run (about 22 queries x 4 Jev passes; expected
under 1 USD). Stop and report if the dry run shows any pool above `WIDE_RECALL_CONFIG.MAX_CANDIDATES`.

## Not in this part

The pinpoint (block-level) pass: measured in a later run once the arm is chosen.

## Checks

`npx jest <the jev-select test file>`, `npx tsc --noEmit`, `npx eslint . --quiet`.
