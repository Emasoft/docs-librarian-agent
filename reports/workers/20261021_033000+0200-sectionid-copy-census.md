# sectionId format — COPY SET census (read-only)

Date: 2026-10-21
Repo: `$CLAUDE_PROJECT_DIR`
Scope: tracked AND untracked files, INCLUDING the gitignored `*_dev/` folders, `reports/`,
`.claude/worktrees/`; EXCLUDING `node_modules/`, `.git/`, `dist/`, `build/`, `coverage/`,
`.venv/`, `__pycache__/`. The wikimem LOCAL scope, the janitor USER scope and the whole git
history were swept separately.
Nothing was modified. Nothing was committed. Nothing was staged. The only file written is this
report (`reports/` is gitignored).

## 0. THE RULE AND ITS AUTHORING HOME

Authoring home: `design/tasks/WXJTXCAY-inc5-slice2-work-order.md`, section
`### THE sectionId — THE FORMAT IS DECIDED (2026-10-20, slice 2 step 1 review) and FIXED`
(line 120; the normative format clauses are lines 124–152; the next section starts at line 156).

The home states the copy rule in two halves (line 132):

1. **Subject test** — "A DOCUMENT IS A COPY IF AND ONLY IF ITS OWN SUBJECT IS THE FORMAT —
   whatever it is called, and however it is phrased." A document that merely QUOTES the rule to
   DESCRIBE it for another subject (a commit message, a review, a report, a progress summary, a
   skill page) is NOT a copy. "A COPY THAT ALSO CARRIES PROSE ABOUT THE RULE IS STILL A COPY."
2. **Enumeration** — the home's own list puts documents in the set UNCONDITIONALLY: the spec's
   coverage-map entry, the card's requirement line, the card's STATE block, and the implementing
   module's comment. "THE ENUMERATION — NOT THE TEST — IS WHAT PUTS A DOCUMENT IN THE SET."
   The set is OPEN: "a carrier the search finds that is neither one of these four documents nor
   a copy's inline filter JOINS THE SET rather than contradicting this enumeration."

## 1. THE COPY SET — SUMMARY

**4 copy passages in 3 documents (one of which is NOT in the home's enumeration) + 1 copy to be
written (the implementing module's comment) = 5 carriers.**

| | |
|---|---|
| Existing copy passages to EDIT | **4** (in 3 files) |
| Copy to WRITE (does not exist yet) | **1** (the implementing module's comment) |
| Distinct files classified NOT-a-copy | **28** |
| Copies found by search that the home did NOT enumerate | **1** — `design/requirements/WXJTXCAY-cc-docs-increment-traps.md:40` (trap T3) — see §2.2 |

## 2. THE COPY SET — THE TABLE

### 2.1 Enumeration-named copies (the home's own list)

| # | Path | Line | Distinctive wording proving it is the format's copy |
|---|---|---|---|
| C1 | `design/requirements/WXJTXCAY-cc-docs-increment-traps.md` | **142** (the coverage-map entry, `'IDs and citations' (derivation half) -> inc 5.`) | Carries the format in its own wording: "`<pageSlug>--<pathSegment>...`, or `<pageSlug>` alone for a unit with an EMPTY heading path (the page intro)"; "pageSlug is the page's FULL CORPUS-RELATIVE PATH minus the .md extension … each segment slugified and the segments joined with `/` (the full relative path, NOT the last segment …)"; "the slug rule is pinned exactly — A-Z mapped to a-z, every character outside [a-z0-9] becomes `-`, runs collapse to one, leading/trailing `-` trimmed, ASCII ONLY"; "`_` and `~` are RESERVED MARKERS the slug rule can never produce — a STANDING CONSTRAINT on the slug function … changing that reservation is a BREAKING CHANGE to the id format"; "a heading that slugifies to nothing yields the segment `_`"; "`~2`, `~3` appended to the last segment of the SLUGGED HEADING PATH — where 'the slugged heading path' means the FULL `--`-joined chain of slugged heading segments, NOT the last segment alone and NOT the raw heading text"; the scope example "a page whose corpus-relative path is `p.md` … yields `p--a--setup`, `p--a--setup~2` and `p--b--setup` — the third unit gets NO ordinal"; "an ordinal is per full chain, never per last segment"; "DOCUMENT ORDER IS A RECORDED DEVIATION"; "NOT an inferred browser slug"; "INJECTIVE as a string"; "URL- and JSON-safe"; "THE CORPUS ROOT IS PART OF THE PAGE PART … a change to the corpus root changes every id at once"; "CHANGING THE FORMAT LATER IS A BREAKING CHANGE to the public get_claude_code_doc_content parameter: change the spec, the card and the work order in the same edit, never silently in code". It also carries the copy-criterion itself (the TWO-HALF FILTER, the UNCLASSIFIED-HIT rule) and the pointer back to the home. The entry is 11,342 characters on one line. |
| C2 | `design/tasks/TRDD-20261018_233704+0200-WXJTXCAY-add-cc-docs-search-from-the-live-claude-code-documentation-i.md` | **25** (the `STATE=` block) | "THE sectionId FORMAT IS DECIDED AND FIXED (2026-10-20): `<pageSlug>--<pathSegment>…`, where pageSlug is the page's FULL CORPUS-RELATIVE PATH minus the .md extension (each segment slugified, joined with `/`) … a unit with an EMPTY heading path (the page intro) has the id `<pageSlug>` ALONE; the slug rule reserves `_` and `~` (which it can never produce), an empty slug yields `_`, and the occurrence ordinal is `~2`, `~3` appended to the last segment of the SLUGGED HEADING PATH — where 'the slugged heading path' means the FULL `--`-joined chain of slugged heading segments (NOT the last segment alone, and NOT the raw heading text) — so two different headings that slugify alike still get distinct ids"; the scope example "`p--a--setup`, `p--a--setup~2` and `p--b--setup` — the third unit gets NO ordinal"; "THE SLUG RULE MUST NEVER EMIT `_` OR `~` — they are RESERVED MARKERS (the empty-slug placeholder and the occurrence-ordinal prefix) — and changing that reservation is a BREAKING CHANGE to the id format"; "It is URL- and JSON-safe, injective, locale-independent, and NOT an inferred browser slug". The line is 8,625 characters. |
| C3 | same card | **69** (the `IDs and citations:` requirement line and its `[AMENDED 2026-10-20: …]` bracket) | "The occurrence ordinal is keyed on the SLUGGED heading path — where 'the slugged heading path' means the FULL `--`-joined chain of slugged heading segments (NOT the last segment alone and NOT the raw heading text) — so that two different headings which slugify alike still get distinct ids. CONCRETELY: on a page whose corpus-relative path is `p.md` (so its page part is `p`), with `## Setup` twice under `## A` and once under `## B`, the ids are `p--a--setup`, `p--a--setup~2` and `p--b--setup` — the third unit gets NO ordinal, because its full chain differs"; "document order is met by the TREE's order, not by an id component — a RECORDED DEVIATION from this literal text, because a within-page positional index would change every later id when an unrelated section is added earlier". |
| C4 | the implementing module — `src/tools/cc-docs/section-tree.ts` (or wherever the implementation puts it; the Fable advisor of 2026-10-21 recommends a NEW `src/tools/cc-docs/section-id.ts`) | **does not exist yet** | See §3. The home names the module as a CATEGORY: "it is WHATEVER MODULE the implementation puts the format's rule in — if the implementation puts the rule in a `section-id.ts` rather than in `section-tree.ts`, that comment is the copy". Today `src/tools/cc-docs/section-tree.ts:80` carries ONLY the one-line pointer "The sectionId derivation is a later increment (see TRDD-WXJTXCAY)." — which states NO clause of the format, so it is NOT a copy. It is a copy TO BE WRITTEN. |

### 2.2 The OPEN-SET copy — found by search, NOT in the home's enumeration

| # | Path | Line | Why it is a copy |
|---|---|---|---|
| C5 | `design/requirements/WXJTXCAY-cc-docs-increment-traps.md` | **40** (trap **T3**, "sectionId stability") | T3's own subject IS a clause of the format — the format's STABILITY rule — not some other subject. It states the derivation inputs and the deviation: "derive from page identity + heading PATH + occurrence ordinal + document order; identical heading text under DIFFERENT parent H2s must not collide, and the same page re-fetched later must produce the same IDs (no content hash, no byte offsets). DOCUMENT ORDER IS A RECORDED DEVIATION from this literal requirement: the DECIDED format derives the id from page identity, heading path and occurrence ordinal only, and satisfies document order by the TREE's order, because a within-page positional index would change every later id when an unrelated section is added earlier — and STABILITY is the stated requirement." Under the home's own subject test ("A DOCUMENT AUTHORED ABOUT THE FORMAT IS A COPY, WHATEVER ELSE IT ALSO COVERS") this is a copy. The home's enumeration names "its coverage-map entry" as THE copy of this document; T3 is a SECOND passage of the same document stating a clause of the format, and the home explicitly says the enumeration "is NOT a closed list of carriers" and that a search-found carrier "JOINS THE SET". **An implementation changing the format must reach T3 in the same edit, or the traps file holds a precise clause in one place and a partial one in another — the exact defect the rule was written to close.** This is a judgement call, flagged as such. |

### 2.3 Kept in step, but NOT a copy (an obligation-bearing pointer)

| Path | Line | Why not a copy, but why it must still move |
|---|---|
| `design/tasks/TRDD-20261018_233704+0200-WXJTXCAY-add-cc-docs-search-from-the-live-claude-code-documentation-i.md` | **26** (the `NEXT ACTION=` field, increment (5a) slot) | Its own subject is the INCREMENT PLAN, not the format — the subject test excludes it. But it is a POINTER back to the home that states the OBLIGATIONS: "THE COPIES (5a) MUST KEEP IN STEP ARE ENUMERATED BY THE HOME, NOT GUESSED, AND THE ENUMERATION IS NOT A CLOSED COUNT: design/requirements/WXJTXCAY-cc-docs-increment-traps.md's coverage-map entry, THIS card's requirement line, THIS card's STATE block, and the implementing module's comment — the LAST OF WHICH DOES NOT EXIST YET (VERIFIED 2026-10-20: src/tools/cc-docs/section-tree.ts CARRIES ONLY THE ONE-LINE POINTER 'The sectionId derivation is a later increment (see TRDD-WXJTXCAY)' AND NO COPY OF THE FORMAT)"; "THE SET IS OPEN: BEFORE EDITING THE FORMAT, SEARCH FOR THE RULE'S WORDING, NOT FOR THE FILE LIST". It also quotes the format's stability invariant: "AN id DEPENDS ON THE PAGE, THE HEADING PATH AND THE OCCURRENCE COUNT OF THAT PATH, NEVER ON A POSITIONAL INDEX". The home's rule governs the pointers: "the copies' own pointers back to this file must be kept in step AS TO THE OBLIGATIONS THEY STATE". So it is not a copy, but an edit that changes the home's enumeration must not leave it stale. |

## 3. THE IMPLEMENTING MODULE'S COMMENT — a copy TO BE WRITTEN

Current content of `src/tools/cc-docs/section-tree.ts` line 80 (verbatim):

```
 * The sectionId derivation is a later increment (see TRDD-WXJTXCAY).
```

**Verdict: a POINTER, NOT a copy — and a copy TO BE WRITTEN, not one to edit.**

- The home defines a copy as a document "whose own subject is THE FORMAT". Line 80's subject is the
  MODULE (`section-tree.ts`): it tells a reader where the derivation lives, not what the format is.
  It states **no clause**: no `<pageSlug>`, no `--`, no `~`, no slug rule, no reserved markers, no
  ordinal scope. It fails half one of the two-half filter.
- The home's enumeration names "the implementing module's comment (created by the implementation
  step)" but qualifies: "IF THE IMPLEMENTATION HAS NOT LANDED YET, the comment does not exist and
  there is nothing to find: it is then a copy TO BE WRITTEN by that implementation, and the
  definition edit must be handed to the implementation step rather than assumed to have reached it".
- The card's NEXT ACTION field (line 26) states the same fact independently, and quotes line 80
  verbatim.
- The home names the module as a CATEGORY, not a file, so an implementation that puts the rule in a
  new `src/tools/cc-docs/section-id.ts` makes THAT file's header comment the copy. A session
  editing the definition MUST CHECK WHERE THE IMPLEMENTATION PUT IT.

Consequence for an implementation: the module's comment is a carrier that must be WRITTEN with the
format's content; and any later edit of the definition must find it wherever it was put.

## 4. FILES SEARCHED AND CLASSIFIED **NOT** A COPY — 28 distinct files

| Path | Reason |
|---|---|
| `src/tools/cc-docs/section-tree.ts:80` | One-line pointer; states no clause of the format. See §3. |
| `scripts/cc-docs-corpus-fence-scan.mjs` (**UNTRACKED** — `?? scripts/cc-docs-corpus-fence-scan.mjs` in `git status`) | Its own subject is the CORPUS FENCE MEASUREMENT (the "554" figure), not the id format. It IMPLEMENTS a slug function (`slugSegment`, lines 308–315) and comments on the aliasing rule ("A unit's heading path is slugged and joined with `--`", line 303; "the ~N mechanism handles by design", line 307; "The id depends on the PAGE, the heading path and the occurrence count of that path WITHIN THE PAGE", line 327) — prose describing the format for the measurement's subject. NOT a copy under the subject test. **DRIFT HAZARD, not a copy:** `slugSegment` here is an independent RE-IMPLEMENTATION of the slug rule (lowercase, `[^a-z0-9]`→`-`, collapse, trim) and it does NOT implement the empty-slug placeholder `_`. If the slug rule changes, this script diverges silently. Flagged for the implementer to re-check; it is not in the copy set. |
| `src/tools/cc-docs/live-index.ts:218` | "the active H2/H3 heading path" — the INDEX PARSER's topic tracking, a different heading path (the index's, not the unit's). Line 23's `CC_DOCS_BASE_PATH = '/docs/en/'` is the corpus-root constant, not the format. NOT a copy. |
| `src/schemas/cc-docs.schema.ts:22` | The `sectionId?` Zod parameter, described as "later increment(s)". PLUMBING. NOT a copy. |
| `src/tools/definitions.ts:742` | The `sectionId` property of the tool's JSON schema. PLUMBING. NOT a copy. |
| `src/tools/handlers.ts:394` | Dispatch of `validatedArgs.sectionId`. PLUMBING. NOT a copy. |
| `src/tools/cc-docs/cc-docs-handlers.ts:62,64` | Handler signature `handleGetClaudeCodeDocContent(url, _sectionId?)`; "sectionId resolution is a later increment". PLUMBING. NOT a copy. |
| `servers/apple-docs/index.js` | The generated bundle. Carries the `sectionId?` schema and `CC_DOCS_BASE_PATH`, and an UNRELATED `slugify` (lines 12225, 56615) for Apple design-doc categories. It does NOT carry `buildSectionTree` (verified: `grep -c "buildSectionTree\|section-tree"` = 0) and therefore does not carry the module's comment. Its "id format" hits (lines 24621, 24638, 24844) are `void format;` — unrelated. NOT a copy. |
| `src/tools/design-docs.ts:1801–1804, 2388` | An UNRELATED `slugify` (Apple design-doc category / platform slugs; maps `&`→`and`, empty→`resource`). NOT the format's slug rule. NOT a copy. |
| `tests/tools/cc-docs/section-tree.test.ts` | ZERO occurrences of `sectionId` (verified `grep -c sectionId` = 0). The tree's unit-shape tests assert `headingPath` arrays only. NOT a copy. |
| `tests/tools/cc-docs/live-index.test.ts:413` | "the H3's ordinal position among its OWN H2's H3s" — the INDEX TIE rule, a different ordinal. NOT a copy. |
| `tests/tools/cc-docs/tool-registration.test.ts:6,123,130–131` | Asserts the `sectionId` property EXISTS in the tool schema. PLUMBING. NOT a copy. |
| `design/tasks/WXJTXCAY-inc5-slice2-step3-work-order.md:71` | "the index is the H3's ordinal position among its H2's H3s" — the fence/parser step's tie rule. NOT a copy. |
| `design/tasks/WXJTXCAY-inc5-slice1-work-order.md` | "a markdown heading's slug is its text VERBATIM — case and punctuation preserved, NOT lowercased" — the FIXTURE's slug rule, explicitly a DIFFERENT rule. NOT a copy. |
| `docs_dev/20261021_010000+0200-wxjtxcay-measure-round-12.md:60,87,623–637,683–685` | A MEASUREMENT report that QUOTES the home's rule verbatim ("DEFINED HERE, AS THE FULL `--`-joined chain of slugged heading segments", plus the authoring-home paragraph) in order to report what the rule says. Its own subject is the measurement. A report quoting the rule for another subject. NOT a copy. |
| `docs_dev/20261020_160231+0200-inc5-slice2-step1.md:287–300` | A step-1 report carrying a SUPERSEDED PROPOSAL format: "`<pageSlug>#<ordinal>`" with "`<ordinal>` is the 1-based index of the unit in DOCUMENT ORDER within the page" and "the last path segment of the page URL with its extension removed, lowercased, non-alphanumerics collapsed to `-`". This is the shape the format LATER REJECTED (no positional index; full relative path). Its own subject is the step-1 work. NOT a copy — and NOT a stale copy to fix either (it is explicitly a "proposal only, NOT implemented here"). |
| `docs_dev/20261020_165458+0200-inc5-slice2-step2.md:200–201` | "sectionId derivation: NOT implemented." A progress note about another subject. NOT a copy. |
| `docs_dev/20261020_223000+0200-wxjtxcay-measurement-correction-proposal.md:9,56,76` | A measurement-correction proposal; it RECORDS the copy classification ("its comment states NO clause of the format's rule") rather than restating the format. NOT a copy. |
| `docs_dev/trdd-wxjtxcay-increment5-workorder.md:17` | States the id's FOUR INPUTS ("page identity (canonical URL), heading path, occurrence ordinal among duplicate heading paths, and document order") — the CARD's requirement text, not the DECIDED format (no `pageSlug`, no `pathSegment`, no reserved markers, no ordinal-scope example). Its subject is the increment's work. NOT a copy. |
| `docs_dev/trdd-wxjtxcay-increment2-20261019-190200.md:11,23,75` | The increment-2 report; "Direct read by sectionId (sectionId param is accepted and currently ignored)". NOT a copy. |
| `docs_dev/TRDD-WXJTXCAY-candidate.md:45,52,55,67,75` | A card RECOVERY SNAPSHOT taken BEFORE the format was decided (verified: 0 occurrences of `pageSlug` / `pathSegment`). Subject: the card's recovery. NOT a copy. |
| `docs_dev/TRDD-WXJTXCAY-corrupt-backup.md:46,58,65,68,80,88` | Same — a pre-decision card snapshot (0 × `pageSlug` / `pathSegment`). NOT a copy. |
| `docs_dev/cc-docs-trdd-recovery/design/tasks/TRDD-20261018_233704+0200-WXJTXCAY-…md:45,52,55,67,75` | Same — a pre-decision card snapshot (0 × `pageSlug` / `pathSegment`). NOT a copy. |
| `reports/advisor/20261019_235900+0200-cc-docs-remaining-architecture.md:79,263,277` | An advisor report quoting "page identity, heading path, occurrence ordinal, and document order" — the CARD's requirement text, for the increment's subject. It PREDATES the decided format (no `pageSlug`, no reserved markers, no `p--a--setup`). NOT a copy. |
| `reports/workers/20261021_024500+0200-advisor-5a-sectionid.md:44,94,110,115,119` | The Fable advisor's 5a report. It enumerates what the module's comment must contain (the format's clauses) — a REPORT ABOUT the format for the increment's subject, not a document whose subject IS the format. A report quoting the rule for another subject. NOT a copy. (It is the strongest candidate for a future "design note about the format" — if a session writes a format-decision record as a standing document, THAT would be a copy under the worked cases.) |
| `reports/workers/20261021_025000+0200-sectionid-copy-census.md` | The earlier census report of the same subject. A report about the format for the census's subject. NOT a copy. |
| `tests_dev/section-tree.test.ts.wip:1–22,169–209` | A WIP test file whose header states the PRE-DECISION contract ("sectionId derived from page identity (canonical URL), heading path, occurrence ordinal among duplicate heading paths, and document order") and whose assertions are behavioural, not format prose. Subject: the tree's tests. NOT a copy. |
| `.claude/worktrees/agent-ac3f03c3ab2aabb27/design/tasks/TRDD-20261018_233704+0200-WXJTXCAY-…md:46,58,65,68,80,88` | An agent worktree's snapshot of the card as it was BEFORE the format was decided (verified: 0 × "FORMAT IS DECIDED", 0 × `pageSlug` / `pathSegment`). NOT a copy. |
| `src/utils/constants.ts`, `tests/tools/search-parser.test.ts` | "the format" in an unrelated sense (message format). NOT a copy. |
| `skills/` (the whole tree) | ZERO occurrences of `sectionId` / `pageSlug` (verified). No format wording. NOT a copy. |

**Scope sweeps that found nothing** (recorded so a later session need not repeat them):

- LOCAL wikimem scope for this project (`~/.claude/projects/<this-project-slug>/`, the machine-private
  notes dir): 0 hits for `sectionId` / `pageSlug` / `pathSegment` / `ordinal`. Only 4 files live
  there (`MEMORY.md`, `apple-docs-mcp-local-overview.md`, `fastedit-bugs-go-to-fastedit-repo.md`,
  `memory-reorg-proposed.md`).
- USER scope (the janitor plugin's fixed data dir and the `~/.claude/ai-maestro-janitor-memory/`
  mirror): 0 hits for `pageSlug` / `pathSegment`.
- PROJECT scope (`<repo>/.claude/project/…`): the directory does not exist in this repo.
- `.claude/worktrees/` — only the card snapshot above.
- Git history: every revision ever containing `pageSlug` / `pathSegment` carries them in EXACTLY three files — `design/requirements/WXJTXCAY-cc-docs-increment-traps.md`, `design/tasks/TRDD-20261018_233704+0200-WXJTXCAY-add-cc-docs-search-from-the-live-claude-code-documentation-i.md`, `design/tasks/WXJTXCAY-inc5-slice2-work-order.md`. No fourth file in history ever carried the format. The current HEAD is `3dc8314`.

## 5. THE SEARCH — COMMANDS AND HIT COUNTS

Run from the repo root. `grep -rInI` (line numbers) / `grep -rlIi` (file names), `-i` for the
case-insensitive variants. Excludes: `--exclude-dir=node_modules --exclude-dir=.git
--exclude-dir=dist --exclude-dir=build --exclude-dir=coverage --exclude-dir=.venv
--exclude-dir=__pycache__`.

### 5.1 Per-term counts (whole repo, tracked + untracked + gitignored)

| Search term | matching lines | matching files | files |
|---|---|---|---|
| `pageSlug` | 5 | 3 | home, traps, card |
| `pathSegment` | 4 | 3 | home, traps, card |
| `occurrence ordinal` | 10 | 3 | home, traps, card |
| `slugified heading path` | 0 | 0 | — (the phrase never appears verbatim; `SLUGGED HEADING PATH` does) |
| `EMPTY HEADING PATH` | 1 | 3 | home, traps, card |
| `reserved marker` | 1 | 3 | home, traps, card |
| `ordinal counts` | 2 | 1 | home |
| `slug rule` | 7 | 3 | home, traps, card |
| `FULL `--`-joined chain` | 4 | 3 | home, traps, card |
| `p--a--setup` | 4 | 3 | home, traps, card |
| `example-workflows~2` | 3 | 2 | home, traps |
| `per full chain` | 2 | 2 | home, traps |
| `RESERVED MARKERS` | 2 | 3 | home, traps, card |
| `INJECTIVE` | 2 | 3 | home, traps, card |
| `corpus-relative path` | 5 | 3 | home, traps, card |
| `RECORDED DEVIATION` | 7 | 3 | home, traps, card |
| `inferred browser slug` | 5 | 3 | home, traps, card |
| `URL- and JSON-safe` | 2 | 3 | home, traps, card |
| `empty-slug` | 2 | 2 | card, home |
| `FORMAT IS DECIDED` | 8 | 3 | home, traps, card |
| `slugSegment` | 2 | 1 | `scripts/cc-docs-corpus-fence-scan.mjs` |

### 5.2 The COMBINED CENSUS COMMAND (one line, whole repo)

```bash
cd $CLAUDE_PROJECT_DIR && \
grep -rIn --exclude-dir=node_modules --exclude-dir=.git --exclude-dir=dist --exclude-dir=build \
  --exclude-dir=coverage --exclude-dir=.venv --exclude-dir=__pycache__ \
  -E "pageSlug|pathSegment|occurrence ordinal|slugified heading path|EMPTY HEADING PATH|reserved marker|ordinal counts|slug rule|FULL \`--\`-joined chain|p--a--setup|example-workflows~2|per full chain|RESERVED MARKERS|INJECTIVE|corpus-relative path|RECORDED DEVIATION|inferred browser slug|URL- and JSON-safe|empty-slug|FORMAT IS DECIDED" .
```

Hit count for the combined command: **29 matching lines across 3 files** —

* `design/tasks/WXJTXCAY-inc5-slice2-work-order.md` — 23 lines (the HOME; the definition, not a copy)
* `design/tasks/TRDD-20261018_233704+0200-WXJTXCAY-add-cc-docs-search-from-the-live-claude-code-documentation-i.md` — 4 lines (25, 26, 41, 69)
* `design/requirements/WXJTXCAY-cc-docs-increment-traps.md` — 2 lines (40, 142)

### 5.3 The BROAD sweep (the one that finds the open set)

The combined command above is too narrow: it finds only the three enumerated documents. The broad
sweep is what surfaced the open-set case and the non-copy carriers. It was run as:

```bash
cd $CLAUDE_PROJECT_DIR && \
grep -rlIi --exclude-dir=node_modules --exclude-dir=.git --exclude-dir=dist --exclude-dir=build \
  --exclude-dir=coverage --exclude-dir=.venv --exclude-dir=__pycache__ \
  -e "sectionId" -e "pageSlug" -e "occurrence ordinal" -e "slug rule" -e "EMPTY HEADING PATH" \
  -e "the ordinal counts" -e "reserved marker" -e "slugify" -e "heading path" -e "slugified" \
  -e "headingPath" -e "ordinal" -e "EMPTY SLUG" -e "corpus-relative" -e "slugSegment" .
```

Broad-sweep file list (16 files) and its verdict:

| file | verdict |
|---|---|
| `design/tasks/WXJTXCAY-inc5-slice2-work-order.md` | HOME (definition) |
| `design/requirements/WXJTXCAY-cc-docs-increment-traps.md` | **COPY** (lines 40, 142) |
| `design/tasks/TRDD-20261018_233704+0200-WXJTXCAY-…md` | **COPY** (lines 25, 69) + pointer (26) |
| `design/tasks/WXJTXCAY-inc5-slice2-step3-work-order.md` | NOT a copy |
| `scripts/cc-docs-corpus-fence-scan.mjs` | NOT a copy (drift hazard) |
| `servers/apple-docs/index.js` | NOT a copy |
| `src/schemas/cc-docs.schema.ts` | NOT a copy |
| `src/tools/cc-docs/cc-docs-handlers.ts` | NOT a copy |
| `src/tools/cc-docs/live-index.ts` | NOT a copy |
| `src/tools/cc-docs/section-tree.ts` | NOT a copy (pointer only) |
| `src/tools/definitions.ts` | NOT a copy |
| `src/tools/design-docs.ts` | NOT a copy |
| `src/tools/handlers.ts` | NOT a copy |
| `tests/tools/cc-docs/live-index.test.ts` | NOT a copy |
| `tests/tools/cc-docs/section-tree.test.ts` | NOT a copy |
| `tests/tools/cc-docs/tool-registration.test.ts` | NOT a copy |

### 5.4 Variant terms also run (all returned only files already listed above)

`"slugified"` · `"slugifies"` · `"slug rule"` / `"SLUG RULE"` · `"reserved"` · `"corpus-relative"` ·
`"CC_DOCS_BASE_PATH"` · `"A-Z to a-z"` · `"non-alphanumeric"` · `"page part"` / `"PAGE PART"` ·
`"leading and trailing"` · `"runs of"` · `"slugSegment"` · `"toSlug"` (0) · `"slug segment"` (0) ·
`"EMPTY SLUG"` · `"EMPTY-SLUG"` · `"ordinal scope"` · `"id format"` / `"ID FORMAT"` ·
`"section-id"` (home only) · `"sectionId format"` · `"the format"` · `"FORMAT"` (broad — 100+ files,
all irrelevant) · `"DEFINED HERE"` · `"AUTHORING HOME"` · `"COPIES OF IT"` · `"copy rule"` ·
`"two-half"` / `"TWO-HALF"` · `"UNCLASSIFIED HIT"` · `"sectionId derivation"` ·
`"the sectionId derivation is a later increment"`.

The four "pointer wording" terms (`AUTHORING HOME`, `COPIES OF IT`, `two-half`, `UNCLASSIFIED HIT`)
each return exactly the three enumerated documents — the copy CRITERION itself has no carrier
outside them.

### 5.5 Scope / history / worktree sweeps

```bash
grep -rlIi -e "pageSlug" -e "pathSegment" -e "sectionId" ~/.claude/projects/<project-slug>/  # 0 files
grep -rlIi -e "pageSlug" -e "pathSegment" ~/.claude/plugins/data/ai-maestro-janitor-ai-maestro-plugins/ ~/.claude/ai-maestro-janitor-memory/  # 0 files
grep -rlIi -e "pageSlug" -e "pathSegment" .claude/worktrees/     # 1 file (the pre-decision card snapshot)
git rev-list --all | while read c; do git grep -lI -e "pageSlug" $c -- 2>/dev/null; done | sort -u   # 3 paths, ~30 revisions
```

The history sweep is conclusive: `pageSlug` / `pathSegment` have only ever lived in the three
documents named above. The traps file's own near-deletion incident (card line 41) records that the
format record in the traps file was once deleted and caught by a grep for "THE sectionId FORMAT IS
DECIDED AND FIXED" against the working file (0) versus git HEAD (1) — that grep is the cheapest
re-run tripwire for this rule.

## 6. THE SET, FOR AN IMPLEMENTATION TO UPDATE IN ONE EDIT

**Existing copies to EDIT — 4 passages / 3 documents:**

1. `design/requirements/WXJTXCAY-cc-docs-increment-traps.md:142` — coverage-map entry (C1)
2. `design/requirements/WXJTXCAY-cc-docs-increment-traps.md:40` — trap T3 (C5, **open set**)
3. `design/tasks/TRDD-20261018_233704+0200-WXJTXCAY-add-cc-docs-search-from-the-live-claude-code-documentation-i.md:25` — STATE block (C2)
4. `design/tasks/TRDD-20261018_233704+0200-WXJTXCAY-add-cc-docs-search-from-the-live-claude-code-documentation-i.md:69` — requirement line (C3)

**Copy to WRITE — 1 carrier:**

5. the implementing module's header comment — `src/tools/cc-docs/section-tree.ts`, or a new
   `src/tools/cc-docs/section-id.ts` if the implementation creates one (C4)

**Kept in step, not a copy — 1 pointer:**

6. `design/tasks/TRDD-20261018_233704+0200-WXJTXCAY-add-cc-docs-search-from-the-live-claude-code-documentation-i.md:26` — the NEXT ACTION / increment-(5a) field

**Authoring home (the definition itself — not a copy to edit):**
`design/tasks/WXJTXCAY-inc5-slice2-work-order.md:120–155`.

**Re-check after landing, not a copy:** `scripts/cc-docs-corpus-fence-scan.mjs` (`slugSegment`,
lines 308–315) re-implements the slug rule independently and will drift if the rule changes.
