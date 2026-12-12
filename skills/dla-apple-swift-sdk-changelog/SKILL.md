---
name: dla-apple-swift-sdk-changelog
description: Reads the Swift toolchain notes from Apple's Xcode release notes for one Xcode version (not a Swift version), a series, an interval or the newest. Invoke as /docs-librarian-agent:dla-apple-swift-sdk-changelog with an Xcode version such as 26, 26.4, 16-26, latest 3 or nothing. Use when asked what changed in the Swift compiler, SwiftPM or standard library in an Xcode release. Not for whole Xcode notes (dla-apple-xcode-sdk-changelog), API docs (dla-apple-docs-search), Claude Code (dla-cc-changelog) or other platforms.
argument-hint: <Xcode version x | x.y | x.y.z | from-to interval | latest N, empty = latest>
---

# /docs-librarian-agent:dla-apple-swift-sdk-changelog

Companion of `dla-apple-docs-search`. Show the Swift toolchain (Xcode) release notes the user asked for, read live with `get_apple_sdk_changelog` (a deterministic read: no Jev, no cost). In Claude Code the tool is named `mcp__plugin_docs-librarian-agent_apple-docs__get_apple_sdk_changelog`. Apple has no separate Swift release-notes page: the Swift notes are read from the Xcode release notes, so the argument is an Xcode version, never a Swift version; say so when presenting. Apple notes state the pairing: Xcode 26 includes Swift 6.2 and Xcode 27 includes Swift 6.4 (from the Overview of those pages). Every call sends `"swiftToolchain": true`, which keeps only the Swift toolchain sections; SwiftUI and SwiftData are frameworks, not toolchain, and are not included (use dla-apple-xcode-sdk-changelog with `framework` for them). Never answer from memory: cite each page title exactly as returned.

The argument is `$ARGUMENTS`. Normalize it, then map it to exactly one call. Normalizing: trim it and collapse inner whitespace to single spaces; treat `latest` or `newest` (any case) as empty; strip one leading `v` or `V` from each bound; read `A - B` (spaced hyphen) and an en dash `A–B` as `A-B`. Every call carries `"platform": "xcode"` and `"swiftToolchain": true`.

Apple versions are not semver series: `X` is a whole series, `X.0` is the major page, and `X.Y` is one page.

| Argument | Tool call |
|---|---|
| empty | `{"platform": "xcode", "swiftToolchain": true, "latest": 1}` (the newest page) |
| `latest N` or `newest N`, e.g. `latest 3` (N from 1 to 20) | `{"platform": "xcode", "swiftToolchain": true, "latest": N}` |
| `X`, e.g. `26`: the whole series, every X.* page, newest first | `{"platform": "xcode", "swiftToolchain": true, "version": "X"}` |
| `X.0`, e.g. `26.0`: the major page only | `{"platform": "xcode", "swiftToolchain": true, "version": "X.0"}` |
| `X.Y` or `X.Y.Z`, e.g. `26.4` or `26.4.1`: that exact page (a patch page exists only when Apple published one) | `{"platform": "xcode", "swiftToolchain": true, "version": "X.Y"}` or `"X.Y.Z"`, as given |
| interval `A-B`, `A..B` or `A to B`, e.g. `16-26` or `16.2-26.4` | `{"platform": "xcode", "swiftToolchain": true, "fromVersion": "A", "toVersion": "B"}` |
| open interval `A-`, `A..` or `A to` (up to the newest) | `{"platform": "xcode", "swiftToolchain": true, "fromVersion": "A"}` |
| open interval `-B`, `..B` or `to B` (from the oldest) | `{"platform": "xcode", "swiftToolchain": true, "toVersion": "B"}` |

Each interval bound is `X`, `X.Y` or `X.Y.Z` and is exact, never rounded: a missing part means the start of that series for the lower bound (`26` starts at 26.0, `26.2` at 26.2.0) and its end for the upper bound (`26` ends after the last 26.x page, `26.2` after the last 26.2.x page). The interval is inclusive over the pages Apple lists, newest first, and `fromVersion` must be <= `toVersion`. A selection of more than 20 pages is refused; narrow it.

If the user gives a Swift version (such as Swift 6.2, or a bare number below 10), make no tool call: explain that the notes are keyed by Xcode version, and ask which Xcode version they mean (the Xcode index starts at 10).

## How to run the call

Where a shell is available, run `docs-librarian get_apple_sdk_changelog --json '<the object from the table>'` (the plugin's `bin/` is on PATH). Without a shell, call the MCP tool with the same object.

## Invalid argument

Anything else (a beta suffix such as `27.2 beta 3`, a word, a date, more than two bounds) is not guessed: reply with the accepted forms above and make no tool call. If the tool itself rejects a value (INVALID_INPUT), report its message and suggestions verbatim. A well-formed version with no page gives NOT_FOUND naming the nearest earlier page: relay it and offer that page (the error carries a ready call). A beta is an in-place edit of the newest X.Y page, so its notes are read as that version. Do not retry with altered input unless the user agrees; the ready calls the tool itself lists are its own suggestions, not altered input (see below).

## Large results and follow-ups

- A response is limited to 50,000 characters and a page is never cut. Pages that do not fit are named in a closing line with a ready `get_apple_sdk_changelog` call. A single page too large alone comes back as INVALID_INPUT whose suggestion lists per-framework calls (add `framework`, an exact section title, and if needed `kind`: New Features, Resolved Issues, Known Issues or Deprecations).
- Run the tool's own ready calls (from the "not shown" and "too large" listings) without asking when they answer the question: they narrow the request, they do not alter the user input.
- Narrow by `kind` (New Features, Resolved Issues, Known Issues or Deprecations) when the user asks for one kind only.
- A fetch failure fails the call as a whole (no cached fallback): retry once later, then report it.
