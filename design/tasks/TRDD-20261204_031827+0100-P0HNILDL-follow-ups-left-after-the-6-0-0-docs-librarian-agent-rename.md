---
trdd-id: P0HNILDL
title: Follow-ups left after the 6.0.0 docs-librarian-agent rename
column: backburner
status: tasked
created: 2026-12-04T03:18:27+0100
updated: 2026-12-04T03:18:27+0100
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
- 603a8d4 comments in three test files say the warm-up log 'blocked the 6.0.0 publish' as a settled cause; 5717833 calls it the cause seen once: soften them.
- User-only: delete local refs backup/pre-hook-path-rewrite and refs/original/refs/heads/main (only copy of the pre-rewrite history, which holds the home path).
- User-only: whether to replace the 9 fake test keys in 6 test files with a non-secret-named shared constant and drop their ubs:ignore marks.
- Report to the user (not ours to edit): a user rules file still names the old repo.
- NVCRSC0D was archived as published without a release-via field; archived cards are immutable, so it stays as is.

## Approval log

- 2026-12-04T03:18:27+0100 — MANDATE issued by main-agent@apple-docs-mcp (min-approval-requirement: none). Pre-approved: issuer authority >= required approver. No approval request was sent.
