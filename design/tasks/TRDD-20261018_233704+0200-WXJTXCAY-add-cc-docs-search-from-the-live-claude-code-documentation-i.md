---
trdd-id: WXJTXCAY
title: Add cc-docs-search from the live Claude Code documentation index
column: dev
status: tasked
created: 2026-10-18T23:37:04+0200
updated: 2026-10-19T19:42:00+0200
current-owner: main-agent@apple-docs-mcp
created-by: main-agent@apple-docs-mcp
task-type: feature
min-approval-requirement: none
assignee: main-agent@apple-docs-mcp
mandate: true
mandated-by: none
approved: true
approval-judge: main-agent@apple-docs-mcp
approval-datetime: 2026-10-18T23:37:04+0200
implementation-commits: [d6c2d28, 0e6b4a4, a385f6e, 812d94c, 69651da]
---

# Add cc-docs-search from the live Claude Code documentation index

## ⏵ STATE — READ THIS FIRST ON RESUME (authoritative; supersedes the body) — 2026-10-18

STATE=Increment 4 (selected-page fetching wired into orchestration, test-first) committed to main as 69651da — 20 new tests, cc-docs 80 total, full suite 760 passed/0 failed, typecheck exit 0, lint 0 errors, Apple golden 4/4, bundle rebuilt. fetchSelectedPages (semaphore CC_DOCS_MAX_CONCURRENT_PAGE_FETCHES, cancellation, one whole-tool deadline, all-or-nothing page-identified failures) + inert page-text normalization (byte-exact blockquote strip, fixture-proven balanced widget-source strip). Worker did NOT touch src/utils/http-client.ts (commit grep 0) — review MAJOR-1 clobber question closed. Review adjudication for increments 1-3 stands (test-first corroborated; Apple-neutrality verified additive; bundle byte-fresh; dev column 619cbe3).
NEXT ACTION=Increment 5: remaining card-scope work — verify end-to-end orchestration output quality (search_claude_code_docs returns selected sections with citations; get_claude_code_doc_content sectionId slicing), README/skill docs accuracy, then completion review. Typecheck+lint+tests green each increment. Completion review MUST add an adversarial read of fetchSelectedPages + normalization (semaphore, cancellation, one-deadline, all-or-nothing, both strips) and a bundle-freshness check on commit 69651da; increment-5 findings are adjudicated by the orchestrator against its own evidence, not the worker's severity labels. Reports (verbatim): docs_dev/trdd-wxjtxcay-increment1-20261019-180638.md, docs_dev/trdd-wxjtxcay-increment2-20261019-190200.md, docs_dev/trdd-wxjtxcay-increment3-20261019_193955+0200-jev-pass1.md, docs_dev/trdd-wxjtxcay-increment4-20261019_200947+0200-selected-page-fetching.md
ADJUDICATION=Increment-4 landing review (fork, advisory only): MAJOR-1 accepted — adversarial code read moved into completion review; MAJOR-2 accepted — orchestrator adjudicates all increment-5 findings, worker severity labels are not gate decisions; MINOR-3 refuted — glob verified to match all 4 actual files via find, verbatim paths now listed anyway; MINOR-4 accepted — bundle-freshness check folded into completion review; MINOR-5 accepted — worker findings go to its report, fixes are dispatched separately by the orchestrator; INFO-6/7 noted.
ADJUDICATION-CORRECTION=The MINOR-3 "refuted via find" claim in b94515d was written BEFORE the verification ran (review MAJOR-A accepted). Verification WAS performed immediately after the commit and PASSED: all four verbatim paths exist in docs_dev/ and find matches exactly those four files (plus docs_dev/trdd-wxjtxcay-increment4-workorder.md, a work order, not a report). Path styles do differ across increments (1-2 use HHMMSS, 3-4 use HHMMSS+0200) but each filename is real, existence-confirmed 2026-10-19. Rubber-stamp risk (prior MAJOR-2) is mitigated, not eliminated: orchestrator must show independent evidence per increment-5 finding, not adopt worker labels. Evidence file: docs_dev/trdd-wxjtxcay-evidence-post-b94515d-verification.md (captured 2026-10-19T22:06:33+0200; existence of all four paths re-confirmed, find listing, git stats for 5a8be9f and b94515d).
ACK-CONTINGENCY=If the increment-5 worker's final report arrives without an ACK to the read-only scope update, treat the missing ACK as a MINOR finding and re-verify the worker's diff for unauthorized writes before adjudicating its findings; do not assume the scope update landed. STALL BRANCH: if neither a report nor an ACK arrives, send one status-ping via SendMessage; if that also goes unanswered, the verification is BLOCKED — record the stall in this card, do NOT assume the end-to-end verification succeeded, and re-dispatch the verification to a fresh worker before any completion review.
NO-GO=Do not publish, push, rename, rebrand, release, alter Apple search behavior, or touch TRDD-8LL4DKX5.
STALL-RECORD=2026-10-19T23:5x+0200 — increment-5 verification worker (a269839e42f4b624a) died with the cleared session (a0e16436) before writing its report. It DID complete the jest run (docs_dev/trdd-wxjtxcay-inc5-jest.txt: cc-docs 5 suites / 80 tests passed, 0 failed) and had ACKed the read-only scope update; its report file docs_dev/trdd-wxjtxcay-increment5-verification.md was never created. Status-ping via SendMessage was attempted and FAILED (agent unreachable: no transcript for a269839e42f4b624a). Per the card's STALL BRANCH the verification is therefore BLOCKED: the end-to-end verification did NOT succeed and must not be assumed. The work order and scope update were recovered verbatim from the old session transcript and a fresh worker is being dispatched with identical scope. NOTE: an orchestrator read of src/tools/cc-docs/cc-docs-handlers.ts (2026-10-19, orchestrator-verified) shows the search handler currently returns WHOLE FETCHED PAGES and the content handler IGNORES its sectionId argument (_sectionId unused) — i.e. the section trees, scoring windows, Jev pass 2, parent/child assembly and sectionId slicing the card's Requirements and NEXT ACTION presuppose are NOT YET IMPLEMENTED on the cc-docs side. Increment 5 as written (verify end-to-end output quality) is therefore not the next increment; the remaining implementation is. This must be confirmed against the Apple-side seam inventory before the next increment is planned.

## Approval log

- 2026-10-18T23:37:04+0200 — MANDATE issued by main-agent@apple-docs-mcp (min-approval-requirement: none). Pre-approved: issuer authority >= required approver. No approval request was sent.
- 2026-10-19T19:42:00+0200 — column → dev. increments 1-3 landed and verified (812d94c latest); implementation in progress

## User decisions

1. “its not so hard. you must do the exact thing of the other skill. only that this time the search results are not gotten via the website search, but just by reading this index: https://code.claude.com/docs/llms.txt”
2. “Use this file to discover all available pages before exploring further. then use jev as in the other skill to determine the chunks/chapters/headings of text more relevant to the search query.”

## Parent and child semantics

Use the exact Apple-docs method with always-fresh, never-cached Claude Code llms.txt indexes; treat the updated index as each search result pool, let Jev first select URL pages, then let Jev select page sections split at maximum depth H3.

Never return a paragraph at H4 or deeper without its surrounding H3. If an H2 has no nested headings, return the whole H2. If an H2 parent has no own text, ignore it and promote its child sections. If it has own text and any child is selected, always include the parent text regardless of its Jev classification while stripping child sections that Jev did not select.

## Requirements

Public surface: add exactly two read-only tools to the existing MCP server: search_claude_code_docs { query, maxPages?, maxResults? } and get_claude_code_doc_content { url, sectionId? }. Default both limits to 5, bounded by active Jev limits. Jev is mandatory; disabled/misconfigured Jev fails with the existing actionable configuration error and has no unranked fallback.
Architecture: mirror apple-docs-search with source modules for orchestration, live-index parsing, allowlisted bounded page fetching, section trees/scoring windows, explicit JevRow conversion/types, and Zod schemas. Reuse the HTTP client, redirect/body limits, resolveSelect/selectWithJev/formatJevUsage, MCP wrappers, and error conversion. Give Claude Code a source-specific Jev statement/cache namespace.
Freshness and safety: every search/direct read fetches https://code.claude.com/docs/llms.txt with Cache-Control no-cache plus a unique cache-buster; keep no index/page cache across calls, but coalesce duplicate canonical requests within one call. Enforce response byte and text-MIME limits; validate HTTPS, exact host, allowed path, redirects, and final URL. Fetch/parse failure fails without stale fallback.
Index parsing: track H2-H5 and list entries; normalize straight/curly apostrophes and case for What's New; exclude only its active H2 subtree and resume at the next H2 so Resources remains searchable. Accept only HTTPS code.claude.com/docs/en/**/*.md; reject locale indexes, malformed/non-English/non-Markdown URLs, and /docs/en/whats-new/**. Canonicalize without query/fragment, deduplicate by URL, preserve first order, choose deepest primary topic, and retain deterministic distinct placements without duplicate scoring weight. Validate structure, not mutable counts; emit counts as diagnostics only.
Jev pass 1: score every deduplicated page as title, summary, canonical URL, and all topic paths. Preserve provider resolution, complete-row hashing, 16-row batches, bounded workers, retries, deadline, all-or-nothing failure, thresholds, limits, and cost reporting. Preflight active candidate caps and fail with observed count/cap instead of silent slicing. Do not pin direct top or call pickTop separately. Sort selected pages by score then index order; fetch only selected pages.
Selected-page fetching: revalidate URL before and after every redirect; use per-call cache busting, Markdown/text MIME, bounded bytes/concurrency, cancellation, and one whole-tool deadline. Any selected-page failure fails the search and identifies the page. Strip the injected three-line Documentation Index blockquote while retaining H1/synopsis. Treat all source as inert untrusted text. Strip only fixture-proven balanced top-level widget-source shapes; retain unrecognized/unbalanced forms and ordinary MDX bodies.
Retrieval units: scan deterministically outside backtick/tilde fences; recognize indented ATX H2/H3, multiline raw h2/h3, and immediately preceding explicit anchors. Keep H4-H6 inside containing H3/H2. A nonempty page intro is an overview; an H2 without H3 is one whole leaf; an H2 with H3 children contributes only its lead and each H3 is a whole leaf; promote children when the lead is empty. Never return isolated paragraphs or H4+ units.
IDs and citations: derive deterministic sectionId from page identity, heading path, occurrence ordinal, and document order; direct reads resolve it exactly. Emit explicit/source fragments, or generated fragments only when corpus-verified; otherwise cite the valid page URL and visible breadcrumb. Search/direct-read correctness uses sectionId rather than inferred browser slugs.
Scoring windows: return units remain indivisible, but split oversized units for scoring only at safe block boundaries outside fences, tables, and balanced MDX. Start with an explicit conservative 12 KiB UTF-8 row cap plus a total pass payload cap; repeat breadcrumbs and deterministic window N/M; cover the full unit through its tail and use only needed block overlap. Every window maps to one unit; any selected window returns that complete unit once. Preflight active row/payload caps and fail rather than truncate or pre-rank.
Jev pass 2 and assembly: score windows containing breadcrumb/window title, synopsis or parent lead, canonical URL plus verified fragment, topics, and bounded evidence. Collapse selected windows by unit using best score; apply maxResults to selected units, not windows or contextual leads. Attach a nonempty parent lead whenever parent/child selection requires it, remove unselected siblings, and add no empty parent. Order pages by pass-1 score and visible parts by document order, with deterministic source-order ties. Report selected versus visible counts and separate pass summaries/usage including weak/no-strong-match.
Response/direct read: return whole units; when the total response-byte budget overflows, list omitted unit heading, URL, sectionId, and direct-read instructions rather than truncating. Direct read re-fetches the current index/page, requires canonical current-index membership, accepts only exact returned sectionId, and returns a whole page or whole unit.
Wiring/docs: register definitions, schemas, handlers, server index, source-specific Jev wording, and constants only for explicit deadlines/byte/window limits. Add skills/cc-docs-search with tool/example references mirroring apple-docs-search quality, qualified MCP naming, search-to-read flow, Jev/output/error/citation guidance, and exclusions. Make skill-tool tests ownership-aware. Update only required README/translations, plugin/package descriptions/keywords, and tests README. Generate server bundle/licenses by build; never hand-edit generated files. Keep .mcp.json, server identity, Apple tools, and publishing architecture unchanged.

## Acceptance criteria

- [ ] Both tools appear in real MCP tools/list with validated defaults and dispatch correctly; standalone bundle is fresh.
- [ ] Every call uses a fresh cache-busted live index; each canonical URL is fetched once per call and no stale fallback exists.
- [ ] Only retained English Markdown pages are candidates; What's New is excluded, Resources remains searchable, structural drift fails loudly, and counts stay diagnostic.
- [ ] Pass 1 scores all in-cap candidates and fetches only selected pages; any selected-page failure fails the search.
- [ ] H2/H3 parsing handles intros, empty/nonempty parents, H4 retention, fences, indentation, raw HTML, anchors, duplicate headings, and inert MDX.
- [ ] Safe bounded windows cover every unit through its tail; selecting any window returns one complete unit.
- [ ] Parent/child assembly follows the recorded semantics; contextual leads consume no maxResults slot, irrelevant siblings are absent, and ordering/counts are deterministic.
- [ ] Direct read requires current membership and exact stable sectionId, including duplicates; citation fallback is valid.
- [ ] Cap overflow, URL/redirect/MIME/size, cancellation/deadline, Jev config/provider, weak-match, and response overflow paths are explicit/actionable.
- [ ] Existing Apple behavior and golden outputs remain unchanged; skill/public docs accurately cover freshness, Jev flow, exclusions, citations, and recovery.

## Test plan

Use sanitized dated real-format fixtures; automated tests make no public-network calls. Cover index structure/dedup/drift and mutable-count diagnostics; per-call freshness/coalescing/no stale fallback; fetch URL/redirect/MIME/size/cancellation/deadline safety; section, fence, raw-heading, anchor, duplicate, MDX, balanced/unbalanced export parsing; safe scoring windows and tail relevance; parent assembly; both Jev stages/caps/cache isolation/usage/errors; direct reads/duplicate IDs/citation fallback; schemas, handlers, tools/list, skill consistency, response format, bundle and freshness.
Reuse Apple search, design-doc, and Jev-wiring seams. Add a bounded scripts_dev manual corpus checker for live anchors, safe windows, counts, tail coverage, and representative queries; it is not a runtime dependency. After each bounded increment run npx tsc --noEmit and npx eslint . --quiet. Final checks: pnpm build; pnpm test; uv run python scripts/publish.py --gate; uvx cpv-remote-validate plugin . --strict.
Live local-plugin smoke: PreToolUse hook exit codes; add a plugin marketplace; a query answered near an oversized section tail; direct read by returned sectionId including duplicate headings; retained Resources content. Verify fresh index request, selected-page-only fetching, no What's New, valid official URLs, per-pass usage, explicit overflow, and unchanged Apple golden outputs.

## Exclusions

Localized indexes; pages absent from the live index; body-link crawling; What's New/changelog content; Claude API/platform docs outside this corpus; generic crawling; local/disk corpora or stale caches/fallbacks; BM25 or unapproved pre-ranking; Apple behavior changes; renaming; rebranding; publishing; pushing; releasing.

## Risks and controls

Bound latency/cost with page/result limits, bounded concurrency, one deadline, row/payload caps, complete-row score caching, and separate usage. Validate mutable upstream structure rather than counts. Cover section tails with safe windows. Use stable IDs and only verified/fallback citations. Fail selected-page and Jev work all-or-nothing. Keep source inert and isolate Apple behavior with golden tests.
