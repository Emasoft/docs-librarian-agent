---
trdd-id: 6DKGHQ5J
title: Share one fake docs network between the two cc-docs search tests
column: backburner
status: tasked
created: 2026-12-10T13:42:28+0100
updated: 2026-12-10T13:42:28+0100
current-owner: main-agent@apple-docs-mcp
created-by: main-agent@apple-docs-mcp
task-type: refactor
min-approval-requirement: none
assignee: main-agent@apple-docs-mcp
mandate: true
mandated-by: none
approved: true
approval-judge: main-agent@apple-docs-mcp
approval-datetime: 2026-12-10T13:42:28+0100
---

# Share one fake docs network between the two cc-docs search tests

tests/tools/cc-docs/tool-registration.test.ts builds an inline fake fetch that is a reduced copy of makeWorld in tests/tools/cc-docs/search-handler.test.ts (index text, llms-full text, Jev row parsing, stage detection, answers). jscpd does not flag it (checked 2026-12-10 under TRDD-HXFYU1PA). Move makeWorld and its helpers into a shared test helper, assign its fetchImpl to global.fetch in the dispatch test, then rerun both test files and repeat the maxPages and maxResults default mutations.

## Approval log

- 2026-12-10T13:42:28+0100 — MANDATE issued by main-agent@apple-docs-mcp (min-approval-requirement: none). Pre-approved: issuer authority >= required approver. No approval request was sent.
