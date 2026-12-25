---
trdd-id: 4ZA7GM1I
title: llm-ext classify fallback when Jev selection fails
column: complete
status: archived
created: 2026-11-15T17:34:00+0100
updated: 2026-12-25T13:29:05+0100
current-owner: main-agent@apple-docs-mcp
created-by: main-agent@apple-docs-mcp
task-type: feature
min-approval-requirement: none
assignee: main-agent@apple-docs-mcp
mandate: true
mandated-by: none
approved: true
approval-judge: main-agent@apple-docs-mcp
approval-datetime: 2026-11-15T17:34:00+0100
unblock-when: [decision:llm-ext-14.3.0-released-and-classifier-profile-configured]
blocked-by: []
blocker-probe: llm-ext --version
blocker-holds-if: not-match:(^|[^0-9.])(14\.(3\.[0-9]+|([4-9]|[1-9][0-9]+)\.[0-9]+)|1[5-9]\.[0-9]+\.[0-9]+|[2-9][0-9]\.[0-9]+\.[0-9]+|[0-9][0-9][0-9]+\.[0-9]+\.[0-9]+)
pre-block-column: 
---

# llm-ext classify fallback when Jev selection fails

## ⏵ STATE — READ THIS FIRST ON RESUME (authoritative; supersedes the body) — 2026-11-15
- STATE: todo. Unblocked 2026-11-15T23:15+0100: llm-ext 14.3.0 is installed (its bin/llm-ext prints 14.3.0) and the user's settings.yaml has active_classifier: or-jev and an or-jev profile with max_requests_per_call: 16 (grep-checked). Design only; no code written. The build waits for a reviewed proposal.
- GOTCHA: in this session the llm-ext on PATH still prints 14.2.0, because a running Claude Code session keeps its old plugin bin dir (llm-externalizer session). The server inherits PATH from the client that starts it, so it may run 14.2.0 (no local fallback, exit 3 on a 402) until the client restarts. The error must name the version it ran.
- NEXT ACTION: propose the build (PROPOSAL marker, harness review), then build src/utils/llm-ext-classify.ts and the jev-select.ts hook via a worker. The time budget is the server's own WIDE_RECALL_CONFIG.DEADLINE_MS (120000 ms, src/utils/constants.ts:115, one deadline per tool call), not the client's MCP_TOOL_TIMEOUT: pass the remaining deadline as --command_timeout.
RE-MEASURED 2026-11-29 on llm-ext 14.7.18 (raw output in reports_dev/llm-ext-fallback/), one run each: (a) classify rank on 8 items with the or-jev profile answered in 1 s through remote Jev (typesafe/jev-1.14 via OpenRouter); that leg uses the same OPENROUTER_API_KEY and model family as this server, so it fails whenever this server Jev fails and is not an independent fallback. (b) The same 8 items with --profile local-decision (elephant-1): exit 124 after 170 s with 1 of 8 scored, because llm-ext queued local inference while CPU was 95-100% busy (load average 33-39 on 14 cores for 15+ minutes, from other sessions running tests). The search deadline is WIDE_RECALL_CONFIG.DEADLINE_MS 120000 per tool call, and since 4.0.0 one cc-docs search scores hundreds of rows (pass 1 over 221 pages, then sections). Also, selectWithJev returns scores[] for EVERY row and the 4.0.0 callers read them (recall union, pinDirectTop reads scores[0]), so a shortlist-only fallback would need a defined score for unscored rows, which the design does not give. DECISION 2026-11-29 (main agent, USER delegated: "decide by yourself. just base your decisions on verified facts"): do NOT build now. Parked in backburner. Resume only when the local path is measured to score the needed rows within the deadline on this machine under its normal load, and with a design for unscored rows.
PRECISION 2026-11-29 (after review): the shared-key claim is likely on THIS machine only: in this shell OPENROUTER_API_KEY is set, TYPESAFE_API_KEY and APPLE_DOCS_MCP_JEV_PROVIDER are unset, so the server most likely resolves OpenRouter too, the same route as the or-jev profile (inferred: the server process environment was not read; its Jev startup line would show it); with the server on TypeSafe direct, the llm-ext OpenRouter leg would survive a failure of the server TypeSafe key or credits, but not an outage of the Jev model itself, which both routes serve (inferred from the "via typesafe/jev-1.14" line). The load cause ("other sessions running tests") is inferred from the process names (many CLAUDE-PLUGIN-VALIDATION python processes). The claim that the cc-docs recall reads every row score was not re-read this session; only pinDirectTop reading scores[0] was. NOT MEASURED, and the next step before any build: (1) the local leg on an idle machine; (2) a variant limited to small-row callers (Apple docs select, WWDC: a few dozen rows); (3) llm-ext --queue_timeout, since the 170 s stall came from llm-ext queueing local inference above 80% CPU; model speed itself was not measured.
2026-12-25 BUILT, and smaller than the design below (this line wins): src/utils/llm-ext-rank.ts runs llm-ext classify rank with the JSON input on stdin; selectWithJev calls it after any provider failure, never after a wrong configuration or an abort. 8 rows, not 16: 8 is the default request limit of a classifier profile and fits the 120 s deadline of a two-pass docs search. Time limit 45 s. No profile, path or row-count variable: the user's active classifier profile decides, and DOCS_LIBRARIAN_LLM_EXT_FALLBACK=0 turns it off. Measured with a bad provider key: the Apple search took 22 s and the Claude Code docs search 25 s, both with the right page first, llm-ext answering through its own remote profile. NOT proven today: an answer of the local model; on this host at eight times its CPU capacity it gave none in 70 s, and the search then fails with both reasons.

## Goal

User, 2026-11-15, verbatim: "use the llm-ext as classifier model fallback if jev has exhausted credits or the server is not available/offline/returns-error."

## Facts (2026-11-15; measured by the main agent on the llm-externalizer source build with an isolated classifier profile; symbol facts grep-checked)

- The installed llm-ext 14.2.0 has no local-decider fallback: on a 402 it exits 3.
- The llm-externalizer source build (to ship as 14.3.0) rescues a remote failure with a loopback local decider. Live run: OpenRouter 402 "Insufficient credits" (class payment), then the local model elephant-1 answered, exit 0. Scores 0.79 / 0.70 / 0.01 for AVAudioPlayer / SystemSoundID / UIColor on the query "play a sound effect in a game". Timing, one run each: 16 items never scored before took 37.4 s (about 2.3 s per item); the same 16 again took 22.2 s; an earlier 16-item set that held 3 already-scored items took 50.1 s; 3 new items took 16.7 s; the first run of the day took 53.0 s for 3 items. So a cold item costs about 2 to 4 s, a repeat is faster but not free (the cause, cache or warm-up, is not established), and the variance is large. The local decider is serialized by design (from code comments at run-decision.ts:428-434, per the llm-externalizer session; its body was not read). Each item first tries the remote model (a fast 402 here) before it queues for the local one.
- `llm-ext classify rank "<query>" --items <jsonl of {id,text}> --all --output_dir <dir>` gives a 0..1 relevance per id. Report (schema 1, written to --output_dir): decision.rows[] = {id, score 0..4, relevance 0..1 = score/4, confidence, headCut}, plus warnings[] (code local_decider when the local model answered), answered_by, usage, cost. One request per item. A run is refused when the item count exceeds the classifier profile's max_requests_per_call (default 8, any positive integer accepted). Exit codes, from the source comment at run-decision.ts:45: 0 ok, 1 error, 3 key or credits, 4 request rejected, 5 failed after retries, 124 --command_timeout. Observed: 0, 1 (the item-limit refusal) and 3 (the installed 14.2.0 on a 402).
- classify needs a classifier profile, either `active_classifier: or-jev` or `--profile`. Template fields: profile type classifier, api openrouter-remote, model "~typesafe/jev-latest", api_key "$OPENROUTER_API_KEY".
- Jev on this server uses the same OPENROUTER_API_KEY. A 402 on that key would fail Jev too (inferred: the llm-ext 402 was observed; this server's own Jev path was not run).
- Named symbols exist in the tree: resolveJevBackend (src/utils/jev-select.ts:132), pickTop (:395), formatJevUsage (:503). Thresholds NO_STRONG_MATCH 0.3, WEAK_MATCH 0.5, RELATIVE_CUTOFF 0.5, MAX_GAP 0.25 are in src/utils/constants.ts:97-100.
- 14.3.0 release, 2026-11-15T23:13+0100, one run: classify rank with --profile or-jev on 16 items never scored before (query 'decode JSON from a network response') took 13.4 s wall, exit 0, local decider elephant-1 after a 402. Ranking JSONSerialization 0.80, JSONDecoder 0.74, convertFromSnakeCase 0.53, Codable 0.49, URLSession.data 0.44; unrelated APIs 0.01 to 0.02. The report fields match schema 1 above (answered_by, cost, decision, degraded, schema, snapshots, stopped, usage, warnings). TRDD-OZIIABLY in llm-externalizer (--profile lost after a bare --) does not apply: this server passes no bare --, and --profile was honoured. One run only: the 13.4 s against the earlier 37.4 s is not explained.

## Design

- Relevant files: src/utils/jev-select.ts, src/utils/constants.ts.
- Fallback triggers: any failure of the Jev scoring: 402, retryable statuses exhausted, timeout, network error, 401/403, malformed reply. 401/403 is included because the user said "returns-error", and the cost line still names the Jev error, so a bad key stays visible.
- Never a trigger: a caller abort, or Jev off or misconfigured (resolveJevBackend INVALID_INPUT).
- Re-score a SHORTLIST through llm-ext: the top N candidates of the caller's own ranking, default N=16 (37 to 50 s measured on the local model; PROVISIONAL until the MCP client tool-call timeout is checked), set by APPLE_DOCS_MCP_LLM_EXT_MAX_ROWS. Never mix Jev and llm-ext scores; pickTop runs on the llm-ext relevance alone. Why a shortlist: at about 2 to 4 s per item, 1024 rows would take about 35 to 70 minutes, and 100 about 4 to 7. The classifier profile's max_requests_per_call must be at least N, or llm-ext refuses the run; the error says so.
- New module src/utils/llm-ext-classify.ts: write a temp JSONL, spawn llm-ext with --command_timeout, kill the child on the caller AbortSignal, parse the per-id scores.
- Env vars: APPLE_DOCS_MCP_LLM_EXT_FALLBACK=0 turns the fallback off. APPLE_DOCS_MCP_LLM_EXT_BIN is the binary path (Claude Code may start the server without the llm-ext install directory on PATH). APPLE_DOCS_MCP_LLM_EXT_PROFILE is optional.
- If llm-ext is missing or fails, the error names both failures. No unranked fallback.
- formatJevUsage names the backend that answered and the Jev error. llm-ext scores use a separate cache key namespace.
- Config (decided 2026-11-15): the server uses the user's own llm-ext home (no LLM_EXT_CONFIG_DIR of its own) and passes --profile from APPLE_DOCS_MCP_LLM_EXT_PROFILE, default or-jev, so it does not depend on active_classifier. The profile needs max_requests_per_call >= N (16).

## Open risks (measure before building)

- Latency: about 2 to 4 s per cold item, serialized; N=16 measured 37 to 50 s; the shortlist also lowers recall against the full Jev rerank. Check this against the MCP client's tool-call timeout before building.
- The pickTop thresholds were tuned on Jev. The local model calibration may differ.
- The server is distributed on npm. The fallback only helps machines that have llm-ext installed.
- Tool-call timeout: Claude Code reads MCP_TOOL_TIMEOUT; on the measuring machine it is set to 5000000 ms, so a 16-row shortlist (37 to 50 s) fits there. Other clients and Claude Code's own default are not checked. The 2 to 4 s per item range rests on one clean cold run of 16 items (37.4 s) and one run that held 3 repeats (50.1 s, about 3.85 s per new item); re-measure on 14.3.0.

## Unblock steps

- llm-externalizer 14.3.0 is released.
- The user adds the or-jev classifier profile to their llm-ext settings.
- Field names, exit codes and per-item latency are known (see Facts). Re-measure on the released 14.3.0.

## Approval log

- 2026-11-15T17:34:00+0100 — MANDATE issued by main-agent@apple-docs-mcp (min-approval-requirement: none). Pre-approved: issuer authority >= required approver. No approval request was sent.
- 2026-11-15T23:14:02+0100 — column → todo by main-agent@apple-docs-mcp. llm-ext 14.3.0 installed and or-jev profile restored, both checked 2026-11-15 Cleared blocked-by (--clear-blocker override).
- 2026-11-29T09:42:35+0100 — column → backburner by main-agent@apple-docs-mcp. measured 2026-11-29: the remote llm-ext leg shares the Jev key; the local leg scored 1 of 8 in 170 s against a 120 s deadline
- 2026-12-25T13:29:05+0100 — COMPLETE by main-agent@apple-docs-mcp. built, tested, and run with a bad provider key.

## Acceptance criteria

- [x] When a Jev call fails, llm-ext answers or the error names both failures; tests in tests/utils/llm-ext-rank.test.ts
- [x] Both searches run with a bad provider key and give the right page first (22 s and 25 s, 2026-12-25)
- [x] The variable that turns it off is in the four READMEs
