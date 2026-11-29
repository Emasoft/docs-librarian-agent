---
trdd-id: S7NC2L4X
title: Land the open Dependabot updates and release 5.1.1
column: dev
status: tasked
created: 2026-11-29T16:11:23+0100
updated: 2026-11-29T16:11:23+0100
current-owner: main-agent@apple-docs-mcp
created-by: main-agent@apple-docs-mcp
task-type: infra
min-approval-requirement: none
assignee: main-agent@apple-docs-mcp
mandate: true
mandated-by: none
approved: true
approval-judge: main-agent@apple-docs-mcp
approval-datetime: 2026-11-29T16:11:23+0100
---

# Land the open Dependabot updates and release 5.1.1

## User orders (verbatim, 2026-11-29)

"check the issues on github. fix all."

"no need to ask later. publish at any time."

## Scope

- The repository had 0 open issues and 0 Dependabot, code-scanning or secret-scanning alerts on 2026-11-29. The open work items were 10 Dependabot pull requests.
- #12 (@modelcontextprotocol/sdk 1.31.0 to 1.32.1) was closed as superseded: package.json already requires ^1.32.2.
- npm devDependency bumps, one commit each: #15 @types/node 22.20.5, #17 eslint 10.15.0, #16 typescript-eslint 8.73.0. After each commit, pnpm install --frozen-lockfile must exit 0.
- Workflow action bumps, one commit each, every SHA checked against its tag with gh api: #5 actions/setup-node v7.1.0, #6 actions/download-artifact v8.0.2, #8 actions/upload-artifact v7.0.2, #14 astral-sh/setup-uv v10.4.0, and #11 anchore/sbom-action pinned at v0.24.4 (commit dfcb83b97731532d72be422cbc51ee64adb6fd56, newer than the PR's v0.24.3).
- #3 typescript 6.0.3 (major): last, in its own commit, only if tsc, eslint, the build, the bundle-freshness check and single test files pass. Otherwise it gets its own TRDD and stays open.
- Release through publish.py as 5.1.1, then confirm each pull request is closed.

## Acceptance criteria

- [ ] #15, #17, #16 landed, frozen-lockfile install clean after each
- [ ] #5, #6, #8, #11, #14 landed with verified SHAs
- [ ] #3 landed or split to its own TRDD
- [ ] full test suite passed before publish
- [ ] 5.1.1 published; every landed pull request closed

## Approval log

- 2026-11-29T16:11:23+0100 — MANDATE issued by main-agent@apple-docs-mcp (min-approval-requirement: none). Pre-approved: issuer authority >= required approver. No approval request was sent.
