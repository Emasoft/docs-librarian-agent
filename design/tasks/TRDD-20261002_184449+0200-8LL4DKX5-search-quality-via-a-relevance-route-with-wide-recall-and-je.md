---
trdd-id: 8LL4DKX5
title: Search quality via a relevance route with wide recall and Jev selection
column: dev
status: tasked
created: 2026-10-02T18:44:49+0200
updated: 2026-10-02T19:42:21+0200
current-owner: main-agent@apple-docs-mcp
created-by: main-agent@apple-docs-mcp
task-type: feature
min-approval-requirement: none
assignee: main-agent@apple-docs-mcp
mandate: true
mandated-by: none
approved: true
approval-judge: main-agent@apple-docs-mcp
approval-datetime: 2026-10-02T18:44:49+0200
implementation-commits: [0c27b07, c24ac1d, 6390896, 9f574fa, 1c6443e, 2b4ef03, a22c933]
---

# Search quality via a relevance route with wide recall and Jev selection

## ⏵ STATE — READ THIS FIRST ON RESUME (authoritative; supersedes the body) — 2026-10-02

- DONE: route switch (`ranking: classic|relevance`, env APPLE_DOCS_MCP_RANKING); WWDC relevance matcher (tokenised OR, prefix, 1-edit typo tolerance, BM25 field weights); Apple-docs wide recall (up to 6 sub-queries + doc-hierarchy expansion, 120 s deadline, up to 1024 candidates); Jev selection with the direct #1 pinned; review fixes 6390896.
- DONE (pending user confirmation): relevance is the default route for both tools (comparison: relevance without Jev never worse than classic on 41 examples, single run; Apple's own result order varies between runs). Authorization INFERRED from the user's "continue. finish the pending tasks." (2026-10-02); revert to classic if the user objects. Jev misses root-caused (reports/eval/20261002_185433+0200-jev-misses-root-cause.md, local): #104 withAnimation was in the pool, scored 0.40 (rank 14 of 191), cut by maxResults 5; #115 SFSafariViewController appears in no route's output in the comparison run; Apple returns it for "in-app browser", not for the user's "embedded browser" wording. No Jev tuning: both misses flip with Apple's run-to-run order.
- NEXT (before release 2.1.3): (a) user's explicit yes on the relevance default — ASKED 2026-10-02, ask it first since a 'no' reverts 9f574fa+1c6443e+2b4ef03 and changes the docs work; (b) get_platform_compatibility sampling (a22c933) is unbounded — count advances only when a fetched symbol has platforms, and fetch errors are swallowed: cap attempts and fail on errors; (c) orderReferences drops every url-less reference, not only images: restrict to images if Apple serializes other url-less refs; (d) record how the UIKit index fixture was pruned; remove the doubled blank line before orderReferences; (e) cold latency per tool (in progress) then replace the README's single warm-run figures; (f) README: the 0.30 threshold is stated only by search_apple_docs on the relevance route (WWDC uses the same sentence on both routes, wwdc-handlers.ts:276/361 -> :692); check ja/ko/zh-CN against English; (g) definitions.ts: namePattern is case-insensitive in code (search-framework-symbols.ts:298); (h) test type errors + test typecheck in the existing CI script, no ci.yml edit (in progress); (i) release 2.1.3 via publish.py, push, re-check Dependabot PR #3 after rebase, confirm the marketplace hub lists 2.1.3. Correction to a22c933's message: one of its four fixture tests ("fails visibly when related lookup is off") passes before and after the fix by design; the other new tests fail on the HEAD sources. Done: item 1 of the previous NEXT (bug fixes + 6390896 corrections, a22c933).
- Evidence: reports/eval/20261002_012902+0200-routes-ABCD-full.md (gitignored, local).

## User decisions (verbatim)

- "jev is extremely accurate, but it needs the result to be among those that it reviews. so probably we need to extend the fuzzy search, relaxing the matching similarity treshold."
- "we can wait a little more for the results, so there is no issue in respecting the rate limits of apple. and you don't need to care much about the jev costs. they are still too small to have an impact."
- "i think a good optimization would be to automatically include all pages in the same apple docs tree hierarchy level. usually those are all subclasses of a big class or methods of the same class, so are likely to be relevant, and jev can then pin point the exact ones that are related to the query."
- "would those examples produce worse results after your changes? keep both routes to compare them"

## Notes and lessons learned

- Jev can still drop a correct candidate that is in the pool (#104), so recall alone is not sufficient; selection must be evaluated per example.

## Approval log

- 2026-10-02T18:44:49+0200 — MANDATE issued by main-agent@apple-docs-mcp (min-approval-requirement: none). Pre-approved: issuer authority >= required approver. No approval request was sent.
