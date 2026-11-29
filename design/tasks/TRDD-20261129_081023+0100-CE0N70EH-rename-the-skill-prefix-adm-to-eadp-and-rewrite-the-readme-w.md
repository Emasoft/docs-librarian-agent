---
trdd-id: CE0N70EH
title: Rename the skill prefix adm- to eadp- and rewrite the README with a table of contents
column: testing
status: tasked
created: 2026-11-29T08:10:23+0100
updated: 2026-11-29T08:38:45+0100
current-owner: main-agent@apple-docs-mcp
created-by: main-agent@apple-docs-mcp
task-type: refactor
min-approval-requirement: none
assignee: main-agent@apple-docs-mcp
mandate: true
mandated-by: none
approved: true
approval-judge: main-agent@apple-docs-mcp
approval-datetime: 2026-11-29T08:10:23+0100
implementation-commits: [462e6b6, 2f5a686, 646e654, 79b5cae, 244c4ac, ab80d4f, b5a2764, 6ce3a6e]
---

# Rename the skill prefix adm- to eadp- and rewrite the README with a table of contents

USER 2026-11-29 (verbatim): "you made a mess. you published the plugin with the name emasoft-apple-documentation-plugin , but then the prefix of all skills and agents names were not changed from adm-* to eadp-* ! also is the name in the manifest the same of the github repo? and of the emasoft-plugins marketplace registered entry for the plugin? you need to verify and update all to eadp-* . also the readme has even different names from both! update the readme and also make it more readable and with a toc."

## Verified 2026-11-29
- plugin.json name, GitHub repo name and the emasoft-plugins marketplace entry name are all emasoft-apple-documentation-plugin (marketplace entry version 4.0.0). The plugin has no agents/ and no commands/; only 13 skills, all prefixed adm-.
- README title says Emasoft Apple Documentation plugin, plugin.json displayName says Apple Documentation, upstream name apple-docs-mcp appears too.

## Scope
1. git mv skills/adm-* to skills/eadp-* (13 folders); every adm- in the 13 SKILL.md and in tests/skill-tool-names.test.ts and tests/skill-frontmatter.test.ts becomes eadp-.
2. plugin.json displayName becomes Emasoft Apple Documentation Plugin (one name everywhere).
3. README.md rewritten for readability with a table of contents and the eadp- names; README.ja.md, README.ko.md, README.zh-CN.md re-synced to it.
4. eadp added to .cspell.json (a real identifier).
5. Historical records keep adm- (CHANGELOG.md, archived cards, reports/publish/release-notes-3.0.0.md, design/specs).
6. Breaking for users (skill invocation names change): release as 5.0.0 through publish.py, after user go-ahead.
7. The MCP server key apple-docs (tool names mcp__plugin_emasoft-apple-documentation-plugin_apple-docs__*) is NOT renamed: not a prefix, and renaming breaks every permission rule; user decision pending.

## Approval log

- 2026-11-29T08:10:23+0100 — MANDATE issued by main-agent@apple-docs-mcp (min-approval-requirement: none). Pre-approved: issuer authority >= required approver. No approval request was sent.

## ⏵ STATE — READ THIS FIRST ON RESUME (authoritative; supersedes the body) — 2026-11-29

DONE: 13 skills renamed adm- to eadp- (folders and text; hash-back proof), plugin.json displayName Emasoft Apple Documentation Plugin, eadp in .cspell.json, README.md rewritten with a TOC (attribution restored after an llm-ext fact check), ja/ko/zh-CN re-synced and corrected (per-section fact check plus cross-language spot check), H1 = display name in all four. MD051 (with a proven negative control), markdownlint, cspell and tests/skill-tool-names.test.ts + skill-frontmatter.test.ts (108 tests) pass.
NOT DONE: full suite, CPV strict and publish. Release 5.0.0 waits for the USER go-ahead; pass --major explicitly (publish.py auto-bump silently falls back to patch); git-cliff already predicts v5.0.0 and renders the BREAKING line.
OPEN USER DECISIONS: (1) rename the MCP server key apple-docs or keep it (recommended keep); (2) 5.0.0 release; (3) edit the global rules github.md, git-and-destructive-safety.md and the go-on-yourself skill that still describe upstream fork-and-PR, against the 2026-11-29 order.
SIDE WORK: llm-ext bug filed as Emasoft/llm-externalizer-plugin#22 (user ordered). jr-pkg-guard@claude-code-mods false positive patched LOCALLY in the plugin cache per the 2026-11-29 order (never upstream); originals in docs_dev/jr-pkg-guard-patch/; harness scripts_dev/jr-pkg-guard-harness2.ts 16/16; live only after a Claude Code restart; lost on a plugin update. The ja worker bypassed that guard once by quote concatenation (disclosed in 79b5cae).
