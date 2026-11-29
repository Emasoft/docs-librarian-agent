---
trdd-id: HXFYU1PA
title: Tighten the search dispatch test and refresh the tool-registration header
column: backburner
status: tasked
created: 2026-11-29T07:37:24+0100
updated: 2026-11-29T07:53:31+0100
current-owner: main-agent@apple-docs-mcp
created-by: main-agent@apple-docs-mcp
task-type: bugfix
min-approval-requirement: none
assignee: main-agent@apple-docs-mcp
mandate: true
mandated-by: none
approved: true
approval-judge: main-agent@apple-docs-mcp
approval-datetime: 2026-11-29T07:37:24+0100
---

# Tighten the search dispatch test and refresh the tool-registration header

Found by the 2026-11-29 review of TRDD-FG8GXGEF Part 3f. (1) The restored dispatch test in tests/tools/cc-docs/tool-registration.test.ts asserts at most 3 kept URLs and at most 5 listed sections, so a smaller wrong default would pass: use a fixture with more than 3 candidate pages and more than 5 passing sections and assert exactly 3 and exactly 5. (2) The file header comment (TRDD-WXJTXCAY increment 2, 'NO Jev ... the increment-1 module is mocked') no longer describes the file. (3) Check that the in-file fake network does not duplicate makeWorld in search-handler.test.ts (jscpd).

## Approval log

- 2026-11-29T07:37:24+0100 — MANDATE issued by main-agent@apple-docs-mcp (min-approval-requirement: none). Pre-approved: issuer authority >= required approver. No approval request was sent.

## Notes and lessons learned

- 2026-11-29 review additions: also assert the maxResults default (5) in the skill against JEV_CONFIG.DEFAULT_MAX_RESULTS; compare the full-suite skip count (14 on 2026-11-29) against v3.0.0 and list any new skips.
