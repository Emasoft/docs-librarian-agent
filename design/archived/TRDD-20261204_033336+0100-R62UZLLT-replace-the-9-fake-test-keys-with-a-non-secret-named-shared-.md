---
trdd-id: R62UZLLT
title: Replace the 9 fake test keys with a non-secret-named shared constant
column: complete
status: archived
created: 2026-12-04T03:33:36+0100
updated: 2026-12-25T16:02:36+0100
current-owner: main-agent@apple-docs-mcp
created-by: main-agent@apple-docs-mcp
task-type: refactor
min-approval-requirement: user
approved: true
approval-judge: user
approval-datetime: 2026-12-25T16:02:30+0100
---

# Replace the 9 fake test keys with a non-secret-named shared constant

User decision pending (asked 2026-12-03).
Today 9 fake provider-key literals in 6 test files carry '// ubs:ignore -- fake test fixture, not a real secret': cc-docs-pass2:36, cc-docs-recall:32, changelog-filters:22, changelog-search-extended-assemble:21, changelog-search-extended:23, jev-select:15/432/434/435 (paths under tests/).
Proposal: one shared test constant whose name and value do not look like a secret, imported by the 6 files, so the 9 ubs:ignore marks can go and the secret scanners stay strict.
Risk: low, test-only; run each of the 6 test files after the change.
Why ask: the marks were added on purpose during the 6.0.0 publish; replacing them changes 6 files the user has not asked to touch.

## Approval log
- 2026-12-25 approved under the owner's words of that day: complete all tasks/trdd/issues. fix all.
- 2026-12-25T16:02:30+0100 — APPROVED by user (min-approval-requirement: user). owner 2026-12-25: complete all tasks/trdd/issues. fix all..
- 2026-12-25T16:02:36+0100 — COMPLETE by main-agent@apple-docs-mcp. shared test environment, marks removed.

## Acceptance criteria

- [x] The test files share tests/helpers/jev-env.ts, and the exemption marks on fake key lines are gone
- [x] The changed test files pass and the commit scan accepts them without marks
