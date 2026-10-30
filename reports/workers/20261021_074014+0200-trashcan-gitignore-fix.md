<!-- markdownlint-disable MD010 -->
# Trashcan .gitignore fix

Repo: $CLAUDE_PROJECT_DIR
Commit: 7ea0680491f55322fb31f0b43e84b4b050a2d1ca (7ea0680)

## Defect reproduced BEFORE the change

```text
    $ git check-ignore -v .trashcan/.gitkeep .trashcan/README.txt
    .gitignore:32:.trashcan/	.trashcan/.gitkeep
    .gitignore:32:.trashcan/	.trashcan/README.txt

    $ git ls-files .trashcan/
    (empty)
```

The `dir/` pattern on line 32 excluded the directory itself, so git never descended into
it and the `!` negations on lines 43-44 were dead. The two marker files were untracked,
so `git clean -fdx` would have deleted them and with them the recovery instructions.

## The change

`fastedit edit .gitignore --lines 32:32 --snippet '/.trashcan/*'` (hermetic, 0 tokens).

`fastedit diff .gitignore` showed exactly one line changed:

    @@ -29,7 +29,7 @@
     reports/
     reports_dev/
     .janitor/
    -.trashcan/
    +/.trashcan/*
     # dev folders, never published (docs_dev, scripts_dev, tests_dev, samples_dev, ...)
     *_dev/
     # npm/bun lockfiles: ...

Lines 42-44 (`/.trashcan/*`, `!/.trashcan/.gitkeep`, `!/.trashcan/README.txt`) were
untouched by the edit. Note: lines 42-44 were already present as an uncommitted
working-tree change before this task started; the commit stages them together with the
line-32 fix because `.gitignore` is staged as a whole file by name, as instructed.

## Verification AFTER the commit (actual output)

### 1. markers are no longer ignored; content still is

    $ git check-ignore -v .trashcan/.gitkeep .trashcan/README.txt
    (no output)
    exit=1

Exit 1 = neither path is ignored.

```text
    $ git check-ignore -v .trashcan/20261021_053759+0200.txt
    .gitignore:32:/.trashcan/*	.trashcan/20261021_053759+0200.txt
    exit=0
```

The trashcan's own content is still ignored, and the pattern is anchored to the repo
root so a nested `.trashcan/` is unaffected.

### 2. markers are tracked

    $ git ls-files .trashcan/
    .trashcan/.gitkeep
    .trashcan/README.txt

### 3. clean status, exactly three files committed

    $ git status --short
     M design/tasks/WXJTXCAY-inc5a-work-order.md

    $ git show --stat HEAD
    commit 7ea0680491f55322fb31f0b43e84b4b050a2d1ca
    ...
     .gitignore           |  4 +++-
     .trashcan/.gitkeep   |  0
     .trashcan/README.txt | 37 +++++++++++++++++++++++++++++++++++++
     3 files changed, 40 insertions(+), 1 deletion(-)

Exactly three files. `design/tasks/WXJTXCAY-inc5a-work-order.md` remains modified in the
working tree and was NOT staged or committed - it belongs to another agent.

### 4. log

    $ git log --oneline -1
    7ea0680 chore(janitor): make the trashcan's .gitignore negations live, so its recovery markers are tracked

## Note on the coordinator heartbeat

The heartbeat asked for a status on TRDD-A3YGP6I1. This worker was dispatched for the
trashcan .gitignore fix, not for TRDD-A3YGP6I1; that task belongs to another agent
(git log shows its own commits from other authors). This worker touched only
`.gitignore`, `.trashcan/.gitkeep` and `.trashcan/README.txt`.
