---
name: dla-cc-docs-search
description: Looks up the official Claude Code documentation (https://code.claude.com/docs/llms.txt) through the apple-docs MCP server instead of answering from memory. Use when the user asks how a Claude Code feature, setting, hook, plugin, skill, subagent, MCP server configuration, CLI flag, slash command or environment variable works, or what the docs say about it. Do not use for Apple, Swift or Xcode documentation (use dla-apple-docs-search), for general programming questions, or for anything outside code.claude.com.
---

# Claude Code documentation search

Verify Claude Code behaviour with the four `apple-docs` MCP tools in the Tool routing table rather than from memory, and cite the page URL plus breadcrumb (page title and heading path) of every section you rely on. In Claude Code the tools are named `mcp__plugin_docs-librarian-agent_apple-docs__<tool>`.

The docs are read live where it matters. Every search fetches the index https://code.claude.com/docs/llms.txt live. The page text comes from llms-full.txt (about 11 MB), which is cached on disk and revalidated with If-Modified-Since on every call; a cold start downloads it. Pages are not fetched one by one. Never answer from a remembered copy of the docs; search again instead. Only the Jev relevance scores are reused: an identical search in the same server session is answered from cached scores, so read the results you have rather than repeating a search.

## Decision flow

1. Question about a Claude Code feature, setting, hook, plugin, skill, subagent, MCP, CLI flag or environment variable: `search_claude_code_docs` with a specific term.
2. Read the `Best match` line, then the #1 window in the answer. Read the report line ranges listed per section, or grep the report file, for the full text. Call `get_claude_code_doc_content` only for a section that is not in the report; give it the page URL and the `sectionId`. The `sectionId` of a level-2 heading that has level-3 subsections returns only its lead (the text before the first subsection). Without `sectionId` it returns the whole page, except for the changelog, which it refuses (see Changelog).
3. `Best match: weak` or `none`: read the pointed report lines before concluding, then search again with a more specific identifier or the page name (see Writing queries).
4. A failed search: see Failure behaviour.
5. A Jev error: see Error recovery.

## Tool routing

| Need | Tool | Key parameters |
|---|---|---|
| Find sections of the Claude Code docs | `search_claude_code_docs` | `query`, `maxPages` (1 to 10, default 3), `maxResults` (1 to 20, default 5) |
| Read a page or one section | `get_claude_code_doc_content` | `url` (required), `sectionId` |
| Read specific Claude Code versions from the changelog | `get_claude_code_changelog` | exactly one of `latest` (1 to 20), `version` (X.Y.Z), or `fromVersion` / `toVersion` (inclusive range of X.Y.Z or X.Y bounds; a partial X.Y covers every X.Y.z); optional `fromDate` / `toDate` (YYYY-MM-DD, inclusive; enough on their own), optional `tags` / `categories` (keep only matching bullets; see below); optional `source` `extended` (unofficial Piebald-AI changelog) with `badges` and a 1-based `page` |
| Find Claude Code versions in the changelog by meaning | `search_claude_code_changelog` | `query` (required), at most one of `latest` (any N >= 1), `version`, `fromVersion` / `toVersion`, `allVersions` (default: newest 50 versions), optional `fromDate` / `toDate` (YYYY-MM-DD, inclusive; a date bound replaces the default newest 50), optional `tags` / `categories` (keep only matching bullets; see below), optional `source` `extended` (unofficial Piebald-AI changelog) with `badges`, `maxResults` (1 to 20, default 5, counts versions) |

- `maxResults` (1 to 20, default 5) counts the sections listed in the answer. `maxPages` (1 to 10, default 3) counts the pages the Jev page pass keeps; the BM25 sections are added regardless. Any other value is an error, not silently cut.
- The query is limited to 2,000 characters counted after JSON encoding (a quote, backslash, newline or tab counts twice, other control characters six times). A longer query is rejected before any request is made.
- Results are sections with sectionIds. Copy a sectionId verbatim from the answer or the report; never construct one.
- The answer is short: the query line; `Best match: strong | weak | none (best score X)`; `Report: <absolute path>`; one line per listed section (`page > heading path | sectionId | score | report lines A-B (best window C-D)`); the changelog pointer line when the changelog matches; the best-scoring window of section #1, verbatim and labelled as a partial view; and the Jev usage line.
- The report file is Markdown. It holds the full text of every reported section, code blocks intact and never truncated, grouped by page. It holds every section scoring at least 0.3 (at least the best one, at most 4 times `maxResults`). In the two default folders the server keeps only the newest 50 report files (`CC_DOCS_REPORTS_KEEP`): after each write it deletes the older files whose names match the report name below, and never touches any other file. A folder chosen with `reportsDir` or `APPLE_DOCS_MCP_REPORTS_DIR` is never pruned.
- The report folder is the `reportsDir` argument (an absolute folder), else `APPLE_DOCS_MCP_REPORTS_DIR` (must be absolute), else `$CLAUDE_PROJECT_DIR/reports_dev/cc-docs-search/` (which gets a `.gitignore` holding `*`, so it stays untracked in any repository; report files committed there earlier need `git rm --cached`), else `reports/cc-docs-search/` inside the cache folder `~/.cache/docs-librarian-cache` (set `DOCS_LIBRARIAN_CACHE_DIR` to move it; delete the folder to clear every cache). Pass `reportsDir` only to keep a report on purpose, for example in a tracked folder. The folder is created if missing; reports in it are never pruned (for `reportsDir` and `APPLE_DOCS_MCP_REPORTS_DIR` folders; see the previous bullet). The name is `<YYYYMMDD_HHMMSS+HHMM>-<query-slug>.md`, with `-2`, `-3` on a clash. The server reads `$CLAUDE_PROJECT_DIR` at start. MCP clients other than Claude Code do not set it and get the cache folder.
- `search_claude_code_docs` writes one report file per search, so it is not a read-only tool (its MCP `readOnlyHint` is `false`). The default folder ignores itself; if you pass `reportsDir` to a tracked folder, the reports there can be committed, so add them to that repository's `.gitignore` unless you want them kept.
- Pipeline: one Jev pass scores every page by its headings and keeps the top `maxPages` pages. The 20 best sections of the whole docs by BM25 are added. One Jev pass then scores the windows of all those sections.
- `get_claude_code_doc_content` needs a URL that starts with `https://code.claude.com/docs/en/` and ends in `.md`, as returned by the search. The bare page slug as `sectionId` (for example `hooks` or `agent-sdk/typescript`) reads the page intro, the text before the first section, when the page has text before its first section; otherwise the read is NOT_FOUND. The changelog is refused (see Changelog).
- The changelog is never searched by section. When it matches, the response carries a pointer line naming `search_claude_code_changelog` and `get_claude_code_changelog`.

## Requirements: Jev is mandatory

`search_claude_code_docs` REQUIRES Jev, which is on by default when a key is found: `OPENROUTER_API_KEY` is used if set, else `TYPESAFE_API_KEY`; or set `APPLE_DOCS_MCP_JEV_PROVIDER` to `typesafe`, `openrouter` or `gateway` plus that provider's key (`TYPESAFE_API_KEY`, `OPENROUTER_API_KEY` or `JEV_GATEWAY_API_KEY`; `gateway` is used only when set explicitly and also needs `JEV_GATEWAY_URL`). `APPLE_DOCS_MCP_JEV_RERANK=0` turns Jev off whatever keys exist; with no key found, Jev is off too. When Jev is off, the search fails at once, before any request. There is NO unranked fallback: when a Jev call fails, the whole search fails. Any key in the environment means each search spends Jev credit (see Cost and latency). `get_claude_code_doc_content` and `get_claude_code_changelog` do not use Jev.

## Changelog

The changelog page is about 1.1 MB, so `get_claude_code_changelog` returns only the version blocks you ask for, verbatim and newest first. It is a deterministic read of the live page: no Jev, no cost. Versions older than the newest 4 are cached per version on disk and re-validated with a conditional request (a 304 means no download); the newest 4 are never cached and are always parsed from a freshly downloaded page, so a request that includes any of them (every `latest` N, and the default newest-50 search) downloads the whole page. Use exactly one mode: `latest` N (the newest N versions), `version` (one exact X.Y.Z), or `fromVersion` / `toVersion` (an inclusive range; either bound may be left out). A range bound may be partial: `fromVersion` "2.1" starts at 2.1.0 and `toVersion` "2.1" ends at the last 2.1.z, while `version` must stay an exact X.Y.Z. Versions that do not fit the 50,000-character response limit are named in a closing line with a ready `get_claude_code_changelog` call for the rest. Any `get_claude_code_doc_content` read of the changelog URL, with or without `sectionId`, is refused with a pointer to this tool. Like every docs tool it re-reads the live index first, so it fails when the index cannot be fetched (retry later). Add `fromDate` / `toDate` (YYYY-MM-DD, both inclusive, release dates as printed on the page) to keep only the versions released in those dates: they are enough on their own, or narrow the one mode as an AND (`latest` then means the newest N inside the dates).

`search_claude_code_changelog` finds versions by meaning instead of by number: one Jev pass scores the version blocks (a block over the row cap is scored as several windows) and the best VERSIONS come back, each shown whole when it fits the response limit, else by its selected windows, else only as a listing line with a ready `get_claude_code_changelog {"version": "X.Y.Z"}` call. Scope: with no mode it searches the newest 50 versions, and the first line of the response says which versions were searched; pass `allVersions: true`, a `fromVersion` / `toVersion` range, `latest` N or one `version` to change that (at most one of them). `maxResults` (1 to 20, default 5) counts VERSIONS; fewer can come back when Jev selected windows of fewer distinct versions. It requires Jev. Cost, measured 2026-10-27: about 0.6 cents per default search, about 1.3 to 1.5 cents with `allVersions: true`. `fromDate` / `toDate` (YYYY-MM-DD, inclusive) restrict the search to versions released in those dates; a date bound is a scope on its own, so it replaces the default newest 50, and it narrows any one version mode as an AND.

With `source: "extended"` (the unofficial Piebald-AI changelog, CC BY 4.0) the search runs on whole item windows (6 KB): the default scope is the newest 50 versions, or fewer when the pool would pass its caps (1,024 windows, 4 MiB), and the response header names the versions searched. `badges` (`documented`, `wrong-version`, `undocumented`) keep only those items; `tags`, `categories`, `fromDate` / `toDate` and `page` are rejected with it. Cost, measured 2026-11-28 (Jev-reported): about USD 0.03 per default extended search, an estimated USD 0.04 at the caps (not measured). Each listed version has a ready `get_claude_code_changelog` call whose `page` is valid for the README revision (ETag) named in the response header.

`tags` and `categories` (both on `get_claude_code_changelog` and `search_claude_code_changelog`) keep only the matching bullets of the versions chosen by the scope; they are not modes and run after the scope and the `latest` cut (so `latest` 10 with `tags` ["VSCode"] is the VSCode bullets of the newest 10 versions, and versions left with none are dropped). A tag is the bracketed word at the start of a bullet, matched as a whole word ignoring case ("Code" does not match [Code Review]; "VSCode:" without brackets is not a tag); the tags on the page as of 2026-10-27 are VSCode, Claude Tag, Cloud sessions, Code Review, Claude Code on the web, Remote Control, SDK, IDE and Windows, and an unknown tag is accepted. A category is Added, Changed, Improved or Fixed (case-insensitive; "Fixed" also matches the page headings "N bug fixes" and "Improved" matches "N improvements"); a bullet's category is the nearest heading above it, and a version with no category headings at all (most older versions and a few recent ones: 253 of 432 on 2026-10-27) never matches a category filter, which the response says plainly: search those versions without `categories`. With both, a bullet must match both. When nothing matches the error is NOT_FOUND and, for tags, lists the tags present in the versions searched. In the search, Jev scores only the kept bullets; with the default newest 50 only those 50 are filtered, and the response says how many matched.

## Writing queries

- Specific identifiers and plain questions about one feature work. The tool's own examples are `hooks`, `subagents`, `settings` and `MCP configuration`.
- Read the `Best match` line first. `strong` means the best score is at least 0.5 and the docs probably answer the query. `weak` (at least 0.3) and `none` are indeterminate: read the pointed report lines before concluding. A band is never a verdict that the docs do not cover the topic.
- The answer shows only the best-scoring window of section #1, labelled as a partial view. For the full text, read the report line ranges listed per section, or grep the report file.
- List-style queries such as "all slash commands" are only partly shown in the answer. Read the listed report lines for the whole table.
- Raise `maxResults` (1 to 20, default 5) or `maxPages` (1 to 10, default 3) only when the first search missed. The 20 best sections of the whole docs by BM25 are added whatever `maxPages` is.

## Cost and latency

Measured on 2026-11-29 with 4 live queries (Jev-reported): a search costs 0.84 to 1.34 cents and takes 4.3 to 6.6 seconds. Two early runs took 22 seconds; their cause was not measured. The whole call has a 120 s deadline and fails as a whole with `TIMEOUT`.

## Failure behaviour

- Any fetch failure, any Jev failure, a report write failure or the 120 s deadline fails the whole search. The server serves no stale cache.
- Results are never partial and never unranked: the search either returns the whole answer and its report file or returns an error.
- There are no moved pages any more: the pages are read from llms-full.txt, not fetched one by one.

## Error recovery

- `Claude Code docs search: the query is N characters once JSON-encoded ... above the 2000 limit`: shorten the query.
- `maxPages` outside 1 to 10 is rejected, and so is `maxResults` outside 1 to 20: use a whole number in range.
- `APPLE_DOCS_MCP_REPORTS_DIR must be an absolute path`: tell the user to set it to an absolute folder or to unset it.
- `Cannot write the search report in <dir>`: the search fails. Tell the user to set `APPLE_DOCS_MCP_REPORTS_DIR` to a writable absolute folder.
- `Claude Code docs search requires Jev, which is off: APPLE_DOCS_MCP_JEV_RERANK=0 turns it off, or no provider key was found (set APPLE_DOCS_MCP_JEV_PROVIDER and its key, or OPENROUTER_API_KEY or TYPESAFE_API_KEY).`: a configuration problem. Tell the user to set a provider key and unset `APPLE_DOCS_MCP_JEV_RERANK=0`; do not retry. The error also suggests `search_apple_docs` with `select: false`, which works without Jev; that is an option only for Apple documentation, not for the Claude Code docs.
- `Jev selection failed: ...` with a configuration cause (`APPLE_DOCS_MCP_JEV_RERANK must be 0 or 1 (got "...")`, `APPLE_DOCS_MCP_JEV_RERANK=1 needs a provider: ...`, `APPLE_DOCS_MCP_JEV_PROVIDER must be one of ... (got "...")`, `provider "..." needs <KEY> to be set`, or an HTTP 401 or 403 from the provider): a configuration problem. Tell the user which variable to set or check; do not retry.
- `Jev selection failed: ...` with any other cause (rate limit, server error, timeout after the built-in retries): retry at most once later; if it fails again, report it.
- A failed fetch of the index or of llms-full.txt fails the whole search, and no stale cache is served: retry at most once later; if it fails again, report it.
- `exceeded the whole-tool deadline` (`TIMEOUT`): retry at most once with a smaller `maxPages`; if it times out again, report it.
- `Best match: weak` or `none`: not an error. Read the pointed report lines before concluding, then retry with a more specific term or the page name.
- To read the changelog for one version, an interval or the newest version, the user can invoke the companion skill `/docs-librarian-agent:dla-cc-changelog`.
