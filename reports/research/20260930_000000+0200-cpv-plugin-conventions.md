# CPV conventions for converting a Node/TS stdio MCP server repo into an Emasoft plugin
Source: claude-plugins-validation 5.22.0 (cache: ~/.claude/plugins/cache/emasoft-plugins/claude-plugins-validation/5.22.0), skills cpv-canonical-pipeline (+references/detailed-standard.md, pipeline-rules.md, pipeline-standards.md), cpv-register-mcp, cpv-publish-to-marketplace, cpv-create-plugin/references/marketplace-layouts.md, references/plugin-creator-runbook.md; plugin-dev:mcp-integration.
Policy note (owner, 2026-08-19, in cpv-register-mcp): MCP is supported but "strongly discouraged" for plugin integrations; validate_mcp emits a non-blocking INFO advisory. Fully allowed when the service is MCP-only.

## 1. Required files / layout
Standard files (detailed-standard.md "Standard Plugin Files"):
- .claude-plugin/plugin.json (required; name, version, description, author)
- package.json (JS/TS instead of pyproject.toml) + .node-version (e.g. 22)
- .gitignore (must include .claude/, .tldr/, llm_externalizer_output/; also node_modules/, dist/ patterns in standardize defaults, *_dev/, reports/)
- README.md with <!--BADGES-START--> / <!--BADGES-END--> markers
- cliff.toml (git-cliff), CHANGELOG.md (auto-generated), LICENSE (MIT recommended)
- .commitlintrc.json with "body-max-line-length": [0] (else Dependabot PRs fail CI), .cspell.json (author-owned dictionary)
- scripts/publish.py (15-stage pipeline + --gate + --install-hook) - NOTE: canon is gen_publish_py() in scripts/generate_plugin_repo.py, not CPV's own scripts/publish.py
- git-hooks/pre-push (thin delegator: `uv run python scripts/publish.py --gate`)
- .github/workflows/ci.yml (jobs named Lint, Validate, Test), release.yml (tag v*), notify-marketplace.yml (Layout A only)
- Python scaffolding (pyproject.toml/uv) is still used by publish.py even for JS plugins (publish.py run via uv; prereqs git, uv, gh).
Component dirs: skills/, agents/, commands/, hooks/, servers/ (MCP executables, soft convention), scripts/.
Easiest path: run generate_plugin_repo.py (with --self-marketplace for Layout C) or /cpv-main-menu -> Create; `standardize_plugin.py --fix` generates missing files in an existing repo (/cpv-main-menu -> Manage -> Standardize plugin).
Lint/test for JS/TS (CANON: linters only, no formatter/prettier): eslint, tsc --noEmit, jest/vitest. Gate 2 = `npx eslint src/`, Gate 4 = `npx jest`.

## 2. MCP registration
- Three sources, additive at runtime: (A) .mcp.json at plugin root (recommended, auto-loaded), (B) inline mcpServers in plugin.json, (C) path-string mcpServers in plugin.json. Server names MUST be unique across all sources (duplicate = MAJOR, silent inline-wins shadow). Never set mcpServers: "./.mcp.json" (MINOR, redundant). Never set hooks override to ./hooks/hooks.json (MAJOR: disables MCP servers with hook-load-failed). Reserved server name: `workspace` (CC >= 2.1.128) -> MAJOR.
- Command must be cross-platform: node / python3 / uv run / npx; no bare ./run.sh. Paths via ${CLAUDE_PLUGIN_ROOT}/... (relative path missing it = MINOR).
- Example (cpv-register-mcp): `{ "mcpServers-or-top-level": { "name": { "command": "node", "args": ["${CLAUDE_PLUGIN_ROOT}/servers/<name>/index.js"] } } }` via
  `uv run "${CLAUDE_PLUGIN_ROOT}/scripts/add_component.py" <plugin> --type mcp --name X --command 'node "${CLAUDE_PLUGIN_ROOT}/servers/X/index.js"'`
- Convention: server executables live in servers/ (servers/<name>/ v2.65.0+); soft convention, existing layouts like dist/ or src/ not required to migrate.
- Secrets: userConfig in plugin.json, substituted as ${user_config.KEY} in the server env block (env vars also exposed as CLAUDE_PLUGIN_OPTION_<KEY>).
- Persistent state: hooks/servers MUST persist state in ${CLAUDE_PLUGIN_DATA}, never CLAUDE_PLUGIN_ROOT (pipeline-standards.md) - ROOT is replaced on update. (So a DB/cache the server writes should go under CLAUDE_PLUGIN_DATA.)
- Node deps: CPV docs do NOT prescribe a mechanism (no install-hook convention found; grep of skills/references found none). Only hints: mcp-fixes.md says to prefer a locally installed package over `npx pkg` (npx = WARNING "remote package", pin exact version if used) and shows `node ${CLAUDE_PLUGIN_ROOT}/node_modules/.bin/...`. Practical options: (a) commit a bundled single-file dist (esbuild/tsup) under servers/ and run `node ${CLAUDE_PLUGIN_ROOT}/servers/<name>/index.js` - zero install, matches "binary/pre-built committed" pattern (compiled-component canon: submodule-build profile commits pre-built bins to bin/); (b) SessionStart hook that npm-installs into CLAUDE_PLUGIN_DATA (Claude Code official pattern, not CPV-mandated; hook must be Python-delegated/cross-platform). Native modules (e.g. better-sqlite3) break option (a) - must use (b) or per-platform binaries. Decide with orchestrator; UNVERIFIED which CPV prefers.
- Pipeline profiles: standard | remote-validation | submodule-build | binary-release (auto-detected, manifest cpv.pipeline_profile overrides). A committed-dist Node plugin is most likely `standard`.

## 3. CI/CD / publish
Mandatory: ci.yml (Lint/Validate/Test), release.yml, scripts/publish.py, git-hooks/pre-push, cliff.toml, commitlintrc, CHANGELOG, plugin.json version consistency. notify-marketplace.yml only Layout A (needs MARKETPLACE_PAT secret + owner/repo placeholders). Optional: Mega-Linter tweaks, .jscpd.json, per-profile workflows.
Pre-push hook (`publish.py --install-hook` sets core.hooksPath git-hooks): 4 gates G1 version bump vs remote (push context only), G2 lint, G3 validate --strict (blocks CRITICAL/MAJOR/MINOR/NIT; only WARNING may remain), G4 tests. G0 orchestrator check (push ancestry).
`publish.py` (no flag = auto bump from git-cliff conventional commits; --patch/--minor/--major override) 15 stages: bypass guard (rejects CPV_SKIP_*/SKIP_*/NO_VERIFY env), clean tree, lint+typecheck, tests, remote validate, trufflehog, Linux fork-parity, ci-preflight, marketplace-registration check, version consistency, bump (plugin.json, package.json/pyproject, __version__), README badge, git-cliff changelog, commit+tag vX.Y.Z+push, gh release create; then CI-green + install proof. Layout C: bumps plugin.json AND marketplace.json self-entry (and metadata.version if present) atomically, one tag.
Fix-all mandate: all CRITICAL..NIT fixed. Never bypass hooks. Needs git, uv, gh (+ git-cliff, trufflehog recommended).

## 4. Validation command
Canonical (no local vendoring, needs uv):
  uvx --from git+https://github.com/Emasoft/claude-plugins-validation --with pyyaml cpv-remote-validate plugin . --strict
Local from cache (verified working form, from the script's own error text):
  CLAUDE_PRIVATE_USERNAMES="$(whoami)" uv run --with pyyaml python ~/.claude/plugins/cache/emasoft-plugins/claude-plugins-validation/5.22.0/scripts/remote_validation.py plugin <plugin-path> [--strict]
Running scripts/validate_plugin.py directly from the cache FAILS ("run from a remote location without environment isolation launcher") unless CLAUDE_PLUGIN_ROOT is set (i.e. inside Claude Code) - use remote_validation.py. Sub-validators: scripts/validate_mcp.py (--strict), validate_marketplace.py (Layout C also needs `validate_marketplace.py . --strict`). Flag --marketplace-context PATH forces a marketplace.json. `cpv-remote-validate marketplace <owner>/<repo> --strict` for a remote hub. Yes, uv is required.
SIDE EFFECT of my probe: `uv run` created a .venv inside the plugin cache dir 5.22.0 (regenerable cache artifact, harmless).

## 5. Marketplace layouts (marketplace-layouts.md)
- A hub-and-spoke: plugin in its own repo; hub repo holds only marketplace.json (+validate.yml, update-versions.yml, render_readme_table.py, README table between <!-- PLUGIN-VERSIONS-START/END -->); entry {"name": X, "source": {"source":"github","repo":"owner/name"}}. Canonical example Emasoft/emasoft-plugins. Needs notify-marketplace.yml + MARKETPLACE_PAT in the plugin repo. CPV agent default suggestion for new marketplaces; "Marketplace Standard" = hub-only, no plugin code in hub.
- B nested monorepo: plugins/<name>/ subfolders, source "./plugins/<name>", one tag.
- C self-referential: one repo with .claude-plugin/plugin.json AND marketplace.json; self-entry {"name": same as plugin.json name, "source": "./", "version": synced, description, category, tags}; marketplace has own name + owner. Install: `claude plugin marketplace add owner/repo && claude plugin install <name>@<marketplace> --scope user`. CI runs both validators; one tag, one CHANGELOG; no notify workflow.
- Runbook default: ONE plugin + no existing marketplace -> C; multiple plugins -> A or B. Registering in the existing Emasoft hub (emasoft-plugins) is A: add an entry pointing to the plugin repo (hub marketplace.json; update-versions.yml syncs versions) plus notify-marketplace.yml/MARKETPLACE_PAT in the plugin repo.
- Fit for a single-plugin repo (apple-docs-mcp): Layout C (self-contained) is the CPV default for one plugin with no marketplace; Layout A if it should appear in the Emasoft hub (can do both: C manifest plus a hub entry, but CPV warns against hybrids; choose one, confirm with owner).
