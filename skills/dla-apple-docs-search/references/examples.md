# Worked examples and measured behavior

Measured live against the docs-librarian CLI (2026-10-01). Latencies are indicative.

## Contents

- [Search quality](#search-quality)
- [Deprecated API to replacement](#deprecated-api-to-replacement)
- [Broad task to identifier searches](#broad-task-to-identifier-searches)
- [Availability](#availability)
- [Reading pages](#reading-pages)
- [Design](#design)
- [WWDC](#wwdc)
- [Listing](#listing)

## Search quality

| Query | Result |
|---|---|
| `how to make a list` (9 s) | Works but noisy: SwiftUI `List` first, then tutorials. Prefer `SwiftUI List`. |
| `NavigationStack` (11 s) | Exact symbol first, then a toolbar role page and related pages. |
| `UIWebView replacement` with `type: documentation` | `WKWebView` ranks first, then the deprecated `UIWebView`. |

## Deprecated API to replacement

1. `find_similar_apis` with `apiUrl` `https://developer.apple.com/documentation/uikit/uiwebview` returns 10 results mostly from the same "Deprecated classes" group (`UIActionSheet`, `UIAlertView`), so they are siblings, not replacements.
2. Run `search_apple_docs` with `query: "UIWebView replacement"` (or `WKWebView`) to get the real replacement, then `get_apple_doc_content` on it.

## Broad task to identifier searches

Task: use the embedded browser to run a Google search automatically in an iOS app. The single sentence "all apple docs on using the embedded browser to do a google search automatically for iOS" returned 21 results: `WKWebView` first, then about 15 WebKit delegate methods and an unrelated "default browser" article. With Jev on, 3 results came back with a top score of 0.39, and the legacy macOS `WebView` class was among them. `SFSafariViewController`, `WKWebView` `load(_:)`, `evaluateJavaScript` and `URLComponents` were missing from both lists.

Decompose into one short search per API (run them in parallel); each found its target at #1 or #2:

1. `SFSafariViewController`
2. `WKWebView load URLRequest`
3. `WKWebView evaluateJavaScript`
4. `URLComponents queryItems`

The search is keyword-based with no platform filter, so "for iOS" is ignored; check availability with `get_platform_compatibility` on each page instead. A low best Jev score (under about 0.5) is a sign the query needs this treatment.

## Availability

`get_platform_compatibility` on `.../swiftui/navigationstack` (0.1 s): iOS 16.0, macOS 13.0, tvOS 16.0, watchOS 9.0, visionOS 1.0. With `compareMode: "framework"` on `.../documentation/swiftui` it took about 5 s and printed framework-level minimums (iOS 13.0, macOS 10.15).

## Reading pages

- Mixed-case URLs work (`/documentation/SwiftUI/NavigationStack`); returns about 5 KB of markdown in about 0.5 s.
- A well-formed but missing page returns `isError: true`, `Documentation not found (404)`.
- A non-Apple host returns `Error: URL must be from developer.apple.com` immediately.

## Design

- `search_apple_design_docs` `{query: "layout", contentType: "hig", limit: 3}` returns title, type, URL, summary; then `get_apple_design_content` on `https://developer.apple.com/design/human-interface-guidelines/layout` returns about 19 KB.
- `list_apple_design_resources` `{searchQuery: "SF Pro"}` returns a stable Resource ID, format `dmg`, download URL. `download_apple_design_resource` refuses files over 50 MB (`exceeds the 52428800 byte download limit`) unless `maxBytes` allows it.
- `get_apple_design_examples` with only `query` can return `No directly fetchable image examples were found`.

## WWDC

- First call (`list_wwdc_years`) took 1.7 s with an empty data dir; data lands in `~/.cache/docs-librarian-cache/wwdc-data/` (set `DOCS_LIBRARIAN_CACHE_DIR` to move it; delete the folder to clear every cache). Afterwards calls take 1-250 ms. 13 years (2014-2026), 1402 videos.
- Output can be huge: `search_wwdc_content` `{query: "SwiftData"}` is 68 KB and `get_wwdc_code_examples` with `framework: SwiftUI` is 89 KB. Always pass `limit` (for example 3-5), plus `year`.
- `get_wwdc_video` `{year: "2024", videoId: "10150"}` is 55 KB; set `includeTranscript: false` or `includeCode: false` to cut it. IDs come from the `/videos/play/wwdc2024/10150/` URL in search and list output.
- A missing video returns text `Video not found: 2024-999999` and the response is NOT flagged `isError`; check the text.

## Listing

- `list_technologies` with no arguments is 36 KB (200 frameworks); pass `category` and `limit`. `category` is case-insensitive (`app frameworks` works); an unknown one returns `No technologies found matching the specified criteria.`
- `search_framework_symbols` with `{framework: "swiftui", symbolType: "struct", namePattern: "Navigation*"}` (0.7 s) listed 12 structs with URLs. The cap is `limit`, not `maxResults`. An unknown framework returns `Error searching classes: Documentation not found (404)`, so take the id from `list_technologies`.
- `get_documentation_updates` `{technology: "SwiftUI"}` returns one link; `{year: "2025"}` returned `No documentation updates found`.
- `get_technology_overviews` `{searchQuery: "games"}` works; `concurrency` returned nothing. Empty results mean "try another keyword", not an error.
