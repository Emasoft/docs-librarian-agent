---
trdd-id: 91Q7YALF
title: Bounded retry on connect errors for extended changelog fetches
column: complete
status: archived
created: 2026-11-28T12:24:43+0100
updated: 2026-12-25T07:46:02+0100
current-owner: main-agent@apple-docs-mcp
created-by: main-agent@apple-docs-mcp
task-type: bugfix
min-approval-requirement: none
assignee: main-agent@apple-docs-mcp
mandate: true
mandated-by: none
approved: true
approval-judge: main-agent@apple-docs-mcp
approval-datetime: 2026-11-28T12:24:43+0100
implementation-commits: [d8a074c, 5769375]
---

# Bounded retry on connect errors for extended changelog fetches

Derived from TRDD-JCCVRHSP (2026-11-28 measurement, reports_dev/cc-docs/20261128-extended-e2e-measure-3.json). A cold extended load (get and search, source extended) makes up to 31 sequential raw.githubusercontent.com requests with no retry. Two of three cold attempts failed before any Jev call: one release file 'fetch failed', one README connect timeout at undici 10 s (curl measured connect 7.2 s then 0.2 s). One slow connect fails the whole call. Proposal to evaluate: a bounded retry on connect-class errors only (same URL, same ETag validation, no fallback source), matching how the official changelog fetch behaves; compare against the official fetch path before deciding. Not a release blocker.

## Approval log

- 2026-11-28T12:24:43+0100 — MANDATE issued by main-agent@apple-docs-mcp (min-approval-requirement: none). Pre-approved: issuer authority >= required approver. No approval request was sent.
- 2026-12-25T07:46:02+0100 — COMPLETE by main-agent@apple-docs-mcp. verified 2026-12-25, see the acceptance criteria.

## Acceptance criteria

- [x] a connect-class failure is retried at most twice, an HTTP status or an abort never (d8a074c, 5769375; 58 tests pass 2026-12-25)
- [x] live: two cold extended loads through the bundle in empty caches both exit 0 (2026-12-25); no connect failure happened, so the retry itself is shown by the tests only
