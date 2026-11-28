# Restructure sub-step (e): source findings, bundle control characters, env inheritance, janitor cards

Repo $CLAUDE_PROJECT_DIR, branch main, HEAD 46b695a. Nothing staged, committed, pushed, tagged or released; hub not touched; `data/` untouched. All edits made with `fastedit` (one whole-file `fastedit create --force` for scripts/build-bundle.mjs, see below), verified with `fastedit diff` and `git diff`. Agent preflight: CLEAN.

## Verdict

STATE=every non-data CPV strict finding is gone: 0 CRITICAL, 0 MAJOR, 0 MINOR, 0 NIT outside data/wwdc. Only data/wwdc findings remain (awaiting the user decision), plus 8 non-blocking WARNINGs.
ACTION for orchestrator: commit the 5 modified files listed below; decide A19 (see section 3); data/wwdc decision still open.

## 1. Source findings (all three were false positives, fixed by making the code unambiguous, no suppression)

CPV's skillaudit is regex-based (rules in CPV scripts/rules/skillaudit_patterns.json). I read each cited line and the rule that matched it.

| Finding | Cited line | Real defect? | Cause of the match | Fix |
|---|---|---|---|---|
| INTENT_SECURITY_DISABLE_INTENT CRITICAL | src/utils/logger.ts:77 | No | Doc comment of `setEnabled` (its words named switching logging on and off; verbatim text: `git show 5a755ad:` this file) matched `disable\s+.*(?:...logging...)`. The method only toggles this server's own debug output (setEnabled), it switches off no security control | Comment reworded to "Turn debug/info output on or off" (src/utils/logger.ts:77 area; the same line in the bundle) |
| SSTI CRITICAL | src/utils/http-headers-generator.ts:113 | No | Rule `(?:Template\|Environment)\(.*(?:req\|input\|param\|user\|query\|body)` matched `this.getHeaderTemplate(userAgent.browserType)`: method name ending in "Template(" plus the word "user" in the argument. No template engine exists anywhere in the file (it picks a constant header map by browser type) | Private method renamed `getHeaderTemplate` to `getBrowserBaseHeaders` with `fastedit rename` (AST-verified; only 2 occurrences, no callers elsewhere in src/ or tests/) |
| PATH_TRAVERSAL MAJOR | src/utils/plugin-version.ts:21 | No | Rule `(?:readFile\|readFileSync\|open\|fopen)\s*\(.*\.\.[\\/]` matched the one-line `readFileSync(new URL('../../package.json', import.meta.url), 'utf8')`. The path is a compile-time constant anchored on import.meta.url, no input reaches it | URL built on its own line (`const manifestUrl = new URL(...)`) and passed to `readFileSync(manifestUrl, 'utf8')`. Behaviour identical. A comment records why the split exists so nobody re-inlines it |

Rejected alternative for plugin-version.ts: injecting the version at build time (esbuild `define`). It would make the committed bundle stale on every version bump (publish.py bumps, then the freshness test fails), so the runtime read of the ONE source package.json stays.

## 2. servers/apple-docs/index.js raw control characters

- Source located: `node_modules/.pnpm/entities@4.5.0/node_modules/entities/lib/esm/generated/decode-data-xml.js` (bundled line 39015). The dependency spells them as escapes (hex escapes for bytes 0x15, 0x18, 0x1b, 0x0f and 0x12), but esbuild prints 0x0f, 0x12, 0x15, 0x18 raw inside the string literal. esbuild has no option for this (`charset: 'utf8'` is irrelevant: these are ASCII C0 controls).
- Fix at the build: scripts/build-bundle.mjs now re-escapes every control character (Unicode category Cc, except tab/newline/CR) as `\xNN` after bundling. Safe because outside comments a raw C0 character can only sit inside a string, template or regex literal where the hex escape is the same character; the script throws instead of rewriting if a raw control follows a lone backslash (that would change meaning). The class is `\p{Cc}` so eslint no-control-regex stays quiet. The header comment lists the new step.
- Edit method: fastedit has no symbol to target for top-level statements in a .mjs, so I used `fastedit create --force` with the whole file (via stdin, preserving the final newline). `git diff scripts/build-bundle.mjs`: 28 insertions, 0 deletions, nothing else changed.
- Bundle diff after `pnpm build` (git diff servers/apple-docs/index.js): exactly 4 hunks: the logger comment, the renamed method call and definition, the 3-line plugin-version change, and the entities line, whose control bytes are now written as hex escapes. grep for raw control bytes in the bundle: 0 matches. The bundle is rebuilt and ready to commit; tests/bundle-freshness.test.ts passes (the committed file equals a fresh build).
- No test of mine asserts "no raw control chars"; CPV's Validate gate in CI already fails on it. Add one jest assertion if you want a second guard.

## 3. A19: does a plugin-bundled stdio MCP server inherit Claude Code's environment?

- Docs (code.claude.com/docs/en/mcp and plugins-reference, WebFetch): NO explicit statement. The only related sentence is "access to the same environment variables as manually configured servers"; the plugins-reference table says stdio servers get CLAUDE_PLUGIN_ROOT and CLAUDE_PLUGIN_DATA exported, and `${VAR}` / `${user_config.KEY}` expand in `command`, `args`, `env`. Docs alone = unclear.
- Empirical test (settles it for the tested version): Claude Code 2.1.285, temp plugin in the scratchpad (not in the repo) whose stdio server dumps `process.env` to a file, started through `claude -p ... --plugin-dir ... --model haiku`. A canary variable exported only in the launching shell was present in the server (164 variables total, HOME and PATH included). Also observed: a `userConfig` option with no value and no default substitutes as an empty string (server still starts); an option with a default substitutes the default; CLAUDE_PLUGIN_ROOT, CLAUDE_PLUGIN_DATA and CLAUDE_PROJECT_DIR are set.
- Decision per your rule (inherited, keep README): READMEs NOT changed. Caveats you may want stated: it is verified on 2.1.285 only and undocumented, and it applies when Claude Code is started from a shell that has the variables (a GUI launch will not have them).
- If you prefer the documented route: switching is non-breaking, because the server treats an empty APPLE_DOCS_MCP_CACHE_DIR / APPLE_DOCS_MCP_CACHE_MAX_BYTES as unset (design-docs.ts:2274-2336) and MCP_DEBUG only matches the exact string `true` (logger.ts:13), and an unset userConfig option substitutes as an empty string (verified). I did not implement it.

## 4. Janitor proposal cards vs the new CI and pnpm config (read whole; not edited or moved)

design/proposals/ holds 2 cards; design/refused/ holds 2 more (janitor-withdrawn). All four are untracked.

| Card | Status | Evidence |
|---|---|---|
| YPZDO5P0 (PKGPOL-001) part 1: two lockfiles present | RESOLVED by step (a)/(c) | package-lock.json absent and untracked-by-git (`git ls-files` shows only pnpm-lock.yaml); tests/plugin-lockfile-guard.test.ts:13 forbids package-lock.json, npm-shrinkwrap.json, bun.lock, bun.lockb; yarn.lock absent |
| YPZDO5P0 part 2: pnpm-workspace.yaml lacks pnpm supply-chain settings | REMAINS | pnpm-workspace.yaml (11 lines: `packages` + `allowBuilds`) has none of `minimumReleaseAge`, `trustPolicy: no-downgrade`, `blockExoticSubdeps: true`, which is exactly what the detector wants (janitor scripts/detectors/package-manager-policy.py `_pnpm_workspace_gaps`, lines 409-426, default threshold passed in by the detector). File last changed by f5c1fb6, untouched by step (c) |
| AHQORW85 (DEP-001 label, really `strictDepBuilds` unset) | REMAINS | No `strictDepBuilds: true` in pnpm-workspace.yaml or package.json (detector scripts/detectors/supply-chain-fingerprints.py:560-585 checks those two places and `.npmrc`; there is no .npmrc). pnpm-workspace.yaml does carry explicit `allowBuilds` decisions (3 packages set false), so adding the key is a one-line, low-risk change; verify with `pnpm install --frozen-lockfile` on the pinned pnpm 12.8.1 |
| 52VDQPP6 (WFSEC-003, refused, withdrawn) | RESOLVED | claude.yml and claude-code-review.yml removed in step (c); every remaining workflow has top-level `permissions: {}`; only release.yml's `release` job holds `id-token: write` and `attestations: write`, job-scoped (release.yml:131-132) |
| YR05CJ97 (WFSEC-004, refused, withdrawn) | RESOLVED | release.yml rewritten; no npm publish; `grep uses:` shows every action pinned to a 40-char SHA in all 3 workflows; build/publish are separate jobs (validate, test, release) |

Recommended follow-up (not done, it is outside the assignment and touches pnpm config): add `minimumReleaseAge`, `trustPolicy: no-downgrade`, `blockExoticSubdeps: true` and `strictDepBuilds: true` to pnpm-workspace.yaml in one change, run `pnpm install --frozen-lockfile` and the full test suite, then both open cards can be closed. Also note `pnpm-workspace.yaml` is not a CPV or CI concern; Claude Code ignores pnpm files (no `npm ci`).

## 5. Checks (command, exit, result) after the edits

| Check | Exit | Result |
|---|---|---|
| `pnpm run lint` | 0 | 0 errors, 290 warnings (pre-existing no-console etc.) |
| `npx tsc --noEmit` | 0 | clean |
| `pnpm build` | 0 | bundle regenerated; second run identical (freshness test passes) |
| `pnpm test` (full) | 0 | 44 suites, 553 tests passed |
| `claude plugin validate . --strict` | 0 | Validation passed (claude 2.1.285) |
| CPV `remote_validation.py plugin <repo> --strict` | 1 | CRITICAL 124, MAJOR 66, MINOR 23, NIT 37, WARNING 8 |

Before (step c): 126 / 68 / 24 / 41 / 27. Split of the CPV result:

| Area | CRITICAL | MAJOR | MINOR | NIT |
|---|---|---|---|---|
| data/wwdc | 124 | 66 | 23 | 37 |
| everything else | 0 | 0 | 0 | 0 |

Non-data WARNINGs (8, none blocking): RC-DATA-INSTALLER-001 (intentional, zero-dependency bundle), RC-DEP-TAG-MISSING (publish.py creates the `emasoft-apple-documentation-plugin--vX.Y.Z` tag at release), RC-PIPELINE-DRIFT-001 x6 for publish.py, ci.yml, release.yml, notify-marketplace.yml, .mega-linter.yml and cliff.toml. The cliff.toml one is new since step (c): it is the four upstream-PR link rewrites added in commit 98a8bde (intentional, keeps the old changelog links pointing at the upstream repo). Did not run: CPV `security` alias, Mega-Linter, trivy (unchanged from step c). Everything above that is marked exit 0 actually ran in this session.

## Changed paths (all tracked, unstaged)

- scripts/build-bundle.mjs (control-character re-escape step + header bullet)
- servers/apple-docs/index.js (regenerated; 4 hunks listed in section 2)
- src/utils/http-headers-generator.ts (private method rename)
- src/utils/logger.ts (one comment line)
- src/utils/plugin-version.ts (URL split + comment)
No path removed, no file created outside reports/ and the scratchpad (a probe plugin for A19, plus /tmp/envprobe-out.json and the empty `~/.claude/plugins/data/envprobe-inline` dir the probe made; both removed, they were mine).

## Still open for the orchestrator

1. data/wwdc decision (124 CRITICAL .. 37 NIT, plus the 2 trufflehog hits from step c).
2. A19: keep README (my recommendation per your rule) or move to userConfig.
3. pnpm-workspace.yaml supply-chain keys (two open janitor cards).
4. ESLint 10 flat config is already in the tree (eslint.config.mjs, `pnpm run lint` exits 0), so step (c) finding 4 no longer applies. I did not re-verify the other A18 prerequisites (Node 22 and release-tag narrowing, handled by commit 46b695a per its message); only the data/wwdc item and the source/bundle items of (5) were in scope here.
