<!-- markdownlint-disable MD010 -->
```text
=== fastedit diff .gitignore ===
--- a/.gitignore
+++ b/.gitignore
@@ -39,6 +39,5 @@
 bun.lockb
 # build-bundle.mjs writes <outfile>.tmp then renames it; a crashed build can leave the .tmp behind
 servers/**/*.tmp
-/.trashcan/*
 !/.trashcan/.gitkeep
 !/.trashcan/README.txt
=== grep -n "trashcan" .gitignore ===
32:/.trashcan/*
42:!/.trashcan/.gitkeep
43:!/.trashcan/README.txt
=== git check-ignore -v ===
.gitignore:42:!/.trashcan/.gitkeep	.trashcan/.gitkeep
.gitignore:43:!/.trashcan/README.txt	.trashcan/README.txt
.gitignore:32:/.trashcan/*	.trashcan/20261021_053759+0200.txt
(exit=0)
=== git status --short ===
 M .gitignore
 M design/tasks/WXJTXCAY-inc5a-work-order.md
 M scripts/typecheck.mjs
 M tests/typecheck-gate.test.ts
?? .trashcan/
=== staged diff for .gitignore ===
```
