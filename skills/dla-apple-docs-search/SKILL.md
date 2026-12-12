---
name: dla-apple-docs-search
description: Looks up official Apple documentation through the apple-docs MCP server instead of answering from memory. Use when the user asks about a Swift, SwiftUI, UIKit, AppKit or Objective-C API, symbol or framework; asks "is X available on iOS N" or which OS version introduced something; asks "what replaced X" for a deprecated API; wants Human Interface Guidelines, design resources, sample code or technology overviews; or asks about WWDC sessions, transcripts or code. Do not use for general programming questions, third-party libraries, or App Store Connect and account tasks.
---

# Apple documentation search

Verify Apple API details with the `apple-docs` MCP tools rather than from memory, and cite the `developer.apple.com` URL of every page you rely on. In Claude Code the tools are named `mcp__plugin_docs-librarian-agent_apple-docs__<tool>`. Full parameters: [references/tools.md](references/tools.md). Measured outputs and examples: [references/examples.md](references/examples.md), which covers:

- Search quality
- Deprecated API to replacement
- Broad task to identifier searches
- Availability
- Reading pages
- Design
- WWDC
- Listing

## How to call a tool

Where a shell is available, search with `docs-librarian apple "NavigationStack"` (the plugin's `bin/` is on PATH). Run any other tool of this skill as `docs-librarian <tool> --flag value`; `docs-librarian help <tool>` lists its flags. Each command is a new process: caches held in memory are lost between commands, files cached on disk are kept. Without a shell, call the MCP tool of the same name.

## Decision flow

1. API, class, method, or guide: `search_apple_docs`, then `get_apple_doc_content` on the best URL.
2. Availability: `get_platform_compatibility` with `apiUrl`.
3. Deprecated API: `find_similar_apis` first; if it returns only siblings of the old API (as with `UIWebView`), run `search_apple_docs` for `<old name> replacement` and read the replacement.
4. Design or HIG: `search_apple_design_docs` with `contentType: "hig"`, then `get_apple_design_content`.
5. WWDC: `search_wwdc_content` (with `limit` and `year`), then `get_wwdc_video`.
6. Browsing: `list_technologies`, `get_sample_code`, `get_technology_overviews`, `get_documentation_updates`.
7. All symbols of one framework (for example every `Navigation*` struct): `search_framework_symbols`.

## Tool routing

| Need | Tool | Key parameters |
|---|---|---|
| Find an API or guide | `search_apple_docs` | `query`, `type` |
| Read a documentation page | `get_apple_doc_content` | `url`, `includePlatformAnalysis` |
| Inheritance, conformances, See Also | `get_related_apis` | `apiUrl` |
| OS availability | `get_platform_compatibility` | `apiUrl` |
| Alternatives | `find_similar_apis` | `apiUrl` |
| Framework list | `list_technologies` | `category`, `limit` |
| Symbols inside a framework | `search_framework_symbols` | `framework` (lowercase), `symbolType`, `namePattern`, `limit` |
| Sample projects | `get_sample_code` | `framework`, `searchQuery`, `limit` |
| Overviews, release notes | `get_technology_overviews`, `get_documentation_updates` | `searchQuery`, `technology` |
| HIG and design pages | `search_apple_design_docs`, `get_apple_design_content` | `query`, `contentType`, `url` |
| Design resources | `list_apple_design_resources`, `download_apple_design_resource` | `searchQuery`, `resourceId` |
| WWDC | `search_wwdc_content`, `list_wwdc_videos`, `get_wwdc_video`, `get_wwdc_code_examples`, `find_related_wwdc_videos`, `browse_wwdc_topics`, `list_wwdc_years` | `query`, `year`, `videoId`, `limit` |

Also available: `resolve_references_batch` (resolve types a page references) and `get_apple_design_examples`. Claude Code documentation is served separately by `search_claude_code_docs`, `get_claude_code_doc_content`, `get_claude_code_changelog` and `search_claude_code_changelog`; for those questions use the `dla-cc-docs-search` skill, which covers the live index, limits, the Jev requirement, cost and error recovery.
Apple's own SDK release notes are served by `get_apple_sdk_changelog`. To read the notes of one version, a series, an interval or the newest, the user can invoke the companion skills `/docs-librarian-agent:dla-apple-ios-sdk-changelog`, `/docs-librarian-agent:dla-apple-ipados-sdk-changelog`, `/docs-librarian-agent:dla-apple-macos-sdk-changelog`, `/docs-librarian-agent:dla-apple-watchos-sdk-changelog`, `/docs-librarian-agent:dla-apple-tvos-sdk-changelog`, `/docs-librarian-agent:dla-apple-visionos-sdk-changelog`, `/docs-librarian-agent:dla-apple-xcode-sdk-changelog`, `/docs-librarian-agent:dla-apple-swift-sdk-changelog` (the Swift toolchain notes, read from the Xcode notes) and `/docs-librarian-agent:dla-apple-safari-sdk-changelog`; the tool also filters by framework and kind.

## Writing queries

- A task that spans several APIs or steps (for example web view, loading, script injection, URL building): first break it into the 2-5 APIs or frameworks involved and run one short identifier-level search for each, in parallel, then read the best pages. A single long multi-part sentence can return mostly delegate-method noise, and Jev cannot recover pages the search never returned. A single-concept question in plain English is fine as one search. See the worked example in [references/examples.md](references/examples.md).
- The search has no platform filter; do not add "for iOS" to the query. Check availability with `get_platform_compatibility` or `includePlatformAnalysis` instead.
- Use symbol or framework names: `NavigationStack`, `SwiftUI List`, `URLSession authentication`. Vague phrases such as `how to make a list` still work but return tutorials after the main hit.
- `search_apple_docs` takes about 5-25 s (measured 9-11 s); the MCP server caches identical queries for 10 minutes (shell commands do not share that cache), so do not repeat them. Every other tool answers in under a second except `get_platform_compatibility` with `compareMode: "framework"` (about 5 s).
- `get_apple_doc_content` and the relation tools need a full URL starting `https://developer.apple.com/documentation/`; copy it from a search result. Design tools take `https://developer.apple.com/design/...` URLs.
- `get_sample_code` returns complete projects; `search_apple_docs` with `type: "sample"` returns snippets.

## Keep output small

Several tools return tens of KB when unbounded: `list_technologies`, `search_wwdc_content`, `get_wwdc_code_examples`, `get_wwdc_video`. Pass `limit` (and `year`), and set `includeTranscript: false` or `includeCode: false` on `get_wwdc_video` when only one is needed.

## Jev selection (on by default when a key is set)

`search_apple_docs` and `search_wwdc_content` take `ranking: "classic" | "relevance"`; the default is `relevance` (the `DOCS_LIBRARIAN_RANKING` environment variable overrides it). `classic` is the original search; `relevance` casts a wider net. For Apple docs, wide recall (up to 6 derived sub-queries plus pages from the same documentation hierarchy) happens only when Jev selection is on; with selection off it is the same single search as `classic`, reordered and grouped. For WWDC it matches any query word, prefixes and one-typo variants, ranked by how many query words a video covers.

Jev selection is on by default: it is active whenever the environment holds `OPENROUTER_API_KEY` or `TYPESAFE_API_KEY` (checked in that order), or `DOCS_LIBRARIAN_JEV_PROVIDER` together with that provider's key (`gateway` only when set explicitly). Any such key means every search spends Jev credit; the server prints one stderr line at start naming the provider and the off switch. `DOCS_LIBRARIAN_JEV_RERANK=0` turns Jev off whatever keys exist; `=1` with nothing resolvable is an error, as is any other value. With no key found, Jev is off and the Apple and WWDC searches run without selection (`select: true` is then an error, `select: false` always skips Jev).

When selection is on, both tools come back narrowed to `maxResults` results (1-20, default 5), each with a relevance score and a header "Selected N of M". For list-style requests ("all X", "list every Y") pass `maxResults: 20` or `select: false`. A search with selection on costs well under a cent. Selection on the `classic` route typically adds under 2 seconds. The latency figures in this paragraph are for the first call after the server starts (each query ran in a fresh server process, so every figure includes starting the server and its first network connections), not per-search times: a running MCP server pays that cost once and later calls in the same session are faster. `search_apple_docs` has a median of about 12 s on both routes with selection off and about 15 s on `relevance` with selection on (p90 about 25 s). `search_wwdc_content` runs on local data; on that first call `relevance` takes about 1.5-3x as long as `classic` (median about 8 s against 5 s with selection off). The worst case is the first read of the data files from disk: up to about 45 s for a broad one-word query such as "SwiftUI", where the same query took about 8-11 s once the files were cached. The 120 s deadline is the ceiling for `relevance` with selection on.

- A "Weak match" note means the best score is under 0.50; a "No strong match" note means no score is above 0.30 (only `search_apple_docs` on the `relevance` route states that threshold; the exact sentence differs by tool and route, and `search_wwdc_content` prints "no video scored above the relevance threshold" on both routes) and only the best guess is returned (for Apple docs on the `relevance` route: the top search result plus Jev's best guess). Either is a sign the query needs decomposing into shorter identifier-level searches.
- WWDC: keep selection on; it ranked the right session in the top 5 far more often than the plain match-count order.
- Apple docs: on the `relevance` route the direct top result of the original query is always kept first (marked as pinned), then the best-scoring others. With `ranking: "classic"` the original unpinned, grouped output is printed. Pass `select: false` to see the full unfiltered list.
- Selection only reorders and trims. It cannot find sessions or pages the search missed: zero results stay zero, so try another term.

## Error recovery

- `URL must be from developer.apple.com`: the URL is not an Apple documentation URL; search for the symbol instead.
- `Documentation not found (404)`: the path is wrong or moved; run `search_apple_docs` and use the returned URL.
- Empty result (`No ... found`): not an error; retry with a different keyword. `get_documentation_updates` with `year` often returns nothing; use `technology` or `searchQuery`.
- `Video not found` from `get_wwdc_video` is returned as normal text, not flagged as an error; take `year` and `videoId` from the `/videos/play/wwdc<year>/<id>/` URL of a search or list result.
- WWDC data download fails: the error names the URL and target directory. Extract the archive manually and set `DOCS_LIBRARIAN_WWDC_DATA_DIR` to it (see the plugin README, section WWDC Data).
- `select: true` fails when Jev is off (no provider key found, or `DOCS_LIBRARIAN_JEV_RERANK=0`); omit `select` or set it to `false`.
- `download_apple_design_resource` refuses files over 50 MB unless `maxBytes` allows it.
