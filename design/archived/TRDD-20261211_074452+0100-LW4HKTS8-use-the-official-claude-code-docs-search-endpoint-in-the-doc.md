---
trdd-id: LW4HKTS8
title: Use the official Claude Code docs search endpoint in the docs search
column: complete
status: archived
created: 2026-12-11T07:44:52+0100
updated: 2026-12-25T13:52:33+0100
current-owner: main-agent@apple-docs-mcp
created-by: main-agent@apple-docs-mcp
task-type: feature
min-approval-requirement: none
assignee: main-agent@apple-docs-mcp
mandate: true
mandated-by: none
approved: true
approval-judge: main-agent@apple-docs-mcp
approval-datetime: 2026-12-11T07:44:52+0100
---

# Use the official Claude Code docs search endpoint in the docs search

## ⏵ STATE — READ THIS FIRST ON RESUME (authoritative; supersedes the body) — 2026-12-11

- BUILT, committed locally in 4c0be41 (bundle still staged), not released: the endpoint answers search_claude_code_docs when Jev is off (no key). Jev stays the default: reports/cc-search-endpoint/20261211_113132+0100-endpoint-vs-jev.md.
- 13 related test files passed (pre-split working tree), tsc, eslint, ubs on the new module. Full suite NOT run.
- Open, needs the user: should a FAILING Jev (no credit, rejected key) also fall back to the endpoint? Today it fails.
- NEXT ACTION: done: committed in 4c0be41, the bundle is still staged; see TRDD-DUQFHSHE.

User, 2026-12-11, verbatim: "important update for the anthropic documentation: the website added a search endpoint for llms." with the page front matter naming GET https://code.claude.com/docs/.well-known/search?q={query}.

Measured 2026-12-11, one question (how do I install plugin dependencies), host overloaded. Endpoint: HTTP 200, text/markdown, 0.6 s, no API key, 21419 bytes; each result has a title, a Source URL (often with an anchor), Path, Score and the section text. Our docs-librarian claude: 14 s, 6976 bytes inline plus a report file, USD 0.0056, needs a Jev key. Both returned relevant sections; they ranked them differently. One question is not a relevance comparison.

Proposal: treat the endpoint as a candidate. First compare it with our search on the recall labels in scripts_dev/pass1-recall-labels.json; change a default only if it ranks at least as well. Open design point: map each result URL to a sectionId, or state that the report file holds excerpts. Treat the returned text as untrusted web data. Not checked: result limit parameters, rate limits, whether the changelog is covered, behaviour with no match.
2026-12-25 DONE. The open question is decided by the agent (owner, 2026-12-25: decide yourself on everything): when Jev fails, llm-ext scores a shortlist (TRDD-4ZA7GM1I), and when that gives no answer the docs site search answers and names the Jev error. The bundle is committed.

## Approval log

- 2026-12-11T07:44:52+0100 — MANDATE issued by main-agent@apple-docs-mcp (min-approval-requirement: none). Pre-approved: issuer authority >= required approver. No approval request was sent.
- 2026-12-25T13:52:33+0100 — COMPLETE by main-agent@apple-docs-mcp. endpoint answers whenever Jev cannot.

## Notes and lessons learned

- 2026-12-11 correction: the endpoint is a CANDIDATE, not the new default. Run both on the recall labels before switching any default.
- 2026-12-11: no recorded search failure came from a missing API key (grep of reports_dev/skill-failures), so this is not shown to fix any reported complaint.
- 2026-12-11: on the test question the endpoint did not return the section our search ranked first (plugins/loading, Node.js package dependencies); it returned only its subsection on a failed or skipped install.
- 2026-12-11: results are excerpts with URLs and anchors, not whole sections or sectionIds. A build must map each URL to a sectionId for get_claude_code_doc_content, or say that the report file holds excerpts.
- 2026-12-11: timing is one run each, curl request time against the whole CLI process; the host load noted above was not measured then.
- 2026-12-11 from the Cloudflare how-to: parameter q only is documented; default 10 results, match threshold 0.4 (site settings); no numeric rate limit; no-match response not described. Response headers showed no rate-limit header.
- 2026-12-11: the Cloudflare limits above are generic AI Search defaults, NOT verified for code.claude.com (its headers show Mintlify and Vercel).
- 2026-12-11 user, verbatim: "have you completed the task of taking advantage of the new search endpoint for agents?" It was not built then. Work starts now.
- 2026-12-11 correction: the note that the endpoint missed our top section is wrong. Its result plugins/loading#when-the-dependency-install-fails-or-is-skipped is a subsection INSIDE that section. Endpoint anchors are finer than our sectionIds, so score it by containment.
- 2026-12-11 measured on the 20 labelled queries that have an expected section (reports_dev/cc-search-endpoint/measure.json, cost USD 0.30): Jev search top1 10, top5 18; endpoint (after the mapping fix) top1 7, top5 11, top10 13; no query where only the endpoint found it. Decision: Jev stays the default; the endpoint is used only when Jev is off.
- 2026-12-11 BUILT, committed locally in 4c0be41 (bundle staged), not released: src/tools/cc-docs/cc-docs-endpoint.ts, handler fallback, writeReportText, description, dla-cc-docs-search and menu skills, README (translations not edited), bundle. Passed: tsc, eslint, test files cc-docs-endpoint, search-handler, cc-docs-report, report-prune, tool-registration, skill-tool-names, skill-frontmatter, bundle-freshness, standalone-bundle, cli. Full suite NOT run. Live no-key run through bin/docs-librarian worked.

## Acceptance criteria

- [x] The endpoint is compared with the Jev search on labelled queries before any default changes (Jev 18 of 20, endpoint 11 of 20 in the top 5)
- [x] The docs search answers with no key, and with a key whose service fails; tests in tests/tools/cc-docs/search-handler.test.ts
