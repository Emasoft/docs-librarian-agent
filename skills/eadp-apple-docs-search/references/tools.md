# Tool parameter reference

Parameters verified against `src/tools/definitions.ts`. Required parameters are marked (req). In Claude Code every tool is named `mcp__plugin_emasoft-apple-documentation-plugin_apple-docs__<tool>`.

## Documentation

| Tool | Parameters |
|---|---|
| `search_apple_docs` | `query` (req); `type` `all`/`documentation`/`sample`; `ranking` `classic`/`relevance`; `select`, `maxResults` (1-20) only with Jev enabled |
| `get_apple_doc_content` | `url` (req, must start `https://developer.apple.com/documentation/`); booleans `includeRelatedApis`, `includeReferences`, `includeSimilarApis`, `includePlatformAnalysis` (all default false) |
| `list_technologies` | `category`, `language` `swift`/`occ`, `includeBeta`, `limit` |
| `search_framework_symbols` | `framework` (req, lowercase id such as `swiftui`); `symbolType` `all`/`class`/`struct`/`enum`/`protocol`/`method`/`property`/`init`/`func`/`var`/`let`/`typealias`; `namePattern` (`*` wildcard matched against the whole name, such as `Navigation*` or `UIView*`); `language` `swift`/`occ`; `limit` (results come in Apple's tree order and `limit` cuts that list, so use `namePattern` to reach a specific type) |
| `get_related_apis` | `apiUrl` (req); `includeInherited`, `includeConformance`, `includeSeeAlso` |
| `resolve_references_batch` | `sourceUrl` (req); `maxReferences`; `filterByType` `all`/`symbol`/`collection`/`article`/`protocol`/`class`/`struct`/`enum` |
| `get_platform_compatibility` | `apiUrl` (req); `compareMode` `single`/`framework`; `includeRelated` |
| `find_similar_apis` | `apiUrl` (req); `searchDepth` `shallow`/`medium`/`deep`; `filterByCategory`; `includeAlternatives` |
| `get_documentation_updates` | `category` `all`/`wwdc`/`technology`/`release-notes`; `technology`; `year`; `searchQuery`; `includeBeta`; `limit` |
| `get_technology_overviews` | `category`; `platform` `all`/`ios`/`macos`/`watchos`/`tvos`/`visionos`; `searchQuery`; `includeSubcategories`; `limit` |
| `get_sample_code` | `framework`; `beta` `include`/`exclude`/`only`; `searchQuery`; `limit` |

## Design and HIG

| Tool | Parameters |
|---|---|
| `search_apple_design_docs` | `query` (req); `contentType` `all`/`hig`/`resource`/`page`; `platform` (iOS, iPadOS, macOS, watchOS, tvOS, visionOS); `limit` 1-50 (default 20) |
| `get_apple_design_content` | `url` (req), a `https://developer.apple.com/design/...` URL |
| `list_apple_design_resources` | `category`, `platform`, `format`, `searchQuery`, `limit` |
| `download_apple_design_resource` | `resourceId` (from the list) or `url`; `maxBytes` |
| `get_apple_design_examples` | `url`, `resourceId` or `query`; `limit` |

## WWDC

| Tool | Parameters |
|---|---|
| `list_wwdc_years` | none |
| `browse_wwdc_topics` | `topicId`, `includeVideos`, `year`, `limit` |
| `list_wwdc_videos` | `year` (`2014`-`2026` or `all`), `topic` (topic ID or title keyword), `hasCode`, `limit` (default 50) |
| `search_wwdc_content` | `query` (req); `searchIn` `transcript`/`code`/`both`; `year`; `language`; `limit` 1-100 (default 20); `ranking` `classic`/`relevance`; `select`, `maxResults` (1-20) only with Jev enabled |
| `get_wwdc_video` | `year` (req), `videoId` (req); `includeTranscript`, `includeCode` |
| `get_wwdc_code_examples` | `framework`, `topic`, `year`, `language` (`swift`/`objc`/`javascript`/`metal`), `limit` (default 30) |
| `find_related_wwdc_videos` | `videoId` (req), `year`; `includeExplicitRelated`, `includeTopicRelated`, `includeYearRelated`, `limit` (default 15) |

## Jev selection (on by default when a key is found)

`ranking` (`classic` or `relevance`, default `relevance`, overridable with `APPLE_DOCS_MCP_RANKING`) is accepted by `search_apple_docs` and `search_wwdc_content` whether or not Jev is on. With selection off, `relevance` on `search_apple_docs` is the same single search as `classic`, reordered and grouped; the wide recall (sub-queries plus pages from the same documentation hierarchy, up to about 2 minutes) runs only with selection on.

`select` and `maxResults` on `search_apple_docs` and `search_wwdc_content` return only the best 1-20 results (default 5) with a relevance score; use `maxResults: 20` or `select: false` for list-style requests. On by default whenever `OPENROUTER_API_KEY` or `TYPESAFE_API_KEY` (or `APPLE_DOCS_MCP_JEV_PROVIDER` and its key) is set; `APPLE_DOCS_MCP_JEV_RERANK=0` turns it off. When Jev is off, `select: true` returns an error starting `select: true needs Jev, which is off:`; omit `select` or set it to `false`.
