---
trdd-id: ZQNYNGUF
title: Harden publish.py version baseline against a stale or unreadable origin
column: complete
status: archived
created: 2026-11-29T00:54:55+0100
updated: 2026-11-29T09:15:17+0100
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
blocked-by: []
pre-block-column: 
implementation-commits: [88893a9]
---

# Harden publish.py version baseline against a stale or unreadable origin

Found 2026-11-29 while handling the CPV v5.32.1 release (cpv-release-watch). CPV v5.32.1 (TRDD-VCHYLHCV upstream) fixed a double bump in its own scripts/publish.py: a fetch that failed under host load made stage_bump fall back to the local plugin.json and push a doubly bumped version. It now fetches origin branch refs (--no-tags) with retries and refuses to bump when origin exists but its version cannot be read.

Our scripts/publish.py is an older template with a different shape, so moving the CPV pin to v5.32.1 does NOT bring the fix: the pin only chooses which validator uvx fetches. Read 2026-11-29: _read_remote_version (scripts/publish.py:2300-2325) runs git show on origin/master|main|HEAD with NO fetch first, so it reads whatever the last manual pull left; it returns None on any failure and both detect_bump_type (2567-2625: remote or local) and stage_bump (2495-2522) then fall back to the local plugin.json. That is the same bug class: a stale or unreadable origin silently becomes bump-from-local.

Next: compare with the current CPV downstream canon (cpv-upgrade-agent / standardize --force-templates) before porting by hand; prefer adopting the canon. Acceptance: a publish run with origin configured but unfetchable refuses to bump; a stale local origin ref is refreshed before the baseline is read; a repo with no origin still bumps from local.

## Approval log

- 2026-11-29T00:54:55+0100 — MANDATE issued by main-agent@apple-docs-mcp (min-approval-requirement: none). Pre-approved: issuer authority >= required approver. No approval request was sent.
- 2026-11-29T04:15:24+0100 — column → blocked by main-agent@apple-docs-mcp. waits on a CPV release carrying the canon publish.py fix
- 2026-11-29T04:17:46+0100 — column → dev by main-agent@apple-docs-mcp. interim guard being built now Cleared blocked-by (--clear-blocker override).
- 2026-11-29T04:23:59+0100 — column → testing by main-agent@apple-docs-mcp. guard landed in 88893a9; the next real publish exercises it
- 2026-11-29T09:15:17+0100 — COMPLETE by main-agent@apple-docs-mcp. all four acceptance criteria checked; the real 5.0.0 publish exercised the guard.

## Decisions 2026-11-29

2026-11-29 review of the diagnosis: the bump target is computed in main() (scripts/publish.py:3572-3586) as baseline = remote or local, with remote from _read_remote_version, then new_ver = bump_semver(baseline, bump_type); stage_bump only applies it. So the claim holds, but in order of likelihood: (1) the MAIN risk is a stale but readable origin/* ref, since nothing fetches before the read; (2) the fallback to local when every read fails is second. The acceptance item about an unreachable GitHub presumes a fetch step the code does not have yet; adding it is part of the fix. The upstream reference is Emasoft/claude-plugins-validation v5.32.1 (its TRDD-VCHYLHCV lives in that repo, not here). Which CPV file is the downstream canon must be confirmed with CPV before comparing (the v5.32.1 tree lists only scripts/publish.py by that name).
Plan approved 2026-11-29 (Part D of ~/.claude/plans/merry-drifting-rivest-of-2c41a56e-9b19-45d0-a661-e625e9c3cc88.md): CPV was asked which file is the downstream publish canon; adopt it through the CPV upgrade path if one exists, else port the v5.32.1 logic by hand. Until then, run git fetch --no-tags origin by hand before each publish (not automated yet).
CPV answer 2026-11-29: the downstream canon is gen_publish_py() in scripts/generate_plugin_repo.py, not CPV's own scripts/publish.py. v5.32.1 does not carry the fix into the canon (CPV TRDD-E4BTHVZO: falls back to local on an unreadable remote; TRDD-D348LE41: G1 reads the remote without a fetch). The port is done on CPV branch fix/gen-publish-fetch-fail-closed (15f14a42, ba97d022), unreleased; one gap remains (TRDD-ZEC9BPZF part 2, a failed first publish to an empty remote loses a version on re-run). Decision: do not port by hand; when a CPV release carries it, run standardize_plugin.py <plugin-root> --force-templates from that release, then diff publish.py and the other force-written files against their .bak copies (our pins and local changes are replaced). Interim: git fetch --no-tags origin by hand before each publish.
Revised 2026-11-29 after review: waiting on CPV left the risk guarded only by a manual fetch, and the user asked for the bugs to be fixed. An interim guard ships now in scripts/publish.py (fetch origin --no-tags with retries before reading the published version; refuse when origin exists but cannot be fetched or read; bump from local only with no origin or an empty remote), checked by scripts_dev/check-publish-baseline.sh on real throwaway repos (no Python test framework in this repo). The free-text blocked-by is dropped. Adopting the CPV canon with standardize --force-templates, once CPV ships it, becomes its own card when CPV announces the release (CPV said it will message us); after that upgrade, re-check the 7 CPV pins and diff every force-written file against its .bak.
Exercised 2026-11-29 by the real 5.0.0 publish: the guard (silent on success) took the ok path; the baseline read from origin was 4.0.0 and the forced major bump gave 5.0.0, pushed atomically with both tags and verified on the remote. A second local publish.py edit now exists besides 88893a9: babce58 (the version badge in every README.*.md, filed on CPV as Emasoft/claude-plugins-validation#304). Re-check BOTH, against their .bak copies, when the CPV canon is adopted with standardize --force-templates.

## Acceptance criteria

- [x] A stale local origin ref is refreshed before the version is read (scenario a: 1.1.0 read where the old code read 1.0.0)
- [x] An origin that exists but cannot be fetched refuses the bump with exit 1 after 3 attempts (scenario b; the old code returned None and bumped from local)
- [x] No origin, and an origin with no branches, still bump from the local plugin.json (scenarios c and d)
- [x] ruff and mypy pass on scripts/
