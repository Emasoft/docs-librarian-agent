# Search quality advice: wide recall + Jev precision as a second route beside the unchanged classic one

Advisor (read-only), 2026-10-02. Project $CLAUDE_PROJECT_DIR, HEAD 560fe5b. Supersedes the first draft of this file (same path) after the user's reframe: "jev is extremely accurate, but it needs the result to be among those that it reviews. so probably we need to extend the fuzzy search, relaxing the matching similarity threshold"; "we can wait a little more for the results ... you don't need to care much about the jev costs"; "automatically include all pages in the same apple docs tree hierarchy level ... jev can then pin point the exact ones".

Evidence used (all read in full or measured this session): the eval reports/eval/20261001_235754+0200-jev-vs-direct.md and reports/eval/20261002_001728+0200-routes-side-by-side.md; src/tools/wwdc/wwdc-handlers.ts, src/utils/wwdc-data-source.ts, src/types/wwdc.ts, src/tools/apple-search-api.ts, src/tools/search-result-parser.ts, src/tools/search-parser.ts, src/index.ts (searchAppleDocs), src/utils/jev-select.ts, src/utils/constants.ts, src/utils/http-client.ts (getJson), src/utils/rate-limiter.ts, src/utils/url-converter.ts, src/tools/doc-fetcher.ts (fetchAppleDocJson), the three captured fixtures tests/fixtures/apple-search-*.jsonl, tests/tools/jev-wiring.test.ts, tests/tools/wwdc/wwdc-handlers.test.ts, scripts_dev/run-examples.mjs, compare-examples.mjs, readme-examples.json, README.md 79-200 and 328; a ranking prototype run on the REAL WWDC corpus (pinned v2 archive, sha256 verified, 1402 videos, 27.6 M transcript chars; code in Appendix A); six live probes of Apple's search backend and four live doc-JSON fetches (Appendix B). Confidence markers: ✓ VERIFIED (read or measured), ? INFERRED, ✗ UNCERTAIN.

## 0. Verdict

Classic stays byte-identical and selectable. The new route is "wide recall, then Jev": (a) WWDC: tokenised OR matching with prefix and typo tolerance over title/topics/code/transcript, ranked by coverage, field weights and BM25-style length normalisation, candidates cut at a raised Jev cap; (b) Apple docs: the original search plus up to 6 deterministic sub-queries, plus HIERARCHY EXPANSION (children, URL-parent siblings and relationship types of the top 5 hits, read from the doc JSON the server already fetches), merged and deduplicated by URL, then Jev with the direct #1 of the original query pinned. Measured on the real WWDC corpus the relaxed matcher puts the target at #1 for 17 of 22 probes (classic: 3) including the two zero-recall eval queries, two typo'd queries and "Vision Pro"; latency 215 ms per query after a one-off 5 s vocabulary build. Live, WKWebView's doc JSON carries load(_:) and evaluateJavaScript(_:completionHandler:) with title, abstract and URL in `references`, so the embedded-browser regression case is reachable without a fetch per child; URLComponents is NOT reachable from that query by any deterministic path and I say so rather than promise it. The wide Apple route costs 25-45 s typical, so it needs its own 120 s deadline and a backstop change; Jev at up to 1024 rows costs about $0.01 per call, which the user has ruled out as a constraint.

## 1. What is wrong today (code defects, ✓ VERIFIED)

1. `handleSearchWWDCContent` (src/tools/wwdc/wwdc-handlers.ts:140-262) matches the WHOLE lower-cased query as ONE substring per transcript line (`searchInTranscript`, line 409) and per code example (line 440). Multi-word queries whose words are not adjacent return nothing: "Observation macro" and "visionOS immersive space" → 0 videos (eval #14, #16; measured).
2. Line 223 `matches: matches.slice(0, 3)` runs BEFORE line 233 `results.sort((a, b) => b.matches.length - a.matches.length)`, so the sort key is 1, 2 or 3 and ties keep the scan order (newest year first, index order). Measured: "actors" target at #18 of 141 behind "Optimize custom machine learning operations"; "SwiftUI" top 4 are all 2026 talks with three lines each. This is also why classic's Jev candidate cut (`results.slice(0, effectiveLimit)`, line 238) is arbitrary: with `limit: 20` Jev sees 20 of 141 "actors" videos chosen by year, not by relevance.
3. The Jev `evidence` (line 244) is the FIRST matching line, not the best one.
4. The pre-filter `potentialVideos` (lines 180-186) passes every video with `hasCode` or `hasTranscript`; it filters nothing. Harmless; leave it in classic.
5. 20 videos titled "... (ASL)" duplicate the same-year talk's transcript (measured); SOTU and SOTU (ASL) took two of the five Jev slots in the eval. Classic keeps them (byte-identical); the new route drops them.
6. Apple docs recall is Apple's: the backend returned 14-28 items per probe (Appendix B), our cap `API_LIMITS.MAX_SEARCH_RESULTS` is 50, so nothing on our side truncates. The orchestrator's live run (WKWebView #1 + 15 delegate methods) and mine today (SFSafariViewController #1, 22 items, no WKWebView) differ for the same query: Apple's ranking is not stable across sessions. Any harness must compare routes within one run and treat Apple-side set drift separately (section 7).
7. search-parser.ts after 560fe5b keys flat-vs-grouped layout on `scored !== undefined` (implicit coupling) and prints "Results found: 3" next to "Selected 3 of 20" (two different "found"s). Both are small fixes in the formatter.
8. Jev cost is never printed although `JevResult` carries `requests`, `inputTokens`, `costUsd`, `costEstimated`.

## 2. The route switch (shared plumbing, done first by one worker)

- Tool argument `ranking: 'classic' | 'relevance'` on both search tools (src/schemas/search.schema.ts, src/schemas/wwdc.schemas.ts, the JSON schema in src/tools/definitions.ts, pass-through in src/tools/handlers.ts). `select` keeps its meaning on both routes. The three harness routes are then: A = classic, select off; B = classic, select on; C = relevance, select on (D = relevance, select off is the no-Jev sanity run).
- `resolveRanking(arg, env)` in new src/utils/ranking.ts: argument, else `APPLE_DOCS_MCP_RANKING`, else `RANKING_CONFIG.DEFAULT_DOCS` / `DEFAULT_WWDC` (constants, both 'classic' until section 7 says otherwise, per tool because the evidence differs). An env value outside the enum is an `AppError(INVALID_INPUT)` naming both values; no silent default.
- Classic byte-identity: the handler branches at the top (`if (ranking === 'classic') return classicSearch(...)`), the classic statements are moved, not edited, and golden-file tests (section 6) prove the bytes. 560fe5b's pinned + flat Jev output moves under relevance; the pre-560fe5b unpinned grouped output is restored under classic (table in 4.3).

## 3. WWDC wide recall (src/tools/wwdc/wwdc-rank.ts, new, pure; wwdc-handlers.ts gets the branch)

### 3.1 Relaxed matching

```
fold(s)     = s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()      diacritics: "Métal" = "metal"
tokens(q)   = fold(q).split(/[^a-z0-9@#+]+/).filter(t => t && !STOP.has(t)), deduplicated
STOP        = a an the and or of to in on for with how what is are be my your using use into from at by about i do make
term regex  = (?<![a-z0-9])(exact|typo1|typo2)[a-z0-9]{0,3}(?![a-z0-9])  (the {0,3} suffix only for terms >= 4 chars)
typos       = corpus vocabulary words (tokens >= 4 chars from titles, transcripts, code; 50 050 words, built once per
              data dir in 5.0 s and cached at module level) with the same first letter at Damerau-Levenshtein distance 1,
              only for terms >= 5 chars
phrase      = fold(query) as one token-bounded regex (today's literal match, kept as a bonus)
no tokens   = (non-Latin query) use the phrase as the single term, so recall never drops below classic
matching    = OR: a video is a candidate when ANY term matches any field
```

Why these and not `\b` or a stemmer: `\b` treats `@` and `+` as boundaries, so `@observable` would match the bare word and `c++` would not match at all; the `[a-z0-9]{0,3}` suffix is the whole "light stemming" (actor→actors, macro→macros, vision→visionos, test→tests/testing) with no dictionary, bounded so "data" does not swallow "database" twice over (it does match "datas"; acceptable). The vocabulary gives real typo tolerance without a fuzzy regex over 27 MB. Compound README terms stay intact: "async/await" → `async`, `await` (plus the phrase bonus); "SwiftUI" one token; "Core Data" → `core`, `data` with the phrase bonus making "What's new in Core Data" #1.

### 3.2 Ranking without Jev (select off must still be sensible)

Per video and term: tf in title, topics, code, transcript. `idf = ln(1 + (N - df + 0.5)/(df + 0.5))` from the same scan; `sat(x,k) = x(k+1)/(x+k)`; transcript term = BM25 with k1 1.2, b 0.75 over transcript length (avg 19.7 k chars; keynotes 55-100 k, so they need proportionally more mentions, which is what demotes them without a blacklist); `score = (6·title·titleCov/n + 2·topics·topicCov/n + 1.5·code + transcript) × phraseBonus(1.5 title, 1.2 body) × (covered/n)²`; ties → newer year, then id. The squared coverage makes all-terms videos dominate and partial matches fill the tail of the pool, which is exactly the order Jev should see. Exact code: Appendix A.

Measured on the real corpus (rank of the target under relaxed matching / pool size / videos matching ALL terms; classic rank from the same script):

| query | target | classic | relaxed |
|---|---|---|---|
| Swift concurrency | Embracing Swift concurrency | 3 | 1 / 801 (80) |
| Swift concurency (typo) | same | - | 1 / 801 (80) |
| actors | Protect mutable state with Swift actors | 18 | 1 / 74 |
| actor isolation | same or Eliminate data races | - | 1 / 106 (20) |
| SwiftData | Meet SwiftData (What's new in SwiftData is #1) | 10 | 4 / 26 |
| Observation macro | Discover Observation in SwiftUI | none | 2 / 144 (15) |
| Observtion macro (typo) | same | none | 2 / 144 (15) |
| Live Activities | Live Activities essentials | 1 | 1 / 570 (77) |
| visionOS immersive space | an "immersive" talk | none | 1 / 683 (52) |
| Vision Pro | a visionOS talk ("Set the scene with SwiftUI in visionOS") | none by title | 1 / 400 (117) |
| App Intents | Get to know / Dive into App Intents | 13 | 3 / 1275 (215) |
| TipKit | Make features discoverable with TipKit | 1 | 1 / 3 |
| AsyncStream | Meet AsyncSequence | 3 | 2 / 7 |
| Swift Testing | Meet Swift Testing | 5 | 3 / 938 (184) |
| SwiftUI, machine learning, async/await, accessibility, Core Data (README) | title match | 4, 4, 2, 4, 2 | 1, 1, 1, 1, 1 |
| @Observable | Discover Observation | 10 | 1 / 23 |
| Métal shaders (diacritic) | a Metal shader talk | - | 1 / 297 (107) |

Keynotes: "Platforms State of the Union" falls from #2/#3 to #18 for "Live Activities", #6/#7 to #30 for "App Intents"; "What's new in Swift" stays #4-#5 for "Swift Testing" (it does introduce it) and #7 for "actors". No blacklist.

Latency: 215 ms per query after the vocabulary build (classic 72-88 ms; the strict all-terms variant of the first draft 61-76 ms). The 127 ms JSON load per call is shared and unchanged. Build the vocabulary on first use of the relevance route (one 5 s hit, logged) or in src/utils/cache-warmer.ts alongside the existing warm-up; the data is version-pinned (WWDC_DATA.VERSION), so a module-level cache keyed by data dir never goes stale.

### 3.3 Candidates for Jev and the output

- Candidates = the relevance order, cut at `JEV_CONFIG.MAX_CANDIDATES`. Raise it from 256 to 1024 and replace the one-wave `Promise.all` in `selectWithJev` with a 16-concurrent semaphore over the batches (the ponytail comment at that line names exactly this upgrade). Measured pools: most all-terms sets are under 256 (80, 74, 26, 15, 77, 52, 215, 184, 190, 180), but single-term pools are 400-1275 and the user wants Jev to see them. Cost at 1024 rows: 64 batches of 16, about 1 k tokens per batch, under $0.01 per call at the jgrep default price; latency about 4 waves ≈ 4-8 s. With `limit` set, it is the recall width as today.
- Evidence row for Jev: the transcript line with the most distinct terms (ties: earliest), then up to two more; code evidence as today. Changing the evidence changes the Jev cache key for those rows: one cold run after deploy.
- select off: top `limit` of the relevance order; each result line keeps "N matches" and adds "matches 2 of 3 terms" when partial; one header line when the all-terms set is empty: `No video contains every term; results match some of: observation, macro.`
- ASL twins dropped (title `/\(ASL\)$/`); `get_wwdc_video` still serves them.

## 4. Apple docs wide recall (src/index.ts searchAppleDocs, new src/tools/search-expand.ts, search-parser.ts)

### 4.1 Query expansion (deterministic, no model)

From the query: identifiers = whitespace tokens containing an inner capital, a digit, `(`, `:`, `.` or `@` (each alone, max 3); content words = the rest minus stop/filler words (`a an the and or of to in on for with how what is are be my your using use into from at by about all apple docs documentation show me find get do automatically ios macos app apps api apis`); sub-queries, in order, deduplicated, never equal to the original, max 6: identifiers; the content words joined ("embedded browser google search"); adjacent content-word bigrams ("embedded browser", "browser google", "google search"). Live measurement (Appendix B): the original long query → SFSafariViewController #1 (22 items, 8.0 s); "embedded browser" → WKWebView #1, WebView, WKWebViewConfiguration, 15 delegate methods (28 items, 20.5 s); "web view javascript" → evaluateJavaScript at #2/#3; "browser" and "google search" → noise only (18 and 14 items, 7.5 s, 8.2 s). Noise sub-queries cost one request and a few Jev rows each; Jev scores them low. That is the intended division of labour.

All sub-queries go through `fetchAppleDocsSearch` unchanged (httpClient queue, 5 concurrent slots, 100 requests/minute limiter, 60 s per-request deadline, 10-minute searchCache). Start the original and the sub-queries together; with 7 requests and 5 slots that is two rounds of 6-25 s.

### 4.2 Hierarchy expansion (the user's idea, ✓ VERIFIED live)

For the top K = 5 hits of the merged list (the pinned direct #1 of the ORIGINAL query always included; prefer depth-2 types/protocols over members, then articles are skipped because they have no children), fetch the page JSON via `convertToJsonApiUrl(url)` + `httpClient.getJson` (the path get_related_apis and resolve_references_batch use; cache the parsed JSON in `apiCache` under the plain JSON URL so `fetchAppleDocJson`'s enhanced-key cache is not bypassed twice) and add, deduplicated by URL:

- (a) children: every identifier in `topicSections[].identifiers`, resolved through `references[id]` → `{ title, url (prefix https://developer.apple.com), abstract[].text joined, kind, role }`. No fetch per child. Live: WKWebView 24 sections, 95 identifiers, 95/95 resolvable, 19 without abstract (summary omitted); includes `load(_:)` (two overloads), `reload(_:)`, `evaluateJavaScript(_:completionHandler:)`, `evaluateJavaScript(_:in:in:completionHandler:)`, `evaluateJavaScript(_:in:contentWorld:)`. UITableViewDelegate 14 sections, 56/56, all with abstracts, includes `tableView(_:didSelectRowAt:)`, `tableView(_:heightForRowAt:)`. UITableView 106/106. Page sizes 124-206 KB, 0.5-0.7 s each.
- (b) siblings: children of the URL parent (`/documentation/webkit/wkwebview/load(_:)` → `/documentation/webkit/wkwebview`; for a depth-2 type the parent is the framework page). Live: the WebKit framework page lists 10 collection groups, not classes; the class siblings sit one level down in "WebKit for AppKit and UIKit". Rule: when the URL parent's `metadata.role` is `collection` (framework), expand the collectionGroup child whose own `topicSections` contain the hit's URL, else stop (one extra fetch, cached). For a member hit the URL parent IS the class, which is the "methods of the same class" case the user described.
- (c) relationship types: `relationshipsSections` of type `inheritedBy`, `conformingTypes`, `inheritsFrom` resolved the same way (subclasses of a big class, protocol adopters). Live: UITableViewDelegate conformingTypes(1), WKWebView inheritsFrom(2) + conformsTo(41, skip conformsTo: Equatable/Hashable noise).

Row shape for Jev is the existing `JevRow` (`title`, `summary` = abstract, `url`, `topics`). For an expanded row set `topics` to the path that locates it: `WebKit > WKWebView > Executing JavaScript` (framework, parent page title, the `topicSections[].title` the identifier came from; `WebKit > WKWebView > inheritedBy` for relationship rows). The section title is Apple's own grouping of the member and a strong relevance signal for the match statement, and it costs nothing: it is in the same JSON. Type mapping reuses `KIND_TO_TYPE` (role `collectionGroup` → guide). The orchestrator's independent live check (2026-10-02) agrees on every count above and adds that UITableViewDelegate's children include the articles "Handling row selection in a table view" and "Adding context menus in your app". Query expansion and hierarchy expansion are complementary, not alternatives: SFSafariViewController and URLComponents are not WKWebView children, so they can only come from the search side. Candidate order before the cap: original-query hits, sub-query hits, children of the pinned #1, children of the other expanded hits, siblings, relationship types; the cap (1024) removes the least related first. Estimated pool for the embedded-browser query: 22 + ~60 + 95 + ~250 ≈ 430 rows, 27 batches, about $0.004.

What this reaches and what it does not: SFSafariViewController (original query, today), WKWebView (sub-query "embedded browser"), load(_:) and evaluateJavaScript (children of WKWebView), SFSafariViewController.Configuration and WKWebViewConfiguration (children/siblings). URLComponents: no path. Nothing in the query names URLs, queries or Foundation; "google search" returns Safari release notes. The honest regression set for this query is {SFSafariViewController, WKWebView, load(_:), evaluateJavaScript}; URLComponents stays a caller-decomposition case (the skill already says to split by API).

### 4.3 Selection, pinning, list intent

| route | select off | select on |
|---|---|---|
| classic | Apple order, grouped by type (today, byte-identical) | `jev.selected` unpinned, grouped by type, "No strong match" = single best (pre-560fe5b) |
| relevance | pinned original #1, then types/articles/samples, then members grouped "Members of <Parent> (N)" (URL depth ≥ 3 and kind symbol; parent name = hierarchy[-2]); nothing dropped, no expansion fetches (select off is the cheap route) | expansion + hierarchy (4.1, 4.2) → `pinDirectTop` (560fe5b) over the merged pool, flat score order, each row labelled with its origin (search / member of X / sibling of X) |

- `maxResults` cap: raise `JEV_CONFIG.MAX_RESULTS` from 5 to 20, default stays 5. Cost is not a constraint; `pickTop`'s relative cutoff (0.5 × best) and gap stop (0.25) still trim real noise.
- List intent ("Show me UITableView delegate methods", "NSPersistentContainer members", the side-by-side's four A-better cases): do NOT detect it server-side. The caller is the model that formed the intent; a keyword list (`methods|members|all|list|delegate|properties`) is brittle and untestable against a title-rank metric. Instead: (1) the hierarchy expansion puts every member of the pinned type in the pool, so Jev can return them; (2) the skill (skills/apple-docs-search/SKILL.md, references/tools.md) says: "for a list of members/methods/subclasses pass maxResults: 20, or select: false"; (3) the relevance output prints, after the selected rows, `Pool: 430 candidates (95 members of WKWebView, 56 members of ...); raise maxResults or use select: false to see more` so nothing is hidden silently.
- `maxResults: 1` under relevance: Jev is not called (only the pinned #1 can be returned); `resolveSelect` still runs (select: true still requires Jev enabled); header `Selected 1 of N (top search result pinned; Jev not called because maxResults is 1)`; cost line `Jev: not called`. Under classic, `maxResults: 1` still calls Jev (it returns the best, not #1).
- `noStrongMatch` under relevance: pinned #1 plus Jev's best (one entry when they coincide). Banner: `> **No strong match:** no result scored above 0.30; the best score is 0.22. The first entry is the top search result (pinned); the second is Jev's best guess. Treat both as weak guesses.` README line 328 becomes: "If no result scores above the relevance threshold, `search_wwdc_content` returns the single best video with a 'No strong match' warning; `search_apple_docs` on the relevance route returns the pinned top search result plus Jev's best guess (one entry when they coincide), on the classic route the single best result." skills/apple-docs-search/SKILL.md line 54 and references/tools.md line 45 ("return only the best 1-5 results") get the same correction plus the list-intent guidance and the 1-20 range.

### 4.4 Budgets, deadlines, rate limits

- Per tool call on the relevance+select route: original + ≤ 6 sub-queries (7 search requests, 6-25 s each, 5 slots → 2 rounds, 15-45 s), ≤ 5 + ≤ 5 + ≤ 5 doc JSON fetches (hits, URL parents, collectionGroup hops; 0.2-0.7 s each, concurrent within the same 5 slots, ~2-3 s), Jev ≤ 64 batches at 16 concurrent (~4-8 s). Typical 25-45 s, worst about 60 s. At most 22 Apple requests per call against the 100/minute limiter: three such calls in one minute still fit; a fourth queues inside httpClient rather than bursting, which is the pacing the user asked for.
- New `WIDE_RECALL_CONFIG = { DEADLINE_MS: 120_000, MAX_SUBQUERIES: 6, EXPAND_TOP_K: 5, MAX_CANDIDATES: 1024 }`. One `AbortController` for the whole call, aborted at the deadline; past it the call FAILS with `Jev selection failed: wide-recall deadline (120 s) exceeded after N of M requests` (fail fast, as the user asked), never a partial list presented as complete. The ORIGINAL query's failure is fatal as today. A sub-query or expansion fetch that fails BEFORE the deadline (HTTP error after httpClient's retries) is not fatal: it is dropped and NAMED in the output (`Expansion incomplete: "google search" failed (HTTP 503)`), a disclosed degradation rather than a silent fallback. If the user prefers strict fail-fast there too, it is one flag; I recommend disclosure because 7-22 requests multiply the failure odds and the pool is still wider than classic's.
- `REQUEST_CONFIG.TIMEOUT` (60 s) stays per request. `STDIN_EOF_BACKSTOP_MS` is `TIMEOUT × 2` = 120 s today and its comment says a tool issuing several sequential requests can outlive it (src/index.ts:104-115); this route does. Set `STDIN_EOF_BACKSTOP_MS = WIDE_RECALL_CONFIG.DEADLINE_MS + REQUEST_CONFIG.TIMEOUT` (180 s) and update the comment and tests/stdio-shutdown.test.ts; the backstop only arms after the client disconnects, so the change costs nothing in normal operation.
- ✗ UNCERTAIN: the MCP client's own tool-call timeout. Claude Code has one (configurable through an MCP timeout environment variable; I did not verify the default this session). The tool description must state "relevance route with select: up to about 2 minutes", and the harness should record whether any call is cut by the client; if it is, DEADLINE_MS drops to fit.

## 5. Jev output: weak-match label and cost (src/utils/jev-select.ts, both formatters)

- `JEV_CONFIG.WEAK_MATCH = 0.5`; `JevResult.weakMatch = !noStrongMatch && best < 0.5`. From the eval: Apple noise scored 0.28-0.41, the lowest kept target 0.55 (UserDefaults), so 0.5 sits in the gap; in WWDC the only query whose BEST score was under 0.5 was "AsyncStream" (0.48), where no dedicated talk exists. The skill already tells the model "under about 0.5, decompose"; the code should say it. Banner: `> **Weak match:** the best score is 0.48 (below 0.50). These results are related to the query, not a confident answer; try shorter identifier-level queries.` It labels, never trims. `NO_STRONG_MATCH = 0.3` unchanged.
- `formatJevUsage(jev)` printed after the "Selected N of M" line in both tools: `Jev: 27 requests, 29 410 input tokens, $0.0041 (estimated)`; `Jev: 0 requests (all scores cached)`; `Jev: not called`. Text content only; the harness parses text.
- search-parser "Results found: N" → `Results found: 430 candidates (5 selected)` when `scored` is set.

## 6. Tests (real fixtures and real data; the failing queries as regressions)

WWDC, pure function (`tests/tools/wwdc/wwdc-rank.test.ts`, in-memory corpus): tokens ("async/await", "Core Data", "SwiftUI", "@Observable", stop words, diacritics, dedupe, non-Latin fallback); prefix matching (actor→actors, vision→visionos) and its 3-char bound; typo expansion only for ≥ 5 chars and only at distance 1 (`concurency`→`concurrency`, `observtion`→`observation`, not `data`→`date`); OR recall for "Observation macro" and "visionOS immersive space" on a corpus where the words are on different lines (classic returns 0 on the same corpus: the regression pair); coverage ordering (two-term video above one-term); title weight above transcript tf; length normalisation; phrase bonus; ASL twin dropped under relevance, kept under classic; determinism and tie order; classic golden (`ranking: 'classic'` on the existing mock corpus equals a committed golden file generated from the pre-change commit).

WWDC, real data (`tests/tools/wwdc/wwdc-rank.real-data.test.ts`, skipped with a printed reason when `APPLE_DOCS_MCP_WWDC_DATA_DIR` is unset; CI installs the pinned archive): "Observation macro" → Discover Observation in SwiftUI in the top 3; "visionOS immersive space" → an "immersive" title #1; "Vision Pro" → a visionOS title in the top 3 (the side-by-side's empty result in both routes, now a recall case); "Swift concurrency" → Embracing #1; "Swift concurency" → same #1; "actors" → Protect mutable state in the top 3; "async/await" → Meet async/await #1; no "(ASL)" title; vocabulary build under 10 s; query under 500 ms.

Apple docs (`tests/tools/search-expand.test.ts`, `tests/tools/search-order.test.ts`, jev-wiring additions; the REAL jsonl fixtures through the fetch seam, plus two new captured fixtures `apple-docjson-wkwebview.json` and `apple-docjson-uitableviewdelegate.json` saved from the live probes): sub-query derivation for the embedded-browser query equals exactly `["embedded browser google search", "embedded browser", "browser google", "google search"]` and for "WKWebView load" equals `["WKWebView", "load"]`; children rows from the WKWebView JSON include `load(_:)` and `evaluateJavaScript(_:completionHandler:)` with abstracts and absolute URLs, 95 rows, no duplicate URL; UITableViewDelegate rows include `tableView(_:didSelectRowAt:)`; the URL-parent rule picks `/documentation/webkit/wkwebview` for a member and the framework page for a type; `conformsTo` skipped, `inheritedBy`/`conformingTypes` kept; merge dedupes by URL keeping first origin; pool order (original hits, sub-query hits, children of #1, ...) and the 1024 cap; relevance select-off order on the navigationstack fixture (NavigationStack pinned, NavigationPath, the article, then "Members of NavigationStack (4)", "Members of NavigationPath (10)", "Members of ToolbarRole (1)", "Members of View (1)"; 20 in, 20 out); uicornercurve fixture 21 in, 21 out; classic golden for `formatSearchResults` on the navigationstack fixture; classic + select on → unpinned grouped; relevance + select on → pinned flat with origin labels; `maxResults: 1` → no Jev request and the "Jev not called" line; noStrongMatch banner text of 4.3; weak-match banner at best 0.45, none at 0.55; cost line from the fake's `usage`/`cost`; `APPLE_DOCS_MCP_RANKING=bogus` → tool error; deadline: a fetch mock that never resolves for one sub-query → the call fails with the deadline message at 120 s (fake timers), while a sub-query that rejects with HTTP 503 → the call succeeds and prints `Expansion incomplete`.

jev-select (`tests/utils/jev-select.test.ts`): 1024 rows → 64 batches with at most 16 in flight at any time (count concurrent fakes), results identical to the sequential order; `weakMatch` and `formatJevUsage` strings.

## 7. The comparison harness and the default decision

- scripts_dev/run-examples.mjs: add `--route A|B|C|D` → args `{ranking:'classic'}`, `{ranking:'classic', select:true, maxResults:5}`, `{ranking:'relevance', select:true, maxResults:5}`, `{ranking:'relevance'}`; write `<out>/<route>/`; the `items()` parser already reads the member-group blocks (they stay `### n. Title ... **URL:**`). Run the routes for one example back-to-back so the Apple search is a 10-minute cache hit for B/C/D after A, and the comparison measures our ordering and recall, not Apple drift; record the URL set per route and let compare-examples.mjs print "set differs" when the original-query set changed between a stored baseline and a re-run.
- scripts_dev/readme-examples.json: add the 20 eval queries (`source: "eval"`) with the eval's targets as `expect`, plus the regression queries: embedded-browser query with expect `["SFSafariViewController", "WKWebView", "load(_:)", "evaluateJavaScript"]` (URLComponents deliberately NOT expected, section 4.2), "Observation macro" → "Discover Observation", "visionOS immersive space" → "immersive", "Vision Pro" → "visionOS", "Swift concurency" → "Embracing Swift concurrency".
- compare-examples.mjs prints per example the expect rank under A, B, C (and D) and the verdict per pair; the per-tool default flips to relevance only when C has zero WORSE against A over README + eval + regression entries. From the prototype WWDC qualifies now (0 worse on 22 probes); Apple is unknown until the run. Keep baselines under scripts_dev/baseline/<date>/ and the multi-route run under reports/eval/<timestamp>-routes/.

## 8. What I would NOT do, and why

- Hide or collapse members (user constraint; also forces a second call). The relevance route groups, labels and counts; it never drops.
- Detect "list intent" server-side (section 4.3): the caller knows its intent; a keyword list is brittle and cannot be measured by title rank.
- A keynote/overview blacklist (length normalisation does it, measured; a list hides "What's new in Swift" where it is the right answer).
- A stemmer, synonym table or alias map: the measured prefix + typo rules close the gap; tables rot.
- Platform filtering: the `availability` string is in every search item (no per-page fetch needed), but it is a new parameter, not a fix; record the field on `SearchResult` now (one line) so it is a follow-up.
- A third hierarchy hop or framework-wide crawls for URLComponents-type cases: unbounded fetches for a case the caller solves with one decomposed query.
- Changing `MAX_SEARCH_RESULTS` (not the limiter), caching parsed WWDC JSON (127 ms), a persistent inverted index (215 ms per query is fine), a recency boost (no measurement supports one; newer-year tie-break is enough), server-side LLM query decomposition (the calling model does it with the skill).

## 9. Work split (one writer per file set) and order

1. Worker C first (plumbing): src/utils/constants.ts (`RANKING_CONFIG`, `WIDE_RECALL_CONFIG`, `JEV_CONFIG.WEAK_MATCH`, `MAX_RESULTS` 20, `MAX_CANDIDATES` 1024, `STDIN_EOF_BACKSTOP_MS`), src/utils/ranking.ts, src/utils/jev-select.ts (semaphore, `weakMatch`, `formatJevUsage`), both schemas, src/tools/definitions.ts, src/tools/handlers.ts, tests/utils/jev-select.test.ts, tests/stdio-shutdown.test.ts. Check: `npx tsc --noEmit && npx eslint . --quiet && npx jest tests/utils tests/stdio-shutdown.test.ts`.
2. Then in parallel: Worker A (WWDC): wwdc-rank.ts, wwdc-handlers.ts, the three WWDC test files and golden; Worker B (Apple): search-expand.ts (sub-queries + hierarchy rows), search-order.ts, search-result-parser.ts (keep hierarchy/availability, parentPath), search-parser.ts (explicit layout, groups, banners, cost, pool line), src/index.ts searchAppleDocs (route, deadline controller, pin, maxResults 1), the Apple test files, the two doc-JSON fixtures and golden; Worker D (no src): run-examples.mjs, compare-examples.mjs, readme-examples.json, README.md, the two skill files, then runs the four routes after `npm run build` (tests/bundle-freshness.test.ts fails otherwise).
3. Orchestrator: one commit per step with the TRDD id, bundle rebuilt in the same commit as its source, default flip only on the harness verdict.

## 10. Risks

- Classic byte-identity depends on moving, not editing, the classic code; write the golden files from the pre-change commit before touching anything.
- The wide Apple route is 25-45 s per call; a client timeout shorter than that turns every relevance+select call into an error (section 4.4, ✗ UNCERTAIN), so the harness must record client-side cuts before the default can flip.
- Apple's ranking drifts between sessions (section 1.6): a baseline recorded yesterday is not a regression oracle for Apple's own set; compare routes within one run.
- Hierarchy expansion of a wrong pinned #1 adds ~100 wrong-class members to the pool; Jev scores them low, but cost and latency are spent. Bounded by K = 5 and the 1024 cap.
- 20 "(ASL)" twins dropped only in relevance; a user asking explicitly for the ASL version uses get_wwdc_video or classic.
- Changing Jev evidence rows and candidate pools invalidates `jevScoreCache` entries: one cold run; the new cost line makes it visible.

## Appendix A: the measured relaxed matcher (prototype v4, run on the real corpus; port as src/tools/wwdc/wwdc-rank.ts)

```js
const STOP = new Set('a an the and or of to in on for with how what is are be my your using use into from at by about i do make'.split(' '));
const fold = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const tokens = s => fold(s).split(/[^a-z0-9@#+]+/).filter(t => t && !STOP.has(t));
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const count = (text, re) => { let n = 0; re.lastIndex = 0; while (re.exec(text)) n++; return n; };
const W = { title: 6, topics: 2, code: 1.5, transcript: 1 }, K1 = 1.2, B = 0.75;
const sat = (x, k = K1) => x ? (x * (k + 1)) / (x + k) : 0;

// once per data dir: folded fields + vocabulary (50 050 words, 5.0 s on the 1402-video corpus)
const docs = videos.filter(v => !/\(ASL\)$/.test(v.title)).map(v => ({ v, title: fold(v.title), topics: fold((v.topics ?? []).join(' ')),
  code: fold((v.codeExamples ?? []).map(e => e.code).join('\n')), tr: fold(v.transcript?.fullText ?? '') }));
const vocab = new Set();
for (const d of docs) for (const t of (d.title + ' ' + d.tr + ' ' + d.code).split(/[^a-z0-9@#+]+/)) if (t.length >= 4) vocab.add(t);

function dl1(a, b) { // Damerau-Levenshtein distance <= 1
  if (a === b) return true;
  const la = a.length, lb = b.length;
  if (Math.abs(la - lb) > 1) return false;
  let i = 0; while (i < la && i < lb && a[i] === b[i]) i++;
  if (la === lb) return a.slice(i + 1) === b.slice(i + 1) || (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
  return la > lb ? a.slice(i + 1) === b.slice(i) : b.slice(i + 1) === a.slice(i);
}
function expand(term) {
  const alts = [term];
  if (term.length >= 5) for (const w of vocab) if (w[0] === term[0] && w !== term && dl1(term, w)) alts.push(w);
  return alts;
}
function rank(query) {
  const terms = [...new Set(tokens(query))];
  const phrase = fold(query).trim();
  const phraseRe = new RegExp(`(?<![a-z0-9])${esc(phrase)}(?![a-z0-9])`);
  const n = terms.length || 1;
  const regs = (terms.length ? terms : [phrase]).map(t =>
    new RegExp(`(?<![a-z0-9])(${expand(t).map(esc).join('|')})${t.length >= 4 ? '[a-z0-9]{0,3}' : ''}(?![a-z0-9])`, 'g'));
  const avgLen = docs.reduce((a, d) => a + d.tr.length, 0) / docs.length;
  const df = regs.map(() => 0);
  const tfs = docs.map(d => regs.map((re, i) => {
    const tf = { title: count(d.title, re), topics: count(d.topics, re), code: count(d.code, re), transcript: count(d.tr, re) };
    if (tf.title || tf.topics || tf.code || tf.transcript) df[i]++;
    return tf;
  }));
  const N = docs.length, idf = df.map(f => Math.log(1 + (N - f + 0.5) / (f + 0.5)));
  const out = [];
  docs.forEach((d, di) => {
    let covered = 0, titleCov = 0, topicCov = 0, title = 0, topics = 0, body = 0;
    const lenNorm = K1 * (1 - B + B * d.tr.length / avgLen);
    tfs[di].forEach((tf, i) => {
      if (!(tf.title + tf.topics + tf.code + tf.transcript)) return;
      covered++; if (tf.title) titleCov++; if (tf.topics) topicCov++;
      title += idf[i] * sat(tf.title, 0.5); topics += idf[i] * sat(tf.topics, 0.5);
      body += idf[i] * (W.code * sat(tf.code) + W.transcript * ((tf.transcript * (K1 + 1)) / (tf.transcript + lenNorm)));
    });
    if (!covered) return;
    let score = W.title * title * (titleCov / n) + W.topics * topics * (topicCov / n) + body;
    if (phraseRe.test(d.title)) score *= 1.5; else if (phraseRe.test(d.tr) || phraseRe.test(d.code)) score *= 1.2;
    out.push({ video: d.v, score: score * (covered / n) ** 2, covered, partial: covered < n });
  });
  return out.sort((a, b) => b.score - a.score || (b.video.year - a.video.year) || a.video.id.localeCompare(b.video.id));
}
```

## Appendix B: live probes (read-only, paced 1.2-1.5 s, 2026-10-02 00:20-00:35 +0200)

Search backend (`POST https://devintserv.msc.sbz.apple.com/api/v1/query`, the same body apple-search-api.ts sends):

| query | items | ms | top of list |
|---|---|---|---|
| all apple docs on using the embedded browser to do a google search automatically for iOS | 22 | 7985 | SFSafariViewController, ASWebAuthenticationSession, UIWebView, allowsLinkPreview, SFSafariViewController.Configuration, ... (no WKWebView) |
| embedded browser | 28 | 20482 | WKWebView, WebView (struct), two Embedded Browser Engine entitlements, 2 articles, WKWebViewConfiguration, UIWebView, WebView (class), ..., 15 webView(_:...) delegate methods |
| browser | 18 | 7488 | BrowserEngineKit, BrowserKit, BrowserEngineCore, a sample, App Intents "browser" members (noise for this intent) |
| google search | 14 | 8158 | UIReturnKeyType.google, five Safari Technology Preview release notes, ... (noise) |
| web view javascript | 18 | 7704 | WKWebView, evaluateJavaScript(_:completionHandler:), evaluateJavaScript(_:in:contentWorld:), WKScriptMessageHandler, ... |
| URL query items | 20 | 6315 | URLQueryItem, name, value, init(name:value:), URLComponents.queryItems, ... |

Doc JSON (`GET https://developer.apple.com/tutorials/data/documentation/<path>.json`):

| page | KB | ms | topicSections | identifiers resolvable in references | notes |
|---|---|---|---|---|---|
| webkit/wkwebview | 204 | 706 | 24 | 95 / 95 (19 without abstract) | load(_:) x2, reload(_:), evaluateJavaScript x3 present; hierarchy.paths → WebKit; inheritsFrom(2), conformsTo(41) |
| uikit/uitableviewdelegate | 124 | 488 | 14 | 56 / 56 | tableView(_:didSelectRowAt:), tableView(_:heightForRowAt:) present; conformingTypes(1) |
| webkit (framework) | 11 | 194 | 4 | 10 / 10 | children are collection groups ("WebKit for AppKit and UIKit", ...), not classes |
| uikit/uitableview | 206 | 497 | 27 | 106 / 106 | inheritsFrom(1), conformsTo(34) |

Each reference row carries `title`, `url` (site-relative), `kind`, `role`, `type: 'topic'`, `abstract[]` (text runs) and `fragments[]` (declaration tokens), which is everything a `JevRow` needs.
