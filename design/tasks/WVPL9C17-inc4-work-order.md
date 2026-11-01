# WVPL9C17 increment 4 work order, per-version cache with a conditional fetch

Governs TRDD-WVPL9C17 (directives 2 and 3, E6, R3, D-E7, the E7 amendment of 2026-11-01). Design only; no code is changed by this document. All choices are orchestrator decisions and the user may veto each. Plain prose, each rule carries its reason.

## 1. The 304 versus directive 3 problem, resolved

Directive 3 (card, verbatim): "the skill could hold a cache of the previous versions changelogs already scraped. but it must prevent the caching of the last 4 versions, since those are often modified in the days after the releases, sometimes even merged. so the last 4 changelogs blocks of the last 4 versions changes must not be cached but always parsed fresh."

A 304 answer has no body. So on a 304 there is no source from which the newest 4 blocks could be "parsed fresh", and the only other source would be a stored copy, which is exactly what directive 3 forbids. The two cannot both hold for a request that needs the newest 4. Where the newest-4 blocks come from on a 304: nowhere, because the design never lets a 304 happen for a request that needs them.

Reading adopted: STRICT (decision rule applied 2026-11-01; recorded as the E7 amendment). Decisive words of directive 3: "it must prevent the caching of the last 4 versions" and "must not be cached but always parsed fresh". "Not cached" and "always parsed fresh" forbid more than writing to disk: a copy of the newest-4 blocks kept in process memory from an earlier 200 is still a cache, and reusing it is not parsing fresh. So the newest 4 are parsed from a page body downloaded in the same call, on EVERY call that needs them; the per-process reading (reuse from memory on a 304) is rejected because it would serve blocks parsed in an earlier call.
- No file is ever written for the newest 4 versions (the 4 highest semver values on the page fetched).
- A request whose selection contains any newest-4 version (which includes the default newest-50 range and every `latest` N) sends ONE unconditional request from the start (no If-Modified-Since, and never a conditional request followed by a second request). It always gets a 200 and those blocks are parsed fresh from that body. The cache serves only ranges that exclude the newest 4.
- A request whose selection contains no newest-4 version is sent WITH If-Modified-Since. A 304 serves it from cache files; a 200 serves it from the new body and refreshes the cache.
- To decide which of the two requests to send before fetching, the selection is planned from a manifest stored by the last 200 (section 3). A 304 proves the page is unchanged since that 200, so the manifest is exactly the page's version list. If the page changed (a new release, an edit), the server answers 200 and the selection is recomputed on the fresh body, so a stale plan can never serve wrong data: it only costs one wasted conditional request.

Consequence, stated plainly (the user should know before approving): the default search scope is the newest 50 versions and `latest` N always starts at the newest, so both always include the newest 4 and always download the page (1,151,295 B, 379 KB gzip). The conditional fetch saves the download only for ranges wholly older than the newest 4 (for example `/cc-changelog 2.1.100`, or `fromVersion`/`toVersion` in the past, or `version` of an old release). That is where it pays, and it is the common shape of a version question. If the user wants the default scope to benefit too, there is no way to do it without caching the newest 4, which directive 3 forbids; do not attempt it.

Directive 3 is therefore met in full. What is not delivered is a download saving for requests that need the newest 4, which the directive's own constraint makes impossible.

## 2. Files and naming

- Directory (decision E6): macOS `~/Library/Caches/apple-docs-mcp/cc-changelog/`, else `$XDG_CACHE_HOME/apple-docs-mcp/cc-changelog/`, else `~/.cache/apple-docs-mcp/cc-changelog/`. Test seam: an optional `cacheDir` option replaces it.
- One file per version: `ver_<major>_<minor>_<patch>.md` (2.1.308 -> `ver_2_1_308.md`, directive 2). Content: the block text exactly as `splitChangelog` returns it (stripped page text, starting with the `**X.Y.Z**` line, trimmed at the end).
- One manifest: `manifest.json` in the same directory: `{ "lastModified": "<header value verbatim>", "bodySha256": "<hash of the stripped page text>", "versions": [ { "version": "2.1.309", "dateLine": "October 30, 2026", "sha256": "<hash of that block text>" }, ... newest first ] }`. It holds no block text, so it does not conflict with directive 3. `versions` lists ALL versions on the page; `sha256` is present on every entry, but a file exists only for entries other than the newest 4.
- Writes are atomic: write `<name>.tmp-<pid>-<random>` in the same directory, then rename. Leftover `.tmp-*` files from a crash are ignored when planning and never read. The manifest is written LAST, after every block file, so a crash mid-write leaves the old manifest and the next call simply does a full 200 again. Two processes writing the same content is harmless (same bytes, distinct temp names); no lock.

## 3. The flow

New module `src/tools/cc-docs/cc-docs-changelog-cache.ts` (it owns the directory, manifest, file names and the 200/304 handling; nothing else touches the disk). Single entry used by both tools:

`loadChangelogBlocks(request, options): Promise<{ blocks: ChangelogBlock[]; total: number; newestOnPage: string }>` returning the full block array exactly like `splitChangelog(...).blocks`, except that on a 304 the blocks outside the selection have an empty `text` (stubs: version, major, minor, patch and dateLine from the manifest). The callers keep calling `select` and the bullet filters on this array, so no change to their logic.

Steps:
1. Read the manifest. Absent file: no manifest (first run) = cold start. A manifest that exists but does not parse is also a cold start (bad cache state, outcome table in section 3a): ONE unconditional request, the 200 rewrites the cache, one log line, nothing cached is served. 1b. Before choosing the conditional request, the plan checks that every block file it needs exists and that its sha256 equals the manifest entry; any failure is a plan error of this kind and also means cold start (unconditional request, cache rewritten, one log line).
2. Plan: with a manifest, build stub blocks from the manifest's version list ONLY (never from a directory listing) and run `select(stubs, selectionOf(request))` (the same function; it needs only versions and date lines). A plan error (version not found, empty range) is NOT raised here: a stale manifest could be the cause. Treat a plan error as "needs the body" and go to step 3 unconditional; the same error then surfaces from the real `select` on the fresh body. Conditional only if the plan succeeded and contains no version among the newest 4 of the manifest. Leftover `<name>.tmp-*` files are ignored when planning.
3. Fetch through `fetchClaudeCodeDocPage` (section 4) with `ifModifiedSince = manifest.lastModified` when conditional, else without. The `?cb=` cache-buster and `Cache-Control: no-cache` stay (D-E7 condition verified with that exact shape).
4. 304 path: for each version in the plan, read its file (already verified in step 1b to exist with the manifest hash), run `splitChangelog` on it (it returns the one block; this reuses the parser and its checks), and put it in place of the stub. On a 304 the manifest's version list stands in for the fresh list: the 304 proves the page is unchanged since the last 200, so the lists are identical. The manifest holds no newest-4 block content. A file that vanishes between plan and read is a disk error after the request: fail fast. A 304 whose request had no If-Modified-Since cannot happen; if a server answers 304 to an unconditional request, fail with NETWORK_ERROR.
5. 200 path: `resolvePageSections` on the body as today, `splitChangelog`, then the cache refresh (section 5). The returned blocks are the freshly parsed ones; the request is answered from them, never from the files.
6. Failure behaviour: any failure AFTER the request (network, status other than 200/304, parse error, disk write or rename error) fails the whole call with an AppError; see the outcome table in section 3a. Cached files are never served after a failed fetch. There is no stale fallback and no retry (the existing messages "no cached or stale fallback is used" stay true; update the changelog wording that says "nothing cached" in `skills/cc-docs-search/SKILL.md` line 40 area and the tool descriptions).

### 3a. Request count, cold start, durability

- Request count per call, every path: exactly 1 changelog-page request, never more. Range includes the newest 4: 1 unconditional request (200). Range excludes them and the plan succeeded: 1 conditional request (304 or 200). Plan error: 1 unconditional request. A call never issues a second request to recover from a 304; a 304 whose files are missing or corrupt fails the call (no re-download retry, no fallback). The index-membership fetch that `fetchResolvedCcDocPage` already makes is unchanged and is not counted here.
- Cold start (no manifest, or the manifest has `lastModified: null`): the plan cannot be made, so ONE unconditional fetch; its 200 writes the cache (section 5). A server restart changes nothing: nothing about the newest 4 is held in memory between calls, so a restart is not a special case.
- Atomic write for EVERY cache file, block files and manifest alike: write `<name>.tmp-<pid>-<random>` in the same directory, then `rename` over the target; the manifest is renamed last. A failed write or rename fails the call.
- Body-hash check against an unchanged Last-Modified: section 5 step 4 (sha256 of the stripped body compared with the manifest on every unconditional 200 whose Last-Modified equals the stored one).
- Fail fast, no stale fallback: any failure AFTER the request (network error, status other than 200/304, parse error, disk write or rename error) fails the whole call with an AppError; cached text is never served after a failure. Bad cache state found BEFORE the request is a cold start, not a failure (table below).

Outcome table (revised 2026-11-01, round-2 review; it replaces the "corrupt manifest fails the call" wording in section 3 step 1 and in the bullet above):

| situation | outcome |
|---|---|
| bad cache state detected BEFORE the request: manifest absent, corrupt (does not parse), or `lastModified: null`; a block file needed by the plan missing; a block file whose sha256 differs from the manifest | cold start: ONE unconditional request, the 200 rewrites the cache, one log line; nothing cached is served |
| any failure AFTER the request: network error, a status other than 200/304, parse error, disk write or rename error, a 304 to an unconditional request | fail fast with an AppError; cached text is never served |

Because the plan checks the cache before choosing the conditional request, a 304 can no longer meet a missing or corrupt file: the plan has already verified, for every planned version, that the file exists and its sha256 equals the manifest entry. A 304 answered to such a verified plan is served from those files.
## 4. Fetcher change (src/tools/cc-docs/live-index.ts)

- `FetchOptions` (line 374): add `ifModifiedSince?: string`.
- `FetchedDocPage` (line 518): add `lastModified: string | null` and `notModified: boolean`; on `notModified` the `text` is `''`. Keep the type a single shape; do not add a union that the other callers must narrow.
- `fetchClaudeCodeDocPage` (line 535): when `options.ifModifiedSince` is set, add the `If-Modified-Since` header next to `noCacheHeaders()` (line 490) on the request at the loop body (`fetchImpl(currentUrl, {...})` at src/tools/cc-docs/live-index.ts:556, verified 2026-11-01; the headers object is line 557). On `response.status === 304` return `{ url: canonical, text: '', lastModified: ifModifiedSince, notModified: true }` BEFORE the redirect branch and before `fetchTextWithLimits` (which throws on `!response.ok`, line 440). Otherwise read `response.headers.get('Last-Modified')` on the final 200 response and return it. The If-Modified-Since header is sent only on the first hop (a redirect resolves to a different URL, and a 304 across a redirect is not expected); a 304 on a later hop is an error.
- The inflight coalescing key (canonical) must also include whether the request is conditional; only the changelog sets it, so give the changelog its own call without `inflight`.
- `fetchResolvedCcDocPage` (src/tools/cc-docs/cc-docs-direct-read.ts:44): it fetches the index and checks membership, then fetches the page and calls `resolvePageSections` (line 73). The changelog path needs the 304 outcome before stripping. Add an optional `ifModifiedSince` to `CcDocsReadOptions` (line 36) and return `{ resolved: ResolvedPageSections | null; lastModified: string | null; notModified: boolean }` ONLY for the new cache module via a sibling function `fetchChangelogPage` sharing the deadline and index-membership code (extract the common part of lines 44-76 into one internal function; do not copy the deadline). The existing `fetchResolvedCcDocPage` keeps its signature for the direct read.

## 5. Cache refresh on a 200

After `splitChangelog` of the 200 body (stripped text), with `newest4` = the 4 first blocks:
1. For every other block: compute sha256 of `block.text`. If the file is absent or its hash (from the old manifest, else from the file) differs, write it atomically. Delete nothing (leftover `.tmp-*` files are ignored, section 3 step 1); a version no longer on the page keeps a stale file, which is never a candidate because candidates come only from the manifest's version list, never from a directory listing, and the manifest written by this 200 no longer lists it. (Stale files are cache, exempt from RULE 0, and are removed with the directory.)
2. No file for the newest 4. If a file exists for one of them (it was 5th or lower when written and a newer release pushed it up), it is not served: the 304 path only reads planned versions, and the plan excludes the newest 4.
3. Write the manifest last: new `lastModified` (the response header verbatim; if the response has no Last-Modified, write none and never send a conditional request: store `lastModified: null`), `bodySha256`, and `versions`.
4. Body-hash check (coordinator request): `bodySha256` is the sha256 of the stripped page text of every 200. On a 200, if the old manifest exists and its `lastModified` equals the response's `Last-Modified` while `bodySha256` differs, the Last-Modified did not advance on a content change. Action (revised 2026-11-01, round-2 review): rewrite every changed block file (step 1 already does so by hash), write the manifest with `lastModified: null` (so the next call has no If-Modified-Since and sends an unconditional request until a 200 stores a header again), and log a warning through `logger` (src/utils/logger.ts) with both hashes and the Last-Modified value: "changelog body changed but Last-Modified did not advance; conditional fetches disabled until the next full download", naming the cache directory. The same-Last-Modified-different-body case can only occur on an unconditional 200 (the hash cannot be checked on a 304, which has no body), i.e. a request that included the newest 4, so the guard runs there. This overrides the `lastModified` value of step 3 for this case.

## 6. Exact changes by file

- `src/utils/constants.ts` near line 208 (`CC_DOCS_CHANGELOG_URL`): add `CC_CHANGELOG_CACHE_KEEP_FRESH = 4` (the newest-4 rule, named once) and `CC_CHANGELOG_CACHE_DIR_NAME = 'cc-changelog'`.
- `src/tools/cc-docs/live-index.ts`: section 4.
- `src/tools/cc-docs/cc-docs-direct-read.ts:36-76`: section 4 (shared internal function plus the changelog sibling).
- NEW `src/tools/cc-docs/cc-docs-changelog-cache.ts`: section 3 and 5 (directory resolution, manifest read/write, `ver_x_y_z.md` naming, atomic write, `loadChangelogBlocks`).
- `src/tools/cc-docs/cc-docs-changelog.ts:632-640` `readClaudeCodeChangelog`: replace `fetchResolvedCcDocPage` + `splitChangelog(resolved.text)` (lines 636-637) with `loadChangelogBlocks`; `ChangelogReadOptions` (line 47) gains `cacheDir?: string`. The `select`, `applyBulletFilters`, `render` calls stay. After `select`, assert no selected block has empty text (internal error naming the version): a stub reaching the output would be a silent wrong answer.
- `src/tools/cc-docs/cc-docs-changelog-search.ts:340-356` `searchClaudeCodeChangelog`: same replacement at lines 349-350; `ChangelogSearchOptions` (line 54) gains `cacheDir?`. The windowing and scoring code reads `block.text` of kept blocks only, so the stub assertion above covers it.
- `src/tools/cc-docs/cc-docs-handlers.ts:169` and `:188`: pass nothing new (the default directory); the tests inject `cacheDir` by calling the lower functions.
- Docs: `skills/cc-docs-search/SKILL.md` Changelog section ("nothing cached", line about the live page) and the tool descriptions in `src/tools/definitions.ts` (find with `jgrep`/grep "changelog"): state that older versions are cached per version, that the newest 4 are always read fresh, and that a request including the newest 4 always downloads.

## 7. Tests to add

New `tests/tools/cc-docs/changelog-cache.test.ts`. Existing pattern (tests/tools/cc-docs/changelog-search.test.ts): ONE Response-level `fetchImpl` routed by URL (index, changelog page, recording fake Jev), fixtures `tests/fixtures/cc-docs-changelog-sample.md` (2.1.309 to 2.1.306) and `cc-docs-changelog-big-block.md`; the repo makes no public-network calls in automated tests (live-index.test.ts header), so the real code runs with an injected fetch, and the cache directory is a real temp directory (`mkdtempSync(path.join(tmpdir(), 'apple-docs-cc-changelog-'))`, removed in `afterEach`; tests/bundle-freshness.test.ts:19 is the pattern). Extend the fake with `If-Modified-Since` handling: 304 with empty body when the header equals the configured Last-Modified, else 200 with `Last-Modified`. The fixture page has only 5 blocks, so build a page of 8 blocks by synthesizing blocks 2.1.310 to 2.1.303 in the test (the real parser still runs) so that "older than the newest 4" exists.
- first-run: no manifest -> request has no If-Modified-Since; afterwards `ver_2_1_305.md` etc. exist for blocks 5..8, NO file for the newest 4, manifest has all 8 versions and the response's Last-Modified. Mutation: writing the newest 4 turns it red.
- 304-older-range: second call for `{version: "2.1.304"}` sends If-Modified-Since equal to the stored value (assert the recorded header), gets 304, and the output equals the first call's output for that version; the page body was not read (the fake counts 0 body reads). Mutation: not sending the header turns it red.
- newest4-always-unconditional: a request including 2.1.309 sends NO If-Modified-Since even though a manifest exists, and the response block is parsed from the new body: change the 2.1.309 text in the page between calls (same Last-Modified) and assert the new text is returned. Mutation: serving it from a file or conditionally turns it red.
- 200-refresh: conditional request answered 200 with a changed 2.1.304 block rewrites `ver_2_1_304.md` and the manifest hash; with a new release 2.1.311 on top, the version that was 4th is now 5th and is written, and the manifest lists 2.1.311.
- stale-plan: manifest says 8 versions, server now has a new release (200): the answer reflects the fresh page.
- fail-fast: fetch rejects / answers 500 -> the call throws and no cached text is returned although the files exist (assert on AppError type NETWORK_ERROR). Mutation: a try/catch that falls back to files turns it red.
- cold-start: a corrupt manifest, a missing planned file and a hash-mismatched file each make the call send ONE unconditional request (no If-Modified-Since), rewrite the cache, and serve the fresh body; the request count is 1.
- 304-to-unconditional: the fake answers 304 to a request with no header -> throws.
- body-hash-guard: two unconditional 200s with the same Last-Modified and different bodies -> `logger` warn called once with both hashes (spy on logger, not a mock of behaviour); with different Last-Modified -> not called.
- atomic-write: after a call no `*.tmp-*` file remains.
- stub-assertion: unit test of the assertion on a handcrafted block array with an empty-text stub selected throws.
Add to `tests/tools/cc-docs/live-index.test.ts`: `fetchClaudeCodeDocPage` with `ifModifiedSince` sends the header, returns `notModified: true` with empty text on 304, returns `lastModified` on 200, and a 304 without the option is an error (the global `!response.ok` check, line 440, would otherwise throw only a generic message).
Update the existing changelog tests only if their fake lacks `headers.get('Last-Modified')` (the existing `makeResponse` uses a real `Headers`, so no change is expected).

## 8. Acceptance checks

1. `npx tsc --noEmit` and `npx eslint . --quiet` clean.
2. `npx jest tests/tools/cc-docs` all green, and the full suite green (run it only after the other agent's run has finished).
3. Mutation spot checks listed above each turn their named test red.
4. Manual live smoke (not an automated test; no public network in tests), through the real tools with the default cache dir: call `get_claude_code_changelog {"version": "<an old version>"}` twice; the first writes the cache directory, the second logs/shows a 304 (instrument by running with a request log). Confirm `ls` of the directory has `manifest.json` and files `ver_*.md` and no file for the newest 4 versions on the page.
5. `grep -rn "cached\|nothing cached" skills/cc-docs-search/SKILL.md src/tools/definitions.ts` shows no sentence contradicting the new behaviour.
6. Card: record the commit in `implementation-commits:` and move STATE NEXT ACTION to increment 5.

## 9. Increment 5, the /cc-changelog companion skill (design only)

User directive 2026-11-01 (card, verbatim): "as cc-docs-search skill cames with the companion skill `/cc-changelog <semver version or version interval, empty to get the most recent version>`". Backed by `get_claude_code_changelog` (a deterministic read; add `search_claude_code_changelog` as the follow-up for meaning questions).

Where skills live: `skills/<name>/SKILL.md` at the repo root (existing: `skills/cc-docs-search/SKILL.md`, `skills/apple-docs-search/SKILL.md` with optional `references/`). The plugin manifest `.claude-plugin/plugin.json` has no `skills` array, so skills are discovered by directory. There is no `commands/` directory. Template: `skills/cc-docs-search/SKILL.md`: YAML frontmatter with `name:` and `description:` (the description says what it does, when to use it, and when not), then Markdown. For a user-invoked skill with an argument the frontmatter adds `argument-hint: <semver version | from-to interval, empty = latest>` and the body reads `$ARGUMENTS`. New file `skills/cc-changelog/SKILL.md`:
- argument empty -> `get_claude_code_changelog {"latest": 1}`.
- `X.Y.Z` -> `{"version": "X.Y.Z"}`.
- interval: accept `X.Y.Z..A.B.C`, `X.Y.Z-A.B.C` and `X.Y.Z to A.B.C`, mapped to `{"fromVersion", "toVersion"}` (either side may be omitted; partial `X.Y` allowed by the tool).
- anything else: say the accepted forms; do not guess.
- The tool name in Claude Code is `mcp__plugin_emasoft-apple-documentation-plugin_apple-docs__get_claude_code_changelog` (as in cc-docs-search). Cite the version and date line returned; never answer from memory.
- Also check: a skill description change that lists a new skill may require a plugin version bump in `.claude-plugin/plugin.json` (currently 2.2.0) and a mention in `skills/cc-docs-search/SKILL.md` ("companion skill"). No test pins skill files today; add none unless the repo gains one (confirm with `grep -rn "skills/" tests`).
