# Three testing cards closed, with the evidence

2026-12-04. Each criterion was checked against the code at HEAD and each
named test file was run. Commits: 1bf3f21 (3TQ6K93M), 7c56ae1 (A7SPO2N1),
0852d48 (09HIQGGT).

## TRDD-3TQ6K93M — WWDC traversal

- Regexes `YEAR_RE`, `VIDEO_ID_RE`, `TOPIC_ID_RE` at
  `src/utils/wwdc-data-source.ts:30-32`; asserted before any read at
  `:255` (topic), `:271` (year), `:287-288` (year and video).
- Same patterns in the zod schemas: `src/schemas/wwdc.schemas.ts:14, 29,
  49, 50, 63, 73, 75, 84, 85`.
- Bundle: `servers/apple-docs/index.js` contains `resolveWithinDir` (2 hits).
- Test: `tests/utils/wwdc-data-source-traversal.test.ts`.
- Criterion 1 was reworded to what the code does: ids are refused; a free
  keyword topic is rejected by `loadTopicIndex` and then matched as plain
  text, never used to build a path (`src/tools/wwdc/wwdc-handlers.ts:59, :441`).

## TRDD-A7SPO2N1 — cc-docs report pruning

- `pruneReports` at `src/tools/cc-docs/cc-docs-report.ts:242`, keeping
  `CC_DOCS_REPORTS_KEEP = 50` (`:217`), called at `:301` for the two
  default folders only.
- Tool annotation: `readOnlyHint: false` at `src/tools/definitions.ts:799`
  (reason comment at `:798`).
- Rule and gitignore advice: `README.md:434-435` and the same lines of
  `README.ja.md`, `README.ko.md`, `README.zh-CN.md`; also
  `skills/dla-cc-docs-search/SKILL.md:33-35`.
- Bundle: `pruneReports` (2 hits).
- Test: `tests/tools/cc-docs/report-prune.test.ts`.
- Known gap, unchanged: `CLAUDE_PROJECT_DIR` passed through the
  `.mcp.json` env is untested.
- The card was archived before this evidence could be appended, and an
  archived card is immutable, so this report and TRDD-P0HNILDL are the
  only records of it.

## TRDD-09HIQGGT — Jev-off error

- `assertJevOn` at `src/tools/cc-docs/cc-docs-handlers.ts:42-53` keeps
  type `INVALID_INPUT`, names `JEV_OFF_REASON`, and its suggestion at
  `:49` says `search_apple_docs works with select: false`; the same
  wording is at `src/utils/jev-select.ts:83`.
- No unranked fallback was added (the card's Out of scope line still holds).
- Tests: `tests/tools/cc-docs/search-handler.test.ts:446-455` and
  `tests/tools/cc-docs/changelog-search.test.ts:250-256`.
- The card had no acceptance checklist; the three items now on it were
  written by the agent at close time from the card's own Change section,
  so they record what was verified, not an independent review.

## Test runs

- `npx jest tests/utils/http-client.test.ts tests/tools/cc-docs/report-prune.test.ts tests/utils/wwdc-data-source-traversal.test.ts`
  → 3 suites, 64 tests, all pass.
- `npx jest tests/tools/cc-docs/search-handler.test.ts tests/tools/cc-docs/changelog-search.test.ts`
  → 2 suites, 88 tests, all pass. Jest reported open handles after the run.
