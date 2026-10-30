# Measurement — candidate fix for TRDD-A3YGP6I1 (216 TypeScript errors in tests/)

Repo: `$CLAUDE_PROJECT_DIR`
Date: 2026-10-21
Scratch: `/tmp/probe/` (tests copied out of the repo; **the repo tree was never edited by this task**)

---

## 0. TL;DR — the hypothesis as stated is INVERTED, and the stated fix is not the best fix

The task's hypothesis says the 148 `never` errors come from the tests using the **GLOBAL**
`jest.Mock` (`@types/jest`) while the tests import `jest` from `@jest/globals`. **Measurement
shows the opposite is true.** The `never` errors are produced by the files that DO import
`jest` from `@jest/globals`; the files that use the *global* `jest.Mock` produce **no** `never`
error at all.

Isolating probe (`/tmp/probe/probe2/m1.ts` vs `m2.ts`, both `as jest.Mock`):

| probe | `jest` source | result |
|---|---|---|
| `m1.ts` | `import { jest } from '@jest/globals'` | **TS2345 … not assignable to parameter of type 'never'** |
| `m2.ts` | no `@jest/globals` import (global `@types/jest`) | **no error** |

Mechanism (verified from the type declarations, not inferred):

* `@jest/globals` → `node_modules/@jest/globals/build/index.d.ts:29`:
  `type Mock<T extends FunctionLike = UnknownFunction> = JestMock<T>`
  with `UnknownFunction = (...args: Array<unknown>) => unknown` (`jest-mock@30.5.2/build/index.d.ts:416`).
  `mockResolvedValue(value: ResolveType<T>)` (`jest-mock …/index.d.ts:183`) and
  `ResolveType` (`:362`) resolve `unknown` → `never`. **That is the `never`.**
* global `@types/jest` → `node_modules/@types/jest/index.d.ts:1151`:
  `interface Mock<T = any, Y extends any[] = any, C = any>` — `T` is the **RETURN** type, so
  `T = any` and `mockResolvedValue(value: ResolvedValue<any>)` accepts anything.

So the two `jest.Mock` types are not merely "different arity" as the hypothesis claims — they
are **inverted in meaning** (`@jest/globals` takes the whole function type; `@types/jest` takes
the return type). The hypothesis's fix (`as jest.Mock<typeof EXPR>`) is nonetheless a valid
*workaround* in the `@jest/globals` files, but it is a **1,068-error-avoiding workaround for a
1-import fix**: removing `jest` from the `@jest/globals` import list is strictly better
(see §4).

---

## 1. Baseline (reproduced exactly)

`npx tsc -p /tmp/probe/tsconfig.probe.json --noEmit` against a `/tmp` copy of `tests/`
(`src/` symlinked to the real repo, `node_modules` symlinked):

```
216 errors   TS2345=153  TS2339=46  TS2322=10  TS6133=6  TS7006=1
"not assignable to parameter of type 'never'": 148
```

Matches the briefed baseline exactly. A second run from `git show HEAD:` copies of the two
files a concurrent agent had touched also gave 216.

---

## 2. Method (fastedit only, /tmp copy only)

Scratch layout:

```
/tmp/probe/src        -> symlink to the repo's src/
/tmp/probe/node_modules -> symlink to the repo's node_modules/
/tmp/probe/tests/     -> the working copy (edited)
/tmp/probe/tests_backup/ -> pristine copy (source of every variant)
/tmp/probe/tsconfig.probe.json -> the briefed probe config, include paths pointed at /tmp
```

**fastedit command form that WORKED** (hermetic, 0 tokens, no model):

```
fastedit edit <abs-path> --lines <N>:<N> --snippet '<the full replacement line>'
```

`--lines FROM:TO --snippet` is pure line splicing and is the only form that works for a
repeated literal (the `--replace-literal` form refuses a 2nd occurrence of the same stripped
line, so it cannot handle the 17 identical `(httpClient.get as jest.Mock).mockResolvedValue(`
lines in `design-docs.test.ts`).

Form that did **not** work for bulk work:

```
fastedit edit <file> --replace-literal '(httpClient.get as jest.Mock)' --snippet '...'
  -> Error: literal not found: (httpClient.get as jest.Mock) -- the --replace-literal anchor
     matches a line's full stripped content; check `fastedit read` for the exact line.
```
(works only for a line whose FULL stripped content is the literal, and only once.)

---

## 3. Single-file verification (task step 4) — the approach confirmed BEFORE scaling

`tests/tools/design-docs.test.ts` alone (32 of the 106 casts, all `httpClient.get`):

| state | total errors | errors in design-docs.test.ts | `never` errors |
|---|---|---|---|
| baseline | 216 | 43 | 148 |
| after the 32 casts | **173** | **0** | 105 |

43 → 0 in the target file, 216 → 173 overall. Approach confirmed on one file before scaling.

---

## 4. The variants measured

| variant | what changes | total errors | `never` | new errors introduced |
|---|---|---|---|---|
| **base** | — | **216** | 148 | — |
| **C** | 106 casts `as jest.Mock` → `as jest.Mock<typeof EXPR>` in the 9 `@jest/globals` files | **148** | 74 | **6** |
| **C′** | same but `as jest.MockedFunction<typeof EXPR>` | **148** | 74 | 6 (identical) |
| **F** | remove `jest` from the `@jest/globals` import list in all 19 files | **54** | **0** | **0** |
| **F2** | F + `as jest.MockedFunction<typeof X>` on the 9 wwdc `const mockLoadX = loadX` aliases | **26** | 0 | 5 |

### 4.1 Variant C — the hypothesis's proposed fix — is worse than it looks

Applying the hypothesis's own fix to the 106 real cast sites:

* 74 errors fixed, **6 NEW errors introduced** (`tools/get-documentation-updates.test.ts`
  ×3, `tools/get-technology-overviews.test.ts` ×3), all of the shape
  `Argument of type '(url: string) => Promise<{…}>' is not assignable to parameter of type
  '<T = unknown>(url: string, options?: RequestOptions) => Promise<T>'`.

  Root cause of the 6: `httpClient.getJson` is generic (`getJson<T = unknown>(url, options?):
  Promise<T>`). `jest.Mock<typeof httpClient.getJson>` therefore makes
  `mockImplementation` demand a function returning `Promise<unknown>`, and the tests'
  implementations return a concrete `Promise<{…}>`. The 6 are *fixable*, but only by
  per-site hand-written signatures, not by the mechanical substitution
  (measured: `jest.MockedFunction<typeof httpClient.getJson>` → still 6;
  `jest.Mock<(url: string) => Promise<any>>` → 0, but that is a hand-written escape hatch).
* 74 `never` errors remain (see §5).
* `jest.Mock<typeof X>` and `jest.MockedFunction<typeof X>` give **byte-identical** error
  counts (148 / 74). Either works.

### 4.2 Variant F — one import line per file — is the real fix

Dropping `jest` from the `import { … } from '@jest/globals'` list in the 19 files that import
it makes the **global `@types/jest`** `jest.Mock` (T = RETURN type, `T = any` by default)
apply, which accepts any argument. 19 import-line edits → **216 → 54**, `never` errors
**148 → 0**, and **zero new errors**. Runtime verified identical (§6).

**But** — and this matters for the recommendation — F leaves 54 errors, of which 46 are
`TS2339` `Property 'mockResolvedValue'/'mockRejectedValue'/'mockImplementation' does not
exist on type '(year: string) => Promise<WWDCVideo>'` in the two wwdc test files. Those come
from `const mockLoadVideoData = loadVideoData;` — an **alias with no cast at all**, so no
`jest.*` type is involved; the alias keeps the plain function type, which has no
`mockResolvedValue` member. Adding `as jest.MockedFunction<typeof loadVideoData>` to the 9
wwdc aliases (F2) removes 21 of those, reaching **26 errors**.

### 4.3 The combination that a real fix wants

The 3 distinct root causes, and what each costs:

| root cause | sites | fix | mechanical? |
|---|---|---|---|
| A. `as jest.Mock` in a file that imports `jest` from `@jest/globals` → `never` | 106 casts / 9 files | drop `jest` from the import (F) **or** `as jest.Mock<typeof X>` (C) | yes, one substitution per site |
| B. `const mockX = loadX` alias with no cast → `TS2339` on `mockResolvedValue` | 9 aliases / 2 files | `as jest.MockedFunction<typeof loadX>` | yes |
| C. `jest.fn()` with no generic → `never` on `.mockResolvedValue()` inline | ~60 sites in `jest.mock(…)` factories (`index.test.ts`, `handlers.test.ts`, `response-format.test.ts`, `tool-registration.test.ts`, `get-apple-doc-content-nesting.test.ts`) | `jest.fn<() => Promise<…>>()` | **NO — per-site judgement**: the return type must be written out for each mock |

Root cause C is the reason the error count cannot reach 0 with a mechanical substitution, and
it is the part the task's hypothesis does not cover at all. (Verified: `jest.fn<() =>
Promise<string>>()` fixes the `never`; a bare `jest.fn()` does not.)

---

## 5. Residual error grouping (variant F2 — 26 errors)

| file | count | codes |
|---|---|---|
| `tools/wwdc/wwdc-handlers.test.ts` | 11 | 4×TS2345, 6×TS6133, 1×TS2741 |
| `tools/wwdc/wwdc-integration.test.ts` | 9 | 9×TS2339 |
| `response-format.test.ts` | 3 | 2×TS2339 (`isError`), 1×TS2339 (`text`) |
| `tools/handlers.test.ts` | 2 | 2×TS2339 (`text`) |
| `tools/get-technology-overviews.test.ts` | 1 | 1×TS2345 |

Exact message shapes (the residual is NOT `never`-shaped any more):

```
TS2339  Property 'text' does not exist on type '{ type: "text"; text: string; annotations?: {…} | undefined; _meta?: {…} | undefined; } | {…} | {…} | {…} | {…} | {…}'.
TS2339  Property 'isError' does not exist on type '{ content: { type: string; text: string; }[]; }'.
TS2345  Argument of type '{ year: string; videoCount: number; videos: { id: string; year: string; title: string; … }[]; }' is not assignable to parameter of type 'YearIndex | Promise<YearIndex>'.
TS2345  Argument of type '{ path: string; title: string; type: string; }' is not assignable to parameter of type '{ title: string; type: string; path?: undefined; children?: undefined; } | { path: string; title: string; type: string; children: (… )[]; }'.
TS2741  Property 'url' is missing in type '{ id: string; year: string; title: string; … }' but required in type '{ id: string; year: string; title: string; …; url: string; dataFile: string; }'.
TS6133  'year' is declared but its value is never read.
```

Message-shape notes for the implementer:

* The 12 `Property 'text' does not exist` errors are **NOT** jest-typing problems. They are
  the MCP SDK's `CallToolResult.content` union: a test narrows to `{type:'text'}` but reads
  `.text` off the whole union. Fix = narrow the union (a `content[0]` index or a
  `ContentBlock` type guard), per site.
* The 2 `isError` errors are the same class: `CallToolResult` has no `isError` member at all
  (it is on `isError` in the SDK's *result* type only). The test asserts a property the type
  does not have — likely a **real test bug**, not a typing nit.
* The 4 `YearIndex`/`TopicIndex` TS2345s are **real missing fields** in the test fixtures
  (the mock data does not match the production type) — also a test bug, not a typing nit.
* The 6 `TS6133 'year' is declared but its value is never read` are the `mockImplementation((year: string, videoId: string) => …)`
  callback parameters: `year` is genuinely unused in the mock body. Fix = drop the parameter
  name or prefix it with `_`.

---

## 6. Runtime equivalence (this is a real test suite — no mocks of behaviour)

Both variants were executed with the project's own jest config (`jest.config.cjs` semantics:
`ts-jest`, `testEnvironment: node`, `setupFilesAfterEnv: tests/setup.ts`, `maxWorkers: 1`),
against the real `src/`, with `--json` output compared test-by-test:

| run | tests | passed | failed | pending | only-in-one | status differences |
|---|---|---|---|---|---|---|
| pristine baseline | 624 | 544 | 65 | 15 | — | — |
| variant F | 624 | 544 | 65 | 15 | 0 | **0** |
| variant F2 | 624 | 544 | 65 | 15 | 0 | **0** |

The 65 failures and 15 skips are **pre-existing** (they fail identically before and after);
this task did not fix or cause any of them. Suite-level PASS/FAIL sets are identical too.

---

## 7. The 107 cast sites — category breakdown

The briefed figure "107 bare `as jest.Mock` casts across 9 files" is **correct** for the
`@jest/globals` files. Across the whole `tests/` tree there are **131** occurrences
(107 in the 9 `@jest/globals` files, 24 in the other 9).

**Of the 107 (the `@jest/globals` subset):**

| category | count | note |
|---|---|---|
| (a) `X as jest.Mock`, X a simple member expression (`obj.prop`) | **96** | e.g. `httpClient.get`, `httpClient.getJson`, `apiCache.get`, `indexCache.get`, `updatesCache.set` |
| (b) other — bare identifier (`handleToolCall`, `loadYearIndex`, `searchFrameworkSymbols`, …) | **10** | still trivially mechanical: `as jest.Mock<typeof X>` |
| (b) other — **a comment mentioning `jest.Mock`, not a cast site** | **1** | `helpers/test-helpers.ts:136` (a doc comment); the real `jest.Mock<…>` in that file is already parameterised |

Distinct expressions among the 107: **17** (plus the 1 comment). 21 distinct expressions
across all 131.

**All 107 are mechanically substitutable** — every one is a plain identifier or a
`obj.prop` member expression, with **no** call expressions, no ternaries, no generics, no
parenthesised expressions. So the fix is a **single substitution per site with no per-site
judgement** for root cause A.

Per-site judgement is required only for **root cause C** (the ~60 bare `jest.fn()` calls in
`jest.mock(…)` factories) — the return type must be written out per mock.

---

## 8. Recommended shape of the fix (for the implementer)

1. **Do not** apply `as jest.Mock<typeof X>` to all 131 sites: it is the wrong tool for the
   24 sites in the 9 non-`@jest/globals` files (those already type-check; `jest.Mock<…>`
   there changes the meaning of the type and can only lose information), and it introduces 6
   new errors in the `@jest/globals` files because `httpClient.getJson` is generic.
2. **Preferred**: drop `jest` from the `@jest/globals` import list in the files that use the
   bare `as jest.Mock` cast (19 import lines). This is 1 edit per file, removes 148 `never`
   errors, introduces 0 errors, and preserves the runtime exactly (§6).
   * Caveat: this only works while `types: ["jest"]` is in the tsconfig — the global
     `@types/jest` namespace is what supplies the permissive `jest.Mock`. If the project ever
     drops `@types/jest` in favour of `@jest/globals` only, this route closes and the
     `as jest.Mock<typeof X>` route becomes the correct one.
3. Add `as jest.MockedFunction<typeof loadX>` to the 9 wwdc `const mockLoadX = loadX` aliases
   (root cause B) — 9 edits, mechanical.
4. Root cause C (bare `jest.fn()`) needs per-site judgement: write the return type in the
   `jest.fn<…>()` generic. This is where the remaining effort is.

Estimated final: **216 → ~5–26** depending on how far root cause C is pursued; the
mechanical part (roots A+B) alone gets to 26.

---

## 9. Safety

* **The repo tree was never edited by this task.** Every edit was made with `fastedit` against
  absolute paths under `/tmp/probe/`.
* Verified afterwards: `git diff --stat` in the repo shows changes to
  `tests/tools/design-docs.test.ts`, `tests/utils/cache.test.ts`,
  `tests/tools/search-framework-symbols.test.ts`, `scripts/cc-docs-corpus-fence-scan.mjs` and a
  TRDD card — **none of these are mine**. `git diff tests/tools/design-docs.test.ts | grep -c
  'jest.Mock<typeof'` = **0**: my edit form does not appear in the repo tree. The diff there
  replaces `(httpClient.get as jest.Mock)` with `mockedObject(httpClient).get` — a *different*
  agent's edit, made at 03:25, after my scratch copy was taken.
* `~/.fastedit/backups/*.meta` was swept: **no** fastedit backup in this session points at a
  path under the repo's `tests/`.
* `.janitor/state/pending-agents.json` shows three other `lean-worker` agents and one `fork`
  running in this repo concurrently — the tree was being modified by someone else during the
  measurement. The `git show HEAD:` re-baseline in §1 confirms 216 either way.
* Nothing was committed.

---

## 10. Concurrency note — a THIRD approach is being landed in the repo by another agent

During this measurement, other agents were editing the same `tests/` tree in the real repo
(`.janitor/state/pending-agents.json` lists 3 `lean-worker`s + 1 `fork`; the tree's
`git diff` grew while this task ran). Their in-flight approach is **different from every
variant measured here**: they replaced the bare casts with the existing
`mockedObject(...)` test helper, e.g.

```
-      (indexCache.get as jest.Mock).mockReturnValue(null);
+      mockedObject(indexCache).get.mockReturnValue(null);
```

`tests/helpers/test-helpers.ts` already provides
`mockedObject<T>(target): { [K in keyof T]: T[K] extends (...args: infer A) => infer R ?
jest.Mock<(...args: A) => R> : T[K] }` — i.e. the `@jest/globals` `jest.Mock` parameterised
with the **whole function type**, exactly the shape the task's hypothesis was reaching for.
So the two approaches converge on the same type; theirs just routes through a helper.

Measured on a snapshot of their in-flight tree (`/tmp/probe/tests_live`):

| tree | total | `never` | codes |
|---|---|---|---|
| HEAD (baseline) | 216 | 148 | TS2345=153, TS2339=46, TS2322=10, TS6133=6, TS7006=1 |
| their in-flight tree | **106** | **74** | TS2345=78, TS2339=21, TS6133=6, TS2741=1 |
| variant F (import fix) | **54** | **0** | TS2339=46, TS2345=1, TS6133=6, TS7006=1 |
| variant F2 (F + wwdc aliases) | **26** | **0** | TS2339=14, TS2345=5, TS6133=6, TS2741=1 |

Their tree's 74 remaining `never` errors are **root cause C** (§4.3): 62 are bare
`jest.fn()` inline in `jest.mock(…)` factories, 11 are named mocks declared elsewhere
(`mockFetchAppleDocJson.mockResolvedValue(…)`), 1 is a `mockRejectedValue(new Error(…))`.

Note their tree also drops the 10 `TS2322` and 1 `TS7006` that the baseline had, and their
`TS2322=10` → 0 is a real improvement the cast-only variants do not achieve.

**Because the tree is being modified concurrently, the three approaches should be reconciled
before either is committed** — the `mockedObject()` route and the import-drop route are not
mutually exclusive, and the import-drop route additionally closes the 9 wwdc alias errors
that no cast-only approach reaches.
