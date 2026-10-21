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
- TYPE 1: `<script`, `<pre`, `<style`, `<textarea` (case-insensitive), followed by space, `>` or end of line. Ends at the FIRST line containing the matching closing tag (`</script>` etc., case-insensitive). The closing tag may be on the opener line itself.
- TYPE 2: `<!--`. Ends at the first line containing `-->` (may be the opener line).
- TYPES 3-5: `<?` ends at `?>`; `<!` followed by an ASCII letter ends at `>`; `<![CDATA[` ends at `]]>`. Test `<!--` and `<![CDATA[` BEFORE the generic `<!` letter rule.
- TYPES 6/7 (any other opening tag `<name` where name matches `[A-Za-z][A-Za-z0-9-]*`, which covers HTML, `<details>` and MDX/JSX components such as `<Note>`, `<Tabs>`): BALANCED. The block ends at the line where the nesting depth of THAT tag name (case-insensitive) returns to 0. Count opens (`<name` followed by space, `>`, `/` or end of line) and closes (`</name` followed by optional whitespace and `>`) of THAT tag name ONLY, ignoring self-closing forms (an open whose tag ends in `/>` does not count). Count the opener line itself: a block whose depth is already 0 at the end of the opener line is a ONE-LINE block. BLANK LINES DO NOT END THE BLOCK. WHY: this is MDX semantics, chosen because the user said to preserve elements whole and `<details>` spans blank lines routinely; CommonMark's blank-line termination would cut `<details>` in half and put a heading-shaped line in the second half.
- VOID ELEMENTS (`area base br col embed hr img input link meta source track wbr`, case-insensitive) have no closer: a line opened by one is a ONE-LINE block (never "unclosed"). WHY: without this, a line starting `<br>` or `<img ...>` would bump the unclosed counter and distort nothing but the diagnostics.
- FAIL-SAFE: if a type 1-6/7 opener has NO terminator before EOF, the block is ONLY its opener line, the `unclosedHtmlBlocks` counter is incremented, and scanning resumes on the NEXT line as if the opener were an ordinary content line. It NEVER swallows the rest of the page. WHY: the same silent-loss mode the header comment already warns about for an unclosed fence (section-tree.ts:75-78) would be a regression here; this one is cheaper to prevent because the terminator search is a lookahead.
- INSIDE a block: no line is examined for fences, headings, raw headings or anchors. A heading-shaped line inside a block is content; it does NOT count toward its H2's "has H3 children" (`hasH3Child`, section-tree.ts:251/369); NO unit boundary falls inside. KNOWN LIMIT, to be stated in the header comment: a fence INSIDE a type-6/7 block that contains the tag name as text (e.g. an example `</details>` in a code sample) unbalances the count; the result is the fail-safe above (or an earlier close), never a crash.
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
- An anchor NOT followed (through blank lines only) by a heading is NOT captured: it stays plain content of the preceding unit. A later non-blank line, a fence or a block clears the pending anchor. Two anchors in a row: the NEAREST to the heading is captured, the earlier one stays content. An anchor before an H3 with no enclosing H2 is discarded (that H3 yields no unit today, section-tree.ts:348-356).
- Add `anchor?: string` to `SectionUnit` (section-tree.ts:92-120, the only declaration; section-id.ts only consumes heading paths). Absent when none.
- Diagnostic counter `anchors`: incremented per captured anchor.

### D5 — DIAGNOSTICS API
`buildSectionTree(text: string, diagnostics?: SectionTreeDiagnostics): SectionUnit[]` — an OPTIONAL second parameter; when given, the function SETS (resets then fills) `{ rawHeadings, anchors, unclosedHtmlBlocks, unclosedRawHeadings }` (all numbers). Export the interface. WHY an out-parameter: the return type stays an array, so the only callers (tests/tools/cc-docs/section-tree.test.ts; `grep -rn buildSectionTree src tests scripts` shows no other TypeScript caller) and the future consumers need no change, and the function stays pure (no globals). No logging.

## CURRENT CODE (section-tree.ts, verified 2026-10-21)
- 411 lines. Header comment 2-89. `SectionUnit` 92-120. `TextLine`/`scanLines` 123-168 (CR, LF, CRLF; offsets are string indices). `H2_PATTERN`/`H3_PATTERN` 135/138 (`^ {0,3}## (.*)$`). Fence helpers 177-241 (`FENCE_PATTERN` 185, `closesFence` 200, `opensFence` 229). `OpenUnit` 244-253, `OpenChildUnit` 256-265. `hasNonWhitespaceText` 288. `closeUnit`/`closeChildUnit` 293/303. `buildSectionTree` 320-411: one `for (const line of lines)` loop, fence state first (332-342), H3 before H2 (344-380), H2 (382-401), tail closing 403-409.
- To implement: change the loop to an INDEX loop so a block/raw heading can jump to its end line. Suggested shape: new helpers `findBlockEnd(lines, i)` (returns the end line index or `null`, handling D2 types and returning `i` for one-line/void), `detectRawHeading(lines, i)` (returns `{ level, text, endIndex }` or `'unclosed'` or null), `detectAnchor(content)`; a `Heading {level, text, boundary, bodyStart}` produced by either the ATX patterns or the raw detector, feeding the EXISTING unit logic unchanged except `line.start`->`boundary`, `line.nextStart`->`bodyStart`, and `start: boundary`. Order of checks per line: fence state -> fence open -> anchor -> raw heading -> block -> ATX H3 -> ATX H2. A pending anchor is held in a local; blank lines keep it, everything else clears it except an anchor line (replaces it) or the `</a>`-only line (keeps it).
- Do NOT restructure beyond that. Keep code comments stating WHY (fail-safe, balanced, anchor boundary).
- Update the header comment (lines 2-89) with: block atomicity and its definition, the fail-safe, raw headings and the text normalisation, anchors and the byteRange amendment, the third `{0,3}` constant in the coupling paragraph, the known limit (fence inside a block), and the out-of-scope statement (inline atomicity -> inc 7). Line 80-88 pointer to the sectionId format stays as is.

## FILES TOUCHED (exactly these)
1. src/tools/cc-docs/section-tree.ts (code, `SectionUnit.anchor`, `SectionTreeDiagnostics`, header comment)
2. tests/tools/cc-docs/section-tree.test.ts (new tests, in a new `describe` named 'TRDD-WXJTXCAY increment 5b — block atomicity, raw headings, anchors'; keep the existing describe untouched; one rule per `it`)
The SectionUnit type is declared in section-tree.ts, so there is no separate type file. NOT in scope: section-id.ts, its test, src/index.ts, schemas, the bundle (the module is not imported by an entry point; confirm the bundle-freshness test stays green), scripts/cc-docs-corpus-fence-scan.mjs, the card, the other design files. If the id-equality test needs section-id.ts, it only IMPORTS it.

## TESTS (write first; each must go red before the implementation). At least:
Block atomicity (each with a heading-shaped `## Fake` / `### Fake` line INSIDE the block that must NOT split, asserted by `units.length`, the headingPaths, and `text.slice(range)` containing the whole block):
1. type 1 `<script>` ... `</script>` (and one `<pre>` or `<style>` variant);
2. type 2 `<!-- ... -->` multi-line;
3. type 3/4/5 (`<?php ... ?>`, `<!DOCTYPE html>` one-liner, `<![CDATA[ ... ]]>`), one `it` each or a table-driven `it.each`;
4. balanced `<details>` containing blank lines AND a heading-shaped line, and a NESTED `<details>` inside it (the inner `</details>` must not end the outer);
5. an MDX component (`<Note>` with a heading-shaped line inside);
6. a one-line block (`<div>x</div>`) and a void element line (`<br>`) do not set the unclosed counter;
7. FAIL-SAFE: an unclosed `<details>` (no closer) -> the block is only the opener line, a following real `## Next` heading STILL splits, `unclosedHtmlBlocks` === 1;
8. a heading-shaped line inside a block does not make its H2 count as having H3 children (the H2 stays one whole leaf);
9. mermaid fence already atomic — REGRESSION (a ```mermaid fence containing `## x` lines does not split);
10. a block opened at indent 4+ is NOT a block (heading-shaped line after it still splits) — pins the 0-3 limit.
Raw headings:
11. single-line `<h2>Title</h2>` and `<h3>` produce units with the right headingPath/level and `rawHeadings` counts;
12. a MULTI-LINE `<h2>` (text split across lines, with an inline `<code>` tag) -> heading text normalised (tags removed, whitespace collapsed, trimmed);
13. SAME ID: multi-line `<h2>` and the equivalent single-line one give the SAME sectionId via the existing derivation;
14. an UNCLOSED `<h2>` is not a heading, content stays in the unit above, `unclosedRawHeadings` === 1, no block counter bump;
15. `<h4>` inside an H3 stays in that H3 (no split); `<h1>` is not a boundary;
16. raw `<h3>` nests under an ATX `##` and vice versa; a raw heading inside a fence or block is not a heading;
17. case-insensitive (`<H2>`), and `<h20>` / `<h2x>` are not headings.
Anchors:
18. anchor directly above an ATX heading -> `unit.anchor === 'X'`, and `text.slice(byteRange.start)` starts at the anchor line; the PREVIOUS unit's `end` === this `start`; the previous body does not contain the anchor;
19. the same WITH blank lines between anchor and heading;
20. `name=` form and single quotes; `<a id="x"></a>` on one line; `</a>` on the next line;
21. anchor above a RAW heading;
22. anchor NOT followed by a heading (text in between, or EOF) -> not captured, stays content of the unit above, `anchors` === 0;
23. the sectionId of an anchored unit equals that of the same unit without the anchor (the anchor is not the id);
24. an anchor before an H2 whose lead is empty/promoted: boundary logic keeps adjacency (no overlap, no negative range).
Diagnostics and regression:
25. the diagnostics object is reset on every call (call twice with one object);
26. ALL EXISTING TESTS STILL GREEN, unmodified (the one `it.skip` known-defect test stays skipped).

## MUTATION CHECKS the reviewer will run (each must turn at least one test red; report which)
- M1: make a BLANK LINE end a type-6/7 block -> the `<details>` test (4) must fail.
- M2: drop the whitespace collapse in the raw-heading text -> test 12 and/or the same-id test 13 must fail.
- M3: start the unit range at the heading line instead of the anchor line -> test 18 must fail.
- M4: remove the fail-safe (swallow to EOF on an unclosed block) -> test 7 must fail.
- M5: check the block rule BEFORE the raw-heading rule -> tests 11/12 must fail.
- M6: drop the nested-depth count (end at the first closing tag) -> the nested `<details>` test must fail.
- M7: let a pending anchor survive a non-blank line -> test 22 must fail.
Revert every mutation; confirm green again.

## ACCEPTANCE — all must pass; a non-zero exit or a failing test is a FAIL
1. `npx tsc --noEmit` -> exit 0
2. `npx tsc -p tsconfig.test.json --noEmit` -> exit 0 for this increment's files (any error in a file you did not touch is pre-existing: report, do not fix)
3. `npx eslint . --quiet` -> exit 0
4. `npx jest tests/tools/cc-docs/` -> 0 failed (report counts)
5. `npx jest` -> full suite, 0 failed; report EXACT passed/failed/skipped
6. `git status --short` -> ONLY the two files above (plus anything a concurrent worker owns; report those as not yours)

## REPORTING RULES
Write a timestamped report to reports/workers/<YYYYMMDD_HHMMSS+0200>-inc5b-block-atomicity.md with the exact commands and REAL outputs, the mutation results (M1-M7: which test went red), the test list with names, any deviation from this work order and why. DO NOT COMMIT, STAGE OR PUSH.
Return ONLY: "[DONE|FAILED|PARTIAL] inc5b block atomicity - <one-line result>. Report: <path>" (max 2 lines).
