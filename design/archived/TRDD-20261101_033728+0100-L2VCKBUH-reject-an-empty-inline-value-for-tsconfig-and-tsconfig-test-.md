---
trdd-id: L2VCKBUH
title: Reject an empty inline value for --tsconfig and --tsconfig-test in the typecheck gate
column: complete
status: archived
created: 2026-11-01T03:37:28+0100
updated: 2026-11-01T04:10:39+0100
current-owner: main-agent@apple-docs-mcp
created-by: main-agent@apple-docs-mcp
task-type: bugfix
min-approval-requirement: none
assignee: main-agent@apple-docs-mcp
mandate: true
mandated-by: none
approved: true
approval-judge: main-agent@apple-docs-mcp
approval-datetime: 2026-11-01T03:37:28+0100
implementation-commits: [50188d0, 2fc2902]
---

# Reject an empty inline value for --tsconfig and --tsconfig-test in the typecheck gate

## Approval log

- 2026-11-01T03:37:28+0100 — MANDATE issued by main-agent@apple-docs-mcp (min-approval-requirement: none). Pre-approved: issuer authority >= required approver. No approval request was sent.
- 2026-11-01T03:38:28+0100 — column → dev by main-agent@apple-docs-mcp.
- 2026-11-01T03:43:09+0100 — column → ai_review by main-agent@apple-docs-mcp.
- 2026-11-01T04:10:39+0100 — COMPLETE by main-agent@apple-docs-mcp. reviewed 2026-11-01; empty and whitespace-only values rejected with tests.

## Verified facts

Measured on 2026-11-01 against the working tree (scripts/typecheck.mjs, line numbers as of this card). Root cause: an empty inline value is not rejected, and the empty-string value falls through to the default config.
L66: const inline = eq === -1 ? undefined : arg.slice(eq + 1). For --tsconfig= the inline value is the empty string.
L70: const value = inline !== undefined ? inline : argv[i + 1]. The value is the empty string.
L72 rejects undefined and L74 rejects a value starting with two dashes. The empty string passes both checks, so nothing throws.
L84: overrides.src = value, so overrides.src is the empty string. L86 does the same for --tsconfig-test.
L104: label: overrides.src ?? tsconfig.json. The nullish operator keeps the empty string, so the header prints the empty label.
L105: args: overrides.src ? [-p, path.resolve(...)] : [--noEmit]. The empty string is falsy, so tsc runs with no -p, from the repo root, and finds the default repo tsconfig.json. This is a silent fallback. L108-L110 do the same for --tsconfig-test with the default tsconfig.test.json.
Measured: node scripts/typecheck.mjs --tsconfig= printed the header with the empty label and no diagnostics for the src target, then the default test target, which failed with the pre-existing error tests/utils/jev-select.test.ts(88,73) TS2322 (not caused by this card). Raw output: reports_dev/cheap-worker/20261101_033652+0100-pjod8hqr-before-empty-inline.txt

## Results

Jest, tests/typecheck-gate.test.ts, on the restored code: 6 of 6 passed (reports_dev/cheap-worker/20261101_034133+0100-pjod8hqr-final-jest.txt).
Mutation check: with the guard (scripts/typecheck.mjs lines 74-80) deleted, the two new tests failed on the non-zero exit assertion and the four existing tests passed (reports_dev/cheap-worker/20261101_034047+0100-pjod8hqr-mutation-jest.txt). The guard was restored with fastedit undo, confirmed by grep and by the final jest run.
ESLint on scripts/typecheck.mjs and tests/typecheck-gate.test.ts: exit 0, no output (reports_dev/cheap-worker/20261101_034153+0100-pjod8hqr-eslint.txt).
Default gate with no arguments (node scripts/typecheck.mjs): exit 0, both default configs clean (/Volumes/EmaUITEK4TBSSD/PROJECTS/apple-docs-mcp/reports_dev/cheap-worker/20261101_034222+0100-pjod8hqr-default-gate-after.txt).
Not run: the full test suite (excluded by instruction) and a standalone tsc run on the test file.

## Acceptance

- [x] An empty inline --tsconfig= value exits non-zero with "--tsconfig requires a path, not an empty value" before any typecheck runs (evidence: tests/typecheck-gate.test.ts:174; guard scripts/typecheck.mjs:74-81)
- [x] An empty inline --tsconfig-test= value is rejected the same way (evidence: tests/typecheck-gate.test.ts:185)
- [x] An empty --tsconfig value given as a separate argument is rejected the same way (evidence: tests/typecheck-gate.test.ts:196; added by 2fc2902)
- [x] A whitespace-only value is rejected, because it is not a path either (evidence: tests/typecheck-gate.test.ts:207; trim check scripts/typecheck.mjs:74; added by 2fc2902)
- [x] tests/typecheck-gate.test.ts runs green, 8 of 8 passed on 2026-11-01 (evidence: /Volumes/EmaUITEK4TBSSD/PROJECTS/apple-docs-mcp/reports_dev/cheap-worker/20261101_040818+0100-jest-typecheck-gate.txt)
