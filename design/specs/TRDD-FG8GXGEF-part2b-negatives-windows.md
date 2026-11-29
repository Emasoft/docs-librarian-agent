# TRDD-FG8GXGEF Part 2b: off-topic queries, a second J3/U sample, best-window reading cost

Owner card decision 06:05. Harness: `scripts_dev/measure-pass1-recall.ts` (Part 2, run 2 version). Part 3c waits for this.

## Labels
Add 8 negatives (`expected: []`, `expectedSections: []`, why starting "Negative 2026-11-29"), each kept ONLY if its key
term has 0 occurrences in `reports_dev/cc-docs/llms-full-cache/llms-full.txt` (count with
`tldr search --regex "<term>" <file> --lang text -k 1000` or a count of the cached text from the harness, case-insensitive);
a query whose term occurs is dropped and listed in the report with its count, never kept:
1. "use Claude Code inside the Eclipse IDE" (Eclipse); 2. "run Claude Code as a Jupyter notebook kernel" (Jupyter);
3. "pay for my Claude Code subscription with PayPal" (PayPal); 4. "install Claude Code on Windows XP" (Windows XP);
5. "sync my Claude Code settings through Dropbox" (Dropbox); 6. "export a Claude Code conversation to a Word docx file"
(docx); 7. "make Claude Code read its answers aloud with text to speech" (text to speech|text-to-speech);
8. "translate the Claude Code interface into Klingon" (Klingon).

## Run
Arms J3 and U only (same code as run 2: plain top-N pages, chunked section pass), all labels (22 + kept negatives).
Store per section in the pool every window score and text length. New metric `readCharsBestWindow`: like `readChars`, but
each ranked section up to and including the first expected one costs only its best window text length (+120 per
pointer). Report per arm: hit@1/3/5, found, median and max of both read metrics, mean cost, and for every query the best
section score; and the best-score distribution of positives (min, p10, median) beside every negative score.
Compare J3 vs U hit@1 with run 2 (second sample). Cost guard 1.00 USD; `--dry-run` first, then a 1-query probe, then the run.

## Not in this part
Choosing the floor or the pointer form: the orchestrator decides from these numbers.
