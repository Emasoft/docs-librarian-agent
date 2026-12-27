---
trdd-id: BWYWD57O
title: Delete the pre-rewrite backup refs after repointing card SHAs
column: refused
status: proposed
created: 2026-12-04T03:30:30+0100
updated: 2026-12-27T10:29:53+0100
current-owner: main-agent@apple-docs-mcp
created-by: main-agent@apple-docs-mcp
task-type: infra
min-approval-requirement: user
approved: false
---

# Delete the pre-rewrite backup refs after repointing card SHAs

Destructive, USER approval required (rule 15).
Refs: backup/pre-hook-path-rewrite and refs/original/refs/heads/main, both at c0e5429. They hold the only copy of the pre-rewrite history, which names the home folder in a tracked hook.
Prerequisite found 2026-12-04 (reports_dev/testing-card-triage/20261204_032221+0100-triage.md): 7 testing cards list implementation-commits that exist only on the backup branch: 7a80d29->577de84, aa3bc2e->f34788a, 621da26->4f787db, 762be0b->b63aa83, 4333687->3cac6ed, 856ea3f->242665c, 5ca2a70->049e022, 461a98a->23f64f8 (twins matched by subject and identical git patch-id --stable). Repoint each card to its main twin before deleting, or the SHAs dangle.
Steps: repoint the SHAs (trddgrep set per card); verify none of the 8 old SHAs remain in design/; after user approval, delete both refs (the git safety guard needs the user's OTP).

## Approval log
- 2026-12-27T10:29:53+0100 — REFUSED by main-agent@apple-docs-mcp (min-approval-requirement: user). keeping the backup costs 266 KB on this machine; deleting it cannot be undone.

## Verification

- 2026-12-04, main agent first-hand: each of the 8 pairs has identical git patch-id --stable, and each new SHA is an ancestor of v6.0.0 (merge-base --is-ancestor exit 0).
- 2026-12-27, decided by the main agent after the owner said: decide yourself, based on verified facts. The refs are kept. Measured: 29 commits exist only on them, they take 266 KB, neither ref is on GitHub, and the eight old commit ids are still named in archived cards, which may not be edited. Deleting could not be undone and would free nothing worth having.
