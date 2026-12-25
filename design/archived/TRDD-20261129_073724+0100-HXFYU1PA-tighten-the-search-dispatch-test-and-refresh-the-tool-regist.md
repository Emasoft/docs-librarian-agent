---
trdd-id: HXFYU1PA
title: Tighten the search dispatch test and refresh the tool-registration header
column: complete
status: archived
created: 2026-11-29T07:37:24+0100
updated: 2026-12-25T07:39:33+0100
current-owner: main-agent@apple-docs-mcp
created-by: main-agent@apple-docs-mcp
task-type: bugfix
min-approval-requirement: none
assignee: main-agent@apple-docs-mcp
mandate: true
mandated-by: none
approved: true
approval-judge: main-agent@apple-docs-mcp
approval-datetime: 2026-11-29T07:37:24+0100
---

# Tighten the search dispatch test and refresh the tool-registration header

## ⏵ STATE — READ THIS FIRST ON RESUME (authoritative; supersedes the body) — 2026-12-10

- Item 1: DONE, verified 2026-12-10. Baselines pass; maxPages default 2 and 4 fail on the 3-pages assertion, maxResults default 4 and 6 fail on the 5-sections assertion; a changed SKILL.md maxResults default fails the new skill test. Sources restored byte for byte. Logs: reports_dev/cheap-worker/hxfyu1pa-*.txt.
- Item 2: done, committed in 4c0be41 (header and the two stale comments rewritten).
- Scope widened and done: the 15 + 1 strict UBS warnings are fixed without suppressions; both files exit 0.
- maxResults note: DONE; the test covers the "(1 to N, default M" copies and the "outside 1 to 20" line (added after the mutation run, so that one assertion is not mutation-checked). Evidence: reports/tests/20261210_120932+0100-dispatch-defaults-mutation-evidence.md.
- Item 3: DONE 2026-12-10. Cached jscpd 5.4.3, run offline: 0 clones between the two test files; whole-repo run exit 0, 4.65% against the threshold of 5. The in-file fake is still a reduced copy of makeWorld by reading; follow-up TRDD-6DKGHQ5J, and a comment at the fake says so. Skip comparison against v3.0.0 DONE: one new skip, active only as root.
- NEXT ACTION: COMMITTED in 4c0be41 (the tightened dispatch test is in tool-registration.test.ts; the 4c0be41 message wrongly names search-handler.test.ts). Close this card after the bundle and the cards are committed (see TRDD-DUQFHSHE).

Found by the 2026-11-29 review of TRDD-FG8GXGEF Part 3f. (1) The restored dispatch test in tests/tools/cc-docs/tool-registration.test.ts asserts at most 3 kept URLs and at most 5 listed sections, so a smaller wrong default would pass: use a fixture with more than 3 candidate pages and more than 5 passing sections and assert exactly 3 and exactly 5. (2) The file header comment (TRDD-WXJTXCAY increment 2, 'NO Jev ... the increment-1 module is mocked') no longer describes the file. (3) Check that the in-file fake network does not duplicate makeWorld in search-handler.test.ts (jscpd).

## Approval log

- 2026-11-29T07:37:24+0100 — MANDATE issued by main-agent@apple-docs-mcp (min-approval-requirement: none). Pre-approved: issuer authority >= required approver. No approval request was sent.
- 2026-12-25T07:39:33+0100 — COMPLETE by main-agent@apple-docs-mcp. all three items done and re-verified 2026-12-25; the bundle commit it waited for is tracked on OTFCMOYK and touches none of its files.

## Notes and lessons learned

- 2026-11-29 review additions: also assert the maxResults default (5) in the skill against JEV_CONFIG.DEFAULT_MAX_RESULTS; compare the full-suite skip count (14 on 2026-11-29) against v3.0.0 and list any new skips.
- 2026-12-10: a fifth mutation (M5) changes the maxResults default on line 29 of skills/dla-cc-docs-search/SKILL.md. If a mutation run is interrupted, restore src/schemas/cc-docs.schema.ts and that SKILL.md from the .orig copies in reports_dev/cheap-worker/ and verify with cmp.

## Acceptance criteria

- [x] the dispatch test asserts exactly 3 kept pages and exactly 5 listed sections, and wrong defaults fail it (mutations repeated 2026-12-25: maxPages 2 and 4, maxResults 4 and 6)
- [x] the file header and comments describe the file as it is (re-read 2026-12-25)
- [x] no duplicated fake network: shared helper tests/helpers/fake-docs-network.ts (TRDD-6DKGHQ5J, a71ff33)
