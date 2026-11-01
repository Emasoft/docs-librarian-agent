---
trdd-id: SJW3ALXF
title: Turn Jev selection on by default with provider auto-detection
column: complete
status: archived
created: 2026-10-27T15:51:21+0100
updated: 2026-11-01T02:48:50+0100
current-owner: main-agent@apple-docs-mcp
created-by: main-agent@apple-docs-mcp
task-type: feature
min-approval-requirement: none
assignee: main-agent@apple-docs-mcp
mandate: true
mandated-by: none
approved: true
approval-judge: main-agent@apple-docs-mcp
approval-datetime: 2026-10-27T15:51:21+0100
implementation-commits: [7f12c1f, dcdab69]
---

# Turn Jev selection on by default with provider auto-detection

## User decisions
2026-10-27, message 1, verbatim: "but by default the jev rerank should be on"
2026-10-27, message 2, answering "With the switch on by default, what should happen when no Jev provider is set?", verbatim: "by default if APPLE_DOCS_MCP_JEV_PROVIDER is undefined, it should detect OPENROUTER_API_KEY or TYPESAFE_KEY anyway and use them to run jev. only if both the first and both those 2 are missing or  invalid/empty, it should  disable jev."
Interpretation recorded by the agent: the code's existing key name is TYPESAFE_API_KEY (no alias added); "invalid" cannot be detected without a call, so a rejected key surfaces as the existing provider 401/403 error, not as a silent disable; empty or whitespace-only counts as missing. This supersedes the same day's TRDD-WXJTXCAY decision "Require it" (cc-docs gated on APPLE_DOCS_MCP_JEV_RERANK=1).

## Requirements
One resolver decides Jev for every tool (Apple search, WWDC search, Claude Code docs search):
- APPLE_DOCS_MCP_JEV_RERANK=0: Jev off, whatever keys exist.
- APPLE_DOCS_MCP_JEV_PROVIDER set: that provider; its key missing is an error (unchanged fail-fast); gateway only ever explicit.
- Provider unset: OPENROUTER_API_KEY if non-empty, else TYPESAFE_API_KEY if non-empty.
- APPLE_DOCS_MCP_JEV_RERANK=1 with nothing resolvable: error. Any other RERANK value: error.
- Nothing set: Jev off. Apple and WWDC search run without selection as today; select true is an error; search_claude_code_docs fails before any request with a configuration error naming the variables.
- Docs state the cost consequence: any OpenRouter or Typesafe key in the environment makes searches spend money; APPLE_DOCS_MCP_JEV_RERANK=0 is the off switch.

## Acceptance criteria
- [x] One resolver, one test per rule above, tests hermetic against the developer's real keys.
- [x] Tool descriptions, both skills and the four READMEs describe the new default.
- [x] Built bundle smoke-tested under three env shapes: nothing set, key only, RERANK=0 plus key.

## Relations
Blocks TRDD-WXJTXCAY increment 10 (its docs must describe this behaviour). TRDD-8LL4DKX5 (no-go card owning the Jev route) was checked: its file contains no opt-in or RERANK statement.
The Jev rule is described in: src/utils/jev-select.ts (code), src/tools/definitions.ts and the two select schema texts, README.md and its ja/ko/zh-CN translations (env table, Jev section, Parameters bullet, Claude Code docs subsection), skills/apple-docs-search/SKILL.md, skills/cc-docs-search/SKILL.md. Change them together.

## Approval log

- 2026-10-27T15:51:21+0100 — MANDATE issued by main-agent@apple-docs-mcp (min-approval-requirement: none). Pre-approved: issuer authority >= required approver. No approval request was sent.
- 2026-11-01T02:48:50+0100 — COMPLETE by main-agent@apple-docs-mcp. reviewed 2026-11-01 under the user's delegation; see Review 2026-11-01.

## Release notes

The next publish must carry the behaviour-change list of commit 7f12c1f in its release notes by hand (no BREAKING CHANGE footer reached git-cliff): any OPENROUTER_API_KEY or TYPESAFE_API_KEY in the environment now makes searches spend Jev credit; an explicit APPLE_DOCS_MCP_JEV_PROVIDER turns Jev on without RERANK; RERANK values other than 0 or 1 are errors; a PROVIDER without its key fails every search that would use Jev. Set APPLE_DOCS_MCP_JEV_RERANK=0 to keep Jev off.

## Review 2026-11-01

Reviewed by the main agent under the user's instruction "do the reviews yourself." (2026-11-01). Evidence: /Volumes/EmaUITEK4TBSSD/PROJECTS/apple-docs-mcp/reports_dev/lean-worker/20261101_024443+0100-review-SJW3ALXF.md. Decision: complete.
Claims not re-run in the review (full jest, tsc, eslint) are covered by the 2026-11-01 full run at 7768899: typecheck, eslint --quiet, build exit 0; 1290 passed, 14 skipped. The release-notes line is a publish-time obligation, moved to TRDD-BQLZAZHS.
