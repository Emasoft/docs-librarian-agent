---
trdd-id: A3YGP6I1
title: Type-check the test files and gate it in CI
column: blocked
status: tasked
created: 2026-10-02T20:16:14+0200
updated: 2026-10-02T20:18:40+0200
current-owner: main-agent@apple-docs-mcp
created-by: main-agent@apple-docs-mcp
task-type: infra
min-approval-requirement: none
assignee: main-agent@apple-docs-mcp
mandate: true
mandated-by: none
approved: true
approval-judge: main-agent@apple-docs-mcp
approval-datetime: 2026-10-02T20:16:14+0200
---

# Type-check the test files and gate it in CI

## ⏵ STATE — READ THIS FIRST ON RESUME (authoritative; supersedes the body) — 2026-10-02

- BLOCKED: about 190 type errors in tests/ (198 under the draft tsconfig.test.json, kept untracked at docs_dev/tsconfig.test.json.draft (gitignored scratch; move it back to the repo root as tsconfig.test.json when unblocked)). fastedit, the only allowed edit tool, cannot target the anonymous it/jest.mock callbacks in 300-1300 line test files (it edits named symbols, or whole files up to 150 lines). Worker report: reports/workers/20261002_200053+0200-test-typecheck.md (local).
- Unblock by: a fastedit capability for anchored edits in large files (issue to file at Emasoft/fastedit with a reproducer), or the user allowing another edit tool for this task.
- Plan once unblocked: fix the errors without any/ts-ignore and without weakening assertions; extend package.json typecheck to also run tsconfig.test.json (types jest, node); CI already runs pnpm run typecheck (ci.yml line 68), so no workflow edit.

## Notes and lessons learned

- tsc --noEmit on tsconfig.json does not see tests, so test type errors accumulate silently.

## Approval log

- 2026-10-02T20:16:14+0200 — MANDATE issued by main-agent@apple-docs-mcp (min-approval-requirement: none). Pre-approved: issuer authority >= required approver. No approval request was sent.
