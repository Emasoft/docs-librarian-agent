---
trdd-id: NVCRSC0D
title: Rename the plugin to docs-librarian-agent with dla prefixes, a docs-librarian-main-agent and a dla-ask-the-librarian skill
column: dev
status: tasked
created: 2026-12-03T17:25:51+0100
updated: 2026-12-03T18:34:07+0100
current-owner: main-agent@apple-docs-mcp
created-by: main-agent@apple-docs-mcp
task-type: refactor
min-approval-requirement: none
assignee: main-agent@apple-docs-mcp
mandate: true
mandated-by: none
approved: true
approval-judge: main-agent@apple-docs-mcp
approval-datetime: 2026-12-03T17:25:51+0100
implementation-commits: [67e5ac9, 81740b9, 05c06dc, 762be0b]
---

# Rename the plugin to docs-librarian-agent with dla prefixes, a docs-librarian-main-agent and a dla-ask-the-librarian skill

## User orders (verbatim, 2026-12-03)

"you must also create an agent, with haiku model and effort high, called librarian-agent, that will be spawned and will respond to questions as if it were knowledgable with all the topics of both apple docs and anthropic cc docs. ... it will just respond to the agent caller that spawned it with the answer to the question, not with all the results and all documentation snippets. ... be sure it will have in its skills field all the skills of the plugin, and only the tools it needs, nothing else allowed, to save tokens."

"i correct myself: make the librarian agent name `docs-librarian-main-agent`. And rename the whole plugin `docs-librarian-agent`, changing the prefixes of all skills, commands and subagents in dla-* (dla = docs librarian agent ). also make a skill that the user can invoke to ask a question to the docs librarian main agent, called /dla-ask-the-librarian ."

Answer to the agent question (2026-12-03): "Rename repo + marketplace (Recommended)" = rename the GitHub repo Emasoft/emasoft-apple-documentation-plugin to Emasoft/docs-librarian-agent, update URLs, replace the marketplace entry with the new name in the same release.

## Decisions

- plugin.json name docs-librarian-agent (displayName Docs Librarian Agent); package.json and pyproject names follow.
- Skills eadp-* -> dla-* (13 dirs, git mv); the catalog skill becomes dla-the-skills-menu. The plugin has no commands/ folder.
- Agent agents/librarian-agent.md -> agents/docs-librarian-main-agent.md; its MCP tool ids change to mcp__plugin_docs-librarian-agent_apple-docs__<tool> because the plugin name is part of the id. The MCP server key apple-docs and the tool names stay.
- New skill dla-ask-the-librarian: context: fork, agent: docs-librarian-agent:docs-librarian-main-agent, background: false (a background fork gets a narrower tool set and the user waits for the answer anyway), body = the question in $ARGUMENTS plus the answer contract. Source: Claude Code docs, skills > Run skills in a subagent.
- Live files only: historical text (CHANGELOG entries, design/archived, reports/, reports_dev/, docs_dev/) keeps the old names.
- Major version bump: every skill name and the plugin id change, users reinstall under the new name, and CLAUDE_PLUGIN_DATA moves, so the WWDC data downloads once more.

## Steps

1. Orchestrator: git mv the 13 skill folders and the agent file.
2. Worker: rewrite eadp- / emasoft-apple-documentation-plugin / librarian-agent references in live files (skills, agents, .claude-plugin, package.json, pyproject.toml, cliff.toml, .cspell.json, .github/workflows, .mcp.json if needed, src, scripts, tests/skill-frontmatter.test.ts, tests/skill-tool-names.test.ts).
3. Worker: create skills/dla-ask-the-librarian/SKILL.md and list it in dla-the-skills-menu.
4. Docs worker: 4 READMEs (rename, librarian agent, ask skill, plus the fix-all docs of M2, M3, M5).
5. Repo rename and marketplace entry at publish time.

## Acceptance criteria

- [ ] no live file names the old plugin, the eadp- prefix or librarian-agent
- [ ] claude plugin validate and CPV strict pass
- [ ] /dla-ask-the-librarian answers one test question through the agent
- [ ] repo renamed and marketplace entry replaced

## Approval log

- 2026-12-03T17:25:51+0100 — MANDATE issued by main-agent@apple-docs-mcp (min-approval-requirement: none). Pre-approved: issuer authority >= required approver. No approval request was sent.

## Repo rename safety

User order (verbatim, 2026-12-03): "be careful when renaming the github repo, since that will surely break the git references". Before the rename, inventory every reference to Emasoft/emasoft-apple-documentation-plugin: local git remote URL, .claude-plugin/plugin.json and package.json repository/homepage, README links and badges, .github/workflows (release, notify-marketplace, ci), the CPV publish config, the emasoft-plugins marketplace entry (source URL and name), and other local clones or caches (the installed plugin cache, the marketplace clone). Rename only after every in-repo reference points at the new name, then: gh repo rename, git remote set-url origin to the new URL, git fetch to prove it, then the marketplace change through its own repo flow. GitHub redirects the old URL, but a redirect is not relied on: every reference is updated. References in the user's own global rules (~/.claude/rules) are reported to the user, not edited.

## Progress

2026-12-03: rename done (05c06dc). Probe confirmed /docs-librarian-agent:dla-ask-the-librarian answers with a source URL. examples.md matches the old file byte for byte; tools.md changes only the tool-id prefix on line 3. Remaining: version 6.0.0, build, full suite, CPV strict, GitHub repo rename, publish.
2026-12-03T18:34:06+0100 — also remaining: rename the Emasoft/emasoft-plugins marketplace entry (name, source.repo, repository, description) to docs-librarian-agent before the publish push; its update-submodules.yml matches the dispatch on entry name only and never adds entries.
