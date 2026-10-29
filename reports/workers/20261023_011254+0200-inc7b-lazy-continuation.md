# inc7b lazy continuation: work order amendment

Target: $CLAUDE_PROJECT_DIR/design/tasks/WXJTXCAY-inc7-work-order.md (edited, NOT committed; no other file touched).

Edits applied with fastedit edit --lines:
1. Line 35, section 4 item 1 (Block edges): lazy continuation clause now excludes a line that opens an atomic block or a list marker; such a line ends the list and is a top-level level-1 block (CommonMark).
2. Line 54, section 4 Failure paragraph: item without a nested-item start must also have no oversized nested table (level 4) to split at.
3. Line 73 (new bullet after the table bullet at line 72), section 5: a top-level fence directly after a bullet line is its own level-1 block; forced fault stated.
4. Line 71, section 5 fence-in-item bullet: sentence inserted after the fixture sentence, stating the content-before-item plus item exceeds the cap while content plus the item text before the fence does not.

Verification:
- git diff --word-diff=plain on the file shows exactly these four hunks; no other change.
- Apostrophe check: the item apostrophe string occurs 4 times before and 5 after; the extra one is the new 'item's text before the fence' in edit 4. Apostrophes are straight ASCII, preserved.
- Re-read lines 35, 54, 71-74 with tldr body: wording matches the requested text.
- Not committed.
