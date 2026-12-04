---
trdd-id: A7SPO2N1
title: search_claude_code_docs reports are never pruned and the tool claims to be read-only
column: complete
status: archived
created: 2026-11-29T23:23:50+0100
updated: 2026-12-04T20:28:29+0100
current-owner: main-agent@apple-docs-mcp
created-by: main-agent@apple-docs-mcp
task-type: bugfix
min-approval-requirement: none
assignee: main-agent@apple-docs-mcp
mandate: true
mandated-by: none
approved: true
approval-judge: main-agent@apple-docs-mcp
approval-datetime: 2026-11-29T23:23:50+0100
implementation-commits: [5ca2a70, 7a80d29]
---

# search_claude_code_docs reports are never pruned and the tool claims to be read-only

Source: whole-plugin review reports/mods-expert-developer-agent/20261129_225329+0100-plugin-review.md (commit a0784cf), finding M5 (MAJOR). Not re-read by the main agent; the evidence is the review report.

## Problem

src/tools/cc-docs/cc-docs-report.ts:160-184 creates a new report file on every search_claude_code_docs call (open with wx) and nothing prunes old ones; each report holds the full text of up to 4 x maxResults sections. src/tools/definitions.ts:783 annotates the tool readOnlyHint: true although it writes into the user project. The folder reports_dev/cc-docs-search/ is the user decision of TRDD-H3VP70MY and is not re-proposed. The review also notes that the manifest reference lists only CLAUDE_PLUGIN_ROOT and CLAUDE_PLUGIN_DATA as exported to MCP stdio servers, so the CLAUDE_PROJECT_DIR default rests on undocumented behaviour, and that in other repos reports_dev/ is often not gitignored.

## Fix

Prune after each write (keep the newest N, or delete files older than D days); set readOnlyHint false; consider passing CLAUDE_PROJECT_DIR explicitly through the env block of .mcp.json (untested); tell users to gitignore the folder.

## Acceptance criteria

- [x] old reports are pruned by a documented rule, with a test
- [x] the tool annotation no longer claims read-only
- [x] the README and the dla-cc-docs-search skill (eadp-cc-docs-search before the 6.0.0 rename) state the pruning rule and the gitignore advice

## Approval log

- 2026-11-29T23:23:50+0100 — MANDATE issued by main-agent@apple-docs-mcp (min-approval-requirement: none). Pre-approved: issuer authority >= required approver. No approval request was sent.
- 2026-12-03T18:23:21+0100 — column → testing by main-agent@apple-docs-mcp. code committed and its unit tests pass; full suite pending before the 6.0.0 publish
- 2026-12-04T20:28:29+0100 — COMPLETE by main-agent@apple-docs-mcp. 3 criteria met and verified; report-prune test passes.

## Known gaps

Untested: CLAUDE_PROJECT_DIR passed through the .mcp.json env.
