# sectionId format — COPY SET census (read-only)

Date: 2026-10-21
Scope: repository `$CLAUDE_PROJECT_DIR` — tracked AND untracked files,
including the gitignored `*_dev/` folders; excluding `node_modules/`, `.git/`, `dist/`, `build/`.
Nothing was modified. No commit. No staging. The only file written is this report
(`reports/` is gitignored).

## 0. THE RULE AND ITS AUTHORING HOME

Authoring home: `design/tasks/WXJTXCAY-inc5-slice2-work-order.md`, section
`### THE sectionId — THE FORMAT IS DECIDED (2026-10-20, slice 2 step 1 review) and FIXED`
(lines 120–152; the format's normative clauses are lines 122–148).

The home states the copy rule in two halves:

1. **Subject test** (line 132): "A DOCUMENT IS A COPY IF AND ONLY IF ITS OWN SUBJECT IS THE FORMAT
   — whatever it is called, and however it is phrased." A document that merely QUOTES the rule to
   DESCRIBE it for another subject (a commit message, a review, a report, a progress summary, a
   skill page) is NOT a copy. But "A COPY THAT ALSO CARRIES PROSE ABOUT THE RULE IS STILL A COPY."
2. **Enumeration** (line 132, same bullet): the format's own pointer/enumeration names the
   carriers — the spec's coverage-map entry, the card's requirement line, the card's STATE block,
   and the implementing module's comment. "THE ENUMERATION — NOT THE TEST — IS WHAT PUTS A DOCUMENT
   IN THE SET, so a document named here is a copy whatever its subject is." The set is OPEN: "a
   carrier the search finds that is neither one of these four documents nor a copy's inline filter
   JOINS THE SET rather than contradicting this enumeration."

## 1. THE COPY SET

**4 existing copy passages in 2 documents + 1 copy to be written (the module's comment) = 5
carriers.** No new DOCUMENT joined the set by search (the open-set clause found no carrier outside
the enumerated documents that passes the subject test — see §2).

### 1.1 Enumeration-named copies (the home's own list)

| # | Path | Line | Distinctive wording proving it is the format's copy |
|---|---|---|---|
| C1 | `design/requirements/WXJTXCAY-cc-docs-increment-traps.md` | 142 (the coverage-map entry `'IDs and citations' (derivation half) -> inc 5.`) | Carries the format verbatim in its own wording: "`<pageSlug>--<pathSegment>...`, or `<pageSlug>` alone for a unit with an EMPTY heading path"; "the slug rule is pinned exactly — A-Z mapped to a-z, every character outside [a-z0-9] becomes `-`…"; "`_` and `~` are RESERVED MARKERS the slug rule can never produce"; "a heading that slugifies to nothing yields the segment `_`"; "`~2`, `~3` appended to the last segment of the SLUGGED HEADING PATH — where 'the slugged heading path' means the FULL `--`-joined chain of slugged heading segments, NOT the last segment alone and NOT the raw heading text"; the scope example "`p--a--setup`, `p--a--setup~2` and `p--b--setup`"; "an ordinal is per full chain, never per last segment"; INJECTIVE, locale-independent, "NOT an inferred browser slug", the corpus-root trade, "DOCUMENT ORDER IS A RECORDED DEVIATION", "CHANGING THE FORMAT LATER IS A BREAKING CHANGE". It also carries the copy-criterion and the pointer back to the home. |
| C2 | `design/tasks/TRDD-20261018_233704+0200-WXJTXCAY-add-cc-docs-search-from-the-live-claude-code-documentation-i.md` | 25 (the `STATE=` block) | "THE sectionId FORMAT IS DECIDED AND FIXED (2026-10-20): `<pageSlug>--<pathSegment>…`, where pageSlug is the page's FULL CORPUS-RELATIVE PATH minus the .md extension … a unit with an EMPTY heading path (the page intro) has the id `<pageSlug>` ALONE; the slug rule reserves `_` and `~` (which it can never produce), an empty slug yields `_`, and the occurrence ordinal is `~2`, `~3` appended to the last segment of the SLUGGED HEADING PATH … the ids are `p--a--setup`, `p--a--setup~2` and `p--b--setup` … THE DEFINITION'S AUTHORING HOME IS design/tasks/WXJTXCAY-inc5-slice2-work-order.md; the spec's coverage-map entry, the card's requirement line and this STATE block are COPIES of it". |
| C3 | same card | 69 (the `IDs and citations:` requirement line and its `[AMENDED 2026-10-20: …]` bracket) | "The occurrence ordinal is keyed on the SLUGGED heading path — where 'the slugged heading path' means the FULL `--`-joined chain of slugged heading segments, NOT the last segment alone and NOT the raw heading text — so that two different headings which slugify alike still get distinct ids. CONCRETELY: on a page whose corpus-relative path is `p.md` … the ids are `p--a--setup`, `p--a--setup~2` and `p--b--setup` — the third unit gets NO ordinal, because its full chain differs"; "document order is met by the TREE's order, not by an id component — a RECORDED DEVIATION". |
| C4 | `src/tools/cc-docs/section-tree.ts` (or wherever the implementation puts the derivation) | does not exist yet | See §4: the module's comment is a copy TO BE WRITTEN by the implementation, not a copy to edit. Today the module carries only the one-line pointer at line 80. |

### 1.2 An additional copy passage found by search, INSIDE an enumerated copy document

| # | Path | Line | Why it is a copy |
|---|---|---|---|
| C5 | `design/requirements/WXJTXCAY-cc-docs-increment-traps.md` | 40 (trap **T3**, "sectionId stability") | T3's own subject IS a clause of the format — the format's stability rule — not some other subject. It states the format's derivation inputs and the deviation verbatim: "DOCUMENT ORDER IS A RECORDED DEVIATION from this literal requirement: the DECIDED format derives the id from page identity, heading path and occurrence ordinal only, and satisfies document order by the TREE's order, because a within-page positional index would change every later id when an unrelated section is added earlier — and STABILITY is the stated requirement." Under the home's subject test ("A DOCUMENT AUTHORED ABOUT THE FORMAT IS A COPY, WHATEVER ELSE IT ALSO COVERS") this qualifies. The enumeration counts DOCUMENTS (the traps file is one document, already in the set) and names "its coverage-map entry" as the copy of THAT document — but the enumeration is explicitly not a closed count of carriers, and T3 is a second passage of the same document that states a clause of the format. **An implementation changing the format must reach T3 in the same edit, or the traps file will hold a precise clause in one place and a partial one in another — the exact defect the rule was written to close.** Flagged explicitly because it is a judgement call, not a mechanically derived fact: if the implementer reads "ONE copy, its coverage-map entry" as a closed count of passages, T3 is the one omission that count would cause. |

### 1.3 Kept in step, but NOT a copy (an obligation-bearing pointer)

| Path | Line | Why not a copy, but why it must still move |
|---|---|---|
| `design/tasks/TRDD-20261018_233704+0200-WXJTXCAY-add-cc-docs-search-from-the-live-claude-code-documentation-i.md` | 26 (the `NEXT ACTION=` / increment-list field) | Its own subject is the INCREMENT PLAN, not the format — the subject test excludes it. But it is a POINTER back to the home that states the obligations ("THE COPIES (5a) MUST KEEP IN STEP ARE ENUMERATED BY THE HOME, NOT GUESSED, AND THE ENUMERATION IS NOT A CLOSED COUNT: … the traps file's coverage-map entry, THIS card's requirement line, THIS card's STATE block, and the implementing module's comment"), and it quotes the format's stability invariant ("AN id DEPENDS ON THE PAGE, THE HEADING PATH AND THE OCCURRENCE COUNT OF THAT PATH, NEVER ON A POSITIONAL INDEX"). The home says the copy rule governs the pointers too: "the copies' own pointers back to this file must be kept in step AS TO THE OBLIGATIONS THEY STATE — with each other and with the home". So it is not a copy, but an edit that changes the home's enumeration must not leave it stale. |

## 2. FILES SEARCHED AND CLASSIFIED **NOT** A COPY

| Path | Reason |
|---|---|
| `src/tools/cc-docs/section-tree.ts:80` | One-line pointer only; states no clause of the format. See §4. |
| `scripts/cc-docs-corpus-fence-scan.mjs:300–340` | Its own subject is the CORPUS FENCE MEASUREMENT, not the id format. It *implements* a slug function (`slugSegment`, line 308) and comments on aliasing ("A unit's heading path is slugged and joined with `--`", line 303; "the ~N mechanism handles by design", line 307; "The id depends on the PAGE, the heading path and the occurrence count of that path WITHIN THE PAGE", line 327) — prose describing the format for the measurement's subject. NOT a copy under the subject test. (The home's "a source comment in the implementing module may also carry one" refers to the module's comment, not to this script. If the implementation later puts the format's rule in a `section-id.ts`, THAT file's comment becomes the copy — the home names the module as a CATEGORY, not a file.) |
| `reports/advisor/20261019_235900+0200-cc-docs-remaining-architecture.md:262–284` | An advisor report on the remaining architecture. Quotes "occurrence ordinal" (lines 263, 277) and "page identity, heading path, occurrence ordinal, and document order" — the CARD's requirement text, to describe the increment's subject. It predates the DECIDED format: no `pageSlug`, no `pathSegment`, no reserved markers, no `p--a--setup`. NOT a copy (a report quoting the rule for another subject). |
| `docs_dev/20261021_010000+0200-wxjtxcay-measure-round-12.md:625` | A measurement report. It QUOTES the home's rule verbatim ("DEFINED HERE, AS THE FULL `--`-joined chain of slugged heading segments", plus the authoring-home paragraph) in order to report what the rule says. Its own subject is the measurement, not the format. NOT a copy. |
| `docs_dev/trdd-wxjtxcay-increment5-workorder.md:17` | The increment-5 work order states the id's four inputs ("page identity (canonical URL), heading path, occurrence ordinal among duplicate heading paths, and document order") — the CARD's requirement text, not the DECIDED format. Its subject is the increment's work. NOT a copy (no `pageSlug`, no `pathSegment`, no reserved markers, no ordinal-scope example). |
| `docs_dev/TRDD-WXJTXCAY-candidate.md:52`, `docs_dev/TRDD-WXJTXCAY-corrupt-backup.md:65`, `docs_dev/cc-docs-trdd-recovery/design/tasks/TRDD-20261018_233704+0200-WXJTXCAY-add-cc-docs-search-from-the-live-claude-code-documentation-i.md:52` | Card RECOVERY SNAPSHOTS / backups of the card as it was BEFORE the format was decided (verified: 0 occurrences of "FORMAT IS DECIDED", 0 of `pageSlug`/`pathSegment`). Their subject is the card's recovery, not the format. NOT copies. All three are gitignored (`*_dev/`). |
| `design/tasks/WXJTXCAY-inc5-slice2-step3-work-order.md:71` | "the index is the H3's ordinal position among its H2's H3s" — the index-parser's TIE rule, a different ordinal entirely. Subject: the fence/parser step. NOT a copy. |
| `design/tasks/WXJTXCAY-inc5-slice1-work-order.md:15` | "a markdown heading's slug is its text VERBATIM — case and punctuation preserved, NOT lowercased" — the FIXTURE's slug rule, explicitly a different rule. Subject: the index fixture. NOT a copy. |
| `tests/tools/cc-docs/live-index.test.ts:413` | "the H3's ordinal position among its OWN H2's H3s" — the index tie rule, not the id format. NOT a copy. |
| `tests/tools/cc-docs/section-tree.test.ts` | Zero occurrences of `sectionId` (verified: `grep -c sectionId` = 0). The tree's unit-shape tests carry no format wording. NOT a copy. |
| `src/schemas/cc-docs.schema.ts:22`, `src/tools/definitions.ts:742`, `src/tools/handlers.ts:394`, `src/tools/cc-docs/cc-docs-handlers.ts:62,64`, `tests/tools/cc-docs/tool-registration.test.ts:6,123,130–131`, `servers/apple-docs/index.js:37012,37304,39140,39459` | PLUMBING ONLY — the `sectionId?` parameter's schema / tool definition / handler signature, described as "later increment(s)". No clause of the format. NOT copies. (`servers/apple-docs/index.js` is the generated bundle and carries no `section-tree` code — verified: `grep -c "sectionId derivation is a later increment"` = 0.) |
| `src/tools/design-docs.ts:1801–1804, 2388` and the `slugify` functions in `servers/apple-docs/index.js` | An UNRELATED slugify (Apple design-doc category / platform slugs). NOT the format's slug rule. NOT a copy. |
| `skills/apple-docs-search/SKILL.md:39` | Mentions that the cc-docs tool exists; no format wording. NOT a copy. |
| `src/utils/constants.ts`, `tests/tools/search-parser.test.ts` | "the format" used in an unrelated sense (message format). NOT a copy. |
| `design/requirements/WXJTXCAY-cc-docs-increment-traps.md:40` (T3) | **COUNTER-CLASSIFIED: a copy** — see §1.2. Its subject is a clause of the format. |
| `design/tasks/TRDD-…-WXJTXCAY-…md:41` | The `FOLLOW-UP-TEST-DEFECT-AND-MUTATIONS` field, which mentions "the sectionId format record — THE AUTHORITATIVE COPY of the decided format" while reporting a near-deletion incident. Its own subject is the incident / the follow-up test defect, and it POINTS at the copy rather than stating the format. NOT a copy. |
| `~/.claude/projects/<project-slug>/memory/*.md` | Local memory notes: zero hits for `pageSlug` / `pathSegment` / `sectionId` / `ordinal`. No copy there. |
| USER-scope memory (`~/.claude/plugins/data/ai-maestro-janitor-ai-maestro-plugins/`, `~/.claude/ai-maestro-janitor-memory/`) | Zero hits for `pageSlug`. No copy there. |
| `.claude/worktrees/agent-*/` (3 agent worktrees) | Zero hits for `pageSlug`. NOT copies. |
| `git rev-list --all` history sweep | Every revision containing `pageSlug` / `pathSegment` is one of the three same documents (traps file, card, work order). No other file in history ever carried the format. |

## 3. THE SEARCH — COMMANDS AND HIT COUNTS

Run from the repo root. `grep -rIn` (line numbers) / `grep -rIl` (file names) over `.` with
`--exclude-dir=node_modules --exclude-dir=.git --exclude-dir=dist --exclude-dir=build`. The same
shape was re-run WITHOUT the `--exclude` filters to reach the gitignored `*_dev/` folders, and once
over `~/.claude/…/memory/`, `~/.claude/plugins/data/…`, `~/.claude/ai-maestro-janitor-memory/` and
`.claude/worktrees/`.

| Search term | matching lines | matching files | which files |
|---|---|---|---|
| `pageSlug` | 5 | 3 | home, traps, card |
| `pathSegment` | 4 | 3 | home, traps, card |
| `occurrence ordinal` | 10 | 3 | home, traps, card |
| `slugified` | 5 | 3 | home, traps, card |
| `slug rule` | 7 | 3 | home, traps, card |
| `RESERVED MARKERS` | 2 | 2 | traps, card |
| `reserved marker` | 1 | 1 | home |
| `EMPTY heading path` | 3 | 3 | home, traps, card |
| `FULL \`--\`-joined chain` | 4 | 3 | home, traps, card |
| `p--a--setup` | 4 | 3 | home, traps, card |
| `example-workflows~2` | 3 | 2 | home, traps |
| `per full chain` | 2 | 2 | home, traps |
| `INJECTIVE` | 2 | 2 | home, traps |
| `corpus-relative path` | 5 | 3 | home, traps, card |
| `RECORDED DEVIATION` | 7 | 3 | home, traps, card |
| `inferred browser slug` | 5 | 3 | home, traps, card |
| `URL- and JSON-safe` | 2 | 2 | traps, card |
| `empty-slug` | 2 | 2 | card, home |
| `FORMAT IS DECIDED` | 3 | 3 | home, traps, card |
| `DECIDED format` | 3 | 3 | home, traps, card |
| `sectionId` (broad) | 43 | 9 | + schema / definitions / handlers / tests / bundle |
| `slugif` (broad) | — | 5 | + `src/tools/design-docs.ts`, `servers/apple-docs/index.js` |
| `ordinal` (broad) | — | 6 | + step-3 work order, fence-scan script, live-index test |

**The combined census command** (one line, whole repo, tracked + untracked + gitignored):

```bash
cd $CLAUDE_PROJECT_DIR && \
grep -rIn --exclude-dir=node_modules --exclude-dir=.git --exclude-dir=dist --exclude-dir=build \
  -E "pageSlug|pathSegment|occurrence ordinal|slugified heading path|EMPTY HEADING PATH|reserved marker|ordinal counts|slug rule|FULL \`--\`-joined chain|p--a--setup|example-workflows~2|per full chain|RESERVED MARKERS|INJECTIVE|corpus-relative path|RECORDED DEVIATION|inferred browser slug|URL- and JSON-safe|empty-slug|FORMAT IS DECIDED" .
```

Hit count for the combined command: **29 matching lines across 3 files** —

* `design/tasks/WXJTXCAY-inc5-slice2-work-order.md` — lines 9, 28, 99, 120, 122, 124, 125, 126, 128, 130, 132, 133, 134, 135, 141, 142, 143, 145, 146, 147, 157, 162, 163 (the HOME — 23 lines; not a copy, it is the definition)
* `design/tasks/TRDD-20261018_233704+0200-WXJTXCAY-add-cc-docs-search-from-the-live-claude-code-documentation-i.md` — lines 25, 26, 41, 69
* `design/requirements/WXJTXCAY-cc-docs-increment-traps.md` — lines 40, 142

The three files are exactly the ones the home enumerates. **No fourth document carries the
format's wording anywhere in the working tree.**

## 4. THE ONE-LINE POINTER AT `src/tools/cc-docs/section-tree.ts:80`

Current content (verbatim, line 80):

```
 * The sectionId derivation is a later increment (see TRDD-WXJTXCAY).
```

**Verdict: a POINTER, NOT a copy — and a copy TO BE WRITTEN, not one to edit.**

Reasoning from the home's own wording:

- The home defines a copy as a document "whose own subject is THE FORMAT" (line 132). Line 80's
  subject is the MODULE (`section-tree.ts`): it tells a reader where the derivation lives, not what
  the format is. It states **no clause**: no `<pageSlug>`, no `--`, no `~`, no slug rule, no
  reserved markers, no ordinal scope. Under the subject test it fails half one.
- The home's enumeration names "the implementing module's comment (created by the implementation
  step)" — but qualifies: "IF THE IMPLEMENTATION HAS NOT LANDED YET, the comment does not exist and
  there is nothing to find: it is then a copy TO BE WRITTEN by that implementation, and the
  definition edit must be handed to the implementation step rather than assumed to have reached it
  — the enumeration names a copy that is not there yet, and that is a fact about the implementation's
  state, not about the copy's membership."
- The card's NEXT ACTION field (line 26) states the same fact independently: "the implementing
  module's comment — the LAST OF WHICH DOES NOT EXIST YET (VERIFIED 2026-10-20:
  src/tools/cc-docs/section-tree.ts CARRIES ONLY THE ONE-LINE POINTER 'The sectionId derivation is a
  later increment (see TRDD-WXJTXCAY)' AND NO COPY OF THE FORMAT): IT IS A COPY TO BE WRITTEN BY
  (5a)".
- The home names the module as a CATEGORY, not a file: "it is WHATEVER MODULE the implementation
  puts the format's rule in — if the implementation puts the rule in a `section-id.ts` rather than in
  `section-tree.ts`, that comment is the copy; a session editing the definition MUST CHECK WHERE
  THE IMPLEMENTATION PUT IT, and treat that comment as a copy either way."

Consequence for an implementation: the module's comment is a carrier that must be WRITTEN with the
format's content; and any later edit of the definition must find it wherever it was put.

## 5. THE SET, FOR AN IMPLEMENTATION TO UPDATE IN ONE EDIT

**Existing copies to EDIT (4 passages / 2 documents):**

1. `design/requirements/WXJTXCAY-cc-docs-increment-traps.md:142` — coverage-map entry (C1)
2. `design/requirements/WXJTXCAY-cc-docs-increment-traps.md:40` — trap T3 (C5)
3. `design/tasks/TRDD-20261018_233704+0200-WXJTXCAY-add-cc-docs-search-from-the-live-claude-code-documentation-i.md:25` — STATE block (C2)
4. `design/tasks/TRDD-20261018_233704+0200-WXJTXCAY-add-cc-docs-search-from-the-live-claude-code-documentation-i.md:69` — requirement line (C3)

**Copy to WRITE (does not exist yet):**

5. `src/tools/cc-docs/section-tree.ts` — the module's header comment, wherever the implementation
   puts the derivation (`section-tree.ts`, or a new `section-id.ts`).

**Kept in step (not a copy, but an obligation-bearing pointer):**

6. `design/tasks/TRDD-20261018_233704+0200-WXJTXCAY-add-cc-docs-search-from-the-live-claude-code-documentation-i.md:26` — the NEXT ACTION / increment-list field.

**Authoring home (the definition itself — not a copy to edit):**
`design/tasks/WXJTXCAY-inc5-slice2-work-order.md:120–152`.
