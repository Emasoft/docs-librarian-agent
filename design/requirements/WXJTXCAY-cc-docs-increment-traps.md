# TRDD-WXJTXCAY — implementation traps, decisions and requirement coverage

AUTHORITATIVE SUPPLEMENT to `design/tasks/TRDD-20261018_233704+0200-WXJTXCAY-add-cc-docs-search-from-the-live-claude-code-documentation-i.md`.

WHY THIS FILE EXISTS: the card's STATE block grew past the point where a single field could serve as a resume point — the traps alone reached ~20 KB in one line, which is exactly the material a resuming session most needs and least wants to scroll past. The card keeps the SHORT fields (STATE, NEXT ACTION, the coverage map pointer, NO-GO, the review chain) and links here; the LINK is what a resume needs, not the content.

SCOPE: the traps (T1-T17), the maxResults decision and its correction, the pass-1 selection bound, the interim position, and the requirement coverage map. The card remains authoritative for STATE, NEXT ACTION, NO-GO and the review chain; this file is authoritative for the trap list and the decisions.

Every trap cites the code it was derived from. Where a trap records an AMBIGUITY in the card's own Requirements rather than a code fact, it says so.

---

### T1

maxResults must cap UNITS, not WINDOWS: selectWithJev ends in pickTop(scores, maxResults) (src/utils/jev-select.ts:343, definition at :255-276), so passing maxResults into the pass-2 Jev call would cap the number of WINDOW rows Jev may select, not the number of assembled units. Pass 2 must be invoked with a window-row budget STRICTLY GREATER than the user's maxResults (several units may share a window, and one unit may span many windows), and that larger budget is itself a cost surface that must have its own explicit cap, DERIVED AND NOT DERIVED FROM maxResults: the pass-2 window-row cap is a fixed constant (a new CC_DOCS_CONFIG entry alongside the existing explicit limit constants) sized so that the WORST CASE a unit's window count can reach still fits under it — and if the cap would truncate a unit's window set, the unit must be DROPPED (with a diagnostic), never returned scored on a partial body while the response returns the whole unit (that would silently break T4 tail coverage). A cap that truncates windows is a correctness loss, so the cap and the tail-coverage assertion are ONE design item; then maxResults is applied to UNITS as a slice AFTER the window->unit collapse. Invoking pass 2 with maxResults = N would satisfy T1's wording literally and still cap units at N — that is wrong.

### T2

pickTop is a BUDGET, not a hard count: it stops early on RELATIVE_CUTOFF/MAX_GAP (jev-select.ts:266-271), so a 'selected 5 of N' report can legitimately show fewer than maxResults; the unit cap must be applied AFTER collapse as a slice, never assumed to equal the Jev pick count. NOTE: this early-break behaviour is a DIFFERENT branch from the noStrongMatch branch and must not be conflated with it — see T15.

### T3

sectionId stability: derive from page identity + heading PATH + occurrence ordinal + document order; identical heading text under DIFFERENT parent H2s must not collide, and the same page re-fetched later must produce the same IDs (no content hash, no byte offsets).

### T4

window tail coverage: the union of a unit's window byte ranges must equal the unit's full range, and no window may split a fence, a table or balanced MDX.

### T5

parent/child accounting: a parent lead attached because a child was selected consumes NO maxResults slot, and unselected siblings must be absent, while an EMPTY parent must never be added (card 'Jev pass 2 and assembly' + 'Parent and child semantics').

### T6

the card's H2/H3 semantics are load-bearing: a nonempty page intro is an overview; an H2 without H3 children is ONE whole leaf; an H2 WITH H3 children contributes only its lead and each H3 is a whole leaf; promote children when the lead is empty; an H4+ never appears without its containing H3/H2; never return an isolated paragraph.

### T7

any selected-page failure fails the whole search and identifies the page (all-or-nothing) — do not silently drop a page.

### T8

the two page-text strips are fixture-proven and narrow: byte-exact Documentation Index blockquote strip (retaining H1/synopsis) and ONLY balanced top-level widget-source shapes; unrecognized/unbalanced forms and ordinary MDX bodies are RETAINED. Treat all fetched source as inert untrusted text.

### T9

every call re-fetches the live index with Cache-Control no-cache plus a unique cache-buster; there is NO index/page cache across calls and NO stale fallback — coalesce duplicate canonical requests WITHIN one call only.

### T10

Jev is MANDATORY for cc-docs: disabled/misconfigured Jev fails with the existing actionable configuration error and there is NO unranked fallback (unlike the Apple classic route).

### T11

maxResults IS A SEMANTIC COLLISION WITH THE LANDED CODE: in increments 1-4 maxResults means PAGES — handleSearchClaudeCodeDocs calls scoreIndexPagesWithJev(query, index.pages, { maxResults }) and then slices pass1.selected by maxPages. The card's Requirements require maxResults to cap selected UNITS ('apply maxResults to selected units, not windows or contextual leads'). The card must record which meaning WINS and the migration: the tool's public schema already exposes maxResults to callers, so the semantic change is user-visible and must be stated in the tool description, the skill docs and the release notes, not silently altered.

### T12

ONE whole-tool DEADLINE must span the NEW stages: with two Jev passes plus N page fetches, a per-stage timeout silently violates the card's 'one whole-tool deadline' requirement. The deadline must be created ONCE at the tool entry point and threaded through pass 1, selected-page fetching AND pass 2; Jev's own batching/timeout semantics are separate and must not be mistaken for the tool deadline. Cancellation must propagate the same way.

### T13

The response must report SELECTED versus VISIBLE counts and SEPARATE per-pass summaries/usage (including weak / no-strong-match for BOTH passes), and on response-byte-budget overflow it must LIST the omitted units (heading, URL, sectionId, direct-read instructions) rather than truncating. The current handler prints only one pass-1 summary line, so this reporting is new work, not a formatting tweak.

### T14

The 'Index parsing' Requirement is SETTLED, not ambiguous — the landed parser does NOT satisfy it, and inc 5 must fix it. The clause reads 'deduplicate by URL, preserve first order, choose deepest primary topic, and retain deterministic distinct placements without duplicate scoring weight'. The reading that makes it consistent is: dedup applies to the SCORING, not to the PLACEMENT — a page listed in several index places keeps each placement (so its topics are not lost) and contributes no duplicate scoring weight. DECISIVE EVIDENCE, from the card's OWN 'Jev pass 1' Requirement: 'score every deduplicated page as title, summary, canonical URL, and ALL TOPIC PATHS'. That is PLURAL and it is what a placement is FOR: a page appearing under two H2s must reach Jev with BOTH topic paths, or one of them is lost. The landed parser cannot do that: live-index.ts:177 DROPS every placement after the first for a canonical URL (counting it as duplicatesDropped) and :182 stores ONE topic path, and LiveIndexPage carries a single `topic` (live-index.ts:39) which liveIndexPageToJevRow passes as ONE `topics` value (cc-docs-search.ts:57). So the landed behaviour is a real defect against the card's Requirements, not a defensible alternative reading, and 'without duplicate scoring weight' is the mechanism (dedup the scoring, keep the placements) that makes the clause coherent with 'deduplicate by URL'. CONSEQUENCE: inc 5 MUST change parseLiveIndex — retain every distinct placement for a canonical URL, choose the DEEPEST primary topic as the page's primary topic, and ensure the Jev row carries ALL topic paths while the page is scored ONCE (no duplicate scoring weight). This also changes the `duplicatesDropped` diagnostic, which must then count something else (or be renamed); counts stay diagnostic only. Counts being diagnostic is a SEPARATE requirement and IS satisfied (the handler prints totalEntries/retainedPages/duplicatesDropped/excluded).

### T15

A pass-2 result of exactly ONE selected window carrying noStrongMatch: true is a LEGITIMATE 'nothing matched' signal (jev-select.ts:263-264 returns selected: [best] with noStrongMatch when the best score is below NO_STRONG_MATCH; the contract is documented at jev-select.ts:33), NOT a truncation artifact and NOT a bug to retry. It is a separate branch from T2's early-break-on-cutoff, and the two must never be conflated.

### T16

The two-pass design DOUBLES the Jev round trips (pass 1 over pages, pass 2 over windows) and adds N page fetches, so the tool's COST and LATENCY contract changes shape: the card's Risks section promises bounded latency/cost, and the skill docs (skills/apple-docs-search/SKILL.md:58) promise 'a search with selection on costs well under a cent' — a figure measured for the Apple single-pass path. The cc-docs two-pass cost must be MEASURED (a scripts_dev/ manual corpus checker, inc 11) and the skill docs and the card's Risks section updated in inc 10 with the MEASURED number, never with a guess. Until measured, the docs must not quote the Apple figure for cc-docs.

### T17

T10 is a REAL behavioural divergence from the thing this card mirrors, and belongs at requirement level rather than trap level: the Apple classic route has a genuine no-Jev fallback (classic is the pre-relevance behaviour), whereas cc-docs has NO unranked fallback — a Jev misconfiguration FAILS the tool with the existing actionable configuration error. The increment-10 skill docs must state this plainly, and the cc-docs tool description should say the tool REQUIRES Jev, so a user hitting a Jev error understands it is not a transient failure.

### MAXRESULTS-DECISION (SUPERSEDED by MAXRESULTS-DECISION-CORRECTION below — kept for the audit trail)

a DECISION, not a note — increments 5-9 all depend on it; the review's M3. maxResults caps SELECTED UNITS (sections), per the card's Requirements ('apply maxResults to selected units, not windows or contextual leads'); maxPages caps PAGES fetched. The landed code currently uses maxResults as the PAGE cap (cc-docs-handlers.ts:32 scoreIndexPagesWithJev(query, index.pages, { maxResults }), then :35 pass1.selected.slice(0, maxPages)), so the landed meaning is PAGES and the required meaning is UNITS — a USER-VISIBLE change to the public schema. HOW IT IS RESOLVED: from inc 8 onward, the pass-1 Jev call receives an EXPLICIT page budget (derived from maxPages, plus a documented headroom for the scoring pool) instead of the user's maxResults, and maxResults is applied as a slice to the ASSEMBLED UNITS after the window->unit collapse. The tool descriptions in src/tools/definitions.ts are AMBIGUOUS TODAY ('Maximum number of results returned', definitions.ts:718) and MUST be made explicit in inc 9 ('Maximum number of SECTION units returned; maxPages caps pages fetched'), together with the skill docs and release notes in inc 10. Until inc 9 lands, the tool is in a transitional state and its published meaning of maxResults is PAGES — say so in the inc-9 commit rather than changing the behaviour silently. SUPERSEDED IN PART: the 'EXPLICIT page budget (derived from maxPages, plus a documented headroom for the scoring pool)' wording was wrong — a headroom term is a silent-slice risk, and the pool bound is a preflight, not a budget. See MAXRESULTS-DECISION-CORRECTION and PASS1-SELECTION-BOUND. THE rest of this decision (maxResults caps UNITS, maxPages caps PAGES, the user-visible schema change, the inc-9 description fix) STANDS.

### MAXRESULTS-DECISION-CORRECTION

the review's second M2 — the earlier MAXRESULTS-DECISION was imprecise and is corrected here). TWO DISTINCT BOUNDS EXIST AND MUST NOT BE CONFLATED. (1) The pass-1 POOL is the FULL deduplicated page list; the landed code already enforces this with a PREFLIGHT that FAILS with the observed count and the cap instead of slicing the tail (cc-docs-search.ts:78-87, against WIDE_RECALL_CONFIG.MAX_CANDIDATES). This pool bound is NOT derived from maxPages and must NEVER be — a budget derived from the user's maxPages would reintroduce exactly the silent slicing the card's 'Jev pass 1' Requirement forbids ('Preflight active candidate caps and fail with observed count/cap instead of silent slicing'). (2) The pass-1 SELECTION count (how many pages Jev picks, before maxPages truncates the fetch list) is a SEPARATE bound and is where the user's maxResults currently lands. CORRECTED RULE: from inc 8, the pass-1 SELECTION bound is the number of PAGES to select (it must be at least maxPages, so maxPages can actually be honoured), and it is NOT the user's maxResults; the user's maxResults applies ONLY to assembled UNITS after the window->unit collapse. Concretely, inc 8 must pass a page-selection budget >= maxPages to scoreIndexPagesWithJev (replacing the current { maxResults } at cc-docs-handlers.ts:32), and the pool preflight above is left untouched.

### INTERIM-POSITION

the review's m2 and n1). Until the cc-docs cost is MEASURED, the shipped cc-docs docs are INACCURATE: the skill quotes the Apple single-pass figure (skills/apple-docs-search/SKILL.md:58) and the card's Risks section promises bounded cost. The interim position must be stated, not left implicit: the cc-docs cost is NOT yet characterised, the Apple figure DOES NOT APPLY to the cc-docs two-pass path, and the cc-docs tool description and skill docs must not quote the Apple figure for cc-docs. Because inc 10 is LATE in the sequence, the fix is owed EARLY: the inc-9 commit (which already touches the tool descriptions) must add the 'cost not yet characterised' note, and inc 10 replaces it with the MEASURED number. RELEASE GATE (concrete): the inc-10 completion-review checklist MUST contain two named checks, and the release step is blocked while either fails: (G1) the published description of maxResults in src/tools/definitions.ts says UNITS (not PAGES) — the check is to READ that string and confirm it says 'section units' or equivalent, and (G2) no cc-docs cost figure in skills/ or README* is sourced from the Apple single-pass path — the check is to grep the cc-docs docs for the Apple figure. Both are READ-ONLY checks a reviewer performs, not a script, and until they exist in the checklist the gate is a wish; inc 10 must write them into the checklist before the card can be closed. SCOPE NOTE (review 3's m6): 'until inc 9 lands, the published meaning of maxResults is PAGES' is a statement about THIS REPOSITORY ON MAIN. Whether the plugin is published to a marketplace, or an older build is installed locally, is a fact outside this repo's git history — a release from another branch or an already-published build may not match, and that is not a defect of this card.

### PASS1-SELECTION-BOUND

the review's second M2 — the earlier MAXRESULTS-DECISION-CORRECTION gave only a LOWER bound, which leaves the inc-8 implementer to pick an arbitrary number; the card must state the bound). THE BOUND: the pass-1 SELECTION count is the number of PAGES Jev is allowed to select, and it is the page budget that maxPages then truncates. It is NOT the user's maxResults (that becomes the UNIT cap) and it is NOT the pool (that is the full deduplicated list, preflighted). THE RULE: selectionBudget = maxPages. That is the smallest budget that lets maxPages be honoured (a budget below maxPages would silently return fewer pages than the caller asked for) and it is also the CHEAPEST, because the pages beyond the budget are scored and then discarded by the maxPages truncation (cc-docs-handlers.ts:35) — paid-for waste. WHY NOT A LARGER BUDGET: a larger selection budget buys nothing, since only the first maxPages are fetched, and the pass-1 ORDERING is score-then-index (cc-docs-search.ts:100-101), so the discarded pages are simply the lowest-scoring ones. CONSEQUENCE: inc 8 replaces the current { maxResults } at cc-docs-handlers.ts:32 with { maxResults: maxPages } — the SAME parameter name, but now bound to the PAGE budget, while the user's maxResults moves to the unit cap. THIS IS THE POINT WHERE THE PUBLIC MEANING OF maxResults CHANGES, and the inc-8 commit must say so. Note the parameter coincidence: scoreIndexPagesWithJev's opts.maxResults is the pass-1 SELECTION cap (cc-docs-search.ts:69, passed to selectWithJev at :91, which clamps it to [1, JEV_CONFIG.MAX_RESULTS] before pickTop), so the SAME argument name means 'pages' in that function and 'units' in the public tool contract. Rename it inside scoreIndexPagesWithJev (e.g. maxSelectedPages) in inc 8 to remove the trap for the next reader; the public tool parameter keeps the name maxResults and changes meaning to UNITS, which is the user-visible change the inc-9 descriptions and inc-10 docs must state.


---

## Requirement coverage map (which Requirement lands in which increment)

'Retrieval units' -> inc 5. 'IDs and citations' (derivation half) -> inc 5; (direct-read half) -> inc 6. 'Scoring windows' -> inc 7. 'Jev pass 2 and assembly' -> inc 8. 'Response/direct read' -> the direct-read half in inc 6, the RESPONSE half (whole-unit returns, response-byte-budget overflow that LISTS omitted units with heading/URL/sectionId/direct-read instructions, selected-vs-visible counts, separate per-pass summaries and usage incl. weak/no-strong-match for BOTH passes) -> inc 8, wired in inc 9. 'Wiring/docs' -> inc 9 (registration/citations, and the tool descriptions made explicit about maxResults=UNITS, the page budget, and that the tool REQUIRES Jev with no unranked fallback — trap T17) and inc 10 (skill/README/translations, with the MEASURED cc-docs cost replacing the Apple figure). 'Index parsing' -> MOSTLY LANDED in inc 1 (structure, dedup, exclusion, counts-as-diagnostics), but ONE requirement is NOT satisfied and MUST BE FIXED IN INC 5 (see trap T14): the parser keeps only the FIRST placement of a canonical URL (live-index.ts:177) and stores ONE topic path (:182, LiveIndexPage.topic, live-index.ts:39), while the card's 'Jev pass 1' Requirement says to score every page as 'all topic paths' — so a page listed under several H2s currently loses all but one of its topic paths. DISPOSITION: INC 5 MUST FIX THIS (retain every distinct placement, choose the deepest primary topic, pass ALL topic paths to the Jev row, score the page once); it is a genuine defect against the card's own Requirements, not a requirement ambiguity. 'Jev pass 1' -> LANDED in inc 3; 'Selected-page fetching' -> LANDED in inc 4. Freshness/safety -> LANDED inc 1, re-verified at the completion review. 'Public surface' -> LANDED inc 2 (both tools defined, schemas, handlers, dispatch) and completed in inc 9 (the tools' OUTPUT becomes section-level). 'Architecture' -> LANDED inc 1-4 (source modules for orchestration, live-index parsing, bounded page fetching, explicit JevRow conversion, Zod schemas) with the section modules added in inc 5-8; the requirement 'mirror apple-docs-search' is satisfied ADDITIVELY (see RE-BASELINE-FINDING), not by a shared Apple module. Completion review MUST still add an adversarial read of fetchSelectedPages + normalization (semaphore, cancellation, one-deadline, all-or-nothing, both strips) and a bundle-freshness check on commit 69651da; findings are adjudicated by the orchestrator against its own evidence, not the worker's severity labels. Reports (verbatim): docs_dev/trdd-wxjtxcay-increment1-20261019-180638.md, docs_dev/trdd-wxjtxcay-increment2-20261019-190200.md, docs_dev/trdd-wxjtxcay-increment3-20261019_193955+0200-jev-pass1.md, docs_dev/trdd-wxjtxcay-increment4-20261019_200947+0200-selected-page-fetching.md
