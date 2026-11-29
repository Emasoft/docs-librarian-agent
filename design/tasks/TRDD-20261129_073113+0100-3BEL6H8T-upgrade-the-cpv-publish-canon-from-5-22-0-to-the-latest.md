---
trdd-id: 3BEL6H8T
title: Upgrade the CPV publish canon from 5.22.0 to the latest
column: backburner
status: tasked
created: 2026-11-29T07:31:13+0100
updated: 2026-11-29T07:31:13+0100
current-owner: main-agent@apple-docs-mcp
created-by: main-agent@apple-docs-mcp
task-type: infra
min-approval-requirement: none
assignee: main-agent@apple-docs-mcp
mandate: true
mandated-by: none
approved: true
approval-judge: main-agent@apple-docs-mcp
approval-datetime: 2026-11-29T07:31:13+0100
---

# Upgrade the CPV publish canon from 5.22.0 to the latest

publish.py --canon-version on 2026-11-29 reports installed canon 5.22.0, latest 5.32.1. Deferred so the 4.0.0 release (TRDD-FG8GXGEF) is not delayed. Next: run the CPV upgrade (cpv-agent 'update the canon') after 4.0.0, then publish.py --gate, then check TRDD-ZQNYNGUF (version baseline hardening), which waits on a CPV release.

## Approval log

- 2026-11-29T07:31:13+0100 — MANDATE issued by main-agent@apple-docs-mcp (min-approval-requirement: none). Pre-approved: issuer authority >= required approver. No approval request was sent.
