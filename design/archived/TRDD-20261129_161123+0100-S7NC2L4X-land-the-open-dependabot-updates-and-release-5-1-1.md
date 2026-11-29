---
trdd-id: S7NC2L4X
title: Land the open Dependabot updates and release 5.1.1
column: complete
status: archived
created: 2026-11-29T16:11:23+0100
updated: 2026-11-29T16:57:17+0100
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
implementation-commits: [74ba1c7, 3b39793, 56496ab, 6811d20, b05fb67, 0de0521, 540b02d, 6a141bd, 38f8630]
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
- LANDED 2026-11-29 on local main: #15 74ba1c7, #17 3b39793 (cherry-picked); #16 as typescript-eslint 8.74.0 in 56496ab (its cherry-pick conflicted in pnpm-lock.yaml, so pnpm add -D on the clean tree; pnpm chose the newest matching release); #14 6811d20, #5 b05fb67, #6 0de0521, #8 540b02d (cherry-picked); #11 as sbom-action v0.24.4 in 6a141bd; #3 as exact typescript 6.0.3 in 38f8630 (pnpm add -D). eslint, typecheck, build and bundle freshness exit 0 on 5.8.3 and on 6.0.3; the two single test files (http-headers-generator 24/24, cc-docs-report 14/14) ran only on 6.0.3 and pass; the full suite runs in publish.py stage 4 (reports_dev/ts-checks/). No old action SHA remains in the workflows; actionlint and zizmor (offline) are clean.
- RELEASED 2026-11-29 as v5.1.1: publish.py --patch exited 0; bump commit 7975cd4; tags v5.1.1 and emasoft-apple-documentation-plugin--v5.1.1; https://github.com/Emasoft/emasoft-apple-documentation-plugin/releases/tag/v5.1.1. Full jest suite: 86 suites passed (1 skipped), 1723 tests passed and 14 skipped of 1737, in the publish.py --gate run and again in publish stage 4. CI, Release and Notify Marketplace passed on 7975cd4; every step of every Release job passed, Generate SBOM (SPDX) included; release assets sbom.spdx.json, SHA256SUMS, validation-report.txt. Install proof: installs cleanly. The cached 5.1.1 bundle reports version 5.1.1 on initialize. Pull requests: #14, #15, #17 closed by Dependabot; #16 closed by GitHub when 56496ab reached main, because that commit message contains the closing keyword closes #16; #3, #5, #6, #8, #11 closed by hand with the landing commit named; #12 closed earlier as superseded; 0 open. The release notes gained a Dependencies section (7522e97) because cliff.toml skips chore(deps).

## Acceptance criteria

- [x] #15, #17, #16 landed, frozen-lockfile install clean after each
- [x] #5, #6, #8, #11, #14 landed with verified SHAs
- [x] #3 landed or split to its own TRDD
- [x] full test suite passed before publish
- [x] 5.1.1 published; every landed pull request closed

## Approval log

- 2026-11-29T16:11:23+0100 — MANDATE issued by main-agent@apple-docs-mcp (min-approval-requirement: none). Pre-approved: issuer authority >= required approver. No approval request was sent.
- 2026-11-29T16:57:17+0100 — COMPLETE by main-agent@apple-docs-mcp. released as v5.1.1; every acceptance box ticked; all landed pull requests closed.
