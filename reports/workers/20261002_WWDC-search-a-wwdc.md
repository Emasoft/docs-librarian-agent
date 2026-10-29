# Worker A (WWDC) report

Files: src/tools/wwdc/wwdc-rank.ts (new, pure), src/tools/wwdc/wwdc-handlers.ts (ranking param, relevance branch), tests/tools/wwdc/wwdc-rank.test.ts (22 tests), tests/tools/wwdc/wwdc-rank.real-data.test.ts (13 tests, skipped with printed reason without APPLE_DOCS_MCP_WWDC_DATA_DIR).

Tool deviation: new files and edits were made with Write/Edit, not fastedit, because eslint forces single quotes and a shell-quoted --content of TypeScript is not workable without a heredoc.

## Classic byte-identity
The classic body was renamed to `searchWWDCClassic` and otherwise untouched (git diff: only the signature line and a comment; formatSearchResults gained an optional last `extras` param and optional `coverage`, both unused by classic). tests/tools/classic-golden.test.ts (Worker C, already covers the three WWDC golden files) passes: 28/28 together with my unit tests. No separate WWDC golden file added.

## Real-data regressions (pinned v2, select off, limit 5, relevance; classic top 3 for contrast)
| query | relevance top results | classic |
|---|---|---|
| Observation macro | What's new in Swift; Discover Observation in SwiftUI (#2); ... | none |
| visionOS immersive space | 5 immersive/visionOS titles, #1 "Support immersive video playback in visionOS apps" | none |
| Vision Pro | #1 Set the scene with SwiftUI in visionOS | unrelated |
| Swift concurrency | #1 Embracing Swift concurrency | #3 |
| Swift concurency (typo) | #1 Embracing Swift concurrency | none |
| actors | #1 Protect mutable state with Swift actors | not in top 3 |
| async/await | #1 Meet async/await in Swift | #2 |
| SwiftUI / machine learning / accessibility | title match #1 each | no title match |

Latency per query 198-292 ms (first call incl. corpus build 769 ms in this run; real-data suite asserts build under 12 s and a query under 500 ms). No "(ASL)" title in any result.

## Checks
npx tsc --noEmit: clean. npx eslint . --quiet: clean. tsc -p tsconfig.eslint.json: no errors in my files (pre-existing TS2835 etc. in classic-golden, jev-wiring, wwdc-handlers.test remain). Jest: wwdc-rank 22 pass, classic-golden pass, real-data 13 pass with the env var set, 13 skipped without. Full suite not run per orchestrator instruction.
