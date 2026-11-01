---
trdd-id: U2RD1RG6
title: Apple SDK changelog skills for every Apple platform
column: design
status: tasked
created: 2026-11-01T01:31:58+0100
updated: 2026-11-01T03:36:41+0100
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
