# cc-docs-search: full test run and live check, 2026-10-29

Commit: 6cd83eb (working tree clean). Host load average 99 to 182 on 14 cores during the run. The raw outputs named in the last column are in reports_dev/cc-docs-search/.

| Check | Result | Raw output |
|---|---|---|
| tsc --noEmit | exit 0 | 20261029_143829+0100-tsc.txt |
| npm run typecheck (tsconfig.json and tsconfig.test.json) | exit 0 | 20261029_143829+0100-typecheck.txt |
| eslint . --quiet | exit 0 | 20261029_143829+0100-eslint.txt |
| jest (full suite) | 1,259 passed, 0 failed, 14 skipped | 20261029_143829+0100-jest.txt, 20261029_143829+0100-jest.json |
| WWDC real-data suite (APPLE_DOCS_MCP_WWDC_DATA_DIR = installed plugin wwdc-data/v2, 1,402 videos) | 12 of 13 pass every run; the 500 ms timing test failed 2 of 3 runs (1,021 ms, 1,076 ms) | 20261029_143829+0100-wwdc-real.txt, 20261029_143829+0100-wwdc-real-1.txt, 20261029_143829+0100-wwdc-real-2.txt |
| Jev live smoke (APPLE_DOCS_MCP_JEV_LIVE=1, OpenRouter) | passed | 20261029_143829+0100-jev-live.txt |
| Live get_claude_code_changelog, latest 2 | 2.1.312 and 2.1.311 of 432 versions, no error | 20261029_143829+0100-latest2.txt |
| Live search_claude_code_docs, query: how do I make a hook block a Bash command | 5 pages selected, 40,121 characters, Jev $0.0016 + $0.0065 | 20261029_143829+0100-search2.txt |
| Live search_claude_code_changelog, query: hook timeout changes, latest 10 | 2 versions matched, Jev $0.0007 | 20261029_143829+0100-search2.txt |

## WWDC 500 ms timing test: host load, not a code regression

The WWDC search code (src/tools/wwdc, src/utils/ranking.ts) is unchanged since 6390896 (2026-10-02), when the test was written. Probe scripts_dev/wwdc-timing/probe.ts with Jev off (as in the test setup) ran the current code and the 6390896 code interleaved, median of 5 queries of Live Activities each:

| Run | Current code, wall / CPU ms | 6390896 code, wall / CPU ms |
|---|---|---|
| 1 | 6,537 / 499 | 2,438 / 427 |
| 2 | 2,729 / 425 | 2,950 / 418 |
| 3 | 1,013 / 475 | 794 / 475 |

CPU time overlaps (418 to 499 ms) for old and new code; only wall time grows with the load. No code change made. The 500 ms bound is left as written; loosening it is the user's call.
