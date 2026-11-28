---
trdd-id: XXLNVW46
title: Add the adm-the-skills-menu catalog skill listing every plugin skill
column: published
status: archived
created: 2026-11-28T20:49:53+0100
updated: 2026-11-28T21:19:32+0100
current-owner: main-agent@apple-docs-mcp
created-by: main-agent@apple-docs-mcp
task-type: feature
min-approval-requirement: none
assignee: main-agent@apple-docs-mcp
mandate: true
mandated-by: none
approved: true
approval-judge: main-agent@apple-docs-mcp
approval-datetime: 2026-11-28T20:49:53+0100
implementation-commits: [8516d2f]
---

# Add the adm-the-skills-menu catalog skill listing every plugin skill

USER request 2026-11-28 (verbatim): "its ok having no commands. skills are better since they can be found and used by the agents too. just include them all in the skills-menu skill." Then: "rename all skills and agents names with the prefix adm, that is `adm-the-skills-menu`". Shape follows the CPV v5.32.0 the-skills-menu spec (sections Overview, Prerequisites, Instructions, Output, Error Handling, Examples, Resources, Standalone Skills, Plugin Skills; 5,000-token body budget), but the name is the user's adm-the-skills-menu, not the spec's cpv-the-skills-menu. Needs the adm- rename card done first.

## Approval log

- 2026-11-28T20:49:53+0100 — MANDATE issued by main-agent@apple-docs-mcp (min-approval-requirement: none). Pre-approved: issuer authority >= required approver. No approval request was sent.
- 2026-11-28T21:05:26+0100 — column → testing by main-agent@apple-docs-mcp. catalog landed, strict clean; full suite pending
- 2026-11-28T21:19:32+0100 — PUBLISHED by main-agent@apple-docs-mcp. released in v3.0.0 (334147a): full suite 1706 passed, CI green, install smoke test passed.

## Acceptance criteria

- [x] skills/adm-the-skills-menu/SKILL.md lists all 12 plugin skills with Use when, Do not use when, Load with, Inputs, Outputs, Dependencies (8516d2f)
- [x] CPV v5.32.0 --strict reports no CRITICAL/MAJOR/MINOR/NIT for it; its one WARNING (prose mentions of Skill and the MCP tool names beyond allowed-tools: Read) is documentation, kept as the spec's allowed-tools: Read
- [x] Full test suite passes before the publish
