# INC 5 — SLICE 2: the section tree, and the stable sectionIds (TRDD-WXJTXCAY)

> **THE TITLE NAMES TWO DELIVERABLES AND ONLY ONE IS IN HERE — CORRECTED
> 2026-10-20 after an adversarial review of the commit that landed the
> section tree.** The `sectionIds` half is NOT in this file's SCOPE, and the
> `SectionUnit` interface carries no `sectionId` field: the DERIVATION is
> increment (5a), a SEPARATE STEP of the slice, not part of this work order's
> deliverable. WHAT THIS WORK ORDER DELIVERS IS THE SECTION TREE. The format
> is DECIDED and FIXED (see "THE sectionId — THE FORMAT IS DECIDED" below),
> so the next step is the implementation, not the decision. A reader who
> takes the title at face value would believe the 'IDs and citations'
> requirement is satisfied; it is NOT — only its derivation HALF is targeted
> here, and that half is (5a), still to come.

> **SUPERSEDED IN PART — 2026-10-20.** This work order was written before
> slice 2 was implemented. The parts below that were DONE are the record of how
> it was done. **The parts below that are NOT DONE are not outstanding work —
> they are either later increments, or they are carried by the step-3 work
> order.** Read this before acting on anything here.
>
> - **THE ONE follow-up test (the "TESTS" section's second bullet) IS STILL
>   OUTSTANDING and is now DISPATCHED** under
>   `design/tasks/WXJTXCAY-inc5-slice2-step3-work-order.md` (also at
>   `docs_dev/20261020_183500+0200-inc5-slice2-step3-work-order.md`). A session
>   reading this file alone would otherwise dispatch it a second time.
> - **THE sectionId derivation is NOT done** and is NOT in step 3 either — it
>   is a later step of the slice. The format is DECIDED and recorded in this
>   file's "THE sectionId — THE FORMAT IS DECIDED" section; the implementing
>   module's comment is a copy of that rule, and the copy rule in that section
>   applies to it.
> - **THE ATX HALF OF THE "Retrieval units" RULES IS LANDED** in
>   `src/tools/cc-docs/section-tree.ts` — the unit rules, the byte-range
>   convention, the promotion rule and fence awareness are all in, with their
>   tests. "ATX HALF" is load-bearing: the requirement itself is only
>   PARTIALLY landed (see the next bullet). The step-3 work order amends the
>   module's SCOPE COMMENT and adds two tests; it changes no behaviour.
> - **THE raw h2/h3 (MDX element) recognition and the explicit-anchor capture
>   ARE NOT DONE** and are not in step 3. They remain part of the slice's
>   "Retrieval units" requirement, which is therefore PARTIALLY landed, not
>   landed. **VERIFIED ABSENT 2026-10-20** (no match for `raw`, `anchor` or
>   `<a id` in either `src/tools/cc-docs/section-tree.ts` or
>   `tests/tools/cc-docs/section-tree.test.ts`; the module's header comment
>   lists ATX H2/H3 only) — but the slice's own work order requires BOTH, in
>   "THE SECTION TREE" and again in "TESTS", and the "IDs and citations"
>   requirement needs the anchor because inc 6 and inc 9 will use it. **IT IS
>   RECORDED IN BOTH PLACES, and the file that carries the DETAIL is
>   `design/requirements/WXJTXCAY-cc-docs-increment-traps.md`, whose section
>   "OPEN ITEMS IN 'Retrieval units'" records this as OPEN-1, with OPEN-2
>   (the unscheduled residual fence defect) beside it. That file is the
>   MANDATORY reading for every increment, and its coverage-map entry for
>   'Retrieval units' now carries the qualifier inline, so a session that
>   reads the entry and stops there still gets the right answer. This
>   bullet does NOT override the card's STATE block, which remains
>   authoritative for status; it says the card's summary alone is not the
>   whole record, and names where the rest is.
>
> The card's STATE block is authoritative for what is done, what is next, and
> what is NO-GO.

Repo: THIS repository, wherever it is checked out — ALL PATHS BELOW ARE RELATIVE TO THE REPO ROOT. Never hardcode a machine-specific absolute path into any file, and never `cd` to reach a path: name the path relative to the repo root, or compute the absolute path at run time from it.
Card: design/tasks/TRDD-20261018_233704+0200-WXJTXCAY-add-cc-docs-search-from-the-live-claude-code-documentation-i.md
Spec (MANDATORY reading): design/requirements/WXJTXCAY-cc-docs-increment-traps.md — the "Requirement coverage map" (which requirements land in this slice). The two Requirements this slice implements are the card's "Retrieval units" and the DERIVATION HALF of "IDs and citations". (No numbered trap applies to this slice: T1 is about `maxResults` capping selected units, which is inc 8.)
PRECEDENCE: where this work order and the spec differ, THE SPEC GOVERNS. This file restates the spec's decisions so it can be worked from alone; it is a restatement, not a second authority.
STATE: inc 5 slice 1 (the index-parser fix) is LANDED and committed as 6e31549. This slice is the SECOND half of inc 5 and is NOT optional.

## TOOLS (mandatory — do not use Read/Edit/Write/sed -i/heredoc/redirect)
- Read a file or a range: `tldr body "<abs path>" --from A --to B -f text` (whole file: `--to "$(grep -ac '' "<abs path>")"`). For structure use `fastedit read <abs path>` — it prints symbols + line ranges and is much cheaper than dumping a file.
- Locate by meaning: `jgrep "<what it does>" <abs dir>`. Exact identifier already known: plain `grep` is fine.
- Bulk verdicts: `node ~/.claude/skills/quicksilver/scripts/qs.mjs filter|classify|rank|find|ask ...`
- WRITE: `fastedit edit|multi-edit|create` ONLY (NEVER Edit/Write/sed -i/heredoc/redirect). The flag is `--snippet`, NOT `--content`. Run `fastedit diff <abs path>` after EVERY write to confirm the change landed and nothing else moved.
- REPLACING A NAMED SYMBOL: `fastedit edit <abs> --replace "<symbol-slug>" --snippet @/tmp/x.ts`. A TypeScript slug is the symbol's kind prefix (`it`, `describe`) plus the symbol's TITLE lowercased, with every run of non-alphanumeric characters replaced by a single hyphen — the title being the QUOTED TEXT of the `it`/`describe` call, not the whole source line. Observed: `it('rejects a non-HTTPS URL', …)` is `it:rejects-a-non-https-url`; `describe('index parsing skeleton', () => {` is `describe:index-parsing-skeleton`.
- ADDING A TEST BLOCK: the anchor is the LITERAL source line, not a slug. Find it with `grep -n "<the target's own text>" <file>`. Command: `fastedit edit <abs> --insert-after "<exact literal source line>" --snippet @/tmp/x.ts`. The anchor must match EXACTLY ONE line, or the edit is refused with "literal matches N lines".
- `--insert-after` puts the content INSIDE the anchor line's section — never anchor on a HEADING you want the content to precede; use `--insert-before` for that.
- DISCOVERY CAVEAT: `fastedit read <file>` prints the FULL CONTENT instead of a symbol list for files of 100 lines or fewer, so a small file appears to have no symbols — it does NOT mean it has none; the slugs still resolve. The `.txt` fixture has no TypeScript symbols and is edited with `--insert-after` on a literal line.
- CREATING A NEW FILE: `fastedit create <abs path> --content '...'` (or pipe the content on stdin). There is no symbol to `--replace` in a new file, and `--replace` on a non-existent file fails confusingly. BOTH new files in this slice are CREATED.
- IF fastedit refuses an edit after its own retries: report the exact snippet and the refusal verbatim — do NOT fall back to another write tool.
- DO NOT create probe, scratch or throwaway files anywhere — not in tests/, not in src/, not in the repo root. A previous worker did that and it had to be cleaned up.
- Absolute paths only. Never name a zsh variable `path`.

## SCOPE — exactly these files, nothing else
1. src/tools/cc-docs/section-tree.ts   (NEW — create it)
2. tests/tools/cc-docs/section-tree.test.ts   (NEW — create it)
3. tests/tools/cc-docs/live-index.test.ts   (the ONE follow-up test the post-commit review required — see THE ONE REQUIRED FOLLOW-UP TEST below)
4. servers/apple-docs/index.js   (the generated bundle — REBUILD it, never hand-edit it)

DO NOT touch src/tools/cc-docs/live-index.ts, cc-docs-search.ts, cc-docs-handlers.ts, cc-docs-fetch.ts, page-text.ts, src/utils/jev-select.ts, src/index.ts, search-relevance.ts, wwdc-handlers.ts, src/utils/http-client.ts, or anything under src/ outside the ONE new module. DO NOT create src/tools/cc-docs/scoring-windows.ts, cc-docs-sections.ts, cc-docs-assembly.ts, cc-docs-direct-read.ts — those are later increments.
THIS SLICE DOES NOT WIRE THE NEW MODULE INTO ANYTHING: it is created and tested STANDALONE. inc 9 wires it into the search handler, and inc 6 consumes its sectionIds. The exclusion list above is about not EDITING those files in this slice, not about a permanent ban on importing the new module from them later.

## WHAT THIS SLICE BUILDS

A new PURE module, `src/tools/cc-docs/section-tree.ts`, that turns a page's Markdown text into a tree of RETRIEVAL UNITS with DETERMINISTIC, STABLE sectionIds. No Jev, no network, no fetching — it takes text in and returns a structure out. It must be a pure function: same input text ⇒ same output, every time, on every machine. "On every machine" is a MECHANISM, not a slogan: use locale-INDEPENDENT casing and comparison — no `toLocaleLowerCase`, no locale-sensitive `localeCompare`, no `String.normalize` whose result depends on the ICU build. The ids must be identical across machines and locales.

This slice covers the card's "Retrieval units" Requirement and the DERIVATION HALF of "IDs and citations". It does NOT yet read anything back (that is inc 6, direct read), does NOT split oversized units for scoring (inc 7), does NOT run Jev pass 2 (inc 8), and does NOT wire the search handler to the new pipeline (inc 9).

### THE CARD'S "Retrieval units" REQUIREMENT (verbatim from the card)
"scan deterministically outside backtick/tilde fences; recognize indented ATX H2/H3, multiline raw h2/h3, and immediately preceding explicit anchors. Keep H4-H6 inside containing H3/H2. A nonempty page intro is an overview; an H2 without H3 is one whole leaf; an H2 with H3 children contributes only its lead and each H3 is a whole leaf; promote children when the lead is empty. Never return isolated paragraphs or H4+ units."

### THE CARD'S "IDs and citations" REQUIREMENT (the derivation half, verbatim)
"derive deterministic sectionId from page identity, heading path, occurrence ordinal, and document order; direct reads resolve it exactly. Emit explicit/source fragments, or generated fragments only when corpus-verified; otherwise cite the valid page URL and visible breadcrumb. Search/direct-read correctness uses sectionId rather than inferred browser slugs."

The direct-read half ("direct reads resolve it exactly") belongs to inc 6 — the sectionIds must be resolvable BY this module's output, but no direct-read tool is built here.

### THE SECTION TREE
- Scan the page text LINE BY LINE, DETERMINISTICALLY. Never use a regex that guesses; walk the lines.
- HEADINGS ARE RECOGNISED OUTSIDE FENCES ONLY. A `#` line inside a backtick or tilde fence is CONTENT, not a heading. Track fence state across the whole document: a fence opened with ``` or ~~~ is closed by a matching closing fence of the same marker; the closing fence may be longer than the opener (```` closes ```). Read src/tools/cc-docs/page-text.ts — it already tracks fence state this way (the fenceMarker logic around its line 115) and the pattern is proven there. Do NOT copy that function; write the fence tracking in the new module. NOTE that `page-text.ts` compares only the FIRST THREE fence characters, so its rule is NARROWER than the one required here (it does not allow a closing fence longer than its opener) — follow the RULE, not the precedent.
- RECOGNISE BOTH FORMS:
  - ATX headings: `## Title`, `### Title`, and INDENTED ATX headings (up to 3 leading spaces).
  - "raw h2/h3": the card's phrase for MDX-style heading elements that are not ATX — a heading written as an element rather than a `#` line. The card says "multiline raw h2/h3", i.e. the heading text may span MULTIPLE lines. Recognise them, and recognise the "immediately preceding explicit anchors" (an explicit `<a id="...">`/`<a name="...">` anchor immediately before a heading) so the anchor can be captured.
  - At minimum, H2 and H3 are UNITS. H1 is the page title, not a unit. H4, H5 and H6 are NEVER units — they stay INSIDE their containing H3 or H2.
- THE UNIT RULES (this is the heart of the slice — get them exactly right):
  - A NONEMPTY PAGE INTRO (the content before the first H2) is ONE unit, an OVERVIEW.
  - An H2 WITH NO H3 children is ONE WHOLE LEAF (the H2 and its body are one unit).
  - An H2 WITH H3 children contributes ONLY ITS LEAD (the H2's own body up to the first H3) and EACH H3 IS A WHOLE LEAF.
  - PROMOTE CHILDREN WHEN THE LEAD IS EMPTY: if an H2 has H3 children but no lead of its own, the H3 children are promoted and the H2 contributes no empty unit. NEVER ADD AN EMPTY PARENT.
  - NEVER RETURN ISOLATED PARAGRAPHS (a paragraph between headings that is not part of a heading's body) and NEVER RETURN H4+ UNITS.
- Every unit carries: its heading path (the breadcrumb, e.g. ["Getting started", "Example workflows"]), its body text, its byte range in the page, its heading level, and its sectionId.
- WHERE A UNIT'S BODY ENDS: an H3's body runs to the next H3, the next H2, or the end of the document, whichever comes first. Content after the LAST H3 of an H2 (before the next H2) belongs to that last H3, NEVER to the H2 — an H2 with H3 children contributes ONLY ITS LEAD and nothing else. An H2 without H3 children is one whole leaf whose body runs to the next H2 or EOF. A unit's body NEVER includes its OWN heading line and never includes the heading line of the NEXT heading: a unit's body is the content that FOLLOWS its heading.
- A unit's BYTE RANGE covers its heading line AND its body together. inc 7 splits units at safe block boundaries and inc 8 requires window coverage to reach a unit's TAIL, so both depend on this convention being fixed here.

### THE sectionId — THE FORMAT IS DECIDED (2026-10-20, slice 2 step 1 review) and FIXED

THE FORMAT IS DECIDED AND FIXED FROM THIS COMMIT ON. It was chosen in slice 2 and recorded here so that inc 6 finds it without opening the source. CHANGING IT LATER IS A BREAKING CHANGE to the public `get_claude_code_doc_content { url, sectionId? }` parameter.

**FORMAT:** `<pageSlug>` (a unit with an EMPTY heading path) or `<pageSlug>--<pathSegment>--<pathSegment>…`
- `pageSlug` — the page's CORPUS-RELATIVE PATH with the `.md` extension removed: the canonical URL's path after the corpus root, each path segment slugified (see the slug rule below) and the segments joined with `/` (PRESERVED, not slugified away). The corpus root is `/docs/en/` (the tool's own `CC_DOCS_BASE_PATH` constant); it is stripped when the URL's path starts with it, and the WHOLE path is used otherwise, so the rule is TOTAL and has no undefined case. (PAGE IDENTITY. The FULL relative path, not the last segment: two pages CAN share a last segment — `plugin/overview.md` and `overview.md` — and an id built from the last segment would collide across pages. The relative path IS the page's identity within the corpus.) The tool's URL validator REQUIRES every page URL to start with the corpus root, so in practice the strip always applies.
- one `pathSegment` per level of the unit's HEADING PATH, outermost first, each being that heading's text slugified the same way, the segments joined by `--`.
- THE PAGE PART AND THE HEADING PATH ARE SEPARATED BY `--`, AND THAT BOUNDARY IS UNAMBIGUOUS: a slugified segment can never contain `--` (a run of non-alphanumerics collapses to one `-`), and the page's segments are joined with `/`, so the FIRST `--` in an id IS the page/heading boundary — for every id that HAS a heading path.
- A UNIT WITH AN EMPTY HEADING PATH (the page intro / overview unit) has the id `<pageSlug>` ALONE — no `--`, no path segment. It is distinct from every other unit on the page, because every other unit's id contains `--`. A CONSUMER PARSING AN ID must treat an id with NO `--` as "this unit has no heading path", NOT as a malformed id — the id's shape is deliberately not uniform.
- THE SLUG RULE, PINNED EXACTLY so two implementers produce byte-identical ids: map A-Z to a-z; every character outside [a-z0-9] becomes `-`; runs of `-` collapse to one; leading and trailing `-` are trimmed. ASCII ONLY — a non-ASCII character such as `é` becomes `-`, never `e`. The rule is applied to each path segment of the page and to each heading separately, never to a joined string.
- TWO CHARACTERS THE SLUG RULE CAN NEVER PRODUCE, and which therefore serve as reserved markers: `_` and `~`. Neither is in [a-z0-9], so the slug rule maps both to `-`; a heading can never yield either. THIS IS A STANDING CONSTRAINT ON THE SLUG FUNCTION, NOT A PROPERTY OF THE CURRENT RULE: if a future change to the slug rule emitted `_` or `~`, every id on the corpus would silently change meaning (a `~` inside a slug would be read as an ordinal marker). Changing the reservation is a BREAKING CHANGE to the id format, exactly like changing the format itself.
- AN EMPTY SLUG: a heading whose text slugifies to nothing (e.g. `## !!!`) yields the segment `_`, NOT an empty segment — an empty segment would make the id's structure ambiguous. (`## Section` slugifies to `section`, which is NOT `_`, so the placeholder does not alias an ordinary heading.)
- OCCURRENCE ORDINAL: when the same SLUGGED heading path occurs more than once on a page, the 2nd, 3rd, … occurrence appends `~2`, `~3`, … to that path's LAST segment. The ordinal counts occurrences of the SLUGGED HEADING PATH — DEFINED HERE, AS THE FULL `--`-joined chain of slugged heading segments (NOT the last segment alone, and NOT the raw heading text). THIS WORK ORDER IS THE DEFINITION'S AUTHORING HOME, and TWO FILES carry COPIES OF IT, NAMED BY PATH SO THE LINKAGE IS GREPPABLE IN BOTH DIRECTIONS: `design/requirements/WXJTXCAY-cc-docs-increment-traps.md` — ONE copy, its coverage-map entry; `design/tasks/TRDD-20261018_233704+0200-WXJTXCAY-add-cc-docs-search-from-the-live-claude-code-documentation-i.md`` — TWO copies, its requirement line and its STATE block. A change to the definition must reach EVERY COPY IN THE SAME EDIT — a partial edit recreates the exact defect this definition was written to close (a precise definition in one record and a partial one in another). THIS NOTE GOVERNS THE POINTERS AS WELL AS THE DEFINITION: the copies' own pointers back to this file must be kept in step AS TO THE OBLIGATIONS THEY STATE — with each other and with the home (not as textual identity: the two pointers state the same obligations in their own vantage-point wording, and a difference in wording is not a difference in obligation), or a change of authoring home can be made half-way. THE INLINE FILTER INSIDE EACH COPY'S POINTER IS PART OF THAT POINTER, and is therefore covered by this rule: a change to the rule's wording reaches the two inline filters with the pointers, and the ENUMERATION does not list them separately because they are not separate documents. BEFORE EDITING IT, FIND EVERY COPY: the copies are a growing SET, not a fixed count, so do not trust a number or a list — SEARCH FOR THE RULE'S WORDING, not for the file list, and add whatever you find (a source comment in the implementing module, a memory note, a skill document) to the set. THE COPIES ARE ENUMERATED, and the ENUMERATION — NOT THE TEST — IS WHAT PUTS A DOCUMENT IN THE SET, so a document named here is a copy whatever its subject is. THE SPEC'S COVERAGE-MAP ENTRY, THE CARD'S REQUIREMENT LINE, THE CARD'S STATE BLOCK, AND THE IMPLEMENTING MODULE'S COMMENT (created by the implementation step) ARE ALL COPIES, UNCONDITIONALLY. THE LIST OF DOCUMENTS IS COMPLETE — as to the DOCUMENTS, which is what this enumeration decides. IT IS NOT A CLOSED LIST OF CARRIERS: the set of copies is open (see the search instruction above), so a carrier the search finds that is neither one of these four documents nor a copy's inline filter JOINS THE SET rather than contradicting this enumeration. Each copy's INLINE FILTER is a carrier that is not a document: it is part of that copy's POINTER and is covered by the pointer rule below, so it is not listed here. THE MODULE IS NAMED AS A CATEGORY, NOT A FILE, SO IT CANNOT BE MISMATCHED: it is WHATEVER MODULE the implementation puts the format's rule in — if the implementation puts the rule in a `section-id.ts` rather than in `section-tree.ts`, that comment is the copy; a session editing the definition MUST CHECK WHERE THE IMPLEMENTATION PUT IT, and treat that comment as a copy either way. IF THE IMPLEMENTATION HAS NOT LANDED YET, the comment does not exist and there is nothing to find: it is then a copy TO BE WRITTEN by that implementation, and the definition edit must be handed to the implementation step rather than assumed to have reached it — the enumeration names a copy that is not there yet, and that is a fact about the implementation's state, not about the copy's membership. A document NOT in that list is a copy only if the rule is the authority for that document's own subject; a document that merely QUOTES the rule to DESCRIBE it, for another subject, is NOT a copy. THE WORKED CASES FOR THAT UNLISTED REGIME: a LATER DOCUMENT WHOSE SUBJECT IS THE ID FORMAT ITSELF — a format note, a design note authored about this format, a second memory page — IS A COPY, because the rule is the authority for its subject; a document whose subject is the INCREMENT and that quotes the format inside it — a progress report, a review, an increment summary — is NOT a copy, because the format is not the authority for that document's subject. THE MIDDLE CASE IS THE ONE THE TEST EXISTS FOR, SO IT IS NAMED: A DOCUMENT AUTHORED ABOUT THE FORMAT IS A COPY, WHATEVER ELSE IT ALSO COVERS — a format decision record, a note whose subject is the id format but which sits inside the increment's work. It is the DOCUMENT'S OWN SUBJECT that decides — the same test as above, no other — and a document written ABOUT the format has the format as its subject even when it also covers other material. ONE RULE, STATED ONCE: A DOCUMENT IS A COPY IF AND ONLY IF ITS OWN SUBJECT IS THE FORMAT — whatever it is called, and however it is phrased. The framing, the file name, the document's genre and its form are all IRRELEVANT. THE TWO SHAPES, WITH THEIR SUBJECTS SPELLED OUT: a bug report whose subject is ONE ID (an issue about a single wrong sectionId) is NOT a copy, because its subject is that id and not the format; a bug report whose subject is the FORMAT'S ORDINAL SCOPE is a copy, because its subject is the format — and the fact that one is called a bug report and the other is not, is exactly what is irrelevant. A review comment asking whether the ordinal scope is per chain or per last segment is a copy, because its subject is the format, even though it is phrased as a question. THE SPEC'S COVERAGE-MAP ENTRY IS THE HARDEST CASE, and it is in the ENUMERATION above — so it is a copy, unconditionally — even though it is simultaneously a pointer and a document whose larger subject is the whole increment, and even though it also describes the format. THE IMPLEMENTING MODULE'S COMMENT IS LIKEWISE UNCONDITIONAL: its subject is the code, and it still describes the rule, and it must be edited. THE CARVE-OUT EXCLUDES A DOCUMENT THAT DESCRIBES THE RULE FOR ANOTHER SUBJECT: a design note, a report, a skill page, a commit message, a review or a quotation of the rule is NOT a copy and does not need editing. A COPY THAT ALSO CARRIES PROSE ABOUT THE RULE IS STILL A COPY — and the enumeration, not the test, is what guarantees it. — this is what keeps the id injective when two DIFFERENT heading texts slugify alike. The marker `~` is one the slug rule can never produce, so an ordinal suffix can never be confused with a naturally-numbered heading: `## Example workflows 2` slugifies to `example-workflows-2`, which is NOT `example-workflows~2`.
- TWO HEADINGS THAT SLUGIFY ALIKE (e.g. `## C++` and `## C#`, both `c`): their ids stay DISTINCT — the occurrence ordinal separates them (`p--c` and `p--c~2`) — but the id no longer distinguishes them BY NAME: the slug lost the text. That is the accepted cost, and the unit's `headingPath` carries the real text. The id identifies a unit; it does not decode the heading.
- Example: page `cli-reference.md`, unit under `## Getting started` → `## Example workflows` ⇒ `cli-reference--getting-started--example-workflows`; the same path a second time on that page ⇒ `cli-reference--getting-started--example-workflows~2`; a page intro unit ⇒ `cli-reference`.
- THE ORDINAL'S SCOPE, WITH ITS OWN EXAMPLE, because this is the rule most likely to be misread: a page whose corpus-relative path is `p.md` (so its page part is `p`), with `## Setup` twice under `## A` and once under `## B`, yields `p--a--setup`, `p--a--setup~2` and `p--b--setup` — the third unit gets NO ordinal, because its FULL chain (`b--setup`) differs from the first two's (`a--setup`), even though it shares the last segment `setup`. An ordinal is per full chain, never per last segment.

WHY, AGAINST EACH CONSTRAINT:
- PAGE IDENTITY — the slug carries which page the unit came from, so an id is meaningful on its own.
- HEADING PATH — encoded in the segments, so two same-titled units under different parents cannot collide.
- OCCURRENCE ORDINAL — the `~N` suffix distinguishes repeats of one slugged path, and (because it counts the SLUGGED path) also distinguishes two different headings that slugify alike.
- DOCUMENT ORDER — RECORDED DEVIATION FROM THE CARD'S LITERAL REQUIREMENT TEXT, DECIDED: the card says to derive the id "from page identity, heading path, occurrence ordinal, AND DOCUMENT ORDER". This format uses the first THREE as id inputs and satisfies document order by the TREE's order (the units are in document order; the heading path segments are in document order), NOT by an id component. The reason is the STABILITY requirement: a within-page positional index would change every later id when an unrelated section is added earlier. This is a RECORDED DEVIATION from a literal reading of the requirement, decided here — not a silent reinterpretation. A stable id and a globally string-sortable id are mutually incompatible in general; the id IS partially ordered (ids sharing a path prefix order correctly relative to each other), but ids from unrelated paths do not sort by document position, and that is not claimed.
- STABLE — adding an unrelated section elsewhere on the page does not change an existing unit's id: the id depends on the page, the heading path and the occurrence count of that path, never on a positional index. A change that DOES alter an id is a change to that path's own text or to its occurrence count — the two things the id is made of. THE ONE EXCEPTION, STATED: adding a section whose SLUGGED path ALIASES an existing one (a heading that slugifies to the same string as another) shifts the ordinals within that aliasing group, because the ordinal counts the slugged path. Aliasing is rare (it needs two different heading texts with the same slug), and it is the price of the injectivity below.
- URL- and JSON-SAFE — lowercase ASCII; the separators are `/` (between the page's path segments), `--` (between the heading path's segments) and `~` (before an occurrence ordinal), plus the reserved `_`; no spaces, no `#`, no character that needs escaping. (`/` is permitted in a URL fragment and in JSON, which is where the id travels.)
- NOT AN INFERRED BROWSER SLUG — derived from the page's own canonical URL and the heading path, never from an anchor algorithm. The fragment is SYNTHETIC and always resolvable by the tool; it is not a claim about what a browser would generate.
- INJECTIVE — two different units never share an id. WITHIN a page: the pair (slugged heading path, occurrence ordinal) is unique by construction, because the ordinal enumerates every unit that shares that slugged path. ACROSS pages: the page part is the page's FULL corpus-relative path, which is unique within the corpus. The id is therefore globally unique across the corpus, not merely within a page. NOTE WHAT THIS DOES AND DOES NOT SAY: the id is unique as a STRING and locates exactly one unit; it does not DECODE the heading text, which the slug necessarily loses.
- EMPTY-SLUG PLACEHOLDER (`_`) — a heading that slugifies to nothing would otherwise yield an EMPTY segment, and an empty segment makes the id's structure ambiguous (the reader cannot tell an empty segment from a missing one). `_` is not producible by the slug rule, so it cannot be confused with an ordinary heading (`## Section` slugifies to `section`, not `_`).
- ORDINAL MARKER (`~`) — the occurrence ordinal must be distinguishable from anything a heading can slugify to, or the ordinal would alias a naturally-numbered heading. `~` is not producible by the slug rule, so `~2` can never be a slug. The SAME reservation is why the empty-slug placeholder can be `_` without colliding with a heading.
- LOCALE-INDEPENDENT — the slugification lowercases with the locale-INDEPENDENT ASCII rule (map A-Z to a-z; every other non-alphanumeric character becomes `-`), never `toLocaleLowerCase` and never `localeCompare`.

THE CORPUS ROOT IS PART OF THE ID, AND THAT IS A CONSCIOUS TRADE, STATED HERE: because the page part is the page's path WITHIN the corpus, a change to the corpus root itself (`/docs/en/` → anything else) changes EVERY id at once. This is inherent to any path-derived page identity — a path that does not name its root cannot distinguish two pages that differ only in the root — and it is a CORPUS-WIDE event, not a per-page one: every page's URL changes at the same moment, so every page is a new page by URL identity. The page's URL is what the id is derived from; the id does not outlive the URL it names.

NO MIGRATION IS NEEDED AS OF WRITING: no id has been emitted by any shipped tool at the time of writing, so the earlier shape never reached a consumer. (This is a CONDITION, not a permanent fact: if a shipped tool ever emits sectionIds, changing the format becomes a live breaking change and needs a migration note there.)

THE ORIGINAL WORK ORDER TEXT (superseded by the decision above, kept for the trail) read: "The format is yours to pick, but it must satisfy every constraint above and be reproducible from the four inputs." The format is now CHOSEN. If a later step finds a defect in it, the format is changed HERE, in the spec, and in the card — never silently in code.

### THE sectionId — the requirements it must satisfy
**READ THIS BEFORE THE LIST: the list below is the CARD'S ORIGINAL REQUIREMENT TEXT, kept for the trail. It is NOT all met by the DECIDED format above. DOCUMENT ORDER is a RECORDED DEVIATION (met by the TREE's order, not by an id component), and the OCCURRENCE ORDINAL is keyed on the SLUGGED heading path rather than the raw heading text (so that two different headings that slugify alike still get distinct ids). The format that satisfies the other two constraints plus these two deviations is above.**
Derive it from FOUR things, per the card: PAGE IDENTITY, HEADING PATH, OCCURRENCE ORDINAL, and DOCUMENT ORDER.
- PAGE IDENTITY: the canonical page URL. The same page must always produce the same ids.
- HEADING PATH: the breadcrumb, so two sections with the same title under different parents do not collide.
- OCCURRENCE ORDINAL: when the SAME heading path occurs more than once on a page, the Nth occurrence is distinct from the first, and the ordinal must be part of the id.
- DOCUMENT ORDER: the ids must sort into document order, and the order must be derivable from the id alone. **RECORDED DEVIATION (decided) — see the note at the head of this list.**
- The id must be STABLE: it must not change when unrelated content is added elsewhere on the page, and it must not depend on anything but the four inputs above. It must NOT be an inferred browser slug (the card says so explicitly: "Search/direct-read correctness uses sectionId rather than inferred browser slugs").
- CITATION FRAGMENTS ARE NOT DECIDED HERE. The card also says "Emit explicit/source fragments, or generated fragments only when corpus-verified; otherwise cite the valid page URL and visible breadcrumb" — that is the citation STRATEGY, and it belongs to inc 8/9, together with the corpus verification this slice does NOT perform. THIS SLICE DERIVES THE IDS. Capture explicit anchors because inc 6 and inc 9 will need them.
- The id must be safe to put in a URL fragment and in JSON: no spaces, no raw punctuation that needs escaping.
- THE FORMAT IS THIS SLICE'S DECISION, BUT IT IS A **DECIDED** FORMAT, NOT A FREE PARAMETER: choose it here, RECORD IT IN THE MODULE'S HEADER COMMENT, and it is FIXED FROM THIS COMMIT ON. The card requires "direct reads resolve it exactly", and the sectionId is part of the PUBLIC CONTRACT of `get_claude_code_doc_content { url, sectionId? }` — inc 6 consumes these ids and MUST NOT change the format. The format must be recoverable from the four inputs alone (no hidden state, no build-time constants, no locale), so a sectionId handed out by one process resolves identically in another.

### THE ONE REQUIRED FOLLOW-UP TEST
The post-commit review of 6e31549 required one test that did not exist. LAND IT in this slice, in tests/tools/cc-docs/live-index.test.ts (the file is in SCOPE for this and nothing else):
- A page listed TWICE UNDER THE SAME H3 in the index must select the FIRST occurrence's path as the primary, and its `topicPaths` must hold a SINGLE entry.
- WHY it is the only tie worth pinning: two DIFFERENT H3s of one H2 can never have equal indices (the index is the H3's ordinal position among its H2's H3s), so that tie is unreachable by construction. The same-H3 duplicate IS reachable, and the spec says it occurs ("the premise is FALSE for a page listed TWICE UNDER THE SAME H3"). The code handles it correctly today (strict `>`, document order) but nothing pinned it — and it is the test that would catch a `>=` regression on that path.
- THE FIXTURE'S OWN CASE IS **NOT** THE TIE THIS TEST MUST PIN: `quickstart.md` appears twice but BOTH of its placements are EMPTY (no H2, no H3), which exercises the no-H3 -> -1 branch, NOT the tie. The tie this test pins needs the SAME H3 with a NON-EMPTY path listed TWICE — two placements with the SAME `h3Index`, where the FIRST must win. A test that asserts the empty-path duplicate would pass today and would NOT catch a `>=` regression on the tie: it would look right and prove nothing.
- WRITE IT AS AN INLINE STRING for `parseLiveIndex` with a real `##`/`###` structure and the same URL listed under the same H3 twice. The fixture does NOT need to be extended. If you extend it anyway, you OBLIGE RE-DERIVING the fixture's counters FROM THE FIXTURE (totalEntries 19, retainedPages 6, placements 10, excluded 9, and the invariant 19 === 10 + 9) and updating the asserted numbers. NEVER adjust a number to make a test pass.

## TESTS
- tests/tools/cc-docs/section-tree.test.ts (NEW): cover, at minimum, each unit rule (intro as overview; H2 without H3 as one whole leaf; H2 with H3 children contributing only its lead; empty lead promoting the children with no empty parent; H4/H5/H6 never being units and staying inside their containing H3/H2), a heading inside a fence NOT being recognised, a heading inside a tilde fence not being recognised, a closing fence longer than its opener, the recognition of indented ATX headings, the recognition of a MULTILINE raw h2/h3, the capture of an immediately preceding explicit anchor, and sectionId stability (the same text ⇒ the same ids; a change elsewhere on the page does not change an unrelated section's id; two same-titled sections under different parents get different ids; the same heading path twice on one page gets different ids via the ordinal; the ids sort into document order).
- tests/tools/cc-docs/live-index.test.ts: the ONE follow-up test above, and NOTHING else in that file.
- Every test must be REAL: no mocks, no fake network. Follow the existing test style in each file. For the NEW test file there is no existing style to copy: name its describe blocks 'TRDD-WXJTXCAY increment 5 slice 2 — <what it covers>', matching the convention in the sibling cc-docs test files (e.g. 'TRDD-WXJTXCAY increment 1 — live-index fetch safety').
- METHOD: test-first. Write the failing test FIRST, watch it fail for the right reason, then implement.

## ACCEPTANCE — all must pass before you report; a non-zero exit or a failing test is a FAIL, not a note
1. `npx tsc --noEmit`             -> exit 0, NO errors
2. `npx eslint . --quiet`         -> exit 0, NO errors
3. `npx jest tests/tools/cc-docs` -> 0 failed (report the count)
4. `npx jest`                     -> full suite, 0 failed; report the EXACT passed/failed/skipped counts
5. `git status --short`          -> the two NEW files show as untracked (`??`) and the two modified files show as modified (`M`); NOTHING else is changed or untracked. `git diff --stat` shows ONLY the two modified files (it does not show untracked ones).

AFTER THE SOURCE EDIT, rebuild the bundle: `node scripts/build-bundle.mjs`. A test (tests/bundle-freshness.test.ts) compares the committed bundle byte-for-byte with a fresh build, so it FAILS on an un-rebuilt source change. The build is deterministic — two consecutive builds are byte-identical.

## REPORTING RULES
Write a timestamped report to docs_dev/<timestamp>-inc5-slice2.md (relative to the repo root) containing: the exact commands you ran and their REAL output (counts, exit codes), the final content of each new function/interface, the sectionId format you chose and WHY it satisfies all four derivation inputs, every place the spec or this work order was ambiguous and how you resolved it, and anything you deliberately did NOT do.
DO NOT COMMIT. DO NOT PUSH. DO NOT STAGE. The main agent stages and commits.
Return to the orchestrator ONLY: "[DONE] inc5-slice2 - <one-line result>. Report: <path>" or "[FAILED] inc5-slice2 - <one-line reason>. Report: <path>" — max 2 lines, no code blocks, no file contents.
