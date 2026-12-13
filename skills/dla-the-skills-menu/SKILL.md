---
name: dla-the-skills-menu
description: "Dynamic skill menu for the docs-librarian-agent plugin. Lists every skill of this plugin (Apple documentation search, Apple SDK release notes per platform, Claude Code docs search and changelog), says when to use each, and shows how to load each with the Skill() tool. Use when an agent needs to pick a downstream skill at runtime. Used by every agent in this plugin via the dla-the-skills-menu method."
user-invocable: false
allowed-tools: Read
---

# dla-the-skills-menu

## Overview

Catalog of the 13 skills of the `docs-librarian-agent` plugin. It tells an agent which skill answers which question and how to load it dynamically with `Skill()`, so no skill has to be preloaded in agent frontmatter. 12 of the 13 skills read documentation live through the docs-librarian CLI; dla-ask-the-librarian is the user-invocable entry point that forks to the docs-librarian-main-agent.

## Prerequisites

- The calling agent has `Skill` in its `tools:` list.
- The tools run as `docs-librarian <tool> --flag value` (the plugin's `bin/` is on PATH).
- The two Claude Code search tools use Jev, which needs a provider key; dla-cc-docs-search lists the accepted variables. Without a key `search_claude_code_changelog` fails, and `search_claude_code_docs` uses the free docs site search, which ranks less well.

## Instructions

1. Match the user request to one entry under Plugin Skills; read its **Use when** and **Do not use when** lines.
2. Load only that skill with the **Load with** line, using the plugin namespace prefix `docs-librarian-agent:`.
3. Pass the user argument in `args` as described under **Inputs** (the changelog skills accept an empty `args` for the newest version).
4. Follow the loaded skill; do not answer Apple or Claude Code facts from memory.
5. Load a second skill only when the request also needs it.

## Output

This catalog returns nothing itself. The loaded skill produces the output (documentation sections or release notes with their source titles or URLs; the Claude Code docs index and the changelog are read live, and llms-full.txt is revalidated on every call).

## Error Handling

- Unknown skill name: use only the names listed under Plugin Skills, with the namespace prefix.
- Skill already loaded in this session: do not load it again; reuse its instructions.
- Request matches no entry: say so; do not load a skill that does not fit.
- Tool or fetch failures are handled by the loaded skill (its Error recovery or Invalid argument section).

## Examples

- `Skill({skill: "docs-librarian-agent:dla-apple-docs-search", args: "Is NavigationStack available on iOS 15?"})`
- `Skill({skill: "docs-librarian-agent:dla-apple-ios-sdk-changelog", args: "18.4"})`
- `Skill({skill: "docs-librarian-agent:dla-cc-changelog", args: ""})`

## Standalone Skills

No standalone skills were discovered for this plugin.

## Plugin Skills

### docs-librarian-agent:dla-apple-docs-search

**Use when:** questions about Apple platforms only: a Swift, SwiftUI, UIKit, AppKit or Objective-C API, symbol or framework; OS availability ("is X available on iOS N"); the replacement of a deprecated API; Human Interface Guidelines, design resources, sample code, technology overviews; WWDC sessions, transcripts or code. Never for questions about Claude Code itself: those go to dla-cc-docs-search, and Claude Code release notes go to dla-cc-changelog.

**Do not use when:** general programming questions, third-party libraries, App Store Connect or account tasks, Claude Code documentation (use dla-cc-docs-search).

**Load with:** `Skill({skill: "docs-librarian-agent:dla-apple-docs-search", args: "<question or symbol name>"})`

**Inputs:** a plain question or symbol/framework names; a developer.apple.com URL to read a page.

**Outputs:** documentation, availability, design or WWDC content, each cited by its developer.apple.com URL.

**Dependencies:** docs-librarian CLI tools search_apple_docs, get_apple_doc_content, get_related_apis, get_platform_compatibility, find_similar_apis, list_technologies, search_framework_symbols, get_sample_code, get_technology_overviews, get_documentation_updates, search_apple_design_docs, get_apple_design_content, list_apple_design_resources, download_apple_design_resource, search_wwdc_content, list_wwdc_videos, get_wwdc_video, get_wwdc_code_examples, find_related_wwdc_videos, browse_wwdc_topics, list_wwdc_years, resolve_references_batch, get_apple_design_examples. Jev selection is on by default when a provider key is set (spends a little Jev credit per search).

### docs-librarian-agent:dla-apple-ios-sdk-changelog

**Use when:** asked what changed in an iOS release (from 13.1 the shared "iOS & iPadOS" notes page covers both).

**Do not use when:** API docs (dla-apple-docs-search), Claude Code (dla-cc-changelog), other platforms (their dla-apple-*-sdk-changelog skills).

**Load with:** `Skill({skill: "docs-librarian-agent:dla-apple-ios-sdk-changelog", args: "18.4"})`

**Inputs:** `X`, `X.Y`, `X.Y.Z`, interval `A-B`, `latest N`, or empty for the newest.

**Outputs:** the iOS SDK release notes pages, titles cited as returned.

**Dependencies:** get_apple_sdk_changelog (platform ios; no Jev, no cost).

### docs-librarian-agent:dla-apple-ipados-sdk-changelog

**Use when:** asked what changed in an iPadOS release (reads the shared iOS & iPadOS notes, plus the iPadOS-only page where Apple published one; versions before 13.1 are labelled as iOS pages).

**Do not use when:** API docs (dla-apple-docs-search), Claude Code (dla-cc-changelog), other platforms.

**Load with:** `Skill({skill: "docs-librarian-agent:dla-apple-ipados-sdk-changelog", args: "18.4"})`

**Inputs:** `X`, `X.Y`, `X.Y.Z`, interval `A-B`, `latest N`, or empty for the newest.

**Outputs:** the iPadOS SDK release notes pages, titles cited as returned.

**Dependencies:** get_apple_sdk_changelog (platform ipados; no Jev, no cost).

### docs-librarian-agent:dla-apple-macos-sdk-changelog

**Use when:** asked what changed in a macOS release (AppKit and Foundation topic pages are excluded; the header states the count).

**Do not use when:** API docs (dla-apple-docs-search), Claude Code (dla-cc-changelog), other platforms.

**Load with:** `Skill({skill: "docs-librarian-agent:dla-apple-macos-sdk-changelog", args: "15.4"})`

**Inputs:** `X`, `X.Y`, `X.Y.Z`, interval `A-B`, `latest N`, or empty for the newest.

**Outputs:** the macOS SDK release notes pages, titles cited as returned.

**Dependencies:** get_apple_sdk_changelog (platform macos; no Jev, no cost).

### docs-librarian-agent:dla-apple-watchos-sdk-changelog

**Use when:** asked what changed in a watchOS release.

**Do not use when:** API docs (dla-apple-docs-search), Claude Code (dla-cc-changelog), other platforms.

**Load with:** `Skill({skill: "docs-librarian-agent:dla-apple-watchos-sdk-changelog", args: "11.4"})`

**Inputs:** `X`, `X.Y`, `X.Y.Z`, interval `A-B`, `latest N`, or empty for the newest.

**Outputs:** the watchOS SDK release notes pages, titles cited as returned.

**Dependencies:** get_apple_sdk_changelog (platform watchos; no Jev, no cost).

### docs-librarian-agent:dla-apple-tvos-sdk-changelog

**Use when:** asked what changed in a tvOS (Apple TV) release.

**Do not use when:** API docs (dla-apple-docs-search), Claude Code (dla-cc-changelog), other platforms.

**Load with:** `Skill({skill: "docs-librarian-agent:dla-apple-tvos-sdk-changelog", args: "18.4"})`

**Inputs:** `X`, `X.Y`, `X.Y.Z`, interval `A-B`, `latest N`, or empty for the newest.

**Outputs:** the tvOS SDK release notes pages, titles cited as returned.

**Dependencies:** get_apple_sdk_changelog (platform tvos; no Jev, no cost).

### docs-librarian-agent:dla-apple-visionos-sdk-changelog

**Use when:** asked what changed in a visionOS release (the first page is visionOS 1.0; Apple has published no visionOS patch page).

**Do not use when:** API docs (dla-apple-docs-search), Claude Code (dla-cc-changelog), other platforms.

**Load with:** `Skill({skill: "docs-librarian-agent:dla-apple-visionos-sdk-changelog", args: "2.4"})`

**Inputs:** `X`, `X.Y`, interval `A-B`, `latest N`, or empty for the newest.

**Outputs:** the visionOS SDK release notes pages, titles cited as returned.

**Dependencies:** get_apple_sdk_changelog (platform visionos; no Jev, no cost).

### docs-librarian-agent:dla-apple-xcode-sdk-changelog

**Use when:** asked what changed in an Xcode release (the notes include their Swift toolchain sections).

**Do not use when:** the Swift toolchain alone (dla-apple-swift-sdk-changelog), API docs (dla-apple-docs-search), Claude Code (dla-cc-changelog), other platforms.

**Load with:** `Skill({skill: "docs-librarian-agent:dla-apple-xcode-sdk-changelog", args: "26.4"})`

**Inputs:** `X`, `X.Y`, `X.Y.Z`, interval `A-B`, `latest N`, or empty for the newest.

**Outputs:** the Xcode release notes pages, titles cited as returned.

**Dependencies:** get_apple_sdk_changelog (platform xcode; no Jev, no cost).

### docs-librarian-agent:dla-apple-swift-sdk-changelog

**Use when:** asked what changed in the Swift compiler, SwiftPM or standard library in an Xcode release. The argument is an Xcode version, never a Swift version; Apple has no separate Swift notes page, so the Swift sections of the Xcode notes are read.

**Do not use when:** whole Xcode notes (dla-apple-xcode-sdk-changelog), SwiftUI or SwiftData changes (frameworks, not toolchain), API docs (dla-apple-docs-search), Claude Code (dla-cc-changelog).

**Load with:** `Skill({skill: "docs-librarian-agent:dla-apple-swift-sdk-changelog", args: "26.4"})`

**Inputs:** an Xcode version `X`, `X.Y`, `X.Y.Z`, interval `A-B`, `latest N`, or empty for the newest. A Swift version (such as 6.2) makes no call; the skill asks for the Xcode version.

**Outputs:** the Swift toolchain sections of the Xcode release notes, titles cited as returned.

**Dependencies:** get_apple_sdk_changelog (platform xcode with swiftToolchain true; no Jev, no cost).

### docs-librarian-agent:dla-apple-safari-sdk-changelog

**Use when:** asked what changed in a Safari release or which WebKit features shipped (Safari Technology Preview is not covered).

**Do not use when:** API docs (dla-apple-docs-search), Claude Code (dla-cc-changelog), other platforms.

**Load with:** `Skill({skill: "docs-librarian-agent:dla-apple-safari-sdk-changelog", args: "18.4"})`

**Inputs:** `X`, `X.Y`, `X.Y.Z`, interval `A-B`, `latest N`, or empty for the newest.

**Outputs:** the Safari release notes pages, titles cited as returned.

**Dependencies:** get_apple_sdk_changelog (platform safari; no Jev, no cost).

### docs-librarian-agent:dla-cc-docs-search

**Use when:** the user asks ANYTHING about Claude Code itself (Anthropic coding CLI): how a feature, setting, permission, hook, plugin, skill, subagent, MCP server configuration, model, IDE integration, CLI flag, slash command or environment variable works, or what the docs at code.claude.com say about it, even if the question also mentions Swift, Xcode or Apple.

**Do not use when:** Apple, Swift or Xcode documentation (dla-apple-docs-search), general programming questions, anything outside code.claude.com.

**Load with:** `Skill({skill: "docs-librarian-agent:dla-cc-docs-search", args: "PreToolUse hook"})`

**Inputs:** a specific term or plain question about one Claude Code feature; optional `maxPages` (1 to 10) and `maxResults` (1 to 20).

**Outputs:** a short answer plus a report file with the full text of the matching Claude Code docs sections, cited by page URL and breadcrumb; changelog versions found by meaning when asked.

**Dependencies:** search_claude_code_docs, get_claude_code_doc_content, get_claude_code_changelog, search_claude_code_changelog. The changelog search requires Jev (a provider key). The docs search uses Jev when a key is set and otherwise the free docs site search, which ranks less well. A Jev search spends a little credit.

### docs-librarian-agent:dla-cc-changelog

**Use when:** the user asks what changed in a Claude Code release (one version, an interval or the newest); also the unofficial extended changelog when the user asks for the complete list.

**Do not use when:** Apple docs (dla-apple-docs-search), Claude Code feature docs (dla-cc-docs-search), topic search across versions (search_claude_code_changelog via dla-cc-docs-search).

**Load with:** `Skill({skill: "docs-librarian-agent:dla-cc-changelog", args: "2.1.300-2.1.310"})`

**Inputs:** a semver version `X.Y.Z`, `X.Y`, an interval `A-B`, or empty for the newest.

**Outputs:** the changelog entries, each version number and date line cited as returned.

**Dependencies:** get_claude_code_changelog (no Jev, no cost).

### docs-librarian-agent:dla-ask-the-librarian

**Use when:** the user types /dla-ask-the-librarian followed by one question about Apple developer documentation (APIs, Human Interface Guidelines, WWDC sessions, SDK and Xcode release notes) or Claude Code (features, settings, hooks, plugins, changelog), and wants only the answer with its sources, not the raw search results. It is the user-invocable entry point to the docs-librarian-main-agent.

**Do not use when:** an agent already has the documentation tools and skills loaded and can search directly (use the matching skill above); the question is empty.

**Load with:** not loaded by an agent with `Skill()`: the user invokes it as `/dla-ask-the-librarian <question>`; it forks to the docs-librarian-main-agent, which does the research in its own context.

**Inputs:** one plain question in `$ARGUMENTS`.

**Outputs:** the direct answer with the source URL of each fact (for Claude Code, also the section breadcrumb), or "Not found in the documentation" with the queries tried.

**Dependencies:** the docs-librarian-main-agent and, through it, all the docs-librarian CLI tools listed above.

## Resources

There is no references/ folder: the full per-skill table fits in this SKILL.md. Each skill folder under skills/ holds its own SKILL.md (and references/ where it has one).
