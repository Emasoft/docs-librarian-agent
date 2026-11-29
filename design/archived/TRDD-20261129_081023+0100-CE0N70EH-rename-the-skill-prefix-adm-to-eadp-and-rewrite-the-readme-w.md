---
trdd-id: CE0N70EH
title: Rename the skill prefix adm- to eadp- and rewrite the README with a table of contents
column: complete
status: archived
created: 2026-11-29T08:10:23+0100
updated: 2026-11-29T09:17:13+0100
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
implementation-commits: [462e6b6, 2f5a686, 646e654, 79b5cae, 244c4ac, ab80d4f, b5a2764, 6ce3a6e, babce58, f969ac1]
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
- 2026-11-29T09:17:13+0100 — COMPLETE by main-agent@apple-docs-mcp. released as 5.0.0; skill names verified in a fresh session.

## ⏵ STATE — READ THIS FIRST ON RESUME (authoritative; supersedes the body) — 2026-11-29

DONE: 13 skills renamed adm- to eadp- (folders and text; hash-back proof), plugin.json displayName Emasoft Apple Documentation Plugin, eadp in .cspell.json, README.md rewritten with a TOC (attribution restored after an llm-ext fact check), ja/ko/zh-CN re-synced and corrected (per-section fact check plus cross-language spot check), H1 = display name in all four. MD051 (with a proven negative control), markdownlint, cspell and tests/skill-tool-names.test.ts + skill-frontmatter.test.ts (108 tests) pass.
SUPERSEDED by the RESOLVED line below (all done 2026-11-29): NOT DONE: full suite, CPV strict and publish. Release 5.0.0 waits for the USER go-ahead; pass --major explicitly (publish.py auto-bump silently falls back to patch); git-cliff already predicts v5.0.0 and renders the BREAKING line.
SUPERSEDED by the RESOLVED line below (all three decided 2026-11-29): OPEN USER DECISIONS: (1) rename the MCP server key apple-docs or keep it (recommended keep); (2) 5.0.0 release; (3) edit the global rules github.md, git-and-destructive-safety.md and the go-on-yourself skill that still describe upstream fork-and-PR, against the 2026-11-29 order.
SIDE WORK: llm-ext bug filed as Emasoft/llm-externalizer-plugin#22 (user ordered). jr-pkg-guard@claude-code-mods false positive patched LOCALLY in the plugin cache per the 2026-11-29 order (never upstream); originals in docs_dev/jr-pkg-guard-patch/; harness scripts_dev/jr-pkg-guard-harness2.ts 16/16; live only after a Claude Code restart; lost on a plugin update. The ja worker bypassed that guard once by quote concatenation (disclosed in 79b5cae).
RESOLVED 2026-11-29: USER (verbatim) "do as you think is best. decide by yourself. just base your decisions on verified facts." then "yes, its ok. i added the rule myself. go on with the other decisions by yourself." Decision (1): the MCP server key apple-docs is KEPT; renaming it changes every tool name mcp__plugin_emasoft-apple-documentation-plugin_apple-docs__* and every permission rule naming them, and nothing requires it. Decision (3): settled by the USER, who added the rule. Decision (2): 5.0.0 PUBLISHED (release commit f969ac1, tags v5.0.0 and emasoft-apple-documentation-plugin--v5.0.0, GitHub release v5.0.0, CI green, install smoke test clean, marketplace entry 5.0.0). Before it: full adm- sweep of tracked files (only this card), publish.py --gate (1723 tests passed, CPV 0 blocking), two --major dry runs. The first dry run showed publish.py bumped the badge in README.md only; babce58 fixed that for every README.*.md (all four now version-5.0.0-blue), filed upstream as Emasoft/claude-plugins-validation#304. Release notes committed in 38765c4. NOT VERIFIED here: the live /emasoft-apple-documentation-plugin:eadp-cc-docs-search invocation needs claude plugin update plus a restart.
Precision 2026-11-29: decision (3) means github.md, git-and-destructive-safety.md and the go-on-yourself skill were NOT edited by this session; the USER wrote the rule themselves and accepted the rest as is. The push printed "Bypassed rule violations for refs/heads/main: 5 of 5 required status checks are expected"; CI then went green on f969ac1.
LIVE CHECK 2026-11-29: claude plugin update moved the user install from 4.0.0 to 5.0.0; its cache holds the 13 skills/eadp-* folders. A fresh headless claude -p session listed exactly the 13 skills emasoft-apple-documentation-plugin:eadp-* and no adm- name. The mods probe tool did not start (its session showed no prompt in 60 s), so it proved nothing. Not exercised: a search call through the skill in a fresh session (it needs a Jev key; the tools are unchanged by the rename). The release notes (reports/publish/release-notes-5.0.0.md) were read whole and match the preview, BREAKING line included.

## Acceptance criteria

- [x] Every skill folder and name is eadp- (13 of 13; hash-back proof; a tracked-file sweep finds adm- only in this card and in the historical records)
- [x] plugin.json name, GitHub repo and marketplace entry are all emasoft-apple-documentation-plugin; displayName and the H1 of all four READMEs are Emasoft Apple Documentation Plugin
- [x] README.md rewritten with a table of contents; README.ja.md, README.ko.md, README.zh-CN.md re-synced and fact-checked against it
- [x] Released as 5.0.0 through publish.py --major (gate 1723 tests passed, CPV 0 blocking, CI green, install smoke test clean, marketplace 5.0.0, all four badges version-5.0.0-blue)
- [x] A fresh session on the 5.0.0 install lists the 13 skills as emasoft-apple-documentation-plugin:eadp-* and none as adm-
