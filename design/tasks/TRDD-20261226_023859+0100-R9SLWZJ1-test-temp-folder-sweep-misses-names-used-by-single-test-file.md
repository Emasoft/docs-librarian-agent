---
trdd-id: R9SLWZJ1
title: Test temp folder sweep misses names used by single test files (GitHub issue 26)
column: dev
status: tasked
created: 2026-12-26T02:38:59+0100
updated: 2026-12-26T02:38:59+0100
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
---

# Test temp folder sweep misses names used by single test files (GitHub issue 26)

Follow-up of TRDD-09IQYO4G, which is archived. Since b1f65b3 every temp folder of a run goes inside the run parent folder, so new runs leave one known folder at most. Three points were left open. (1) The sweep in tests/global-setup.ts did not know the names that single test files used before b1f65b3 (for example docs-librarian-cli-), so a folder left by an older killed run is never removed. (2) The watch-mode branch of tests/global-teardown.ts, which puts TMPDIR back, has no test. (3) The comment on GitHub issue 26 says about twenty files (counted 2026-12-26: 17) and does not say that the two-hour age in the check was simulated with touch.

## Approval log

- 2026-12-26T02:38:59+0100 — MANDATE issued by main-agent@apple-docs-mcp (min-approval-requirement: none). Pre-approved: issuer authority >= required approver. No approval request was sent.
