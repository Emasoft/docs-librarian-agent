---
trdd-id: A3YGP6I1
title: Type-check the test files and gate it in CI
column: dev
status: tasked
created: 2026-10-02T20:16:14+0200
updated: 2026-10-21T03:21:13+0200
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

## ⏵ STATE — READ THIS FIRST ON RESUME (authoritative; supersedes the body) — 2026-10-21

- UNBLOCKED 2026-10-21. The card's blocker premise was STALE: fastedit 0.5.0 has `--replace-literal` and `--insert-after` with a literal line anchor, which edits a single line inside a 300-1300 line test file in 0 tokens, instantly, with no symbol lookup. VERIFIED by execution on a copy of tests/tools/wwdc/wwdc-handlers.test.ts (1327 lines) — both forms applied and the result verified with `fastedit diff`.
- ROOT CAUSE ESTABLISHED 2026-10-21 (was a hypothesis; now measured). The project has BOTH `@types/jest@30.0.0` (GLOBAL `jest` namespace) and `@jest/globals@30.5.2` (IMPORTED `jest` binding), and the two define `Mock` with different type parameters. `@jest/globals` `jest.fn()` with NO argument returns `Mock<UnknownFunction>`; its `mockResolvedValue(value: ResolveType<T>)` then takes `ResolveType<UnknownFunction>` = **`never`**. Hence 'not assignable to parameter of type never' at every bare `jest.fn()` in a file that imports `jest` from `@jest/globals`. The GLOBAL `@types/jest` `jest.fn()` returns `Mock<any>` and accepts anything, so files that do NOT import it never fail. VERIFIED by a 4-variant probe: with-import `jest.Mock`/`jest.Mock<any>` BOTH error; `jest.Mock<typeof X>` and the no-import variant both pass. NOTE: the earlier review's proposed direction (that importing `@jest/globals` fixes it) is BACKWARDS — the file that imports it is the broken one.
- FIX FORMS (both verified to compile clean): (1) a mock of a known function -> `const m = fn as jest.MockedFunction<typeof fn>`; (2) a mock of unknown type -> `jest.fn<(...args: any[]) => Promise<any>>()`. Form (1) additionally makes TypeScript check mock payloads against the real return type, which UNMASKS genuine test-data bugs the loose typing had hidden.
- MEASURED PROGRESS 2026-10-21. Baseline with the card's tsconfig (types jest+node, moduleResolution Bundler): 216 errors (TS2345 153, TS2339 46, TS2322 10, TS6133 6, TS7006 1). After committing f38ce47 (4 lines casting the wwdc data-source mocks to `jest.MockedFunction`): 195 errors (TS2345 157, TS2339 21, TS2322 10, TS6133 6, TS2741 1). The 21-error drop is the TS2339 class in that file; the TS2345 count ROSE by 4 because the corrected typing surfaces real shape mismatches in the mock data (a video entry missing `url`) that the `never`-typed mocks had accepted silently. That is the card working, not a regression.
- RECONCILED the 198 baseline: the 2026-10-02 report's 198 was measured with a DIFFERENT config (`tsconfig.test.json` with `types: [jest, node]` and no `typeRoots` override). Re-running the card's own draft config against the CURRENT tree gives 216 — the tree gained 18 errors' worth of new test files since 2026-10-02, not 18 new defects. The 190-vs-198 difference in that report is the same config drift, in the other direction.
- IN PROGRESS 2026-10-21: a worker is fixing the remaining 195 (no `@ts-ignore`, no weakened assertions, no source edits). Then: extend package.json typecheck to also run tsconfig.test.json (types jest, node); CI already runs `pnpm run typecheck` (ci.yml line 68), so no workflow edit is needed.

## Notes and lessons learned

- tsc --noEmit on tsconfig.json does not see tests, so test type errors accumulate silently.
- DO NOT trust a '0 errors' typecheck result until you have confirmed the config's include actually covers the files you think it does. A probe tsconfig that included `docs_dev/probe2/**/*` instead of `tests/**/*` reported 0 errors over a broken tree — the errors were simply not in the file set. VERIFY with `tsc --listFiles` and count the files under the target directory.
- DO NOT read a type error count as a verdict on the code without reading the error TEXT. 'not assignable to parameter of type never' is a TYPE-DEFINITION conflict between two installed jest typings, not a broken test.
- A type fix that REDUCES the total error count is not automatically correct: casting mocks properly can RAISE the count in a class while lowering another, because the corrected typing surfaces real test-data bugs the loose typing had masked. Judge the fix by the errors it eliminates and the defects it exposes, not by the net total.
- The project installs BOTH `@types/jest` (global namespace) and `@jest/globals` (imported binding) with incompatible `Mock` parameter orders. Any test file importing `jest` from '@jest/globals' and using the bare namespace gets `Mock<UnknownFunction>` semantics; any file that does not import it gets the global `Mock<any>` semantics. This is a project-wide footgun, not a per-file mistake.

## Approval log

- 2026-10-02T20:16:14+0200 — MANDATE issued by main-agent@apple-docs-mcp (min-approval-requirement: none). Pre-approved: issuer authority >= required approver. No approval request was sent.
- 2026-10-21T03:21:13+0200 — column → dev by main-agent@apple-docs-mcp. Blocker premise stale: fastedit 0.5.0 anchored edits verified working; root cause established by measurement; fix under way
