---
name: cc-changelog
description: Reads the official Claude Code changelog (https://code.claude.com/docs/en/changelog.md) for one version, a version interval, or the most recent version, through the apple-docs MCP server. Invoke as /cc-changelog with a semver version (2.1.300), an interval (2.1.300-2.1.310) or nothing for the newest version. Use when the user asks what changed in a Claude Code release or between releases. Do not use for Apple documentation (use apple-docs-search), for Claude Code feature documentation (use cc-docs-search), or for finding changes by topic across many versions (use search_claude_code_changelog through cc-docs-search).
argument-hint: <semver version | from-to interval, empty = latest>
---

# /cc-changelog

Companion of `cc-docs-search`. Show the Claude Code changelog entries the user asked for, read live with `get_claude_code_changelog` (a deterministic read: no Jev, no cost). In Claude Code the tool is named `mcp__plugin_emasoft-apple-documentation-plugin_apple-docs__get_claude_code_changelog`. Never answer from memory: cite each version number and its date line exactly as returned.

The argument is `$ARGUMENTS`. Trim it, then map it to exactly one call:

| Argument | Tool call |
|---|---|
| empty | `{"latest": 1}` (the most recent version) |
| `X.Y.Z`, e.g. `2.1.300` | `{"version": "X.Y.Z"}` |
| `X.Y`, e.g. `2.1` (a whole minor series) | `{"fromVersion": "X.Y", "toVersion": "X.Y"}` |
| interval `A-B`, `A..B` or `A to B`, e.g. `2.1.300-2.1.310` | `{"fromVersion": "A", "toVersion": "B"}` |
| open interval `A-`, `A..` or `A to` (up to the newest) | `{"fromVersion": "A"}` |
| open interval `-B`, `..B` or `to B` (from the oldest) | `{"toVersion": "B"}` |

Each bound is `X.Y.Z` or `X.Y` (digits only; a partial `X.Y` covers every `X.Y.z`; `fromVersion` must be <= `toVersion`). Versions are returned newest first.

## Invalid argument

Anything else (a pre-release suffix, a leading `v`, a word, a date, more than two bounds) is not guessed: reply with the accepted forms above and make no tool call. If the tool itself rejects a value (INVALID_INPUT, for example `version` given as `X.Y`), report its message and suggestions verbatim. A well-formed version that is not on the page gives NOT_FOUND with the span of versions the page does list: relay that span and offer the nearest listed version. Do not retry with altered input unless the user agrees.

## Large results and follow-ups

- A response is limited to 50,000 characters and a version block is never truncated. Versions that do not fit are named in a closing line with a ready `get_claude_code_changelog` call: run it to continue.
- To find changes by topic across versions, use `search_claude_code_changelog` (requires Jev, see `cc-docs-search`); `tags`, `categories`, `fromDate` and `toDate` also narrow `get_claude_code_changelog`.
- A fetch or index failure fails the call as a whole (no cached fallback): retry once later, then report it.
