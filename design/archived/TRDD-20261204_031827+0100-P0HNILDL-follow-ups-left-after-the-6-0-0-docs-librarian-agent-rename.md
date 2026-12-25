---
trdd-id: P0HNILDL
title: Follow-ups left after the 6.0.0 docs-librarian-agent rename
column: complete
status: archived
created: 2026-12-04T03:18:27+0100
updated: 2026-12-25T08:07:55+0100
current-owner: main-agent@apple-docs-mcp
created-by: main-agent@apple-docs-mcp
task-type: infra
min-approval-requirement: none
assignee: main-agent@apple-docs-mcp
mandate: true
mandated-by: none
approved: true
approval-judge: main-agent@apple-docs-mcp
approval-datetime: 2026-12-04T03:18:27+0100
---

# Follow-ups left after the 6.0.0 docs-librarian-agent rename

Owed items carried from TRDD-NVCRSC0D (closed 2026-12-04), recorded here so they survive its closure:
- Narrow the over-broad claim noted at line 43 of the NVCRSC0D card (review finding, 2026-12-03).
- Add eviction for the design-docs cache.
- Fix the sandbox removal race in the spawn tests.
- Add a test of the legacyEnvWarnings wiring at startup.
- About 2.4 MB of stale tracked test fixtures: decide keep or remove.
- The apple-docs-wwdc-data README links the old repo name (GitHub redirects it today).
- DONE (f2357c3): the three 603a8d4 comments now call the warm-up log the cause seen once, not settled fact.
- User-only: deleting the pre-rewrite backup refs moved to its own proposal, TRDD-BWYWD57O (card SHAs must be repointed first).
- User-only: the fake-test-key constant moved to its own proposal, TRDD-R62UZLLT.
- Report to the user (not ours to edit): a user rules file still names the old repo.
- NVCRSC0D was archived as published without a release-via field; archived cards are immutable, so it stays as is.

## Approval log

- 2026-12-04T03:18:27+0100 — MANDATE issued by main-agent@apple-docs-mcp (min-approval-requirement: none). Pre-approved: issuer authority >= required approver. No approval request was sent.
- 2026-12-25T08:07:55+0100 — COMPLETE by main-agent@apple-docs-mcp. every item settled 2026-12-25, see the acceptance criteria.

## Testing-column check

- 2026-12-04: criteria checked against code, no tests run (host overloaded): reports_dev/testing-card-triage/20261204_035449+0100-criteria-check.md. Close after their named test file passes: 3TQ6K93M, A7SPO2N1, 09HIQGGT. Keep: QTGO9IRI (needs a full-suite run), LLK9H3EW (mutation evidence), 7L1FXKQU (get_sample_code body read not under the request timeout). Need the user: ENI8BEI9 (warm-up policy; stdio-shutdown and standalone-bundle tests still start real warm-up traffic), 30ON4G7Y (User-Agent policy; stale avoid-detection comment at src/utils/http-client.ts:13-14).
- 2026-12-04 corrections: (a) 3TQ6K93M criterion 1 holds for ids only; by the worker's report a free keyword topic is rejected by loadTopicIndex and then matched as plain text, not refused, so reword the criterion before closing. (b) The translated-README line numbers behind A7SPO2N1 are by the worker's report; harness checked README.ja.md:433 only. (c) Criterion 1 of archived TRDD-NVCRSC0D is not fully true: open files in design/tasks still name the old names: A7SPO2N1 line 37 (eadp-cc-docs-search, now dla-cc-docs-search), U2RD1RG6-work-order.md lines 13 and 118 and WVPL9C17-inc4-work-order.md line 120 (old plugin name in tool ids; historical work orders). design/proposals has none. Fix: update A7SPO2N1 line 37 to dla-cc-docs-search; leave the work orders as history or move them to archived.
- 2026-12-04 closed after first-hand verification: 3TQ6K93M (regexes wwdc-data-source.ts:30-32 asserted :255/:271/:287-288, zod wwdc.schemas.ts:14-85, bundle, traversal test 64/64) -> complete (1bf3f21). A7SPO2N1 (pruneReports cc-docs-report.ts:242 keep 50 :217 called :301, readOnlyHint false definitions.ts:799, rule in README.md:434-435 of all 4 READMEs plus SKILL.md:33-35, report-prune test) -> complete; its evidence could not be written into the card (archived cards are immutable), so it is here. Tests run 2026-12-04: http-client, report-prune, wwdc-data-source-traversal (64) and search-handler + changelog-search (88) all pass.
→ 7L1FXKQU review gap CLOSED (2026-12-04, commit d2cf782): tests/tools/get-sample-code.test.ts now executes the starved-second-read case (49563f6) and it is mutation-checked against two regressions: reverting both reads to their default timeout, and keeping both reads but giving each the full timeout. A first version (d2cf782) pinned a Date.now call count and caught only the first; 49563f6 replaced it with a fake-timer version that catches both. The archived card itself could not be edited (terminal column), so the evidence lives here.

## Acceptance criteria

- [x] design-docs cache eviction: covered by the 1-hour sweep (82022d4, tests/utils/cache-sweep.test.ts)
- [x] spawn-test sandbox race: rmSync with maxRetries 5 and retryDelay 200 in tests/standalone-bundle.test.ts
- [x] legacyEnvWarnings test: moot, the function was removed (c8ba4c7)
- [x] fixtures decided 2026-12-25: the 2.4 MB claim was wrong, only 2 of the tracked fixtures (about 56 KB) are unused and were removed; tests/tools passes without them
- [x] apple-docs-wwdc-data README: pull request 1 opened there (old name, wrong folder, a data-dir variable the plugin no longer reads); merging is the owner's
- [x] owner told that a user rules file still names the old repo; the NVCRSC0D line 43 claim cannot be edited because that card is archived
