# Evidence: lazy warm-up and forceExit removal (TRDD-ENI8BEI9, TRDD-QTGO9IRI)

Date: 2026-12-04

## TRDD-QTGO9IRI — forceExit

`jest.config.cjs` no longer sets `forceExit` (removed in 5bc3dce). The full suite was run once to prove nothing
hangs without it:

```
npx jest --runInBand
Test Suites: 1 skipped, 93 passed, 93 of 94 total
Tests:       14 skipped, 1830 passed, 1844 total
Time:        23.571 s
FULL_SUITE_EXIT=0
```

Occurrences of `Force exiting` in the log: **0**. No suite hung, so no leaked handle needed closing.
Raw log: `reports_dev/tests/qtgo9iri-full-suite.log`.

## TRDD-ENI8BEI9 — lazy warm-up

Warm-up is started from `startLazyWarmUp()` in `src/tools/handlers.ts`, which returns early unless the tool
belongs to `NO_WARMUP_TOOLS`' complement, and `src/utils/preloader.ts` is gone. `warmUpTechnologiesCache` makes one
call on one URL instead of five.

Criterion 4 ("no test starts real warm-up traffic") is asserted by `tests/index.test.ts` →
"should not start any cache warm-up (TRDD-ENI8BEI9: warm-up is lazy)". Mutation-checked: inserting
`void warmUpCaches(); schedulePeriodicCacheRefresh();` into `run()` makes 2 tests fail
(exit 1); restoring the source makes all 22 pass (exit 0).

Raw logs: `reports_dev/tests/eni8bei9-{baseline,mutation-startup-warmup}.log`.

## Still open on ENI8BEI9

Criterion 3 (the chosen warm-up policy documented in the 4 READMEs) is not closed by this evidence.
