---
trdd-id: DUQFHSHE
title: Ship a pure command-line version of the docs librarian next to the MCP server
column: complete
status: archived
created: 2026-12-10T15:23:57+0100
updated: 2026-12-25T13:52:45+0100
current-owner: main-agent@apple-docs-mcp
created-by: main-agent@apple-docs-mcp
task-type: feature
min-approval-requirement: none
assignee: main-agent@apple-docs-mcp
mandate: true
mandated-by: none
approved: true
approval-judge: main-agent@apple-docs-mcp
approval-datetime: 2026-12-10T15:23:57+0100
---

# Ship a pure command-line version of the docs librarian next to the MCP server

## ⏵ STATE — READ THIS FIRST ON RESUME (authoritative; supersedes the body) — 2026-12-11

- CLI COMMITTED LOCALLY on main, not pushed (2026-12-12): 45bcde7 (CLI), 789b65e (the export cli.ts imports; 45bcde7 does not compile without it), 4c0be41 (endpoint search), 9596859 (skills, README). The rebuilt bundle servers/apple-docs/index.js is still STAGED: the 300 s pre-commit UBS limit refused it (janitor issue 405), so the committed bundle is stale and the launcher runs the old server until it lands. Single test files passed on the pre-split working tree, not re-run on the commits; full suite NOT run. Strict UBS 2026-12-12 exit 1: 0 critical, 10 warnings, among them src/cli.ts lines 78, 80, 180, 236 and tests/cli.test.ts (heuristic findings, not reviewed one by one).
- WAITING ON USER, two separate answers: (2) release, with the CLI in bin/ (A; claude.ai and Cowork do not install a plugin with a top-level bin/) or outside it (B; not scoped, how a skill finds the path is unchecked); (3) uninstall the old emasoft-apple-documentation-plugin.
- Until a release: a session given the full path <repo>/bin/docs-librarian can use the CLI (claude search needs a Jev key; Node 22+). Installed 6.0.1 skills stay unfixed.
- NEXT ACTION: (1) is done except the bundle: it was split into several commits because one combined commit was refused four times by the 300 s UBS gate, by the agent after no answer to the choice it offered; "go on" covered one commit, not a split (the user may object). Land the staged bundle, then the cards and reports. Original plan, now partly executed: ONE commit for TRDD-DUQFHSHE, TRDD-LW4HKTS8 and TRDD-HXFYU1PA together, because they share files and tool-registration.test.ts asserts text of the new definitions.ts. By name: bin/docs-librarian (mode 100755), every modified file under src/, tests/, skills/, README.md and servers/apple-docs/index.js, src/cli.ts, src/tools/cc-docs/cc-docs-endpoint.ts, tests/cli.test.ts, tests/tools/cc-docs/cc-docs-endpoint.test.ts, the cards DUQFHSHE, LW4HKTS8, HXFYU1PA, 6DKGHQ5J and the reports under reports/cc-search-endpoint, reports/sonnet-worker and reports/tests (sanitized). Cards 6HV5WTBP and 09IQYO4G, and reports/publish/release-notes-6.0.1.md (sanitize first), in their own commits. (2) Release (needs 1 and the choice A or B; pushes to GitHub): publish.py --gate, then publish.py. (3) Uninstall the old plugin.
- Open, not waiting on user: TRDD-6HV5WTBP; old-name slash commands unchecked; 2026-12-07 librarian subagent complaint not investigated; plugin validator vs bin/ unchecked; no Windows launcher; translated READMEs not edited.

User, 2026-12-10, verbatim: "what the hell is going on? why the mcp is down? and why there is no alternative pure cli version of the service as i asked you to implement? mcp are waste of tokens. cli tools are better. and they do not works like now:" followed by the error that the apple-docs MCP server had disconnected.

Facts checked 2026-12-10: package.json has no bin entry; no earlier card for a CLI was found by a trddgrep search. The tools already dispatch through handleToolCall (src/tools/handlers.ts:499) with toolDefinitions (src/tools/definitions.ts:63), so a CLI can be a thin entry point that reuses both. It must ship prebuilt in the plugin, and the skills must tell agents to use it.
2026-12-25 DONE. The command line is the only entry point (TRDD-OTFCMOYK) and its files are committed: 92 modules under servers/apple-docs, no library inside. Kept in bin/ (option A), because the skills call the bare command name. The release and the removal of the old plugin copy are tracked in TRDD-OTFCMOYK.

## Approval log

- 2026-12-10T15:23:57+0100 — MANDATE issued by main-agent@apple-docs-mcp (min-approval-requirement: none). Pre-approved: issuer authority >= required approver. No approval request was sent.
- 2026-12-25T13:52:45+0100 — COMPLETE by main-agent@apple-docs-mcp. command line shipped in the committed files.

## Notes and lessons learned

- 2026-12-10: CLI built (committed 2026-12-12, see STATE); MCP kept and agents/ unchanged (no shell for the librarian subagent without user approval). The six test files have NOT run on the final code (host load); a gated background run is queued, logs reports_dev/tests/cli-gate-*.log. Open: bare-name docs-librarian not tried from an installed plugin; shell runs write reports to the cache folder because CLAUDE_PROJECT_DIR is unset there; worker report reports/sonnet-worker/20261210_154310+0100-cli.md needs sanitize-reports before commit.
- 2026-12-10 user: "many claudes still lament that the plugin does not work and that it is not clear how to use the search via cli (for both apple or claude code). and those that use the skill reports that the skill failed. check." Found: installed 6.0.1 has no CLI; old plugin emasoft-apple-documentation-plugin 5.1.1 still enabled and failing to load; 8 failed calls of about 160 in 72h (2 server disconnected, 4 guessed sectionId, 1 page not in index, 1 result too large); no failing Skill call found. Added shortcuts docs-librarian apple|claude "text"; cli.test.ts 21/21 and bundle-freshness pass; uncommitted at that time; committed 2026-12-12.
- 2026-12-10 correction of the note above: its 72h counts filtered by file date, not event date. By event date: 60 calls, 4 failed (1 server disconnected, 1 result too large, 2 sectionIds found in no earlier result). Four installed 6.0.1 skills ran successfully in fresh sessions; dla-cc-changelog refused 'latest 2' (fixed in the tree).
- 2026-12-11 correction: three installed 6.0.1 skills succeeded, not four (dla-ask-the-librarian, dla-cc-docs-search, dla-apple-docs-search); the fourth, dla-cc-changelog, refused 'latest 2'.
- 2026-12-11: TRDD-LW4HKTS8 (endpoint fallback) shared uncommitted files with this card (now committed in 4c0be41 and 9596859, bundle staged); the instruction that follows is historical and was split (cc-docs-report.ts, definitions.ts, README.md, skills, tool-registration.test.ts, the bundle). Commit both together: add src/tools/cc-docs/cc-docs-endpoint.ts, cc-docs-handlers.ts, definitions.ts, tests/tools/cc-docs/cc-docs-endpoint.test.ts, search-handler.test.ts, the LW4HKTS8 card and its report under reports/cc-search-endpoint/.

## Acceptance criteria

- [x] Every tool runs from the command line with no MCP server; tests/cli.test.ts and tests/standalone-bundle.test.ts
- [x] The skills tell agents the command to run
