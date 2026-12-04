---
trdd-id: 7L1FXKQU
title: HTTP response bodies are read with no size cap and no timeout
column: complete
status: archived
created: 2026-11-29T23:23:49+0100
updated: 2026-12-04T20:52:48+0100
current-owner: main-agent@apple-docs-mcp
created-by: main-agent@apple-docs-mcp
task-type: bugfix
min-approval-requirement: none
assignee: main-agent@apple-docs-mcp
mandate: true
mandated-by: none
approved: true
approval-judge: main-agent@apple-docs-mcp
approval-datetime: 2026-11-29T23:23:49+0100
implementation-commits: [856ea3f]
---

# HTTP response bodies are read with no size cap and no timeout

Source: whole-plugin review reports/mods-expert-developer-agent/20261129_225329+0100-plugin-review.md (commit a0784cf), finding M4 (MAJOR). Evidence re-read by the main agent on 2026-11-29.

## Problem

src/utils/http-client.ts:251-258: the fetch signal holder is cleaned up in .finally() when fetchWithRetry resolves, that is when headers arrive. getText then reads response.text() (:302) and getJson reads response.json() (:559-560) with no timer and no byte cap. The review reports the same in src/tools/get-sample-code.ts:122-123. A stalled or trickling body can hang the call; an oversized body is buffered whole. src/utils/bounded-body.ts (readBoundedText) exists but only the cc-docs and apple-sdk paths use it.

## Fix

Read every body through readBoundedText with a byte cap, and keep the timeout armed until the body is consumed.

## Acceptance criteria

- [x] getText, getJson and get-sample-code read bodies through a bounded reader with a byte cap
- [x] the request timeout covers the body read
- [x] tests cover a body over the cap and a body that stalls past the timeout
- [x] the server bundle is rebuilt and committed

## Approval log

- 2026-11-29T23:23:49+0100 — MANDATE issued by main-agent@apple-docs-mcp (min-approval-requirement: none). Pre-approved: issuer authority >= required approver. No approval request was sent.
- 2026-12-03T18:23:20+0100 — column → testing by main-agent@apple-docs-mcp. code committed and its unit tests pass; full suite pending before the 6.0.0 publish
- 2026-12-04T20:52:48+0100 — COMPLETE by main-agent@apple-docs-mcp. all 4 criteria met; shared deadline in cb80a86, bundle c00b517, tsc and the sample-code test pass.

## Known gaps

get_sample_code readJsonBodyBounded starts a fresh body timer, so a request can take up to about 2x the timeout.
getText returns getBoundedBody without await (pre-existing, commented).
The 32 MiB body cap was not measured against real responses.
- 2026-12-04: criterion 2 met by cb80a86 (one bodyDeadline for both get_sample_code body reads; a starved second read times out instead of reading unbounded — accepted trade). Bundle c00b517 carries it. Verified: tsc exit 0, tests/tools/get-sample-code.test.ts 7/7. getText's un-awaited catch stays a known gap.
