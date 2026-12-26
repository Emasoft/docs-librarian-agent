---
trdd-id: R9SLWZJ1
title: Test temp folder sweep misses names used by single test files (GitHub issue 26)
column: complete
status: archived
created: 2026-12-26T02:38:59+0100
updated: 2026-12-26T03:05:54+0100
current-owner: main-agent@apple-docs-mcp
created-by: main-agent@apple-docs-mcp
task-type: bugfix
min-approval-requirement: none
assignee: main-agent@apple-docs-mcp
mandate: true
mandated-by: none
approved: true
approval-judge: main-agent@apple-docs-mcp
approval-datetime: 2026-12-26T02:38:59+0100
implementation-commits: [eef833a]
---

# Test temp folder sweep misses names used by single test files (GitHub issue 26)

Follow-up of TRDD-09IQYO4G, which is archived. Since b1f65b3 every temp folder of a run goes inside the run parent folder, so new runs leave one known folder at most. Three points were left open. (1) The sweep in tests/global-setup.ts did not know the names that single test files used before b1f65b3 (for example docs-librarian-cli-), so a folder left by an older killed run is never removed. (2) The watch-mode branch of tests/global-teardown.ts, which puts TMPDIR back, has no test. (3) The comment on GitHub issue 26 says about twenty files (counted 2026-12-26: 17) and does not say that the two-hour age in the check was simulated with touch.

## Approval log

- 2026-12-26T02:38:59+0100 — MANDATE issued by main-agent@apple-docs-mcp (min-approval-requirement: none). Pre-approved: issuer authority >= required approver. No approval request was sent.
- 2026-12-26T03:05:54+0100 — COMPLETE by main-agent@apple-docs-mcp. all criteria checked 2026-12-26; GitHub issue 26 itself stays open until 7.0.0 is released.

## Acceptance criteria

- [x] every old folder name that points to this project is swept, names other tools use are not: 29 aged removed, 29 fresh and 8 foreign kept (scripts_dev/i26/two-runs.ts, 2026-12-26)
- [x] the teardown is tested: breaking each of its three branches fails exactly one test
- [x] full suite after eef833a: 1,948 passed, 14 skipped, no folder with a test name left
- [x] comment 8081263232 on GitHub issue 26 corrected (17 files, age set by hand, cause most likely)
