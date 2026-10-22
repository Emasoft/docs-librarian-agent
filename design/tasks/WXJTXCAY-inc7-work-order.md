# WXJTXCAY increment 7 work order: safe scoring windows

Governs TRDD-WXJTXCAY. Evidence: reports/workers/20261023_002409+0200-inc7-corpus-measure.md (corpus measurement, 2026-10-23). Plain-prose spec; each rule carries its reason.

## 1. Scope and commits

Increment 7 lands as three commits, in this order:

- 7a: a pure move of block recognition (fences, HTML/MDX blocks, and the like) out of the section tree code into src/tools/cc-docs/markdown-blocks.ts. No behaviour change; the corpus diff must be 0 pages (same units, same ids, same ranges). The guard is: (1) the moved code is byte-identical except for `export`; (2) the 228-page corpus diff of units, heading paths and ranges (ids derive from paths, so equal paths give equal ids); (3) the per-page SectionTreeDiagnostics counters (unclosedHtmlBlocks, skippedNestedOpeners, fencesOpenedAtIndent4Plus, unclosedFences, rawHeadings, anchors, headingLinesInsideBlocks, unclosedRawHeadings) compared before and after, the closest observable proxy for block boundaries; (4) all section-tree tests. House rule: dead code in section-tree.ts is removed first, as a separate commit. Reason: the scoring windows and the section tree must recognise blocks with the SAME code, otherwise a window boundary can disagree with a unit boundary.
- 7b: src/tools/cc-docs/scoring-windows.ts, the scoring-window builder (section 4), with its tests (section 5).
- 7c: the intro unit. Content before the first level-2 heading becomes a unit. It MUST land before increment 8 emits sectionIds, because ids are public API once emitted and 26 pages have no units today (section 2). 7c PREREQUISITE, before any 7c code: measure the changelog's structure (H1/H3 headings, MDX blocks such as <Update>, the largest top-level list item) and write a 7c section in this work order deciding (1) the intro unit's sectionId format (bare page slug, which also closes test 15's NOT_FOUND gap, versus a reserved segment), and (2) whether one 1,090,205 B intro unit is acceptable for direct read or the changelog needs finer units. Ids are public once increment 8 emits them.

## 2. Corpus facts (2026-10-23, 228 cached pages, 4526 units)

- 39 units exceed 12 KiB. 9 atomic blocks exceed 12 KiB, and ALL of them are GFM tables (largest: env-vars, 156,324 B).
- The largest table row measured on the 2026-10-23 corpus is 1,961 B (agent-view.md:1105). Largest header plus separator 168 B. Largest fence 6,393 B. No HTML/MDX block is among the 15 largest atomic blocks in the corpus report (all 15 are tables, the 15th is 7,086 B), so every HTML/MDX block is under 7,086 B.
- The largest top-level list item (with its continuation and nested lines) is NOT yet measured; the 7b corpus check script must measure and report it.
- Largest single line outside atomic blocks: 2,966 B. Largest blank-line-free run outside atomic blocks: 18,817 B (changelog.md:561-691, 131 bullets); 5 such runs exceed 12 KiB, all in the changelog.
- Breadcrumb max 173 B. UTF-8 to UTF-16 size ratio max 1.2343. 153 pages contain non-ASCII text.
- 26 pages have ZERO units because all their content precedes the first level-2 heading: changelog.md (1,090,205 B stripped) and 25 whats-new weekly pages.
- 897 tables by the second (stricter, column-0 opener) heuristic, all column-0 pipe-led runs with a delimiter row (0 irregular); the first report's 890 used a looser `|`-led line counter. Both are heuristics.
- This codebase applies no byte, character or payload cap to Jev requests (constants.ts:87-99 counts only; postBatch in jev-select.ts:178-193 sends JSON with no size check); the provider's own limit is unmeasured. The 12 KiB row cap is the card's own conservative choice, not a measured provider limit.

## 3. DECISION (orchestrator interpretation, 2026-10-23)

Interpreting the card's "never split tables", its "fail rather than truncate", and user decision 3: a table stays atomic unless the table alone, measured as a window row by measureRow, exceeds the row cap. Then it is split BETWEEN ROWS, and each later window carries the header row plus delimiter row as a PREFIX.

Reason: read literally, the card makes search fail on env-vars, errors, settings-reference, commands, agent-view, cli-reference, claude-apps-gateway-deploy, agent-sdk typescript and self-hosted-environments-reference. A row is a table's element, so a between-row cut is a cut at an element edge, which is what decision 3 asks for. Windows exist for scoring only and the unit a caller receives is always whole. Each resulting window stays small (the largest row measured on this corpus is 1,961 B; a row that alone exceeds the budget fails). Reported to the user, who may veto.

## 4. 7b design

buildScoringWindows operates on ONE unit of the STRIPPED page text.

Split hierarchy, coarsest first:
1. Block edges: blank lines outside atomic blocks, PLUS the start and end of every atomic block (fence, HTML/MDX block, table), even when no blank line separates it from the text around it (CommonMark lets a fence or an HTML block of types 1-6 interrupt a paragraph; GFM lets a table follow a paragraph line). Reason: without this, a paragraph line directly followed by a table lands in the table's first window. A list item is ONE level-1 block, including blank-line-separated continuation paragraphs and any fence, table or HTML block it contains. Inside it the only cut points are level 2/2b item starts and, for a table inside the item that alone exceeds the budget, level 4: the table is split between rows exactly like a top-level table (its start and end become forced boundaries, header plus delimiter repeated as prefix, the item's text before and after the table in their own windows). A fence or HTML block inside an item is never cut and is never an edge. Reason: user decision 3 (never cut an element in its middle), while an oversized nested table must not make search fail (section 3). List membership (NEW code in 7b): a line belongs to the open list item when it is indented at least to the item's content column (marker width plus the spaces after it), or is a lazy continuation (a non-blank line directly after a paragraph line of the item); a blank line followed by a non-blank line indented less than the content column ends the item; a new marker at the item's own indentation starts a sibling item. An atomic block is a fence, a table found by the new detector, or any line on which findBlockEnd returns non-null (HTML type 1 script/pre/style/textarea, comments, CDATA, processing instructions, declarations, and generic openers, a void opener being a one-line block), matching section-tree, not CommonMark's rule that an HTML type-7 block cannot interrupt a paragraph (markdown-blocks.ts does not tell type 6 from type 7).
2. List-item boundaries (needed because of the 18.8 KB bullet runs with no blank line): a split point is the START of a top-level list-item marker line (`- `, `* `, `+ `, or `N. `/`N) ` at the list's base indentation); never a continuation line, lazy continuation or deeper-indented (nested) line, so a multi-line list item is never cut in its middle (user decision 3).
2b. The start of a NESTED list-item marker line inside an oversized top-level item (still an element edge, so decision 3 permits it); never a continuation line. Reason: a single top-level item with many nested items can exceed the budget while every nested item start is a safe edge.
3. Line boundaries inside a non-list paragraph (last resort before failing). DECISION: a line break inside a paragraph is a soft break, BUT a cut is refused where it would fall inside an inline HTML/MDX tag or element that spans lines (an opening tag whose `>` is on a later line, an inline element opened on one line and closed on another) or inside a code span that crosses the line; findTagExtent (multi-line opening tags) exists in markdown-blocks.ts; maskInlineCode masks code spans on ONE line only (its own comment: multi-line code spans are not masked), so detecting a code span that crosses a line is NEW code in 7b. Pairing an inline opening tag with its closing tag across lines, and MDX {...} expressions spanning lines, are NEW code too: findTagExtent only finds where an opening tag ends. User decision 3 names inline HTML and <br> explicitly.
4. Table rows inside a table that alone exceeds the budget.

Algorithm: greedy fill at level 1 (append whole level-1 blocks while measureRow stays within the cap); any single level-1 block over the cap is split recursively at the next level (2, then 2b, then 3, then 4 for a table), each level again filled greedily; a piece with no split point left at the finest applicable level fails. A split table flushes the current window before its header row and closes its last window at the table end, so no prose shares a window with table rows. Pieces of other split blocks (list items, paragraph lines) may share a window with neighbouring blocks.

Atomic blocks, never split: fences at any indentation, HTML/MDX blocks including script, style and comments, and tables that fit the budget. Boundaries come from markdown-blocks.ts (the same code section-tree uses). The GFM table detector is NEW code in that module and requires the delimiter row, so a pipe-led paragraph is not mistaken for a table. GFM table rule: a delimiter row is required; a leading pipe is optional (valid GFM), even though the corpus has none. The header row and the delimiter row must have the same cell count, and a line with no pipe is never a delimiter row, so a setext heading or thematic break ("Text" then "---") is not a table.

Window model:
- range {start, end}: the window's own content, as UTF-16 string indices into the stripped text.
- prefix: the repeated table header (header row plus delimiter row), OUTSIDE every range.
- text = prefix + text.slice(range.start, range.end).
- A table's start and end are always boundary candidates (block edges), even when no blank line separates the table from the text around it (valid GFM); when a table is split, both are forced boundaries. A split table produces windows that each hold ONLY table rows, so prose before or after a split table goes in its own windows. The boundary is forced at the table START (its header row) and at the table end: the first table window's range holds header, delimiter and the first body rows with an EMPTY prefix; each later table window starts at a body-row start and carries header plus delimiter as its prefix. prefix is non-empty if and only if range.start lies at a body row start after the first body row. The evidence passed to measureRow is prefix + slice. Reason: every table window is a valid table, and the measured bytes must equal the bytes sent.
- windowIndex and windowCount.

Budget: the module takes rowCapBytes (default 12288) and a per-unit callback measureRow(evidenceText: string, label: string) => number that returns the UTF-8 byte length of the real serialised Jev row for that unit (title/breadcrumb, label, summary/parent lead, url plus fragment, topics, evidence, JSON keys and escaping of EVERY field). One buildScoringWindows call is one unit, so the callback carries that unit's own breadcrumb, lead, url and topics. The label template is fixed by the module: `window N/M`. The module measures splits with the WIDEST label it could emit (N and M rendered at the digit width of the maximum allowed windowCount, 9999; more windows than that throws AppError), so a label never grows a window over budget after the count is known. A window's cost is never an index difference. Reason: the cap is a payload cap, and indices in UTF-16 under-count non-ASCII text (ratio up to 1.2343) while JSON escaping inflates quotes, backslashes and newlines in every field. Increment 7 tests use a stub measureRow = UTF-8 bytes of JSON.stringify({title, label, evidence}) plus a fixed overhead; increment 8 supplies the real serialiser (JevRow at src/utils/jev-select.ts:16-22). A unit that yields one window carries the label `window 1/1`, and the one-window check measures with that label; only when the unit needs more than one window are splits measured with the widest label (`window 9999/9999`). Reason: the widest label would reject a unit that fits as one window.

Failure: throw AppError only when a single list item that has no nested-item start to split at (level 2b), or a single nested item with its own continuation lines, a single paragraph line, a single non-table atomic block, or a single table row plus its prefix alone exceeds the budget. Level 2b applies at every nesting depth, coarsest depth first. Never truncate. One failing unit fails the whole search (fail fast, no partial results).

Coverage invariant: windows are ordered and ADJACENT (each end equals the next start), the first start equals the unit start (which may be an anchor line), the last end equals the unit end, and ranges never overlap. A unit within budget yields exactly one window equal to its whole range; "within budget" means measureRow(slice of the whole unit, "window 1/1") <= rowCapBytes.

## 5. 7b tests (tests/tools/cc-docs/scoring-windows.test.ts)

- Under budget: exactly 1 window.
- A blank line inside a fence near the cap is never a split point.
- A long bullet run with no blank line splits only at top-level list-item starts; forced fault: a splitter that cuts at a continuation line must fail this test. Reason: a cut at a continuation line cuts a list item in its middle (decision 3).
- An oversized table, with prose before and after it, splits between rows; the prose is in separate windows, every table window text is header + delimiter + whole rows, and text === prefix + slice(range). Reason: a window mixing prose with table rows would not be a valid table.
- One row over budget throws AppError.
- Mostly 2- and 3-byte text whose UTF-16 length is under the cap but whose UTF-8 length is over it stays under budget. The forced fault "measure by index difference" must produce an over-budget window, otherwise the test is decorative.
- A unit starting at an anchor line keeps that line in window 1.
- Adjacency and full coverage are asserted exactly (not as a union).
- JSON-escaping-heavy text (quotes, backslashes, newlines) stays under budget.
- An oversized unit containing a table that FITS the budget never splits that table.
- A multi-line list item near the cap is never split between its lines. Fixture: the item must straddle the point where a greedy fill would cut. Forced fault: a line-level splitter must fail this test.
- A list item whose body contains a fence near the cap is not cut at the fence edge. Fixture: the item has no nested item start, its text before the fence is well under the cap, the item including the fence fits in ONE window, and other content in the unit forces the unit over the cap. Expected: the whole item lands in a single window. Forced fault: a splitter treating every fence start as a level-1 edge must cut it and fail this test.
- A list item holding a table that alone exceeds the budget splits at the table's rows (no AppError), with the item's text before and after the table in separate windows.
- A 2-digit windowCount does not push any window over budget (label reservation). Forced fault: measuring with the label `window 1/1` before the count is known must produce an over-budget window, otherwise the test is decorative.
- The stub measureRow counts escaping in non-evidence fields (a breadcrumb with quotes).
- A single HTML block over budget throws (an atomic block is never cut).
- A single fence over budget throws.
- A single paragraph line over budget throws.
- A single list item (with nested lines) over budget throws unless it has nested item starts to split at (level 2b).
- More than 9999 windows throws AppError (the label width contract).
- No window boundary falls inside an HTML/MDX block, a <script> block, or a mermaid fence (decision 3: cut only at an element edge). Fixture: each block must straddle the point where a greedy fill would cut. Forced fault: a line-level splitter must fail this test.
- A paragraph line break inside a multi-line inline tag is never a split point (a cut there would cut an inline element). Fixture: the tag's interior line break is the only line break near the fill point. Forced fault: a splitter that cuts at any line break must fail this test.

Corpus check script in scripts_dev/: for all 228 pages, every window within budget, coverage exact, no window boundary inside a fence, HTML block or table row. Report the table count found by the new detector (it accepts tables without a leading pipe, so it may exceed the 897 of the heuristic). Also measure and report the largest top-level list item (with its continuation and nested lines), because it is not yet measured and the list-item split rule depends on it. Report windows per unit (max, p99) and per page. Report every table that sits inside a list item, with its size (the 897-table heuristic counted only column-0 tables).

## 6. Open for increment 8 (do not build in 7)

- Returning env-vars--variables whole is 158 KB: a response byte budget is needed.
- The total pass payload cap must budget for about 13 windows on env-vars alone, and about 90 or more on the changelog once 7c lands.
- Whether the Jev provider accepts a request of about 196 KiB (16 rows of 12 KiB) is UNMEASURED.
- The window to JevRow mapping (title = breadcrumb plus "window N/M", summary = parent lead, url = canonical plus fragment, topics, evidence = window text) is what the real measureRow must serialise. JevRow is at src/utils/jev-select.ts:16-22; the builder liveIndexPageToJevRow is at cc-docs-search.ts:50.
- The label template `window N/M` and its 9999 windowCount cap are a contract that increment 8 relies on: the real measureRow must serialise exactly that label template, and the module throws AppError beyond 9999 windows.
