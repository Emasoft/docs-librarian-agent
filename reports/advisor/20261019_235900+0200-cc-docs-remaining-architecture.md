# Architectural advice — remaining work on TRDD-WXJTXCAY (cc-docs)

Date: 2026-10-19
Role: read-only architectural advisor
Repo: $CLAUDE_PROJECT_DIR @ main
Card: design/tasks/TRDD-20261018_233704+0200-WXJTXCAY-add-cc-docs-search-from-the-live-claude-code-documentation-i.md

## 0. Verdict on the orchestrator's finding

**CONFIRMED, with two refinements.** The orchestrator's central claim is correct and I verified it
independently against the code, not from the card's own prose.

Verified facts:

- `src/tools/cc-docs/cc-docs-handlers.ts:24` `handleSearchClaudeCodeDocs(query, maxPages, maxResults)`
  builds its output from `fetched` (selected pages) and at line 51 emits
  `lines.push(\`## ${page.page.title} (score ...)`, '', \`Source: ${page.page.url}\`, '', page.text, '')`
  — i.e. the **whole fetched page text verbatim**. There is no section slicing anywhere in the path.
- `src/tools/cc-docs/cc-docs-handlers.ts:64` `handleGetClaudeCodeDocContent(url, _sectionId?)` — the
  parameter is literally named `_sectionId` and is never referenced in the body; line 66 is
  `return page.text;`. The `sectionId` is accepted by the schema
  (`src/schemas/cc-docs.schema.ts:22`, `src/tools/definitions.ts:742`) and dropped at the handler.
- `grep -rn "sectionId" src/ tests/` returns only schema/definition/handler-signature plumbing plus
  the schema description "Reserved for later increments" (`src/tools/definitions.ts:745`). No
  implementation, no test asserting a slice.
- Inside `src/tools/cc-docs/` the words "section", "chunk" and "window" occur **only in
  "not yet implemented" comments**: `cc-docs-fetch.ts:18`, `cc-docs-handlers.ts:12`,
  `cc-docs-handlers.ts:62`, `live-index.ts:16`. There is no section tree, no scoring window, no
  Jev pass 2, no parent/child assembly, and no response-byte budget anywhere in the directory.
- The Apple side has no section machinery either. `selectWithJev` is called at exactly four
  sites — `src/index.ts:285` (classic route), `src/tools/search-relevance.ts:131` (relevance
  route), `src/tools/wwdc/wwdc-handlers.ts:274` and `:359` — and every one of them is a
  **single pass over document-level rows**, immediately followed by formatting. There is no
  document→section second pass, no stable section ID, no windowing, no parent/child assembly
  anywhere in `src/`. The only heading-aware walker in the repo is `src/tools/design-docs.ts:232`
  and `:284` (cheerio over Apple Design HTML, `h2,h3,h4,h5` grouping) — unrelated code path,
  HTML not Markdown, and it produces no IDs and no Jev scoring.
- The card's own module comments state the same thing: "NO section trees, NO scoring windows,
  NO Jev pass 2, NO response assembly — later increments" (`cc-docs-handlers.ts:12`).

**Refinement 1 — the "mirror the exact Apple-docs method" clause is self-contradictory as
written.** The card's Requirements say "mirror apple-docs-search with source modules for
orchestration, live-index parsing, allowlisted bounded page fetching, **section trees/scoring
windows**, explicit JevRow conversion/types, and Zod schemas" and the "Parent and child
semantics" section says "Use the exact Apple-docs method with always-fresh, never-cached Claude
Code llms.txt indexes; treat the updated index as each search result pool, let Jev first select
URL pages, then let Jev select page sections split at maximum depth H3."

Apple-docs-search does **not** do document→section selection, so there is no "exact Apple-docs
method" for section selection to mirror. The card is really demanding a **new capability**, and
citing a non-existent precedent for it. This matters for planning: a worker told to "mirror
Apple" will look for a template that does not exist and will either re-invent the design
inconsistently or stall. The requirements themselves are detailed enough to serve as the spec;
the "mirror" clause should be read as "mirror Apple's *shape* (source modules, shared HTTP
client, shared Jev seam, shared error conversion, shared MCP wrapper) and implement the section
layer as specified in the Requirements", not as "an Apple implementation exists".

**Refinement 2 — there is one real precedent, and it is not Apple-docs.** The closest existing
implementation of the section-level pattern is **jgrep's `--rows` mode**
(`~/.claude/skills/jgrep/SKILL.md:260-271`): "judge the rows of a CSV/JSONL
file instead of code … A row too big for one request is judged in parts; a choice then takes the
best label any part gives". That is the same "split a too-big unit into windows, score the
windows, collapse back to the unit" idea the card describes — but it lives in the jgrep CLI, not
in this repo, and this repo has no dependency on it. Treat jgrep as the *design reference*, not
as code to import.

**Refinement 3 — where the orchestrator's finding is slightly too strong.** "The APPLE side has no
such machinery either" is correct about *section selection*, but Apple does have two things the
card implicitly assumes exist, and they are worth naming precisely:

1. Apple pages come from Apple's JSON API, which already exposes a **structured section tree**
   (`primaryContentSections`, `topicSections` — `src/types/content-sections.ts`,
   `src/tools/doc-fetcher.ts:95,167,215`). The card's cc-docs side must **build** the equivalent
   tree by parsing Markdown, which is strictly harder and is the single largest new code surface
   in the remaining work. This is the real asymmetry, and it is bigger than the orchestrator
   states.
2. Apple has **no** stable section ID either — `get_apple_doc_content` returns a whole page. So
   the card's "IDs and citations" requirement (deterministic `sectionId` from page identity +
   heading path + occurrence ordinal + document order) is a genuinely new public contract on both
   sides, not a mirror of anything.

**Consequence for increment 5.** The card's NEXT ACTION ("increment 5: verify end-to-end
orchestration output quality (search returns selected sections with citations;
get_claude_code_doc_content sectionId slicing)") describes verifying behaviour that does not
exist. Running it now would produce a report saying "search returns whole pages, not sections;
sectionId is ignored" — which is a valid report but not progress. The orchestrator is right that
increment 5 as written is premature. Note also that the card's STATE already records the
increment-5 worker stall and that the verification is BLOCKED, so no false "verified" claim is
pending. My recommendation is to **re-baseline the card's increment list** (see §2) rather than
run a verification that can only report absence.

---

## 1. Question 1 — which architectural option

### Option (b) — refactor Apple to share a new generic section/window module: **REJECT**

Reasons, in order of weight:

1. **It changes Apple behaviour**, which the card's own NO-GO forbids ("Do not … alter Apple
   search behavior", "Existing Apple behavior and golden outputs remain unchanged"). The golden
   fixtures (`tests/fixtures/golden/*.golden.txt`, 5 files) are byte-frozen and there is a
   bundle-freshness test (`tests/bundle-freshness.test.ts`) and a standalone-bundle test. Any
   Apple-side refactor that changes one byte of output breaks the card's own acceptance criteria.
2. **There is no shared behaviour to share.** Apple's "sections" are Apple JSON-API
   `primaryContentSections` objects (`doc-fetcher.ts:95`); cc-docs' sections are Markdown heading
   trees that must be parsed from scratch. The common denominator between them is roughly
   "a unit has a title, a body, and a parent" — a data shape, not an algorithm. A generic module
   extracted from both would be a thin interface with one implementation, i.e. an abstraction
   built for its second user before the first user exists.
3. **The Apple path is already frozen against measured baselines** (the ranking-route verdicts in
   `src/utils/constants.ts:106-111` cite measured 20-query and 41-example evaluations). Any
   refactor risks silently reordering Apple results; the golden files would not catch a
   relevance reordering that a section layer introduced.

### Option (c) — narrow cc-docs to page-level only: **REJECT as the plan; ACCEPT as a stated, priced alternative**

Option (c) contradicts the user's recorded decisions verbatim, and the card's own Requirements
demand section-level behaviour. Specifically:

- User decision 2: "then use jev as in the other skill to determine the chunks/chapters/headings
  of text more relevant to the search query" — this is a direct instruction to select *chunks*
  (headings) of text, not pages.
- User decision 1: "you must do the exact thing of the other skill" — i.e. the *shape* of the
  flow, which the card operationalises as two Jev passes.
- Card's "Parent and child semantics": "let Jev first select URL pages, then let Jev select page
  sections split at maximum depth H3" — a two-stage pipeline is written into the card.
- Acceptance criteria: "H2/H3 parsing handles intros, empty/nonempty parents, H4 retention,
  fences, indentation, raw HTML, anchors, duplicate headings, and inert MDX"; "Safe bounded
  windows cover every unit through its tail; selecting any window returns one complete unit";
  "Parent/child assembly follows the recorded semantics"; "Direct read requires current
  membership and exact stable sectionId, including duplicates".

Option (c) would leave `get_claude_code_doc_content`'s `sectionId` a permanent lie, and it would
leave the *search* tool returning whole pages — meaning the tool's own output can exceed a
usable response size and the caller must re-read every page to find the answer. The value
proposition of the cc-docs tools is precisely "return the relevant part, with a citation you can
act on". Page-level-only returns the whole page and forces the model to re-read it.

**But** option (c) is a legitimate *fallback* if the section layer proves too expensive, and its
cost is now computable, which is worth writing down so the user can rule on it:

| | Option (a) full section layer | Option (c) page-level only |
|---|---|---|
| User decision 2 (chunk selection) | satisfied | **violated** — no chunk/heading selection exists |
| `sectionId` in the schema | implemented, stable, direct-readable | **removed** from the public schema (a public-API change) or kept as a permanent no-op (a lie) |
| `search_claude_code_docs` output | whole units, ≤ response budget, with citations | whole pages, possibly over budget, no section citations |
| Direct read | whole unit by exact ID | whole page only |
| New code | ~4 modules (parse / window / pass-2+assembly / ids+citations) | 0 (the current code is already there) |
| Response-byte budget requirement | must be built | not required (pages are individually bounded at 4 MiB by `live-index.ts:29`, but a 5-page result can be ~20 MiB — **worse**, this is a real risk in (c), not just a missing feature) |
| Card's acceptance criteria | satisfiable | 4 of 9 criteria become unmeetable |

I do not recommend (c). But I note one thing in its favour that the orchestrator did not: the
response-size problem is *worse* under (c), because today's handler concatenates up to
`maxPages` (default 5) full pages with no budget — `cc-docs-handlers.ts:44-53`. So "narrow to
page-level" is not the cheap safe option it looks like.

### Option (a) — self-contained cc-docs section module: **RECOMMENDED**

Build the section layer **inside `src/tools/cc-docs/`**, on top of the existing shared seams
(`httpClient` semantics already inherited via `live-index.ts`, `selectWithJev` /
`formatJevUsage` / `JevRow` from `src/utils/jev-select.ts`, the MCP wrapper in
`src/tools/handlers.ts:380-396`, the error conversion in `src/tools/handlers.ts:402+`). Touch
nothing on the Apple path. The only shared-code changes should be:

- `src/utils/jev-select.ts` — add a **`'cc-docs-section'` Jev source** with its own match statement
  and therefore its own cache namespace, exactly as `'cc-docs'` was added for pass 1
  (`jev-select.ts:65,68-73`). The card demands it ("Give Claude Code a source-specific Jev
  statement/cache namespace"), and it is required for correctness: pass 1 and pass 2 ask
  *different questions* of the same model, and must not share cached scores. The current
  `matchStatement` text is "This Claude Code documentation **page** is what a developer looking
  for X should read" (`jev-select.ts:71-72`) — wrong for pass 2, whose unit is a section.
  A new source name is a **one-line change to an existing union type plus a branch in
  `matchStatement`** — it does not touch Apple behaviour, because Apple only ever passes
  `'docs'` and `'wwdc'`.
- `src/utils/constants.ts` — a new `CC_DOCS_CONFIG` block for the explicit limits the card
  requires (12 KiB row cap, total pass-2 payload cap, response-byte budget, max depth H3, window
  overlap). The card says "constants only for explicit deadlines/byte/window limits".
  No change to `JEV_CONFIG` or `WIDE_RECALL_CONFIG` values.

Everything else is new files under `src/tools/cc-docs/`. **Apple's byte-frozen outputs cannot
move**, because no Apple file is touched.

**One caveat on "the exact Apple-docs method" that the orchestrator should carry into the
work orders.** Apple's relevance route does wide recall (sub-queries + hierarchy expansion)
before Jev (`src/tools/search-relevance.ts:60-90`). The cc-docs card does **not** ask for that:
its "result pool" is the live index, and the card says "treat the updated index as each search
result pool" — one pool, no sub-queries, no hierarchy expansion. So "mirror Apple" is false in
one more respect: cc-docs deliberately has a *single* pool (the index) where Apple has a
*synthesised* pool. A worker that mirrors Apple's relevance route will add sub-queries and
expansion machinery the card never asked for. State this explicitly in the work orders.

**Second caveat — the "other skill" is the apple-docs-search SKILL, and the user said "use jev
as in the other skill".** Read as a whole, the user's sentence is: use the index to discover
pages, then use Jev to determine which chunks/chapters/headings are relevant. The card
translated this into a two-pass design. That translation is a reasonable reading and is the card's
own text; I support it. But note that the *jgrep* skill (the one that actually chunks at
headings and asks Jev per chunk) is the nearer mechanical analogue. The card's two-pass design is
strictly better than one-pass-per-chunk for a corpus of Markdown pages, because pass 1 bounds the
number of pages whose text is fetched at all. Keep the two-pass design.

---

## 2. Question 2 — increment decomposition for the remaining work

Design rules for the decomposition:

- **Every increment is test-first and independently committable** (the card's established
  pattern, increments 1-4: `0e6b4a4`, `a385f6e`, `812d94c`, `69651da`).
- **Every increment is Apple-neutral**: no file on the Apple path is edited except the two
  additive seams named above (`jev-select.ts` new source name, `constants.ts` new block). The
  golden tests must pass unchanged after every increment.
- **The section parser is the highest-risk piece and must land first, standalone.** A section
  tree is a pure function of `(markdown, pageUrl)`; it can be fully specified and tested with
  fixtures, with no Jev and no network. Landing it first means the riskiest correctness surface
  is proven before any orchestration complexity is added on top of it.
- **IDs and the parser are one increment, not two.** A `sectionId` that is not derivable from the
  tree cannot be tested, and the card's "IDs and citations" requirement is inseparable from
  "Retrieval units". Splitting them creates an increment where IDs must be invented and later
  changed, which would invalidate every test written in between.
- **Windowing is its own increment** because the card's hardest acceptance criterion lives there
  ("Safe bounded windows cover every unit through its tail; selecting any window returns one
  complete unit"). It is a pure function of the tree plus a size cap — testable without Jev.
- **Jev pass 2 and assembly land together**, because assembly is the consumer of pass-2 scores
  and splitting them leaves an increment whose output is meaningless.
- **The direct read lands after the tree+IDs** and before the full assembly, because it only
  needs the tree and the ID scheme. It makes the card's NEXT ACTION literally true.
- **Docs/skill/bundle land last**, as the card's "Wiring/docs" requirement demands.

Proposed increments (5 onward). The card's current increment 5 ("verify end-to-end output
quality") is **replaced** by 5a below — the orchestrator should update the card's STATE block
and NEXT ACTION rather than run a verification that can only report absence.

---

### Increment 5 — Markdown section tree + stable IDs (pure, no Jev, no network)

**Seam / new module:** `src/tools/cc-docs/section-tree.ts` (+ `src/tools/cc-docs/section-ids.ts`
if the ID derivation is kept separate; I recommend keeping it in one file initially — it is
~60 lines and splitting it creates a circular-ish dependency between tree shape and ID shape).

**Card requirements covered:** "Retrieval units" (first half), "IDs and citations" (the
derivation half), acceptance criterion 5 ("H2/H3 parsing handles intros, empty/nonempty parents,
H4 retention, fences, indentation, raw HTML, anchors, duplicate headings, and inert MDX").

**What it must implement, precisely:**

- A deterministic line scanner that tracks backtick/tilde fence state, so a `##` inside a fence is
  never a heading. The card says "scan deterministically outside backtick/tilde fences".
- Heading recognition: indented ATX H2/H3 (the live corpus indents headings under the injected
  index blockquote context), multiline **raw HTML** `<h2>`/`<h3>` (the card names it explicitly),
  and "immediately preceding explicit anchors" (`<a id="...">` / `<a name="...">` directly above
  a heading) — the anchor contributes the fragment but does not itself create a section.
- H4-H6 are **never** units; they stay inside their containing H3/H2.
- Unit shapes, exactly as the card's "Retrieval units" paragraph states:
  - a nonempty page intro (content before the first H2) is an **overview** unit;
  - an H2 with no H3 children is **one whole leaf**;
  - an H2 with H3 children contributes **only its lead** (its own text before the first H3) as a
    separate lead unit, and each H3 is a whole leaf;
  - when the H2's lead is empty, the H2 is not a unit at all and its children are **promoted**;
  - never an isolated paragraph, never an H4+ unit.
- **Deterministic `sectionId`**: derived from page identity (canonical URL), the heading path
  (e.g. `H2>Sub`), the occurrence ordinal among identical heading paths on that page, and
  document order. The card's acceptance criterion 8 explicitly calls out "**including
  duplicates**" — two `### Install` headings on one page must get different IDs, and the
  ordinal is what disambiguates them.
- Every unit carries: `id`, `kind` (overview | leaf | lead), `headingPath`, `headingText`,
  `ordinal`, `documentOrder`, `bodyText` (verbatim), `parentId` (for lead/leaf under a parent
  H2), `childIds`, `byteLength`, and the derived `anchor` (explicit source anchor if present,
  else generated — but the card says "generated fragments only when corpus-verified", so the
  default is **no fragment**, and the citation falls back to "valid page URL + visible
  breadcrumb").
- A **page-level `SectionTree`** value: `{ pageUrl, units, byId, byteLength }`, with
  `byId` giving O(1) lookup for the direct read.

**Why the ID must not be a content hash.** The card says "derive deterministic sectionId from
page identity, heading path, occurrence ordinal, and document order" — deliberately *not* from
content. That is right, and it is the answer to the classic trap: a content hash changes when
the upstream page changes, so a sectionId returned yesterday would fail today. A
path+ordinal+order ID is stable across content edits **as long as the heading structure is
unchanged** — which is the strongest stability guarantee available without pinning upstream
content. The direct read must therefore *not* verify a content hash, and the card's "Direct read
re-fetches the current index/page, requires canonical current-index membership, accepts only
exact returned sectionId" is the correct membership check.

**Test-first surface:** fixture-driven unit tests over a synthetic corpus plus real-format
fixtures (the repo already has one dated real-format fixture,
`tests/fixtures/cc-docs-index-llms-20261019.txt`; the increment should add dated real-format
**page** fixtures under `tests/fixtures/cc-docs/`). Cases: intro + H2/H3 tree; empty-lead H2
with children (promotion); nonempty-lead H2 (lead kept as its own unit, children separate);
H4/H5/H6 retained inside their H3; `##` inside a fenced block; `~~~` fences; indented ATX
headings; raw `<h2>`/`<h3>` HTML headings; a heading with an explicit preceding anchor; two
identical headings (ordinal disambiguation); an H2 whose body is only a fenced block; a page
with no headings at all (whole page = one overview unit); an empty page (must fail loudly, not
produce an empty tree — `assertNonEmptyPageText` at `page-text.ts:176` already exists for this).

**Exit criteria:** `npx tsc --noEmit` clean, `npx eslint . --quiet` clean, new tests green, the
5 Apple golden files byte-identical, full suite green.

---

### Increment 6 — safe scoring windows (pure, no Jev, no network)

**Seam / new module:** `src/tools/cc-docs/scoring-windows.ts`.

**Card requirements covered:** "Scoring windows" paragraph, acceptance criterion 6 ("Safe bounded
windows cover every unit through its tail; selecting any window returns one complete unit").

**What it must implement:**

- A unit is **indivisible as a returned value** but may be **split for scoring** only at "safe
  block boundaries outside fences, tables, and balanced MDX". Safe boundary = a blank-line
  boundary at top level, outside any fenced block, outside a Markdown table (a table run is
  contiguous lines with `|` separators), and outside a balanced MDX component.
- A conservative **12 KiB UTF-8** per-row cap, plus a **total pass-2 payload cap**; both are
  explicit constants in `CC_DOCS_CONFIG`. Preflight the cap and **fail** with the observed count
  and the cap rather than truncating (the card's "Preflight active row/payload caps and fail
  rather than truncate or pre-rank"). Note the precedent: pass 1 already does exactly this for
  candidates (`cc-docs-search.ts:78-86`, against `WIDE_RECALL_CONFIG.MAX_CANDIDATES`).
- Each window carries a **deterministic breadcrumb and window number N/M** ("repeat breadcrumbs
  and deterministic window N/M"), the unit's ID, and the window's byte range within the unit.
- **Tail coverage**: the final window must extend to the unit's last byte. A window that drops
  the unit's tail is the classic failure this requirement exists to prevent — the card says
  "cover the full unit through its tail and use only needed block overlap".
- **Overlap**: consecutive windows may overlap by one boundary block, so a block that straddles
  a split is scored in both and neither is lost.
- Every window maps to **exactly one** unit (`unitId` on the window), and the reverse mapping
  `unitId → window[]` is total.

**Test-first surface:** a synthetic unit of 40 KiB with a distinctive marker in its **last
200 bytes**; assert that at least one window contains the marker and that the union of window
ranges covers `[0, unitByteLength)` exactly (no gap, no byte past the end). Plus: a unit whose
size is an exact multiple of the cap; a unit with a 30 KiB fenced block (the fence must not be
split); a unit containing a 10 KiB table (the table must not be split); a unit containing
unbalanced MDX (must be treated as a safe boundary or retained whole — the card says balanced
only, so an unbalanced form must not cause a split *inside* it); a unit with no blank lines at
all (one window, over cap → the unit is unsplittable and must still be scorable as one oversized
row, or must fail the preflight loudly — pick one and make it explicit; **recommended**: one
oversized window, since failing the whole search over one monolithic code block is worse).

**Exit criteria:** as increment 5.

---

### Increment 7 — Jev pass 2 + parent/child assembly + response assembly (orchestration)

**Seam / new modules:** `src/tools/cc-docs/cc-docs-sections.ts` (pass 2: build Jev rows from
windows, call `selectWithJev` with `source: 'cc-docs-section'`, collapse windows→units) and
`src/tools/cc-docs/cc-docs-assembly.ts` (parent/child assembly, ordering, counts, response-byte
budget). Plus the **one additive seam** in `src/utils/jev-select.ts` (new `JevSource` member
`'cc-docs-section'` and its match statement) and the new `CC_DOCS_CONFIG` block in
`src/utils/constants.ts`.

**Card requirements covered:** "Jev pass 2 and assembly", "Response/direct read" (the search
side), acceptance criteria 6, 7, 9, 10.

**What it must implement:**

- **Pass 2 rows**: each window becomes a `JevRow` with title = breadcrumb + window title, summary
  = synopsis or parent lead, url = canonical URL + verified fragment (only when the fragment is
  source-verified), topics = the page topic path, evidence = a bounded slice of the window body.
  The card enumerates exactly these five fields; `JevRow` already has `title`, `summary`, `url`,
  `topics`, `evidence` (`jev-select.ts:16-22`).
- **Pass 2 statement**: a *new* Jev source, so pass-1 and pass-2 scores never share a cache
  entry (the cache key is `model + statement + row`, `jev-select.ts:130-131`; a different
  statement string is sufficient to separate them, but a distinct source name also keeps the
  failure messages and the usage lines legible).
- **Window→unit collapse**: "Collapse selected windows by unit using best score" — a unit is
  selected if any of its windows is selected; the unit's score is the best window score.
  "Any selected window returns that complete unit once" — the unit is returned **whole**, not
  the window.
- **maxResults applies to selected units, not windows and not contextual leads** — this is
  acceptance criterion 7 ("contextual leads consume no maxResults slot"). Careful: the
  shared `selectWithJev` applies `maxResults` and the relative-cutoff/gap-stop rules to the
  **rows** it is given (`jev-select.ts:255-276`, `pickTop`). Since pass 2's rows are windows and
  the cap must apply to units, pass 2 must therefore **not** pass `maxResults` to
  `selectWithJev` as the unit cap; it needs its own unit-level cap applied after the collapse.
  This is a real design trap (see §3) and the reason pass 2 lives in its own module rather than
  reusing the pass-1 call shape.
- **Parent/child assembly**, exactly as the card's "Parent and child semantics" states:
  - an H2 with children contributes its lead; if a child is selected, the parent lead is
    **always included** regardless of how Jev classified the lead;
  - unselected sibling H3s are **stripped**;
  - an H2 with no own text is **not added as an empty parent** (its children are promoted);
  - no empty parent is ever emitted.
- **Ordering**: pages by pass-1 score, visible parts by document order, deterministic
  source-order ties.
- **Counts and usage**: report selected vs visible counts, and report pass-1 and pass-2 usage
  **separately** (the card: "separate pass summaries/usage including weak/no-strong-match").
  The existing `formatJevUsage` (`jev-select.ts:360`) already formats one pass; two calls
  produce two lines.
- **Response-byte budget**: when the assembled response would exceed the budget, the response
  must **list the omitted unit's heading, URL, sectionId and direct-read instructions** rather
  than truncating. No such budget exists anywhere in `src/` today (grep for
  `MAX_RESPONSE|RESPONSE_BYTES|BYTE_BUDGET` → nothing), so this is new machinery; it needs an
  explicit constant.

**Test-first surface:** injected `selectWithJev` (the seam already takes `fetchImpl`, `env`,
`sleep` — `cc-docs-search.ts:65-80`); a synthetic tree with an H2 lead + two H3 children where
only one child is selected (parent lead present, other child absent); a parent with an empty lead
and one selected child (no empty parent emitted); `maxResults: 1` with two selected units and
one contextual lead (the lead must not consume the slot); two units from the same page in
reverse-score order but the page's document order preserved; a response that exceeds the budget
(omission list present, nothing truncated mid-unit).

**Exit criteria:** as increment 5, plus: Apple golden files byte-identical (the only shared
change is additive to `jev-select.ts`'s source union and `matchStatement`, which Apple never
exercises).

---

### Increment 8 — direct read by sectionId

**Seam:** `src/tools/cc-docs/cc-docs-direct-read.ts` (or extend `cc-docs-handlers.ts`).

**Card requirements covered:** "Response/direct read" (the direct-read half), "IDs and citations"
(the resolution half), acceptance criterion 8 ("Direct read requires current membership and
exact stable sectionId, including duplicates; citation fallback is valid").

**What it must implement:**

- The handler at `cc-docs-handlers.ts:64` must stop ignoring `sectionId`.
- Direct read **re-fetches the live index** and requires the URL to be a **current member** of
  that index (canonical current-index membership) — the page may have been removed upstream
  since the search.
- It re-fetches the page, rebuilds the section tree, and resolves the **exact** `sectionId`.
  "Accepts only exact returned sectionId" — no prefix matching, no heading-text lookup, no
  slug guessing. A `sectionId` that is not in the current tree is an error naming the URL and
  the ID.
- It returns the **whole unit** (never a window, never a partial).
- **Citation fallback**: when no source-verified fragment exists, the citation is the valid page
  URL plus the visible breadcrumb (the heading path), not a fabricated `#fragment`.
- The two duplicate-heading cases must work: a `sectionId` for the *second* `### Install` on a
  page resolves to the second, not the first.
- With no `sectionId`: the card's "returns a whole page or whole unit" — with no ID, the whole
  page is acceptable and is today's behaviour; keep it, but the page must then be the *whole
  page*, and (recommendation) it should still be budget-checked.

**Test-first surface:** resolved-by-exact-ID for a leaf, for a lead, for the overview, for the
second of two duplicate headings; unknown ID → error naming the ID; a URL not in the current
index → error naming the URL and saying it is not in the current index; the direct-read output
equals the unit body that the search returned for the same ID (a cross-tool consistency test —
this is the strongest single test in the card, because it catches ID drift between the two
code paths).

**Exit criteria:** as increment 5.

---

### Increment 9 — wire the search handler to the new pipeline; citations in the output

**Seam:** `src/tools/cc-docs/cc-docs-handlers.ts` (search handler only) and
`src/tools/definitions.ts` (description text: today it says "Returns matching documentation
pages with their titles, URLs, and topics", `definitions.ts:708` — it must now describe sections
and citations; and `definitions.ts:745` says sectionId is "Reserved for later increments" —
that text must go).

**Card requirements covered:** the plumbing half of "Wiring/docs", and it makes the card's
NEXT ACTION true.

**What it must implement:** the handler composes index → pass 1 → selected-page fetch →
section tree → windows → pass 2 → assembly → budgeted response, and the emitted Markdown must
carry, per returned unit: the heading path (breadcrumb), the canonical URL, the `sectionId`, and
the unit body. This is where "search returns selected sections with citations" becomes literally
true.

**Test-first surface:** an end-to-end handler test with injected index, injected page fetches and
injected Jev (the injection seams already exist: `fetchImpl` on both `fetchLiveIndex` and
`fetchClaudeCodeDocPage`, and `env`/`fetchImpl` on `selectWithJev`) asserting the exact output
shape: breadcrumb, URL, sectionId, body, and no whole-page dump.

**Exit criteria:** as increment 5. **This is the increment that satisfies the card's original
NEXT ACTION** — after it, "search returns selected sections with citations" and "get_claude_code_doc_content
sectionId slicing" are both true, and the original increment 5 (end-to-end output-quality
verification) becomes a legitimate, meaningful increment.

---

### Increment 10 — skill, README, translations, bundle, completion review

**Seam:** `skills/cc-docs-search/` (new; the card requires it: "Add skills/cc-docs-search with
tool/example references mirroring apple-docs-search quality, qualified MCP naming, search-to-read
flow, Jev/output/error/citation guidance, and exclusions"). Plus README/translations/package
descriptions, and `pnpm build` for the bundle.

**Notes:**

- The existing `skills/apple-docs-search/SKILL.md` already advertises the two cc-docs tools in
  one line ("Claude Code documentation is served separately: `search_claude_code_docs` searches
  the live Claude Code docs index …"), so the README/skill surface is not empty today, but the
  dedicated `skills/cc-docs-search/` skill required by the card does not exist.
- The card requires "Make skill-tool tests ownership-aware" — `tests/skill-tool-names.test.ts`
  exists and currently has no cc-docs references (grep → empty), so it must be extended to
  assert the new skill's tool names match the registered definitions, ownership-aware so it
  does not collide with the apple-docs-search skill.
- Bundle: generated, never hand-edited; `tests/bundle-freshness.test.ts` and
  `tests/standalone-bundle.test.ts` must pass after `pnpm build`.
- Final gates per the card: `pnpm build; pnpm test; uv run python scripts/publish.py --gate;
  uvx cpv-remote-validate plugin . --strict`, plus the live smoke (near an oversized section
  tail; direct read by returned sectionId including a duplicate heading; Resources retained).

---

### Increment 11 (optional, recommended) — `scripts_dev/` bounded corpus checker

The card's Test plan asks for "a bounded scripts_dev manual corpus checker for live anchors,
safe windows, counts, tail coverage, and representative queries; it is not a runtime
dependency". It is a dev-only script, no runtime surface, and it is the only way to check the
card's "corpus-verified" fragment claim against the **live** corpus (the card permits generated
fragments "only when corpus-verified"). It can be folded into increment 10, but a separate
increment keeps the runtime increments clean. It must not become a runtime dependency and must
not be the only place the correctness properties are checked.

---

## 3. Question 3 — highest-risk correctness traps

I rank these by (probability of shipping a bug) × (cost when it ships). A reviewer must check
each one explicitly.

### Trap 1 — `maxResults` applied to windows instead of units (and leads consuming a slot)

**Where it bites:** `src/utils/jev-select.ts:293` (`maxResults` clamp) and `:255-276` (`pickTop`:
relative cutoff at 0.5 and gap-stop at 0.25, `constants.ts:97-98`). `selectWithJev` applies
`maxResults` to the **rows it is given**. In pass 2 the rows are **windows**, so passing
`maxResults` through means: (a) the cap is applied to windows, not to units, and (b) the
relative-cutoff/gap-stop rules can drop a window of a unit whose *other* window scored higher —
i.e. a unit can be selected by window 3 while window 1 was cut, which is fine for *scoring* but
wrong if the cap counted window 1 against the unit budget. Worse, the shared `pickTop` returns
**at most `maxResults` selected rows**; if two of those rows are windows of the same unit, the
caller receives fewer *units* than `maxResults` — the user asked for 5 sections and gets 3.

**Required reviewer check:** pass 2 must call `selectWithJev` with its own cap (the number of
windows it is willing to score, which is a *payload* cap, not a result cap) and then apply the
**unit-level** `maxResults` after the window→unit collapse. The unit cap must be applied
**after** the collapse, and parent leads must be excluded from that count. Test: `maxResults: 1`,
two units in one page, one of them a contextual lead — the result must be exactly one selected
unit, plus the lead, plus the lead must not be counted.

### Trap 2 — `sectionId` instability across refetches (and the temptation to content-hash it)

**Where it bites:** the direct read (`cc-docs-handlers.ts:64`) re-fetches the page and rebuilds
the tree. If the ID is derived from anything content-derived (a body hash, a byte offset, a
line number), then any upstream edit invalidates every previously returned ID and the card's
"direct reads resolve it exactly" silently becomes a race the user loses. If the ID is derived
from page identity + heading path + ordinal + document order (as the card specifies), it survives
content edits but **not** heading-structure edits (a new H3 inserted above shifts the ordinal of
its same-named siblings — no: the ordinal is per *identical heading path*, so inserting a
differently-named H3 does not change the ordinal, but inserting a *same-named* H3 does; and
changing a heading's *text* changes the path, so the ID changes).

**Required reviewer check:** (a) the ID derivation contains no content hash, no byte offset, no
line number — verify by reading the derivation function and confirming its only inputs are URL,
heading path, ordinal, and document order; (b) a test that fetches the same fixture twice and
gets identical IDs; (c) a test that the **second** of two same-text headings has a different ID
and that both resolve to their own body; (d) a test that a *content* edit (prose changed, headings
unchanged) leaves the ID unchanged — this is the property the card actually cares about;
(e) the direct-read error message distinguishes "not in the current index" from "not a section of
this page", because they are different failures with different fixes.

### Trap 3 — window tail coverage and the "lost tail" failure

**Where it bites:** the window splitter. The card's acceptance criterion 6 — "Safe bounded
windows cover every unit through its tail" — is the exact wording of a bug that has happened
before in this shape: a splitter that produces windows of at most 12 KiB, drops or truncates the
remainder, and a query whose answer lives in the last paragraph of a long section returns
nothing, or returns a truncated section that reads as if it were complete. Two sub-traps:
- **a dropped remainder** (windows cover `[0, N)` but not `[N, unitEnd)`), and
- **a split inside a table or fence**, which yields a window whose opening context is missing
  and whose table is broken.

**Required reviewer check:** a test that asserts the **union of window byte ranges equals
`[0, unitByteLength)`** — no gap, no overshoot — not merely that "N windows were produced". Plus
a test with a marker in the unit's last 200 bytes, asserting some window contains it. Plus a
test that a fenced block and a table are never split across a window boundary. And the
card's explicit sub-requirement "use only needed block overlap": if two windows overlap, the
overlap must be exactly one boundary block, not an arbitrary slice — otherwise the same
paragraph is scored twice with different context and the "best score wins" collapse becomes
score-order-dependent.

### Trap 4 — H2-with-H3-children semantics: the lead, the promotion, and the double-count

**Where it bites:** the assembly. The card's semantics are subtle and have four interacting
branches:
- H2 with children and a **nonempty** lead → the lead is a unit in its own right; it is included
  **whenever any child is selected**, "regardless of its Jev classification";
- H2 with children and an **empty** lead → the H2 is not a unit; children are promoted (their
  breadcrumb may still show the H2's path, but no empty parent is emitted);
- H2 with **no** children → the whole H2 (heading + body) is one leaf unit;
- H4+ content stays inside its containing H3/H2 and is never its own unit.

Two failure modes: (a) the lead is treated as an ordinary unit and dropped when Jev did not
select it — but the card says it must be included whenever a child is selected; (b) the lead is
included **and** the parent H2's body is also included, so the same text is emitted twice.
Also (c) "promote children" must not lose the H2 in the breadcrumb — a promoted child's path
still shows the H2, but the H2 contributes no body.

**Required reviewer check:** four fixture cases with exact expected output, not just "the child
appears": lead-present-and-child-selected → lead present; lead-present-and-child-NOT-selected →
lead absent (the card says the lead is included "if any child is selected" — so with no selected
child the whole H2 subtree is unselected); empty-lead → no empty parent, child present, and no
zero-length body anywhere; H2-without-children → one unit containing the whole H2 body.
Additionally, check that **the lead is emitted once** (not once as a unit and once as part of a
parent assembly) — the assembly must not re-attach the lead text to the child.

### Trap 5 — duplicate heading ordinals: a same-path ordinal that is computed over the wrong population

**Where it bites:** the ID derivation and the direct read. The ordinal must be "the occurrence
ordinal of this heading **path** on this page" — over *identical paths*, not over all headings,
and not over *sibling* headings only. A subtle variant: "### Install" under two different H2s
has two different paths, so they must NOT share an ordinal domain; "### Install" twice under the
same H2 must get ordinals 0 and 1. If the ordinal is computed per-parent rather than per-path,
two "### Install" under *different* H2s would both get ordinal 0 and thus **collide** if the
path component is not included in the ID. That collision is silent: the direct read returns the
wrong one, and the search returned two units with the same ID.

**Required reviewer check:** a fixture with the same H3 text under two different H2s (must get
different IDs via the path), plus a fixture with the same H3 text twice under the same H2
(must get different IDs via the ordinal). Then assert all IDs on a synthetic page are **unique**
— a single global uniqueness assertion over a fixture with many repeats catches both failures at
once, and is cheap. Add the same uniqueness assertion as a property over every fixture.

### Trap 6 — response-byte budget vs "return whole units"

**Where it bites:** the final assembly. Two requirements pull against each other: "return whole
units" and "when the total response-byte budget overflows, list omitted unit heading, URL,
sectionId, and direct-read instructions rather than truncating". The trap is implementing the
budget by truncating a unit (silently returning half a section, which reads as complete) instead
of dropping the whole unit and listing it as omitted. The trap's mirror image is the
*ordering* of the drops: if units are dropped by score, the omission list must be deterministic
(score, then page order, then document order) — otherwise the same query returns different
omissions on different runs.

**Required reviewer check:** a test with a budget smaller than the assembled response, asserting
(a) no returned unit is truncated — each returned unit's body is byte-identical to the tree's
unit body, (b) the omission list names each omitted unit's heading, URL and sectionId, and (c)
the response is **reproducible** across two identical runs.

### Trap 7 — two Jev passes sharing a cache namespace

**Where it bites:** `src/utils/jev-select.ts:130-131` — the score cache key is
`model + statement + row`. If pass 2 reuses the `'cc-docs'` statement, then a pass-2 row that
happens to hash-collide with a pass-1 row returns the **pass-1 score** (a page-level relevance
for a section-level row) with no error. The card explicitly requires "Give Claude Code a
source-specific Jev statement/cache namespace" and "separate pass summaries/usage".

**Required reviewer check:** the new source name is in the `JevSource` union
(`jev-select.ts:65`), `matchStatement` has a distinct branch for it (`jev-select.ts:68-73`), and
the two passes' usage lines are reported separately. Also confirm the new branch cannot be
reached by the Apple path: Apple only ever passes `'docs'` (`index.ts:285`,
`search-relevance.ts:131`) and WWDC only `'wwdc'` — so adding a union member and a branch is
additive and cannot change Apple bytes.

### Trap 8 — the "inert untrusted text" boundary being crossed by the section parser

**Where it bites:** the new parser reads page Markdown that is attacker-influenceable (anyone
can open a PR against code.claude.com docs). The card requires "Treat all source as inert
untrusted text". A Markdown parser that, e.g., resolves relative links, fetches them, or
interprets HTML/MDX is exactly the mistake. The existing `page-text.ts` is disciplined here
(byte-exact string matching, no execution). The new parser must be string-only.

**Required reviewer check:** no network calls, no `innerHTML`-style evaluation, no dynamic
`require`/`import` of page content, no regex that interpolates page text into a shell command.
The only "dynamic" content in the code is the parse of the raw string.

### Trap 9 (lower, but check) — the "one whole-tool deadline" now spans two Jev passes and two fetch phases

`cc-docs-fetch.ts:106-135` currently creates a **local** deadline controller for the fetch phase
and races it. Pass 1, the fetch phase, and pass 2 must share **one** deadline for the whole tool
call, or the tool's worst-case latency becomes the sum of three independent budgets (the card's
120 s wide-recall deadline is for the *whole* call: `constants.ts:115`). Pass 2 in particular is
new network work that did not exist when the fetch-phase deadline was written.

**Required reviewer check:** the whole-tool deadline is created **once**, at the handler level,
and both the fetch phase and pass 2 run under it. The existing per-phase `deadlineController`
in `cc-docs-fetch.ts` must become a *child* of it, not a parallel budget.

### Trap 10 (lower) — Apple's "sections" being confused with cc-docs' sections

A reviewer (or a future worker) may read the card's "mirror apple-docs-search … section
trees" and conclude the Apple `primaryContentSections` code (`doc-fetcher.ts:95,167,215`) is the
model to copy. It is not: that is a JSON-API structure, not a Markdown heading tree, and copying
it would mean the cc-docs section tree is derived from something that does not exist in the
cc-docs corpus. The model is the **card's Requirements text** plus the jgrep `--rows` windowing
pattern.

---

## 4. Question 4 — a smaller increment that makes the card's NEXT ACTION true sooner

**Yes.** The card's NEXT ACTION has two halves:

- "search returns **selected sections with citations**" — needs increments 5, 6, 7, 9.
- "get_claude_code_doc_content **sectionId slicing**" — needs only increments 5 and 8.

The cheapest path to both, without gutting any Requirement, is to **reorder** the increments so
the direct read lands immediately after the section tree, and to make the *search* side
assemble from a **simpler, still-compliant** first cut.

Specifically, my recommendation for a "fastest honest path":

**Increment 5 = section tree + IDs** (as above). Then **increment 6 = direct read by sectionId**
(this is the small one: it reuses the tree, needs no windows, no pass 2, no assembly). After
increment 6, half of the card's NEXT ACTION — "get_claude_code_doc_content sectionId slicing" —
is **literally true**, and the search side is honest about returning whole pages until the
section pipeline lands.

Then **increment 7 = windows + pass 2 + assembly** and **increment 8 = wire the search
handler**, after which the other half — "search returns selected sections with citations" — is
true. The original "verify end-to-end output quality" then becomes a real verification of real
behaviour.

**Is the "windows + pass 2" increment reducible further?** Partly, and here is the honest
trade-off:

- A **phase-1 pass 2** that scores **whole units** (no window splitting) would satisfy
  "search returns selected sections with citations" one increment earlier, and it would already
  be a real improvement over today's whole-page dump. But it **violates** the card's "Scoring
  windows" requirement and its acceptance criterion 6, and it would fail on any unit larger
  than the Jev context — which is precisely the case the card's 12 KiB row cap exists for. So a
  unit-only pass 2 is a **temporary** state, not a deliverable, and it should not be committed as
  if the requirement were met.
- I recommend instead: land **windows (increment 7a)** as a pure module with its own tests
  *before* pass 2, so that when pass 2 lands, the windowing correctness is already proven. The
  pure-function increments (tree, windows) are cheap — they need no network and no Jev — and they
  are where nearly all the correctness risk lives. This is the right place to spend the time.

**What must NOT be sacrificed to reach the NEXT ACTION sooner:**

1. **The unit semantics** (intro / leaf / lead / promotion / no isolated paragraphs / no H4+
   units). These are the card's *content* requirements and the user's "chunks/chapters/headings"
   decision; a unit tree that returns paragraphs is not a section layer.
2. **The stable-ID derivation.** A fast-but-unstable ID makes the direct read a coin flip.
3. **Whole-unit returns.** Returning a window instead of the unit would violate the card and
   would make the direct read and the search disagree.
4. **The "fail, never truncate" discipline** for caps and budgets. Every cap in this card fails
   loudly with the observed count; that pattern (`cc-docs-search.ts:78-86`) is the precedent and
   it must be preserved.

**A cheaper variant worth naming for the user to rule on:** if the user wants the two tools
usable sooner at the cost of the section layer's *quality* (not its presence), one could ship
the section tree + IDs + direct read (increments 5 and 6) and let the search tool return the
**sections of the pass-1-selected pages ranked by the existing single Jev pass over
document-level rows plus a deterministic section-order fallback**. That is, pass 2 becomes
"select the unit under the best-scoring page" instead of "score the units". It satisfies the
tool's contract (selected sections, citations, IDs, direct read) at a fraction of the cost, and
it degrades quality on pages with many sections — but it is a *deliverable*, not a stub, and it
keeps every structural requirement (units, IDs, assembly, budget). **I do not recommend this as
the plan** (it undercuts the user's explicit two-stage Jev decision, and the card's
"Retrieval units" + "Scoring windows" requirements are written as one pipeline), but I record it
because it is the one option that gets a working section layer in roughly half the code, and
the user should know it exists before the plan is committed.

---

## 5. Recommended card updates (for the orchestrator to apply)

1. **Replace the card's NEXT ACTION.** It currently names "increment 5: verify end-to-end
   orchestration output quality", which is unimplementable as written. Replace with the
   increment list in §2, and record that the original increment 5 was re-baselined rather than
   executed, with the reason (the section layer does not exist; the verification could only
   report absence).
2. **Correct the "mirror the exact Apple-docs method" clause** in the Requirements with a
   clarifying sentence: the section layer is a NEW capability specified by the Requirements; the
   Apple side provides the *shape* (source modules, shared HTTP client, shared Jev seam, shared
   error conversion, shared MCP wrapper) and nothing more; Apple pages already arrive as
   structured JSON, whereas cc-docs must build the tree by parsing Markdown. Also record that
   cc-docs deliberately has a single pool (the live index) and does **not** mirror Apple's
   sub-query/hierarchy wide recall.
3. **Record the two additive shared-code changes** explicitly in the Requirements (they are the
   only non-cc-docs edits): a new `JevSource` member + `matchStatement` branch in
   `src/utils/jev-select.ts`, and a new `CC_DOCS_CONFIG` block in `src/utils/constants.ts`.
4. **Note the maxResults-vs-windows trap** in the Requirements, or at least in the increment-7
   work order: the shared `pickTop` caps rows, so the unit cap must be applied after the
   window→unit collapse.
5. **Keep the existing NO-GO unchanged.** It already forbids altering Apple search behaviour and
   the Apple golden outputs, and option (b) — the only option that would violate it — is
   rejected.

---

## 6. Bottom line

- The orchestrator's finding is **correct**: increment 5 as written is premature, and the cc-docs
  side has none of the section machinery the card demands, and neither does the Apple side.
- **Option (a)**: build a self-contained section module under `src/tools/cc-docs/`, touching the
  shared code only additively (one new Jev source, one new constants block). Option (b) is
  rejected — it would alter Apple's byte-frozen behaviour for no shared algorithm. Option (c) is
  rejected — it violates the user's recorded decisions and, contrary to intuition, makes the
  response-size problem *worse*, because today's handler concatenates whole pages with no
  budget.
- **Seven increments** remain: section tree + IDs · direct read by sectionId · scoring windows ·
  Jev pass 2 + assembly · wire the search handler · skill/README/bundle ·
  (optional) dev corpus checker. The card's NEXT ACTION becomes true after the tree + direct
  read (one half) and after the handler wiring (the other half).
- The **top three traps** are: `maxResults` applied to windows rather than units (and contextual
  leads consuming a slot); `sectionId` stability across refetches (no content hash, no offsets);
  and window tail coverage (the union of window ranges must equal the unit's full byte range,
  with fences and tables never split).
- **One disagreement with the orchestrator's finding, stated explicitly:** the orchestrator's
  structural point ("no Apple-side machinery exists to mirror") is true but understates the
  asymmetry. The Apple side's "sections" come pre-structured from Apple's JSON API
  (`primaryContentSections`), so the cc-docs side must **construct** the equivalent tree by
  parsing Markdown from scratch — that construction, not the Jev pass 2, is the largest new
  code surface. And there *is* a real precedent for the windowing pattern (jgrep's `--rows`
  mode), just not inside this repository.

---

## Appendix — file:line index for the load-bearing claims

| Claim | Location |
|---|---|
| Search handler returns whole fetched pages | `src/tools/cc-docs/cc-docs-handlers.ts:24`, `:51` |
| Content handler ignores `sectionId` | `src/tools/cc-docs/cc-docs-handlers.ts:64` (`_sectionId`), `:66` |
| `sectionId` is schema-only plumbing | `src/schemas/cc-docs.schema.ts:22`; `src/tools/definitions.ts:742`, `:745` ("Reserved for later increments") |
| cc-docs has no section/window/pass-2 code (only "later increment" comments) | `src/tools/cc-docs/cc-docs-fetch.ts:18`; `cc-docs-handlers.ts:12`, `:62`; `live-index.ts:16` |
| Jev pass 1 (document-level) | `src/tools/cc-docs/cc-docs-search.ts:65`, `:90`, `:78-86` (cap preflight) |
| Selected-page fetching, semaphore + one deadline | `src/tools/cc-docs/cc-docs-fetch.ts:29`, `:75`, `:106-135` |
| Inert page-text normalization | `src/tools/cc-docs/page-text.ts:170`, `:176` (`assertNonEmptyPageText`) |
| Live index + allowlisted page fetch | `src/tools/cc-docs/live-index.ts:275`, `:312`; `:29` (4 MiB page cap) |
| `selectWithJev` call sites (all single-pass, document-level) | `src/index.ts:285`; `src/tools/search-relevance.ts:131`; `src/tools/wwdc/wwdc-handlers.ts:274`, `:359` |
| `pickTop` caps rows with relative cutoff + gap stop | `src/utils/jev-select.ts:255-276`; `constants.ts:97-98` |
| `selectWithJev` caps `maxResults` on rows and slices candidates | `src/utils/jev-select.ts:293`, `:299` |
| Jev cache key = model + statement + row (pass isolation) | `src/utils/jev-select.ts:130-131` |
| Jev sources and match statements | `src/utils/jev-select.ts:65`, `:68-73` |
| Jev row shape (title/summary/url/topics/evidence) | `src/utils/jev-select.ts:16-22` |
| Apple relevance route = wide recall then ONE Jev pass | `src/tools/search-relevance.ts:60-90`, `:131` |
| Apple pages arrive pre-structured (the asymmetry) | `src/types/content-sections.ts`; `src/tools/doc-fetcher.ts:95`, `:167`, `:215` |
| Apple's only heading walker (Design HTML, unrelated) | `src/tools/design-docs.ts:232`, `:284` |
| MCP tool registration + dispatch | `src/index.ts:205` (`toolDefinitions`); `src/tools/handlers.ts:380-396`, `:402` |
| Golden Apple outputs (byte-frozen) | `tests/fixtures/golden/*.golden.txt` (5 files) |
| Bundle freshness / standalone bundle tests | `tests/bundle-freshness.test.ts`; `tests/standalone-bundle.test.ts` |
| Existing cc-docs skill mention (one line only) | `skills/apple-docs-search/SKILL.md` ("Claude Code documentation is served separately") |
| Skill-tool test (no cc-docs coverage today) | `tests/skill-tool-names.test.ts` |
| jgrep `--rows` = the closest real windowing precedent | `~/.claude/skills/jgrep/SKILL.md:260-271` |
