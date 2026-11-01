---
trdd-id: 3MEZ7S9S
title: Cancel in-flight Jev requests on caller abort or deadline
column: complete
status: archived
created: 2026-10-23T14:54:08+0200
updated: 2026-11-01T03:51:26+0100
current-owner: main-agent@apple-docs-mcp
created-by: main-agent@apple-docs-mcp
task-type: bugfix
min-approval-requirement: none
assignee: main-agent@apple-docs-mcp
mandate: true
mandated-by: none
approved: true
approval-judge: main-agent@apple-docs-mcp
approval-datetime: 2026-10-23T14:54:08+0200
---

# Cancel in-flight Jev requests on caller abort or deadline

src/utils/jev-select.ts gives each attempt only AbortSignal.timeout (~line 222) and checks opts.signal only between batches (~line 327), so a Jev request already in flight keeps running and is billed after a caller abort or the search deadline. Its result is discarded and no later stage starts (proven by search-handler.test.ts handler-deadline-no-leak). Fix: combine opts.signal into each attempt signal with AbortSignal.any. Discovered during TRDD-WXJTXCAY increment 8c (a415721).

## Approval log

- 2026-10-23T14:54:08+0200 — MANDATE issued by main-agent@apple-docs-mcp (min-approval-requirement: none). Pre-approved: issuer authority >= required approver. No approval request was sent.
- 2026-11-01T03:51:26+0100 — COMPLETE by main-agent@apple-docs-mcp. all acceptance boxes ticked with test evidence.

## Done when

Done when: a test aborts the caller signal while a Jev request is pending and asserts that request's init.signal is aborted (the current suite cannot assert this).
Trap: once the caller signal is combined in, jev-select's retry and error classification must rethrow the caller's or deadline's reason, never wrap it as a provider failure or retry it (same bug class as the page-fetch abort wrapping fixed in TRDD-WXJTXCAY 8c, a415721).
Implemented 2026-11-01: src/utils/jev-select.ts postBatch takes opts.signal; per attempt AbortSignal.any([timeout, caller]); catch rethrows the caller's reason via throwIfAborted (no retry, no provider wrapping); retry sleep ends on abort (sleepUnlessAborted). Tests in tests/utils/jev-select.test.ts: in-flight signals all aborted + rejects with reason + no retry; sleep abort; per-attempt timeout without caller signal. Mutation (timeout-only signal) turned the in-flight test red, restored. Checks green: typecheck, eslint (0 errors; 3 pre-existing warnings), build, jest on 8 jev-importing suites (271 passed, 1 skipped).

## Behaviour change

A selection whose last batches finish after the deadline now fails with the deadline reason (the caller's abort reason reaches every in-flight request) instead of succeeding late; a non-Error abort reason is wrapped in an AppError (TIMEOUT for a timeout or deadline text, else UNKNOWN), an Error or DOMException passes through unchanged. Facts checked 2026-11-01: cc-docs has ONE whole-tool deadline, WIDE_RECALL_CONFIG.DEADLINE_MS = 120000 ms (cc-docs-handlers.ts runUnderDeadline), shared by the index fetch, pass 1, page fetch and pass 2; there is no separate pass-1 or pass-2 budget. One Jev batch is bounded by ATTEMPT_TIMEOUT_MS 10000 and BATCH_DEADLINE_MS 15000, so 120000 is not shorter than one full attempt. Worst case arithmetic only (not measured): 1024 candidates = 64 batches = 4 waves of 16, up to 4 x 15000 = 60000 ms per scoring pass if every batch uses its full deadline, so two worst-case passes plus fetches can reach the 120000 ms ceiling. Budgets unchanged.

## Acceptance

- [x] A test aborts the caller signal while a Jev request is pending and asserts that request's init.signal is aborted (tests/utils/jev-select.test.ts:76, 'aborts every in-flight request when the caller signal aborts')
- [x] The caller's or deadline's reason is rethrown, never wrapped as a provider failure or retried (tests/utils/jev-select.test.ts:76 and :104; non-Error reasons wrapped in :147)
- [x] The retry sleep ends on abort and clears its timer (tests/utils/jev-select.test.ts:104 and :168; mutation to a plain sleep turned :104 red, restored 2026-11-01)
- [x] Without a caller signal the per-attempt timeout still aborts the request (tests/utils/jev-select.test.ts:120, fake timers)
- [x] typecheck, eslint (0 errors) and jest on tests/utils/jev-select.test.ts and tests/utils/bounded-body.test.ts green (61 passed, 1 skipped)
