# U2RD1RG6 work order: Apple SDK changelog skills and one MCP tool

Governs TRDD-U2RD1RG6 (user directive 2026-11-01, quoted on the card). Design only; no code is changed by this document. Every decision cites the fact that forces it. Facts were measured live on 2026-11-01 (research: reports_dev/lean-worker/20261101_024711+0100-u2rd1rg6-apple-release-notes-research.md) and re-checked by the orchestrator and by this author where marked "re-checked". Base B = https://developer.apple.com/tutorials/data/documentation. Revised 2026-11-01 after the review of f297e68: the disk cache is dropped (decision 1 of "Decisions 2026-11-01" on the card) and the increments are renumbered.

## 0. Rationale in one sentence

Apple publishes each SDK's release notes as one small JSON index plus one JSON per version; a single deterministic tool plus thin per-SDK skills can serve any version or interval by fetching the index and only the selected per-version pages, fresh on every call.

## 1. Skill set (decision D1)

Facts: the iOS page serves iOS and iPadOS together (titles read "iOS & iPadOS 27.2 Release Notes"; ipados-release-notes and ios-release-notes are 404). Xcode has no Swift page; re-checked: Swift is a family of H3 sections of the Xcode pages whose titles vary per version (list in section 1a).

Nine skills, directory `skills/<name>/SKILL.md`, namespaced at runtime as `/emasoft-apple-documentation-plugin:<name>`. Each only normalizes `$ARGUMENTS` and calls the one tool (section 2).

| Skill | tool `platform` | Source index (B/...) | Notes |
|---|---|---|---|
| apple-ios-sdk-changelog | ios | ios-ipados-release-notes.json | page holds iOS and iPadOS; say so in output |
| apple-ipados-sdk-changelog | ipados | same file | alias: same pages, header says "iPadOS notes are the shared iOS & iPadOS page" |
| apple-macos-sdk-changelog | macos | macos-release-notes.json | AppKit and Foundation topic pages are excluded with a named reason (section 2) |
| apple-watchos-sdk-changelog | watchos | watchos-release-notes.json | |
| apple-tvos-sdk-changelog | tvos | tvos-release-notes.json | the "Articles" typo slug tvos-26_6_beat-release-notes is excluded with a named reason |
| apple-visionos-sdk-changelog | visionos | visionos-release-notes.json | starts at 1.0: slug `visionos-release-notes` has no version and is the 1.0 page (its text says the SDK ships with Xcode 15.2) |
| apple-xcode-sdk-changelog | xcode | xcode-release-notes.json | |
| apple-swift-sdk-changelog | xcode | same file | alias: the skill sends the boolean `swiftToolchain: true` (superseded the `framework` title list in f3e22c8); says the Swift notes are read from the Xcode release notes |
| apple-safari-sdk-changelog | safari | safari-release-notes.json | sections titled "Version N"; slug safari-13_1-release_notes (underscore) is parsed |

Not created: an "all SDKs" skill (the research proposed one). Reason: it multiplies requests (6 sources x (1 + k)) and the user did not list it. It is a later proposal if wanted. Safari Technology Preview is not parsed (not verified): out of scope.

Why nine descriptions are acceptable: each is at most 200 tokens (CPV limit, section 6) and the user named per-SDK skills explicitly. Cost to flag to the user: each skill description is loaded into context on every session, so keep each near 60 words.

### 1a. Swift titles in the Xcode notes (decision 3; measured 2026-11-01 over ALL 61 Xcode version pages, fetched live)

Every H3 title that starts with "Swift", with the number of Xcode pages carrying it:

| H3 title | pages | class |
|---|---|---|
| Swift | 26 | toolchain |
| Swift 5.6 | 1 | toolchain |
| Swift 5.7 | 1 | toolchain |
| Swift Compiler | 7 | toolchain |
| Swift Interoperability with C/C++ | 2 | toolchain |
| Swift Macros Build Performance | 1 | toolchain (swift-syntax prebuilts, macro build speed) |
| Swift Package Manager | 6 | toolchain |
| Swift Packages | 24 | toolchain |
| Swift Refactoring | 1 | toolchain (compiler-driven refactorings of Swift code) |
| Swift Standard Library | 3 | toolchain |
| Swift and C++ Interoperability | 1 | toolchain |
| Swift/C++ Interoperability | 3 | toolchain |
| SwiftData | 2 | framework |
| SwiftUI | 4 | framework |
| SwiftUI Previews | 1 | framework feature (Xcode canvas for SwiftUI) |
| Swift Splash | 1 | sample app, not toolchain (its single bullet is a crash fix of the sample) |

The code constants are `SWIFT_TOOLCHAIN_TITLES` (12 titles) and `SWIFT_PREFIXED_NON_TOOLCHAIN_TITLES` (4 titles) in src/tools/apple-sdk/apple-sdk-swift-titles.ts. The test over the recorded Xcode H3 titles (tests/fixtures/apple-sdk/xcode-h3-titles.json) fails on any "Swift..." title that is in neither list. The only other title containing "Swift" is "visionOS SwiftUI previews" (not a prefix, a framework feature, not listed). Swift Charts and Swift Testing do not appear as H3 titles in any Xcode page today; if one appears the test goes red and a human classifies it.

## 2. The MCP tool `get_apple_sdk_changelog` (decision D2)

One tool, read-only annotation, no Jev, no cost, like `get_claude_code_changelog` (src/tools/definitions.ts:791; handler src/tools/handlers.ts:402; schema src/schemas/cc-docs.schema.ts:64). Reason for one tool, not nine: all sources share the same JSON shape (re-checked on iOS 27.2 and Xcode 27.2/27/26/26.4), so one parser serves all.

New file `src/schemas/apple-sdk-changelog.schema.ts`, same style as cc-docs.schema.ts: exported `*_TEXT` description constants imported by definitions.ts so the JSON schema and the zod `.describe` cannot drift; types only in zod, mode rules raise AppError with suggestions in the tool code. `APPLE_SDK_PLATFORMS` is derived from the keys of `APPLE_SDK_PLATFORM_SOURCE` in apple-sdk-index.ts (one source of truth).

```
export const getAppleSdkChangelogSchema = z.object({
  platform: z.enum(APPLE_SDK_PLATFORMS).describe(APPLE_SDK_PLATFORM_TEXT),          // required
  latest: z.number().int().min(1).max(APPLE_SDK_MAX_PAGES).optional().describe(APPLE_SDK_LATEST_TEXT),
  version: z.string().optional().describe(APPLE_SDK_VERSION_TEXT),                  // X, X.Y or X.Y.Z
  fromVersion: z.string().optional().describe(APPLE_SDK_FROM_TEXT),                 // X or X.Y
  toVersion: z.string().optional().describe(APPLE_SDK_TO_TEXT),
  framework: z.union([z.string().min(1), z.array(z.string().min(1)).min(1)]).optional().describe(APPLE_SDK_FRAMEWORK_TEXT),
  kind: z.enum(['New Features','Resolved Issues','Known Issues','Deprecations']).optional().describe(APPLE_SDK_KIND_TEXT),
});
```
`APPLE_SDK_MAX_PAGES` = 20, a new constant in src/utils/constants.ts (added in the increment that first uses it: a cap, every page is one request). A larger `latest` is rejected with an error, never clamped (same rule as the cc tool). Concurrency: `APPLE_SDK_MAX_CONCURRENT_PAGE_FETCHES` = 4, its own constant (same value as CC_DOCS_MAX_CONCURRENT_PAGE_FETCHES, src/utils/constants.ts:203), added with its first user.

Modes (exactly one of latest, version, fromVersion/toVersion; none given means `latest: 1`, which is what an empty skill argument sends, identical to cc-changelog):
- Version key = full numeric (major, minor, patch) taken from the slug (`_` becomes `.`), missing parts = 0, never from the topic section order. Fact: the index orders per major, newest first, so "first entry" is not "latest"; "latest" is the highest key by numeric compare. The major page `ios-ipados-26` is key (26, 0, 0). Slugs are irregular (ios-12_4, macos-big-sur-11_5, macos-mojave_10_14_4, safari-13_1-release_notes, visionos-release-notes, ipados-16-release-notes), so slugs are taken from the index, never constructed. The slug parse is tolerant: case-insensitive, `-` or `_` separators, optional codename, 1 to 3 numeric parts. A slug that is neither a page nor a known exclusion is logged as a warning and reported as excluded with reason "unparsed slug"; the all-slug test asserts there are none today.
- Excluded index entries carry a named reason, are counted, and the output reports the excluded count: macOS AppKit and Foundation topic pages ("AppKit/Foundation topic page, not an OS version"), the two macOS 11.0.1 sub-topic pages (universal apps, iOS and iPadOS apps on Mac), the tvOS typo slug, and `ipados-16-release-notes` (it sits beside `ios-16-release-notes` on the same key 16.0; a duplicate key makes the page list throw). The all-slug test over the recorded indexes asserts that every entry is either parsed or excluded with a named reason.
- Grammar mapping, same as cc-changelog (normalization: trim, collapse spaces, `latest`/`newest` = empty, strip one `v`, `A - B` and en dash = `A-B`; intervals `A-B`, `A..B`, `A to B`; open `A-` and `-B`): empty gives `{platform, latest: 1}`; `x` = the whole series, every x.* page, newest first (`{version: "x"}`); `x.0` = the major page only; `x.y` and `x.y.z` = the exact page with that key; intervals map to fromVersion/toVersion, either side optional; bounds are x, x.y or x.y.z and each is exact, never rounded (a missing part means the start of that series for the lower bound and its end for the upper bound); the interval is inclusive over listed pages; a bound `x` means the whole series x (from x starts at x.0, to x includes every x.*).
- An exact x.y.z matches a listed patch page (a few exist, e.g. xcode-26_4_1, ios-ipados-14_5_1). Otherwise NOT_FOUND with the wording: "Apple published no notes page for 26.7.2; the nearest earlier page is 26.6, and it does not cover 26.7.x." (the same shape for 26.7). When the nearest earlier page is the same x.y minor (a patch request such as 18.3.1 with 18.3 listed) the message says the page belongs to the same series and that patch releases usually have no notes page of their own. In both cases the error carries a ready call for the nearest page.
- Beta labels: a page whose title or Overview says beta is labelled "(beta)" in the output header (decided in the parser increment, which can read the text). Beta suffixes in the argument ("27.2 beta 3"), words, dates, more than two bounds: no guess; the skill replies with the accepted forms and makes no call; the tool rejects with INVALID_INPUT and a suggestion explaining that a beta is an in-place edit of the x.y page and dates exist only in Apple's RSS feed (not used).
- `framework` is a case-insensitive EXACT match on the H3 title (a string, or an array of titles), not a prefix. The Swift skill does not pass a title list: it sends the boolean `swiftToolchain: true` (f3e22c8), which keeps the toolchain sections of section 1a. `kind` filters H4 blocks. Reason: the page unit is large (iOS 26: 22 new / 50 resolved / 37 known / 7 deprecations) and users ask "what changed in SwiftUI".
- Never cut silently: pages that do not fit the character limit are listed by name with a ready call, and the excluded-entry count is printed.

Output (markdown, newest page first, mirrors the cc output so the skills read alike): a header line per call ("iOS & iPadOS release notes, 3 pages: 27.2, 27, 26.6; source: <page URL>; N index entries excluded"), then per page `## <page title>` (the title exactly as on Apple's page, e.g. "iOS & iPadOS 27.2 Release Notes"), its Overview paragraph, then `### <framework>` then `#### <kind>` and the bullets, each ending with the Radar id as printed. The page URL is https://developer.apple.com/documentation/<dir>/<slug>. Limit 50,000 characters, a page section is never cut: pages that do not fit are named in a closing line with a ready call (same rule as cc, so the tool reuses its char-limit assembly pattern from cc-docs-changelog.ts `readClaudeCodeChangelog`, line 653, by reading it first; if it is not extractable, implement the same rule locally).

## 3. No cache: every call fetches fresh (decision 1; supersedes the earlier cache design)

The user's words: "the same optimized parsing to pick the changelog of each version". That is met by the per-version pages: the tool fetches the index and only the selected version pages, never the whole history. A disk cache is rejected: pages are 15 to 46 KB, and a 304 saves only the body, not the round trip, so a cache would add state, invalidation and failure modes for a small saving. `src/tools/cc-docs/cc-docs-changelog-cache.ts` is not touched.

Flow per call: (1) fetch the source index with `Cache-Control: no-cache` and extract the page list; (2) select pages from the fresh list (a selection error is raised here, NOT_FOUND with the listed span and the nearest page); (3) fetch each selected page with `Cache-Control: no-cache`, concurrency cap 4; (4) parse and render. Request count per call: exactly 1 + k, k = number of selected pages (k <= 20 by the cap); `latest: 1` costs 2. Any non-200, redirect, oversized or non-JSON response fails the whole call (NETWORK_ERROR / NOT_FOUND / PARSE_ERROR), with no retry and no stale fallback. Total deadline reuses the pattern of `fetchChangelogPage`'s deadline in cc-docs-direct-read.ts (read it first and share the deadline helper rather than copying it).

Fetcher (built, increment 1): `fetchAppleSdkJson(url, { fetchImpl, signal })` in `src/tools/apple-sdk/apple-sdk-fetch.ts`, a sibling of `fetchClaudeCodeDocPage`. It does not use `httpClient.getJson` (no control over redirect and status handling). Host allowlist: only `https://developer.apple.com/tutorials/data/documentation/<path>.json` with no credentials, port, query or fragment; `redirect: 'manual'`, so a redirect is a non-200 error. Re-checked live on 2026-11-01: `Cache-Control: no-cache` plus `If-None-Match` still returns 304 from the CDN, so the no-cache header does not defeat revalidation; since no validator is sent, a no-cache GET revalidates at the CDN and returns the current page.

Why not the formatted `apiCache` of fetchAppleDocJson (src/tools/doc-fetcher.ts:284/310, TTL 30 min): it caches formatted text in memory with no validators, so it cannot guarantee freshness.

## 4. Parsing (decision D4)

New `src/tools/apple-sdk/apple-sdk-parse.ts`: `parseReleaseNotesPage(json, slug): ParsedPage` where `ParsedPage = { title, beta, overview, sections: { framework, kinds: { kind, bullets: string[] }[] }[] }`.

Structure (measured on iOS 27.2, Xcode 27.2): `primaryContentSections[0].content` is a flat array: heading level 2 "Overview" then a paragraph; then heading level 3 (the framework or area), heading level 4 (the kind), then an `unorderedList` whose `items[].content[].inlineContent[]` is the bullet. Key by (H3 text, H4 text), not by anchor (anchors like #New-Features repeat). Kinds seen: New Features, Resolved Issues, Known Issues, Deprecations; the set was sampled on 4 pages only, so the kind enum is not a closed parser rule: an H4 with another text is kept under its own text, matched case-insensitively by the `kind` filter.

Node handling (decision 4): the parser renders the known node types: `codeListing` as a fenced code block, `aside` as a "> Note:" quote, and every paragraph of an item (an item with several `content` blocks renders all of them). An unknown node renders its text if it has any; otherwise it renders a visible `[unsupported Apple node: <type>]` marker and logs a warning. The parser fails only when `primaryContentSections` is missing. No silent drop. The pages of every source are all parsed once in the live smoke (section 7) so unknown types surface before release.

Rendering of inline content: the existing renderer cannot be reused as is. doc-fetcher.ts:163 `formatAPICollectionContent` (lines 173-195) renders only `text` and `reference` and drops `codeVoice` and `strong`, which carry the API names in these notes. So add an exported `renderInline(inlineContent, references)` to src/tools/doc-formatter.ts: text verbatim, codeVoice as backtick code, strong as bold, emphasis as italic, reference as `references[identifier].title` when present else the last path segment, link as `text (url)`, unknown inline node as its text or the same visible marker. Do not refactor doc-fetcher.ts to use it in this task. The trailing Radar id `(179504171)` is the last text node and is kept.

## 5. Increments (each small, verified, separately committable; commit message carries `TRDD-U2RD1RG6 increment N`)

Run the project checks after each: `pnpm run typecheck`, `pnpm exec eslint . --quiet`, `pnpm run build`, the targeted tests, then the full test script.

1. Fetcher plus version/index model (BUILT 2026-11-01, uncommitted). Files: src/tools/apple-sdk/apple-sdk-fetch.ts, apple-sdk-index.ts (source table, tolerant slug parse, page-list extraction, latest/series/exact/range selection, NOT_FOUND wording), apple-sdk-swift-titles.ts; tests in tests/tools/apple-sdk/ with trimmed real index fixtures per source in tests/fixtures/apple-sdk/ (recorded 2026-11-01) plus the Xcode H3 titles of all 61 pages. No constants were added: nothing in this increment uses them.
2. Parser. apple-sdk-parse.ts plus `renderInline` in doc-formatter.ts. Tests: parse real saved pages (iOS 27.2, Xcode 27.2, visionOS 26.6 which has only Resolved Issues, macOS major with Deprecations) trimmed or small, and assert section counts known from the research (iOS 26: 22/50/37/7; macOS 27: 29/61/10/11; Xcode 27.2: 2/7/4 and no Deprecations); codeListing, aside, multi-paragraph items; unknown node with text, unknown node without text (marker and warning), missing `primaryContentSections` fails; beta label; inline rendering of codeVoice, strong, reference with and without a references entry.
3. Selection, output, tool wiring (old increment 4). apple-sdk-changelog.ts (modes, grammar, framework exact match with string or array, kind filter, 50,000-character assembly, concurrency cap 4, excluded count), schema file, definitions.ts entry, handlers.ts entry, handler function (like handleGetClaudeCodeChangelog, cc-docs-handlers.ts:187), and the constants it uses. Tests: every mode on a fake source of 8 pages; request count = 1 + k; x.y.z with and without a page; exact (never rounded) patch bounds in intervals; open intervals; `latest` above 20 rejected; mode conflicts INVALID_INPUT; filters; output stable header; omitted pages listed with ready calls. Update the tool-count/registration pins: find any test asserting the total tool count with `grep -rn "tools.length\|toHaveLength" /Volumes/EmaUITEK4TBSSD/PROJECTS/apple-docs-mcp/tests` before editing and update it.
4. Skills (old increment 5). Nine SKILL.md files (section 6) plus extending tests/skill-tool-names.test.ts with a `describe.each` over the nine skills: only existing tool names are mentioned, `get_apple_sdk_changelog` is called, the parameters used are defined by the schema (same assertions as the cc-changelog block, lines 48-60), each skill's `platform` value is in `APPLE_SDK_PLATFORMS`, and the swift skill's title list equals `SWIFT_TOOLCHAIN_TITLES`.
5. Docs (old increment 6): README lines. It does NOT bump the plugin version: publish.py does. Then the live smoke (acceptance 6).

## 6. Skills, README, CPV (decision D5)

Skill file template (copy `skills/cc-changelog/SKILL.md`, 31 lines): frontmatter `name`, `description`, `argument-hint: <version x | x.y | x.y.z | from-to interval | latest N, empty = latest>`; heading `# /emasoft-apple-documentation-plugin:<name>`; the tool name in Claude Code is `mcp__plugin_emasoft-apple-documentation-plugin_apple-docs__get_apple_sdk_changelog`; the same normalization paragraph and mapping table, with `platform` fixed per skill and the Apple grammar (x = whole series, x.0 = major page, x.y, x.y.z, intervals); "Invalid argument" and "Large results" sections adapted: relay NOT_FOUND with the nearest listed page, betas explanation, and the ready follow-up call; never answer from memory, cite the page title exactly as returned. Skills that are aliases (ipados, swift) state in one line what they alias. Not for: Apple API docs (apple-docs-search), Claude Code (cc-changelog).

Description rules (CPV validation: description at most 200 tokens, it says what it does, when to use it, when not): about 55 words each, naming the platform, the argument forms, the namespaced invocation and the "Not for" pointers. Run the CPV skill validator on all nine (find the command used for the existing three with `grep -rn "cpv" /Volumes/EmaUITEK4TBSSD/PROJECTS/apple-docs-mcp/package.json /Volumes/EmaUITEK4TBSSD/PROJECTS/apple-docs-mcp/.github 2>/dev/null` before choosing; if none is configured, say so in the report instead of claiming it ran).

README: the existing cc-changelog line is at README.md:355. Add a short "Apple SDK changelog skills" list with the nine names and the one tool, in README.md; the translated READMEs are edited by another worker for another card: add the lines to them only after that worker is done, and not in this work order's increments unless the user asks. `skills/apple-docs-search/SKILL.md` gets a one-line "companion skills" pointer; `skills/cc-docs-search/SKILL.md` is being edited by another worker, do not touch it. The plugin version is not bumped by these increments (publish.py bumps it at release; tests that pin the version are updated by that release, not here).

## 7. Acceptance checks

1. `pnpm run typecheck` and `pnpm exec eslint . --quiet` clean.
2. `pnpm exec jest tests/tools/apple-sdk tests/tools/cc-docs tests/skill-tool-names.test.ts` green, then the full suite.
3. Mutation checks: not sending `Cache-Control: no-cache` turns the fetcher test red; accepting a redirect or a 304 turns the fail-fast tests red; dropping an exclusion rule turns the all-slug test red; removing a title from a Swift list turns the classification test red.
4. `fastedit diff` per file shows only the intended change.
5. CPV: all nine skills pass the description limit (200 tokens) and frontmatter validation, or the report states the validator is absent.
6. Live smoke (manual, not an automated test), through the built server, per source: call `get_apple_sdk_changelog {"platform":"ios","latest":1}` (2 requests: index and page); `{"platform":"ios","version":"18.3.1"}` returns NOT_FOUND naming 18.3; `{"platform":"xcode","latest":3,"framework":[<toolchain titles>]}` returns toolchain sections or a clear "no section matches" message. Then parse EVERY page of EVERY source once with a script kept in `scripts_dev/` (not committed) to prove no unsupported node marker remains unexplained; any failure is a parser fix before release.
7. Card: record each commit in `implementation-commits:`, move STATE NEXT ACTION per increment.

## 8. Risks and things not verified

- 304 behavior is moot now (no validators are sent); a no-cache GET was verified to return 200 with the current body from the CDN edge reached today. Other edges are not tested.
- The four H4 kinds were sampled on 4 pages; handled by keeping unknown H4 texts.
- Localized JSON, Safari Technology Preview, the RSS feed (betas and patch releases by date): not used. Patch releases (26.7.2, 18.7.11) and beta labels beyond the page text are not covered by this source; the tool says so.
- Slug irregularity across 7 sources: covered by the all-slug test with named exclusion reasons and the warn-and-exclude rule, not by assumption.
- A new unclassified "Swift..." Xcode title makes the classification test red until a human classifies it.
- Nine skill descriptions raise the standing context cost of the plugin; flagged for the user.
- Record (review 20261101, A6): the message of commit 4e0e93b says apple-docs-search and cc-docs-search point to the companion skills, but only apple-docs-search was edited. cc-docs-search covers Claude Code documentation, so it deliberately gets no Apple pointer. The commit is not rewritten; this line is the correction.
