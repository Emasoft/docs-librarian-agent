---
trdd-id: WVPL9C17
title: Claude Code changelog search by version blocks with a semver range and a per-version cache
column: dev
status: tasked
created: 2026-10-23T04:00:11+0200
updated: 2026-11-01T03:12:09+0100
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
implementation-commits: [9b5b809, 7dae0ac, 76df9b9, 7768899]
---

# Claude Code changelog search by version blocks with a semver range and a per-version cache

## ⏵ STATE — READ THIS FIRST ON RESUME (authoritative; supersedes the body) — 2026-10-23

NEXT ACTION: all increments done; ready for acceptance (2026-11-01, verified against git). Increment 1 f29137e; 2a c4fed69; 2b ef126a2; 2c fdb189b; 2d b760e1d; 3a b69775c; 3b 6cd83eb; 4 (per-version cache, conditional fetch) 9b5b809 + review fixes 7dae0ac; 5 (/cc-changelog skill, skills/cc-changelog/SKILL.md) 76df9b9 + 7768899, reviewed, CPV skill validation 0 findings, full suite green at 7768899 (1290 passed, 14 skipped). The only open step is the acceptance review and the move out of dev (this card has no acceptance checklist yet; add one first). Decisions D1-D4 are REPLACED by E1-E7 as amended by R1-R8 (below).

## User directives (verbatim, 2026-10-23)

1. Answer to "Should the Claude Code changelog page be searchable?": "Keep it searchable".
2. "of course the changelog must be searcheable. but since it is very big, a dedicated scraper should be created that will parse each version changes as separate blocks, and offering the option to restrict the search to a certain interval of semver versions values. and jev can select the candidates among this restricted set of versions changelog blocks. also,  being the changelog a sequence of independent versions changelogs blocks, these do not need to be parsed multiple times. instead each one should be parsed into a separate file named with the semver value (i.e. ver_2_2_102.md )"
3. "the skill could hold a cache of the previous versions changelogs already scraped. but it must prevent the caching of the last 4 versions, since those are often modified in the days after the releases, sometimes even merged. so the last 4 changelogs blocks of the last 4 versions changes must not be cached but always parsed fresh."

## Orchestrator decisions (the user may veto each)

- [REPLACED by E1-E7] D1 Tool surface: a separate tool `search_claude_code_changelog(query, fromVersion?, toVersion?)` (inclusive semver bounds, both optional). Reason: version blocks have their own id shape and filter; keeping them out of `search_claude_code_docs` keeps that tool's pool and payload small. The user did not pick between this and an option on docs search; revisit if they prefer the option.
- [REPLACED by E1-E7] D2 `search_claude_code_docs` stops offering /docs/en/changelog.md as a candidate (the 1,090,205 B page would otherwise be 109 scoring windows); direct read of the page and of its bare-slug intro still works. This supersedes the increment-8 part of TRDD-WXJTXCAY work order section 7 rule 6.
- [REPLACED by E1-E7] D3 Cache location: the OS user cache directory (macOS ~/Library/Caches/apple-docs-mcp/cc-changelog/, else $XDG_CACHE_HOME or ~/.cache), one file per version named ver_<major>_<minor>_<patch>.md (2.1.308 -> ver_2_1_308.md). This is a user-directed exception to TRDD-WXJTXCAY's Exclusion "local/disk corpora or stale caches/fallbacks", limited to changelog version blocks.
- [REPLACED by E1-E7] D4 Freshness: every search fetches the live changelog (cache-busted, as every page fetch). The fresh page's version list is authoritative: a version absent from it is never a candidate, even if a cached file exists. The newest 4 versions on the fresh page are always parsed from it and never written to the cache (directive 3). An older version is read from its cache file when present, else parsed from the fresh page and written. A failed fetch fails the search; cached files are never served as a fallback.

## Facts (cached copy, 2026-10-23; see also Measured facts below)

- The page is generated from the GitHub CHANGELOG.md. 428 version blocks, newest 2.1.308, oldest 0.2.21. Each block starts with a line `**X.Y.Z**`, then a date line, then bullets, sometimes grouped under `**Added**` / `**Changed**` / `**Fixed**` lines. The page says long releases have collapsed lists, so MDX wrappers may occur: measure before designing the parser.

## Open, to settle in the design

- Parser edge cases: collapsed-list MDX, a version line inside a fence, pre-release or 4-part versions, a merged block.
- Block id format (public once emitted), scoring windows for an oversized block, Jev row shape, response budget.
- Cache write safety (atomic write, concurrent processes), cache size, and whether a corrupt cache file fails the search.

## Approval log

- 2026-10-23T04:00:11+0200 — MANDATE issued by main-agent@apple-docs-mcp (min-approval-requirement: none). Pre-approved: issuer authority >= required approver. No approval request was sent.

## Directive 4 (USER, verbatim, 2026-10-23)

"i told you how it works. find the best solution to offer the user and the agent a good range of options while optimizing to avoid jev having to check every changelog version block every time." Then: "ask the advisor". The orchestrator consulted the advisor; the decisions below replace D1-D4 and are orchestrator decisions under this directive (the user may veto any).

## Measured facts (2026-10-23)

- code.claude.com/docs/en/changelog.md ignores Range (200, full 1,102,138 B raw, before stripping; 1,090,205 B after stripping), answers If-Modified-Since with 200 (no 304), sends cache-control max-age=0 and last-modified; gzip transfer is 379,466 B. So the docs page is a full download on every call.
- The page says it is generated from GitHub CHANGELOG.md. raw.githubusercontent.com/anthropics/claude-code/main/CHANGELOG.md returns 1,081,887 B with an ETag, answers If-None-Match with 304 and 0 bytes, uses `## X.Y.Z` headings (429 versions), and was one version AHEAD of the docs page (2.1.309 vs 2.1.308).
- Docs page: 428 blocks `**X.Y.Z**`, every block has a date line, 333 category lines (Added/Changed/Fixed...), bullet tags `[VSCode]` 411, `[Claude Tag]` 200, `[Cloud sessions]` 56, `[Claude Code on the web]` 52, `[Code Review]` 50.
- Splitting the page costs milliseconds; the costs are the download and Jev scoring.

## Decisions (replace D1-D4)

- E1 Scope, not ranking: the card's Exclusion "BM25 or unapproved pre-ranking" stays in force. Jev's load is cut only by deterministic, caller-visible filters, never by a hidden query-derived prefilter.
- E2 Filters, all optional and combinable: fromVersion/toVersion (inclusive semver; a partial "2.1" means 2.1.0 to the last 2.1.x), version (exact), latest (the N highest versions), fromDate/toDate (release dates), tags (bullet tags such as VSCode, Claude Tag), categories (Added, Changed, Fixed, ...). Tag and category filters keep only matching bullets; a block left with none drops out before Jev.
- E3 Bounded default: with no range filter, search the latest N versions, not all 428; the response states the range actually searched; allVersions: true is the explicit opt-out. N is set by measurement against the pass-2 payload budget (WXJTXCAY obligation k), not guessed. [AMENDED by R2: the widen hint is mandatory]
- E4 Row = one version block; ids in their own namespace (ver_2_1_308), never in the docs id space where `changelog` is the page intro. A block over the 12 KiB row cap splits with the 7b scoring windows, prefix = version and date line.
- E5 Tool: search_claude_code_changelog with the E2 filters. D2 is REVERSED: search_claude_code_docs keeps the changelog page as a pass-1 candidate (one index row), so "Keep it searchable" stays true there; if Jev selects it, docs search does not score its 109 windows but routes to the version-block path with the E3 default (exact routing decided in the work order). [OVERRIDDEN by R1: docs search returns a pointer, never routes]
- E6 Cache (directive 3): OS user cache dir (macOS ~/Library/Caches/apple-docs-mcp/cc-changelog/, else $XDG_CACHE_HOME or ~/.cache), ver_X_Y_Z.md per version; it lives in the MCP server, not in the skill (the skill in increment 10 wraps the tools). Newest 4 = the 4 highest semver values on the fresh source, never written. The fresh source's version list is authoritative (a version absent from it is never a candidate). Every cached block is hashed against its fresh counterpart and rewritten on mismatch whenever a full body is in hand (every 200 response). [AMENDED by R3: on a GitHub 304 older blocks are read from cache unparsed] A failed fetch fails the search; cached files are never a fallback. This is a user-directed exception to WXJTXCAY's "local/disk corpora or stale caches/fallbacks" Exclusion, limited to changelog version blocks and to these rules.
- E7 DECIDED 2026-11-01 (D-E7): source. Fetching GitHub raw CHANGELOG.md with If-None-Match makes the cache pay (304 = no download, no parse) and is fresher than the docs page, but changes the corpus source from code.claude.com. Decided 2026-11-01: the docs page, with If-Modified-Since (D-E7); GitHub not used.

## Still to measure before the work order

Largest single block and the block size distribution; whether versions are in strictly descending semver order on both sources; pre-release or 4-part versions; collapsed-list MDX wrappers inside blocks; the same counts on the GitHub source.

## Review amendments (2026-10-23; they override E2-E7 where they differ)

- R1 (E5) Docs search never routes. When Jev selects the changelog page in search_claude_code_docs, the result is the page plus a pointer: "use search_claude_code_changelog with fromVersion/toVersion, fromDate/toDate or latest". Reason: routing would silently search only the default range, so a question about a 1.0.x feature would get no answer and no reason.
- R2 (E3) Every changelog response states the range actually searched and how to widen it ("searched X to Y (latest N); pass allVersions: true or a range for older versions"); the tool description states the default. A test pins the sentence.
- R3 (E6) Honest cache value. With the docs page as source, every call downloads and parses every block, so the files save nothing; they exist to conform to directive 3 and for the GitHub path. With the GitHub source (E7): on 304, older blocks are read from cache without re-parsing and only the newest 4 are taken fresh; on 200, every block is re-parsed (the body is in hand) and every cached file that differs is rewritten. One source per call, never mixed; GitHub can be ahead of the docs page (2.1.309 vs 2.1.308), so the newest 4 are computed on the source actually fetched.
- R4 (E2) Tags: a tag is the leading bracketed token right after a bullet marker (the docs page escapes the opening bracket as `\[`), matched as a whole token, ignoring case (vscode matches [VSCode]; code does not match [Code Review]; a multi-word tag is given whole, as Claude Tag); unbracketed prefixes such as "Self-hosted runner:" are not tags; the measured tag list goes in the tool description. A bullet is kept whole with its nested lines (7b list rules). A block with no category lines drops out under any category filter.
- R5 (E2) Dates: parsed in the format "Month D, YYYY" (as measured), compared as calendar dates with no timezone; an unparseable date line fails the search.
- R6 (E4) Ids derive from the version string only, so they are the same on either source; pre-release and 4-part versions still need a naming rule (open).
- R7 (E7) Choosing GitHub also relaxes TRDD-WXJTXCAY's per-call cache-busting rule for this one fetch (If-None-Match instead of a cache-busting query); the user's decision covers both.
- R8 (2026-10-27, E2 order) Filters apply in three steps: (1) version-set scope (version, fromVersion/toVersion, fromDate/toDate) selects versions; (2) latest takes the N highest of that set; (3) tag and category filters keep matching bullets inside those N and drop versions left empty. Improved is a measured category beyond E2's list.

## Obligations from other cards

When search_claude_code_changelog is built, switch the search_claude_code_docs changelog pointer line (today it names get_claude_code_doc_content with the changelog URL, assembled in src/tools/cc-docs/cc-docs-assemble.ts) to the new tool. Source: TRDD-WXJTXCAY increment 8 work order D4, landed at a415721.
MET (increment 2d): the docs-search changelog pointer now names search_claude_code_changelog and get_claude_code_changelog.

## User directive 5 (verbatim, 2026-10-27)

"make it to return only the requested versions changelog."

## Increment 1 (2026-10-27)

Increment 1 ships get_claude_code_changelog, a deterministic reader (latest N, one version, or a fromVersion/toVersion range): no Jev, no cost, no cache. Pending commit.
Any direct read of the changelog (get_claude_code_doc_content on the changelog URL, with or without sectionId) is refused with a pointer to it, because the page has no headings so its only section is the whole page; the search pointer line names it.
Tool name chosen as a get_ sibling of a future search_claude_code_changelog (same get_/search_ pairing as the docs tools).
DEFERRED, not met: per-version files and the newest-4 cache rule (directives 2 and 3); no cache exists, so directive 3 holds only vacuously. E7 (GitHub source) stays open. Partial versions like "2.1" as range bounds: done in increment 2c; on today's page nearly every version is 2.1.x, so a "2.1" bound covers almost the whole page.

## Decisions 2026-11-01

Authority (2026-11-01): USER: "i gave you full autonomy. decide by yourself. base your decisions on verified facts." and, about the human_review cards, USER: "do the reviews yourself." Decided by main-agent@apple-docs-mcp under that grant.
- D-E7: the source stays the code.claude.com docs page; increment 4 uses a conditional fetch (If-Modified-Since with the cached Last-Modified). Measured 2026-11-01 on the bare URL: 304 with 0 bytes. GitHub raw CHANGELOG.md also answers If-None-Match with 304, but would change the corpus source, so it is not used. Condition: before increment 4, test If-Modified-Since with the exact request the fetcher sends (its cache-busting query); if that returns 200, this one fetch drops the cache-busting query (R7 applies the same way to this source).
- D-RANGE: the default range (newest 50 versions) is confirmed unchanged.
- Increment 4 is unblocked.
- D-E7 condition verified 2026-11-01 with the exact request shape (?cb=<random>, Cache-Control: no-cache): If-Modified-Since = current Last-Modified got 304 with 0 B, twice; one day older got 200 with 1,151,295 B. The cache-buster stays.
- USER 2026-11-01, verbatim: "as cc-docs-search skill cames with the companion skill `/cc-changelog <semver version or version interval, empty to get the most recent version>`". Recorded as increment 5: the companion skill /cc-changelog (argument: one semver version, or a version interval; empty means the most recent version), backed by the changelog search tool. Checked 2026-11-01: no cc-changelog skill exists in the repo yet (TRDD-U2RD1RG6, Context).
- E7 amendment (directive 3 vs a 304), decided 2026-11-01 by main-agent. Directive 3 verbatim: "the skill could hold a cache of the previous versions changelogs already scraped. but it must prevent the caching of the last 4 versions, since those are often modified in the days after the releases, sometimes even merged. so the last 4 changelogs blocks of the last 4 versions changes must not be cached but always parsed fresh." A 304 has no body, so the newest 4 cannot be parsed fresh from it. Reading chosen: no file is ever written for the newest 4, and a request that selects any of them is sent WITHOUT If-Modified-Since (always a 200, parsed fresh); only a request whose selection holds no newest-4 version is sent conditionally, and a 304 then serves it from cache files. The selection is planned from a small manifest (version list and date lines, no block text) stored from the last 200. Consequence stated plainly: the default newest-50 search and every latest-N search always download; the conditional fetch pays only for ranges wholly older than the newest 4. Details: design/tasks/WVPL9C17-inc4-work-order.md.
- E7 amendment revision (review finding MAJOR: the newest 4 were never served from a 304), decided 2026-11-01 by lean-worker under the main-agent decision rule. Decisive words of directive 3, verbatim: "it must prevent the caching of the last 4 versions" and "must not be cached but always parsed fresh". These words forbid any retained copy of the newest 4 (disk or memory) and require parsing from a freshly downloaded page, so the STRICT reading is adopted and the per-process reading (reuse from memory on a 304) is rejected: a 304 proves only that the page is unchanged, not that blocks parsed in an earlier call are "parsed fresh". Consequence: a range that includes the newest 4 (default newest 50, every latest N) sends ONE unconditional request from the start, never a conditional request followed by a second one; the conditional fetch and the cache serve only ranges that exclude the newest 4. At most 1 page request per call; cold start = 1 unconditional fetch; every cache file written atomically (tmp plus rename, manifest last); body sha256 compared on an unchanged Last-Modified; fail fast with no stale fallback. Fetch call confirmed at src/tools/cc-docs/live-index.ts:556. Details: design/tasks/WVPL9C17-inc4-work-order.md sections 1 and 3a.
- R3 amendment (2026-11-01, round-2 review): With the docs-page source and If-Modified-Since, ranges that exclude the newest 4 are served from files on a 304 (0 B downloaded); ranges that include them download in full. Bad cache state found before the request is a cold start (one unconditional request, cache rewritten, one log line); any failure after the request fails fast. Details: design/tasks/WVPL9C17-inc4-work-order.md section 3a.
Accepted residual risk: if the docs page changes without Last-Modified advancing, a 304 can serve a block that a merge just moved into the newest 4; the body-hash check catches it on the next 200.
