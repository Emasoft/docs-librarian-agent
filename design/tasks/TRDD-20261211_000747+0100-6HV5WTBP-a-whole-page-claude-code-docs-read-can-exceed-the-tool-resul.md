---
trdd-id: 6HV5WTBP
title: A whole-page Claude Code docs read can exceed the tool result limit
column: todo
status: tasked
created: 2026-12-11T00:07:47+0100
updated: 2026-12-11T00:07:47+0100
current-owner: main-agent@apple-docs-mcp
created-by: main-agent@apple-docs-mcp
task-type: bugfix
min-approval-requirement: none
assignee: main-agent@apple-docs-mcp
mandate: true
mandated-by: none
approved: true
approval-judge: main-agent@apple-docs-mcp
approval-datetime: 2026-12-11T00:07:47+0100
---

# A whole-page Claude Code docs read can exceed the tool result limit

Seen 2026-12-09 in another session: get_claude_code_doc_content for https://code.claude.com/docs/en/agent-view.md without sectionId returned 141,616 characters, over Claude Code's result limit, so the caller got an error and a saved file. The changelog tools cap their answers at 50,000 characters without cutting a block; the page read should do the same: return what fits by whole sections and list the remaining sectionIds with a ready call. Add a test with a page over the cap.

## Approval log

- 2026-12-11T00:07:47+0100 — MANDATE issued by main-agent@apple-docs-mcp (min-approval-requirement: none). Pre-approved: issuer authority >= required approver. No approval request was sent.
