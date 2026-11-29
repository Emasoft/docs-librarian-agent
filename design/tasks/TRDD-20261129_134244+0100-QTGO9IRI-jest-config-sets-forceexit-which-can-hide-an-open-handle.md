---
trdd-id: QTGO9IRI
title: Jest config sets forceExit, which can hide an open handle
column: todo
status: tasked
created: 2026-11-29T13:42:44+0100
updated: 2026-11-29T13:48:15+0100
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

Every test run of 2026-11-29 inside publish.py and the pre-push hook prints "Force exiting Jest: Have you considered using `--detectOpenHandles` to detect async operations that kept running after all tests finished?" (reports_dev/publish/20261129-publish-5.0.0.txt lines 711 and 1811; 20261129-publish-run2.txt lines 712 and 1812). Jest prints this only when forceExit is on, so the suite exits past a handle some test leaves open (a timer, socket, child process or server). Rule testing.md: a test that leaks a resource is a bug in the plugin tests. Not introduced by 5.1.0: the 5.0.0 publish log has it too.

## Task

1. Find where forceExit is set (jest config or the test script).
2. Run single suspect test files with --detectOpenHandles, one file per run (never the full suite outside a push).
3. Close the handle in the test (afterAll or try/finally), then remove forceExit.

## Acceptance criteria

- [ ] the pre-push test run no longer prints Force exiting Jest
- [ ] forceExit is removed and the full suite still exits 0

## Approval log

- 2026-11-29T13:42:44+0100 — MANDATE issued by main-agent@apple-docs-mcp (min-approval-requirement: none). Pre-approved: issuer authority >= required approver. No approval request was sent.
