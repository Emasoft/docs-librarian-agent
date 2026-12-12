---
name: dla-apple-ipados-sdk-changelog
description: Reads Apple's official iPadOS SDK release notes for one version, a series, an interval or the newest, via the apple-docs MCP server. Invoke as /docs-librarian-agent:dla-apple-ipados-sdk-changelog with 18, 18.4, 14.5.1, 17-18, latest 3 or nothing. Use when asked what changed in an iPadOS release (shared iOS & iPadOS notes). Not for API docs (dla-apple-docs-search), Claude Code (dla-cc-changelog) or other platforms (their dla-apple-*-sdk-changelog skills).
argument-hint: <version x | x.y | x.y.z | from-to interval | latest N, empty = latest>
---

# /docs-librarian-agent:dla-apple-ipados-sdk-changelog

Companion of `dla-apple-docs-search`. Show the iPadOS SDK release notes the user asked for, read live with `get_apple_sdk_changelog` (a deterministic read: no Jev, no cost). In Claude Code the tool is named `mcp__plugin_docs-librarian-agent_apple-docs__get_apple_sdk_changelog`. iPadOS is an alias of the shared "iOS & iPadOS" notes page: the tool prefers the iPadOS-only page where Apple published one (iPadOS 16) and otherwise serves the shared page; pages before iPadOS 13.1 are labelled as iOS pages. Apple keys the separate iPadOS 16 page as 16, so `16.1` shows the shared iOS 16.1 page, while `16` lists both. Say so when presenting it. Never answer from memory: cite each page title exactly as returned.

The argument is `$ARGUMENTS`. Normalize it, then map it to exactly one call. Normalizing: trim it and collapse inner whitespace to single spaces; treat `latest` or `newest` (any case) as empty; strip one leading `v` or `V` from each bound; read `A - B` (spaced hyphen) and an en dash `A–B` as `A-B`. Every call carries `"platform": "ipados"`.

Apple versions are not semver series: `X` is a whole series, `X.0` is the major page, and `X.Y` is one page.

| Argument | Tool call |
|---|---|
| empty | `{"platform": "ipados", "latest": 1}` (the newest page) |
| `latest N` or `newest N`, e.g. `latest 3` (N from 1 to 20) | `{"platform": "ipados", "latest": N}` |
| `X`, e.g. `18`: the whole series, every X.* page, newest first | `{"platform": "ipados", "version": "X"}` |
| `X.0`, e.g. `18.0`: the major page only | `{"platform": "ipados", "version": "X.0"}` |
| `X.Y` or `X.Y.Z`, e.g. `18.4` or `14.5.1`: that exact page (a patch page exists only when Apple published one) | `{"platform": "ipados", "version": "X.Y"}` or `"X.Y.Z"`, as given |
| interval `A-B`, `A..B` or `A to B`, e.g. `17-18` or `17.2-18.4` | `{"platform": "ipados", "fromVersion": "A", "toVersion": "B"}` |
| open interval `A-`, `A..` or `A to` (up to the newest) | `{"platform": "ipados", "fromVersion": "A"}` |
| open interval `-B`, `..B` or `to B` (from the oldest) | `{"platform": "ipados", "toVersion": "B"}` |

Each interval bound is `X`, `X.Y` or `X.Y.Z` and is exact, never rounded: a missing part means the start of that series for the lower bound (`26` starts at 26.0, `26.2` at 26.2.0) and its end for the upper bound (`26` ends after the last 26.x page, `26.2` after the last 26.2.x page). The interval is inclusive over the pages Apple lists, newest first, and `fromVersion` must be <= `toVersion`. A selection of more than 20 pages is refused; narrow it.

## How to run the call

Where a shell is available, run `docs-librarian get_apple_sdk_changelog --json '<the object from the table>'` (the plugin's `bin/` is on PATH). Without a shell, call the MCP tool with the same object.

## Invalid argument

Anything else (a beta suffix such as `27.2 beta 3`, a word, a date, more than two bounds) is not guessed: reply with the accepted forms above and make no tool call. If the tool itself rejects a value (INVALID_INPUT), report its message and suggestions verbatim. A well-formed version with no page gives NOT_FOUND naming the nearest earlier page: relay it and offer that page (the error carries a ready call). A beta is an in-place edit of the newest X.Y page, so its notes are read as that version. Do not retry with altered input unless the user agrees; the ready calls the tool itself lists are its own suggestions, not altered input (see below).

## Large results and follow-ups

- A response is limited to 50,000 characters and a page is never cut. Pages that do not fit are named in a closing line with a ready `get_apple_sdk_changelog` call. A single page too large alone comes back as INVALID_INPUT whose suggestion lists per-framework calls (add `framework`, an exact section title, and if needed `kind`: New Features, Resolved Issues, Known Issues or Deprecations).
- Run the tool's own ready calls (from the "not shown" and "too large" listings) without asking when they answer the question: they narrow the request, they do not alter the user input.
- To answer "what changed in UIKit", add `"framework": "UIKit"` to the same call.
- A fetch failure fails the call as a whole (no cached fallback): retry once later, then report it.
