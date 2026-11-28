---
trdd-id: JCCVRHSP
title: Extended Claude Code changelog source from Piebald-AI real-claude-code-changelog
column: dev
status: tasked
created: 2026-11-26T21:01:02+0100
updated: 2026-11-28T10:10:37+0100
current-owner: main-agent@apple-docs-mcp
created-by: main-agent@apple-docs-mcp
task-type: feature
min-approval-requirement: none
assignee: main-agent@apple-docs-mcp
mandate: true
mandated-by: none
approved: true
approval-judge: main-agent@apple-docs-mcp
approval-datetime: 2026-11-26T21:01:02+0100
implementation-commits: [9c3c997, b32456e]
---

# Extended Claude Code changelog source from Piebald-AI real-claude-code-changelog

## Approval log

- 2026-11-26T21:01:02+0100 — MANDATE issued by main-agent@apple-docs-mcp (min-approval-requirement: none). Pre-approved: issuer authority >= required approver. No approval request was sent.

## Goal

USER 2026-11-26: "implement the option to get the extended changelog of claude code from here: https://github.com/Piebald-AI/real-claude-code-changelog/. For example the latest changelog is: https://raw.githubusercontent.com/Piebald-AI/real-claude-code-changelog/refs/heads/main/releases/2.1.332.md"
USER 2026-11-26, asked how to expose it, chose: "Option on both get and search" (a source option on get_claude_code_changelog and on search_claude_code_changelog; the search half may be a second increment).

## Evidence

Measured 2026-11-26 on README.md at main (pushed 2026-11-25): 109 version sections '### X.Y.Z <4 diamonds>' from 2.1.111 to 2.1.332, with gaps; completeness ◆◆◆◆ complete, ◆◆◆◇ complete barring assumptions, ◆◆◇◇ most, ◆◇◇◇ highlights. No release dates, no [tags]; bullets are grouped under topic lines ('- Voice dictation'), not Added/Fixed. Every item has a badge: 🟢 officially documented in the right version (425), 🟡 documented in another version (131), 🔴 not documented (1,321). 30 versions are cut short in the README and end with `[All N changes in X.Y.Z](releases/X.Y.Z.md)`; releases/ holds exactly those 30 files (2.1.332.md: 2,060 lines). 44 <details> blocks ('changes with no effect in this build'). Entries are CC BY 4.0: quoting requires a link back to the repository; the repo is not affiliated with Anthropic, and shipped features may be gated.

## Design

- Source: README.md and releases/X.Y.Z.md raw from refs/heads/main; own cache dir; README AND release files revalidated with ETag/Last-Modified (release files checked 2026-11-26: one commit each so far, but completeness ratings imply later revisions).
- Every extended response header: source URL, CC BY 4.0 with link back, 'not affiliated with Anthropic', shipped items may be gated, and that the text is UNTRUSTED third-party data (not instructions); include the README ETag or the source commit SHA when available.
- <details> blocks ('changes with no effect in this build') are kept and labelled as such; the badges filter applies to their items too and the response says how many kept items came from them.
- A version outside coverage (before 2.1.111, or a gap) fails with an error naming the coverage range and the nearest covered versions, never an empty result.
- Increment 3 (search): measure Jev window count and cost for the default newest-N and for allVersions on the extended source before fixing defaults; cap if needed.
- Increments: 1 source module + tests (in progress), 2 get_claude_code_changelog source/badges, 3 search_claude_code_changelog source/badges. Advisor consulted before increment 2 (plan touches more than 3 files).
- Live check 2026-11-26 (scripts_dev/live-extended-check.ts, output reports_dev/cpv-issues/live-extended.txt): round 1 README.md and releases/2.1.332.md 200 with ETag; round 2 both sent If-None-Match and got 304; 109 blocks; 2.1.332 expanded to 301,807 chars.
- Response size decides increment 2: CC_DOCS_RESPONSE_CHAR_LIMIT is 50,000 and the official reader errors (never truncates) when one block exceeds it. An expanded release is up to ~300,000 chars, so extended output is PAGED: the selected text (after badge filtering) is split only between items, each page repeats the version heading and the item's topic line, and a 1-based page parameter (extended only) picks the page; the header says page i of n and the next page number. An item larger than a page is an error, never cut.
- Increment 2 also: fix the loadExtendedChangelog doc comment that still says release files are fetched only when not cached; tests/setup.ts points the extended cache env var at a temp dir; reuse the official version-range logic (parseBound, select) instead of a second copy; measure in the fixture whether any leaf item lacks a badge before specifying the badges filter; sweep definitions.ts and any schema/tool-list parity test.
- 2026-11-28: increment 2 landed in b32456e (get_claude_code_changelog: source extended, badges, paging; docs in 4 README languages and both skills). An independent review found 3 gaps, each confirmed by reading and fixed in the same commit: in-gap range errors now name the nearest versions; page is checked as an integer of at least 1; docs were missing the parameters. cc-docs tests 656 passed. NEXT: increment 3, search_claude_code_changelog source and badges; measure the Jev window count and cost first.
- Increment 3 measurement 2026-11-28 (scripts_dev/measure-extended-windows.ts, output reports_dev/cc-docs/20261128-extended-window-measure.json; no Jev call): (1) the official text windowing (buildScoringWindows) REFUSES the extended source: one <details> block of an expanded release is 100,599 B against the 12,288 B row cap, with no split point, so search cannot reuse it. (2) Item-based windows (whole items, topic line repeated, packed up to the row cap): newest 10 = 230 windows / 2.74 MB; newest 50 = 274 / 2.88 MB; all 109 = 370 / 3.54 MB; largest item 1,906 B, 0 oversize. All fit the 1024-window cap; all-versions uses 85% of the 4 MiB payload cap, so growth will hit it. (3) Most bytes sit in the 30 expanded releases. Estimated Jev cost about 3 to 4 cents per search (at the jgrep rate seen today, 645k tokens for $0.027), 5 to 6 times the official source. Open: windowing, default scope and a payload guard need a decision before code.
- Increment 3 step 1, PAID measurement 2026-11-28 (scripts_dev/measure-extended-jev.ts; raw: reports_dev/cc-docs/20261128-extended-jev-measure.json), newest 50 versions, 3 queries whose answer is a <details> item of 2.1.331, 2.1.328 and 2.1.326. Design A (item-packed windows over every item): 274 windows, 2.88 MB, 18 Jev requests, about 690k input tokens, $0.029 per search, 0.8 to 1.5 s scoring time, target version ranked 1st in 3 of 3. Design B (main list only): 65 windows, 0.31 MB, $0.0027, target ranked 2nd, 5th and 5th; it cannot see section items by construction, so it was measured for cost only. Official calibration: newest 50 is 88 windows and 0.72 MB (about 0.6 cents). DECISION: ship design A; it passes the pre-set bar (under 60 s, target in the top 3 for at least 2 of 3). Caveat: the queries reuse distinctive words of their target items, so this tests recall with lexical overlap; run one looser paraphrase before release. The existing scoreJevPool caps (1024 windows, 4 MiB) already fail the call before any request, so no new guard is needed; all versions (3.54 MB) is at 85% of the payload cap. Total spent: $0.095.
- Correction 2026-11-28 to the paid-measurement line above (review findings): the timed figure (0.8 to 1.5 s) is Jev SCORING wall time only; t0 started after the fetch and expansion of 30 releases, so end-to-end time was NOT measured against the 120 s deadline. Costs are Jev-reported usage, not billed amounts. Scores are low and close (targets 0.36 to 0.59, runners-up 0.14 to 0.22), because Jev scores a 50-item window, not the item. The design A decision is therefore PROVISIONAL: before implementation, (1) time one cold end-to-end call (cache cleared, fetch and expansion included) and (2) run 3 looser paraphrases; keep A only if both pass the original bar.
- 2026-11-28 fix 5fc1232 (minimal CI-breaking fix, done without a prior proposal): the CPV 5.29.0 ci-preflight found that increment 2 (b32456e) added two words CI cspell rejects, "licence" (tool description, source schema text) and "unbadged" (test names and comments). Text changed to "license" and "bullet without a badge"; bundle rebuilt; cspell 0 issues on the three files, jest 53 of 53 on the changed file. The full-tree ci-preflight re-run is the check that closes it.
- 2026-11-28 10:10, the two provisional checks (scripts_dev/measure-extended-e2e.ts; raw: reports_dev/cc-docs/20261128-extended-e2e-measure-3.json): cold end to end (fresh cache dir: README, 30 release files, windowing, Jev) with three paraphrases that avoid the target items words. Total 8.2 s (6.1 s load), then 1.5 s and 1.5 s; Jev scoring 0.7 to 2.0 s; $0.029 each (Jev-reported). Target version ranked 1st in 3 of 3, scores 0.38 to 0.60 against runners-up 0.23 to 0.29. Both checks pass, so design A is CONFIRMED. New risk found: the two earlier attempts failed before any Jev call on network errors (one release file "fetch failed"; one README connect timeout at undici 10 s, while curl measured connect 7.2 s then 0.2 s). A cold extended load makes 31 sequential requests with no retry, so one slow connect fails the whole search. This is shared with get_claude_code_changelog source extended; decide in the implementation proposal whether a bounded retry on a connect error belongs in fetchRaw (it is not a fallback: the same URL, same validation).
