# Mutation evidence: shared body deadline test (TRDD-7L1FXKQU)

Date: 2026-12-04
Test: `tests/tools/get-sample-code.test.ts` — "shares one deadline across both body reads, so a starved second read times out instead of starting a fresh timeout"
Source under test: `src/tools/get-sample-code.ts` (`handleGetSampleCode`, single `bodyDeadline` shared by both reads)

## What the test does

The first body resolves from a fake timer set at `REQUEST_CONFIG.TIMEOUT - 1`, so it spends all but one
millisecond of the shared deadline; the second body is a stream that never sends a byte. One advance of the
full deadline drains the first body and then lets the remaining ~1 ms expire the second read. A positive
control (`firstBodyDrained`) is asserted first, so a TIMEOUT raised by the first read cannot satisfy the test.

## Runs

| run | source state | exit | result |
|---|---|---|---|
| baseline | committed source | 0 | 8/8 pass |
| mutation A | both reads reverted to `readJsonBodyBounded(response)` (default 60 s each) | 1 | test fails |
| mutation B | both reads kept, each given `REQUEST_CONFIG.TIMEOUT` | 1 | test fails |

Mutation B is the case an earlier version of this test could not catch: it pinned a call count of `Date.now`
rather than the sharing of the deadline. Both mutation runs fail on the outcome assertion, with the positive
control passing first, so the failure is the second read's timeout, not the first read's.

Raw logs (gitignored, machine-local): `reports_dev/tests/mutation-{baseline,a-default-timeout,b-per-read-full-timeout}.log`.

## Type and lint

- `npx tsc --noEmit` → exit 0
- `npx eslint tests/tools/get-sample-code.test.ts --quiet` → exit 0

## Not covered

The `firstBody`/`secondBody` doubles carry only `ok` and `body`; the handler's non-`ok` branch and its
`response.json()` fallback are exercised by the neighbouring tests in the same file, not by this one.
