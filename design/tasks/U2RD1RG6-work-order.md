# U2RD1RG6 work order: Apple SDK changelog skills and one MCP tool

Governs TRDD-U2RD1RG6 (user directive 2026-11-01, quoted on the card). Design only; no code is changed by this document. Every decision cites the fact that forces it. Facts were measured live on 2026-11-01 (research: reports_dev/lean-worker/20261101_024711+0100-u2rd1rg6-apple-release-notes-research.md) and re-checked by the orchestrator and by this author where marked "re-checked". Base B = https://developer.apple.com/tutorials/data/documentation.

## 0. Rationale in one sentence

Apple publishes each SDK's release notes as one small JSON index plus one JSON per version, each with its own ETag; a single deterministic tool plus thin per-SDK skills can serve any version or interval, and a per-page conditional request proves every served page is current.

## 1. Skill set (decision D1)

Facts: the iOS page serves iOS and iPadOS together (titles read "iOS & iPadOS 27.2 Release Notes"; ipados-release-notes and ios-release-notes are 404). Xcode has no Swift page; re-checked: the Xcode 27.2 page has no Swift section at all, xcode-27 has "Swift Compiler", "Swift Package Manager", "Swift/C++ Interoperability", xcode-26 has "Swift", "Swift Compiler", "Swift Packages", xcode-26.4 has "Swift Standard Library". The research claim "Swift = an H3 section of Xcode" is therefore only partly true: Swift is a family of H3 sections whose names vary per version.

Nine skills, directory `skills/<name>/SKILL.md`, namespaced at runtime as `/emasoft-apple-documentation-plugin:<name>`. Each only normalizes `$ARGUMENTS` and calls the one tool (section 2).

| Skill | tool `platform` | Source index (B/...) | Notes |
|---|---|---|---|
| apple-ios-sdk-changelog | ios | ios-ipados-release-notes.json | page holds iOS and iPadOS; say so in output |
| apple-ipados-sdk-changelog | ipados | same file | alias: same pages, header says "iPadOS notes are the shared iOS & iPadOS page" |
| apple-macos-sdk-changelog | macos | macos-release-notes.json | AppKit and Foundation topic sections are not OS versions: excluded |
| apple-watchos-sdk-changelog | watchos | watchos-release-notes.json | |
| apple-tvos-sdk-changelog | tvos | tvos-release-notes.json | the "Articles" section slug tvos-26_6_beat-release-notes (typo) is skipped |
| apple-visionos-sdk-changelog | visionos | visionos-release-notes.json | starts at 1.1 |
| apple-xcode-changelog | xcode | xcode-release-notes.json | |
| apple-swift-changelog | xcode | same file | alias: the skill passes `framework: "Swift"` (prefix match, section 2) so it returns every H3 starting with "Swift"; says it is read from the Xcode notes |
| apple-safari-changelog | safari | safari-release-notes.json | sections titled "Version N" |

Not created: an "all SDKs" skill (the research proposed one). Reason: it multiplies requests (6 sources x (1 + k)) and the user did not list it. It is a later proposal if wanted. Safari Technology Preview is not parsed (not verified): out of scope.

Why nine descriptions are acceptable: each is at most 200 tokens (CPV limit, section 7) and the user named per-SDK skills explicitly. Cost to flag to the user: each skill description is loaded into context on every session, so keep each near 60 words.

## 2. The MCP tool `get_apple_sdk_changelog` (decision D2)

One tool, read-only annotation, no Jev, no cost, like `get_claude_code_changelog` (src/tools/definitions.ts:791; handler src/tools/handlers.ts:402; schema src/schemas/cc-docs.schema.ts:64). Reason for one tool, not nine: all sources share the same JSON shape (re-checked on iOS 27.2 and Xcode 27.2/27/26/26.4), so one parser serves all.

New file `src/schemas/apple-sdk-changelog.schema.ts`, same style as cc-docs.schema.ts: exported `*_TEXT` description constants imported by definitions.ts so the JSON schema and the zod `.describe` cannot drift; types only in zod, mode rules raise AppError with suggestions in the tool code.

```
export const APPLE_SDK_PLATFORMS = ['ios','ipados','macos','watchos','tvos','visionos','xcode','safari'] as const;
export const getAppleSdkChangelogSchema = z.object({
  platform: z.enum(APPLE_SDK_PLATFORMS).describe(APPLE_SDK_PLATFORM_TEXT),          // required
  latest: z.number().int().min(1).max(APPLE_SDK_MAX_PAGES).optional().describe(APPLE_SDK_LATEST_TEXT),
  version: z.string().optional().describe(APPLE_SDK_VERSION_TEXT),                  // exact: X or X.Y
  fromVersion: z.string().optional().describe(APPLE_SDK_FROM_TEXT),                 // X or X.Y
  toVersion: z.string().optional().describe(APPLE_SDK_TO_TEXT),
  framework: z.string().min(1).optional().describe(APPLE_SDK_FRAMEWORK_TEXT),
  kind: z.enum(['New Features','Resolved Issues','Known Issues','Deprecations']).optional().describe(APPLE_SDK_KIND_TEXT),
});
```
`APPLE_SDK_MAX_PAGES` = 20, a new constant in src/utils/constants.ts (a cap: every page is one request). A larger `latest` is rejected with an error, never clamped (same rule as the cc tool).

Modes (exactly one of latest, version, fromVersion/toVersion; none given means `latest: 1`, which is what an empty skill argument sends, identical to cc-changelog):
- Version key = numeric (major, minor) taken from the slug (`_` becomes `.`), never from the topic section order. Fact: the index orders per major, newest first, so "first entry" is not "latest"; "latest" is the highest (major, minor) by numeric compare. The major page `ios-ipados-26` is key (26, 0). Slugs are irregular (ios-12_4, macos-big-sur-11_5, macos-mojave_10_14_4, safari-13_1-release_notes), so slugs are taken from the index, never constructed; the version is parsed from the slug with a per-source regex checked against all 62 iOS pages and the other sources in increment 1, and a slug that fails to parse is skipped with a log line, not guessed. Entries that are not OS versions (macOS AppKit and Foundation, tvOS "Articles") are filtered by the same regex failing.
- Grammar mapping, same normalization as cc-changelog (trim, collapse spaces, `latest`/`newest` = empty, strip one `v`, `A - B` and en dash = `A-B`; intervals `A-B`, `A..B`, `A to B`; open `A-` and `-B`): empty gives `{platform, latest: 1}`; `x` gives `{version: "x"}` (the major page, which holds the full x.0 notes; the output says "the x page is x.0, not all of x.y"); `x.y` gives `{version: "x.y"}`; `x.y.z` gives `{version: "x.y.z"}`; intervals map to fromVersion/toVersion, either side optional; bounds are x or x.y and an interval is inclusive over index entries.
- x.y.z handling (fact: patch pages mostly do not exist; re-checked ios-ipados-18_3_1 is 404; a few old ones do exist, e.g. xcode-26_4_1, ios-ipados-14_5_1). If the index lists a page with that exact key, return it. Otherwise NOT_FOUND naming the nearest listed minor page (the highest listed key <= x.y.z, "iOS 18.3 is the nearest listed page; patch releases usually have no notes page") and giving a ready call. A patch bound inside an interval is rounded: from x.y.z means from x.y, to x.y.z means to x.y, and the response says so.
- Beta suffixes ("27.2 beta 3"), words, dates, more than two bounds: no guess; the skill replies with the accepted forms and makes no call; the tool rejects with INVALID_INPUT and a suggestion text explaining that betas are in-place edits of the x.y page and dates exist only in Apple's RSS feed (not used).
- `framework` filters H3 sections by case-insensitive prefix match; `kind` filters H4 blocks. Reason: the page unit is large (iOS 26: 22 new / 50 resolved / 37 known / 7 deprecations) and users ask "what changed in SwiftUI".

Output (markdown, newest page first, mirrors the cc output so the skills read alike): a header line per call ("iOS & iPadOS release notes, 3 pages: 27.2, 27, 26.6; source: <page URL>"), then per page `## <page title>` (the title exactly as on Apple's page, e.g. "iOS & iPadOS 27.2 Release Notes"), its Overview paragraph, then `### <framework>` then `#### <kind>` and the bullets, each ending with the Radar id as printed. The page URL is https://developer.apple.com/documentation/<dir>/<slug> so the user can open it. Limit 50,000 characters, a page section is never cut: pages that do not fit are named in a closing line with a ready call (same rule as cc, so the tool reuses its char-limit assembly pattern from cc-docs-changelog.ts `readClaudeCodeChangelog`, line 653, by reading it first; if it is not extractable, implement the same rule locally).

## 3. The cache (decision D3)

New module `src/tools/apple-sdk/apple-sdk-cache.ts`. It owns the cache directory, manifests, page files and 200/304 handling; nothing else touches the disk. It copies the WVPL9C17 pattern from src/tools/cc-docs/cc-docs-changelog-cache.ts (directory resolution `resolveChangelogCacheDir` line 64, `atomicWrite` line 203, sha256 check in `planRequest` line 163, `coldStart` line 153). Prefer extracting `resolveCacheDir` and `atomicWrite` into one shared helper module used by both caches over copying them: do that as the first step of increment 2 and keep the cc cache behaviour unchanged (its tests must stay green).

What differs from WVPL9C17, and why the design is simpler here: WVPL9C17 had ONE page with ONE Last-Modified, a 304 had no body, and directive 3 forbade serving the newest 4 versions from cache, so the newest-4 rule and the plan-before-request logic were needed. Here every page has its own ETag (tested: B/ios-ipados-release-notes.json is 200 with an ETag; If-None-Match gives 304 with 0 bytes; the same on watchOS; version pages carry ETag and Last-Modified). So EVERY served page is revalidated on every call: a 304 proves the cached bytes are current, a 200 replaces them. There is no "fresh" subset and no newest-N exclusion, which also covers the in-place edits of current-cycle betas (the 27.2 page is edited under the same URL while betas ship; its ETag changes, the next call gets a 200). The user's directive for the cc cache (never serve edited-after-release blocks stale) is satisfied by proof, not by exclusion.

Disk layout (directory: macOS `~/Library/Caches/apple-docs-mcp/apple-sdk-changelog/<source>/`, else `$XDG_CACHE_HOME/...`, else `~/.cache/...`; env override `APPLE_DOCS_MCP_APPLE_SDK_CACHE_DIR`; test seam `cacheDir` option). `<source>` is the source index name, so iOS and iPadOS share `ios-ipados-release-notes/`:
- `manifest.json`: `{ "indexEtag": "<verbatim>", "indexSha256": "<hash of the index bytes>", "pages": [ { "slug": "...", "key": "27.2", "etag": "<verbatim or null>", "sha256": "<hash of the file>" } ] }`, pages newest first. No page text in it.
- `page_<slug>.json`: the raw page JSON bytes of the last 200 (raw, not parsed). Reason: a parser fix then needs no cache invalidation, and the sha256 detects corruption.
- Writes: `<name>.tmp-<pid>-<random>` in the same directory, then `rename`; the manifest is renamed LAST, once per call, after all page files of that call. Leftover `.tmp-*` are ignored. No lock: two processes writing equal content is harmless, and a page file the manifest does not list is never read (candidates come only from the manifest, never from a directory listing).

Flow per call:
1. Read `manifest.json`. Absent, not parsing, or a field of the wrong type: cold start for this source (bad state found BEFORE any request): drop it from memory, send unconditional requests, rewrite, one log line. Never serve cached bytes in that case.
2. Request the index with `If-None-Match: indexEtag` (and `Cache-Control: no-cache`, as live-index.ts:495 `noCacheHeaders` does; verify in increment 1 that no-cache plus If-None-Match still yields 304, because the CDN says `Cache-Control: max-age=300, public`). 304: the manifest's page list stands (a 304 proves the index is unchanged). 200: re-extract the page list from `topicSections[].identifiers` (slug = last path segment of the `doc://` id; the page URL dir and slug come from `references[id].url`, so a case change cannot break it), keep etags of unchanged slugs, drop removed ones.
3. Select the pages for the request from the list (section 2 rules). A selection error (no such version, empty interval) is raised here, after the index request, from the freshly validated list: NOT_FOUND with the listed span and the nearest page.
4. For each selected page, with a concurrency cap `APPLE_SDK_MAX_CONCURRENT_PAGE_FETCHES = 4` (reuse the value of CC_DOCS_MAX_CONCURRENT_PAGE_FETCHES, src/utils/constants.ts:203, but as its own constant): if the manifest has an entry whose file exists with a matching sha256 and a non-null etag, send `If-None-Match`. 304: read that file. 200: parse the body, and only then atomically write file and update the entry. Entry without a valid file or etag: unconditional request. 404 on a page the fresh index lists, any other status, a 304 to an unconditional request, JSON parse failure: fail the whole call with an AppError (NETWORK_ERROR / NOT_FOUND), cached bytes are NEVER served after a failed request, no retry, no stale fallback. A file that fails its sha256 between steps 1 and 4 is treated as missing for that page (re-download, one log line): this is bad state found before that page's request.
5. Write the manifest once, last (also when only the index changed). A write or rename failure fails the call (fail fast, no swallowing).
6. Parse (section 4) from the bytes held in memory (the 200 body or the verified file), never from a second read.

Request count per call: exactly 1 index request plus k page requests, k = number of selected pages (k <= 20 by the cap, `latest: 1` costs 2). No request is ever repeated. Compare WVPL9C17: one page request per call. Latency is bounded by `ceil(k/4)` sequential waves; total deadline reuses the pattern of `fetchChangelogPage`'s deadline in cc-docs-direct-read.ts (read it first and share the deadline helper rather than copying it).

Why not the formatted `apiCache` of fetchAppleDocJson (src/tools/doc-fetcher.ts:284/310, TTL 30 min): it caches formatted text in memory only, has no validators, and cannot survive a process restart, so it cannot prove freshness.

Fetcher: new `fetchAppleReleaseNotes(url, { etag?, fetchImpl, signal })` in `src/tools/apple-sdk/apple-sdk-fetch.ts`, a sibling of `fetchClaudeCodeDocPage` (src/tools/cc-docs/live-index.ts:535) with an injectable `fetchImpl` so tests run the real code. It does NOT use `httpClient.getJson` (src/utils/http-client.ts:557): the client throws `HTTP 304` for any non-ok status (the `!response?.ok` branch near line 401) and has no ETag handling. Host allowlist: only `https://developer.apple.com/tutorials/data/documentation/` URLs (the same host check doc-fetcher.ts:271 makes); redirects are errors (`redirect: 'manual'`). Returns `{ status: 200|304, bytes?, etag }`; a 200 without an ETag gives `etag: null` and that page is then simply never conditional (still cached on disk, always re-downloaded: safe).

## 4. Parsing (decision D4)

New `src/tools/apple-sdk/apple-sdk-parse.ts`: `parseReleaseNotesPage(json, slug): ParsedPage` where `ParsedPage = { title, overview, sections: { framework, kinds: { kind, bullets: string[] }[] }[] }`.

Structure (measured on iOS 27.2, Xcode 27.2): `primaryContentSections[0].content` is a flat array: heading level 2 "Overview" then a paragraph; then heading level 3 (the framework or area), heading level 4 (the kind), then an `unorderedList` whose `items[].content[].inlineContent[]` is the bullet. Inline node types seen: text, reference, codeVoice, strong. Key by (H3 text, H4 text), not by anchor (anchors like #New-Features repeat). Kinds seen: New Features, Resolved Issues, Known Issues, Deprecations; the set was sampled on 4 pages only, so the kind enum is NOT a closed parser rule: an H4 with another text is kept under its own text, and the `kind` filter enum lists the four known ones, matched case-insensitively against any H4. List items that contain several `content` blocks are all rendered.

Fail fast: an unknown top-level content node type, or an inline node type not in {text, reference, codeVoice, strong, emphasis, link}, raises an AppError naming the slug and the type (no silent drop). The pages of every source are all parsed once in the live smoke (section 6) so unknown types surface before release.

Rendering of inline content: the existing renderer cannot be reused as is. doc-fetcher.ts:163 `formatAPICollectionContent` (lines 173-195) renders only `text` and `reference` (reference as the last identifier segment in backticks) and drops `codeVoice` and `strong`, which carry the API names in these notes. So add an exported `renderInline(inlineContent, references)` to src/tools/doc-formatter.ts: text verbatim, codeVoice as backtick code, strong as bold, emphasis as italic, reference as `references[identifier].title` when present else the last path segment, link as `text (url)`. Do not refactor doc-fetcher.ts to use it in this task (out of scope; propose a dedupe after). The trailing Radar id `(179504171)` is the last text node and is kept.

## 5. Increments (each small, verified, separately committable; commit message carries `TRDD-U2RD1RG6 increment N`)

Run the project checks after each: `npx tsc --noEmit`, `npx eslint . --quiet`, `npx jest <paths>`.

1. Fetcher plus version/index model. Files: src/tools/apple-sdk/apple-sdk-fetch.ts, apple-sdk-index.ts (page list extraction, slug-to-key parse, source table), constants. Tests (tests/tools/apple-sdk/): index parse of a recorded index fixture per source (store trimmed real JSON in tests/fixtures/apple-sdk/, copied from the live files on 2026-11-01); slug regex over every slug of all 7 indexes (none unparsed except the documented skips); fetch with injected `fetchImpl`: sends If-None-Match, 304 gives empty body, 200 gives bytes+etag, 304 without etag option is an error, non-developer.apple.com URL refused, redirect refused. Live check (manual, not a test): `curl -s -o /dev/null -w '%{http_code}' -H 'Cache-Control: no-cache' -H 'If-None-Match: <etag>' <url>` returns 304 (settles the no-cache question in section 3 step 2).
2. Parser. apple-sdk-parse.ts plus `renderInline` in doc-formatter.ts. Tests: parse real saved pages (iOS 27.2, Xcode 27.2, visionOS 26.6 which has only Resolved Issues, macOS major with Deprecations) and assert section counts known from the research (iOS 26: 22/50/37/7; macOS 27: 29/61/10/11; Xcode 27.2: 2/7/4 and no Deprecations); unknown node type fails loud (handcrafted JSON); inline rendering of codeVoice, strong, reference with and without a references entry. The existing repo pattern is fixtures plus real code, no public network in automated tests.
3. Cache. apple-sdk-cache.ts (and the shared dir/atomic-write helper extraction, with changelog-cache.test.ts unchanged and green). Tests, one real temp directory per test (`mkdtempSync`, removed in `afterEach`, pattern tests/tools/cc-docs/changelog-cache.test.ts) and one routed fake `fetchImpl` counting requests and headers: first run (no manifest) sends no If-None-Match, writes manifest and files; second run sends If-None-Match on the index AND on each page and serves from files on 304 (mutation: not sending a page validator turns it red; the fake counts body reads, 0 on 304); a page whose ETag changed (200) is rewritten and served new (covers the in-place beta edit); 304 to an unconditional request throws; 5xx or 404 on a page fails the call and no cached text is returned although files exist (mutation: a catch that falls back to files turns it red); corrupt manifest, missing page file, hash-mismatched page file each produce an unconditional request, a rewritten cache and one log line; request count = 1 + k in every path; no `.tmp-*` left after a call; two sources do not share a directory, iOS and iPadOS do.
4. Selection, output, tool wiring. apple-sdk-changelog.ts (modes, grammar, NOT_FOUND nearest-page, framework/kind filters, 50,000-character assembly), schema file, definitions.ts entry, handlers.ts entry, handler function (like handleGetClaudeCodeChangelog, cc-docs-handlers.ts:187). Tests: every mode on a fake source of 8 pages; x.y.z with and without a page (NOT_FOUND names the nearest); interval rounding of patch bounds; open intervals; `latest` above 20 rejected; mode conflicts INVALID_INPUT; filters; output stable header; char limit pagination line. Update the tool-count/registration pins: tests/tools/cc-docs/tool-registration.test.ts (it pins "exactly four entries reference the cc-docs surface") is cc-specific and unaffected; find any test asserting the total tool count with `grep -rn "tools.length\|toHaveLength" /Volumes/EmaUITEK4TBSSD/PROJECTS/apple-docs-mcp/tests` before editing and update it.
5. Skills. Nine SKILL.md files (section 6) plus extending tests/skill-tool-names.test.ts with a `describe.each` over the nine skills: only existing tool names are mentioned, `get_apple_sdk_changelog` is called, the parameters used (`platform`, `latest`, `version`, `fromVersion`, `toVersion`) are defined by the schema (same assertions as the cc-changelog block, lines 48-60). Also a test that each skill's `platform` value is in `APPLE_SDK_PLATFORMS`.
6. Docs and release plumbing: README lines and plugin version (section 6). Then the live smoke (acceptance 6).

## 6. Skills, README, CPV (decision D5)

Skill file template (copy `skills/cc-changelog/SKILL.md`, 31 lines): frontmatter `name`, `description`, `argument-hint: <version x | x.y | from-to interval, empty = latest>`; heading `# /emasoft-apple-documentation-plugin:<name>`; the tool name in Claude Code is `mcp__plugin_emasoft-apple-documentation-plugin_apple-docs__get_apple_sdk_changelog`; the same normalization paragraph and mapping table, with `platform` fixed per skill and the Apple grammar (x, x.y, intervals; x.y.z mapped to `version`); "Invalid argument" and "Large results" sections adapted: relay NOT_FOUND with the nearest listed page, betas explanation, and the ready follow-up call; never answer from memory, cite the page title exactly as returned. Skills that are aliases (ipados, swift) state in one line what they alias. Not for: Apple API docs (apple-docs-search), Claude Code (cc-changelog).

Description rules (CPV validation: description at most 200 tokens, it says what it does, when to use it, when not): about 55 words each, naming the platform, the argument forms, the namespaced invocation and the "Not for" pointers. Run the CPV skill validator on all nine (find the command used for the existing three with `grep -rn "cpv" /Volumes/EmaUITEK4TBSSD/PROJECTS/apple-docs-mcp/package.json /Volumes/EmaUITEK4TBSSD/PROJECTS/apple-docs-mcp/.github 2>/dev/null` before choosing; if none is configured, say so in the report instead of claiming it ran).

README: the existing cc-changelog line is at README.md:355. Add a short "Apple SDK changelog skills" list with the nine names and the one tool, in README.md; the translated READMEs (README.ja.md, README.ko.md, README.zh-CN.md) are being edited by another worker for another card: add the lines to them only after that worker is done, and not in this work order's increments unless the user asks. `skills/apple-docs-search/SKILL.md` gets a one-line "companion skills" pointer; `skills/cc-docs-search/SKILL.md` is being edited by another worker, do not touch it. `.claude-plugin/plugin.json` version 2.2.0: bump the minor (new skills and a new tool) in the last increment; the bundle and tests that pin the version (tests/plugin-manifest-consistency.test.ts, tests/bundle-freshness.test.ts) must be rebuilt/updated in the same commit (run them to find out which pins exist).

## 7. Acceptance checks

1. `npx tsc --noEmit` and `npx eslint . --quiet` clean.
2. `npx jest tests/tools/apple-sdk tests/tools/cc-docs tests/skill-tool-names.test.ts` green, then the full suite once the other agent's run has finished.
3. Each mutation listed in increment 3 turns its named test red.
4. `fastedit diff` per file shows only the intended change.
5. CPV: all nine skills pass the description limit (200 tokens) and frontmatter validation, or the report states the validator is absent.
6. Live smoke (manual, not an automated test), through the built server with the default cache dir, per source: call `get_apple_sdk_changelog {"platform":"ios","latest":1}` twice; the second call shows index 304 and page 304 (request log), `ls` of the cache dir shows `manifest.json` and `page_*.json`; then `{"platform":"ios","version":"18.3.1"}` returns NOT_FOUND naming 18.3; `{"platform":"xcode","latest":1,"framework":"Swift"}` returns the Swift-prefixed sections or a clear "no section matches" message (27.2 has none). Then parse EVERY page of EVERY source once with a script kept in `scripts_dev/` (not committed) to prove no unknown node type remains; any failure is a parser fix before release.
7. Card: record each commit in `implementation-commits:`, move STATE NEXT ACTION per increment.

## 8. Risks and things not verified

- Whether `Cache-Control: no-cache` plus `If-None-Match` still returns 304 from the Apple CDN (tested only without no-cache). Increment 1 settles it; if no-cache defeats 304, drop the header and rely on the validator (a 304 is itself proof of currency against the origin).
- 304 consistency across CDN edges (tested from one edge only).
- The four H4 kinds were sampled on 4 pages; handled by keeping unknown H4 texts.
- Localized JSON, Safari Technology Preview, the RSS feed (betas and patch releases by date): not used. Patch releases (26.7.2, 18.7.11) and beta labels are not covered by this source; the tool says so.
- Slug irregularity across 7 sources: covered by the all-slug parse test and the skip-with-log rule, not by assumption.
- Nine skill descriptions raise the standing context cost of the plugin; flagged for the user.
