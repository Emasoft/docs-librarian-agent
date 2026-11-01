---
trdd-id: U2RD1RG6
title: Apple SDK changelog skills for every Apple platform
column: design
status: tasked
created: 2026-11-01T01:31:58+0100
updated: 2026-11-01T03:52:05+0100
current-owner: main-agent@apple-docs-mcp
created-by: main-agent@apple-docs-mcp
task-type: feature
min-approval-requirement: none
assignee: main-agent@apple-docs-mcp
mandate: true
mandated-by: none
approved: true
approval-judge: main-agent@apple-docs-mcp
approval-datetime: 2026-11-01T01:31:58+0100
---

# Apple SDK changelog skills for every Apple platform

## Approval log

- 2026-11-01T01:31:58+0100 — MANDATE issued by main-agent@apple-docs-mcp (min-approval-requirement: none). Pre-approved: issuer authority >= required approver. No approval request was sent.

## Goal

> (2026-11-01, verbatim) "also: as cc-docs-search skill cames with the companion skill `/cc-changelog <semver version or version interval, empty to get the most recent version>`, similarly the apple-docs-skill must have a /apple-ios-sdk-changelog skill with the same optimized parsing to pick the changelog of each version. in case of ipados or visionos or macos or appletv os or apple watch os, same thing: `/apple-ipados-sdk-changelog`, `/apple-watchos-sdk-changelog`, `/apple-visionos-sdk-changelog`, etc. for all the apple sdks."

## Context

Model to follow: TRDD-WVPL9C17 (Claude Code changelog search by version blocks, semver range, per-version cache).
Queued 2026-11-01 while BQLZAZHS/224NHLVB/WVPL9C17 work was in flight; design not started. First step: verify the Apple release-notes sources per SDK and whether a /cc-changelog skill already exists in this repo.
Checked 2026-11-01: grep -rln cc-changelog found no match under /Volumes/EmaUITEK4TBSSD/PROJECTS/apple-docs-mcp/skills or /Volumes/EmaUITEK4TBSSD/PROJECTS/apple-docs-mcp/.claude-plugin, and /Volumes/EmaUITEK4TBSSD/PROJECTS/apple-docs-mcp/commands does not exist; no /cc-changelog skill exists in this repo yet.
Model also covers the /cc-changelog companion skill: TRDD-WVPL9C17 increment 5.
Work order: design/tasks/U2RD1RG6-work-order.md (2026-11-01)

## Decisions 2026-11-01

(orchestrator, 2026-11-01, after the review of f297e68; work order U2RD1RG6-work-order.md revised accordingly) 1. NO disk cache; increment 3 dropped. Every call fetches the index and each selected page fresh, `Cache-Control: no-cache`, concurrency cap 4. Basis: pages are 15 to 46 KB and a 304 saves only the body, not the round trip. The user's words "the same optimized parsing to pick the changelog of each version" are met by the per-version pages. cc-docs-changelog-cache.ts untouched. 2. Version key: full numeric (major, minor, patch), missing parts 0; an exact x.y.z matches a listed patch page. 3. `framework` = case-insensitive EXACT match on the H3 title, not a prefix; the swift skill passes the explicit toolchain list measured over all 61 Xcode pages (12 toolchain titles, 4 non-toolchain: SwiftData, SwiftUI, SwiftUI Previews, Swift Splash); a test fails on any unclassified "Swift..." title. 4. The parser renders codeListing (fenced), aside ("> Note:"), every paragraph of an item; an unknown node renders its text or a visible `[unsupported Apple node: <type>]` marker plus a logged warning; it fails only when primaryContentSections is missing. 5. Minor: beta pages labelled; grammar as cc-changelog (x = whole series, x.0 = major page); NOT_FOUND wording "Apple published no notes page for 26.7.2; the nearest earlier page is 26.6, and it does not cover 26.7.x."; tolerant slug parse with an all-slug test (parsed or excluded with a named reason, excluded count reported); no version bump in the last increment (publish.py does); never cut silently, omitted pages listed with ready calls. Increments renumbered: 1 fetcher+index (built 2026-11-01, uncommitted), 2 parser, 3 selection+tool, 4 skills, 5 docs.

## Decisions 2026-11-01 (increment-1 review)

(orchestrator, 2026-11-01) D-VARIANT: each page has a variant: shared (title 'iOS & iPadOS ...' or plain 'iOS ...'), ios-only, or ipados-only (title or slug starting 'iPadOS'/'ipados-'). Version keys are unique WITHIN a variant. Platform ipados: prefer an ipados-only page on a key, else the shared page; pages below 13.1 are labelled 'iPadOS did not exist before 13.1; this is the iOS page'. Platform ios: never serves an ipados-only page. Fact verified 2026-11-01: ipados-16-release-notes has 21 H3 sections versus 19 on ios-16; it is the only iPadOS-only page in the index. D-SWIFT-REFACTOR: 'Swift Refactoring' is NON-toolchain (an Xcode IDE feature, not the language, compiler or package tooling). Deferred to step 3: the 404-on-a-listed-page wording; printing '26.0' not '26'; the visible marker for unclassified Swift sections in the output.

## STATE - increment 2 built (2026-11-01, uncommitted)

Dedup commit: src/utils/bounded-body.ts (shared readBoundedText with a caller message), used by cc-docs/live-index.ts and apple-sdk/apple-sdk-fetch.ts; apple fetch now fails fast on a null body. Parser commit: src/tools/apple-sdk/apple-sdk-parse.ts, renderInline in src/tools/doc-formatter.ts, tests/tools/apple-sdk/apple-sdk-parse.test.ts (22 tests), six trimmed real fixtures tests/fixtures/apple-sdk/*.page.json. Mutations (codeVoice dropped, unknown nodes throw) turned named tests red. NEXT ACTION: increment 3 (selection, output, tool wiring, constants, schema, definitions/handlers, tool-count pins).

## Live structure scan 2026-11-01

Script scripts_dev/apple-sdk-scan/scan.mts (loadPageList + fetchAppleSdkJson, concurrency 4); raw output reports_dev/lean-worker/20261101_034141+0100-u2rd1rg6-live-scan.json. All 351 listed pages of the 7 sources fetched, 0 failures.
| source | pages | H2 / H3 / H4 | unsupported markers | unknown block or inline types | tables | non-content sections | non-list under a kind | H4 before H3 | H2 not Overview | refs (type/kind) | beta in Overview, not in title |
|---|---|---|---|---|---|---|---|---|---|---|---|
| ios-ipados | 62 | 62/781/964 | 0 | 0 | 0 | 0 | paragraph 4, aside 1, paragraph under H3 with no H4: 5 | 0 | 0 | topic 1230 (symbol 668, article 500, technologies 62), link 144 | 0 |
| macos | 54 | 54/570/687 | 0 | 0 | 0 | 0 | paragraph 4, aside 2, codeListing 1, no-H4 paragraph 7 | 0 | 0 | topic 768 (symbol 322, article 392, technologies 54), link 141 | 0 |
| watchos | 55 | 55/210/249 | 0 | 0 | 0 | 0 | paragraph 3, no-H4 paragraph 16 | 0 | 0 | topic 663, link 103, image 1 (no title) | 1 (watchos-6, first paragraph: Xcode 11 beta) |
| tvos | 56 | 56/184/210 | 0 | 0 | 0 | 0 | paragraph 3, no-H4 paragraph 23 | 0 | 0 | topic 641, link 105 | 0 |
| visionos | 20 | 20/312/409 | 0 | 0 | 0 | 0 | no-H4 paragraph 2 | 0 | 0 | topic 138, link 107 | 0 |
| xcode | 61 | 76/797/1288 | 0 | 0 | 0 | 0 | paragraph 19, no-H4 paragraph 5 | 0 | 0 | topic 826, link 333, image 2 (no title) | 1 (xcode-13_4_1, third sentence: Xcode 14 beta) |
| safari | 43 | 55/643/847 | 0 | 0 | 0 | 0 | no-H4 paragraph 2 | 0 | 13 (safari-16_5: Apple Pay, CSS, ..., Web Inspector; each has H3 children New Features / Resolved Issues) | topic 330, link 44 | 0 |
Other counts: H5/H6 headings 0; thematicBreak under a kind 0 (one in an Overview, xcode-13_4_1); orderedList 8 (one with start != 1, xcode); codeVoice containing a backtick 1 (watchos); overridingTitle 0; reference kinds seen: topic/symbol, topic/article, topic/technologies, link, image.
Findings: (1) 79 non-list blocks sit directly under a kind or under an H3 with no H4 (paragraph, aside, codeListing); today each counts as a bullet, wrongly. (2) Safari 16.5 uses H2 for the area and H3 for the kind. (3) The two beta-in-Overview pages are FINAL releases; the planned first-paragraph rule still misclassifies both (watchos-6 says 'Xcode 11 beta' in sentence 2; xcode-13_4_1 mentions 'Xcode 14 beta' in a parenthetical), so the rule is tightened to the FIRST SENTENCE of the first paragraph. (4) No unknown node, marker, table, non-content section or H5/H6 exists in the live data: their handling is synthetic-test only.

## Contract change 2026-11-01 (increment-2 review fixes)

ParsedKind gains notes: string[] (non-list blocks at kind level, rendered before the bullets; a bullet is only a list item). thematicBreak at kind level is skipped. Heading level 5 or 6 becomes a bold sub-label note. An H4 before any H3 goes under the section NO_FRAMEWORK_HEADING = '(no framework heading)'. An H2 other than Overview opens a section tagged level: 2 (ParsedSection gains level: 2 | 3); inside a level-2 section an H3 or H4 opens a kind (Safari 16.5 layout), not a new section. isBeta = title says beta, or the first SENTENCE of the Overview first paragraph matches /\b\d+(\.\d+)*\s+beta\b/i (tightened from the first paragraph: both live false positives are in later sentences). A primary content section whose kind is not 'content' emits unsupportedNodeMarker('section:<kind>') into the overview. renderInline switches on the reference entry type and kind.

## Review fixes built 2026-11-01

Built per the contract-change section: notes, NO_FRAMEWORK_HEADING, level-2 sections, first-sentence isBeta, section:<kind> marker, renderInline by reference type/kind (symbol = code; article, topic, link = title (absolute url); overridingTitle on node or entry; site-relative urls made absolute), codeVoice delimiter longer than inner runs, orderedList start. 45 parser tests (was 22); mutations (a) thematicBreak counted as bullet and (b) isBeta on the whole Overview each turned named tests red and were restored. Known limit: notes render before bullets, so a note that followed a bullet in the page loses its place (macos-13_1 SwiftUI Navigation). Fixture xcode-11_2 had lost the reference kind in trimming; restored from the live page.
