---
trdd-id: ZQNYNGUF
title: Harden publish.py version baseline against a stale or unreadable origin
column: blocked
status: tasked
created: 2026-11-29T00:54:55+0100
updated: 2026-11-29T04:15:24+0100
current-owner: main-agent@apple-docs-mcp
created-by: main-agent@apple-docs-mcp
task-type: bugfix
min-approval-requirement: none
assignee: main-agent@apple-docs-mcp
mandate: true
mandated-by: none
approved: true
approval-judge: main-agent@apple-docs-mcp
approval-datetime: 2026-11-29T00:54:55+0100
blocked-by: [cpv-release:gen-publish-fetch-fail-closed]
pre-block-column: todo
---

# Harden publish.py version baseline against a stale or unreadable origin

Found 2026-11-29 while handling the CPV v5.32.1 release (cpv-release-watch). CPV v5.32.1 (TRDD-VCHYLHCV upstream) fixed a double bump in its own scripts/publish.py: a fetch that failed under host load made stage_bump fall back to the local plugin.json and push a doubly bumped version. It now fetches origin branch refs (--no-tags) with retries and refuses to bump when origin exists but its version cannot be read.

Our scripts/publish.py is an older template with a different shape, so moving the CPV pin to v5.32.1 does NOT bring the fix: the pin only chooses which validator uvx fetches. Read 2026-11-29: _read_remote_version (scripts/publish.py:2300-2325) runs git show on origin/master|main|HEAD with NO fetch first, so it reads whatever the last manual pull left; it returns None on any failure and both detect_bump_type (2567-2625: remote or local) and stage_bump (2495-2522) then fall back to the local plugin.json. That is the same bug class: a stale or unreadable origin silently becomes bump-from-local.

Next: compare with the current CPV downstream canon (cpv-upgrade-agent / standardize --force-templates) before porting by hand; prefer adopting the canon. Acceptance: a publish run with origin configured but unfetchable refuses to bump; a stale local origin ref is refreshed before the baseline is read; a repo with no origin still bumps from local.

## Approval log

- 2026-11-29T00:54:55+0100 — MANDATE issued by main-agent@apple-docs-mcp (min-approval-requirement: none). Pre-approved: issuer authority >= required approver. No approval request was sent.
- 2026-11-29T04:15:24+0100 — column → blocked by main-agent@apple-docs-mcp. waits on a CPV release carrying the canon publish.py fix

## Decisions 2026-11-29

2026-11-29 review of the diagnosis: the bump target is computed in main() (scripts/publish.py:3572-3586) as baseline = remote or local, with remote from _read_remote_version, then new_ver = bump_semver(baseline, bump_type); stage_bump only applies it. So the claim holds, but in order of likelihood: (1) the MAIN risk is a stale but readable origin/* ref, since nothing fetches before the read; (2) the fallback to local when every read fails is second. The acceptance item about an unreachable GitHub presumes a fetch step the code does not have yet; adding it is part of the fix. The upstream reference is Emasoft/claude-plugins-validation v5.32.1 (its TRDD-VCHYLHCV lives in that repo, not here). Which CPV file is the downstream canon must be confirmed with CPV before comparing (the v5.32.1 tree lists only scripts/publish.py by that name).
Plan approved 2026-11-29 (Part D of ~/.claude/plans/merry-drifting-rivest-of-2c41a56e-9b19-45d0-a661-e625e9c3cc88.md): CPV was asked which file is the downstream publish canon; adopt it through the CPV upgrade path if one exists, else port the v5.32.1 logic by hand. Until then, run git fetch --no-tags origin by hand before each publish (not automated yet).
CPV answer 2026-11-29: the downstream canon is gen_publish_py() in scripts/generate_plugin_repo.py, not CPV's own scripts/publish.py. v5.32.1 does not carry the fix into the canon (CPV TRDD-E4BTHVZO: falls back to local on an unreadable remote; TRDD-D348LE41: G1 reads the remote without a fetch). The port is done on CPV branch fix/gen-publish-fetch-fail-closed (15f14a42, ba97d022), unreleased; one gap remains (TRDD-ZEC9BPZF part 2, a failed first publish to an empty remote loses a version on re-run). Decision: do not port by hand; when a CPV release carries it, run standardize_plugin.py <plugin-root> --force-templates from that release, then diff publish.py and the other force-written files against their .bak copies (our pins and local changes are replaced). Interim: git fetch --no-tags origin by hand before each publish.
