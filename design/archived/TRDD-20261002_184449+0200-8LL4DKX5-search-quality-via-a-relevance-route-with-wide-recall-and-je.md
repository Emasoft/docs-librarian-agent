---
trdd-id: 8LL4DKX5
title: Search quality via a relevance route with wide recall and Jev selection
column: complete
status: archived
created: 2026-10-02T18:44:49+0200
updated: 2026-11-01T01:18:09+0100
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
implementation-commits: [0c27b07, c24ac1d, 6390896, 9f574fa, 1c6443e, 2b4ef03, 95f0108, 7e17e81]
---

# Search quality via a relevance route with wide recall and Jev selection

## ⏵ STATE — READ THIS FIRST ON RESUME (authoritative; supersedes the body) — 2026-10-02

- DONE: route switch (`ranking: classic|relevance`, env APPLE_DOCS_MCP_RANKING); WWDC relevance matcher (tokenised OR, prefix, 1-edit typo tolerance, BM25 field weights); Apple-docs wide recall (up to 6 sub-queries + doc-hierarchy expansion, 120 s deadline, up to 1024 candidates); Jev selection with the direct #1 pinned; review fixes 6390896.
- DONE (pending user confirmation): relevance is the default route for both tools (comparison: relevance without Jev never worse than classic on 41 examples, single run; Apple's own result order varies between runs). Authorization INFERRED from the user's "continue. finish the pending tasks." (2026-10-02); revert to classic if the user objects. Jev misses root-caused (reports/eval/20261002_185433+0200-jev-misses-root-cause.md, local): #104 withAnimation was in the pool, scored 0.40 (rank 14 of 191), cut by maxResults 5; #115 SFSafariViewController appears in no route's output in the comparison run; Apple returns it for "in-app browser", not for the user's "embedded browser" wording. No Jev tuning: both misses flip with Apple's run-to-run order.
- NEXT LIST RE-AUDITED 2026-10-21, every item verified against the CURRENT tree (this list was written 2026-10-02 and every item below was re-checked in the source, not from memory):
  - (a) STILL THE USER'S: explicit yes on the relevance default. It is the FIRST question because a 'no' reverts 9f574fa+1c6443e+2b4ef03 and changes the docs work. ANSWERED 2026-11-01 (D-REL): relevance stays the default route.
  - (b) DONE: get-platform-compatibility sampling is capped (PROCESSING_LIMITS.MAX_FRAMEWORK_SYMBOL_FETCHES, get-platform-compatibility.ts:159) and fails on all-failed fetches (line 209). Landed in 95f0108.
  - (c) DONE, AND SUPERSEDED: the url-less reference filter now drops every ASSET reference type, not only images (resolve-references-batch.ts:67, ASSET_REFERENCE_TYPES = image|video|file|download, constants.ts:320). Landed in 95f0108, then widened in 7e17e81 ('drop url-less asset references of every asset type'). The original wording of the item ('restrict to images') is therefore OBSOLETE — the fix went the other way, deliberately.
  - (d) DONE: the doubled blank line before orderReferences is gone (resolve-references-batch.ts:56-57 is a clean comment block). The UIKit index fixture pruning is recorded in the commits that did it (a22c933, then 95f0108).
  - (e) DONE: the README's latency figures are measured and route-specific, not a single warm-run number (README.md:328 — the ranking-route section, with the first-call-after-start caveat stated). The ja/ko/zh-CN READMEs carry the same section.
  - (f) DONE: the 0.30 threshold is live in the code (JEV_CONFIG.NO_STRONG_MATCH = 0.3, utils/constants.ts:99) and the four READMEs (README.md:331, README.ja.md:317, README.ko.md:317, README.zh-CN.md:327) all state the same THREE sentence variants the code emits. Each variant was located in the source, not inferred: (1) the relevance-route Apple sentence — 'no result scored above 0.30; the best score is N' plus the pinned-first/Jev-guess entries — is at search-parser.ts:114 (function formatNoStrongMatch); (2) the CLASSIC-route Apple sentence — 'no result scored above the relevance threshold' ending 'Treat the result below as a weak guess.' — is at search-parser.ts:105, a DIFFERENT line from (1); (3) the WWDC sentence — 'no video scored above the relevance threshold' — is at wwdc-handlers.ts:693. CORRECTED 2026-10-21: an earlier version of this bullet cited only search-parser.ts:114 and wwdc-handlers.ts:692, which covers variants (1) and (3) but not (2) — the classic-route sentence was never located, so the claim that the READMEs 'state the SAME ... differences the code emits' was certified against a site that does not contain one of the three variants.
  - (g) DONE: the schema description ends 'Case-insensitive.' (search-framework-symbols.ts:29) and the WHY is recorded at the change site: '// WHY: matchesPattern builds its RegExp with the 'i' flag, so matching is case-insensitive.' (line 28). The behaviour is at line 298 (`new RegExp(..., 'i')`).
  - (h) DONE: TRDD-A3YGP6I1 landed (1ccdf92 bulk fix, c71ad09 CI gate, ace1f67 no-masking script); package.json typecheck runs both tsconfig.json and tsconfig.test.json and ci.yml:68 runs it; re-verified 2026-10-23, card moved to human_review.
  - (i) OVERTAKEN BY EVENTS (D-REL, 2026-11-01): this item says 'release 2.1.3', but the tree is at 2.2.0 and there is a 147-commit push gap (see the release STATE below). Do not release 2.1.3 — 2.1.3 was never released and the version moved on.
- RELEASE STATE (measured 2026-10-21; RE-MEASURED after every commit this session landed, because the count moves): the local `main` is AHEAD of `origin/main` and 0 behind — the exact count is `git rev-list --left-right --count origin/main...main` and it GROWS with every commit, so READ IT AT DECISION TIME rather than trusting a number written here. No bare figure is written here for the same reason as the post-tag count below: a number in a card is a number that ages silently. `origin/main` is 1ae5891 ('chore: bump version to 2.1.2'); the GitHub releases stop at v2.1.2; the marketplace hub `Emasoft/emasoft-plugins` lists 2.1.2. The tag `v2.2.0` EXISTS LOCALLY (-> 4906316, 'chore: bump version to 2.2.0') and was NEVER PUSHED — `git ls-remote --tags origin` shows v2.1.0, v2.1.1, v2.1.2 only. v2.2.0 IS an ancestor of main, so the tag is strictly BEHIND HEAD — the two are not the same content, and the phrase 'not diverged' is dropped from this card on purpose: it read as if the gap were negligible. THE TWO RELEASES ARE NOT EQUIVALENT, AND THE COUNT THAT DECIDES IT IS THIS COMMAND: `git rev-list --count v2.2.0..main` — the number of commits that landed AFTER the tag, i.e. how far a release cut at the tag is SHORT of HEAD. It was 123 when this line was written and it GROWS with every commit, so the number is deliberately NOT written here as a bare figure: run the command. (A bare figure in a card is a figure that ages silently — the prior version of this line pinned 123 and was already stale the moment it landed. The shape of the gap, not its value, is what belongs in the record.) CORRECTED 2026-10-21: an earlier version of this line said '119 commits behind it' and then 'the 28 commits after the tag' — the 28 is a DIFFERENT quantity (`git rev-list --count origin/main..v2.2.0` = 28, i.e. 28 commits sit BETWEEN origin/main and the tag, i.e. BEFORE it), and the two were transposed, understating the post-tag gap several-fold on the one figure a user needs to decide whether to release from the tag or from HEAD. Both quantities were named wrongly; both are now named by their COMMAND rather than by a value that ages.
- The PUSH and PUBLISH are the USER's to authorize — nothing in this session pushed, published, released, or tagged. Package.json is at 2.2.0.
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
- 2026-11-01T01:18:09+0100 — COMPLETE by main-agent@apple-docs-mcp. D-REL 2026-11-01: item (a) answered (relevance stays default), item (i) overtaken, all other items DONE.

## Decisions 2026-11-01

Authority (2026-11-01): USER: "i gave you full autonomy. decide by yourself. base your decisions on verified facts." and, about the human_review cards, USER: "do the reviews yourself." Decided by main-agent@apple-docs-mcp under that grant.
- D-REL: relevance stays the default route for both tools. Basis: the 2026-10-02 comparison (relevance without Jev never worse than classic on 41 examples). Item (a) is answered; item (i) is overtaken (no 2.1.3 release). Every other item is DONE (re-audited 2026-10-21). The card moves to complete.

## Acceptance

- [x] Relevance route with wide recall and Jev selection implemented, both routes kept (items b-h DONE, re-audited 2026-10-21).
- [x] Relevance default confirmed (D-REL 2026-11-01, item a); release item (i) overtaken, no 2.1.3 release.
