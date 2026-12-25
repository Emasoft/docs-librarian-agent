---
trdd-id: OTFCMOYK
title: Remove the MCP server from the plugin, CLI only
column: todo
status: tasked
created: 2026-12-12T13:53:11+0100
updated: 2026-12-25T08:57:23+0100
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
2026-12-13 owner goal (verbatim): fix all issues open on the github repo. complete all TRDDs. comunicate with the janitor via sendmessage or opening an issue on the janitor github repo. then publish and install the plugin.
2026-12-13 owner answer (AskUserQuestion) on the librarian agent shell access: Yes, Bash plus guard hook (Recommended). Docs (reports_dev/cc-docs-search/20261213_012715+0100-subagent-frontmatter report, lines 94 and 453): a specifier on a tools entry does not narrow Bash, so the agent gets plain Bash plus a plugin PreToolUse hook that denies any Bash command from that agent that is not one plain docs-librarian invocation.
2026-12-13 agent decision on depth: completely, read plainly, means the stdio server mode goes too (Server class run(), StdioServerTransport, request handlers, pnpm start, resident-mode README text, their tests). The handler layer that cli.ts drives stays. SDK type imports become local types so the SDK dependency can go. Janitor asked on issue 438 and by SendMessage for the UBS exclusion, because UBS alone on the bundle hits its 900 s timeout.
Plan: A remove the stdio server (src, tests, package.json, README); B agent file plus guard hook plus test; then 3RYA5WEJ age sweep, 09IQYO4G (issue 26), 6HV5WTBP, backburner triage; one bundle rebuild; full suite; CPV strict; publish with a major bump; install.
2026-12-13 owner order (verbatim): lots agents search for things related to claude code using the apple-docs-search skill, instead of the cc-docs-search skill. you must make the description more clear. Done in commit d785ab2 for the two skill descriptions and the skills menu; still to do after worker A: the CLI help text and the agent description, then check routing live after install.
2026-12-13 measured: UBS honors .ubsignore but not for explicit --files (the janitor hook calls ubs --files), so a project .ubsignore does not exclude the bundle: scratch copy, exit 124 after 120 s while still scanning one file directly. Only the janitor exclusion release unblocks the bundle commit. Commits so far: ca0d1f2 (stdio server removed), 926d2a4 (tests, package, READMEs), a54e446 (issue 26 temp sweep), d8a074c (91Q7YALF), 38e54c5 (6HV5WTBP), a810e4d (agent guard), c22c619 and d785ab2 (skill routing).
2026-12-13 progress: committed 82022d4 (1-hour sweep, 3RYA5WEJ), c8ba4c7 (dead code), 5769375 and 71b2b5f (cc-docs tests, schema text), e9cba9c, d8a074c, 38e54c5, a54e446, ca0d1f2, 926d2a4, a810e4d, d785ab2, c22c619. Open: README lines 357 and 431 in 4 READMEs still say later calls read the WWDC data from disk and omit the age delete; rebuild the bundle (pnpm build), stage it, rerun standalone-bundle and bundle-freshness tests; the bundle commit needs the janitor exclusion release (issue 438); move moot cards GZECHF9J (CPV 237 NOT_PLANNED, verified), 3LSMA9YE, MXIYJEC7; still to do: XVSVD8V3, EY76IXU3, 6DKGHQ5J, 3BEL6H8T, P0HNILDL rest; spikes BMP1UIS8, 4ZA7GM1I and external Q23MSNKP cannot be completed here; full suite; typecheck; CPV strict; publish with a major bump; install; live check of the guard hook agent_type.
2026-12-25 owner asked again why agents seem to use the Apple search for Claude Code docs. Measured over all saved sessions: 160 Claude Code docs searches used the right tool, 0 of 1,067 Apple searches matched Claude Code keywords (keyword match only). The visible cause is the MCP server name apple-docs in every tool label, which disappears with the server; the reworded descriptions (d785ab2, c22c619) are still unreleased, installed is 6.0.1. Janitor 3.13.4 added git config janitor.precommitUbsTimeout (60 to 3600) but no file exclusion (438 still open). Trying the bundle commit with that limit at 3600 and UBS_MODULE_TIMEOUT raised, nothing skipped.
2026-12-25 bundle commit: NOT a time problem only. (1) The 32 min attempt was stopped: an auto-commit moved HEAD, and git refuses a commit whose HEAD moved while its hook ran (tested in a scratch repo, exit 128). (2) UBS refuses the bundle anyway: 4 critical findings, all false positives by reading: src/utils/http-headers-generator.ts validateHeaders (User-Agent compare; the method is used by tests only), src/tools/apple-sdk/apple-sdk-fetch.ts (url.password === ''), zod mergeDefs (deletes __proto__), css-select aliases.js (a selector). Its secret-compare rule taints variable names file-wide, so false positives grow with file size. (3) UBS is slow on one big file: 16,000 lines not done in 150 s, all 20 module-aligned slices of about 3,000 lines done in 3 min. (4) import * as z from 'zod' instead of { z } cuts the bundle from 52,559 to 38,690 lines (scratch build; the zod locales drop out). DO NOT commit the bundle from a linked worktree: the hook skips UBS there, which would pass an unscanned file.
2026-12-25 later: the 4 critical findings above are the ones seen in slices, not a total: no whole-file scan has finished. Done: validateHeaders deleted (85090b9); zod imported as a namespace (378ff1b), a fresh build is 38,664 lines instead of 52,558 and prints the same bytes as the old bundle for 10 commands, 6 of them error messages. The committed and the staged bundle are now stale; the new one is in builds_dev/bundle-new. A split build was not made: a separate zod file cannot be tree-shaken. Running: one full UBS scan of the new bundle outside any commit, to learn its real time and full list of criticals. The owner has not approved ubs:ignore markers nor precommit_ubs_mode=advisory.
2026-12-25 08:53 RESULT: the full UBS scan of the new 38,664-line bundle hit its 3500 s module limit: exit 2, Files 0. So neither ubs:ignore markers nor advisory mode can pass a single-file bundle (the hook refuses a scan that did not complete). Left: a janitor exclusion for a generated file (issue 438 request 1), or a build made of several smaller files. The marker works on the three flagged slices (scratch test); no owner approval to use it yet.

## Approval log

- 2026-12-12T13:53:11+0100 — MANDATE issued by main-agent@apple-docs-mcp (min-approval-requirement: none). Pre-approved: issuer authority >= required approver. No approval request was sent.
