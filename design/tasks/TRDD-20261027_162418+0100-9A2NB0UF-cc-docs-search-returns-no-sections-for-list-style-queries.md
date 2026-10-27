---
trdd-id: 9A2NB0UF
title: cc-docs search returns no sections for list-style queries
column: backburner
status: tasked
created: 2026-10-27T16:24:18+0100
updated: 2026-10-27T16:24:18+0100
current-owner: main-agent@apple-docs-mcp
created-by: main-agent@apple-docs-mcp
task-type: bugfix
min-approval-requirement: none
assignee: main-agent@apple-docs-mcp
mandate: true
mandated-by: none
approved: true
approval-judge: main-agent@apple-docs-mcp
approval-datetime: 2026-10-27T16:24:18+0100
---

# cc-docs search returns no sections for list-style queries

Measured 2026-10-27 (TRDD-WXJTXCAY 10a, reports/cc-docs/20261027_152913+0100-inc10-cost-measure.md and 20261027_152954+0100-inc10-cold-20x20-cost-measure.md): 'all slash commands' returned 0 sections and 'every environment variable that changes the model' returned 1, at default and at maxPages/maxResults 20, with no error. Investigate why pass 1 or pass 2 selects nothing for list-style questions and whether the result should point the user to the page instead. Parent context: TRDD-WXJTXCAY.

## Approval log

- 2026-10-27T16:24:18+0100 — MANDATE issued by main-agent@apple-docs-mcp (min-approval-requirement: none). Pre-approved: issuer authority >= required approver. No approval request was sent.
