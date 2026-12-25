---
trdd-id: EY76IXU3
title: Restore mock payload type precision in the test files
column: complete
status: archived
created: 2026-10-23T23:54:45+0200
updated: 2026-12-25T15:13:50+0100
current-owner: main-agent@apple-docs-mcp
created-by: main-agent@apple-docs-mcp
task-type: refactor
min-approval-requirement: none
assignee: main-agent@apple-docs-mcp
mandate: true
mandated-by: none
approved: true
approval-judge: main-agent@apple-docs-mcp
approval-datetime: 2026-10-23T23:54:45+0200
---

# Restore mock payload type precision in the test files

## ⏵ STATE — READ THIS FIRST ON RESUME (authoritative; supersedes the body) — 2026-10-23

- Backburner follow-up derived from TRDD-A3YGP6I1 (depth-1; A3YGP6I1 is complete in its own scope). Nothing started. NEXT ACTION when promoted: re-run the measuring commands below, pick the load-bearing bare `jest.fn()` sites, convert them.

## The debt

TRDD-A3YGP6I1 made the test files type-check by deleting the name `jest` from 19 `@jest/globals` imports, so those files use the global `@types/jest` `jest.fn()`, which returns `Mock<any>` and accepts any payload. Payloads passed to `mockResolvedValue` and similar are therefore no longer checked against the real return types. Measure it (re-run, do not trust old counts; run from the project root):

- `grep -ro 'jest\.fn(' tests/ | wc -l` (bare sites)
- `grep -ro 'jest\.fn<' tests/ | wc -l` (typed)
- `grep -ro 'jest\.MockedFunction<' tests/ | wc -l`
- `grep -ro 'jest\.Mocked<\|jest\.MockedClass<\|jest\.SpiedFunction<' tests/ | wc -l`
- `grep -ro 'as any' tests/ | wc -l`
- `grep -ro 'as unknown as' tests/ | wc -l`

## The cheap path

See TRDD-A3YGP6I1, bullet THE ALTERNATIVE ROUTE: convert the load-bearing bare `jest.fn()` sites to `jest.MockedFunction<typeof realFn>` or `jest.fn<(...args: A) => R>()`, site by site, without touching typings. Do NOT drop `@types/jest` or re-import `jest` from `@jest/globals`: that re-introduces the `never` payload type at every bare site. fastedit anchored edits need a unique anchor line; expect refusals on near-identical lines and pick a more specific anchor.

## Optional src widening

`formatSearchResultsResponse` in src/tools/search-parser.ts declares its return type `{ content: Array<{ type: string; text: string }> }` with no `isError`. Widening it to `{ content: Array<{ type: string; text: string }>; isError?: boolean }` matches what it returns and the MCP SDK `CallToolResult`; the worker measured it compiles clean with zero ripple. It was prepared but NOT applied because the 2026-10-21 worker brief forbade src edits, so the test side used a `toolIsError` helper in tests/helpers/test-helpers.ts instead. Applying the widening (ideally with an explicit `Promise<CallToolResult>` on `searchAppleDocs`, src/index.ts) lets the `toolIsError` helper be removed.

## Done when

- The bare `jest.fn()` sites whose payloads matter are typed so TypeScript checks payloads against the real return types.
- `pnpm run typecheck` (both tsconfigs), eslint and jest are all green.

## Approval log

- 2026-10-23T23:54:45+0200 — MANDATE issued by main-agent@apple-docs-mcp (min-approval-requirement: none). Pre-approved: issuer authority >= required approver. No approval request was sent.
- 2026-12-25T15:13:50+0100 — COMPLETE by main-agent@apple-docs-mcp. payload mocks typed.

## Acceptance criteria

- [x] 2026-12-25: the mocks that carry a payload are typed against the real functions (typed sites 15 to 71); what stays unchecked, and why, is in reports/sonnet-worker/20261225_144508+0100-typed-mocks.md
- [x] Typing found a vacuous WWDC test (its flags made the classic search skip every video); it now uses true flags
- [x] typecheck, eslint and the changed test files pass
