---
trdd-id: ENI8BEI9
title: Startup warm-up traffic and a preload cache check that never hits
column: complete
status: archived
created: 2026-11-29T23:23:46+0100
updated: 2026-12-04T21:42:04+0100
current-owner: main-agent@apple-docs-mcp
created-by: main-agent@apple-docs-mcp
task-type: bugfix
min-approval-requirement: none
assignee: main-agent@apple-docs-mcp
mandate: true
mandated-by: none
approved: true
approval-judge: main-agent@apple-docs-mcp
approval-datetime: 2026-11-29T23:23:46+0100
implementation-commits: [aa3bc2e, 621da26]
---

# Startup warm-up traffic and a preload cache check that never hits

Source: whole-plugin review reports/mods-expert-developer-agent/20261129_225329+0100-plugin-review.md (commit a0784cf), finding M2 (MAJOR). Preload evidence re-read by the main agent on 2026-11-29; request counts are the review reports.

## Problem

src/index.ts:534-545 starts preloadPopularFrameworks() and warmUpCaches() right after connect, then schedulePeriodicCacheRefresh() every 30 minutes. src/utils/preloader.ts:53-54 checks indexCache for framework-index-<name>, but search_framework_symbols stores under generateUrlCacheKey(indexUrl, {framework, symbolType, namePattern, language, limit}) (src/tools/search-framework-symbols.ts:135-136), so the check never hits, and the preload uses limit 1 so a later default call misses too. Result: about a dozen framework-index downloads plus warm-up requests to developer.apple.com at every session start and every 30 minutes, also for users of the Claude Code docs tools only. tests/index.test.ts:295-303 runs the real server.run(), which starts this traffic inside the test suite (review m18, relevant to TRDD-QTGO9IRI).

## Decision pending (user, asked 2026-11-29, no answer yet)

Warm-up policy: lazy on the first Apple tool call (agent recommendation), an opt-in switch, or keep it at startup and only fix the bugs.

## Acceptance criteria

- [x] the preload, if kept, uses the same cache key and default limit as search_framework_symbols, or is removed
- [x] each warm-up URL is fetched once per warm-up
- [x] the warm-up policy the user chooses is implemented and documented in the 4 READMEs
- [x] no test starts real warm-up traffic

## Approval log

- 2026-11-29T23:23:46+0100 — MANDATE issued by main-agent@apple-docs-mcp (min-approval-requirement: none). Pre-approved: issuer authority >= required approver. No approval request was sent.
- 2026-12-03T18:23:20+0100 — column → testing by main-agent@apple-docs-mcp. code committed and its unit tests pass; full suite pending before the 6.0.0 publish
- 2026-12-04T21:42:04+0100 — COMPLETE by main-agent@apple-docs-mcp. archived as complete (from column testing).

## Decision

2026-12-03: lazy warm-up on the first Apple tool call; no network at startup; preloader removed. User order (verbatim): "inestigate and fix all issues. fan out subagents." The choice of lazy over keep-and-document came from the agent applying the go-on-yourself skill text (not a user message).
2026-12-04: all four criteria met. (4) mutation-checked: inserting void warmUpCaches(); schedulePeriodicCacheRefresh(); into run() fails 2 tests in tests/index.test.ts, restoring passes all 22. (3) all four READMEs already carry the paragraph (README.md:350, ja:350, ko:350, zh-CN:350) plus the bullet at :322; my earlier check grepped only English wording. (1) preloader.ts is gone and the warm-up uses one technologies URL once. (2) one call per URL. Evidence: reports/tests/20261204_224500+0100-warmup-and-forceexit-evidence.md. NOTE for the user: the policy itself (lazy rather than keep-at-startup) was chosen under the /go-on-yourself standing authority, not by an explicit user message.
