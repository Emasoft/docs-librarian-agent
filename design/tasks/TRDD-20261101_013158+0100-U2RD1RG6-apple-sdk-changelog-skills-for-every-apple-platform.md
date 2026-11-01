---
trdd-id: U2RD1RG6
title: Apple SDK changelog skills for every Apple platform
column: design
status: tasked
created: 2026-11-01T01:31:58+0100
updated: 2026-11-01T02:53:35+0100
current-owner: main-agent@apple-docs-mcp
created-by: main-agent@apple-docs-mcp
task-type: feature
min-approval-requirement: none
assignee: main-agent@apple-docs-mcp
mandate: true
mandated-by: none
approved: true
approval-judge: main-agent@apple-docs-mcp
approval-datetime: 2026-11-01T01:31:58+0100
---

# Apple SDK changelog skills for every Apple platform

## Approval log

- 2026-11-01T01:31:58+0100 — MANDATE issued by main-agent@apple-docs-mcp (min-approval-requirement: none). Pre-approved: issuer authority >= required approver. No approval request was sent.

## Goal

> (2026-11-01, verbatim) "also: as cc-docs-search skill cames with the companion skill `/cc-changelog <semver version or version interval, empty to get the most recent version>`, similarly the apple-docs-skill must have a /apple-ios-sdk-changelog skill with the same optimized parsing to pick the changelog of each version. in case of ipados or visionos or macos or appletv os or apple watch os, same thing: `/apple-ipados-sdk-changelog`, `/apple-watchos-sdk-changelog`, `/apple-visionos-sdk-changelog`, etc. for all the apple sdks."

## Context

Model to follow: TRDD-WVPL9C17 (Claude Code changelog search by version blocks, semver range, per-version cache).
Queued 2026-11-01 while BQLZAZHS/224NHLVB/WVPL9C17 work was in flight; design not started. First step: verify the Apple release-notes sources per SDK and whether a /cc-changelog skill already exists in this repo.
Checked 2026-11-01: grep -rln cc-changelog found no match under /Volumes/EmaUITEK4TBSSD/PROJECTS/apple-docs-mcp/skills or /Volumes/EmaUITEK4TBSSD/PROJECTS/apple-docs-mcp/.claude-plugin, and /Volumes/EmaUITEK4TBSSD/PROJECTS/apple-docs-mcp/commands does not exist; no /cc-changelog skill exists in this repo yet.
Model also covers the /cc-changelog companion skill: TRDD-WVPL9C17 increment 5.
Work order: design/tasks/U2RD1RG6-work-order.md (2026-11-01)
