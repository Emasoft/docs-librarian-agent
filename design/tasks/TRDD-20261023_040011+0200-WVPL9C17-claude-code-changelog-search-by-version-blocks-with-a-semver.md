---
trdd-id: WVPL9C17
title: Claude Code changelog search by version blocks with a semver range and a per-version cache
column: backburner
status: tasked
created: 2026-10-23T04:00:11+0200
updated: 2026-10-23T04:00:11+0200
current-owner: main-agent@apple-docs-mcp
created-by: main-agent@apple-docs-mcp
task-type: feature
min-approval-requirement: none
assignee: main-agent@apple-docs-mcp
mandate: true
mandated-by: none
approved: true
approval-judge: main-agent@apple-docs-mcp
approval-datetime: 2026-10-23T04:00:11+0200
---

# Claude Code changelog search by version blocks with a semver range and a per-version cache

## ⏵ STATE — READ THIS FIRST ON RESUME (authoritative; supersedes the body) — 2026-10-23

NEXT ACTION: design (work order with measured facts) after TRDD-WXJTXCAY increment 8 lands; this card reuses its Jev pass-2 and scoring windows. Nothing built yet.

## User directives (verbatim, 2026-10-23)

1. Answer to "Should the Claude Code changelog page be searchable?": "Keep it searchable".
2. "of course the changelog must be searcheable. but since it is very big, a dedicated scraper should be created that will parse each version changes as separate blocks, and offering the option to restrict the search to a certain interval of semver versions values. and jev can select the candidates among this restricted set of versions changelog blocks. also,  being the changelog a sequence of independent versions changelogs blocks, these do not need to be parsed multiple times. instead each one should be parsed into a separate file named with the semver value (i.e. ver_2_2_102.md )"
3. "the skill could hold a cache of the previous versions changelogs already scraped. but it must prevent the caching of the last 4 versions, since those are often modified in the days after the releases, sometimes even merged. so the last 4 changelogs blocks of the last 4 versions changes must not be cached but always parsed fresh."

## Orchestrator decisions (the user may veto each)

- D1 Tool surface: a separate tool `search_claude_code_changelog(query, fromVersion?, toVersion?)` (inclusive semver bounds, both optional). Reason: version blocks have their own id shape and filter; keeping them out of `search_claude_code_docs` keeps that tool's pool and payload small. The user did not pick between this and an option on docs search; revisit if they prefer the option.
- D2 `search_claude_code_docs` stops offering /docs/en/changelog.md as a candidate (the 1,090,205 B page would otherwise be 109 scoring windows); direct read of the page and of its bare-slug intro still works. This supersedes the increment-8 part of TRDD-WXJTXCAY work order section 7 rule 6.
- D3 Cache location: the OS user cache directory (macOS ~/Library/Caches/apple-docs-mcp/cc-changelog/, else $XDG_CACHE_HOME or ~/.cache), one file per version named ver_<major>_<minor>_<patch>.md (2.1.308 -> ver_2_1_308.md). This is a user-directed exception to TRDD-WXJTXCAY's Exclusion "local/disk corpora or stale caches/fallbacks", limited to changelog version blocks.
- D4 Freshness: every search fetches the live changelog (cache-busted, as every page fetch). The fresh page's version list is authoritative: a version absent from it is never a candidate, even if a cached file exists. The newest 4 versions on the fresh page are always parsed from it and never written to the cache (directive 3). An older version is read from its cache file when present, else parsed from the fresh page and written. A failed fetch fails the search; cached files are never served as a fallback.

## Facts (cached copy, 2026-10-23)

- The page is generated from the GitHub CHANGELOG.md. 428 version blocks, newest 2.1.308, oldest 0.2.21. Each block starts with a line `**X.Y.Z**`, then a date line, then bullets, sometimes grouped under `**Added**` / `**Changed**` / `**Fixed**` lines. The page says long releases have collapsed lists, so MDX wrappers may occur: measure before designing the parser.

## Open, to settle in the design

- Parser edge cases: collapsed-list MDX, a version line inside a fence, pre-release or 4-part versions, a merged block.
- Block id format (public once emitted), scoring windows for an oversized block, Jev row shape, response budget.
- Cache write safety (atomic write, concurrent processes), cache size, and whether a corrupt cache file fails the search.

## Approval log

- 2026-10-23T04:00:11+0200 — MANDATE issued by main-agent@apple-docs-mcp (min-approval-requirement: none). Pre-approved: issuer authority >= required approver. No approval request was sent.
