---
trdd-id: 3TQ6K93M
title: WWDC tools accept year, videoId and topic values that escape the data folder
column: complete
status: archived
created: 2026-11-29T23:23:45+0100
updated: 2026-12-04T20:27:32+0100
current-owner: main-agent@apple-docs-mcp
created-by: main-agent@apple-docs-mcp
task-type: security
min-approval-requirement: none
assignee: main-agent@apple-docs-mcp
mandate: true
mandated-by: none
approved: true
approval-judge: main-agent@apple-docs-mcp
approval-datetime: 2026-11-29T23:23:45+0100
implementation-commits: [7a80d29]
---

# WWDC tools accept year, videoId and topic values that escape the data folder

Source: whole-plugin review reports/mods-expert-developer-agent/20261129_225329+0100-plugin-review.md (commit a0784cf), finding M1 (MAJOR). Evidence re-read by the main agent on 2026-11-29.

## Problem

src/utils/wwdc-data-source.ts:159-160 builds the path with path.join(dir, filePath); filePath comes from by-topic/${topicId}/index.json (:221), by-year/${year}/index.json (:235) and videos/${year}-${videoId}.json (:249). The inputs are bare z.string() (src/schemas/wwdc.schemas.ts:13-14, 44-45, 75-76). path.join resolves .. lexically, so a crafted videoId or year reads any readable *.json (or index.json) outside the WWDC data folder. The caller is the model, so prompt-injected text can drive it, and the read bypasses the Claude Code Read permission rules. Flows: get_wwdc_video, find_related_wwdc_videos, list_wwdc_videos.

## Fix

In the loaders (one choke point) require year ^\d{4}$, videoId ^\d+$, topic ^[a-z0-9-]+$; after the join refuse when path.relative(dir, fullPath) starts with .. or is absolute; mirror the regexes in the zod schemas. Add tests with traversal inputs.

## Acceptance criteria

- [x] a year, videoId or topic id containing .. or / is refused before any file read (a free keyword topic is rejected and matched as plain text, never used to build a path: see Resolution)
- [x] the zod schemas carry the same patterns
- [x] a test feeds traversal values to each of the three loaders and to the tool handlers
- [x] the server bundle is rebuilt and committed

## Approval log

- 2026-11-29T23:23:45+0100 — MANDATE issued by main-agent@apple-docs-mcp (min-approval-requirement: none). Pre-approved: issuer authority >= required approver. No approval request was sent.
- 2026-12-03T18:23:20+0100 — column → testing by main-agent@apple-docs-mcp. code committed and its unit tests pass; full suite pending before the 6.0.0 publish
- 2026-12-04T20:27:32+0100 — COMPLETE by main-agent@apple-docs-mcp. all 4 criteria met and the traversal test file passes.

## Resolution

WWDC id validation and path containment landed in 7a80d29 (regex check before any read; resolveWithinDir). 37 traversal tests added.
- 2026-12-04 caveat (by the criteria-check worker, reports_dev/testing-card-triage/20261204_035449+0100-criteria-check.md): criterion 1 'refused before any file read' holds for year, videoId and topicId; a free keyword topic (list_wwdc_videos, get_wwdc_code_examples) is rejected by loadTopicIndex and then matched as plain text, not refused, and never builds a path (src/tools/wwdc/wwdc-handlers.ts:59, :441). Reword the criterion to ids before closing; then close after tests/utils/wwdc-data-source-traversal.test.ts passes.
- 2026-12-04, first-hand: YEAR_RE/VIDEO_ID_RE/TOPIC_ID_RE at src/utils/wwdc-data-source.ts:30-32, asserted at :255, :271, :287-288 before any read; zod patterns at src/schemas/wwdc.schemas.ts:14,29,49,50,63,73,75,84,85; bundle has resolveWithinDir (2 hits). tests/utils/wwdc-data-source-traversal.test.ts passed 2026-12-04 (with http-client and report-prune in the same run, 64 tests). All 4 criteria ticked.
