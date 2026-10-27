---
trdd-id: 224NHLVB
title: cc-docs code review findings F1 to F7 of 2026-10-27
column: dev
status: tasked
created: 2026-10-27T20:32:29+0100
updated: 2026-10-27T21:13:10+0100
current-owner: main-agent@apple-docs-mcp
created-by: main-agent@apple-docs-mcp
task-type: bugfix
min-approval-requirement: none
assignee: main-agent@apple-docs-mcp
mandate: true
mandated-by: none
approved: true
approval-judge: main-agent@apple-docs-mcp
approval-datetime: 2026-10-27T20:32:29+0100
---

# cc-docs code review findings F1 to F7 of 2026-10-27

## Approval log

- 2026-10-27T20:32:29+0100 — MANDATE issued by main-agent@apple-docs-mcp (min-approval-requirement: none). Pre-approved: issuer authority >= required approver. No approval request was sent.

## Findings

- F1: pass-2 window cap 1,024 fails maxPages >= 6 (6 largest pages = 1,070 windows). Awaiting user decision (options: cut lowest-ranked pages with a report line / raise cap to 2,048 / keep failing and fix skill guidance).
- F2: large context lead hides a child that fits. WON'T FIX: deliberate tested rule (tests cc-docs-assemble.test.ts :309 :322) because a level-3 section shown without its level-2 intro can mislead; the child stays listed with a ready read call.
- F3: redirect loop returned an empty page. FIXED (this change): fetchClaudeCodeDocPage now throws NETWORK_ERROR after 5 same-host redirects.
- F4: FIXED (increment 5): the widget stripper uses opensFence/closesFence, so it misreads fences exactly as the section parser does (a widget read as inside a fence is kept). Corpus check: cached 202 pages and live 202 of 203 (claude-tag.md off-host redirect): 0 pages differ old vs new. Known limitation pinned by a test: a rejected unbalanced opener's body still feeds fence tracking (a later balanced widget is kept, not stripped); no live page has one.
- F5: one unsplittable element over the row cap fails the whole search (0 live today). Open, user decision.
- F6: FIXED (increment 4): lead-only and bare-slug wording in the get tool description, sectionId text (one shared constant CC_DOCS_SECTION_ID_TEXT) and SKILL.md; NOT_FOUND on a bare slug now explains a blank intro.
- F7: F7a FIXED (increment 6): fetchTextWithLimits reads a streamed body with a running raw-byte count and cancels past maxBytes; covers the index and every page; limit now counted in raw bytes. Live check: 203 compared (index + 202 pages), 0 differences, 1 fetch failure (claude-tag.md off-host redirect). F7b FIXED (increment 4): blank query rejected with INVALID_INPUT before any request, and input errors now precede the Jev-off error. F7c WON'T FIX: recognising setext or tab-separated headings would change public sectionIds; 0 occurrences on the 5 largest live pages (hooks, settings, env-vars, errors, commands), rest of corpus inferred.
- Source: reports/cc-docs-review/20261027_193153+0100-cc-docs-code-review.md (gitignored; facts copied here).
