---
trdd-id: VM6HX22Q
title: Fix reference order, framework platform compatibility and symbol dedupe
column: complete
status: archived
created: 2026-10-02T20:16:31+0200
updated: 2026-10-02T20:17:30+0200
current-owner: main-agent@apple-docs-mcp
created-by: main-agent@apple-docs-mcp
task-type: bugfix
min-approval-requirement: none
assignee: main-agent@apple-docs-mcp
mandate: true
mandated-by: none
approved: true
approval-judge: main-agent@apple-docs-mcp
approval-datetime: 2026-10-02T20:16:31+0200
implementation-commits: [a22c933, 95f0108]
---

# Fix reference order, framework platform compatibility and symbol dedupe

## ⏵ STATE — READ THIS FIRST ON RESUME (authoritative; supersedes the body) — 2026-10-02

- DONE: resolve_references_batch follows topicSections order and drops only image references; get_platform_compatibility samples up to 3 symbol children (at most 9 fetches, error when all fail) on framework pages without platforms; search_framework_symbols deduplicates by path; namePattern description says case-insensitive.
- Found by the README-examples baseline (#26, #31) and its review; evidence reports/eval/20261002_184311+0200-baseline-failures-19-26-31.md (local, gitignored).
- Known leftover: a doubled blank line before orderReferences' JSDoc (fastedit refused the edit).

## Notes and lessons learned

- Apple serializes a page's references dict alphabetically; any 'first N references' must order by topicSections first.

## Approval log

- 2026-10-02T20:16:31+0200 — MANDATE issued by main-agent@apple-docs-mcp (min-approval-requirement: none). Pre-approved: issuer authority >= required approver. No approval request was sent.
- 2026-10-02T20:17:30+0200 — COMPLETE by main-agent@apple-docs-mcp. fixes committed in a22c933 and 95f0108; checklist met.

## Acceptance checklist

- [x] resolve_references_batch: ModelContext within the first 20 SwiftData references, no Unknown entries (tests/tools/apple-json-fixtures.test.ts)
- [x] get_platform_compatibility: Vision framework page reports iOS from its first symbol children; at most 9 symbol fetches; error when all fail
- [x] search_framework_symbols: UIWindowScene listed once
- [x] tsc, eslint, affected tests pass (main agent), full suite 670 passed (worker)
