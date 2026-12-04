# Mutation evidence: HTTP client behavioural tests (TRDD-LLK9H3EW)

Date: 2026-12-04
Card: `design/tasks/TRDD-20261129_232351+0100-LLK9H3EW-http-client-has-no-behavioural-test-and-several-tests-cannot.md`
Accepts criterion 3: "each rewritten test is shown to fail when the behaviour it checks is broken".

## Method

For each area, one deliberate defect was introduced into the production source, the area's test file was run,
and the source restored from a byte-compared backup. Exit 0 means the mutation survived (the test cannot fail);
exit 1 means the test caught it.

## Results

| area | test file | mutation | exit | verdict |
|---|---|---|---|---|
| stats | `tests/utils/http-client.test.ts` | `this.stats.totalRequests++` removed | 1 | caught (2 tests) |
| response format | `tests/response-format.test.ts` | `getAppleDocContent` returns `JSON.stringify(...)` of the MCP response (double-wrapped) | 1 | caught (1 test) |
| integration/stats | `src/__tests__/http-client-integration.test.ts` | `getPerformanceStats()` returns `totalRequests: 0` | **0** | **survived — test was vacuous** |

### The surviving mutation, and the fix

`should maintain statistics tracking` asserted only that the counters exist and are numbers, so a client
reporting frozen zeroes passed it. It now resets the stats, drives one request through the mocked fetch, and
asserts `totalRequests`, `successfulRequests`, `requestsByDomain['example.com']` and `requestsByStatus[200]`
all moved. Re-running the same mutation against the fixed test gives exit 1 (1 failed, 8 passed).

## Final state

- `npx jest tests/utils/http-client.test.ts src/__tests__/http-client-integration.test.ts tests/response-format.test.ts --runInBand` → 3 suites, 57 tests, all pass
- `npx tsc --noEmit` → exit 0
- `npx eslint src/__tests__/http-client-integration.test.ts --quiet` → exit 0

Raw logs (gitignored, machine-local): `reports_dev/tests/llk9h3ew-*.log`.
