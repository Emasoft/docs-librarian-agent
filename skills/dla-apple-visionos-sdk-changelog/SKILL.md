---
name: dla-apple-visionos-sdk-changelog
description: Reads Apple's official visionOS SDK release notes for one version, a series, an interval or the newest, via the apple-docs MCP server. Invoke as /docs-librarian-agent:dla-apple-visionos-sdk-changelog with 2, 2.4, 1-2, latest 3 or nothing for the newest. Use when asked what changed in a visionOS release. Not for API docs (dla-apple-docs-search), Claude Code (dla-cc-changelog) or other platforms (their dla-apple-*-sdk-changelog skills).
argument-hint: <version x | x.y | x.y.z | from-to interval | latest N, empty = latest>
---

# /docs-librarian-agent:dla-apple-visionos-sdk-changelog

Companion of `dla-apple-docs-search`. Show the visionOS SDK release notes the user asked for, read live with `get_apple_sdk_changelog` (a deterministic read: no Jev, no cost). In Claude Code the tool is named `mcp__plugin_docs-librarian-agent_apple-docs__get_apple_sdk_changelog`. The first page is visionOS 1.0; Apple has published no visionOS patch page. Never answer from memory: cite each page title exactly as returned.

The argument is `$ARGUMENTS`. Normalize it, then map it to exactly one call. Normalizing: trim it and collapse inner whitespace to single spaces; treat `latest` or `newest` (any case) as empty; strip one leading `v` or `V` from each bound; read `A - B` (spaced hyphen) and an en dash `A–B` as `A-B`. Every call carries `"platform": "visionos"`.

Apple versions are not semver series: `X` is a whole series, `X.0` is the major page, and `X.Y` is one page.

| Argument | Tool call |
|---|---|
| empty | `{"platform": "visionos", "latest": 1}` (the newest page) |
| `latest N` or `newest N`, e.g. `latest 3` (N from 1 to 20) | `{"platform": "visionos", "latest": N}` |
| `X`, e.g. `2`: the whole series, every X.* page, newest first | `{"platform": "visionos", "version": "X"}` |
| `X.0`, e.g. `2.0`: the major page only | `{"platform": "visionos", "version": "X.0"}` |
| `X.Y` or `X.Y.Z`, e.g. `2.4`: that exact page (a patch page exists only when Apple published one) | `{"platform": "visionos", "version": "X.Y"}` or `"X.Y.Z"`, as given |
| interval `A-B`, `A..B` or `A to B`, e.g. `1-2` or `1.2-2.4` | `{"platform": "visionos", "fromVersion": "A", "toVersion": "B"}` |
| open interval `A-`, `A..` or `A to` (up to the newest) | `{"platform": "visionos", "fromVersion": "A"}` |
| open interval `-B`, `..B` or `to B` (from the oldest) | `{"platform": "visionos", "toVersion": "B"}` |

Each interval bound is `X`, `X.Y` or `X.Y.Z` and is exact, never rounded: a missing part means the start of that series for the lower bound (`26` starts at 26.0, `26.2` at 26.2.0) and its end for the upper bound (`26` ends after the last 26.x page, `26.2` after the last 26.2.x page). The interval is inclusive over the pages Apple lists, newest first, and `fromVersion` must be <= `toVersion`. A selection of more than 20 pages is refused; narrow it.

## How to run the call

Where a shell is available, run `docs-librarian get_apple_sdk_changelog --json '<the object from the table>'` (the plugin's `bin/` is on PATH). Without a shell, call the MCP tool with the same object.

## Invalid argument

Anything else (a beta suffix such as `27.2 beta 3`, a word, a date, more than two bounds) is not guessed: reply with the accepted forms above and make no tool call. If the tool itself rejects a value (INVALID_INPUT), report its message and suggestions verbatim. A well-formed version with no page gives NOT_FOUND naming the nearest earlier page: relay it and offer that page (the error carries a ready call). A beta is an in-place edit of the newest X.Y page, so its notes are read as that version. Do not retry with altered input unless the user agrees; the ready calls the tool itself lists are its own suggestions, not altered input (see below).

## Large results and follow-ups

- A response is limited to 50,000 characters and a page is never cut. Pages that do not fit are named in a closing line with a ready `get_apple_sdk_changelog` call. A single page too large alone comes back as INVALID_INPUT whose suggestion lists per-framework calls (add `framework`, an exact section title, and if needed `kind`: New Features, Resolved Issues, Known Issues or Deprecations).
- Run the tool's own ready calls (from the "not shown" and "too large" listings) without asking when they answer the question: they narrow the request, they do not alter the user input.
- To answer "what changed in RealityKit", add `"framework": "RealityKit"` to the same call.
- A fetch failure fails the call as a whole (no cached fallback): retry once later, then report it.
