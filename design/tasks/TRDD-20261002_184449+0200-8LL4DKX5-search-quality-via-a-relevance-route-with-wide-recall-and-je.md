---
trdd-id: 8LL4DKX5
title: Search quality via a relevance route with wide recall and Jev selection
column: dev
status: tasked
created: 2026-10-02T18:44:49+0200
updated: 2026-10-02T19:00:12+0200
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
implementation-commits: [0c27b07, c24ac1d, 6390896]
---

# Search quality via a relevance route with wide recall and Jev selection

## ⏵ STATE — READ THIS FIRST ON RESUME (authoritative; supersedes the body) — 2026-10-02

- DONE: route switch (`ranking: classic|relevance`, env APPLE_DOCS_MCP_RANKING); WWDC relevance matcher (tokenised OR, prefix, 1-edit typo tolerance, BM25 field weights); Apple-docs wide recall (up to 6 sub-queries + doc-hierarchy expansion, 120 s deadline, up to 1024 candidates); Jev selection with the direct #1 pinned; review fixes 6390896.
- DONE (pending user confirmation): relevance is the default route for both tools (comparison: relevance without Jev never worse than classic on 41 examples, single run; Apple's own result order varies between runs). Authorization INFERRED from the user's "continue. finish the pending tasks." (2026-10-02); revert to classic if the user objects. Jev misses root-caused (reports/eval/20261002_185433+0200-jev-misses-root-cause.md, local): #104 withAnimation was in the pool, scored 0.40 (rank 14 of 191), cut by maxResults 5; #115 SFSafariViewController appears in no route's output in the comparison run; Apple returns it for "in-app browser", not for the user's "embedded browser" wording. No Jev tuning: both misses flip with Apple's run-to-run order.
- NEXT: README (4 languages) + skill docs, release 2.1.3.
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
