# TRDD-WXJTXCAY increment 5 slice 2 — step 3 work order (the fence-review fixes)

Date: 2026-10-20
Scope: ONE file's comment and ONE test file's assertions. No behaviour change is
required by the findings — the fence HANDLING is not what is wrong; the COMMENT
that claims the handling is sufficient is, in one shape, too strong, and the
TESTS are missing two assertions and carry one redundant one.

## BACKGROUND — what the review found, and what it did NOT

An adversarial review of the fence-awareness commits (00d0070, c17f1dc) returned
six findings. The orchestrator ADJUDICATED all six against the source and
accepted all six. The review itself states: "I do not consider the change
wrong" and "neither is a defect in the fence handling itself, which I could not
find fault with."

SO: DO NOT change the fence logic. The `FENCE_PATTERN`, `opensFence`,
`closesFence` and the heading patterns are CORRECT and stay exactly as they are.
The findings are about (a) the scope comment's claim and (b) the tests.

## TOOLS (mandatory — do not use Read/Edit/Write/sed -i/heredoc/redirect)

- READ: `tldr body "<file>" --from A --to B -f text` — whole-file read is
  `tldr body "<file>" --from 1 --to "$(grep -ac '' "<file>")" -f text`.
  (`grep -ac ''` counts a last line with no final newline; `wc -l` does not.)
- LOCATE BY MEANING: `jgrep "<what the code does>"` (do not use for exact names).
- WRITE: `fastedit` only. `fastedit read <file>` to see the symbol map,
  `fastedit edit` / `fastedit insert-before` / `fastedit insert-after` /
  `fastedit --lines --delete` to change it, `fastedit diff <file>` to verify,
  `fastedit undo <file>` to step back. NEVER use Edit, Write, MultiEdit,
  `sed -i`, `perl -pi`, a heredoc, or a `>`/`>>` redirect.
- `node ~/.claude/skills/quicksilver/scripts/qs.mjs` for a bulk verdict, if ever
  needed. NOT needed here — the files are small.

## SCOPE — exactly these THREE files, nothing else

1. `src/tools/cc-docs/section-tree.ts` — the scope comment ONLY (the block
   comment at the top of the file). No code change.
2. `tests/tools/cc-docs/section-tree.test.ts` — assertions ONLY.
3. `tests/tools/cc-docs/live-index.test.ts` — the ONE follow-up test described
   under "THE MISSING FOLLOW-UP TEST" below, and NOTHING else in that file.

DO NOT touch: `src/tools/cc-docs/cc-docs-search.ts`,
`cc-docs-handlers.ts`, `cc-docs-fetch.ts`, `page-text.ts`, `src/utils/*`,
`src/index.ts`, `servers/apple-docs/index.js` (the bundle — the module is not
imported by anything, so the bundle does not change; see the BUNDLE note
below), any fixture, any design document, or anything outside
`src/tools/cc-docs/` and `tests/tools/cc-docs/`.

**EXCEPTION, added 2026-10-20 after an adversarial review of this work order
found a contradiction in it: `src/tools/cc-docs/live-index.ts` and
`src/tools/cc-docs/section-tree.ts` MAY be edited TEMPORARILY to run a
mutation check, and ONLY for that.** The original version of this work order
both forbade touching those two files AND required mutating one of them — a
worker obeying the prohibition would have been right to skip the check. The
forbidding now means "do not change their behaviour in the DELIVERED result",
and the MUTATION CHECKS section says exactly how to restore them.

## THE MISSING FOLLOW-UP TEST — a review finding from an EARLIER commit, still unlanded

The post-commit review of 6e31549 (the index-parser fix) required ONE test
that does not exist yet. The orchestrator verified on 2026-10-20 that it is
STILL MISSING: `tests/tools/cc-docs/live-index.test.ts` has 40 `it` blocks and
none of them is this test. Land it now, in that file, and NOTHING else there.

**WHAT IT PINS**: a page listed TWICE UNDER THE SAME H3 in the index must
select the FIRST occurrence's path as the primary, and its `topicPaths` must
hold a SINGLE entry.

**WHY IT IS THE ONLY TIE WORTH PINNING**: two DIFFERENT H3s of one H2 can
never have equal indices (the index is the H3's ordinal position among its
H2's H3s), so that tie is unreachable by construction. The same-H3 duplicate
IS reachable, and the spec says it occurs.

**CORRECTED 2026-10-20 — THE ORIGINAL INSTRUCTION HERE WAS INCOMPLETE, NOT
WRONG, AND THE DISTINCTION MATTERS.** THE REACHABILITY CLAIM ABOVE STANDS:
the same-H3 duplicate IS reachable, and that is why the spec's premise ('the
page has one placement') needs a test. WHAT THE ORCHESTRATOR'S MUTATION RUN
MEASURED IS A DIFFERENT PROPERTY — OBSERVABILITY, not reachability: the
same-H3 duplicate's PRIMARY cannot be observed. THE MECHANISM, IN THE SCOPE
THE EVIDENCE SUPPORTS: the topic path is built from the HEADING NAMES
(`[h2, h3].join('/')` in the parser) and the ENTRY'S OWN TITLE TEXT is not
among its inputs, so TWO ENTRIES UNDER ONE H3 ALWAYS SHARE A PATH; with the
equal `h3Index` the two placements are INDISTINGUISHABLE in the output.
(THE HEADING NAMES THEMSELVES ARE PARSED FROM THE INDEX BODY, so the path is
not independent of the index content — it is independent of the ENTRY, and it
depends on the heading STRUCTURE. A reader who takes "built only from the
heading names" as "independent of the index text" will reason wrongly about
two pages whose heading texts coincide under different H2s.) MEASURED BOTH WAYS ('>' and '>=' both yield
'Guide/Step'), AND MEASURED FOR THE FALSIFYING CASE TOO: two entries under
the same H3 with DIFFERENT title text still yield ONE path and placements 2,
because the title never reaches the path. So a test asserting the same-H3
PRIMARY cannot catch a '>=' regression, and a test whose comment claims it
does is a FALSE ASSURANCE. **THE SAME-H3 CASE IS STILL WORTH PINNING, BUT
FOR THE COUNTERS, NOT THE PRIMARY**: it is what makes the spec's premise
FALSE, and the observable consequence is placements 2, retainedPages 1, and a
SINGLE topicPaths entry.

**THE TIE THAT IS DISCRIMINATING IS THE CROSS-H2 TIE**: two placements with
the SAME `h3Index` but DIFFERENT paths — e.g. '## A' / '### X' and '## B' /
'### Y', each the first H3 of its own H2, so both carry index 0. MEASURED:
'>' yields topic 'A/X' with topicPaths ['A/X','B/Y']; '>=' yields 'B/Y' with
['B/Y','A/X']. **A TEST ASSERTING A PRIMARY MUST USE THIS FORM.** The
fixture already covers it (cli-reference.md is placed under three H2s), so
the inline cross-H2 test is for pinning the comparison itself, not for
covering new ground.

**THE FIXTURE'S OWN CASE IS NOT THE TIE THIS TEST MUST PIN**: in
`tests/fixtures/cc-docs-index-llms-20261019.txt`, `quickstart.md` appears twice
but BOTH of its placements are EMPTY (no H2, no H3), which exercises the
no-H3 -> -1 branch, NOT the tie. A test that asserts the empty-path duplicate
would pass today and would NOT catch a `>=` regression on the tie: it would look
right and prove nothing. The tie this test pins needs the SAME H3 with a
NON-EMPTY path listed TWICE — two placements with the SAME `h3Index`, where
the FIRST must win.

**WRITE IT AS AN INLINE STRING** for `parseLiveIndex` with a real `##`/`###`
structure and the same URL listed under the same H3 twice. The fixture does
NOT need to be extended. **IF you extend the fixture anyway, you OBLIGE
RE-DERIVING the fixture's counters FROM THE FIXTURE** (totalEntries 19,
retainedPages 6, placements 10, excluded 9, and the invariant 19 === 10 + 9)
and updating the asserted numbers. NEVER adjust a number to make a test pass.
**The inline-string form is the intended one — do not extend the fixture.**

**THE ORCHESTRATOR MEASURED THE ACTUAL BEHAVIOUR on 2026-10-20** against this
tree, for exactly the input described above (`## Guide` / `### Step` /
`- [Page](.../p.md): P` / `### Step` / `- [Page](.../p.md): P`):

```
pages:  [{ url: '.../p.md', topic: 'Guide/Step', topicPaths: ['Guide/Step'] }]
counts: { totalEntries: 2, retainedPages: 1, placements: 2, excluded: 0 }
```

So the behaviour is CORRECT TODAY (first occurrence wins; one path). Your test
must ASSERT THAT — the primary is `Guide/Step`, `topicPaths` is exactly
`['Guide/Step']` (length 1), and `placements` is 2 (two entries, one page). The
test's value is that it FAILS if the tie-break ever becomes `>=`.

**THIS TEST IS A MUTATION TARGET, AND YOU MUST PROVE IT.** After the test
passes, break the tie-break in the source (the strict `>` that compares the
H3 index) — change it to `>=` — and confirm YOUR NEW TEST FAILS. Report the
failure. **Then restore the source exactly** and verify with `git diff --stat`
that `src/tools/cc-docs/live-index.ts` is UNCHANGED. A mutation left in place is
a FAIL.

## THE SIX FINDINGS, AND WHAT TO DO WITH EACH

### Finding 1 (SHOULD) — the scope comment's refutation is one shape too strong

The comment currently says (quote it exactly from the file before editing):

> So a heading inside a fence the module does not recognise (a fence indented 4+
> inside a list item, or one behind a blockquote marker) is ALSO not
> heading-shaped, and is therefore not recognised as a heading either.

**THIS IS FALSE IN ONE SHAPE, MEASURED BY THE ORCHESTRATOR** (not by the
review) on 2026-10-20 against this exact tree:

```
- item
    ```bash
## not a heading
    ```
```

The fence is indented 4, so `FENCE_PATTERN` (`/^ {0,3}(`{3,}|~{3,})(.*)$/`)
does not match it and NO fence state opens. The `## not a heading` line is at
column 0, so `H2_PATTERN` matches it and it OPENS A UNIT. Measured output:
`units: [["not a heading"]]`. CommonMark reads that line as CODE (content inside
a fence is code whatever its indentation). So the module recognises a heading
that does not exist.

**THE OTHER THREE SHAPES ARE CORRECT** and were measured too — keep them named
as correct, do not delete them:
- a blockquote fence → `units: []` (correct);
- a fence indented 2 with a heading indented 2 → `units: []` (correct);
- a fence at column 0 with a heading indented 4 → `units: []` (correct).

**THE FIX.** The claim holds only when the heading is indented AT LEAST AS MUCH
AS ITS FENCE. Rewrite the paragraph to say THAT, and name the residual case
explicitly: a fence indented 4+ whose CONTENT is at column 0-3 is not
recognised as a fence, and a column-0 heading inside it IS recognised.

**THE FIX MUST ALSO STATE THE CONSEQUENCE HONESTLY**: the residual case is a
recognition defect (a heading that is really code is treated as a heading, so
it opens a unit and splits the unit above it). It is NOT a crash, not a
corruption, and it needs an authoring inconsistency (a fence indented deeper
than its own content) to occur.

**DO NOT FIX THE BEHAVIOUR.** Container awareness (blockquote-marker stripping,
list-indentation tracking) is a different module design, a different increment,
and a bigger surface. The work order's SCOPE is a comment and a test. The
correct engineering move here is to make the CLAIM TRUE, not to make the module
handle a shape the corpus does not use. If you believe the behaviour should be
fixed in this slice, STOP and report it instead of doing it — say so in your
report and let the orchestrator decide.

### Finding 2 (SHOULD) — the refutation's mechanism is a coincidence of two regexes

`FENCE_PATTERN`'s `^ {0,3}` and `H2_PATTERN`/`H3_PATTERN`'s `^ {0,3}` agree
TODAY. NOTHING in the code relates them: they are three independent constants
that happen to share a limit. The comment states the agreement as a property of
the module; it is a property of two literals a later edit can separate.

**THE FIX.** In the same comment, say that the two limits COINCIDE TODAY, and
that a change to EITHER pattern must re-check the other. Name the concrete
future risk: a later step that widens the heading patterns (the card asks for
"indented ATX H2/H3" recognition) would silently break the coupling the
paragraph relies on, and no test would fail.

### Finding 3 (NIT) — the byte-range test does not pin the fence's OPENING line

In the test `keeps a fenced block inside its unit body and byte range`, the
opening marker line (```` ```bash ````) is asserted NOWHERE. An implementation
that stripped fence markers from bodies would pass the current test. Add ONE
assertion that the opening marker line is in the unit's body. Keep the existing
assertions; add to them.

### Finding 4 (NIT) — the straddling test's comment overstates the fixture

In `treats a heading inside a fence that straddles it as content`, the comment
says "while the units on either side are still formed" — but there is no unit
STRICTLY BEFORE the fence: the fence sits inside the 'Guide' unit's lead, so
'Guide' CONTAINS the fence rather than preceding it. Fix the WORDING. Do not
change the test's assertions — it does exercise the straddle correctly.

### Finding 5 (NIT) — the longer-run test carries a redundant assertion

In `closes a fence on a run longer than the opener`, the line

```ts
expect(units[1].headingPath).toEqual(['Guide', 'Real step']);
```

is fully determined by the `toEqual` on `units.map((unit) => unit.headingPath)`
a few lines above, and cannot fail independently. This is the noise pattern the
SAME review round flagged and that the series has been removing elsewhere — so
adding one here is inconsistent with the work being done alongside it. REMOVE
that line.

### Finding 6 (NIT) — the unclosed-fence paragraph reads as content loss

The comment says "a single unrecognised closer costs the page its whole lower
half as units". That is accurate — the CONTENT is preserved, absorbed into the
last unit's body; only the UNITS are lost — but a reader skimming it may read
"costs the page its whole lower half" as the text being dropped. Add the clause
that the text is preserved in the last unit's body; only the units are lost.

## A SKIPPED TEST THAT DOCUMENTS THE RESIDUAL DEFECT (AMENDED 2026-10-20)

**REQUIRED** — a SKIPPED test in `tests/tools/cc-docs/section-tree.test.ts` that
documents the residual shape as a KNOWN DEFECT.

**IT IS SKIPPED, AND IT ASSERTS THE CORRECT BEHAVIOUR. THAT IS THE POINT.**

```ts
it.skip('KNOWN DEFECT: a column-0 heading inside a fence indented 4+ is misrecognised as a heading', () => {
  // ... the residual text ...
  const units = buildSectionTree(text);
  // CommonMark reads '## not a heading' as CODE: it is inside a fenced block,
  // so it is content, not a heading. The CORRECT result is no units at all.
  // THE MODULE TODAY MISRECOGNISES IT (the fence at indent 4 opens no fence
  // state, and the column-0 heading is heading-shaped), so this test is
  // SKIPPED rather than failing.
  //
  // Whoever fixes the fence handling (container awareness — see the card's
  // STATE block) DELETES the `.skip` and the test must go GREEN. If it does
  // not, the fix is wrong.
  expect(units.map((unit) => unit.headingPath)).toEqual([]);
});
```

**WHY SKIPPED, AND NOT A PASSING TEST THAT ASSERTS THE DEFECT.** An
adversarial review of this work order raised it and the orchestrator ACCEPTED
it. A passing test that asserts `[['not a heading']]` — the misrecognition —
makes the DEFECT LOAD-BEARING and MACHINE-ENFORCED: it is a regression guard in
the WRONG DIRECTION, so any later fix to the fence handling breaks the test,
and the natural response to a broken test is to update the test. A future
developer will trust the passing assertion over the prose comment. A skipped
test that asserts the CORRECT behaviour documents the defect, refuses to pass
while the bug is live, and turns GREEN the moment the bug is fixed — a
one-token change, and a change that can only be made by someone who fixed the
behaviour.

**THE TEST NAME MUST MAKE THE DEFECT OBVIOUS TO SOMEONE WHO ONLY READS THE
TEST LIST.** It must say that this is a known defect, not a specification.

**DO NOT write a test that asserts the CURRENT (wrong) behaviour as a passing
test.** The body states what SHOULD happen; the `.skip` says it does not yet.

**DO NOT fix the fence behaviour in this slice** (see finding 1's "DO NOT FIX
THE BEHAVIOUR"). But the skipped test is the PLACE where the fix lands later,
and its comment must name where: the card's STATE block records the residual
defect; the fix belongs to a later increment (container awareness).

## THE SCOPE COMMENT'S CORPUS FIGURE (AMENDED 2026-10-20)

The comment must state the LIMIT, that it needs an authoring inconsistency to
occur, and that a scan of the live corpus on 2026-10-20 found no occurrence.

**IT MUST NOT PIN THE EXACT FENCE-LINE COUNT (554).** That number is the one
that decays fastest — a single new page with an indented fence changes it —
and a negative result in a source comment is a claim about a MOMENT that a
future corpus change falsifies silently. Say the scan's DATE and that it found
no occurrence, mark it as a DATED OBSERVATION, and leave the exact figures to
the tracked record: the card's STATE block carries them (228 pages, 554 fences
indented 4+, 0 occurrences), and that is where a reader looks for a figure that
a later session can re-derive. The comment carries the LIMIT and the reason it
is acceptable; the card carries the MEASUREMENT.

## THE CORPUS SCAN (already run by the orchestrator — do NOT re-run)

The orchestrator scanned the LIVE corpus on 2026-10-20: the llms.txt index and
every page it names, looking for a fence indented 4+ whose content is at column
0-3. **THE MEASURED RESULT:**

```
TOTAL_URLS 228  CHECKED 228  indented4plusFenceLines 554
headingAtCol0_insideUnrecognisedFence 0
```

Read that as: of the 228 pages the live index names, all 228 were fetched and
scanned; 554 lines across them open a fence indented 4 or more; and in NONE of
them does a column-0 heading sit inside such a fence.

**THE COMMENT MUST CARRY THE DATE AND THE FACT OF NO OCCURRENCE, AND MUST NOT
CARRY THE 554** — see THE SCOPE COMMENT'S CORPUS FIGURE above, which explains
why. The exact figures live in the card's STATE block, which is the tracked
record and where a later session re-derives them.

**IF YOU RE-RUN THE SCAN ANYWAY, YOU MAY NOT CHANGE THE FIGURE IN THE COMMENT.**
The comment states the 2026-10-20 observation; a re-scan on a later date
measures a different corpus and would make the dated statement wrong. If you
re-run it and get a different number, REPORT the new number and keep the
2026-10-20 statement.

**IF YOU RE-RUN THE SCAN, YOU MAY NOT CHANGE THE FIGURE.** The comment states
the 2026-10-20 measurement; a re-scan on a later date measures a different
corpus and would make the comment's dated figure wrong. If you re-run it and get
a different number, REPORT the new number and keep the 2026-10-20 figure in the
comment.

## ACCEPTANCE — all must pass before you report; a non-zero exit or a failing test is a FAIL, not a note

1. `npx tsc --noEmit`             -> exit 0, NO errors
2. `npx eslint . --quiet`         -> exit 0, NO errors
3. `npx jest tests/tools/cc-docs/section-tree.test.ts` -> 0 failed (report the count)
4. `npx jest tests/tools/cc-docs` -> 0 failed (report the count)
5. `npx jest`                     -> full suite, 0 failed; report the EXACT passed/failed/skipped counts
6. `git status --short`           -> ONLY the three files above are modified. NOTHING else
   is changed or untracked. `git diff --stat` shows ONLY those three files.
   THE TWO MUTATION-TARGET SOURCE FILES MUST BE IN THEIR DELIVERED STATE —
   the check is against the state YOU delivered, NOT against HEAD, and `git
   diff` CANNOT establish it: a file you mutated and restored is
   indistinguishable from an untouched file in `git diff` when the file has
   uncommitted edits of its own, which is exactly the case here. THE CHECK
   THAT WORKS: the MUTATION CHECKS section's backup-and-restore route records
   a `shasum` of each file BEFORE the mutation; re-run `shasum` AFTER the
   restore and compare with the recorded value. Equal means the mutation is
   gone. Report both values.

**BUNDLE: do NOT rebuild it.** `src/tools/cc-docs/section-tree.ts` is imported
by NOTHING (the slice is standalone; inc 9 wires it), so the generated bundle
`servers/apple-docs/index.js` does not change. `npx jest` includes
`tests/bundle-freshness.test.ts`, which compares the committed bundle with a
fresh build — it must still PASS, and it will, because no source file the
bundle includes changed.
**MUTATION CHECKS (AMENDED 2026-10-20 — do all three, and report the numbers)**:
after the tests pass, prove each NEW/CHANGED assertion can actually fail, by
temporarily breaking the source and observing the failure.

**YOU MAY TEMPORARILY EDIT `src/tools/cc-docs/live-index.ts` AND
`src/tools/cc-docs/section-tree.ts` TO RUN A MUTATION.** The "DO NOT touch"
list above is RESCINDED for mutation purposes ONLY, and ONLY if you restore
each file BYTE-FOR-BYTE afterwards — "DO NOT touch" now means "do not change
their behaviour in the DELIVERED result". Break ONE thing at a time and undo it
immediately (use `fastedit undo`).
**IF fastedit REFUSES the mutation edit, DO NOT FIGHT IT AND DO NOT SKIP THE
CHECK.** Two sanctioned routes, in this order:
  1. THE BACKUP-AND-RESTORE ROUTE (preferred): BEFORE mutating, RECORD THE
     CHECKSUM OF THE ORIGINAL FILE IN PLACE (`shasum src/tools/cc-docs/
     section-tree.ts` — the file you are about to mutate, NOT a copy of it),
     THEN copy that same original to a scratch location OUTSIDE the repo (e.g.
     under /tmp — never inside it; a previous worker littered the repo with
     probe files). Mutate the REAL file in place, run the test, then RESTORE
     the file from the backup with `cp`, and VERIFY the restore by re-running
     `shasum` on the ORIGINAL PATH and comparing with the recorded value.
     THE ORDER MATTERS: hash the original BEFORE copying, and hash the
     original path (not the backup) after the restore — the backup is only
     the way back, the checksum on the original is the proof. The checksum is the check: a restored file and an untouched file
     look IDENTICAL in `git diff` when the file had uncommitted edits of its
     own, which is exactly the case here.
     **WHY THE BACKUP IS A RESTORE POINT AND NOT A REPLACEMENT: the test
     imports the module by a FIXED RELATIVE PATH
     (`../../../src/tools/cc-docs/section-tree.js`), so a mutated copy
     sitting outside the repo is NOT what the test loads — pointing the test
     at the copy would mean editing the test file's import, which is a FOURTH
     mutated file and is NOT authorised here. The copy is a way back, not a
     substitute for the file under test.**
  2. THE MUTATE-AND-UNDO ROUTE: if a backup cannot be taken, mutate the real
     file and undo it with `fastedit undo`, then VERIFY the restore with
     `git diff` on that file being empty.
If BOTH routes fail, REPORT the refusal and the exact snippet VERBATIM and
move on to the other checks. An unmet mutation check is a REPORTABLE outcome,
not a silent skip and not a fabrication.


The three mutations:

- **(a) the tie-break.** In `src/tools/cc-docs/live-index.ts`, change the strict
  `>` that compares the H3 index to `>=`. The new follow-up test MUST fail.
  Report the number of failing tests.
- **(b) the opening-marker assertion.** In `src/tools/cc-docs/section-tree.ts`,
  change the body expression in `closeUnit` (and `closeChildUnit` if the
  assertion needs it) from `text.slice(open.bodyStart, bodyEnd)` to one that
  DROPS the opening fence marker line — e.g. append `.replace(/^```.*$/m, '')`
  to the slice result. The new opening-marker assertion MUST fail. Report the
  number.
- **(c) the residual defect.** Un-skip the new skipped residual-case test ONCE
  (`it.skip` -> `it`), run it, and confirm it FAILS with the expected diff: the
  current result `[['not a heading']]` against the expected `[]`. Report that
  output. Then RE-SKIP it.

**THE TWO MUTATIONS THAT WERE IN THE EARLIER VERSION OF THIS WORK ORDER ARE
GONE, AND WHY.** The earlier version asked for `H2_PATTERN`'s `^ {0,3}` widened
to `^ {0,}` and `FENCE_PATTERN`'s `^ {0,3}` narrowed to `^ {0,2}`. An
adversarial review of this work order showed BOTH are non-discriminating: the
heading widening breaks many unrelated tests (so the worker cannot tell "the
residual assertion caught it" from "something else caught it"), and the fence
narrowing CANNOT change the residual test's result at all, because that fence
is at indent 4 and is therefore unrecognised under BOTH patterns. The second
was an acceptance criterion no faithful worker could satisfy. The mutations
above replace them.

**RESTORE, AND PROVE IT.** After EVERY mutation, `git diff` on each mutated
source file must be EMPTY and `git diff --stat` must show only the intended
delivered changes. A mutation left in place is a FAIL.

## REPORTING RULES

Write a timestamped report to
`docs_dev/<timestamp>-inc5-slice2-step3-fence-review-fixes.md` (relative to the
repo root) containing: the exact commands you ran and their REAL output
(counts, exit codes), the FINAL text of the rewritten scope-comment paragraph
and the final text of every test you added, changed or removed, the corpus-scan
figure you put in the comment and where you got it, the MUTATION numbers, every
place you had to make a judgment call, and anything you deliberately did NOT do
(especially: any behaviour change you did NOT make, and why).

DO NOT COMMIT. DO NOT PUSH. DO NOT STAGE. The orchestrator stages and commits.

Return to the orchestrator ONLY: "[DONE] inc5-slice2-step3 - <one-line result>.
Report: <path>" or "[FAILED] inc5-slice2-step3 - <one-line reason>. Report:
<path>" — max 2 lines, no code blocks, no file contents.
