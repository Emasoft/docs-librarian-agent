# INC 5 — SLICE 1: the index-parser fix (TRDD-WXJTXCAY)

Repo: THIS repository, wherever it is checked out — ALL PATHS BELOW ARE RELATIVE TO THE REPO ROOT, and the repo root is whatever the tools report. NEVER hardcode a machine-specific absolute path into any file, and never `cd` into a directory to reach a path: name the path relative to the repo root, or compute the absolute path at run time from it.
Card: design/tasks/TRDD-20261018_233704+0200-WXJTXCAY-add-cc-docs-search-from-the-live-claude-code-documentation-i.md
Spec (MANDATORY reading): design/requirements/WXJTXCAY-cc-docs-increment-traps.md — section "T14b-DECISION".
PRECEDENCE: where this work order and the spec differ, THE SPEC GOVERNS. This file restates the spec's decisions so that it can be worked from alone; it is a restatement, not a second authority.

## TOOLS (mandatory — do not use Read/Edit/Write/sed -i)
- Read a file or a range: `tldr body "<abs path>" --from A --to B -f text`
- Locate by meaning: `jgrep "<what it does>" <abs dir>`
- Bulk verdicts: `node ~/.claude/skills/quicksilver/scripts/qs.mjs filter|classify|rank|find|ask ...`
- Write: `fastedit edit|multi-edit|create` (NEVER Edit/Write/sed -i/heredoc). Run `fastedit diff <file>` after every write to confirm the change landed.
- IF A SYMBOL IS NOT FOUND, fastedit PRINTS THE AVAILABLE SLUGS — use one of those. This is the reliable path, and it works for TypeScript symbols AND for markdown headings in a `.txt` fixture. Do NOT try to derive a slug by hand.
- REPLACING A NAMED SYMBOL: `fastedit edit <abs> --replace "<symbol-slug>" --snippet @/tmp/x.ts` — the flag is `--snippet`, NOT `--content`. A TypeScript slug is the symbol's kind prefix (`it`, `describe`) plus the symbol's TITLE lowercased, with every run of non-alphanumeric characters replaced by a single hyphen — the title being the quoted text of the `it`/`describe` call, NOT the whole source line. Observed examples: `it('rejects a non-HTTPS URL', …)` is `it:rejects-a-non-https-url`; `describe('index parsing skeleton', …)` is `describe:index-parsing-skeleton`; `it("handles an apostrophe: What's New", …)` is `it:handles-an-apostrophe-what-s-new`; `it('handles parens (nested) and colons: a: b', …)` is `it:handles-parens-nested-and-colons-a-b`. All observed 2026-10-20 on fastedit 0.5.0.
- A `.txt` FIXTURE'S SLUG IS A DIFFERENT RULE: a markdown heading's slug is its text VERBATIM — case and punctuation preserved, NOT lowercased and NOT hyphenated. So the heading `What’s New` is the slug `What’s New`, NOT `whats-new`, and `Claude Code documentation` keeps its capitals. Always take the slug from the error's list rather than deriving it.
- ADDING A TEST BLOCK — the anchor is the LITERAL source line, NOT a slug; find it with `grep -n "<the target's own text>" <file>`. In a TypeScript file that text is the `describe(`/`it(` line, e.g. `  describe('index parsing skeleton', () => {` (single quotes, two-space indent). Command: `fastedit edit <abs> --insert-after "<exact literal source line>" --snippet @/tmp/x.ts` — hermetic, 0 tokens, instant.
- ADDING A TEST BLOCK — the anchor must match EXACTLY ONE line, or the edit is refused with "literal matches N lines". Anchor on a line that occurs once: a line with distinguishing text, or a heading (but see the next bullet before anchoring on a heading).
- ADDING A TEST BLOCK — `--insert-after` puts the content INSIDE the anchor line's section, so never anchor on a HEADING you want the content to precede; use `--insert-before` for that. Anchoring on `## What's New` would drop the new entry into the parser's excluded subtree, where it is skipped silently.
- `it:` and `describe:` slugs resolve and replace even in 1300-line test files (observed 2026-10-20 on fastedit 0.5.0: an `it:` in the 1327-line `tests/tools/design-docs.test.ts` replaced in 0.2 s), so anchoring an addition on the enclosing `describe` is a convenience, NOT a requirement.
- DISCOVERY CAVEAT (observed 2026-10-20): `fastedit read <file>` prints the FULL CONTENT instead of a symbol list for files of 100 lines or fewer, so a small file appears to have no symbols — it does NOT mean the file has none; the slugs still resolve and the edit still lands. Every TypeScript file in this increment's scope is over 100 lines today (the smallest is src/tools/cc-docs/cc-docs-search.ts at 108); the one non-TypeScript file (the `.txt` fixture) has no TypeScript symbols to begin with and is edited with `--insert-after` on a literal line.
- TOOL FACTS ARE A DATED OBSERVATION: everything above was measured on fastedit 0.5.0 on 2026-10-20. If `fastedit --version` differs, or a command fails, re-verify before assuming the tool is at fault.
- NARROW REMAINING LIMIT (TRDD-A3YGP6I1): whole-file merge refuses files over 150 lines, and `jest.mock` factory blocks are not independently addressable as symbols. If `fastedit` refuses after its own retries, report the exact snippet and the refusal verbatim — do NOT fall back to another write tool.
- Absolute paths only. Never name a zsh variable `path`.

## SCOPE — exactly these files, nothing else
1. src/tools/cc-docs/live-index.ts
2. src/tools/cc-docs/cc-docs-search.ts
3. src/utils/jev-select.ts   (the cc-docs branch of matchStatement ONLY)
4. tests/fixtures/cc-docs-index-llms-20261019.txt  (EXTEND, never replace)
5. tests/tools/cc-docs/live-index.test.ts
6. tests/tools/cc-docs/jev-pass1.test.ts
7. src/tools/cc-docs/cc-docs-handlers.ts — the `Diagnostics:` template line ONLY: replace the `duplicatesDropped=${index.counts.duplicatesDropped}` field with `placements=${index.counts.placements}`. Change NOTHING else in that file. This is a CONSEQUENCE of the counter removal in THE COUNTERS below (placements replaces duplicatesDropped), not new work.
8. tests/tools/cc-docs/tool-registration.test.ts — the one counts object literal ONLY: replace the `duplicatesDropped: 0` entry with `placements: 0`. Also a CONSEQUENCE of the counter removal in THE COUNTERS below, not new work.

The eight files in SCOPE are four `src/` files (1, 2, 3, 7) and four test/fixture files (4, 5, 6, 8).

DO NOT touch src/tools/cc-docs/page-text.ts, src/index.ts, search-relevance.ts, wwdc-handlers.ts,
src/utils/http-client.ts, or anything under src/ outside the four `src/` files named above.
DO NOT create src/tools/cc-docs/section-tree.ts — that is slice 2, a different increment.

## THE TWO DECISIONS (already made and recorded — IMPLEMENT them, do not re-decide)

### DECISION 1 — ONE ROW PER PAGE, all paths in the existing `topics` string
- `LiveIndexPage` gains `topicPaths: string[]` — every DISTINCT placement path, PRIMARY FIRST,
  then the rest in index order. A single-placement page has `topicPaths.length === 1`.
- `liveIndexPageToJevRow` sets `row.topics = page.topicPaths.join(' | ')`.
- The shared `JevRow` interface is NOT extended. Do not touch `JevRow` in src/utils/jev-select.ts.
- ONE row per PAGE — a page appearing twice in the index still produces ONE row (scored once).

### DECISION 2 — THE TIE-BREAK: ONE TOTAL ORDER
The primary placement of a page is the one whose **H3 index WITHIN ITS OWN H2 IS GREATEST**;
ties go to the EARLIEST in document order; a placement with no H3 (an H2-only path, or an empty path) has index -1 and therefore loses to any H3 placement. ANY placement without an H3 CARRIES -1, INCLUDING AN EMPTY PATH, so the empty path and the H2-only path CANNOT BE IMPLEMENTED DIFFERENTLY — implement -1 for both.
- WHY -1 IS ALSO THE EMPTY PATH'S INDEX, and why the two are not observable apart in the
  fixture: there are FOUR empty-path PLACEMENTS in the fixture, and every RETAINED page
  carrying an empty path has ONLY empty-path placements — overview, quickstart (twice) and
  setup — so no retained page has an empty-path placement AND an H3 placement, and -1 and -2
  cannot be told apart by the fixture's tests. `quickstart.md` lists twice with BOTH placements
  empty (under no heading at all), so the two indices are equal (-1) and the earliest wins.
  ON THE LIVE INDEX the empty path does not occur at all (spec:99), so the -1 branch is
  exercised today by the FIXTURE only. NOTE: the fixture does NOT exercise the spec's
  same-H3-twice case (a page appearing twice under ONE H3); that branch is untested here and
  the worker is NOT asked to close that gap.
- "H3 index within its own H2" = the 0-based position of the H3 among the H3s of that H2.
  The FIRST H3 of an H2 has index 0. A path with no H3 has index -1.
- INDICES FROM DIFFERENT H2s ARE COMPARED AGAINST EACH OTHER (a page under H2-A's 4th H3 (index 3)
  and H2-B's 1st H3 (index 0) selects the H2-A placement).
- The parser already tracks `h2` and `h3`; add ONE counter — the index of the current H3 within
  its current H2. Do NOT add H4/H5 to the topic path and do NOT track H4/H5: the path shape is
  H2/H3 only and changing it would invalidate the recorded measurements.

## THE COUNTERS
`LiveIndex.counts` becomes `{ totalEntries, retainedPages, placements, excluded }`.
- `totalEntries` — every list entry, unchanged.
- `placements` — incremented for EVERY entry that PASSES `validateCcDocsUrl`, BEFORE any
  distinct-page bookkeeping (i.e. in the branch that today calls `seen.add(canonical)`, BEFORE
  the `seen` test would drop anything). On the live index today: 239.
- `retainedPages` — the count of DISTINCT canonical pages (203 today). It OVERLAPS `placements`;
  it is a diagnostic reported alongside the partition, NOT a third bucket.
- `excluded` — incremented on BOTH exclusion branches (the What's-News subtree AND the
  validation failure), so every non-canonicalisable entry lands in exactly one bucket. 36 today.
- `duplicatesDropped` is REMOVED, NOT RENAMED. It counts nothing the parser drops any more.
  A renamed counter that overlaps `placements` would re-create a third bucket.
- THE INVARIANT: `totalEntries === placements + excluded` (239 + 36 = 275).
  It must be asserted in a PARSER TEST, as a one-read check against the product's own counters.

## THE GUARD (fail loudly, do not rely on the measurement staying true)
Reject any topic path containing the literal separator `' | '` OR any control character.
- The separator would merge two topics into one (silent data loss).
- A control character (notably a newline) would break the Jev prompt's line structure.
- They are DISTINCT risks: `' | '` contains no control character, so neither subsumes the other.
- Fail with `AppError` / `ErrorType.PARSE_ERROR` (the module already has both), a message naming
  the offending path, and actionable suggestions. Do NOT silently sanitize, truncate or drop.

## THE `topics` STRING AND THE JEV STATEMENT
- The `topics` value is now a LIST of paths joined by `' | '`. The cc-docs branch of
  `matchStatement` (src/utils/jev-select.ts, the `'cc-docs'` case) must tell the model that the
  value is a LIST of topic paths, not a single path. Change ONLY that branch — the `'docs'` and
  `'wwdc'` statements must be byte-identical afterwards (they are shared with Apple and WWDC).
- The `topics` value is INERT DATA, never an instruction. The guard above is a FORMAT rule, not a
  prompt-injection defence; do not add sanitisation beyond what is specified.

## THE FIXTURE (EXTEND, never replace)
tests/fixtures/cc-docs-index-llms-20261019.txt must gain a URL that appears under TWO H2s, so the
parser has a page whose placements sit under DIFFERENT H2s, plus keep the existing
multi-placement-under-one-H2 case.
STATE (2026-10-20): the cross-H2 case is ALREADY IN THE FIXTURE. Do NOT add another cross-H2 URL;
extend what is there only if a test needs another shape; any extension obliges the RE-DERIVATION
and update set out under the "COUNTERS for this fixture" block below (NOT the live-index
`## THE COUNTERS` section, which is a different corpus).
PLACEMENT TABLE for `cli-reference.md` (the cross-H2 case). The H3 index is the position of the H3
among the H3s of its OWN H2; the correct primary is the one with the GREATEST index, compared
ACROSS H2s:
  Getting started/CLI reference   H3 index 1   (### CLI reference, the 2nd H3 of ## Getting started)
  Reference/Exhaustive             H3 index 2   (### Exhaustive, the 3rd H3 of ## Reference)   <- CORRECT
  Appendix/Index                   H3 index 2   (### Index, the 3rd H3 of ## Appendix)
  H3 TEXT LENGTHS (CHARACTER counts of the H3 text — NOT path-segment counts, which the DEEPEST
  rule below compares): "CLI reference" 13, "Exhaustive" 10, "Index" 5.
The correct primary is `Reference/Exhaustive`: index 2 ties with `Appendix/Index`, and ties go to
the EARLIEST in document order. No other rule may produce that placement. These must all land
ELSEWHERE — the table above lets you check each by reading it:
  - the per-H2 answer (later-H3 preference per H2, first such placement in document order) -> Getting started/CLI reference
  - the document-order-FIRST placement                            -> Getting started/CLI reference
  - the LATEST placement in the file                              -> Appendix/Index
  - the DEEPEST path (greatest segment count; all three tie at 2) -> Getting started/CLI reference
  - the placement under the H2 with the MOST H3s: UNDETERMINED on this fixture (see NOTE ON THE MOST-H3s ROW)
  - the H3 with the LONGEST text ("CLI reference" is longest)       -> Getting started/CLI reference
  - the greatest-index placement, ties broken by the LATEST          -> Appendix/Index
NOTE ON THE MOST-H3s ROW (the row above points here): the rule itself has NO answer on this
fixture — all three H2s have 3 H3s, so it selects no H2 at all. This table resolves it with a
FIXTURE-SCOPED tie-break, first-in-document-order (the first of the three placements in the
table's document order), and THAT tie-break — not the rule — lands on
`Getting started/CLI reference` for the cross-H2 case and on `Getting started` for the same-H2
case. The tie-break exists ONLY so this table's rows are checkable; it is NOT a rule to implement
and it appears NOWHERE in DECISION 2 — the parser implements only DECISION 2's single total order.
The same-H2 case is `common-workflows.md`, under `## Getting started` directly (H2-only, H3 index
-1) and under `### Example workflows` of that same H2 (H3 index 2). It separates exactly TWO of
the seven wrong rules — the document-order-FIRST placement AND the H2-with-the-MOST-H3s placement
(which, under the first-in-document-order tie-break defined in NOTE ON THE MOST-H3s ROW, lands on
`Getting started`); the other five agree with the correct primary `Getting started/Example
workflows` on this case. It is not expected to separate the cross-H2 rules above.
PER-RULE RESULTS for this case, so the count is checkable by reading rather than by re-deriving.
"agrees"/"DIFFERS" is against the correct primary `Getting started/Example workflows`:
  - the per-H2 answer (later-H3 preference per H2, first such placement in document order) -> Getting started/Example workflows   (agrees)
  - the document-order-FIRST placement                            -> Getting started                     (DIFFERS)
  - the LATEST placement in the file                              -> Getting started/Example workflows   (agrees)
  - the DEEPEST path (greatest segment count)                     -> Getting started/Example workflows   (agrees)
  - the placement under the H2 with the MOST H3s                  -> Getting started                     (DIFFERS)
  - the H3 with the LONGEST text                                  -> Getting started/Example workflows   (agrees)
  - the greatest-index placement, ties broken by the LATEST        -> Getting started/Example workflows   (agrees)
NOTE THE DEPENDENCY, so a later reader does not "correct" it back: the count of TWO holds ONLY
under the first-in-document-order tie-break defined in NOTE ON THE MOST-H3s ROW — that tie-break
means the FIRST of the three placements in the table's document order. A different
tie-break for the MOST-H3s rule makes it ONE of seven. The count and the tie-break are one fact,
not two.
COUNTERS for this fixture as it stands today (measured against the shipped `validateCcDocsUrl`):
  totalEntries = 19   (every list entry, including the ones the parser excludes)
  excluded     =  9   counted BY EXCLUSION MECHANISM — a fact about the parser's RULES, not a
                        dated fact about this file, so it survives the fixture being extended:
                        base-path 4 (the ja overview, whose path is not under /docs/en/) +
                        host 2 (the api overview, which is not on code.claude.com) +
                        `whats-new/` path 2 (the changelog) +
                        What's-New subtree 1 (the release notes).
                        Do NOT conflate the mechanisms: only the release-notes entry is a SUBTREE
                        exclusion, and it is excluded by the subtree rule even though its URL is
                        otherwise valid; the changelog's two occurrences are VALIDATION failures
                        and they sit under `## Appendix`, NOT under the What's-New subtree.
  placements   = 10   (every entry that PASSES `validateCcDocsUrl`, counted BEFORE any
                        distinct-page bookkeeping)
  retainedPages=  6   (distinct CANONICAL pages, after dedup — 10 placements, of which 4 are
                        repeat appearances of an already-seen canonical url, leaving 6 distinct
                        pages. Deduplicate on the CANONICAL url, never the raw one: the fixture's
                        `?ref=menu` quickstart differs from the plain quickstart by query string
                        alone, and deduping on the raw url gives 7 pages instead of 6.)
  The invariant to assert is `totalEntries === placements + excluded` — 19 === 10 + 9. Assert the
  INVARIANT in the counter test; assert the exact values (19/9/10/6) only in the test that
  asserts `cli-reference.md`'s primary is `Reference/Exhaustive`.
  IF THE FIXTURE CHANGES, RE-DERIVE the placement table and the FIXTURE's counters FROM THE
  FIXTURE and update the asserted numbers to match. Re-deriving means: walk the fixture's
  headings, numbering each H3 within its own H2 (the first H3 of an H2 is 0, and an H2 resets
  the count); then for each list entry apply the parser's branch ORDER — What's-New subtree
  first, then `validateCcDocsUrl` — counting a PLACEMENT for every entry that passes validation,
  tallying each exclusion by its MECHANISM (the four rules named in the `excluded` block above:
  base-path, host, `whats-new/` path, What's-New subtree), and deduping the placements on the
  CANONICAL url (the value `validateCcDocsUrl` returns, query and fragment stripped) to count distinct pages.
  NEVER adjust a number to make a test pass, and NEVER update one without re-deriving. (The
  LIVE-index counters and the live-index invariant in THE COUNTERS above are a DIFFERENT corpus
  and are NOT updated by a fixture change.)
Also: the `## What's New` subtree is excluded by the parser, so do NOT put any cross-H2 URL
there.

## TESTS
- tests/tools/cc-docs/live-index.test.ts: a multi-placement page is retained ONCE with every
  distinct path in `topicPaths`, primary first, and `topic` === `topicPaths[0]`; a
  single-placement page has `topicPaths` === [topic]; the cross-H2 case selects the greater
  index; a same-H2 case selects the later H3; the guard throws PARSE_ERROR for the separator and
  for a control character; the NEW INVARIANT `totalEntries === placements + excluded` is asserted
  in the COUNTER test, and the EXACT values (totalEntries 19, excluded 9, placements 10,
  retainedPages 6) are asserted in the test that asserts `cli-reference.md`'s primary is
  `Reference/Exhaustive` — the two are separate assertions in separate tests, not one;
  `duplicatesDropped` is gone from the counts.
- tests/tools/cc-docs/jev-pass1.test.ts: the SINGLE assertion that the Jev row's key set is exactly ['summary','title','topics','url'] must still hold — the keys do not change, only the VALUE of `topics`. (Find it by what it asserts, not by line number: a line number in this file is a fact that decays on the next edit to that test file.) Add a test that a multi-placement page
  yields ONE row whose `topics` is the paths joined by `' | '` in primary-first order, and that
  the page is scored once.
- Every test must be REAL: no mocks of the parser, no fake network beyond the existing fetch
  mock pattern already used in these files. Follow the existing test style in the file.

## ACCEPTANCE — all must pass before you report
1. `npx tsc --noEmit` — exit 0, NO errors.
2. `npx eslint . --quiet` — exit 0, NO errors.
3. `npx jest tests/tools/cc-docs` — ALL cc-docs tests pass, 0 failed.
4. `npx jest` — the FULL suite passes, 0 failed. Report the exact passed/failed counts.
5. `git diff --stat` shows ONLY the eight files listed in SCOPE.

FAIL FAST: a non-zero exit or a failing test is a FAIL, NOT A NOTE — fix it; never report around a failure, and never suppress or skip a test to make a gate pass. The acceptance list is a GATE, not a checklist of things to try.

REPORTING RULES:Write a timestamped report to
docs_dev/<timestamp>-inc5-slice1.md  (relative to the repo root)
containing: the exact commands you ran and their real output (counts, exit codes), the final
content of each changed function/interface, any place where the spec was ambiguous and how you
resolved it, and anything you deliberately did NOT do.
DO NOT COMMIT. DO NOT PUSH. The main agent stages and commits.
Return to the orchestrator ONLY: "[DONE] inc5-slice1 - <one-line result>. Report: <path>"
or "[FAILED] inc5-slice1 - <one-line reason>. Report: <path>"
