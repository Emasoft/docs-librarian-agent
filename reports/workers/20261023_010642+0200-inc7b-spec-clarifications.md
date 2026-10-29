# inc7b spec clarifications

Target: $CLAUDE_PROJECT_DIR/design/tasks/WXJTXCAY-inc7-work-order.md
Result: both clarifications applied. Nothing committed. No other file touched (src/ and tests/ untouched, .env not read).

## Edits

1. Section 4, item "1. Block edges:" (line 35): the requested sentences were appended to the end of that same line. The original text is an exact prefix of the new line (checked by comparing the git diff removed line with the added line).
2. Section 5: new bullet at line 71, directly after the bullet beginning "A multi-line list item near the cap": "A list item whose body contains a fence near the cap is not cut at the fence edge. Forced fault: a splitter treating every fence start as a level-1 edge must fail this test."

## Verification

- fastedit edit exited 0 for both edits.
- git diff against HEAD for the work-order file: two hunks only (line 35 modified, one line inserted after original line 70). File is now 90 lines.
- Apostrophes: straight ASCII only, zero curly apostrophes in the file. Words written with apostrophes (unit's, CommonMark's) present on line 35.
- Note on the tool: fastedit diff showed only the second edit (it diffs against the latest backup), so the first edit was verified with git diff and a tldr re-read instead.
- Not run: no type-check or tests, since only a Markdown file changed.

## Consistency check

The new sentence (tables, fences and HTML/MDX blocks inside a list item are not level-1 edges) agrees with section 4 item 2 (top-level list-item starts are the split points) and with the new section 5 bullet. No conflicting wording found elsewhere in the file.
