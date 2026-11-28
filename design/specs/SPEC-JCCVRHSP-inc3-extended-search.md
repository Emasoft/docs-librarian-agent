# SPEC: search_claude_code_changelog on the extended source (TRDD-JCCVRHSP increment 3)

Status: normative for increment 3. Owner card: TRDD-JCCVRHSP (design/tasks). Decisions and measurements: the card, Design section, lines dated 2026-11-28.

## Goal

`search_claude_code_changelog` accepts `source: "extended"` and `badges`, like `get_claude_code_changelog`, and ranks the extended changelog (Piebald-AI/real-claude-code-changelog) with Jev.

## Measured basis (do not change without a new measurement)

- The official windower `buildScoringWindows` refuses the extended text (a `<details>` block of 100,599 B has no split point). The extended pool is windowed by ITEMS.
- Row cap 6144 B for the extended pool (newest 50: 515 windows, 2.92 MB; all 109: 665 windows, 3.59 MB; top window holds the target in 3 of 3 paraphrased queries; $0.031 per search). The official pool keeps `DEFAULT_ROW_CAP_BYTES` (12288) and its windows must stay byte-identical.
- Pool caps (already enforced by `scoreJevPool` before any request): `WIDE_RECALL_CONFIG.MAX_CANDIDATES` 1024 windows, `PASS2_PAYLOAD_CAP_BYTES` 4 MiB.

## Build steps (one commit each, in order)

### (a) Item windower

- New exported `buildItemWindows(items, measure, rowCapBytes)` in `src/tools/cc-docs/scoring-windows.ts` (or a sibling module if that file is the wrong home; say why).
- Input: the `ExtendedItem[]` of ONE block (from `parseExtendedItems`), a `measure(text, label)` that returns the row bytes, the cap.
- A window = whole items only, in item order. Each item contributes its topic line (when it has one) plus its own line, as the measurement scripts did (`scripts_dev/measure-extended-cap.ts`). Pack greedily: add the next item while the measured row stays at or under the cap.
- Labels `window i/n`, 1-based, fixed item order. Measure with the widest label (`window 9999/9999`) while packing so the final label never pushes a row over the cap; assert every final row is at or under the cap (fail fast, internal error).
- An item that alone exceeds the cap: throw an internal AppError naming the version and the item size (measured 0 such items; max 1,906 B).
- Tests (`tests/tools/cc-docs/`): packing boundary (exactly at cap, one byte over), label width, the oversize error, item order kept, and that `buildScoringWindows` output on an existing official fixture is unchanged (snapshot the current output before the change, compare after).

### (b) Request, scope and pool

- Tool input schema for search gains `source` (default official) and `badges`, reusing `CC_DOCS_CHANGELOG_SOURCE_TEXT` / `CC_DOCS_CHANGELOG_BADGES_TEXT` wording where it fits the search.
- `validateSearchRequest` calls `assertSourceArgs` from `cc-docs-changelog.ts` (exported; rejects tags, categories, dates with extended; badges and page with official). Search also rejects `page` with extended (paging is read-side only). Test: the search and the read side raise the same message for tags, categories, fromDate with extended, and badges with official.
- Extended path: `loadPicked` in `cc-changelog-extended.ts` gets an OPTIONAL newest-first `onBlock(block)` callback, called for every block in scope after it is expanded (only cut-short blocks in scope are expanded), returning continue or stop; all inside the same `withDeadline` and the same manifest `commit()` path. The read path passes no callback and stays unchanged. Test: a cache written through the callback path is read back by `readExtendedChangelog`.
- Default scope (no latest, version, range, allVersions): newest versions while BOTH hold: count <= 50 and the running window and byte totals stay within the pool caps; stop before the first version that would exceed. If the newest version alone exceeds a cap, fail loudly. An explicit scope is built whole; over a cap it gets the existing cap error.
- `badges` filter items before windowing.
- Extended pool messages: a separate `JevPoolMessages` object whose suggestion names only modes the extended source accepts: "Search fewer versions: pass latest N, a fromVersion/toVersion range or one version."

### (c) Assembly

- Response starts with the read side header lines (source with CC BY 4.0, unofficial, not affiliated; the untrusted third-party data line; the badge legend). Test asserts them.
- Scope line names the versions searched (first and last) and, for a default scope that stopped early, a ready call for the older versions.
- Hits: whole windows, label `window i/n`. Listed versions: a ready `get_claude_code_changelog {"version", "source": "extended", "badges"?, "page": P}`; P from the read side `paginate` (export it) with the same badge filter. Test: that P equals the page `readExtendedChangelog` returns for the same version and badges.
- The 50,000-character limit holds (existing backstop).

### (d) Docs

- Tool description (`definitions.ts`): source and badges, the measured cost (about $0.03 per default search, ceiling about $0.04 at the caps), the moving default range.
- README.md plus README.zh-CN.md, README.ja.md, README.ko.md rows; skills/cc-docs-search/SKILL.md; the card.

## Checks after every step

`npx tsc --noEmit`, `npx eslint --quiet <changed files>`, `npx cspell --no-progress <changed files>`, `npm run build` (the bundle servers/apple-docs/index.js is tracked), `npx jest <the one changed test file>`. Never the full suite.

## Out of scope

Network retry on fetch errors (own card). Any change to the official search path other than the shared validation call.
