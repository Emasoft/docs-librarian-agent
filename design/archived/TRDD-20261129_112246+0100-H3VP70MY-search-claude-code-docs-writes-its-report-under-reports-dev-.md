---
trdd-id: H3VP70MY
title: search_claude_code_docs writes its report under reports_dev, not reports
column: complete
status: archived
created: 2026-11-29T11:22:46+0100
updated: 2026-11-29T22:30:17+0100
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
implementation-commits: [2282906, 3f72530]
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
- RELEASED 2026-11-29 as v5.1.0: bump commit 3f72530, tags v5.1.0 and emasoft-apple-documentation-plugin--v5.1.0, GitHub release https://github.com/Emasoft/emasoft-apple-documentation-plugin/releases/tag/v5.1.0, release notes tracked in 08817c5. publish.py exited 0; the CI, Release and Notify Marketplace runs passed on 3f72530; the install proof installed cleanly. The installed plugin was updated from 5.0.0 to 5.1.0 at user scope. Issue #18 was commented and closed.
- Box 6 evidence (2026-11-29): the cached 5.1.0 server bundle, started over stdio with CLAUDE_PROJECT_DIR set to a scratch project, wrote its report to <project>/reports_dev/cc-docs-search/. The 5.0.0 apple-docs server process of the Claude Code session that ran a search wrote to <project>/reports/cc-docs-search/; that process had CLAUDE_PROJECT_DIR set to the project and no APPLE_DOCS_MCP_REPORTS_DIR (read with ps eww). A 5.1.0 apple-docs server process started by another Claude Code session on the same machine also had CLAUDE_PROJECT_DIR set to its own session's project and no APPLE_DOCS_MCP_REPORTS_DIR. Neither parent claude process had CLAUDE_PROJECT_DIR in its own exec-time environment (ps eww; the same output held PATH and HOME), the 5.1.0 plugin's .mcp.json starts the server with no env block, and the user settings.json does not name the variable. So the variable is not inherited from how claude was launched; what sets it for this server is not established. Still open: one search from a session restarted on 5.1.0. NEXT: in that session run one search, confirm its Report: path is under reports_dev/cc-docs-search/, tick box 6, move the card to complete.
- BOX 6 VERIFIED 2026-11-29: a fresh headless Claude Code session (claude -p, started from the project root, installed plugin emasoft-apple-documentation-plugin 5.1.1 per installed_plugins.json, hooks disabled) ran one search_claude_code_docs query; its Report: line named <project>/reports_dev/cc-docs-search/20261129_222831+0100-pretooluse-hook.md, and no new file appeared in reports/cc-docs-search/. Raw output: reports_dev/h3vp70my/20261129_222819+0100-box6-headless.txt. An interactive restarted session was not tested.

## Acceptance criteria

- [x] resolveReportsDir returns <CLAUDE_PROJECT_DIR>/reports_dev/cc-docs-search when only CLAUDE_PROJECT_DIR is set
- [x] tests/tools/cc-docs/cc-docs-report.test.ts passes
- [x] tool description, skill and the 4 READMEs name reports_dev/cc-docs-search/
- [x] server bundle rebuilt and committed
- [x] npx tsc --noEmit and npx eslint on the changed files are clean
- [x] the installed plugin writes its search reports to reports_dev/cc-docs-search/ (needs a release, a plugin update and a restart; until then the live 5.0.0 server still writes to reports/cc-docs-search/, so move any report it writes into reports_dev/cc-docs-search/)

## Approval log

- 2026-11-29T11:22:46+0100 — MANDATE issued by main-agent@apple-docs-mcp (min-approval-requirement: none). Pre-approved: issuer authority >= required approver. No approval request was sent.
- 2026-11-29T11:44:38+0100 — column → human_review by main-agent@apple-docs-mcp. code landed in 2282906 and checked; the release (outward-facing publish) is the user's decision
- 2026-11-29T22:30:17+0100 — COMPLETE by main-agent@apple-docs-mcp. box 6 verified: a fresh 5.1.1 session writes its search report under reports_dev/cc-docs-search/.
