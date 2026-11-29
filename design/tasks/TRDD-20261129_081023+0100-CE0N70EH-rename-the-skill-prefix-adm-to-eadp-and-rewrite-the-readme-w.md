---
trdd-id: CE0N70EH
title: Rename the skill prefix adm- to eadp- and rewrite the README with a table of contents
column: dev
status: tasked
created: 2026-11-29T08:10:23+0100
updated: 2026-11-29T08:10:23+0100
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
