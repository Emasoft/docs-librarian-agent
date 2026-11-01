---
trdd-id: PJOD8HQR
title: Accept config paths beginning with dashes in the typecheck gate options
column: cancelled
status: archived
created: 2026-10-21T19:43:18+0200
updated: 2026-11-01T03:38:23+0100
current-owner: main-agent@apple-docs-mcp
created-by: main-agent@apple-docs-mcp
task-type: bugfix
min-approval-requirement: none
assignee: main-agent@apple-docs-mcp
mandate: true
mandated-by: none
approved: true
approval-judge: main-agent@apple-docs-mcp
approval-datetime: 2026-10-21T19:43:18+0200
---

# Accept config paths beginning with dashes in the typecheck gate options

## ⏵ STATE — READ THIS FIRST ON RESUME (authoritative; supersedes the body) — 2026-10-21
STATE=Queued 2026-10-21 (user asked "fix" in the prior session; work paused when the user redirected to the cc-docs-search skill, TRDD-WXJTXCAY). NO code changed. The bug itself is UNVERIFIED on the current checkout: prior measurement attempts ran in isolated worktrees and covered only part of the case matrix.
INTENT=HYPOTHESIS, NOT CONFIRMED BY THE USER: the prior session read the user's one word "fix" as "let --tsconfig/--tsconfig-test accept a legitimate config path beginning with --, without consuming a supported option token as the value". An equally valid fix is the opposite (keep rejecting --prefixed values; the ./--x escape already exists). The user must confirm which, before any code.
BLOCKING QUESTIONS (for the user, before pulling this card)=(a) was "fix" about this parser at all? (b) does any caller (CI workflow, package.json script, docs) ever pass a config path beginning with --? If no caller does, the likely outcome is wontfix. (c) scripts/typecheck.mjs is also the file TRDD-A3YGP6I1 changes: do not edit it while A3YGP6I1 is in a WORK column.
NEXT ACTION=(1) Measure on the canonical checkout (no worktree): the 10-case missing-value matrix (each option at end of args; each option followed by each supported option, bare and inline), standalone empty-inline (`--tsconfig=`), empty-inline in value position, ordinary inline (`--tsconfig=tsconfig.json`), `./`-escaped leading-dash paths, and an unsupported `--unknown` token in value position; record exit status and diagnostic per case. (2) Decide and write down the expected behaviour for UNSUPPORTED `--…` tokens BEFORE coding (an adversarial review warned that reinterpreting them as paths turns a clear typo error into a misleading config/TypeScript error). (3) Only then a narrow parser change plus discriminating regression tests; a custom-config test must assert a TypeScript diagnostic attributable to THAT config, since exit status alone cannot tell the requested config from the default.
NO-GO=The spawnSync error-handling work (TRDD-A3YGP6I1) is out of scope.
STATE=CANCELLED 2026-11-01 (D-CANCEL in the Approval log). The NEXT ACTION and BLOCKING QUESTIONS above are superseded. The one real gap moved to TRDD-L2VCKBUH.

## Relevant files
- scripts/typecheck.mjs (the argument parser)
- tests/typecheck-gate.test.ts (the regression tests)

## Related
- TRDD-A3YGP6I1 is related, not a parent and not a blocker: the spawnSync error-handling work it tracks is out of scope for this card.

## Approval log

- 2026-10-21T19:43:18+0200 — MANDATE issued by main-agent@apple-docs-mcp (min-approval-requirement: none). Pre-approved: issuer authority >= required approver. No approval request was sent.
- 2026-10-21T19:53:00+0200 — column → backburner. review of dd4ccb7: the bug is unmeasured and the intended behaviour is unconfirmed; todo would invite an autonomous pull
- 2026-10-21 — NOTE: the MANDATE line above is solo-mode self-approval by the session's own Claude (no ai-maestro harness); the user has not reviewed this card's scope. Moved to backburner after an adversarial review.
- D-CANCEL (2026-11-01, orchestrator under the user's autonomy grant): wontfix. A dash-prefixed value is already a clear error since 6badd43, ./--name is the escape, and no caller passes such a path. The one real gap, an empty inline value, moves to TRDD-L2VCKBUH.
- 2026-11-01T03:38:23+0100 — CANCELLED by main-agent@apple-docs-mcp. D-CANCEL (2026-11-01, orchestrator under the user's autonomy grant): wontfix. A dash-prefixed value is already a clear error since 6badd43, ./--name is the escape, and no caller passes such a path. The one real gap, an empty inline value, moves to TRDD-L2VCKBUH..
