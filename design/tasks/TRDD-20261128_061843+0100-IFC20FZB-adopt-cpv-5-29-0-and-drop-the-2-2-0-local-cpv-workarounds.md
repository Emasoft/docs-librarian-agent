---
trdd-id: IFC20FZB
title: Adopt CPV 5.29.0 and drop the 2.2.0 local CPV workarounds
column: blocked
status: tasked
created: 2026-11-28T06:18:43+0100
updated: 2026-11-28T06:18:43+0100
current-owner: main-agent@apple-docs-mcp
created-by: main-agent@apple-docs-mcp
task-type: infra
min-approval-requirement: none
assignee: main-agent@apple-docs-mcp
mandate: true
mandated-by: none
approved: true
approval-judge: main-agent@apple-docs-mcp
approval-datetime: 2026-11-28T06:18:43+0100
blocked-by: [decision:CPV 5.29.0 not yet published]
---

# Adopt CPV 5.29.0 and drop the 2.2.0 local CPV workarounds

Follow-up to TRDD-MK1FVPR7. CPV session status 2026-11-28: 5.29.0 (branch fix/5290) carries the G2f fix for #292 (7700cde4); no firm ETA, aimed for today. #274/#275 closed (b9eafc3f). #271 and #272 partly fixed. #289/#290 await the CPV owner; #291 is fixed only for the new RegExp form. On publish: pin 5.29.0 in publish.py, ci.yml and release.yml; drop our local G2f change if canon's is equivalent; remove design/archived/.markdownlint.json only once #290 ships, and .cpv-audit-consent.json entries only once #289 ships.

## Approval log

- 2026-11-28T06:18:43+0100 — MANDATE issued by main-agent@apple-docs-mcp (min-approval-requirement: none). Pre-approved: issuer authority >= required approver. No approval request was sent.
