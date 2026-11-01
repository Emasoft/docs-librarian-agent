---
trdd-id: 224NHLVB
title: cc-docs code review findings F1 to F7 of 2026-10-27
column: complete
status: archived
created: 2026-10-27T20:32:29+0100
updated: 2026-11-01T03:13:03+0100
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
implementation-commits: [e58dc00]
---

# cc-docs code review findings F1 to F7 of 2026-10-27

## Approval log

- 2026-10-27T20:32:29+0100 — MANDATE issued by main-agent@apple-docs-mcp (min-approval-requirement: none). Pre-approved: issuer authority >= required approver. No approval request was sent.
- 2026-11-01T03:13:03+0100 — COMPLETE by main-agent@apple-docs-mcp. all findings F1-F7 fixed or won't-fix (2026-11-01).

## Findings

- F1: pass-2 window cap 1,024 fails maxPages >= 6 (6 largest pages = 1,070 windows). DECIDED 2026-11-01 (D-F1), MEASURED 2026-11-01 (see D-F1 measured under Decisions 2026-11-01: worst case 4,527,823 B exceeds the 4 MiB cap, so the cap stays and the skill guidance is fixed); rule was: by measurement; raise the cap to 2,048 if the worst case fits, else keep failing and fix the skill guidance; never drop pages silently.
- F2: large context lead hides a child that fits. WON'T FIX: deliberate tested rule (tests cc-docs-assemble.test.ts :309 :322) because a level-3 section shown without its level-2 intro can mislead; the child stays listed with a ready read call.
- F3: redirect loop returned an empty page. FIXED (this change): fetchClaudeCodeDocPage now throws NETWORK_ERROR after 5 same-host redirects.
- F4: FIXED (increment 5): the widget stripper uses opensFence/closesFence, so it misreads fences exactly as the section parser does (a widget read as inside a fence is kept). Corpus check: cached 202 pages and live 202 of 203 (claude-tag.md off-host redirect): 0 pages differ old vs new. Known limitation pinned by a test: a rejected unbalanced opener's body still feeds fence tracking (a later balanced widget is kept, not stripped); no live page has one.
- F5: one unsplittable element over the row cap fails the whole search (0 live today). DECIDED 2026-11-01 (D-F5): WON'T FIX, 0 live occurrences; failing is the fail-fast behaviour.
- F6: FIXED (increment 4): lead-only and bare-slug wording in the get tool description, sectionId text (one shared constant CC_DOCS_SECTION_ID_TEXT) and SKILL.md; NOT_FOUND on a bare slug now explains a blank intro.
- F7: F7a FIXED (increment 6): fetchTextWithLimits reads a streamed body with a running raw-byte count and cancels past maxBytes; covers the index and every page; limit now counted in raw bytes. Live check: 203 compared (index + 202 pages), 0 differences, 1 fetch failure (claude-tag.md off-host redirect). F7b FIXED (increment 4): blank query rejected with INVALID_INPUT before any request, and input errors now precede the Jev-off error. F7c WON'T FIX: recognising setext or tab-separated headings would change public sectionIds; 0 occurrences on the 5 largest live pages (hooks, settings, env-vars, errors, commands), rest of corpus inferred.
- Source: reports/cc-docs-review/20261027_193153+0100-cc-docs-code-review.md (gitignored; facts copied here).

## Decisions 2026-11-01

Authority (2026-11-01): USER: "i gave you full autonomy. decide by yourself. base your decisions on verified facts." and, about the human_review cards, USER: "do the reviews yourself." Decided by main-agent@apple-docs-mcp under that grant.
- D-F1: decided by measurement, not by preference. For maxPages at its schema maximum, measure the window count and the bytes of the N largest live pages. If the worst case is within 2,048 windows and within the response byte budget, raise the pass-2 window cap to 2,048 (no behaviour change). Otherwise keep failing and fix the skill guidance. Never drop pages silently.
- D-F5: WON'T FIX. 0 live occurrences (measured 2026-10-27), and failing is the fail-fast behaviour the user's rules require.
- D-F1 measured 2026-11-01 (reports_dev/lean-worker/20261101_013353+0100-f1-worst-case.md): maxPages schema max 20; worst case 1,820 windows (fits 2,048) but 4,527,823 B, over the 4 MiB pass-2 payload cap (4,194,304 B). Largest maxPages that fits: 5 at the 1,024 cap, 17 at 4 MiB. Per D-F1: the cap stays and the search keeps failing; the skill guidance is fixed (next increment).
D-F1 consequence (review 2026-11-01): a 2,048 cap would let maxPages 6 to 17 succeed, still failing fast at 18 to 20 on the 4 MiB limit. The 1,024 cap is kept under the rule set before measuring; the Jev scoring cost of 2,048 windows was not measured. Revisit if that cost is measured.
- F1 DONE 2026-11-01 (D-F1 guidance fixed): skills/cc-docs-search/SKILL.md (lines 29, 51 and a new Error recovery entry), CC_DOCS_MAX_PAGES_TEXT in src/schemas/cc-docs.schema.ts (feeds the tool definition and zod schema), the pass-2 error suggestion in src/tools/cc-docs/cc-docs-pass2.ts:152, README.md, README.ko.md, README.ja.md, README.zh-CN.md; test in tests/skill-tool-names.test.ts asserts 'maxPages up to 5 always fits'. Status of F1 to F7 after this: all closed; F2, F5, F7c WON'T FIX; F3, F4, F6, F7a, F7b, F1 FIXED. No open finding remains.

## Acceptance criteria

- [x] F1: DONE 2026-11-01 (D-F1 guidance fixed; the pass-2 window cap stays at 1,024 under the decided rule).
- [x] F2: WON'T FIX (deliberate tested rule, tests cc-docs-assemble.test.ts :309 :322; the child stays listed with a ready read call).
- [x] F3: FIXED (fetchClaudeCodeDocPage throws NETWORK_ERROR after 5 same-host redirects).
- [x] F4: FIXED (increment 5; the widget stripper uses opensFence/closesFence).
- [x] F5: WON'T FIX (D-F5: 0 live occurrences; failing is the fail-fast behaviour).
- [x] F6: FIXED (increment 4; lead-only and bare-slug wording in the get tool description, sectionId text and SKILL.md).
- [x] F7: F7a FIXED (increment 6); F7b FIXED (increment 4); F7c WON'T FIX (0 occurrences on the 5 largest live pages).
