---
trdd-id: XVSVD8V3
title: Add a query parameter to search_framework_symbols and select with Jev
column: cancelled
status: archived
created: 2026-10-01T09:44:33+0200
updated: 2026-12-25T12:32:12+0100
current-owner: main-agent@apple-docs-mcp
created-by: main-agent@apple-docs-mcp
task-type: feature
min-approval-requirement: none
assignee: main-agent@apple-docs-mcp
mandate: true
mandated-by: none
approved: true
approval-judge: main-agent@apple-docs-mcp
approval-datetime: 2026-10-01T09:44:33+0200
---

# Add a query parameter to search_framework_symbols and select with Jev

search_framework_symbols has no natural-language query (inputs: framework, symbolType, namePattern glob, language, limit), so Jev has nothing to score rows against. Add a query parameter first. Findings from the advisor review of TRDD-UM1PQWDB: findSymbolsRecursive stops at limit in index order (recall is capped before any ranking, so widening recall means bypassing the limit internally); the result is cached as a formatted string keyed with limit (indexCache), so selection needs the cache to hold the symbol list instead; symbol rows carry only title, path and type (no abstract), so Jev's signal is thin. Reuse src/utils/jev-select.ts from TRDD-UM1PQWDB.

## Approval log

- 2026-10-01T09:44:33+0200 — MANDATE issued by main-agent@apple-docs-mcp (min-approval-requirement: none). Pre-approved: issuer authority >= required approver. No approval request was sent.
- 2026-12-25T12:32:12+0100 — CANCELLED by main-agent@apple-docs-mcp. measured: no gain in the first five results over search_apple_docs with the framework named (19 of 26 both).

## Design

2026-12-25 measured (scripts_dev/sym-proto.mjs, 14 plain-English questions with known answers over swiftui 7,273, uikit 11,643 and foundation 13,353 unique symbols). A word match on title plus topic group (camel case split, rare words weigh more) has a right symbol in its top 256 for 14 of 14 and in its top 5 for 9. Jev on the top 256: top 1 in 9, top 5 in 13, USD 0.0007 a search, under 1.5 s. Jev on the top 1,024: the same 9 and 13 at four times the cost. Decision: shortlist 256, Jev when it is on, the word order when it is off.
2026-12-25 second measurement, 26 plain-English questions scored exactly (top 1 / top 5): the new search 16/19, search_apple_docs with the framework name in the question 12/19, without it 7/15. The new search finds no more right pages in its first five results than the existing one does when the question names the framework, so it is not built. The Apple search skill now tells the reader to name the framework. Cancelled.
