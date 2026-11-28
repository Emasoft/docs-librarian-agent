---
trdd-id: IFC20FZB
title: Adopt CPV 5.29.0 and drop the 2.2.0 local CPV workarounds
column: complete
status: archived
created: 2026-11-28T06:18:43+0100
updated: 2026-11-28T20:47:43+0100
current-owner: main-agent@apple-docs-mcp
created-by: main-agent@apple-docs-mcp
task-type: infra
min-approval-requirement: none
assignee: main-agent@apple-docs-mcp
mandate: true
mandated-by: none
approved: true
approval-judge: main-agent@apple-docs-mcp
approval-datetime: 2026-11-28T06:18:43+0100
blocked-by: []
implementation-commits: [8854b8b, 943c2ab]
---

# Adopt CPV 5.29.0 and drop the 2.2.0 local CPV workarounds

Follow-up to TRDD-MK1FVPR7. CPV session status 2026-11-28: 5.29.0 (branch fix/5290) carries the G2f fix for #292 (7700cde4); no firm ETA, aimed for today. #274/#275 closed (b9eafc3f). #271 and #272 partly fixed. #289/#290 await the CPV owner; #291 is fixed only for the new RegExp form. On publish: pin 5.29.0 in publish.py, ci.yml and release.yml; drop our local G2f change if canon's is equivalent; remove design/archived/.markdownlint.json only once #290 ships, and .cpv-audit-consent.json entries only once #289 ships.

## Approval log

- 2026-11-28T06:18:43+0100 — MANDATE issued by main-agent@apple-docs-mcp (min-approval-requirement: none). Pre-approved: issuer authority >= required approver. No approval request was sent.
- 2026-11-28T20:47:43+0100 — COMPLETE by main-agent@apple-docs-mcp. CPV #290 shipped in v5.32.0; pins bumped in 943c2ab; strict clean. Cleared blocked-by (--clear-blocker override).

## Decisions 2026-11-28

2026-11-28: all three local suppressions were removed in the commit after 714ce8c, under the USER directive of 2026-10-17 (never bypass or suppress any validation; consent entries forbidden). They were the consent registry, the trufflehog:ignore marker and design/archived/.markdownlint.json. The report lines were restated as prose instead. CPV strict is now NIT=2, the MD056 findings on immutable archived TRDD-U2RD1RG6, so the next publish waits on CPV #290. Nothing is left to drop for #289. The _exe() and .bandit.yml canon files stay.
2026-11-28 09:34: CPV 5.29.0 adopted in 8854b8b. The helper _git_tracked_only is copied verbatim from the v5.29.0 template; the _GIT_TIMEOUT_S = 60 constant it needs was added with a one-line comment of its own (canon also has _NET_TIMEOUT_S, unused here, so it was left out). The local check-ignore G2f filter (130e3a1) is gone; all seven pins read v5.29.0. publish.py --gate: G2f prints "No shell scripts -- skipped." with no traceback; the only block is G3 strict NIT=2, the MD056 findings on archived TRDD-U2RD1RG6. The card stays blocked on CPV #290 only; nothing else is left to do here.
2026-11-28 20:47: CPV v5.32.0 (commit be57600e, tag object 5282f22) shipped the #290 fix as d7f3d424. All seven pins now read v5.32.0 (943c2ab). Strict under v5.32.0: CRITICAL=0 MAJOR=0 MINOR=0 NIT=0 WARNING=19; ci-preflight PARITY-CLEAN (FAIL=0, one advisory WARNING: canonical .ruff.toml missing). Blocker cleared; nothing left to drop.

## Acceptance criteria

- [x] All seven CPV pins (publish.py x5, ci.yml, release.yml) name the CPV release that carries the #290 fix (v5.32.0, 943c2ab)
- [x] No local CPV suppression or workaround remains (consent registry, trufflehog marker, archived .markdownlint.json removed; G2f local filter gone in 8854b8b)
- [x] cpv-remote-validate plugin --strict under the pinned release reports CRITICAL=0 MAJOR=0 MINOR=0 NIT=0
- [x] cpv-remote-validate ci-preflight under the pinned release reports FAIL=0
