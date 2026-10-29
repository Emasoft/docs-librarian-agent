# Restructure sub-step (d): READMEs (4 languages) and changelog links

Repo $CLAUDE_PROJECT_DIR, branch main, HEAD c42c071. Nothing staged, committed, pushed, tagged or released. All edits through the fastedit CLI.

## Verdict

STATE=README.md, README.ja.md, README.ko.md, README.zh-CN.md rewritten for the plugin; CHANGELOG.md and cliff.toml fixed for the wrong upstream links.
OUTCOME=[DONE]. CPV strict still exits 1, but no remaining finding concerns a README (details below).

## Files changed (all tracked, git can restore)

- README.md, README.ja.md, README.ko.md, README.zh-CN.md (whole file rewritten with fastedit create --force, then a Development section re-edit; git diff reviewed)
- CHANGELOG.md (5 lines)
- cliff.toml (7 added lines, no deletions)

## What the READMEs now contain (same structure in all four languages)

- Title Emasoft Apple Documentation plugin, BADGES-START/END markers wrapping a version-2.0.0-blue badge and the MIT badge, attribution line (based on kimsungwhee/apple-docs-mcp, MIT, independent fork, not on npm), language switcher, blank line before the translation note.
- Installation (heading starts with the word, because CPV matches the regex ^#+\s*installation, an emoji prefix breaks it): requirements (Claude Code, node 22 or later on PATH since the native installer ships no Node, about 39 MB per installed version), /plugin marketplace add + /plugin install, the claude plugin CLI form with --scope user, update and uninstall, the mcp__plugin_emasoft-apple-documentation-plugin_apple-docs__<tool> naming note, troubleshooting (node not on PATH; search backend note).
- Usage examples (all fences have a language: text, bash), Available Tools, Technical Architecture (now the plugin layout), Performance, Caching, WWDC Data (39 MB, bundled in the plugin), Configuration, Development, Contributing (Conventional Commits), License (original copyright kimsungwhee, additions Emasoft, link to servers/apple-docs/THIRD_PARTY_LICENSES.txt), Disclaimer, footer links to the new repo.
- Development: pnpm commands (install --frozen-lockfile, build, typecheck, lint, test, start), committed bundle plus freshness test, no npm/bun lockfile plus guard test and the reason, cheerio load-parse re-verification note (A16), release via uv run python scripts/publish.py.
- Translation note in ja, ko, zh-CN says the installation, configuration and development sections are machine translated from English. ko previously had HTML comments marking machine translation; they were dropped because the new note covers it.

## Removed from the READMEs

npm version badge (badge.fury.io); every npx / npm install -g / pnpm add -g snippet; the Claude Desktop, Autohand, Cursor, VS Code, Windsurf, Zed, Cline, Amazon Q and Windows client configs; the npx caching and PATH troubleshooting entries; pnpm run dev, pnpm run clean, npx --test; the promotional keyword line and the centered footer block; links to the upstream issues and docs.

## Accuracy corrections found while rewriting (verified, not in the brief)

1. Tool list: the old README tables named tools that the server does not expose (search_wwdc_videos, get_wwdc_video_details, list_wwdc_topics) and omitted others. I started the bundle (servers/apple-docs/index.js, minimal env) and read tools/list: 23 tools. The table now lists exactly those 23 (added list_wwdc_videos, search_wwdc_content, get_wwdc_video, get_wwdc_code_examples, browse_wwdc_topics, find_related_wwdc_videos; kept list_wwdc_years). The ja, ko and zh-CN tables were further behind (14 to 20 rows) and now also have 23 rows.
2. Configuration: the USER_AGENT_ROTATION_ENABLED / USER_AGENT_POOL_STRATEGY / USER_AGENT_MAX_RETRIES / USER_AGENT_POOL_CONFIG table does not exist in the code (grep over src finds none; http-client.ts hard-codes strategy random). Replaced by the env vars the code really reads: APPLE_DOCS_MCP_CACHE_DIR, APPLE_DOCS_MCP_CACHE_MAX_BYTES (default 1 GiB), MCP_DEBUG, DEFAULT_ACCEPT_LANGUAGE, DISABLE_LANGUAGE_ROTATION, DISABLE_SEC_FETCH, DISABLE_DNT, SIMPLE_HEADERS_MODE.
3. Stale version claims (Zod v4.0.5, MCP SDK v1.15.1) and the npm-package wording for WWDC data replaced; data size 35 MB changed to about 39 MB (du of data/ is 39M).
4. UNVERIFIED: the sentence "export the variables in the shell that launches Claude Code" assumes Claude Code passes its environment to the plugin MCP server; I did not test it.
5. Card-worthy, not changed: the design download cache is a per-process mkdtemp dir under os.tmpdir() (this is A15); the README states that honestly.

## CHANGELOG.md and cliff.toml (orchestrator addition 2)

Choice: keep the links, pointing at upstream. Reason: publish.py stage 13 regenerates CHANGELOG.md from scratch (git-cliff --bump --tag ... -o CHANGELOG.md), so editing only the file would be undone at the first release and the wrong links would return.
- cliff.toml: four commit_preprocessors entries added before the generic (#NN) rule, each anchored on the commit subject text (not on the bare number, because this repo own future PR #3, #31, #34, #35 would otherwise be mislinked), rewriting (#34) (#35) (#31) (#3) to ([upstream #NN](https://github.com/kimsungwhee/apple-docs-mcp/issues/NN)). GitHub redirects issues/NN to pull/NN. The generic rule still links this repo own future PR numbers to this repo.
- CHANGELOG.md: replaced by the git-cliff output with the new config (fastedit duplicate --force from a scratchpad render). git diff: 4 link lines changed plus one new entry for commit c42c071 (step c) that the previous render predated. Verified by re-rendering: output equals the file.
- Side effect: CPV now reports RC-PIPELINE-DRIFT-001 (WARNING, non-blocking) for cliff.toml as well, 6 drift warnings instead of 5. Revert cliff.toml and the 4 changelog lines if you prefer zero drift; then the wrong links come back on regeneration.

## Checks (command, exit, result)

| Check | Exit | Result |
|---|---|---|
| markdownlint-cli2 on the 4 READMEs + CHANGELOG.md (repo .markdownlint.json) | 0 | 0 issues |
| markdownlint-cli2 on *.md, tests/**/*.md, .github/**/*.md | 0 | 0 issues in 7 files |
| cspell --config .cspell.json (4 READMEs, CHANGELOG.md, cliff.toml) | 0 | 0 issues |
| grep README*.md for npm install (word-boundary), npx, @kimsungwhee/apple-docs-mcp, pnpm dev, release:, npm publish, pnpm run dev, pnpm run clean, badge.fury | 1 | no hits. A plain grep for npm install also hits the substring in pnpm install --frozen-lockfile; that is expected and canonical |
| final newline, double blank lines in the 4 READMEs | - | final newline present, no double blank lines |
| external URLs in READMEs (8) via curl -L | - | all 200 (the two dead upstream URLs went away with the client sections) |
| pnpm test (full) | 0 | 43 suites, 550 tests passed |
| claude plugin validate . --strict | 0 | passed |
| CPV plugin --strict (CLAUDE_PRIVATE_USERNAMES=whoami) | 1 | CRITICAL 126, MAJOR 68, MINOR 24, NIT 37, WARNING 8 (before: NIT 41, WARNING 27). validate_readme phase ran and reports nothing: the MD047 and MD012 NITs, the missing installation/usage, code-fence-language, BADGES marker and version badge warnings and the dead-URL warnings are gone |
| pnpm build, tsc, eslint | not rerun | no source file changed in this sub-step |

## Remaining CPV strict findings (none README related; same as the step c report)

data/wwdc skillaudit findings (CRITICAL/MAJOR/MINOR/NIT, needs a user decision); src/utils/logger.ts:77 and src/utils/http-headers-generator.ts:113 (CRITICAL), src/utils/plugin-version.ts:21 (MAJOR); servers/apple-docs/index.js MINOR raw control characters; eslint MAJOR (no flat config, step e / TRDD-4RXQ5L25); WARNINGs RC-DATA-INSTALLER-001, RC-DEP-TAG-MISSING, RC-PIPELINE-DRIFT-001 x6 (publish.py, ci.yml, release.yml, notify-marketplace.yml, cliff.toml, .mega-linter.yml).

## Not done (outside the assignment)

- No separate third-party notices document: the build already emits servers/apple-docs/THIRD_PARTY_LICENSES.txt and the README links to it.
- package.json engines and the esbuild target stay at their current value; the README states Node.js 22 as instructed, the orchestrator aligns the code in a following task (until then the README promises 22 while the bundle targets node20, which is compatible).
- design/proposals and design/refused remain untracked, not mine.
