---
trdd-id: R62UZLLT
title: Replace the 9 fake test keys with a non-secret-named shared constant
column: proposal
status: proposed
created: 2026-12-04T03:33:36+0100
updated: 2026-12-04T03:33:36+0100
current-owner: main-agent@apple-docs-mcp
created-by: main-agent@apple-docs-mcp
task-type: refactor
min-approval-requirement: user
approved: false
---

# Replace the 9 fake test keys with a non-secret-named shared constant

User decision pending (asked 2026-12-03).
Today 9 fake provider-key literals in 6 test files carry '// ubs:ignore -- fake test fixture, not a real secret': cc-docs-pass2:36, cc-docs-recall:32, changelog-filters:22, changelog-search-extended-assemble:21, changelog-search-extended:23, jev-select:15/432/434/435 (paths under tests/).
Proposal: one shared test constant whose name and value do not look like a secret, imported by the 6 files, so the 9 ubs:ignore marks can go and the secret scanners stay strict.
Risk: low, test-only; run each of the 6 test files after the change.
Why ask: the marks were added on purpose during the 6.0.0 publish; replacing them changes 6 files the user has not asked to touch.

## Approval log
