---
trdd-id: FG8GXGEF
title: Pass-1 page selection misses plugins loading page on dependency questions
column: backburner
status: tasked
created: 2026-11-29T04:04:03+0100
updated: 2026-11-29T04:04:03+0100
current-owner: main-agent@apple-docs-mcp
created-by: main-agent@apple-docs-mcp
task-type: bugfix
min-approval-requirement: none
assignee: main-agent@apple-docs-mcp
mandate: true
mandated-by: none
approved: true
approval-judge: main-agent@apple-docs-mcp
approval-datetime: 2026-11-29T04:04:03+0100
---

# Pass-1 page selection misses plugins loading page on dependency questions

Live test 2026-11-29 (user query) of search_claude_code_docs. Query 1: 'a way to configure the dependencies of a claude code plugin, including node modules or rust libs, to be automatically installed in the CLAUDE_PLUGIN_DATA folder' -> pass 1 selected 3 of 221 pages (plugins/dependencies, plugins/manifest-reference), pass 2 weak match, best score 0.32. Query 2: 'Node.js package dependencies of a plugin installed into CLAUDE_PLUGIN_DATA' -> 1 page (plugins/dependencies), no strong match, score 0.07. The answer is in https://code.claude.com/docs/en/plugins/loading.md section 'Node.js package dependencies', which neither pass 1 picked, although the first result's own NOTE links to it. Query 3 ('Path variables and persistent data: SessionStart hook installs dependencies into CLAUDE_PLUGIN_DATA') scored 0.66 but still missed plugins/components (Path variables and persistent data). Lead, not verified: pass 1 scores the llms.txt index line per page, and the loading page's index description is about load sources and updates, not dependencies. Candidate fixes to measure, not decided: score page headings as well as the index line, or add pages linked from a selected section's 'covered on other pages' note as candidates. Jev-reported cost per query under 1 cent.

## Approval log

- 2026-11-29T04:04:03+0100 — MANDATE issued by main-agent@apple-docs-mcp (min-approval-requirement: none). Pre-approved: issuer authority >= required approver. No approval request was sent.
