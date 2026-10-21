# INC 5a — the sectionId DERIVATION (TRDD-WXJTXCAY)

Repo: THIS repository, wherever it is checked out — ALL PATHS BELOW ARE RELATIVE TO THE REPO ROOT. NEVER hardcode a machine-specific absolute path into any file, and never `cd` into a directory to reach a path.
Card: design/tasks/TRDD-20261018_233704+0200-WXJTXCAY-add-cc-docs-search-from-the-live-claude-code-documentation-i.md
FORMAT HOME (MANDATORY reading, and the AUTHORITY for the format): design/tasks/WXJTXCAY-inc5-slice2-work-order.md, section "### THE sectionId — THE FORMAT IS DECIDED (2026-10-20, slice 2 step 1 review) and FIXED" (line 120; the normative clauses are lines 124–152).
Spec (MANDATORY reading): design/requirements/WXJTXCAY-cc-docs-increment-traps.md — the coverage-map entry and trap T3.
PRECEDENCE: where this work order and the format home differ, THE FORMAT HOME GOVERNS. The format is DECIDED and FIXED: it is NOT a free parameter, and this work order does NOT redesign it. This file restates the format's clauses so that the step can be worked from alone; it is a restatement, not a second authority.

## IS THIS WORK ORDER A COPY OF THE FORMAT? NO — AND WHY THAT MATTERS

By the format home's own criterion ("A DOCUMENT IS A COPY IF AND ONLY IF ITS OWN SUBJECT IS THE FORMAT"), THIS DOCUMENT IS NOT A COPY: its subject is the increment (5a) — the implementation step — and the format appears in it as a restatement for operational use. The format home's worked case names this shape exactly: "a document whose subject is the INCREMENT and that quotes the format inside it — a progress report, a review, an increment summary — is NOT a copy". SO THE COPY SET IS NOT ENLARGED BY THIS FILE.

The rule that WOULD make a document a copy is stated here so a future editor does not create one by accident: a document AUTHORED ABOUT THE FORMAT (a format decision record, a format note, a second page whose subject is the id format) IS a copy, whatever else it covers, and must be brought in step with the home in the same edit. A report, a review, a commit message or a progress summary that QUOTES the format for another subject is not.

## THE COPY SET — searched for the RULE'S WORDING, not for a file list

The format home's rule: "BEFORE EDITING IT, FIND EVERY COPY: the copies are a growing SET, not a fixed count, so do not trust a number or a list — SEARCH FOR THE RULE'S WORDING, not for the file list, and add whatever you find (a source comment in the implementing module, a memory note, a skill document) to the set."

THE SEARCH THAT WAS RUN, AND WHAT IT FOUND (this is the reproducible part; re-run it before editing the format again):

```bash
cd /Volumes/EmaUITEK4TBSSD/PROJECTS/apple-docs-mcp && \
grep -rInI --exclude-dir=node_modules --exclude-dir=.git --exclude-dir=dist --exclude-dir=build \
  --exclude-dir=coverage --exclude-dir=.venv --exclude-dir=__pycache__ \
  -e "pageSlug" -e "pathSegment" -e "SLUGGED HEADING PATH" -e "slugged heading path" \
  -e "RESERVED MARKERS" -e "reserved marker" -e "EMPTY SLUG" -e "empty-slug" \
  -e "FULL \`--\`-joined chain" -e "per full chain" -e "p--a--setup" -e "p--b--setup" \
  -e "AUTHORING HOME" -e "COPIES OF IT" .
```

It returns exactly THREE files, and the census in reports/workers/20261021_033000+0200-sectionid-copy-census.md agrees (verified, not trusted). The set, with each passage's line:

| # | Path | Line | What it is |
|---|---|---|---|
| HOME | design/tasks/WXJTXCAY-inc5-slice2-work-order.md | 120–155 | the AUTHORING HOME — the definition itself; NOT a copy to edit |
| C1 | design/requirements/WXJTXCAY-cc-docs-increment-traps.md | 142 | the coverage-map entry (spec copy) |
| C5 | design/requirements/WXJTXCAY-cc-docs-increment-traps.md | 40 | trap T3 — an OPEN-SET copy, found by the search and NOT in the home's enumeration |
| C2 | design/tasks/TRDD-20261018_233704+0200-WXJTXCAY-…md | 25 | the card's `STATE=` block |
| C3 | design/tasks/TRDD-20261018_233704+0200-WXJTXCAY-…md | 76 | the card's `IDs and citations:` requirement line (line 76 in the working tree; the census records 69, which is a STALE line number — the passage was renumbered by later card edits) |
| C4 | src/tools/cc-docs/section-id.ts | the module header comment | THE COPY (5a) WRITES — it exists (committed in 41cbe48) |

THE CENSUS'S ONE MIS-CLASSIFICATION TO CORRECT: the census records C3 at line 69. The requirement line is at line 76 in the working tree as of 2026-10-21. The census's line numbers for the OTHER passages are correct (C1 at 142, C5 at 40, C2 at 25). This is a LINE-NUMBER staleness, not a mis-classification of a passage: the census's judgement about WHICH passage is a copy is right.

WHAT THE SEARCH DID NOT FIND, AND WHY THAT IS A FINDING, NOT AN ABSENCE: the census recorded a fifth carrier — scripts/cc-docs-corpus-fence-scan.mjs, whose `slugSegment` (lines 308–315) is an INDEPENDENT RE-IMPLEMENTATION of the slug rule. The wording search above does not hit it, because the script comments on the ALIASING rule and the id's dependence on the page and the occurrence count, not on the format's wording. It is NOT a copy under the home's subject test (its subject is the corpus fence measurement), but it IS A DRIFT HAZARD: it re-implements the slug rule WITHOUT the empty-slug placeholder `_`. A session that changes the slug rule must re-check that script. It is NOT in (5a)'s scope to change it, and (5a) does not change the slug rule.

## WHAT (5a) DELIVERS — AND WHAT IT DOES NOT

DELIVERS: the sectionId DERIVATION, as a PURE module, with its tests, and the module's header comment (C4).

DOES NOT DELIVER, and the reasons are recorded so a later session does not read their absence as an oversight:
- the raw h2/h3 (MDX element) recognition and the explicit-anchor capture — that is (5b);
- the residual fence defect's fix — that is (5c);
- the `get_claude_code_doc_content { url, sectionId? }` consumption — that is (6);
- the PAGE-INTRO unit — the tree produces no unit with an empty heading path today, and the intro unit's BYTE-RANGE convention is unspecified (an intro unit has no heading line, so the tree's "range covers the heading line AND the body" convention does not apply to it). Inventing one here would be a tree-shape decision taken in the wrong step. The derivation MUST still implement the empty-heading-path id shape (`<pageSlug>` ALONE), because the format mandates it and (5b)/(6) may add the unit; the id shape is RESERVED whether or not the tree currently produces it.
- attaching ids to units: `SectionUnit` does NOT gain a `sectionId` field in (5a), and `buildSectionTree`'s signature does NOT change. The derivation's input is the page's corpus-relative path plus the units' heading paths — the path is not derivable from page text, so the tree would have to grow a parameter it has no use for today. The field lands with (6), the first consumer that resolves an id against a tree.
- the bundle rebuild is NOT (5a)'s work: the new module is not imported by any entry point in (5a), so `servers/apple-docs/index.js` does not change. (The bundle-freshness test compares a fresh build with the committed bundle; a module no entry point imports is not in the bundle, so the bundle stays fresh.)

## THE MODULE

- NEW FILE: src/tools/cc-docs/section-id.ts. The derivation does NOT go inside section-tree.ts: the tree is the increment's hardest-won artefact and is about TREE SHAPE, while this is a pure string-to-string rule with a different input surface (a page path, not page text). The format home's copy rule already anticipates this — it names the module as a CATEGORY ("it is WHATEVER MODULE the implementation puts the format's rule in — if the implementation puts the rule in a `section-id.ts` rather than in a `section-tree.ts`, that comment is the copy").
- PURE: no network, no filesystem, no clock, no locale dependence. Same input ⇒ same output, on every machine. Locale-INDEPENDENT casing and comparison only: never `toLocaleLowerCase`, never `localeCompare`, never a `String.normalize` whose result depends on the ICU build.
- IMPORT `CC_DOCS_BASE_PATH` from src/tools/cc-docs/live-index.ts — do NOT duplicate the literal `'/docs/en/'`. That import is a CONSTANT-ONLY, side-effect-free dependency (live-index.ts has no top-level side effect); the alternative, moving the constant to its own module and re-exporting it, is the fallback if a reviewer objects.
- DO NOT reuse src/tools/design-docs.ts's `slugify`: it is a DIFFERENT rule (it maps `&` to `and` and falls back to `'resource'` for an empty slug). The decided format maps `&` to `-` and uses `_` as the empty-slug placeholder. Reusing it would silently change every id.
- THE PER-PAGE OCCURRENCE-ORDINAL COUNTER IS OWNED BY THE DERIVATION, not by the tree. The ordinal counts occurrences of the SLUGGED HEADING PATH within the page, so a single-unit function cannot know it: the counter is PAGE-level state. The tree stays a pure function of page text.
- The derivation loops over the heading path array; it does NOT special-case depth. The tree only produces paths of length 1 or 2 today, but the format is written for "one pathSegment per level of the unit's HEADING PATH", and (5b) or a future H4 support must not need a rewrite.
- The slug is applied to the heading's RAW text (after the hashes, trimmed). Markdown inline markup is NOT stripped — a heading ``## `code` **bold** `` slugifies to `code-bold`. The format says nothing about stripping markup, so stripping it would change every id and is out of scope. This is a REAL corpus exposure (the corpus pages are MDX with inline code in headings) and is stated as a LIMIT in the module's comment.

## THE FORMAT — AS IMPLEMENTED (a restatement of the home, not a redesign)

- `<pageSlug>` ALONE for a unit with an EMPTY heading path; otherwise `<pageSlug>--<pathSegment>--<pathSegment>…`.
- `pageSlug` = the page's FULL CORPUS-RELATIVE PATH minus the `.md` extension; each path segment slugified; the segments joined with `/`. The FULL relative path, NOT the last segment alone: two pages can share a last segment (`plugin/overview.md` and `overview.md`) and an id built from the last segment would collide across pages.
- The corpus root is `/docs/en/`: it is stripped when the path starts with it, and the WHOLE path is used otherwise, so the rule is TOTAL and has no undefined case.
- One `pathSegment` per level of the heading path, outermost first, each the heading's text slugified, joined by `--`.
- THE SLUG RULE, PINNED: A-Z mapped to a-z; every character outside `[a-z0-9]` becomes `-`; runs of `-` collapse to one; leading and trailing `-` trimmed; ASCII ONLY (a non-ASCII character such as `é` becomes `-`, never `e`). The rule is applied to each path segment of the page and to each heading SEPARATELY, never to a joined string.
- `_` and `~` are RESERVED MARKERS the slug rule can NEVER produce — `_` is the empty-slug placeholder, `~` prefixes the occurrence ordinal. This is a STANDING CONSTRAINT ON THE SLUG FUNCTION, not a property of the current rule: if a future change to the slug rule emitted either, every id on the corpus would silently change meaning. Changing the reservation is a BREAKING CHANGE to the id format, exactly like changing the format itself.
- An EMPTY SLUG (a heading whose text slugifies to nothing, e.g. `## !!!`) yields the segment `_`, NOT an empty segment. The placeholder still counts as a segment: it participates in the chain and in the ordinal counting.
- THE OCCURRENCE ORDINAL: `~2`, `~3`, … appended to the LAST segment of the FULL `--`-joined chain of SLUGGED heading segments (NOT the last segment alone, NOT the raw heading text). An ordinal is PER FULL CHAIN, never per last segment. The ordinal is attached to the last segment, not appended as a trailing `--` element: `p--a--setup~2`, never `p--a--setup--~2`.
- THE WORKED EXAMPLE, WHICH THE TEST MUST ASSERT EXACTLY: on a page whose corpus-relative path is `p.md` (so its page part is `p`), with `## Setup` twice under `## A` and once under `## B`, the ids are `p--a--setup`, `p--a--setup~2` and `p--b--setup` — the third unit gets NO ordinal, because its full chain differs.
- The id is safe in a URL fragment and in JSON, and is INJECTIVE as a string: within a page, (slugged path, occurrence ordinal) is unique by construction; across pages, the page part is the full corpus-relative path, which is unique within the corpus. The id does NOT DECODE the heading text, which the slug necessarily loses.
- DOCUMENT ORDER IS A RECORDED DEVIATION: the ids do NOT sort into document order, and no id component carries one. Document order is satisfied by the TREE's order. THE REASON IS STABILITY: a within-page positional index would change every later id when an unrelated section is added earlier. A stable id and a string-sortable id are mutually incompatible in general, and STABILITY is the stated requirement. THE ONE EXCEPTION, STATED: adding a unit whose SLUGGED path ALIASES an existing one (two different heading texts with the same slug) shifts the ordinals within that aliasing group, because the ordinal counts the slugged path.
- The id is NOT an inferred browser slug: the fragment is SYNTHETIC and always resolvable by the tool.
- THE CORPUS ROOT IS PART OF THE PAGE PART, and that is a CONSCIOUS TRADE: a change to the corpus root changes EVERY id at once, because a path that does not name its root cannot distinguish two pages differing only in the root. It is a corpus-WIDE event, not a per-page one.

## THE COPY (5a) WRITES — C4, the module's header comment

The module's header comment IS a copy, and it must carry the format's clauses, not merely point at them. It must state: the format's shape; the slug rule; the reserved markers; the empty-slug placeholder; the occurrence ordinal AND ITS SCOPE (the full slugged chain); the document-order DEVIATION; the stability rule and its one exception; the corpus-root trade; and the pointer to the format home, saying that this comment IS a copy of it and that a change to the definition must reach every copy in the same edit. It must ALSO state the two limits the tree imposes today (no page-intro unit yet; the slug applies to raw heading text, markup not stripped), so a consumer does not discover them.

## SCOPE — exactly these files, nothing else

1. src/tools/cc-docs/section-id.ts (NEW)
2. tests/tools/cc-docs/section-id.test.ts (NEW)
3. src/tools/cc-docs/section-tree.ts — the ONE-LINE POINTER at line 80 ONLY, and nothing else in the file
4. design/tasks/WXJTXCAY-inc5-slice2-work-order.md — the TESTS bullet (see below) and nothing else
5. design/requirements/WXJTXCAY-cc-docs-increment-traps.md — the copies C1 (line 142) and C5 (line 40), IF the implementation's clauses differ from them
6. design/tasks/TRDD-20261018_233704+0200-WXJTXCAY-…md — the copies C2 (line 25) and C3 (line 76), IF the implementation's clauses differ from them
7. design/tasks/WXJTXCAY-inc5a-work-order.md (THIS FILE)

NOT IN SCOPE: src/index.ts, the MCP schema, the tool definitions, the handlers, any other file under src/tools/, the bundle, the skills, the corpus scan script.

## THE COPIES — WHAT TO EDIT AND WHAT TO LEAVE

THE RULE: (5a) DOES NOT CHANGE THE FORMAT. It implements it. So the four existing copies (C1, C5, C2, C3) need NO EDIT for the format's sake — they already state the format, and the implementation is built to match them. But the copy rule is not "leave them alone": it is "a change to the definition must reach EVERY COPY IN THE SAME EDIT". The format is NOT changed here, so NO copy of the format is edited for the format's sake.

WHAT IS EDITED, AND WHY:
- C4, the module's header comment — it is a copy TO BE WRITTEN, and it is written to MATCH the format's content rule. THIS IS THE EDIT THAT (5a) MAKES TO THE COPY SET.
- The card's NEXT ACTION field (line 26) is a POINTER, not a copy, but it states a claim that (5a) makes STALE: it says the implementing module's comment "DOES NOT EXIST YET" and that the implementation "is NOT written". After (5a) lands, both are false. A stale resume point is a defect in the same class the copy rule exists to prevent, so this field IS updated — in the same edit — to record that (5a) landed and to point at the next step. The pointer's OWN OBLIGATIONS (which copies to keep in step) are stated in it and are kept in step.
- The format home's TESTS bullet, which currently ends "the ids sort into document order" — see below.

THE CARD'S LINE 26 AND THE TRAPS FILE'S OWN COPY-CLAUSE: any edit to the card MUST go through `trddgrep` (PRRD G12.1: every write to a TRDD goes through the tool; hand edits are forbidden). The traps file is a REQUIREMENTS file, not a TRDD card — `prrdgrep`/`specgrep` do not have a corpus at this repo's `design/requirements/` (verified: both report "no corpus at"), so that file is edited with `fastedit`, as the other requirement-side edits in this repo are.

## THE TESTS BULLET IN THE FORMAT HOME — THE PROSE THAT CONTRADICTS THE FORMAT

The format home's TESTS section (line 176) ends its bullet with "the ids sort into document order". That CONTRADICTS the home's own RECORDED DEVIATION (line 139: "DOCUMENT ORDER — RECORDED DEVIATION FROM THE CARD'S LITERAL REQUIREMENT TEXT, DECIDED: … document order by the TREE's order (the units are in document order; the heading path segments are in document order), NOT by an id component").

JUDGEMENT, STATED EXPLICITLY: the phrase is NOT shorthand for the deviation — under the decided format it is FALSE, and a test asserting it would fail. The ids of a parent (`p--a`) and a child (`p--a--b`) happen to sort correctly, but ids from unrelated paths interleave arbitrarily under a plain string sort, because the `--` separator is ambiguous against a slug's own `-`. So the bullet is CORRECTED IN THE SAME EDIT THAT WRITES THE MODULE: the required test is that the ids are ASSIGNED in the tree's document order, not that they SORT into it.

THE BULLET IS IN THE BLOCK THE SAME DOCUMENT ALREADY CORRECTED: the same line carries the note "THE sectionId-STABILITY TESTS BELOW BELONG TO INCREMENT (5a), NOT TO THIS WORK ORDER". So the correction is a one-clause edit to a bullet (5a) now owns, and it makes the home agree with itself. It is NOT a change to the FORMAT: the format's deviation statement stays exactly as it is, and the bullet is corrected to state the deviation instead of to contradict it.

## THE TESTS

- tests/tools/cc-docs/section-id.test.ts (NEW). Describe block: 'TRDD-WXJTXCAY increment 5a — sectionId derivation'. One rule per `it`, following the sibling cc-docs test files' style. At minimum:
  - the WORKED EXAMPLE, asserted EXACTLY: `p--a--setup`, `p--a--setup~2`, `p--b--setup` for a page `p.md` with `## Setup` twice under `## A` and once under `## B`;
  - the EMPTY heading path yields `<pageSlug>` ALONE, with NO `--`;
  - the page part is the FULL corpus-relative path, so two pages sharing a last segment get DIFFERENT ids;
  - the corpus root is stripped when present, and the WHOLE path is used otherwise (the rule is total);
  - the slug rule: A-Z→a-z; every character outside `[a-z0-9]`→`-`; runs collapse; leading/trailing `-` trimmed; a non-ASCII character such as `é` becomes `-`, never `e`;
  - an EMPTY slug yields `_`, and `_` does not alias an ordinary heading;
  - the ordinal fires on the FULL slugged chain, so two DIFFERENT heading texts that slugify alike (`## C++` and `## C#`, both `c`) get DISTINCT ids;
  - the ordinal is attached to the LAST segment (`p--a--setup~2`, never `p--a--setup--~2`);
  - a naturally-numbered heading is not confused with an ordinal: `## Example workflows 2` slugifies to `example-workflows-2`, NOT `example-workflows~2`;
  - the id is stable: adding an unrelated section elsewhere on the page does not change an existing unit's id;
  - the ids are ASSIGNED in the tree's document order (the ids ARRAY follows the units' order) — and the test does NOT assert that the ids sort into document order, because that is FALSE under the decided format;
  - the id is URL- and JSON-safe: no spaces, no `#`, no character needing escaping.
- A DRIFT-CHECK TEST: a test that FAILS if the format's clauses and the copies diverge. It reads the module's own header comment and the copies, and asserts the presence of the load-bearing tokens the rule depends on. THE CHECK IS PASSAGE-SCOPED: each copy is EXTRACTED from its file (the module's header comment; the home's format section; the coverage-map entry's line; trap T3's line; the card's STATE block; the card's requirement line; the (5a) work order's format section) and the tokens are asserted on THAT text, so a token surviving in one copy cannot satisfy another. The token set is the one measured in this work order's copy section — the tokens that appear in EVERY copy passage: `occurrence ordinal`, `RECORDED DEVIATION`, `TREE`, `stability`, `DOCUMENT ORDER`, `ordinal`, `heading path`. Plus, in the module's comment alone, the tokens that make its copy SUBSTANTIVE rather than a pointer: `pageSlug`, `pathSegment`, `A-Z`, `a-z0-9`, `ASCII`, `RESERVED MARKERS`, `slugifies to nothing`, `FULL \`--\`-joined chain`, `per full chain`, `p--a--setup`, `p--a--setup~2`, `p--b--setup`, `inferred browser slug`, `injective`, `URL- and JSON-safe`, `locale-independent`, `corpus root`, `BREAKING CHANGE`, and the path to the format home.

WHY THE DRIFT CHECK IS A TEST AND NOT A REVIEW: the copy rule is an EDITORIAL obligation, and an editorial obligation decays the first time one side is edited alone. The test turns "the copies must match" into a FAILING TEST, which is the only mechanical guard against the exact defect the rule exists to prevent. It is a REAL test — it reads files from the repo, no mocks, no network.

THE DRIFT CHECK'S OWN HONESTY: it asserts TOKEN PRESENCE, not semantic identity. A copy that keeps every token but reverses a clause would pass it. That is the accepted limit of a mechanical check, and it is stated here so a later reader does not mistake it for more than it is. The token set is deliberately drawn from the tokens MEASURED in this work order's copy section, not invented — a token that no copy carries would make the check assert a NEW requirement rather than a shared one.

THE DRIFT CHECK IS PASSAGE-SCOPED, NOT FILE-SCOPED, AND THAT WAS CORRECTED AFTER A MEASURED DEFECT. The first version of the check read each copy's WHOLE FILE and looked for the tokens there, so a token that survived only in trap T3 also satisfied the coverage-map entry — the check would have passed a corpus in which the coverage-map entry had lost the clause and trap T3 had kept it, which is exactly the divergence the copy rule exists to prevent. The check now EXTRACTS each copy's passage (the module's HEADER COMMENT; the home's format section; the coverage-map entry's single line; trap T3's single line; the card's STATE block; the card's requirement line; the (5a) work order's format section) and asserts the tokens on THAT text. THE EVIDENCE THAT THE CORRECTED CHECK WORKS, BY MUTATION: renaming `RECORDED DEVIATION` to `RECORDED DEVIAT` in trap T3's line alone FAILS the test with the message `trap T3 is missing the shared token "RECORDED DEVIATION"` (1 failed, 16 passed); the same rename in the card's requirement line alone FAILS it with `the card's requirement line is missing the shared token "RECORDED DEVIATION"`. Both mutations were reverted and the check returned to green. A FILE-SCOPED check would have passed BOTH of those mutations.

- METHOD: test-first. Write the failing test FIRST, watch it fail for the right reason, then implement.

## ACCEPTANCE — all must pass before you report; a non-zero exit or a failing test is a FAIL, not a note
1. `npx tsc --noEmit` -> exit 0, NO errors
2. `npx tsc -p tsconfig.test.json --noEmit` -> exit 0 for THIS increment's files (the 4 errors in tests/response-format.test.ts are NOT this increment's and are being fixed by a concurrent worker — report them as pre-existing-to-this-step, do not touch that file)
3. `npx eslint src/tools/cc-docs/section-id.ts tests/tools/cc-docs/section-id.test.ts src/tools/cc-docs/section-tree.ts --quiet` -> exit 0
4. `npx jest tests/tools/cc-docs/` -> 0 failed (report the count)
5. `npx jest` -> full suite, 0 failed; report the EXACT passed/failed/skipped counts
6. `git status --short` -> ONLY this increment's files appear; NOTHING else is changed or untracked by this step. A concurrent worker may have other files dirty in the same tree — report them as NOT this step's, and do not touch them.

## REPORTING RULES
Write a timestamped report to reports/workers/<YYYYMMDD_HHMMSS+0200>-inc5a-sectionid.md containing: the exact commands run and their REAL output (counts, exit codes), the final format clauses AS IMPLEMENTED, the copy set you found WITH THE SEARCH THAT FOUND IT, which copies you updated (path:line) and which you judged NOT to be copies and WHY, the worked-example test result, the drift-check result, the four acceptance results, and any copy the census mis-classified.
DO NOT COMMIT. DO NOT PUSH. DO NOT STAGE. The main agent stages and commits.
Return to the orchestrator ONLY: "[DONE|FAILED|PARTIAL] inc5a sectionId - <one-line result>. Report: <path>" — max 2 lines, no code blocks, no file contents.
