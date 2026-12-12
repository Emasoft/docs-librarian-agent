---
trdd-id: 09IQYO4G
title: Tests leave temp setup folders behind (GitHub issue 26)
column: todo
status: tasked
created: 2026-12-11T01:37:50+0100
updated: 2026-12-11T01:37:50+0100
current-owner: main-agent@apple-docs-mcp
created-by: main-agent@apple-docs-mcp
task-type: bugfix
min-approval-requirement: none
assignee: main-agent@apple-docs-mcp
mandate: true
mandated-by: none
approved: true
approval-judge: main-agent@apple-docs-mcp
approval-datetime: 2026-12-11T01:37:50+0100
---

# Tests leave temp setup folders behind (GitHub issue 26)

GitHub issue 26 reports 91 leftover folders in the user temp folder. Traced 2026-12-11: tests/setup.ts creates four mkdtemp folders per test file (changelog, extended changelog, docs corpus, cache root) and removes them only in an afterAll. Not verified: which runs skip that afterAll (a killed run is the likely case). Fix idea: one parent temp folder per jest run, and remove stale parents in globalSetup, so a killed run is cleaned by the next one.

## Approval log

- 2026-12-11T01:37:50+0100 — MANDATE issued by main-agent@apple-docs-mcp (min-approval-requirement: none). Pre-approved: issuer authority >= required approver. No approval request was sent.
