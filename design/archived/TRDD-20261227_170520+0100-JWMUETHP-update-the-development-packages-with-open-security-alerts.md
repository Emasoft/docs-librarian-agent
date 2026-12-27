---
trdd-id: JWMUETHP
title: Update the development packages with open security alerts
column: complete
status: archived
created: 2026-12-27T17:05:20+0100
updated: 2026-12-27T21:10:12+0100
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
- 2026-12-27T21:10:12+0100 — COMPLETE by main-agent@apple-docs-mcp. both variants checked; the pull request that carries this card also carries variant 3.

## Results

- 2026-12-27, variant 2: types and lint exit 0; 1,948 tests passed and 14 skipped, as on main; coverage run passed; 8 added packages and 17 pnpm entries match the npm registry; frozen install passes the policies without a trust exception for semver, which is removed; pnpm audit has no high or critical finding, 4 moderate ones left (glob, minimatch, through jest). The audit result, a passing install and a passing type check were known before the pass values were written.
- 2026-12-27, variant 3 (glob 14 for parents asking 10 to 13, minimatch 11 for parents asking 7 to 10): used, because it met every pass value. Types and lint exit 0; 1,948 passed and 14 skipped; the coverage run covers the same 94 files and 8,378 of 9,469 lines as variant 2, and 5,023 instead of 5,024 of 6,474 branches; the 2 added packages match the registry; pnpm audit reports no known vulnerabilities. The change notes of glob 11 to 14 and minimatch 10 and 11 were read: jest and test-exclude use only glob, glob.sync and minimatch, which are unchanged there. Upkeep: remove the two overrides when jest asks for these versions. The limits on the overrides were added after the test run; CI runs the final state.

## Acceptance criteria

- [x] variant 2 merged in pull request 36: all high and critical findings closed, 3 moderate GitHub alerts left
- [x] variant 3 meets the pass values on this machine
