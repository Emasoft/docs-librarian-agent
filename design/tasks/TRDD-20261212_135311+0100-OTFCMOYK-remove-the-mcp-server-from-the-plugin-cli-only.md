---
trdd-id: OTFCMOYK
title: Remove the MCP server from the plugin, CLI only
column: todo
status: tasked
created: 2026-12-12T13:53:11+0100
updated: 2026-12-12T17:27:48+0100
current-owner: main-agent@apple-docs-mcp
created-by: main-agent@apple-docs-mcp
task-type: refactor
min-approval-requirement: none
assignee: main-agent@apple-docs-mcp
mandate: true
mandated-by: none
approved: true
approval-judge: main-agent@apple-docs-mcp
approval-datetime: 2026-12-12T13:53:11+0100
---

# Remove the MCP server from the plugin, CLI only

## STATE

Owner order 2026-12-12 (verbatim): remove the mcp server from the plugin completely. it must only be usable via cli.

Decisions taken by the agent after no answer to AskUserQuestion (300 s): depth = plugin only (delete .mcp.json, drop MCP tool names from agent, skills, READMEs, tests; the stdio server class stays in src as the CLI engine and is not registered by the plugin); librarian agent gets narrow Bash(${CLAUDE_PLUGIN_ROOT}/bin/docs-librarian:*) only, because rule forbids plain Bash for it without approval. User may veto either.

Steps: 1 delete .mcp.json. 2 agent tools line: Read, Skill, narrow Bash. 3 skills: remove the without-a-shell MCP sentences and mcp__ names. 4 READMEs and plugin.json description and keywords. 5 tests that assert MCP names. 6 bundle unaffected (CLI uses it).
2026-12-12 14:50 first-hand: .mcp.json deletion staged; skills (15 files), plugin.json, 4 READMEs, tests/skill-tool-names.test.ts edited by workers, test rerun by me 84/84. Agent file agents/docs-librarian-main-agent.md UNCHANGED and still lists mcp__ tools (no search tool until the owner answers narrow Bash vs plain Bash vs drop agent). Removal depth is PROVISIONAL: src/index.ts still holds the stdio server class and SDK imports, so the bundle still starts a stdio server when run without cli. Loss: hosts without a shell (claude.ai, Cowork) have no route. .github/workflows/notify-marketplace.yml:18 still lists .mcp.json in a path filter (harmless, CPV-generated, left). README cache TTL table still lists in-process TTLs: to qualify. Nothing committed; commit by pathspec apart from the staged bundle.
2026-12-12 17:40 commits 5d08749, 214e9e6, 738e4e9 (all local, unpushed, revertible) rest on the agent's provisional depth. HEAD is inconsistent until the bundle lands: the last committed bundle is c00b517 (no cli branch); the rebuilt bundle with runCli is only staged (blocked by the 300 s UBS limit, janitor 405/438/439). So at HEAD bin/docs-librarian runs the old bundle and the committed docs describe a command it cannot run. Do not push before the bundle commit. Agent file still lists mcp__ tools.

## Approval log

- 2026-12-12T13:53:11+0100 — MANDATE issued by main-agent@apple-docs-mcp (min-approval-requirement: none). Pre-approved: issuer authority >= required approver. No approval request was sent.
