## [4.0.0] — 2026-11-29

### Bug Fixes

- **skills:** Adm-cc-docs-search cost figures no longer eaten by argument substitution (f145d30)
- **publish:** Fetch origin before reading the published version; refuse when unknown (TRDD-ZQNYNGUF) (88893a9)
- **cc-docs:** Review fixes: measured-cost test, unproven latency cause, dispatch test (TRDD-FG8GXGEF part 3f) (b8fef93)
- **test:** Drop the duplicated @jest/globals import in tool-registration (TRDD-FG8GXGEF) (2ccd65d)
- **test:** Assert the new maxPages guidance in skill-tool-names (TRDD-FG8GXGEF) (bfb1205)
- **cc-docs:** Spell the recall code the way CI's cspell accepts (TRDD-FG8GXGEF) (a0e5028)

### Documentation

- TRDD-JCCVRHSP, TRDD-QH6LE3C3, TRDD-XXLNVW46 published in v3.0.0; release notes (3f2792d)
- Add TRDD-ZQNYNGUF — publish.py baseline must not fall back to local on a stale origin (fe7555e)
- TRDD-ZQNYNGUF diagnosis checked against main(); risk order and upstream id clarified (e616e87)
- 3.0.0 release notes name the breaking skill rename, old to new (6a4701f)
- Add TRDD-FG8GXGEF — pass-1 page selection misses the plugins loading page (4094a9a)
- TRDD-FG8GXGEF plan recorded; card to todo (6d770b6)
- TRDD-FG8GXGEF to dev; TRDD-ZQNYNGUF records the approved Part D plan (89106e3)
- TRDD-ZQNYNGUF blocked on the CPV release that ports the fetch fix into the canon (facab3b)
- TRDD-ZQNYNGUF to blocked (blocked-by set) (83125ac)
- TRDD-ZQNYNGUF back to dev; interim publish.py guard instead of waiting on CPV (7b7e8f8)
- TRDD-ZQNYNGUF guard landed (88893a9); acceptance recorded; card to testing (1aa57ad)
- TRDD-FG8GXGEF records the user's redesign spec verbatim and the approved order (d9ea3f2)
- TRDD-FG8GXGEF advisor-revised design (section-level recall, union, pinpoint, verdict) (1104ff5)
- TRDD-FG8GXGEF llms-full.txt section parity verified on 43 pages (90f932a)
- TRDD-FG8GXGEF Part 1b spec (section bodies, section BM25) (df38e75)
- TRDD-FG8GXGEF Part 1b spec handles repeated pages in llms-full.txt (c4114c8)
- TRDD-FG8GXGEF parity rerun over all 220 pages; spec decodes entity newlines (27829d4)
- TRDD-FG8GXGEF Part 2 spec (section-level recall arms, reading cost) (4aba14d)
- TRDD-FG8GXGEF Part 2 spec corrected after review (d2b8810)
- TRDD-FG8GXGEF record Part 1b commit and Part 2 gate (181ab5b)
- TRDD-FG8GXGEF Part 2 results and decision (union recall arm) (c931f70)
- TRDD-FG8GXGEF Part 3a spec (recall module, union arm U) (4648214)
- TRDD-FG8GXGEF correct the U decision record and mark chunking an assumption (0a6606e)
- TRDD-FG8GXGEF Part 2b spec (off-topic queries, second J3/U sample, best-window reads) (ac68f29)
- TRDD-FG8GXGEF pre-register Part 2b decision rules, gate on Part 3a (3d35ce9)
- TRDD-FG8GXGEF Part 3c spec (wire recall into the tool, report file, short inline output) (2933d75)
- TRDD-FG8GXGEF record speed-up order, Part 2b pin, Part 3c review decisions (cc59ea5)
- TRDD-FG8GXGEF report dir verified, breaking maxPages change, worktree lifecycle (b349a7e)
- TRDD-FG8GXGEF Part 2b results and decisions (BM25 kept, score bands, no not-covered verdict) (69250c8)
- TRDD-FG8GXGEF Part 3c landed, live probe results, commits list (d83bba4)
- TRDD-FG8GXGEF Part 3d spec (docs for the new search contract) (fb3a863)
- **cc-docs:** Describe the new search contract: report file, score bands, maxPages 1-10 (TRDD-FG8GXGEF part 3d) (bf2df64)
- Add TRDD-3BEL6H8T — upgrade the CPV publish canon (5.22.0 to latest), deferred after 4.0.0 (9f34827)
- TRDD-FG8GXGEF amend the Part 3c spec to the landed contract (0231fb3)
- TRDD-FG8GXGEF Parts 3d-3f landed, release next (ca946c6)
- Add TRDD-HXFYU1PA (tighten dispatch test); TRDD-FG8GXGEF correct the tsc-clean claims (8d38fcb)

### Features

- **cc-docs:** Docs corpus from llms.txt + llms-full.txt headings, and a BM25 page ranker (TRDD-FG8GXGEF part 1) (541b745)
- **cc-docs:** Section bodies in the docs corpus and section-level BM25 (TRDD-FG8GXGEF part 1b) (8b24751)
- **jev:** Cc-docs-page-headings match statement (TRDD-FG8GXGEF part 2) (afcfc66)
- **cc-docs:** Recall module, union of Jev heading pages and BM25 sections (TRDD-FG8GXGEF part 3a) (b24431c)
- **BREAKING** **cc-docs:** Search_claude_code_docs answers from recall + report file (TRDD-FG8GXGEF part 3c) (9c6f62a)

### Refactor

- **cc-docs:** Remove the dead pass-2 scorer left by the recall redesign (TRDD-FG8GXGEF part 3e) (1dd713e)

### Styling

- **cc-docs:** Drop a duplicated WHY comment in live-index (found by an adjacent-duplicate scan) (2c25aaa)

### Testing

- The $<digit> guard accepts the documented \$ escape and cites the docs (5c3b33f)

### Build

- Rebuild the server bundle for the recall search (TRDD-FG8GXGEF) (11d68f3)
- Rebuild the server bundle after the live-index comment fix (9b90a21)
