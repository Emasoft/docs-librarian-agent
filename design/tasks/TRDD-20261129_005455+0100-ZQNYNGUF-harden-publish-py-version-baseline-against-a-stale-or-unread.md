---
trdd-id: ZQNYNGUF
title: Harden publish.py version baseline against a stale or unreadable origin
column: todo
status: tasked
created: 2026-11-29T00:54:55+0100
updated: 2026-11-29T00:54:55+0100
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
---

# Harden publish.py version baseline against a stale or unreadable origin

Found 2026-11-29 while handling the CPV v5.32.1 release (cpv-release-watch). CPV v5.32.1 (TRDD-VCHYLHCV upstream) fixed a double bump in its own scripts/publish.py: a fetch that failed under host load made stage_bump fall back to the local plugin.json and push a doubly bumped version. It now fetches origin branch refs (--no-tags) with retries and refuses to bump when origin exists but its version cannot be read.

Our scripts/publish.py is an older template with a different shape, so moving the CPV pin to v5.32.1 does NOT bring the fix: the pin only chooses which validator uvx fetches. Read 2026-11-29: _read_remote_version (scripts/publish.py:2300-2325) runs git show on origin/master|main|HEAD with NO fetch first, so it reads whatever the last manual pull left; it returns None on any failure and both detect_bump_type (2567-2625: remote or local) and stage_bump (2495-2522) then fall back to the local plugin.json. That is the same bug class: a stale or unreadable origin silently becomes bump-from-local.

Next: compare with the current CPV downstream canon (cpv-upgrade-agent / standardize --force-templates) before porting by hand; prefer adopting the canon. Acceptance: a publish run with origin configured but unfetchable refuses to bump; a stale local origin ref is refreshed before the baseline is read; a repo with no origin still bumps from local.

## Approval log

- 2026-11-29T00:54:55+0100 — MANDATE issued by main-agent@apple-docs-mcp (min-approval-requirement: none). Pre-approved: issuer authority >= required approver. No approval request was sent.
