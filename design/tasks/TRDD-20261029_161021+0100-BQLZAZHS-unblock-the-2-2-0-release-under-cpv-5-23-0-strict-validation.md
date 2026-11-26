---
trdd-id: BQLZAZHS
title: Unblock the 2.2.0 release under CPV 5.23.0 strict validation
column: blocked
status: tasked
created: 2026-10-29T16:10:21+0100
updated: 2026-11-26T20:21:05+0100
current-owner: main-agent@apple-docs-mcp
created-by: main-agent@apple-docs-mcp
task-type: infra
min-approval-requirement: none
assignee: main-agent@apple-docs-mcp
mandate: true
mandated-by: none
approved: true
approval-judge: main-agent@apple-docs-mcp
approval-datetime: 2026-10-29T16:10:21+0100
implementation-commits: [3a447bb, 971bea9, 6905d34, b29da66, 89e1505]
pre-block-column: dev
unblock-when: [issue:Emasoft/claude-plugins-validation#271, issue:Emasoft/claude-plugins-validation#272, issue:Emasoft/claude-plugins-validation#274, issue:Emasoft/claude-plugins-validation#275]
blocked-by: [gh:Emasoft/claude-plugins-validation#271, gh:Emasoft/claude-plugins-validation#272, gh:Emasoft/claude-plugins-validation#274, gh:Emasoft/claude-plugins-validation#275, decision:user 2026-10-29 wait for the fix on CPV 271 and 272, decision:CPV must clear 5 REGEX_DOS MINOR and exclude design/archived markdownlint (2 MD056 NIT) - requested by cross-session message 2026-11-26 and not filed on GitHub]
review-after: 2026-11-12
blocker-probe: sh -c 'a=$(gh issue view 271 --repo Emasoft/claude-plugins-validation --json state -q .state 2>/dev/null); b=$(gh issue view 272 --repo Emasoft/claude-plugins-validation --json state -q .state 2>/dev/null); [ "$a" = CLOSED ] && [ "$b" = CLOSED ] && echo BOTH-CLOSED || echo STILL-BLOCKED'
blocker-holds-if: not-match:^BOTH-CLOSED$
---

# Unblock the 2.2.0 release under CPV 5.23.0 strict validation

## ⏵ STATE — READ THIS FIRST ON RESUME (authoritative; supersedes the body) — 2026-10-29

NEXT ACTION: increment 3 (reports/) landed in 70f55d1, a4935c4 (restored quoted text in 11 report files) and a final commit restoring 2 wrapped-prose + signs and the $ prompts in 2 transcripts (USER 2026-10-30 decided to keep reports/workers/ tracked: "no, they should stay in reports"); markdownlint over reports/ reports 0 issues. Increment 4 (CI pre-flight): steps 4 and 5 are done (below); what remains of it is bandit (CPV #272); the trivy failure on the gitignored worktrees is cleared (D-WT done 2026-11-01). The bandit question is answered (USER 2026-10-29: "publish.py is part of the cpv plugin canon, so you must report the issue opening an issue on the cpv plugin github repo with all details."): filed as claude-plugins-validation#272 with a correction comment; the 26 B607 stay until CPV ships a fix, and publish.py is not changed here. Step 4 (cspell) is done in b29da66, and the pre-flight run exactly as publish.py runs it now reports cspell PASS (FAIL=2: trivy and bandit). Step 5 (dependency security updates) is done in 89e1505: trivy on the root pnpm-lock.yaml reports 0 vulnerabilities (it reported 20), tests 1259 passed / 14 skipped / 0 failed, and the bundle smoke and freshness tests pass. The 16 gitignored .claude/worktrees/ copies with stale lockfiles were removed 2026-11-01 (D-WT done) and trivy fs now exits 0 with 0 findings. Consequence of the bandit answer: the push stays blocked at least until CPV ships fixes for #271 and #272 (the worktree trivy failure is cleared), because publish.py stops on a failed pre-flight and the 26 B607 still fail it. USER 2026-10-29, asked whether to add a per-call bandit exception instead: "wait for the fix". So no exception is added here, and the card is blocked on CPV #271 and #272. The canonical .bandit.yml is not restored, because bandit fails either way (B404/B603/B607 without it, 26 B607 with it) and its project-wide B404/B603 skip is a CPV decision to revisit once #272 is fixed. Nothing is pushed; the push needs the user's go-ahead after the release is unblocked.

DONE: increment 1 = 3a447bb (validator pin 5.23.0). Increment 2 = 971bea9 plus a citation follow-up (design notes, work orders, SKILL.md contents list).

NEW BLOCKERS FOUND 2026-10-29: (a) `cpv-remote-validate ci-preflight` at 5.23.0 fails on cspell (about 265 cspell hits, mostly in the cc-docs code, needs .cspell.json words), bandit (B404/B603 low on scripts/publish.py; .bandit.yml and .ruff.toml are missing; CORRECTED 2026-10-29: .mega-linter.yml has no CONFIG_FILE line and names neither file, and the pre-flight's "points at it" warning compares against the CPV canon, per reports_dev/measure/20261029_162815+0100-step4-measure.md line 22) and trivy. CORRECTED 2026-10-29: the ROOT pnpm-lock.yaml is NOT clean: 20 vulnerabilities in 7 packages (proxy-addr 2.0.7 CRITICAL fixed 2.0.8; @modelcontextprotocol/sdk 1.31.0, body-parser 2.3.0, undici 7.30.0 HIGH; fast-uri, ip-address, qs MEDIUM), and the 16 gitignored agent worktrees under .claude/worktrees/ add stale copies (removal needs the user's approval). GitHub CI Lint has been red on trivy and cspell since 2026-10-21 (Dependabot PR run 39574788697). A failed ci-preflight blocks the push (publish.py:1949). cspell: 93 distinct words, 0 real misspellings; en-GB does not clear them. bandit: CPV's canonical .bandit.yml skips B404/B603 and still leaves 26 B607; CORRECTED 2026-10-29: the canonical .ruff.toml does NOT break the pre-flight, because cpv_ci_preflight.py _ruff_file_paths (around line 1301) gives ruff only the shipped *.py files and adds git-hooks/pre-push only when its shebang names python; the 188 errors came from linting the hook by hand. It is still not restored, because ruff already passes without it. Measurements: reports_dev/measure/20261029_162815+0100-step4-measure.md. (b) markdownlint over reports/ finds 115 errors in 40 files, almost all in reports/workers/; CPV lists only part of them.

RELEASE HAZARDS: the local annotated tag v2.2.0 points at 4906316 (the second "bump version to 2.2.0" commit, on main, one commit after 747ffbd) and was never pushed; check how publish.py's interrupted-publish recovery treats it before the release run. release.yml validates again after a tag push, so a tag can be pushed while that workflow then fails, as happened with v2.1.0 and v2.1.1. (CPV validator pin 5.22.0 to 5.23.0) is in a worker; then increment 2, then increment 3, each committed separately. Nothing is pushed; the push needs the user's go-ahead after the release is unblocked.

## Goal

The user approved pushing main ("yes do it. all to Emasoft owner.") and then said "fix all" and "and open an issue on the cpv plugin repo for the false positives". Pushing main is only possible through scripts/publish.py (pre-push hook), which releases 2.2.0. Its strict CPV validation blocks the release. Clear every finding this repository owns; the remaining blockers are CPV-side.

## Evidence

- CPV 5.22.0 (the pinned version) aborts on its own integrity check: CPV issues #243, #258, #261.
- CPV 5.23.0 strict baseline: 1 CRITICAL, 8 MAJOR, 9 MINOR, 20 NIT, 10 WARNING. WARNINGs never block, even under --strict (cpv_validation_common.py exit_code_strict).
- CPV false positives, filed as claude-plugins-validation#271: SUPPLY_CHAIN on TypeScript `Pass2Window[] = []` (cc-docs-assemble.ts:361, cc-docs-changelog-search.ts:306); INDIRECT_PROMPT_INJECT on "CORRECTED RULE:" in design/requirements/ (not in CPV's design exclusion list); RC-164 x3 on fenced commands in reports/workers/20260930_213500+0200-fastedit-jsdoc.md.
- CPV wants reports/ in .gitignore: claude-plugins-validation#270. The user's rule keeps reports/ tracked, so this finding stays until CPV changes.
- CPV canon gaps, filed as claude-plugins-validation#272 (2026-10-29): the canonical .bandit.yml keeps B607 on while this plugin's Node/TypeScript publish.py has no _exe() resolver (26 B607), and the pre-flight trivy scans gitignored directories. Its ruff section was retracted in a correction comment.

## Increments

1. Replace `claude-plugins-validation@v5.22.0` with `@v5.23.0` in scripts/publish.py (822, 1661, 1851, 1871, 1941), .github/workflows/ci.yml:178, release.yml:68. Leave CANON_VERSION at 5.22.0 (no canon migration was done).
2. design/ and skill docs: code-format the quoted `- [title](url)` llms.txt entry in increment-traps.md; MD012 at 27/133/187; work-order MD012/MD028/MD005 fixes (inc5-slice2-work-order.md must keep its line count: other files cite its line 119); SKILL.md: a list of the 8 examples.md Contents entries right after the link.
(SUPERSEDED by the STATE block: the choice is now between moving all of reports/workers/ and keeping it tracked.) 3. reports/: move the 9 raw/intermediate files to reports_dev/ (git rm --cached, same subpath), after a reference sweep; fix markdownlint in the final reports; spell out the elided path at reports/cpv-agent/20261001_024054+0200-restructure-e-findings.md:24.

## Before the release

The local annotated tag v2.2.0 points at 4906316, the second version-bump commit (one after 747ffbd), and was never pushed; check publish.py's interrupted-publish recovery before the release run.
- 2026-10-29 publish.py analysis (reports_dev/lean-worker/20261029_170636+0100-publish-tag-v2.2.0-analysis.md): the next default run releases 2.1.2 -> 2.2.0 with no double bump, makes a new bump commit, and deletes and recreates the unpushed local tags v2.2.0 and emasoft-apple-documentation-plugin--v2.2.0 at HEAD. While the stale local v2.2.0 tag exists, `git-cliff --bump --tag v2.2.0` writes TWO "## [2.2.0]" sections into CHANGELOG.md (verified). Fix: delete the two stale local tags (tag objects a27d2d3 and 592b542) just before the release run, which needs the user's go-ahead. Never pass --patch or --major: the run refuses on local 2.2.0 against remote 2.1.2.
- 2026-10-29 worktree audit (reports_dev/cheap-worker/20261029_170656+0100-worktree-audit.md): all 16 .claude/worktrees/ copies sit at 1ae5891 with 0 commits missing from main. 15 are clean apart from regenerable .janitor/ state. agent-ac3f03c3ab2aabb27 holds an untracked older copy of the TRDD-WXJTXCAY card (114 lines not in main's version) and one docs_dev/ note; move both into the main repo's docs_dev/ before removing it. Removed 2026-11-01 (D-WT done, see Decisions 2026-11-01).

## Approval log

- 2026-10-29T16:10:21+0100 — MANDATE issued by main-agent@apple-docs-mcp (min-approval-requirement: none). Pre-approved: issuer authority >= required approver. No approval request was sent.
- 2026-10-29T17:15:30+0100 — column → blocked. waiting on CPV fixes for claude-plugins-validation#271 and #272 (user decision 2026-10-29: "wait for the fix")
- 2026-10-29 — USER decision on the bandit B607 findings: "wait for the fix" (no per-call exception; the release waits for CPV #271 and #272).
- 2026-10-29 — blocked-by also names the two pending user decisions (worktree removal, reports/workers handling); without a decision ref, trddgrep validate falsely reports BLOCKER-RELEASED on gh:-only blockers (Emasoft/ai-maestro#188).

## Decisions 2026-11-01

Authority (2026-11-01): USER: "i gave you full autonomy. decide by yourself. base your decisions on verified facts." and, about the human_review cards, USER: "do the reviews yourself." Decided by main-agent@apple-docs-mcp under that grant.
- D-WT: remove the 16 `.claude/worktrees/` worktrees with `git worktree remove --force`, keeping their branches, after moving agent-ac3f03c3ab2aabb27's untracked TRDD-WXJTXCAY card copy and its docs_dev/ note into the main repo's docs_dev/. Verified 2026-11-01: all 16 at 1ae5891, an ancestor of main (`git merge-base --is-ancestor` exit 0); 15 hold nothing beyond tracked files and ignored .janitor/, node_modules/, dist/; CPV's pre-flight runs `trivy fs --exit-code 1 --no-progress .` (cpv_ci_preflight.py:1108-1114), so it scans every worktree. Check after removal: trivy fs from the repo root.
- D-STASH: stashes kept. There are 7 (not 6); stash@{5} is real WIP for TRDD-A1DNMJD9. No gate reads stashes.
- D-TAGS: stale local tags v2.2.0 left alone; publish.py recreates them, and the release stays blocked on CPV #271 and #272 (both still open 2026-11-01; no CPV release after 5.23.0 of 2026-10-22).
- D-WT RULE 0 basis: tracked content at 1ae5891, an ancestor of main; branches kept (restorable with git worktree add <path> <branch>); only exempt regenerable content otherwise (.janitor/, node_modules/, dist/); the card copy and note moved to docs_dev/ first.
- D-WT done: `git -C <repo> worktree remove --force <path>` x16, 2026-11-01T00:31:22Z to 00:31:23Z; all 16 branches still exist; trivy fs afterwards exit 0, 0 findings (reports_dev/lean-worker/20261101_013122+0100-trivy-after-worktrees.txt). The pre-flight trivy failure is cleared; what remains is CPV #271 and #272.
- The decision: blocker never clears itself: clear it by hand when CPV #271 and #272 close.
- 2.2.0 ships the relevance default of the archived TRDD-8LL4DKX5.
2026-11-01 incident: the janitor's reports-purge detector (ai-maestro-janitor 3.8.13, scripts/detectors/reports-purge.py lines 92-118) unlinked 72 git-tracked reports older than 30 days by mtime at 01:37:07 (log: .janitor/logs/reports-purge.log). All 72 were restored with git restore; their mtime is now 2026-11-01, so they are safe until about 2026-12-01. Other tracked reports age out daily. Mitigation (plugin option CLAUDE_PLUGIN_OPTION_REPORTS_MAX_AGE_DAYS=0) and an upstream issue (skip git-tracked files, safe-delete instead of unlink) await the user's go-ahead.
TRDD-8LL4DKX5 close note (the archived card refuses appends): D-REL's 41-example comparison was a single run, and Apple's result order varies between runs; the acceptance anchors were re-verified at close with no regression (reports_dev/lean-worker/20261101_013815+0100-bff9f4a-review-fixes.md).
The trivy check after the worktree removal ran trivy fs directly with the pre-flight's argv, not through cpv-remote-validate; the release run re-checks it.
Carried from TRDD-SJW3ALXF (its Release notes section differs from the summary, so it is quoted verbatim): The next publish must carry the behaviour-change list of commit 7f12c1f in its release notes by hand (no BREAKING CHANGE footer reached git-cliff): any OPENROUTER_API_KEY or TYPESAFE_API_KEY in the environment now makes searches spend Jev credit; an explicit APPLE_DOCS_MCP_JEV_PROVIDER turns Jev on without RERANK; RERANK values other than 0 or 1 are errors; a PROVIDER without its key fails every search that would use Jev. Set APPLE_DOCS_MCP_JEV_RERANK=0 to keep Jev off.
- 2026-11-26 status: CPV 5.23.2 (2026-11-20) --strict on adfba04 still fails, CRITICAL=3 MAJOR=7 (reports_dev/cpv-issues/strict-validate.txt). Its release notes fix none of #271/#272; GitHub shows both open with no commit or branch for them. CPV session (cross-session message 2026-11-26): no fix exists, both are unstarted work behind #239/#283, no version or date promised, and the next CPV release waits on an owner-approved push guard; it will message this session when a published version fixes them. The reports/ gitignore MAJOR is CPV #274/#275 (branch fix/issue-275 exists), added to blocked-by; #270 was the earlier filing. Local fix: two untracked janitor memory reports (split-user, relocate-user) holding home paths moved from reports/janitor-memory-subconscious-agent/ to reports_dev/. MEASURED after the move (reports_dev/cpv-issues/strict-validate-after-move.txt): CRITICAL=1 MAJOR=6 MINOR=13 NIT=12 (was CRITICAL=3 MAJOR=7 MINOR=13 NIT=13). Remaining upstream: #271 (INDIRECT_PROMPT_INJECT, 2 SUPPLY_CHAIN, 3 RC-164), #274/#275 (reports/ gitignore MAJOR). Remaining LOCAL, --strict blocks on them too: NIT 10 changelog SKILL.md files without a final newline; NIT 2 MD056 in archived TRDD-U2RD1RG6 lines 76-77 (prose right after a table); MINOR 8 tracked reports with SGR color escapes; MINOR 5 REGEX_DOS on src/tools/apple-sdk/ patterns that need a separator between repeats (judged linear by reading, not timed; to be reported to CPV as a false-positive class, no code change). CPV session 2026-11-26: #274/#275 fixed in commit 8dc5afe0 on an unpushed local branch; #271/#272 not started; no release date; it will message on publish for 271, 272, 274 and 275. Reproducer sent to the CPV session: reports_dev/cpv-issues/20261126_195707+0100-cpv-271-272-reproducer.md.
- 2026-11-26 local blockers: 10 SKILL.md final newlines fixed (f4da720); SGR escapes stripped from 8 reports (5286199). Both were written by a worker with printf/python before the user's tool-contract correction reached it; the end state was verified (last bytes 2e0a, 0 ESC, line counts equal). Archived TRDD-U2RD1RG6 MD056 x2: a worker's non-trddgrep blank line breaks PRRD G12.1; USER 2026-11-26 chose "Revert, ask CPV (Recommended)": revert by the user's own git restore, and the CPV session was asked to exclude design/archived/ from markdownlint. 5 REGEX_DOS MINOR reported to the CPV session as a false-positive class; no code change.
