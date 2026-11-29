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

Every test run of 2026-11-29 inside publish.py and the pre-push hook prints "Force exiting Jest: Have you considered using `--detectOpenHandles` to detect async operations that kept running after all tests finished?" (reports_dev/publish/20261129-publish-5.0.0.txt lines 711 and 1811; 20261129-publish-run2.txt lines 712 and 1812). jest.config.cjs line 15 sets forceExit: true, and jest-cli 30.5.2 (build/index.js, readResultsAndExit) prints this warning whenever forceExit is on and detectOpenHandles is off, so the warning alone does not show that any handle stays open. Whether a test leaves a timer, socket, child process or server open is untested; if one does, rule testing.md makes it a bug in the plugin tests. Not introduced by 5.1.0: the 5.0.0 publish log has it too.

## Task

1. First check: with forceExit off, run single test files with --detectOpenHandles (one file per run, never the full suite outside a push) and record whether any handle stays open.
2. If a handle stays open, close it in that test (afterAll or try/finally).
3. Remove forceExit once no handle stays open, and record the result on this card.

## Acceptance criteria

- [ ] the pre-push test run no longer prints Force exiting Jest
- [ ] forceExit is removed and the full suite still exits 0

## Approval log

- 2026-11-29T13:42:44+0100 — MANDATE issued by main-agent@apple-docs-mcp (min-approval-requirement: none). Pre-approved: issuer authority >= required approver. No approval request was sent.
