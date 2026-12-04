---
trdd-id: QTGO9IRI
title: Jest config sets forceExit, which can hide an open handle
column: complete
status: archived
created: 2026-11-29T13:42:44+0100
updated: 2026-12-04T21:42:04+0100
current-owner: main-agent@apple-docs-mcp
created-by: main-agent@apple-docs-mcp
task-type: bugfix
min-approval-requirement: none
assignee: main-agent@apple-docs-mcp
mandate: true
mandated-by: none
approved: true
approval-judge: main-agent@apple-docs-mcp
approval-datetime: 2026-11-29T13:42:44+0100
---

# Jest config sets forceExit, which can hide an open handle

## Problem

Every test run of 2026-11-29 inside publish.py and the pre-push hook prints "Force exiting Jest: Have you considered using `--detectOpenHandles` to detect async operations that kept running after all tests finished?" (reports_dev/publish/20261129-publish-5.0.0.txt lines 711 and 1811; 20261129-publish-run2.txt lines 712 and 1812). jest.config.cjs line 15 sets forceExit: true, and jest-cli 30.5.2 (build/index.js, readResultsAndExit) prints this warning whenever forceExit is on and detectOpenHandles is off, so the warning alone does not show that any handle stays open. Whether a test leaves a timer, socket, child process or server open is untested; if one does, rule testing.md makes it a bug in the plugin tests. Not introduced by 5.1.0: the 5.0.0 publish log has it too.

## Task

1. First check: with forceExit off, run single test files with --detectOpenHandles (one file per run, never the full suite outside a push) and record whether any handle stays open.
2. If a handle stays open, close it in that test (afterAll or try/finally).
3. Remove forceExit once no handle stays open, and record the result on this card.
- PROGRESS 2026-11-29: six files most likely to hold a handle (tests/tools/jev-wiring, tests/utils/wwdc-data-install, tests/stdio-shutdown, tests/utils/jev-select, tests/offline-shutdown, tests/standalone-bundle) each ran alone with --forceExit=false --detectOpenHandles; the worker reports exit 0 for each and no open-handle output (raw logs in reports_dev/cheap-worker/qtgo9iri/). A control run on standalone-bundle showed the CLI flag overrides the config value. Limits: one run per file, the other 80 test files not run, one jev-select test skipped, and a detached or grandchild process may not be seen by --detectOpenHandles (not verified). The timers in src/utils/cache.ts and src/utils/cache-warmer.ts already call unref(). forceExit removed in 5bc3dce. NEXT: the full suite at the next pre-push run must exit 0 with no Force exiting line and no hang; then tick both boxes. If it hangs, find the test that leaks and close its handle, or revert 5bc3dce.

## Acceptance criteria

- [x] the pre-push test run no longer prints Force exiting Jest
- [x] forceExit is removed and the full suite still exits 0

## Approval log

- 2026-11-29T13:42:44+0100 — MANDATE issued by main-agent@apple-docs-mcp (min-approval-requirement: none). Pre-approved: issuer authority >= required approver. No approval request was sent.
- 2026-11-29T22:37:50+0100 — column → dev by main-agent@apple-docs-mcp. forceExit removed in 5bc3dce; the full-suite check waits for the next pre-push run
- 2026-12-04T21:42:04+0100 — COMPLETE by main-agent@apple-docs-mcp. archived as complete (from column testing).

## Progress

2026-12-03: cc-docs search-handler (23/23) and changelog-search (65/65) ran with --forceExit=false --detectOpenHandles: no open handle. The full suite is still pending.
2026-12-04: FULL SUITE RUN, forceExit already absent from jest.config.cjs. npx jest --runInBand: 93 of 94 suites passed (1 skipped, pre-existing), 1830 tests passed, 14 skipped, exit 0, in 23.6 s, and ZERO 'Force exiting' lines. No hang, so no leaked handle needed closing. Both acceptance criteria met; log at reports_dev/tests/qtgo9iri-full-suite.log.
