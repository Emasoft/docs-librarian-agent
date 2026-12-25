---
trdd-id: 3BEL6H8T
title: Upgrade the CPV publish canon from 5.22.0 to the latest
column: dev
status: tasked
created: 2026-11-29T07:31:13+0100
updated: 2026-12-25T08:10:06+0100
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
- 2026-12-25T08:10:06+0100 — column → dev by main-agent@apple-docs-mcp. started 2026-12-25: installed canon 5.22.0, latest 5.39.7

## Notes and lessons learned

- 2026-11-29: CPV says the pipeline files are at or ahead of canon: never run --force-templates (it would downgrade them). Keep the customizations: the cliff.toml BREAKING marker (098aa23), the .cspell.json words and the dependancies override (a0e5028). Add the missing canonical .ruff.toml (ci-preflight warning). After the upgrade, re-check CPV #300 (gate skips ci-preflight) and #303.
