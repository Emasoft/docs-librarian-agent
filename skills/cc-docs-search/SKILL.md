---
name: cc-docs-search
description: Looks up the official Claude Code documentation (https://code.claude.com/docs/llms.txt) through the apple-docs MCP server instead of answering from memory. Use when the user asks how a Claude Code feature, setting, hook, plugin, skill, subagent, MCP server configuration, CLI flag, slash command or environment variable works, or what the docs say about it. Do not use for Apple, Swift or Xcode documentation (use apple-docs-search), for general programming questions, or for anything outside code.claude.com.
---

# Claude Code documentation search

Verify Claude Code behaviour with the three `apple-docs` MCP tools rather than from memory, and cite the page URL plus breadcrumb (page title and heading path) of every section you rely on. In Claude Code the tools are named `mcp__plugin_emasoft-apple-documentation-plugin_apple-docs__<tool>`.

The docs are always read live: every search re-reads https://code.claude.com/docs/llms.txt and fetches every selected page live. Never describe the index as cached, static or obtained once, and never answer from a remembered copy of it; search again instead. Only the Jev relevance scores are reused: an identical search in the same server session is answered from cached scores, so read the results you have rather than repeating a search.

## Decision flow

1. Question about a Claude Code feature, setting, hook, plugin, skill, subagent, MCP, CLI flag or environment variable: `search_claude_code_docs` with a specific term.
2. Read the best result: call `get_claude_code_doc_content` with the page URL and, to read one section, its `sectionId`. The `sectionId` of a level-2 heading that has level-3 subsections returns only its lead (the text before the first subsection); each subsection has its own `sectionId`. Without `sectionId` it returns the whole page, except for the changelog, which it refuses with or without `sectionId` (see Changelog).
3. Empty result: search again with a more specific identifier or the page name (see Writing queries).
4. A page listed as moved: see Failure behaviour.
5. A Jev error: see Error recovery.

## Tool routing

| Need | Tool | Key parameters |
|---|---|---|
| Find sections of the Claude Code docs | `search_claude_code_docs` | `query`, `maxPages` (default 5), `maxResults` (default 5) |
| Read a page or one section | `get_claude_code_doc_content` | `url` (required), `sectionId` |
| Read specific Claude Code versions from the changelog | `get_claude_code_changelog` | exactly one of `latest` (1 to 20), `version` (X.Y.Z), or `fromVersion` / `toVersion` (inclusive range of X.Y.Z or X.Y bounds; a partial X.Y covers every X.Y.z); optional `fromDate` / `toDate` (YYYY-MM-DD, inclusive; enough on their own), optional `tags` / `categories` (keep only matching bullets; see below); optional `source` `extended` (unofficial Piebald-AI changelog) with `badges` and a 1-based `page` |
| Find Claude Code versions in the changelog by meaning | `search_claude_code_changelog` | `query` (required), at most one of `latest` (any N >= 1), `version`, `fromVersion` / `toVersion`, `allVersions` (default: newest 50 versions), optional `fromDate` / `toDate` (YYYY-MM-DD, inclusive; a date bound replaces the default newest 50), optional `tags` / `categories` (keep only matching bullets; see below), `maxResults` (1 to 20, default 5, counts versions) |

- `maxResults` counts SECTIONS (units) returned; `maxPages` counts PAGES fetched and searched. Both take whole numbers from 1 to 20; any other value is an error, not silently cut. `maxPages` up to 5 always fits; above 5 the search may fail with a pool-cap error (see Error recovery).
- The query is limited to 2,000 characters counted after JSON encoding (a quote, backslash, newline or tab counts twice, other control characters six times). A longer query is rejected before any request is made.
- Results are sections with sectionIds. Copy a sectionId verbatim from a result; never construct one. A context lead (the parent section intro) may precede a subsection and does not count toward `maxResults`. Sections that do not fit the 50,000-character response limit are listed with a ready `get_claude_code_doc_content` instruction. An over-budget section whose selected windows fit is partly shown: whole windows only, each labelled with its window number and score, and the section is still listed for a full read. That partial view is a SAMPLE of Jev's picks, not the complete list; for the full list read the listed section. The counts line counts a partly shown section as both visible and omitted. A list query's response can be close to 50,000 characters, and Claude Code saves a result over 50,000 characters to a file.
- `get_claude_code_doc_content` needs a URL that starts with `https://code.claude.com/docs/en/` and ends in `.md`, as returned by the search. The bare page slug as `sectionId` (for example `hooks` or `agent-sdk/typescript`) reads the page intro, the text before the first section, when the page has text before its first section; otherwise the read is NOT_FOUND. The changelog is refused (see Changelog).
- The changelog is never searched by section. When it matches, the response carries a pointer line naming `search_claude_code_changelog` and `get_claude_code_changelog`.

## Requirements: Jev is mandatory

`search_claude_code_docs` REQUIRES Jev, which is on by default when a key is found: `OPENROUTER_API_KEY` is used if set, else `TYPESAFE_API_KEY`; or set `APPLE_DOCS_MCP_JEV_PROVIDER` to `typesafe`, `openrouter` or `gateway` plus that provider's key (`TYPESAFE_API_KEY`, `OPENROUTER_API_KEY` or `JEV_GATEWAY_API_KEY`; `gateway` is used only when set explicitly and also needs `JEV_GATEWAY_URL`). `APPLE_DOCS_MCP_JEV_RERANK=0` turns Jev off whatever keys exist; with no key found, Jev is off too. When Jev is off, the search fails at once, before any request. There is NO unranked fallback: when a Jev call fails, the whole search fails. Any key in the environment means each search spends Jev credit (see Cost and latency). `get_claude_code_doc_content` and `get_claude_code_changelog` do not use Jev.

## Changelog

The changelog page is about 1.1 MB, so `get_claude_code_changelog` returns only the version blocks you ask for, verbatim and newest first. It is a deterministic read of the live page: no Jev, no cost. Versions older than the newest 4 are cached per version on disk and re-validated with a conditional request (a 304 means no download); the newest 4 are never cached and are always parsed from a freshly downloaded page, so a request that includes any of them (every `latest` N, and the default newest-50 search) downloads the whole page. Use exactly one mode: `latest` N (the newest N versions), `version` (one exact X.Y.Z), or `fromVersion` / `toVersion` (an inclusive range; either bound may be left out). A range bound may be partial: `fromVersion` "2.1" starts at 2.1.0 and `toVersion` "2.1" ends at the last 2.1.z, while `version` must stay an exact X.Y.Z. Versions that do not fit the 50,000-character response limit are named in a closing line with a ready `get_claude_code_changelog` call for the rest. Any `get_claude_code_doc_content` read of the changelog URL, with or without `sectionId`, is refused with a pointer to this tool. Like every docs tool it re-reads the live index first, so it fails when the index cannot be fetched (retry later). Add `fromDate` / `toDate` (YYYY-MM-DD, both inclusive, release dates as printed on the page) to keep only the versions released in those dates: they are enough on their own, or narrow the one mode as an AND (`latest` then means the newest N inside the dates).

`search_claude_code_changelog` finds versions by meaning instead of by number: one Jev pass scores the version blocks (a block over the row cap is scored as several windows) and the best VERSIONS come back, each shown whole when it fits the response limit, else by its selected windows, else only as a listing line with a ready `get_claude_code_changelog {"version": "X.Y.Z"}` call. Scope: with no mode it searches the newest 50 versions, and the first line of the response says which versions were searched; pass `allVersions: true`, a `fromVersion` / `toVersion` range, `latest` N or one `version` to change that (at most one of them). `maxResults` (1 to 20, default 5) counts VERSIONS; fewer can come back when Jev selected windows of fewer distinct versions. It requires Jev. Cost, measured 2026-10-27: about 0.6 cents per default search, about 1.3 to 1.5 cents with `allVersions: true`. `fromDate` / `toDate` (YYYY-MM-DD, inclusive) restrict the search to versions released in those dates; a date bound is a scope on its own, so it replaces the default newest 50, and it narrows any one version mode as an AND.

`tags` and `categories` (both on `get_claude_code_changelog` and `search_claude_code_changelog`) keep only the matching bullets of the versions chosen by the scope; they are not modes and run after the scope and the `latest` cut (so `latest` 10 with `tags` ["VSCode"] is the VSCode bullets of the newest 10 versions, and versions left with none are dropped). A tag is the bracketed word at the start of a bullet, matched as a whole word ignoring case ("Code" does not match [Code Review]; "VSCode:" without brackets is not a tag); the tags on the page as of 2026-10-27 are VSCode, Claude Tag, Cloud sessions, Code Review, Claude Code on the web, Remote Control, SDK, IDE and Windows, and an unknown tag is accepted. A category is Added, Changed, Improved or Fixed (case-insensitive; "Fixed" also matches the page headings "N bug fixes" and "Improved" matches "N improvements"); a bullet's category is the nearest heading above it, and a version with no category headings at all (most older versions and a few recent ones: 253 of 432 on 2026-10-27) never matches a category filter, which the response says plainly: search those versions without `categories`. With both, a bullet must match both. When nothing matches the error is NOT_FOUND and, for tags, lists the tags present in the versions searched. In the search, Jev scores only the kept bullets; with the default newest 50 only those 50 are filtered, and the response says how many matched.

## Writing queries

- Specific identifiers and plain questions about one feature work: in the 2026-10-27 measurement, `PreToolUse hook`, `plugin.json`, `CLAUDE_CODE_AUTO_COMPACT_WINDOW` and "how can a subagent be restricted to a subset of tools" each returned matching sections. The tool's own examples are `hooks`, `subagents`, `settings` and `MCP configuration`.
- List-style queries such as "all slash commands" show the selected windows of a big reference table, labelled `[partly shown: windows ...]` with each window's number and score. That is a SAMPLE of Jev's picks, not the whole list. For the complete list read the section with the instruction listed under the omitted sections (`get_claude_code_doc_content` with the page URL and `sectionId`). Such a response can be close to 50,000 characters, and Claude Code saves a result over 50,000 characters to a file.
- Raise `maxResults` or `maxPages` only when the first search missed; the defaults of 5 are enough for a single-feature question. `maxPages` up to 5 always fits; a higher value (up to 20) may fail with a pool-cap error (more than 1,024 scoring windows or a payload over 4 MiB): on that error, retry with fewer pages or a narrower query.

## Cost and latency

Measured on 2026-10-27, one run of 9 queries at the default and at 20/20 limits: a search costs under 1.5 cents (median 0.6 to 0.8 cents, maximum 1.3 cents) and the call took about 1.5 to 4.5 seconds. Both depend on the network and the Jev provider. Most of the cost is the second Jev pass over page sections. The whole call has a 120 s deadline and fails as a whole with `TIMEOUT`.

## Failure behaviour

- A selected page that redirects off code.claude.com is listed as moved, with its new address (shortened to 200 characters), and the search continues on the other pages. `get_claude_code_doc_content` cannot read the moved page, because its address is not on code.claude.com: report the new address to the user, or open it with a general web tool if one is available.
- Any other selected-page fetch failure fails the whole search. Results are never silently partial: moved pages and sections over the response limit are listed explicitly.

## Error recovery

- `Claude Code docs search: the query is N characters once JSON-encoded ... above the 2000 limit`: shorten the query.
- `maxPages` or `maxResults` outside 1 to 20 is rejected: use a whole number from 1 to 20.
- `Claude Code docs pass 2: ... is N, above the cap (...)` (`INVALID_INPUT`): `maxPages` above 5 selected too much text. Retry with fewer pages (5 or fewer) or a narrower query.
- `Claude Code docs search requires Jev, which is off: APPLE_DOCS_MCP_JEV_RERANK=0 turns it off, or no provider key was found (set APPLE_DOCS_MCP_JEV_PROVIDER and its key, or OPENROUTER_API_KEY or TYPESAFE_API_KEY).`: a configuration problem. Tell the user to set a provider key and unset `APPLE_DOCS_MCP_JEV_RERANK=0`; do not retry.
- `Jev selection failed: ...` with a configuration cause (`APPLE_DOCS_MCP_JEV_RERANK must be 0 or 1 (got "...")`, `APPLE_DOCS_MCP_JEV_RERANK=1 needs a provider: ...`, `APPLE_DOCS_MCP_JEV_PROVIDER must be one of ... (got "...")`, `provider "..." needs <KEY> to be set`, or an HTTP 401 or 403 from the provider): a configuration problem. Tell the user which variable to set or check; do not retry.
- `Jev selection failed: ...` with any other cause (rate limit, server error, timeout after the built-in retries): retry at most once later; if it fails again, report it.
- `exceeded the whole-tool deadline` (`TIMEOUT`): retry at most once with a smaller `maxPages`; if it times out again, report it.
- Empty result: not an error; retry with a more specific term or the page name.
- To read the changelog for one version, an interval or the newest version, the user can invoke the companion skill `/cc-changelog`.
