---
trdd-id: 3RYA5WEJ
title: Downloaded web data stays on disk with no age limit, against the owner one-hour rule
column: todo
status: tasked
created: 2026-12-12T12:03:07+0100
updated: 2026-12-12T12:03:07+0100
current-owner: main-agent@apple-docs-mcp
created-by: main-agent@apple-docs-mcp
task-type: security
min-approval-requirement: none
assignee: main-agent@apple-docs-mcp
mandate: true
mandated-by: none
approved: true
approval-judge: main-agent@apple-docs-mcp
approval-datetime: 2026-12-12T12:03:07+0100
---

# Downloaded web data stays on disk with no age limit, against the owner one-hour rule

## ⏵ STATE — READ THIS FIRST ON RESUME (authoritative; supersedes the body) — 2026-12-12

- Verified 2026-12-12 (audit report reports_dev/sonnet-worker/20261212_115349+0100-disk-retention-audit.md, spot-checked on disk): no writer deletes downloaded web data by AGE. The owner rule is: web-downloaded docs and data stay on disk at most 1 hour, are never git-tracked, are never scanned. Tracking and scanning hold; the 1-hour limit does not.
- WAITING ON USER: choose the policy below. Nothing is changed yet.

User, 2026-12-12, verbatim: "verify that everything that is data and docs that is downloadable for the web at runtime is not stored on disk for more than 1 hour and that it is not tracked or scanned."

## What stays on disk, and for how long (all outside the repo by default, under ~/.cache/docs-librarian-cache)

- cc-docs-corpus/llms-full.txt, 11.4 MB: kept until a newer one replaces it (revalidated with If-Modified-Since; a 304 keeps it). Seen: written 2026-12-12 02:49.
- cc-changelog/ (452 ver_*.md, 2.9 MB) and cc-changelog-extended/ (4.2 MB): never deleted; grows one file per release.
- wwdc-data/v2, 39 MB, 1,437 json files: permanent install.
- design-docs/ (Apple design downloads, up to 50 MiB each): never deleted; only a 1 GiB size limit that refuses new downloads.
- Search reports: count cap only, newest 50, only in the two default folders; a folder given by DOCS_LIBRARIAN_REPORTS_DIR is never pruned. The CLI also writes design images with no prune.
- Not tracked: default folders are outside the repo, self-ignoring, or covered by .gitignore (*_dev/, wwdc-data/). Tracked files scanned (269 .md under reports/ plus tests/fixtures) hold no fetched docs text; the 52 non-.md files under reports/ were not content-scanned.
- Not scanned: only the janitor pre-commit hook runs UBS, and only on staged files with a code extension; publish.py and CI never call UBS. One gap: a design download keeps the extension from the remote URL, so a .js or .py name would be scanned if it were ever staged.
- Stale comments to fix: constants.ts:255 says only a heading map is cached (the whole llms-full.txt is); constants.ts:296 says nothing is ever deleted.
- Leftover now: reports_dev/cc-docs-search (15 files, oldest 2026-10-29, gitignored by *_dev/, no own .gitignore).

## Decision needed (cost of the 1-hour rule)

A 1-hour age limit means a re-download after an hour: llms-full.txt 11 MB (cheap), WWDC data 39 MB from a GitHub release (heavy and slow, and the WWDC tools need it for every call), changelog pages, design files up to 50 MiB. Options: (A) delete everything older than 1 h on every start and before each use, accepting the downloads; (B) apply the 1 h rule to docs text and reports (corpus, changelog caches, search reports, images, design downloads) and keep the WWDC archive as an installed dataset, not a cache; (C) keep the files but never serve them after an hour (still on disk, fails the rule). Recommended: B, plus a startup sweep and a documented DOCS_LIBRARIAN_CACHE_MAX_AGE_S.

## Approval log

- 2026-12-12T12:03:07+0100 — MANDATE issued by main-agent@apple-docs-mcp (min-approval-requirement: none). Pre-approved: issuer authority >= required approver. No approval request was sent.
