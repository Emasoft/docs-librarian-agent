# INC 5b — block atomicity, raw h2/h3 headings, preceding-anchor capture (TRDD-WXJTXCAY)

Repo: THIS repository, wherever it is checked out — ALL PATHS BELOW ARE RELATIVE TO THE REPO ROOT. NEVER hardcode a machine-specific absolute path into any file, and never `cd` to reach a path.
Card: design/tasks/TRDD-20261018_233704+0200-WXJTXCAY-add-cc-docs-search-from-the-live-claude-code-documentation-i.md (Requirements "Retrieval units", USER DECISION 3).
Spec: design/requirements/WXJTXCAY-cc-docs-increment-traps.md, section OPEN-1 (read the "RE-SCOPED 2026-10-21" paragraph, which holds the user's verbatim decision).
Measurement: docs_dev/trdd-wxjtxcay-5b-corpus-measure-20261021_194349+0200.md.
Format home for ids (do NOT change): design/tasks/WXJTXCAY-inc5-slice2-work-order.md, section "THE sectionId — THE FORMAT IS DECIDED". Byte-range convention home: same file, line 119.
Method: TEST-FIRST. Write the failing tests, watch them fail for the right reason, then implement. DO NOT COMMIT, STAGE OR PUSH; the main agent commits.

## THE DECISIONS (made by the orchestrator; do NOT reopen any of them)

USER DECISION 3, verbatim: "the anthropic docs are made in markdown, so they potentially can contain html elements inline, breaks, mermaid diagrams, and even scripts. the parser must simply split the text, preserving those elements as they are avoiding to cut them in the middle but splitting at the beginning or the end of them. in general, make the splitter resilient and able to split in the right places, usually at the headings."

### D1 — Scope (ORCHESTRATOR INTERPRETATION of decision 3)
(5b) is exactly THREE things in src/tools/cc-docs/section-tree.ts:
1. BLOCK ATOMICITY (the user's words): no unit boundary falls inside an HTML/MDX block, comment, script/style/pre element or fence.
2. RAW `<h2>`/`<h3>` ELEMENT HEADINGS, kept for resilience.
3. PRECEDING-ANCHOR CAPTURE, kept for resilience.
Items 2 and 3 were MEASURED ABSENT from the live corpus (228 pages: zero raw h2/h3, zero `<a id>`/`<a name>` outside fences), so THEIR TESTS ARE SYNTHETIC. They are kept because the user asked for a resilient splitter and the card names them; do not argue for dropping them.
OUT OF SCOPE: inline-element atomicity (an element in the middle of a paragraph) — that belongs to inc 7 (safe-block-boundary splitting). Also out: the residual fence defect (5c), the sectionId derivation (done in 5a, do not touch section-id.ts), `{#id}` anchors, container awareness.

### D2 — HTML BLOCK DEFINITION
A block is recognised ONLY on a line that is OUTSIDE fences, whose first non-space character is `<`, at indent 0-3 (same 0-3 limit as the fence and ATX patterns; see the coupling warning in the header comment, section-tree.ts:67-73 — the new block opener is a THIRD independent `^ {0,3}` constant and the header comment's coupling paragraph MUST be extended to name it).
- OPENER RECOGNITION (all types 6/7): `<name` where name matches `[A-Za-z][A-Za-z0-9-]*`, followed by space, `>`, `/` or end of line — the SAME follow-character rule used when counting opens. So autolinks (`<https://x>`, `<user@x.com>`) and text such as `<- back` or `< 5` are NOT blocks (the follow character is `:`, `@`, `-` or a space after a bare `<`, none of which qualify). WHY: otherwise a line starting with an autolink would open a block that never closes and bump the unclosed counter for nothing.
- OPENING-TAG EXTENT: the opening tag of a type 6/7 block extends from `<name` to the FIRST `>` that is outside quotes (`"` or `'`) and outside `{...}` braces (track brace depth; a `>` inside `{a > b}` does NOT end the tag). The extent MAY END ON A LATER LINE (multi-line JSX attributes). An extent ending in `/>` is a COMPLETE SELF-CLOSING BLOCK: it is not an open and not unclosed. Example: `<Image` / `  src="a"` / `/>` is ONE block of three lines; a single-line `<video src="x" controls />` is a one-line block. Apply the SAME extent rule when counting opens of the tag name inside the block. If no extent end exists before EOF, the opener falls under the FAIL-SAFE below. WHY: the corpus has 29 single-line self-closing `<video … />` and JSX components routinely wrap attributes over several lines; a block that treated `/>` on a later line as an open would never balance.
- TYPE 1: `<script`, `<pre`, `<style`, `<textarea` (case-insensitive), followed by space, `>` or end of line. Ends at the FIRST line containing the matching closing tag (`</script>` etc., case-insensitive). The closing tag may be on the opener line itself.
- TYPE 2: `<!--`. Ends at the first line containing `-->` (may be the opener line).
- TYPES 3-5: `<?` ends at `?>`; `<!` followed by an ASCII letter ends at `>`; `<![CDATA[` ends at `]]>`. Test `<!--` and `<![CDATA[` BEFORE the generic `<!` letter rule.
- TYPES 6/7 (any other opening tag, which covers HTML, `<details>` and MDX/JSX components such as `<Note>`, `<Tabs>`): BALANCED. The block ends at the line where the nesting depth of THAT tag name (case-insensitive) returns to 0. Count opens (per the extent rule above) and closes (`</name` followed by optional whitespace and `>`) of THAT tag name ONLY, ignoring self-closing forms (an open whose extent ends in `/>` does not count). Count the opener line itself: a block whose depth is already 0 at the end of the opener extent is a ONE-LINE (or self-closing multi-line) block. BLANK LINES DO NOT END THE BLOCK. WHY: this is MDX semantics, chosen because the user said to preserve elements whole and `<details>` spans blank lines routinely; CommonMark's blank-line termination would cut `<details>` in half and put a heading-shaped line in the second half.
- FENCE-AWARE CLOSER SEARCH (EVERY block type, 1 to 7): the terminator/closer lookahead MUST track fences, using the EXISTING fence helpers (`opensFence`, `closesFence`), and MUST IGNORE terminators and closers that fall inside a fenced region (both the closing tags that are counted for depth and the `-->`, `?>`, `]]>`, `>` and `</script>` style terminators). WHY: an unclosed `<details>` followed, sections later, by a fenced example containing `</details>` would otherwise take that example's `</details>` as its closer and swallow every real heading in between, and the fail-safe would never fire. Fences inside a block still NEVER open a unit; they are content of the block, scanned only so that their contents are skipped by the closer search.
- VOID ELEMENTS (`area base br col embed hr img input link meta source track wbr`, case-insensitive) have no closer: a line opened by one is a ONE-LINE block (never "unclosed"). WHY: without this, a line starting `<br>` or `<img ...>` would bump the unclosed counter and distort nothing but the diagnostics.
- FAIL-SAFE: if a type 1-6/7 opener has NO terminator before EOF (fenced regions not counted, see above), the block is ONLY its opener line, the `unclosedHtmlBlocks` counter is incremented, and scanning resumes on the NEXT line as if the opener were an ordinary content line. It NEVER swallows the rest of the page. WHY: the same silent-loss mode the header comment already warns about for an unclosed fence (section-tree.ts:75-78) would be a regression here; this one is cheaper to prevent because the terminator search is a lookahead.
- INSIDE a block: no line is examined for fences (as unit boundaries), headings, raw headings or anchors. A heading-shaped line inside a block is content; it does NOT count toward its H2's "has H3 children" (`hasH3Child`, section-tree.ts:252/369); NO unit boundary falls inside. The former KNOWN LIMIT ("a fence INSIDE a type-6/7 block that contains the tag name as text unbalances the count") is REMOVED: the fence-aware closer search above handles it. The header comment must state the fence-aware rule instead.
- RAW `<h2>`/`<h3>` openers are NOT blocks (check D3 BEFORE the block rule). `<h1>`, `<h4>`-`<h6>` openers ARE ordinary type-6/7 blocks (balanced), so an `<h4>` inside an H3 stays in that H3's body and never splits it.
- An anchor line (D4) is checked BEFORE the block rule, otherwise `<a id="x"></a>` would be consumed as a one-line block.

### D3 — RAW HEADING
- A line outside fences and blocks, at indent 0-3, starting `<h2` or `<h3` (case-insensitive) followed by whitespace, `>` or end of line, is a heading candidate.
- The heading EXTENDS from that line to the FIRST line containing the matching `</h2>` / `</h3>` (case-insensitive, optional whitespace before `>`), and MAY BE MULTI-LINE (also when the opening tag's attributes or `>` are on a later line). The opening tag ends at the first `>` after the `<h2`/`<h3`.
- FAIL-SAFE: no closing tag before EOF -> it is NOT a heading; the line is ordinary content (do NOT then run the block rule on it, to avoid double counting); the `unclosedRawHeadings` counter is incremented.
- HEADING TEXT = the inner content between the opening tag's `>` and the closing tag, with ALL tags removed (`<[^>]*>`), entities LEFT AS-IS (no decoding), every whitespace run (including newlines) collapsed to ONE space, then trimmed. Text on the closing line AFTER the closing tag is ignored (it belongs to the heading line); the body starts at the NEXT line after the closing line.
- THIS NORMALISATION IS PART OF THE sectionId CONTRACT, because the text feeds the slug (section-id.ts). WHY it must be pinned: a multi-line `<h2>` whose text kept its newline/indent would slugify differently (or not at all) depending on how the author wrapped it, and ids must be stable under reformatting. PIN IT WITH A TEST: a multi-line `<h2>` and the equivalent single-line `<h2>` produce the SAME id (run both through `buildSectionTree`, then the existing id derivation in section-id.ts; read that file's exported function signature first). Record the normalisation in section-tree.ts's header comment (it is a copy of nothing in the format home, which stays untouched, but name it there as an input to the slug).
- A raw heading's level, headingPath, `byteRange.start` (the opener line's first byte, indentation included), promotion rule and H3-under-H2 handling are IDENTICAL to ATX. `<h1>` and `<h4>`-`<h6>` elements are not boundaries.
- Diagnostic counter `rawHeadings`: incremented once per accepted raw heading.

### D4 — ANCHOR
- An `<a id="X">` or `<a name="X">` element ALONE on its line (optionally followed on the same line by its `</a>`, and/or with `</a>` alone on the very next line), indent 0-3, double or single quotes, other attributes allowed, SEPARATED from the next heading (ATX or raw) ONLY BY BLANK LINES, is captured as that unit's optional `anchor: string` (the value X). Only a single-line opening tag is supported; state that limit in the comment.
- The unit's BYTE RANGE STARTS AT THE ANCHOR LINE (first byte of the anchor line), so the anchor travels with its heading. THIS IS A DELIBERATE AMENDMENT to the byte-range convention fixed at design/tasks/WXJTXCAY-inc5-slice2-work-order.md:119 ("A unit's BYTE RANGE covers its heading line AND its body together") and to the SectionUnit.byteRange doc (section-tree.ts:97-116) and header (section-tree.ts:19-20): the range now covers [anchor lines +] heading line + body. CONSEQUENCES you must implement: (a) the PREVIOUS unit's range and body end at the anchor line's first byte (adjacency preserved: previous `end` == this `start`); (b) the "empty lead" test (`hasNonWhitespaceText`, section-tree.ts:288, called at :366) and every `closeUnit`/`closeChildUnit` end offset use that SAME boundary (anchor start when captured, else heading line start); (c) the unit's `body` is unchanged (still starts after the heading line). Update the byteRange doc comment and the header.
- The anchor is NOT the sectionId. The id stays synthetic and is NOT derived from the anchor; section-id.ts is untouched and no id changes.
- An anchor NOT followed (through blank lines only) by a heading is NOT captured: it stays plain content of the preceding unit. A later non-blank line, a fence or a block clears the pending anchor. Two anchors in a row: the NEAREST to the heading is captured, the earlier one stays content.
- An anchor before an H3 with NO enclosing H2 is DISCARDED (that H3 yields no unit today, section-tree.ts:348-356). Its bytes STAY in the preceding unit's range, and the boundary falls back to the HEADING LINE (not the anchor line), so there is no gap and no overlap with the preceding range. WHY: the discarded H3 opens no unit, so nothing may claim the anchor's bytes except the unit already open. A test pins it (test 27).
- Add `anchor?: string` to `SectionUnit` (section-tree.ts:92-120, the only declaration; section-id.ts only consumes heading paths). Absent when none.
- Diagnostic counter `anchors`: incremented per captured anchor.

### D5 — DIAGNOSTICS API
`buildSectionTree(text: string, diagnostics?: SectionTreeDiagnostics): SectionUnit[]` — an OPTIONAL second parameter; when given, the function SETS (resets then fills) `{ rawHeadings, anchors, unclosedHtmlBlocks, unclosedRawHeadings }` (all numbers). Export the interface. WHY an out-parameter: the return type stays an array, so the callers need no change, and the function stays pure (no globals). No logging.
CALLERS (verified by `grep -rn buildSectionTree src tests scripts`): tests/tools/cc-docs/section-tree.test.ts, AND `scripts/cc-docs-corpus-fence-scan.mjs` (imports it at line 46, calls it at line 333 as `buildSectionTree(p.text)`). The optional second parameter keeps that script source-compatible. The script is OUT OF SCOPE and MUST NOT be edited, but it MUST STILL RUN after the change: see ACCEPTANCE 7.

## CURRENT CODE (section-tree.ts, verified 2026-10-21)
- 411 lines. Header comment 2-89. `SectionUnit` 92-120. `TextLine`/`scanLines` 123-168 (CR, LF, CRLF; offsets are string indices). `H2_PATTERN`/`H3_PATTERN` 135/138 (`^ {0,3}## (.*)$`). Fence helpers 177-241 (`FENCE_PATTERN` 185, `closesFence` 200, `opensFence` 229). `OpenUnit` 244-253, `OpenChildUnit` 256-265. `hasNonWhitespaceText` 288. `closeUnit`/`closeChildUnit` 293/303. `buildSectionTree` 320-411: one `for (const line of lines)` loop, fence state first (332-342), H3 before H2 (344-380), H2 (382-401), tail closing 403-409.
- To implement: change the loop to an INDEX loop so a block/raw heading can jump to its end line. Suggested shape: new helpers `findBlockEnd(lines, i)` (returns the end line index or `null`, handling D2 types and returning `i` for one-line/void), `detectRawHeading(lines, i)` (returns `{ level, text, endIndex }` or `'unclosed'` or null), `detectAnchor(content)`; a `Heading {level, text, boundary, bodyStart}` produced by either the ATX patterns or the raw detector, feeding the EXISTING unit logic unchanged except `line.start`->`boundary`, `line.nextStart`->`bodyStart`, and `start: boundary`. Order of checks per line: fence state -> fence open -> anchor -> raw heading -> block -> ATX H3 -> ATX H2. A pending anchor is held in a local; blank lines keep it, everything else clears it except an anchor line (replaces it) or the `</a>`-only line (keeps it).
- Do NOT restructure beyond that. Keep code comments stating WHY (fail-safe, balanced, anchor boundary).
- Update the header comment (lines 2-89) with: block atomicity and its definition, the fail-safe, raw headings and the text normalisation, anchors and the byteRange amendment, the third `{0,3}` constant in the coupling paragraph, the known limit (fence inside a block), and the out-of-scope statement (inline atomicity -> inc 7). Line 80-88 pointer to the sectionId format stays as is.

## FILES TOUCHED (exactly these)
1. src/tools/cc-docs/section-tree.ts (code, `SectionUnit.anchor`, `SectionTreeDiagnostics`, header comment)
2. tests/tools/cc-docs/section-tree.test.ts (new tests, in a new `describe` named 'TRDD-WXJTXCAY increment 5b — block atomicity, raw headings, anchors'; keep the existing describe untouched; one rule per `it`)
3. tests/fixtures/cc-docs-5b-blocks.md (NEW, committed fixture; see test 33)
The SectionUnit type is declared in section-tree.ts, so there is no separate type file. NOT in scope and NOT to be edited: section-id.ts, its test, src/index.ts, schemas, the bundle (the module is not imported by an entry point; confirm the bundle-freshness test stays green), `scripts/cc-docs-corpus-fence-scan.mjs` (it imports `buildSectionTree` at line 46 and calls it at line 333; the optional second parameter keeps it compatible and it must still run, see ACCEPTANCE 7), the card, the other design files. If the id-equality test needs section-id.ts, it only IMPORTS it.
NOT PART OF THE TOUCHED FILES, NEVER COMMITTED: `scripts_dev/inc5b-corpus-diff.mjs` (gitignored; see ACCEPTANCE 8).

## TESTS (write first). At least these; every test is TAGGED
- **NEW** = must FAIL for the RIGHT reason before the implementation (an assertion about the new behaviour or the new diagnostics counter failing; a compile error or missing-export error alone is NOT a right reason — add the optional parameter as a stub first if needed so the failure is an assertion failure).
- **GUARD** = green before AND after the change; it protects behaviour that must not regress, and is protected by a NAMED MUTATION (below) or by the corpus diff (ACCEPTANCE 8).
Block atomicity (each with a heading-shaped `## Fake` / `### Fake` line INSIDE the block that must NOT split, asserted by `units.length`, the headingPaths, and `text.slice(range)` containing the whole block):
1. NEW — type 1 `<script>` ... `</script>` (and one `<pre>` or `<style>` variant);
2. NEW — type 2 `<!-- ... -->` multi-line;
3. NEW — type 3/4/5 (`<?php ... ?>`, `<![CDATA[ ... ]]>`; one `it` each or a table-driven `it.each`, each with the heading-shaped line inside). The `<!DOCTYPE html>` ONE-LINER is a separate GUARD case: it has no heading-shaped line inside (drop that requirement for it), it only asserts that the one-liner does not move the unclosed counter and a following `## H` still splits;
4. NEW — balanced `<details>` containing blank lines AND a heading-shaped line, and a NESTED `<details>` inside it (the inner `</details>` must not end the outer);
5. NEW — an MDX component (`<Note>` with a heading-shaped line inside);
6. NEW — a one-line block (`<div>x</div>`) and a void element line (`<br>`) do not set the unclosed counter;
7. NEW — FAIL-SAFE: an unclosed `<details>` (no closer) -> the block is only the opener line, a following real `## Next` heading STILL splits, `unclosedHtmlBlocks` === 1;
8. NEW — a heading-shaped line inside a block does not make its H2 count as having H3 children (the H2 stays one whole leaf);
9. GUARD — mermaid fence already atomic (a ```mermaid fence containing `## x` lines does not split); protected by the corpus diff (ACCEPTANCE 8);
10. GUARD — a block opened at indent 4+ is NOT a block (heading-shaped line after it still splits) — pins the 0-3 limit; protected by the corpus diff;
Raw headings:
11. NEW — single-line `<h2>Title</h2>` and `<h3>` produce units with the right headingPath/level and `rawHeadings` counts;
12. NEW — a MULTI-LINE `<h2>` (text split across lines, with an inline `<code>` tag) -> heading text normalised (tags removed, whitespace collapsed, trimmed);
13. NEW — SAME ID: multi-line `<h2>` and the equivalent single-line one give the SAME sectionId via the existing derivation;
14. NEW — an UNCLOSED `<h2>` is not a heading, content stays in the unit above, `unclosedRawHeadings` === 1, no block counter bump;
15. GUARD — `<h4>` inside an H3 stays in that H3 (no split); `<h1>` is not a boundary; protected by the corpus diff;
16. NEW — raw `<h3>` nests under an ATX `##` and vice versa; a raw heading inside a fence or block is not a heading;
17. GUARD — `<h20>` / `<h2x>` are not headings (the negative half; protected by the corpus diff). A separate NEW `it` pins case-insensitivity: `<H2>Title</H2>` is a heading;
Anchors:
18. NEW — anchor directly above an ATX heading -> `unit.anchor === 'X'`, and `text.slice(byteRange.start)` starts at the anchor line; the PREVIOUS unit's `end` === this `start`; the previous body does not contain the anchor;
19. NEW — the same WITH blank lines between anchor and heading;
20. NEW — `name=` form and single quotes; `<a id="x"></a>` on one line; `</a>` on the next line;
21. NEW — anchor above a RAW heading;
22. NEW — anchor, then a NON-BLANK TEXT LINE, then a heading: the heading's unit has `anchor === undefined` and `anchors === 0`, and the anchor line stays content of the unit above. The EOF case (anchor as the last non-blank content, no heading after) is a SECOND `it`, same assertions. WHY the text-line shape: with an anchor directly followed by blank lines and a heading the pending anchor is legitimately captured, so mutation M7 (a pending anchor surviving a non-blank line) could NOT turn a test red; only the text-line shape discriminates it. The failing-before reason is the assertion on `anchors` / `anchor` (diagnostics are not yet filled / field absent), which is the feature surface;
23. GUARD — the sectionId of an anchored unit equals that of the same unit without the anchor (the anchor is not the id); green before and after because ids never derive from the anchor, protected by the corpus diff;
24. NEW — an anchor before an H2 whose lead is empty/promoted: boundary logic keeps adjacency (no overlap, no negative range);
Diagnostics and regression:
25. NEW — the diagnostics object is reset on every call (call twice with one object);
26. GUARD — ALL EXISTING TESTS STILL GREEN, unmodified (the one `it.skip` known-defect test stays skipped);
Added by the post-review decisions:
27. NEW — (D4) an anchor before an H3 with NO enclosing H2 is discarded: `anchors` === 0, no unit gets an `anchor`, the anchor's bytes remain inside the preceding unit's range, the boundary falls on the heading line, and the ranges have no gap and no overlap;
28. NEW — (D2 fence-aware closer search) an unclosed `<details>`, then `## Real`, then a fenced code block containing `</details>`: `## Real` STILL splits as its own unit and `unclosedHtmlBlocks === 1`. This is the test M8 must turn red;
29. NEW — (D2 opener recognition) an autolink line (`<https://x>`, and a second `it` for `<user@x.com>`), then `## H`: `## H` still splits and NO block counter moves (`unclosedHtmlBlocks` === 0). Text like `<- back` and `< 5` at line start likewise open no block;
30. NEW — (D2 opening-tag extent) MULTI-LINE self-closing JSX (`<Image` / `  src="a"` / `/>`) followed by a heading: the heading still splits, the three lines are one block, and `unclosedHtmlBlocks` === 0. This is the test M9 must turn red;
31. NEW — (D2) a single-line `<video src="x" controls />` (the real corpus shape, 29 instances): `unclosedHtmlBlocks` === 0 and a following heading splits;
32. NEW — (D2) an attribute containing `{a > b}` (e.g. `<Foo cond={a > b}>` ... `</Foo>` with a heading-shaped line inside) does not end the opening tag early: the whole element is one block;
33. NEW — (REAL-CORPUS FIXTURE) tests use the COMMITTED fixture `tests/fixtures/cc-docs-5b-blocks.md`, hand-assembled from VERBATIM excerpts of real corpus shapes (the raw pages under `scripts_dev/cc-corpus-5b/pages/` are gitignored, so tests must NEVER read them). The fixture holds: the first `<details>` block of `docs/en/agent-sdk/typescript-v2-preview.md` (around lines 50-67: it contains a blank line and a 2-space-indented fence) FOLLOWED by the `### Basic session` heading (line 69 in the source); ONE multi-line `<table>` block (trimmed rows are fine, but keep it balanced; source: `docs/en/feature-availability.md` lines 66-160); ONE single-line `<video … />` line; ONE paragraph starting with inline `<sup>` (7 such paragraphs exist in the corpus). Assert: (a) the `<details>` stays inside ONE unit; (b) `### Basic session` SPLITS as its own heading; (c) the `<table>` is never cut (no unit boundary inside it, the whole table lies within one unit's range); (d) the `<video … />` line moves no counter; (e) the `<sup>` paragraph is a HARMLESS ONE-LINE BLOCK: a paragraph line starting with `<sup>` is recognised as a block opener (balanced, depth 0 at end of line, because its `</sup>` is on the same line), it cannot cut anything and moves no counter — the test asserts exactly that, and the work order states it explicitly so nobody "fixes" it.

## MUTATION CHECKS the reviewer will run (each must turn at least one test red; report which)
- M1: make a BLANK LINE end a type-6/7 block -> the `<details>` test (4) must fail.
- M2: drop the whitespace collapse in the raw-heading text -> test 12 and/or the same-id test 13 must fail.
- M3: start the unit range at the heading line instead of the anchor line -> test 18 must fail.
- M4: remove the fail-safe (swallow to EOF on an unclosed block) -> test 7 must fail.
- M5: check the block rule BEFORE the raw-heading rule -> tests 11/12 must fail.
- M6: drop the nested-depth count (end at the first closing tag) -> the nested `<details>` test must fail.
- M7: let a pending anchor survive a non-blank line -> test 22 (the text-line shape) must fail.
- M8: remove fence-awareness from the closer search -> test 28 (the step-1 test) must fail.
- M9: treat `/>` on a LATER line as not closing (the tag extent still ends there but the open is counted) -> test 30 (multi-line self-closing JSX) must fail.
Revert every mutation; confirm green again.

## ACCEPTANCE — all must pass; a non-zero exit or a failing test is a FAIL
1. `npx tsc --noEmit` -> exit 0
2. `npx tsc -p tsconfig.test.json --noEmit` -> exit 0 for this increment's files (any error in a file you did not touch is pre-existing: report, do not fix)
3. `npx eslint . --quiet` -> exit 0
4. `npx jest tests/tools/cc-docs/` -> 0 failed (report counts)
5. `npx jest` -> full suite, 0 failed; report EXACT passed/failed/skipped
6. `git status --short` -> ONLY the three files above (plus anything a concurrent worker owns; report those as not yours; `scripts_dev/` is gitignored and must not appear)
7. THE UNTOUCHED CALLER STILL RUNS: `npx tsx scripts/cc-docs-corpus-fence-scan.mjs --help` -> exit 0 and prints its usage line (this script is OFFLINE: it imports `section-tree.ts` and reads a local directory, it fetches nothing — verified from its header), AND `npx tsx scripts/cc-docs-corpus-fence-scan.mjs scripts_dev/cc-corpus-5b/pages` -> exit 0 (the invocation is `npx tsx`, not plain `node`, per the script's own header; Node 26 here would also work, but `tsx` is the supported form). The script must not be edited.
8. REAL-CORPUS REGRESSION: write `scripts_dev/inc5b-corpus-diff.mjs` (gitignored, OUTSIDE the touched-files list, NEVER committed). It runs the PRE-change `buildSectionTree` — taken from `git show HEAD:src/tools/cc-docs/section-tree.ts`, saved to a scratch file and loaded with `npx tsx` (or transpiled) — and the POST-change one over ALL 228 pages in `scripts_dev/cc-corpus-5b/pages/`, and reports: (a) the per-page unit count for both; (b) heading-path differences; (c) byte-range START differences. EVERY difference must be EXPLAINED in the report. The ONLY expected differences are (i) a heading-shaped line that sits inside a real block (the 4 `<details>` of typescript-v2-preview.md, the 3 `<table>` blocks, etc.) and (ii) an anchor, of which there are NONE in the corpus. ANY OTHER DIFFERENCE IS A FAIL. If `scripts_dev/cc-corpus-5b/pages/` is missing, re-fetch it with the method in `docs_dev/trdd-wxjtxcay-5b-corpus-measure-20261021_194349+0200.md`.

## REPORTING RULES
Write a timestamped report to reports/workers/<YYYYMMDD_HHMMSS+0200>-inc5b-block-atomicity.md with the exact commands and REAL outputs, the mutation results (M1-M9: which test went red), the test list with names and NEW/GUARD tags (for every NEW test: the assertion that failed before the implementation), the corpus-diff result with every difference explained, any deviation from this work order and why. DO NOT COMMIT, STAGE OR PUSH.
Return ONLY: "[DONE|FAILED|PARTIAL] inc5b block atomicity - <one-line result>. Report: <path>" (max 2 lines).


## RESIDUE — decisions taken after the review and measurement of commit a13d9f4 (orchestrator, 2026-10-21; do NOT reopen)
- (a) Headings inside CONTAINER components (`<Tabs>`, `<Steps>`, `<Accordion>`, …) do NOT split; they are block content (the balanced-block rule keeps the whole component in one unit). This is a DELIBERATE INTERPRETATION. The corpus has ZERO such components today (measured). Revisit if they appear.
- (b) A unit's `text.slice(byteRange.start, byteRange.end)` may now START with an anchor line plus blank lines, NOT the heading. Inc 6 (direct read) and inc 9 (citations) MUST NOT assume the first line of a unit's range is the heading line.
- (c) A paragraph CONTINUATION line that starts with `<tag` becomes a block. This is harmless (a one-line balanced block cuts nothing); see test 33(e) for the `<sup>` case.
- (d) The closer lookahead is QUADRATIC in the number of unclosed openers on a page (each unclosed opener scans to EOF). It is bounded by the page byte limit, so it is accepted.
- (e) 33 tests (26 original plus the post-review additions) plus 9 mutations plus the corpus diff is PROPORTIONATE for a parser whose failure mode is silently losing or mis-splitting retrieval units.
