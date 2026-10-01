---
name: apple-docs-search
description: Looks up official Apple documentation through the apple-docs MCP server instead of answering from memory. Use when the user asks about a Swift, SwiftUI, UIKit, AppKit or Objective-C API, symbol or framework; asks "is X available on iOS N" or which OS version introduced something; asks "what replaced X" for a deprecated API; wants Human Interface Guidelines, design resources, sample code or technology overviews; or asks about WWDC sessions, transcripts or code. Do not use for general programming questions, third-party libraries, or App Store Connect and account tasks.
---

# Apple documentation search

Verify Apple API details with the `apple-docs` MCP tools rather than from memory, and cite the `developer.apple.com` URL of every page you rely on. In Claude Code the tools are named `mcp__plugin_emasoft-apple-documentation-plugin_apple-docs__<tool>`. Full parameters: [references/tools.md](references/tools.md). Measured outputs and examples: [references/examples.md](references/examples.md).

## Decision flow

1. API, class, method, or guide: `search_apple_docs`, then `get_apple_doc_content` on the best URL.
2. Availability: `get_platform_compatibility` with `apiUrl`.
3. Deprecated API: `search_apple_docs` for `<old name> replacement`, then read the replacement. `find_similar_apis` mostly returns siblings of the old API.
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

Also available: `resolve_references_batch` (resolve types a page references) and `get_apple_design_examples`.

## Writing queries

- Use symbol or framework names: `NavigationStack`, `SwiftUI List`, `URLSession authentication`. Vague phrases such as `how to make a list` still work but return tutorials after the main hit.
- `search_apple_docs` takes about 5-25 s (measured 9-11 s); identical queries are cached for 10 minutes, so do not repeat them. Every other tool answers in under a second except `get_platform_compatibility` with `compareMode: "framework"` (about 5 s).
- `get_apple_doc_content` and the relation tools need a full URL starting `https://developer.apple.com/documentation/`; copy it from a search result. Design tools take `https://developer.apple.com/design/...` URLs.
- `get_sample_code` returns complete projects; `search_apple_docs` with `type: "sample"` returns snippets.

## Keep output small

Several tools return tens of KB when unbounded: `list_technologies` (36 KB), `search_wwdc_content` (68 KB), `get_wwdc_code_examples` (89 KB), `get_wwdc_video` (55 KB). Pass `limit` (and `year`), and set `includeTranscript: false` or `includeCode: false` on `get_wwdc_video` when only one is needed.

## Error recovery

- `URL must be from developer.apple.com`: the URL is not an Apple documentation URL; search for the symbol instead.
- `Documentation not found (404)`: the path is wrong or moved; run `search_apple_docs` and use the returned URL.
- Empty result (`No ... found`): not an error; retry with a different keyword. `get_documentation_updates` with `year` often returns nothing; use `technology` or `searchQuery`.
- `Video not found` from `get_wwdc_video` is returned as normal text, not flagged as an error; take `year` and `videoId` from the `/videos/play/wwdc<year>/<id>/` URL of a search or list result.
- WWDC data download fails: the error names the URL and target directory. Extract the archive manually and set `APPLE_DOCS_MCP_WWDC_DATA_DIR` to it (see the plugin README, section WWDC Data).
- `select: true` fails unless the Jev rerank environment variables are set; omit `select`.
- `download_apple_design_resource` refuses files over 50 MB unless `maxBytes` allows it.
