---
name: apple-swift-sdk-changelog
description: Reads the Swift toolchain notes (compiler, Swift Package Manager, standard library, C++ interoperability) of Apple's Xcode release notes for one version, a series, an interval or the newest, via the apple-docs MCP server. Invoke as /emasoft-apple-documentation-plugin:apple-swift-sdk-changelog with 26, 26.4, 16-26, latest 3 or nothing. Not for whole Xcode notes (apple-xcode-sdk-changelog) or API docs (apple-docs-search).
argument-hint: <version x | x.y | x.y.z | from-to interval | latest N, empty = latest>
---

# /emasoft-apple-documentation-plugin:apple-swift-sdk-changelog

Companion of `apple-docs-search`. Show the Swift toolchain (read from the Xcode release notes) release notes the user asked for, read live with `get_apple_sdk_changelog` (a deterministic read: no Jev, no cost). In Claude Code the tool is named `mcp__plugin_emasoft-apple-documentation-plugin_apple-docs__get_apple_sdk_changelog`. Apple has no separate Swift release-notes page: the Swift notes are read from the Xcode release notes, so the versions are Xcode versions; say so when presenting. Every call sends `"swiftToolchain": true`, which keeps only the Swift toolchain sections; SwiftUI and SwiftData are frameworks, not toolchain, and are not included (use apple-xcode-sdk-changelog with `framework` for them). Never answer from memory: cite each page title exactly as returned.

The argument is `$ARGUMENTS`. Normalize it, then map it to exactly one call. Normalizing: trim it and collapse inner whitespace to single spaces; treat `latest` or `newest` (any case) as empty; strip one leading `v` or `V` from each bound; read `A - B` (spaced hyphen) and an en dash `A–B` as `A-B`. Every call carries `"platform": "xcode"` and the extra field shown in the table.

Apple versions are not semver series: `X` is a whole series, `X.0` is the major page, and `X.Y` is one page.

| Argument | Tool call |
|---|---|
| empty | `{"platform": "xcode", "swiftToolchain": true, "latest": 1}` (the newest page) |
| `latest N` or `newest N`, e.g. `latest 3` (N from 1 to 20) | `{"platform": "xcode", "swiftToolchain": true, "latest": N}` |
| `X`, e.g. `18`: the whole series, every X.* page, newest first | `{"platform": "xcode", "swiftToolchain": true, "version": "X"}` |
| `X.0`, e.g. `18.0`: the major page only | `{"platform": "xcode", "swiftToolchain": true, "version": "X.0"}` |
| `X.Y` or `X.Y.Z`, e.g. `18.4` or `18.4.1`: that exact page (a patch page exists only when Apple published one) | `{"platform": "xcode", "swiftToolchain": true, "version": "X.Y"}` or `"X.Y.Z"`, as given |
| interval `A-B`, `A..B` or `A to B`, e.g. `17-18` or `17.2-18.4` | `{"platform": "xcode", "swiftToolchain": true, "fromVersion": "A", "toVersion": "B"}` |
| open interval `A-`, `A..` or `A to` (up to the newest) | `{"platform": "xcode", "swiftToolchain": true, "fromVersion": "A"}` |
| open interval `-B`, `..B` or `to B` (from the oldest) | `{"platform": "xcode", "swiftToolchain": true, "toVersion": "B"}` |

Each interval bound is `X` or `X.Y`; a bare `X` bound means the whole series (from `26` starts at 26.0, to `26` ends after the last 26.x page). The interval is inclusive over the pages Apple lists, newest first, and `fromVersion` must be <= `toVersion`.

## Invalid argument

Anything else (a beta suffix such as `27.2 beta 3`, a word, a date, more than two bounds) is not guessed: reply with the accepted forms above and make no tool call. If the tool itself rejects a value (INVALID_INPUT), report its message and suggestions verbatim. A well-formed version with no page gives NOT_FOUND naming the nearest earlier page: relay it and offer that page (the error carries a ready call). A beta is an in-place edit of the newest X.Y page, so its notes are read as that version. Do not retry with altered input unless the user agrees.

## Large results and follow-ups

- A response is limited to 50,000 characters and a page is never cut. Pages that do not fit are named in a closing line with a ready `get_apple_sdk_changelog` call: run it to continue. A page too large alone is listed framework by framework: add `framework` (an exact section title) and, if needed, `kind` (New Features, Resolved Issues, Known Issues or Deprecations).
- To answer "what changed in SwiftUI", add `"framework": "SwiftUI"` to the same call.
- A fetch failure fails the call as a whole (no cached fallback): retry once later, then report it.