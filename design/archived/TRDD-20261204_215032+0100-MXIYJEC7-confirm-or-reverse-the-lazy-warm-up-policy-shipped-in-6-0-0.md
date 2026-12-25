---
trdd-id: MXIYJEC7
title: Confirm or reverse the lazy warm-up policy shipped in 6.0.0
column: cancelled
status: archived
created: 2026-12-04T21:50:32+0100
updated: 2026-12-25T07:16:54+0100
current-owner: main-agent@apple-docs-mcp
created-by: main-agent@apple-docs-mcp
task-type: docs
min-approval-requirement: none
assignee: main-agent@apple-docs-mcp
mandate: true
mandated-by: none
approved: true
approval-judge: main-agent@apple-docs-mcp
approval-datetime: 2026-12-04T21:50:32+0100
---

# Confirm or reverse the lazy warm-up policy shipped in 6.0.0

## Why this card exists

TRDD-ENI8BEI9 shipped lazy warm-up: no network at startup, the Apple cache warm-up and its 30-minute refresh start on the first Apple tool call. That card is archived as complete, and its criterion 3 was worded 'the warm-up policy the user chooses'. No user message chose the policy: it was picked by the agent under the /go-on-yourself standing authority, which is recorded in the archived card.

An archived card is terminal and immutable, so the correction lives here (TRDD rule 12: new work is a new TRDD).

## Decision needed (user)

- A. Keep lazy warm-up (what 6.0.0 ships): no traffic for Claude-Code-docs-only users; the first Apple tool call pays a small background cost.
- B. Warm up at startup, and only fix the bugs (never-hit cache key, duplicate downloads): every session start hits developer.apple.com, including for users who never call an Apple tool.
- C. An opt-in switch: env var, default off.

## If B or C is chosen

src/tools/handlers.ts::startLazyWarmUp is the single call site; moving the warm-up back to src/index.ts::run() restores the predecessor shape. The cache-key and duplicate-download fixes from ENI8BEI9 stay correct either way and must not be reverted.

## Acceptance criteria

- [ ] the user's choice is recorded verbatim on this card
- [ ] the code matches the choice and the 4 READMEs are updated in the same commit
- [ ] if the choice changes when traffic starts, a live session start is checked once before closing

## Approval log

- 2026-12-04T21:50:32+0100 — MANDATE issued by main-agent@apple-docs-mcp (min-approval-requirement: none). Pre-approved: issuer authority >= required approver. No approval request was sent.
- 2026-12-25T07:16:54+0100 — CANCELLED by main-agent@apple-docs-mcp. moot: the warm-up code was deleted (c8ba4c7), no policy is left to choose; checked 2026-12-25, 0 references.
