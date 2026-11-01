---
trdd-id: 7A2WHAHV
title: Fail fast on unrecognised version lines in the Claude Code changelog parser
column: complete
status: archived
created: 2026-11-01T03:17:12+0100
updated: 2026-11-01T03:51:25+0100
current-owner: main-agent@apple-docs-mcp
created-by: main-agent@apple-docs-mcp
task-type: bugfix
min-approval-requirement: none
assignee: main-agent@apple-docs-mcp
mandate: true
mandated-by: none
approved: true
approval-judge: main-agent@apple-docs-mcp
approval-datetime: 2026-11-01T03:17:12+0100
implementation-commits: [acb8f4d, 0c2a452]
---

# Fail fast on unrecognised version lines in the Claude Code changelog parser

## Approval log

- 2026-11-01T03:17:12+0100 — MANDATE issued by main-agent@apple-docs-mcp (min-approval-requirement: none). Pre-approved: issuer authority >= required approver. No approval request was sent.
- 2026-11-01T03:51:25+0100 — COMPLETE by main-agent@apple-docs-mcp. all acceptance boxes ticked with test evidence.

## Context and decision

Context: residual gap recorded on archived TRDD-WVPL9C17 (Open items settled 2026-11-01). splitChangelog in src/tools/cc-docs/cc-docs-changelog.ts recognises only the strict **X.Y.Z** line. Absent from the live page today (434 version lines, 0 fences, 0 pre-release, 0 4-part) but would misparse silently: a pre-release or 4-part version line (**2.2.0-beta.1**, **2.1.3.1**) becomes text of the previous block; a version line inside a code fence would start a block.
Decision (orchestrator, USER 2026-11-01: "i gave you full autonomy. decide by yourself. base your decisions on verified facts."): the parser is fence-aware, so version detection is off inside ``` or ~~~ fences (fenced text is content). Outside fences, a version-SHAPED bold line (starts with a digit and a dot) that is not the strict X.Y.Z form raises AppError PARSE_ERROR naming the line number and text, suggesting get_claude_code_doc_content until the parser supports the format. No skipping, no guessing (fail fast).
Result: changed src/tools/cc-docs/cc-docs-changelog.ts (scanVersionStarts, fence-aware line scan; VERSION_SHAPED_LINE and FENCE_LINE; removed LOOSE_VERSION_LINE) and tests/tools/cc-docs/changelog.test.ts (4 new tests: fence is content, pre-release throws with line number, 4-part throws, open/longer fence). Live page now: 434 blocks, no error. Mutation (fence tracking disabled) turned 2 tests red, restored. Checks: build ok; jest tests/tools/cc-docs + skill-tool-names 602 passed; eslint clean on cc-docs files; project typecheck and eslint report errors only in other workers apple-sdk files (apple-sdk-index.ts, tests/tools/apple-sdk/apple-sdk-index.test.ts).

## Review fixes applied

Uncommitted: fence-open line + unclosed-fence PARSE_ERROR, inline-backtick opener not a fence, narrowed VERSION_SHAPED_LINE, heading version lines fail fast (0 on live page), CRLF normalised once, live-page fixture changelog-20261101.md (434 blocks). Mutations red/restored. build/eslint/typecheck 0; changelog.test.ts 80/80; other cc-docs suites red only from WXJTXCAY in-progress work. Report: /Volumes/EmaUITEK4TBSSD/PROJECTS/apple-docs-mcp/reports_dev/lean-worker/20261101_032653+0100-7a2whahv-review-fixes.md

## Acceptance

- [x] A version line inside a code fence is content, not a block start (tests/tools/cc-docs/changelog.test.ts:113; longer fence :188; tilde does not close backtick :160; inline backtick not a fence :155)
- [x] A pre-release or 4-part version line outside a fence fails fast with the line number (tests/tools/cc-docs/changelog.test.ts:122 and :134; heading form :178)
- [x] An unclosed fence fails fast naming its opening line (tests/tools/cc-docs/changelog.test.ts:148); CRLF pages parse (tests/tools/cc-docs/changelog.test.ts:109, :140)
- [x] The recorded live page (434 version lines) still parses with no error (tests/tools/cc-docs/changelog.test.ts:183); full suite 1406 passed after commits acb8f4d, 0c2a452, 7944483
