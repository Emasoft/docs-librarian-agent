---
trdd-id: H3VP70MY
title: search_claude_code_docs writes its report under reports_dev, not reports
column: human_review
status: tasked
created: 2026-11-29T11:22:46+0100
updated: 2026-11-29T11:55:28+0100
current-owner: main-agent@apple-docs-mcp
created-by: main-agent@apple-docs-mcp
task-type: feature
min-approval-requirement: none
assignee: main-agent@apple-docs-mcp
mandate: true
mandated-by: none
approved: true
approval-judge: main-agent@apple-docs-mcp
approval-datetime: 2026-11-29T11:22:46+0100
implementation-commits: [2282906]
---

# search_claude_code_docs writes its report under reports_dev, not reports

## User decision (verbatim, 2026-11-29)

"from now on, save the search reports in the reports_dev instead, since they can be considered raw reports"

## Change

- Default report folder: $CLAUDE_PROJECT_DIR/reports_dev/cc-docs-search/ (was $CLAUDE_PROJECT_DIR/reports/cc-docs-search/). The APPLE_DOCS_MCP_REPORTS_DIR override and the os tmpdir fallback are unchanged.
- Why: a search report is raw tool output. reports/ is git-tracked and holds final reports only; *_dev/ folders hold raw and intermediate output.
- Files: src/tools/cc-docs/cc-docs-report.ts (resolveReportsDir), src/utils/constants.ts (comment), src/tools/definitions.ts (tool description), tests/tools/cc-docs/cc-docs-report.test.ts, skills/eadp-cc-docs-search/SKILL.md, README.md, README.ja.md, README.ko.md, README.zh-CN.md, servers/apple-docs/index.js (rebuilt bundle).
- Not changed: archived TRDD-FG8GXGEF and its design/specs files (historical); the tracked agent report reports/cc-docs-search/20261029_143829+0100-test-run-and-live-check.md (a final report, not a search report); docs_dev/ and reports_dev/ scratch copies.
- No migration of reports already written: the user said from now on.
- LANDED 2026-11-29 in 2282906 (source, docs, rebuilt bundle; checks in the worker step log committed in 5a43c20 (reports/cheap-worker/20261129_113801+0100-h3vp70my-reports-dev.md, untracked again in 5208d65; read it with git show 5a43c20:<that path>), bundle-freshness re-run by the main agent, exit 0). Waits only on the release decision: the running 5.0.0 server still writes to reports/cc-docs-search/.
- GitHub issue Emasoft/emasoft-apple-documentation-plugin#18 (filed 2026-11-29 by the 3-pillars-tasks-management main agent) asks for this exact change. After the release that ships 2282906, comment on it with the version and close it. The worker step log moved to reports_dev/cheap-worker/ (raw output).

## Acceptance criteria

- [x] resolveReportsDir returns <CLAUDE_PROJECT_DIR>/reports_dev/cc-docs-search when only CLAUDE_PROJECT_DIR is set
- [x] tests/tools/cc-docs/cc-docs-report.test.ts passes
- [x] tool description, skill and the 4 READMEs name reports_dev/cc-docs-search/
- [x] server bundle rebuilt and committed
- [x] npx tsc --noEmit and npx eslint on the changed files are clean
- [ ] the installed plugin writes its search reports to reports_dev/cc-docs-search/ (needs a release, a plugin update and a restart; until then the live 5.0.0 server still writes to reports/cc-docs-search/, so move any report it writes into reports_dev/cc-docs-search/)

## Approval log

- 2026-11-29T11:22:46+0100 — MANDATE issued by main-agent@apple-docs-mcp (min-approval-requirement: none). Pre-approved: issuer authority >= required approver. No approval request was sent.
- 2026-11-29T11:44:38+0100 — column → human_review by main-agent@apple-docs-mcp. code landed in 2282906 and checked; the release (outward-facing publish) is the user's decision
