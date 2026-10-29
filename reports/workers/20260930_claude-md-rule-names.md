# CLAUDE.md rule-name correction

Backup of pre-edit file: `$CLAUDE_PROJECT_DIR/docs_dev/claude-config-snapshot/pre-edit-H/CLAUDE.md`

## Search scope (per coordinator refinement)

Searched every cited name across live `~/.claude/rules/`, `~/.claude/rules-reference/`,
`~/.claude/skills/`, `~/.claude/plugins/` (including plugin caches), `~/.claude/agents/`,
`~/.claude/commands/` — both by filename (`find -iname`) and by content (`grep -rl`).
Excluded: session transcripts (`~/.claude/projects/*.jsonl`), TRDD `design/tasks/` and
`design/archived/` cards (mere mentions, not rule definitions), and retired/backup rule
directories (`rules_backup/`, `rules-pre-fable51-20260916_221302+0200/`, `rules-orphans-backup/`,
`rules-superseded/`) — these are historical debris from a 2026-09-16 rule consolidation, not
live rules any agent loads.

## Mapping table

| Cited name | Found live, where | Verdict | Replacement |
|---|---|---|---|
| `use-tldr-code-and-fastedit` | only in `rules-pre-fable51-20260916_221302+0200/use-tldr-code-and-fastedit.md` (retired backup) | stale — merged into `code-tools-tldr-fastedit.md` | `code-tools-tldr-fastedit` |
| `use-llm-externalizer` | `~/.claude/rules/use-llm-externalizer.md` **and** `~/.claude/plugins/cache/emasoft-plugins/llm-externalizer/13.6.0/rules/use-llm-externalizer.md` (the plugin ships this exact rule) | real, current | unchanged |
| `never_use_sed` | only in `rules_backup/never_use_sed.md` and the pre-fable51 backup (retired); no live file or skill by this name | stale, no live equivalent as a standalone rule — its content (forbid `sed -i`/scripted edits) is already covered inside `code-tools-tldr-fastedit.md`, which is already cited in the same list | removed (would duplicate `code-tools-tldr-fastedit`) |
| `use-safe-delete` | `~/.claude/rules/use-safe-delete.md` | real, current | unchanged |
| `claim-verification` | only in `rules_backup/claim-verification.md` and pre-fable51 backup (retired) | stale — its content (VERIFIED/INFERRED/UNCERTAIN markers) now lives in `verification-and-evidence.md` | `verification-and-evidence` |
| `check-all-files-after-breaking-change` | only in `rules_backup/check-all-files-after-breaking-change.md` and pre-fable51 backup (retired) | stale — its content ("After a breaking change, sweep the whole project") now lives in `verification-and-evidence.md`, same file as `claim-verification` above (deduped) | `verification-and-evidence` (dedupe — already added) |
| `agent-reports-location` | `~/.claude/rules-reference/agent-reports-location-full.md` (a "full reference" doc, not the rule itself) and `rules_backup/agent-reports-location.md` (retired); no live standalone rule file | stale as a standalone rule name — its content now lives in `reports-and-memory.md`, which itself cites `agent-reports-location-full.md` as further reading | `reports-and-memory` |

Final corrected list: `code-tools-tldr-fastedit`, `use-llm-externalizer`, `use-safe-delete`,
`verification-and-evidence`, `reports-and-memory` (5 names, down from 7 — two stale names
folded into `verification-and-evidence`, one stale name dropped as a pure duplicate of
`code-tools-tldr-fastedit`'s already-covered content).

Also corrected the same stale citation in the **Housekeeping** paragraph:
`(rule \`agent-reports-location\`)` → `(rule \`reports-and-memory\`)`.

**RULE 0**'s citation of `use-safe-delete` (line 9) was already correct — verified, left
unchanged.

## Diff applied (via `fastedit edit --replace "How work is done"`)

```diff
41c41
< **Housekeeping.** ... Reports go under `<main-repo>/reports/<component>/<timestamp>-<name>.md` (rule `agent-reports-location`).
---
> **Housekeeping.** ... Reports go under `<main-repo>/reports/<component>/<timestamp>-<name>.md` (rule `reports-and-memory`).
43c43
< **Tooling rules** (in `~/.claude/rules/`, always loaded): `use-tldr-code-and-fastedit`, `use-llm-externalizer`, `never_use_sed`, `use-safe-delete`, `claim-verification`, `check-all-files-after-breaking-change`, `agent-reports-location`.
---
> **Tooling rules** (in `~/.claude/rules/`, always loaded): `code-tools-tldr-fastedit`, `use-llm-externalizer`, `use-safe-delete`, `verification-and-evidence`, `reports-and-memory`.
```

Verified against the pre-edit backup with `diff`: only these two lines changed, nothing else in
the file was touched.
