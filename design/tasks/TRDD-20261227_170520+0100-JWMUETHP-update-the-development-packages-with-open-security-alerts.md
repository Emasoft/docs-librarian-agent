---
trdd-id: JWMUETHP
title: Update the development packages with open security alerts
column: dev
status: tasked
created: 2026-12-27T17:05:20+0100
updated: 2026-12-27T17:29:03+0100
current-owner: main-agent@apple-docs-mcp
created-by: main-agent@apple-docs-mcp
task-type: security
min-approval-requirement: none
assignee: main-agent@apple-docs-mcp
mandate: true
mandated-by: none
approved: true
approval-judge: main-agent@apple-docs-mcp
approval-datetime: 2026-12-27T17:05:20+0100
---

# Update the development packages with open security alerts

Goal: close the nine open alerts (minimatch 5, glob 2, picomatch 2), and the findings only pnpm audit lists (pnpm critical, semver moderate). Development packages only: no package reaches a plugin user. Variants: (1) change nothing; (2) newest versions inside the ranges the parents ask for; (3) variant 2 plus forced major versions of glob and minimatch. Pass values, set before the results: pnpm install --frozen-lockfile passes the supply-chain policies; type check and lint exit 0; the full suite and one coverage run pass with no fewer tests than main; every added package has the integrity value of the npm registry; no high or critical finding in pnpm audit. Variant 3 is used only if it meets the same values; otherwise the moderate findings stay open and the owner is told.

## Approval log

- 2026-12-27T17:05:20+0100 — MANDATE issued by main-agent@apple-docs-mcp (min-approval-requirement: none). Pre-approved: issuer authority >= required approver. No approval request was sent.

## Results

- 2026-12-27, variant 2: types and lint exit 0; 1,948 tests passed and 14 skipped, as on main; coverage run passed; 8 added packages and 17 pnpm entries match the npm registry; frozen install passes the policies without a trust exception for semver, which is removed; pnpm audit has no high or critical finding, 4 moderate ones left (glob, minimatch, through jest). The audit result, a passing install and a passing type check were known before the pass values were written.
