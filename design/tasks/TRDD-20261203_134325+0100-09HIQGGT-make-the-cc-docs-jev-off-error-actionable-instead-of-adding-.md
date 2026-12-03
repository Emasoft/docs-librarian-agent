---
trdd-id: 09HIQGGT
title: Make the cc-docs Jev-off error actionable instead of adding a fallback
column: testing
status: tasked
created: 2026-12-03T13:43:25+0100
updated: 2026-12-03T18:23:21+0100
current-owner: main-agent@apple-docs-mcp
created-by: main-agent@apple-docs-mcp
task-type: feature
min-approval-requirement: none
assignee: main-agent@apple-docs-mcp
mandate: true
mandated-by: none
approved: true
approval-judge: main-agent@apple-docs-mcp
approval-datetime: 2026-12-03T13:43:25+0100
implementation-commits: [461a98a]
---

# Make the cc-docs Jev-off error actionable instead of adding a fallback

## Goal

When `search_claude_code_docs` or `search_claude_code_changelog` runs with Jev off, the error must tell the calling agent what actually works, so a session without a Jev key is not stuck. No automatic fallback is added.

## Decision and evidence (2026-12-03)

- The user approved the direction (option 3) and asked that llm-externalizer's local fallback be considered. It was, and it does not fit: TRDD-4ZA7GM1I measured it (remote leg shares the Jev key; the local leg scored 1 of 8 rows in 170 s against a 120 s deadline) and is parked in backburner for that reason. The llm-externalizer session confirmed mlx-decision is not a System One endpoint (its own decider client, no documented HTTP contract), so the gateway provider cannot reach it either.
- BM25-only quality is measured, from the TRDD-FG8GXGEF harness run in reports_dev/sonnet-worker/20261129_054527+0100-part2-section-recall-final.md: B20 hit@1 9/20, finds an expected section 12/20; the Jev union arm U hit@1 16/20, 20/20. A silent BM25 fallback would answer 8 of 20 queries with nothing and rank correctly half as often. Rejected.
- Alternative that always works without Jev: `search_apple_docs` with `select: false` (resolveSelect returns false before reaching the Jev resolver, src/utils/jev-select.ts:89-104).

## Change

src/tools/cc-docs/cc-docs-handlers.ts:40-48 (`assertJevOn`): keep the message and type (INVALID_INPUT, zero requests), extend the suggestions with the working alternative (`search_apple_docs` with `select: false`, or run in a session where the Jev key is exported), and keep naming JEV_OFF_REASON so the configuration cause stays visible.

Tests to update (message assertions only, behaviour assertions unchanged): tests/tools/cc-docs/search-handler.test.ts:446-455, tests/tools/cc-docs/changelog-search.test.ts:250-256. Add one assertion that the suggestion names `select: false`.

## Out of scope

Any BM25 or classifier fallback (see the evidence above); changing resolveJevBackend (src/utils/jev-select.ts:134), which returns undefined when no key is set and throws only on a misconfiguration.

## Approval log

- 2026-12-03T13:43:25+0100 — MANDATE issued by main-agent@apple-docs-mcp (min-approval-requirement: none). Pre-approved: issuer authority >= required approver. No approval request was sent.
- 2026-12-03T18:23:21+0100 — column → testing by main-agent@apple-docs-mcp. code committed and its unit tests pass; full suite pending before the 6.0.0 publish
