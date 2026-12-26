# Changelog

All notable changes to this project will be documented in this file.

## [7.0.0] — 2026-12-26

### Bug Fixes

- **readme:** The command prints no Jev start-up line; drop .mcp.json (TRDD-OTFCMOYK) (738e4e9)
- **skills:** Make the two reworded descriptions valid YAML and route Claude Code release notes (TRDD-OTFCMOYK) (c22c619)
- **cc-docs:** Retry a connect-class failure of the extended changelog fetch, twice (TRDD-91Q7YALF) (d8a074c)
- **cc-docs:** A whole-page Claude Code docs read respects the response limit (TRDD-6HV5WTBP) (38e54c5)
- **cc-docs:** Cap the remaining-sections list of a capped whole-page read at 40 ids (TRDD-6HV5WTBP) (e9cba9c)
- **cli:** Name old APPLE_DOCS_MCP_ variables on stderr (TRDD-OTFCMOYK) (4477c6e)
- **search:** No off-topic rows behind a weak best result (TRDD-BMP1UIS8) (1f9d738)
- **search:** Keep the cost line when Jev fails between two passes (TRDD-4ZA7GM1I) (463a4b1)
- **cli:** Every Apple search says it does not cover Claude Code (TRDD-OTFCMOYK) (e6389a6)
- **cli:** The Apple-only notice covers every Apple search tool (TRDD-OTFCMOYK) (533ddaa)
- **cli:** The notice also covers the two WWDC keyword lists (TRDD-OTFCMOYK) (dc89e94)
- **ci:** The spelling check skips card ids in file names as GitHub sees them (TRDD-3BEL6H8T) (f2a11cb)

### Documentation

- **skills,readme:** Tell agents about the CLI and the keyless Claude Code docs search (TRDD-DUQFHSHE, TRDD-LW4HKTS8) (9596859)
- **trdd:** Record the CLI and keyless docs search work and its evidence (TRDD-DUQFHSHE, TRDD-LW4HKTS8, TRDD-HXFYU1PA, TRDD-6DKGHQ5J) (0e4ee9e)
- **trdd:** Add TRDD-6HV5WTBP and TRDD-09IQYO4G, two follow-ups found while building the CLI (8da634d)
- **trdd:** Add TRDD-3RYA5WEJ, downloaded web data has no age limit on disk (a5dce92)
- **trdd:** 3RYA5WEJ record first-hand checks and the gaps a review found (4826844)
- **skills,readme:** Describe the plugin as command-line only (TRDD-OTFCMOYK) (5d08749)
- **readme:** Drop the remaining 'the server' wording from the four READMEs (TRDD-OTFCMOYK) (214e9e6)
- **trdd:** OTFCMOYK record that HEAD documents a CLI its committed bundle lacks (1272b20)
- **skills:** Make the Apple and Claude Code search skills route by subject (TRDD-OTFCMOYK) (d785ab2)
- **cc-docs:** The sectionId parameter text says a long page comes back capped (TRDD-6HV5WTBP) (71b2b5f)
- **design:** Record the 2026-12-13 progress and the 2026-12-25 routing measurement (TRDD-OTFCMOYK, TRDD-3RYA5WEJ) (401eabd)
- **readme:** Describe the 1-hour WWDC cache expiry and header intent (a71ff33)
- **readme:** Note that DEFAULT_ACCEPT_LANGUAGE applies only with rotati (96935e7)
- **design:** Close HXFYU1PA and 91Q7YALF, record why the bundle commit is refused (TRDD-OTFCMOYK) (392a47e)
- **design:** Move CPV canon upgrade task to dev column (77971e6)
- **design:** Split-build scan result and the corrected canon review (TRDD-OTFCMOYK, TRDD-3BEL6H8T) (29a8f42)
- Describe the split bundle (TRDD-OTFCMOYK) (05d036b)
- Describe the split bundle (TRDD-OTFCMOYK) (6e36826)
- **build:** License header names every shipped file (TRDD-OTFCMOYK) (b82dded)
- **design:** Gate findings and the symbol search measurements (TRDD-3BEL6H8T, TRDD-XVSVD8V3) (7af1d61)
- **publish:** The lint and pnpm notes describe what runs today (TRDD-3BEL6H8T) (f7f9f12)
- **design:** Close the TypeScript 7 and llm-ext cards, wrap six archived lines (TRDD-Q23MSNKP, TRDD-4ZA7GM1I) (385b4b4)
- **design:** Close the one-hour, docs endpoint and command line cards (TRDD-3RYA5WEJ, TRDD-LW4HKTS8, TRDD-DUQFHSHE) (2419ef4)
- **reports:** Typed mocks, final state (TRDD-EY76IXU3) (77b3be8)
- **readme:** What changes when upgrading from 6.x (TRDD-OTFCMOYK) (b66be40)
- **design:** The release gate passes (TRDD-3BEL6H8T) (c8c98d8)
- **design:** Both release cards wait for the owner's title choice (TRDD-3BEL6H8T) (7d6f0b9)
- **design:** How to tell that the release block is over (TRDD-3BEL6H8T) (0a5df5c)
- **design:** The temp sweep card is done, with its evidence (TRDD-R9SLWZJ1) (e987637)
- **design:** Both ways past the title check are now tested (TRDD-3BEL6H8T) (c57de4a)

### Features

- **cli:** Add docs-librarian command-line entry point (TRDD-DUQFHSHE) (45bcde7)
- **cli:** Export getCachedDesignResourcePath for the command line (TRDD-DUQFHSHE) (789b65e)
- **cc-docs:** Answer Claude Code docs search from the site endpoint when Jev is off (TRDD-LW4HKTS8, TRDD-HXFYU1PA) (4c0be41)
- **agent:** The librarian runs the docs-librarian CLI through Bash behind a guard hook (TRDD-OTFCMOYK) (a810e4d)
- **BREAKING** Remove the stdio MCP server mode; the command line is the only way in (TRDD-OTFCMOYK) (ca0d1f2)
- Delete everything the tool downloaded at runtime after 1 hour (TRDD-3RYA5WEJ) (82022d4)
- **search:** Llm-ext scores a shortlist when Jev fails (TRDD-4ZA7GM1I) (6061922)
- **cc-docs:** The docs site search answers when Jev and llm-ext cannot (TRDD-LW4HKTS8) (a30d0fb)
- **hooks:** Sessions and subagents are told which docs search to use (TRDD-OTFCMOYK) (1248bb4)
- **hooks:** The docs routing note can be turned off (TRDD-OTFCMOYK) (add66f5)

### Miscellaneous Tasks

- Close TRDD-P0HNILDL, drop two unused test fixtures (d55db32)
- Run commitlint on release staging and pin oxlint for CPV (5aa8ee6)
- Upgrade CPV canon files to 5.39.7 (90fdbce)
- Install the CPV 5.39.7 pre-push hook (TRDD-3BEL6H8T) (3008b87)
- **publish:** Lint every Python file with the canonical ruff config (TRDD-3BEL6H8T) (e51637e)
- Cancel the symbol search and clear the small release-check findings (TRDD-XVSVD8V3, TRDD-3BEL6H8T) (c2252cb)
- **spelling:** The last unknown word in a file name (TRDD-3BEL6H8T) (83a89fe)

### Refactor

- Delete the warm-up, legacy-env and plugin-version code nothing calls any more (TRDD-OTFCMOYK, TRDD-MXIYJEC7) (c8ba4c7)
- **http:** Delete validateHeaders, which only its own tests called (TRDD-OTFCMOYK) (85090b9)
- **schemas:** Import zod as a namespace so the bundle drops its unused parts (TRDD-OTFCMOYK) (378ff1b)
- **env:** Delete the legacy variable names nothing reads any more (TRDD-P0HNILDL) (6368691)
- **apple-sdk:** Check the whole normalized URL in one comparison (TRDD-OTFCMOYK) (ffa998d)
- **schemas:** Validate tool arguments with our own small module (TRDD-OTFCMOYK) (1e92ebd)
- **design:** Read Apple Design pages with our own small HTML reader (TRDD-OTFCMOYK) (dd1bf20)

### Testing

- One run folder per jest run, swept when stale (TRDD-09IQYO4G, GitHub issue 26) (a54e446)
- Follow the stdio server removal (TRDD-OTFCMOYK) (926d2a4)
- **cc-docs:** Cover retry exhaustion, abort during the retry delay and a 120-section page (TRDD-91Q7YALF, TRDD-6HV5WTBP) (5769375)
- **cli:** An old APPLE_DOCS_MCP_ variable is named, its value is not (TRDD-OTFCMOYK) (8280f93)
- **bundle:** Check the whole split file set, missing and leftover files included (TRDD-OTFCMOYK) (042c0cb)
- **apple-sdk:** A bare trailing ? or # is refused (TRDD-OTFCMOYK) (e8c6122)
- Share the repeated image assertion and guide fixture (49b4ddb)
- **tools:** Type jest mocks instead of casting to jest.Mock (1664b92)
- Type the mocks that carry a payload, fix a vacuous WWDC test (TRDD-EY76IXU3) (0fc182b)
- One shared Jev test environment, no scanner marks on fake keys (TRDD-R62UZLLT) (3a76046)
- **cli:** The Apple-only notice; spelling list for file names (TRDD-OTFCMOYK) (31cb20c)
- **cli:** Every tool with a search text carries the notice (TRDD-OTFCMOYK) (0e16fea)
- **cli:** The image example result follows the notice (TRDD-OTFCMOYK) (b6b46bd)
- **cli:** Every tool is classed as with or without the notice (TRDD-OTFCMOYK) (0561be0)
- Every temp folder of a run goes inside its run folder (TRDD-09IQYO4G) (b1f65b3)
- The temp sweep knows the folder names of single test files (TRDD-R9SLWZJ1) (eef833a)

### Build

- Split the bundle into many files so the pre-commit scan can finish (TRDD-OTFCMOYK) (5adc41a)
- **BREAKING** Ship one JavaScript file for each module, with no third-party code (TRDD-OTFCMOYK) (51f4a2c)
## [6.0.1] — 2026-12-05

### Bug Fixes

- **sample-code:** Share one deadline across both body reads (TRDD-7L1FXKQU) (cb80a86)

### Documentation

- **publish:** Keep the rendered release notes for 6.0.0 (d4688ca)
- **deps:** Correct who pulls in cross-spawn (TRDD-NVCRSC0D) (d1fc2f9)
- **trdd:** Record "decide yourself but publish" and the 6.0.0 release (TRDD-NVCRSC0D) (624bd69)
- **trdd:** Close TRDD-NVCRSC0D as published (72e8eaa)
- Add TRDD-P0HNILDL — follow-ups owed after the 6.0.0 rename (c39d101)
- Add TRDD-BWYWD57O — refs deletion as a user-approval proposal (2182b3d)
- Add TRDD-R62UZLLT; record the SHA twin check on TRDD-BWYWD57O (a2e33ad)
- **trdd:** Record the testing-column criteria check on TRDD-P0HNILDL (47c92e6)
- **trdd:** Record criterion-1 and close-verdict corrections on TRDD-P0HNILDL (d2652fc)
- **trdd:** Carry the rename and keyword-topic corrections onto A7SPO2N1 and 3TQ6K93M (446f22c)
- **http:** Reword the stale avoid-detection comment (TRDD-30ON4G7Y) (aea67dd)
- **readme:** State why the User-Agent is rotated (TRDD-30ON4G7Y) (7746d44)
- **trdd:** Record the 30ON4G7Y comment and README fixes (bb21d64)
- **trdd:** Close TRDD-3TQ6K93M as complete (1bf3f21)
- **trdd:** Close TRDD-A7SPO2N1 as complete; archive its evidence (7c56ae1)
- **trdd:** Close TRDD-09HIQGGT as complete (0852d48)
- **reports:** Record the evidence behind the three card closures (db40c1e)
- **readme:** Drop the unsupported reason for the Safari-only pool (TRDD-30ON4G7Y) (06ea1a2)
- **trdd:** Close TRDD-7L1FXKQU as complete (b801c61)
- **trdd:** Record the executed starved-read test on the follow-ups card (TRDD-7L1FXKQU) (0c21570)
- **trdd:** Correct the 7L1FXKQU evidence line to the version that catches both mutations (TRDD-7L1FXKQU) (db2bbb5)
- **trdd:** Record LLK9H3EW mutation evidence and tick all three criteria (ee0aef1)
- **trdd:** Close QTGO9IRI and ENI8BEI9 with executed evidence (a7def21)
- **trdd:** Close LLK9H3EW — behavioural tests written, mutation evidence recorded (c7b308b)
- **trdd:** Add MXIYJEC7 — the lazy warm-up policy needs the user's choice (8115517)
- **tests:** Soften the warm-up-publish claim in three comment blocks (f2357c3)
- **trdd:** Mark the comment-softening follow-up done on P0HNILDL (bb63228)

### Miscellaneous Tasks

- **cspell:** Scope "comfusing" and "héllo" to their files (TRDD-NVCRSC0D) (c066e18)
- **bundle:** Rebuild for the sample-code deadline fix (TRDD-7L1FXKQU) (c00b517)

### Testing

- **cc-docs:** Drop the warm-up stub that could never matter (TRDD-NVCRSC0D) (5717833)
- **sample-code:** Prove the shared body deadline starves the second read (TRDD-7L1FXKQU) (d2cf782)
- **sample-code:** Prove the deadline is shared, not merely fast (TRDD-7L1FXKQU) (49563f6)
- **sample-code:** Assert the first body drained, and record the mutation runs (TRDD-7L1FXKQU) (4cf58cc)
- **http-client:** Make the stats test able to fail, with mutation evidence (TRDD-LLK9H3EW) (2639fbd)
## [6.0.0] — 2026-12-03

### Bug Fixes

- **cc-docs:** Name the working alternative in the Jev-off error (TRDD-09HIQGGT) (23f64f8)
- **cc-docs:** Prune search reports to the newest 50 (TRDD-A7SPO2N1) (049e022)
- **security:** Refuse WWDC year/videoId/topic values that escape the data folder (TRDD-3TQ6K93M) (577de84)
- **http:** Cap and time-bound response bodies; make HTTP tests able to fail (TRDD-7L1FXKQU, TRDD-LLK9H3EW) (242665c)
- **agents:** Run librarian-agent on haiku[1m] (18262cc)
- **startup:** No network at startup; lazy warm-up on the first Apple tool call (TRDD-ENI8BEI9) (f34788a)
- **cpv:** Clear the 3 publish-gate blockers for 6.0.0 (TRDD-NVCRSC0D) (d675c5d)
- **deps:** Force cross-spawn 7.1.0 for CVE-2026-137199 (TRDD-NVCRSC0D) (0adb4b4)

### Documentation

- Release notes for 5.1.1 (rendered by publish.py) (TRDD-S7NC2L4X) (bbd2249)
- 5.1.1 release notes list the nine dependency updates (TRDD-S7NC2L4X) (7522e97)
- TRDD-S7NC2L4X records the 5.1.1 release and ticks its last two boxes (df4ea86)
- TRDD-S7NC2L4X complete, archived (released as v5.1.1) (2ccc528)
- TRDD-H3VP70MY complete, archived (box 6 verified on 5.1.1) (90f5d52)
- TRDD-QTGO9IRI moves to dev with the six-file evidence and its limits (a011047)
- TRDD-QTGO9IRI no longer states an unverified handle claim as fact (078a88f)
- Whole-plugin review by the mods-expert-developer-agent (5.1.1) (a0784cf)
- Add TRDD-3TQ6K93M for review finding M1 (WWDC path traversal) (6c3acdb)
- Add TRDD-ENI8BEI9 for review finding M2 (startup warm-up traffic and never-hitting preload cache check) (672aea9)
- Add TRDD-30ON4G7Y for review finding M3 (undisclosed browser User-Agent and wrong README claims) (a6d32c5)
- Add TRDD-7L1FXKQU for review finding M4 (unbounded and untimed HTTP body reads) (911c028)
- Add TRDD-A7SPO2N1 for review finding M5 (unpruned search reports and a read-only annotation) (b079820)
- Add TRDD-LLK9H3EW for review finding M6 (HTTP client without behavioural tests and tests that cannot fail) (53d2cc9)
- Add TRDD-09HIQGGT for an actionable cc-docs Jev-off error (6bf2e8b)
- **reports:** Worker reports for M1, M2, M4-M6, M5, 09HIQGGT and the librarian agent (760fbea)
- Add TRDD-NVCRSC0D for the docs-librarian-agent rename (8e84e4d)
- **TRDD-NVCRSC0D:** Record the repo-rename safety order and inventory step (addcece)
- **reports:** Final m2c warm-up report revision (TRDD-ENI8BEI9) (4f787db)
- READMEs and skill for 6.0.0 (rename, librarian, lazy warm-up, User-Agent, report pruning) (b63aa83)
- **search:** Say why the search POST sends Origin and Referer (TRDD-30ON4G7Y) (3cac6ed)
- Mark the Origin/Referer reason as inferred in the 4 READMEs (TRDD-30ON4G7Y) (e77c6b4)
- **trdd:** Record commits, decisions and gaps; move 7 cards to testing (TRDD-NVCRSC0D) (e5a7b79)
- **trdd:** Record the user's cache, media, report and env-name decisions (TRDD-NVCRSC0D) (b7e001c)
- READMEs for the 6.0.0 cache root, env rename and reportsDir (TRDD-NVCRSC0D) (f8fc752)
- **manifest:** Describe the plugin as a docs librarian, not Apple-only (TRDD-NVCRSC0D) (e070b6f)

### Features

- **agents:** Add librarian-agent for docs research without context cost (9825f9b)
- **cc-docs:** Search reports untracked by default; per-call reportsDir opt-in (8425697)
- **BREAKING** **cache:** One cache root ~/.cache/docs-librarian-cache; clean old caches once (TRDD-NVCRSC0D) (1343772)
- **BREAKING** **env:** Rename APPLE_DOCS_MCP_* env vars to DOCS_LIBRARIAN_* (TRDD-NVCRSC0D) (914e358)

### Miscellaneous Tasks

- **gitignore:** Ignore credential files (janitor TRDD-V4DQJ1NV) (9d32fb0)
- **hooks:** Install janitor shield pre-commit gate (secret shield + UBS) (bc646dc)
- **uv:** Rename the uv.lock package to docs-librarian-agent (TRDD-NVCRSC0D) (8f4b8d2)
- **gitignore:** Never track downloaded media or WWDC data (0d1feda)
- **gitignore:** Ignore WWDC data at any depth, plus images and PDFs (f8f3933)
- **cspell:** Accept "referer", the HTTP header name (TRDD-NVCRSC0D) (c701f9b)
- **cspell:** Accept the 9 remaining real words in tracked files (TRDD-NVCRSC0D) (2e2acb9)

### Refactor

- **BREAKING** Rename the plugin to docs-librarian-agent with dla- prefixes (TRDD-NVCRSC0D) (c6f8f9b)

### Testing

- Drop forceExit from the Jest config (TRDD-QTGO9IRI) (5bc3dce)
- Jest config comment says only what Jest documents (TRDD-QTGO9IRI) (4ebebfe)
- Give the two non-secret ubs:ignore marks their real reasons (TRDD-NVCRSC0D) (c51c213)
- Stub the lazy cache warm-up in the 4 suites that call real handlers (603a8d4)

### Build

- Rebuild the bundled server for 6.0.0 (TRDD-NVCRSC0D) (df5e2f7)
## [5.1.1] — 2026-11-29

### Documentation

- Release notes for 5.1.0 (rendered by publish.py) (08817c5)
- TRDD-H3VP70MY records the 5.1.0 release; add TRDD-QTGO9IRI (Jest forceExit) (1ac4c7e)
- TRDD-QTGO9IRI and TRDD-H3VP70MY state only verified causes (106aa6e)
- TRDD-H3VP70MY box-6 line records the parent-process env check (fbf1f34)
- TRDD-H3VP70MY box-6 line states only observations about CLAUDE_PROJECT_DIR (8f5cc18)
- Add TRDD-S7NC2L4X, land the open Dependabot updates and release 5.1.1 (a926429)
- TRDD-S7NC2L4X records the nine landed dependency updates (21dba82)
## [5.1.0] — 2026-11-29

### Documentation

- Release notes for 5.0.0 (rendered by publish.py) (38765c4)
- TRDD-CE0N70EH records the 5.0.0 release and the user's decisions (53e9ca4)
- TRDD-CE0N70EH neutral pronoun for the user (8774b63)
- TRDD-ZQNYNGUF complete, guard exercised by the 5.0.0 publish; babce58 noted as a second local publish.py edit (96c5c7d)
- TRDD-CE0N70EH complete — released as 5.0.0, eadp- skill names verified in a fresh session (7ca3c01)
- TRDD-4ZA7GM1I parked — the llm-ext fallback cannot meet the search deadline (measured 2026-11-29) (6f21538)
- TRDD-4ZA7GM1I narrows the parking evidence and lists the variants not measured (d77ca65)
- TRDD-4ZA7GM1I marks the server provider as inferred and model speed as unmeasured (addcf61)
- TRDD-4ZA7GM1I states which failures each fallback leg survives (7cd4984)
- Add TRDD-H3VP70MY — search_claude_code_docs reports go to reports_dev (6ec284b)
- TRDD-H3VP70MY adds the live-plugin acceptance line (e83c1a2)
- Worker step report for TRDD-H3VP70MY (5a43c20)
- TRDD-H3VP70MY records the landed change (2282906), moves to human_review (7206b43)
- Move the TRDD-H3VP70MY worker step log to reports_dev (5208d65)
- TRDD-H3VP70MY links GitHub issue #18 (590cc6f)
- TRDD-H3VP70MY points its evidence at the step log in 5a43c20 (45cca68)

### Features

- **cc-docs:** Write search reports under reports_dev, not reports (TRDD-H3VP70MY) (2282906)
## [5.0.0] — 2026-11-29

### Bug Fixes

- **publish:** Bump the version badge in every translated README too (TRDD-CE0N70EH) (babce58)

### Documentation

- Release notes for 4.0.0 (rendered by publish.py) (79a1754)
- TRDD-FG8GXGEF published as 4.0.0 (acceptance checklist, release record); follow-up notes on TRDD-HXFYU1PA and TRDD-3BEL6H8T (1bf3433)
- Add TRDD-CE0N70EH — rename the skill prefix adm- to eadp-, one plugin name everywhere, README with a TOC (5062099)
- **readme:** Re-sync README.zh-CN.md to the new English README, eadp- names (TRDD-CE0N70EH) (646e654)
- **readme:** Re-sync README.ja.md to the new English README, eadp- names (TRDD-CE0N70EH) (79b5cae)
- **readme:** Re-sync README.ko.md to the new English README, eadp- names (TRDD-CE0N70EH) (244c4ac)
- **readme:** Correct README.zh-CN.md against the English facts (TRDD-CE0N70EH) (ab80d4f)
- **readme:** Correct README.ja.md against the English facts (TRDD-CE0N70EH) (b5a2764)
- **readme:** Correct README.ko.md against the English facts (TRDD-CE0N70EH) (6ce3a6e)
- TRDD-CE0N70EH to testing with STATE and implementation commits (abb6ada)

### Refactor

- **skills:** Move skills/adm-* to skills/eadp-* (TRDD-CE0N70EH) (462e6b6)
- **BREAKING** **skills:** Rename the skill prefix adm- to eadp-, one plugin name everywhere, README with a TOC (TRDD-CE0N70EH) (2f5a686)
## [4.0.0] — 2026-11-29

### Bug Fixes

- **skills:** Adm-cc-docs-search cost figures no longer eaten by argument substitution (f145d30)
- **publish:** Fetch origin before reading the published version; refuse when unknown (TRDD-ZQNYNGUF) (88893a9)
- **cc-docs:** Review fixes: measured-cost test, unproven latency cause, dispatch test (TRDD-FG8GXGEF part 3f) (b8fef93)
- **test:** Drop the duplicated @jest/globals import in tool-registration (TRDD-FG8GXGEF) (2ccd65d)
- **test:** Assert the new maxPages guidance in skill-tool-names (TRDD-FG8GXGEF) (bfb1205)
- **cc-docs:** Spell the recall code the way CI's cspell accepts (TRDD-FG8GXGEF) (a0e5028)

### Documentation

- TRDD-JCCVRHSP, TRDD-QH6LE3C3, TRDD-XXLNVW46 published in v3.0.0; release notes (3f2792d)
- Add TRDD-ZQNYNGUF — publish.py baseline must not fall back to local on a stale origin (fe7555e)
- TRDD-ZQNYNGUF diagnosis checked against main(); risk order and upstream id clarified (e616e87)
- 3.0.0 release notes name the breaking skill rename, old to new (6a4701f)
- Add TRDD-FG8GXGEF — pass-1 page selection misses the plugins loading page (4094a9a)
- TRDD-FG8GXGEF plan recorded; card to todo (6d770b6)
- TRDD-FG8GXGEF to dev; TRDD-ZQNYNGUF records the approved Part D plan (89106e3)
- TRDD-ZQNYNGUF blocked on the CPV release that ports the fetch fix into the canon (facab3b)
- TRDD-ZQNYNGUF to blocked (blocked-by set) (83125ac)
- TRDD-ZQNYNGUF back to dev; interim publish.py guard instead of waiting on CPV (7b7e8f8)
- TRDD-ZQNYNGUF guard landed (88893a9); acceptance recorded; card to testing (1aa57ad)
- TRDD-FG8GXGEF records the user's redesign spec verbatim and the approved order (d9ea3f2)
- TRDD-FG8GXGEF advisor-revised design (section-level recall, union, pinpoint, verdict) (1104ff5)
- TRDD-FG8GXGEF llms-full.txt section parity verified on 43 pages (90f932a)
- TRDD-FG8GXGEF Part 1b spec (section bodies, section BM25) (df38e75)
- TRDD-FG8GXGEF Part 1b spec handles repeated pages in llms-full.txt (c4114c8)
- TRDD-FG8GXGEF parity rerun over all 220 pages; spec decodes entity newlines (27829d4)
- TRDD-FG8GXGEF Part 2 spec (section-level recall arms, reading cost) (4aba14d)
- TRDD-FG8GXGEF Part 2 spec corrected after review (d2b8810)
- TRDD-FG8GXGEF record Part 1b commit and Part 2 gate (181ab5b)
- TRDD-FG8GXGEF Part 2 results and decision (union recall arm) (c931f70)
- TRDD-FG8GXGEF Part 3a spec (recall module, union arm U) (4648214)
- TRDD-FG8GXGEF correct the U decision record and mark chunking an assumption (0a6606e)
- TRDD-FG8GXGEF Part 2b spec (off-topic queries, second J3/U sample, best-window reads) (ac68f29)
- TRDD-FG8GXGEF pre-register Part 2b decision rules, gate on Part 3a (3d35ce9)
- TRDD-FG8GXGEF Part 3c spec (wire recall into the tool, report file, short inline output) (2933d75)
- TRDD-FG8GXGEF record speed-up order, Part 2b pin, Part 3c review decisions (cc59ea5)
- TRDD-FG8GXGEF report dir verified, breaking maxPages change, worktree lifecycle (b349a7e)
- TRDD-FG8GXGEF Part 2b results and decisions (BM25 kept, score bands, no not-covered verdict) (69250c8)
- TRDD-FG8GXGEF Part 3c landed, live probe results, commits list (d83bba4)
- TRDD-FG8GXGEF Part 3d spec (docs for the new search contract) (fb3a863)
- **cc-docs:** Describe the new search contract: report file, score bands, maxPages 1-10 (TRDD-FG8GXGEF part 3d) (bf2df64)
- Add TRDD-3BEL6H8T — upgrade the CPV publish canon (5.22.0 to latest), deferred after 4.0.0 (9f34827)
- TRDD-FG8GXGEF amend the Part 3c spec to the landed contract (0231fb3)
- TRDD-FG8GXGEF Parts 3d-3f landed, release next (ca946c6)
- Add TRDD-HXFYU1PA (tighten dispatch test); TRDD-FG8GXGEF correct the tsc-clean claims (8d38fcb)

### Features

- **cc-docs:** Docs corpus from llms.txt + llms-full.txt headings, and a BM25 page ranker (TRDD-FG8GXGEF part 1) (541b745)
- **cc-docs:** Section bodies in the docs corpus and section-level BM25 (TRDD-FG8GXGEF part 1b) (8b24751)
- **jev:** Cc-docs-page-headings match statement (TRDD-FG8GXGEF part 2) (afcfc66)
- **cc-docs:** Recall module, union of Jev heading pages and BM25 sections (TRDD-FG8GXGEF part 3a) (b24431c)
- **BREAKING** **cc-docs:** Search_claude_code_docs answers from recall + report file (TRDD-FG8GXGEF part 3c) (9c6f62a)

### Refactor

- **cc-docs:** Remove the dead pass-2 scorer left by the recall redesign (TRDD-FG8GXGEF part 3e) (1dd713e)

### Styling

- **cc-docs:** Drop a duplicated WHY comment in live-index (found by an adjacent-duplicate scan) (2c25aaa)

### Testing

- The $<digit> guard accepts the documented \$ escape and cites the docs (5c3b33f)

### Build

- Rebuild the server bundle for the recall search (TRDD-FG8GXGEF) (11d68f3)
- Rebuild the server bundle after the live-index comment fix (9b90a21)
## [3.0.0] — 2026-11-28

### Bug Fixes

- Remove every validation suppression added for 2.2.0; fix the report content instead (TRDD-IFC20FZB) (1e70c3b)
- **cc-docs:** Spell license and badge words the way CI's cspell accepts (TRDD-JCCVRHSP) (5fc1232)
- **cc-docs:** Extended search answers an input error until step (c) lands (TRDD-JCCVRHSP) (d9ef81f)
- **skills:** Keep the ipados and swift descriptions under 200 tokens (TRDD-QH6LE3C3) (ccb08a9)

### Documentation

- Archive TRDD-MK1FVPR7 (published) and TRDD-BQLZAZHS (superseded by it) (b841301)
- Add TRDD-IFC20FZB — adopt CPV 5.29.0, drop the 2.2.0 local workarounds (714ce8c)
- TRDD-IFC20FZB blocked on CPV #290 after removing the local suppressions (530aab8)
- TRDD-JCCVRHSP increment 2 landed in b32456e; increment 3 next (1ec8a3f)
- TRDD-JCCVRHSP increment 3 measurement (extended windows, payload, cost) (56b074f)
- TRDD-JCCVRHSP increment 3 paid measurement, design A chosen (221e813)
- TRDD-JCCVRHSP mark design A provisional; scoring-only timing (9011952)
- TRDD-JCCVRHSP record the cspell fix 5fc1232 (cd74122)
- TRDD-IFC20FZB CPV 5.29.0 adopted in 8854b8b; blocked on #290 only (7202308)
- TRDD-JCCVRHSP design A confirmed (cold end-to-end, paraphrases); network risk noted (76d5500)
- TRDD-JCCVRHSP window-level recall at 12 KB and 4 KB row caps (418ac02)
- TRDD-JCCVRHSP 6 KB row cap passes the build gate; revision 3 decisions (ac9a5f2)
- TRDD-JCCVRHSP increment 3 spec (extended search) (a68a4f2)
- TRDD-JCCVRHSP step (a) landed in e486315; review notes (d05b10f)
- TRDD-JCCVRHSP step (b) landed in 691f7ed (00b2ba4)
- TRDD-JCCVRHSP step (b) review fixes recorded; step (c) next (acedfa1)
- TRDD-JCCVRHSP step (c) landed in 4da55a3; step (d) next (b0213d3)
- TRDD-JCCVRHSP step (c) review notes; step (d) is a release blocker (16e86a9)
- TRDD-JCCVRHSP increment 3 complete (1a6a500); card to testing (0575710)
- **cc-docs:** Mark the extended search cost ceiling as an unmeasured estimate (TRDD-JCCVRHSP) (31a3a89)
- TRDD-JCCVRHSP correct two invented times; ceiling marked as estimate (3a6eec1)
- Add TRDD-91Q7YALF — bounded retry on connect errors for extended fetches (359e9aa)
- Complete TRDD-IFC20FZB — CPV v5.32.0 adopted, strict clean (da72ff8)
- Add TRDD-QH6LE3C3 (adm- skill prefix) and TRDD-XXLNVW46 (adm-the-skills-menu) (3879779)
- **skills:** Adm-cc-docs-search names four Claude Code tools, not three (TRDD-QH6LE3C3) (88f4b33)
- TRDD-QH6LE3C3 and TRDD-XXLNVW46 to testing; commits and acceptance recorded (63fc482)

### Features

- **cc-docs:** Extended changelog source, badges and paging on get_claude_code_changelog (TRDD-JCCVRHSP inc 2) (b32456e)
- **cc-docs:** Item windows for the extended changelog (TRDD-JCCVRHSP inc 3 step a) (e486315)
- **cc-docs:** Extended search request, scope and scored pool (TRDD-JCCVRHSP inc 3 step b) (691f7ed)
- **cc-docs:** Assemble the extended search response (TRDD-JCCVRHSP inc 3 step c) (4da55a3)
- **cc-docs:** Document and advertise extended changelog search (TRDD-JCCVRHSP inc 3 step d) (1a6a500)
- **skills:** Add adm-the-skills-menu, the catalog of all 12 skills (TRDD-XXLNVW46) (8516d2f)

### Miscellaneous Tasks

- **publish:** Adopt CPV 5.29.0 and its canon G2f selection (TRDD-IFC20FZB) (8854b8b)

### Refactor

- **BREAKING** **skills:** Prefix every skill with adm- (TRDD-QH6LE3C3) (8bee7ee)

### Testing

- **apple-sdk:** Pin macOS codename slug parsing after the prefix rewrite (TRDD-MK1FVPR7) (3ed8415)

### Build

- Pin CPV v5.32.0 in publish.py and both workflows (TRDD-IFC20FZB) (943c2ab)
## [2.2.0] — 2026-11-28

### Bug Fixes

- **ci:** Make the next publish cycle pass (CPV audit 2026-10-01) (98cfa42)
- Apple-docs Jev selection keeps the direct #1; skill query guidance (560fe5b)
- Relevance route review fixes (deadline, filters, abort, dedup) (6390896)
- Reference order, framework platform compatibility, symbol dedupe (TRDD-8LL4DKX5) (a22c933)
- Cap framework platform sampling, drop only image references (95f0108)
- Drop url-less asset references of every asset type (TRDD-VM6HX22Q) (7e17e81)
- Tutorial URLs fetched the wrong JSON; label download archives (TRDD-VM6HX22Q) (8a98231)
- Trailing slash before a fragment or query broke the JSON URL (f9b9794)
- Make scripts/publish.py executable (9703c4e)
- TRDD-WXJTXCAY — the fixture must exercise a POSITIVE cross-H2 index comparison (ef019c5)
- TRDD-WXJTXCAY — the cross-H2 case must be falsifiable, not merely present (cf188f7)
- TRDD-WXJTXCAY — the fixture must separate the rule from every wrong one (cf48060)
- TRDD-WXJTXCAY — restore the blank line the fixture insertion dropped (616f2e3)
- TRDD-WXJTXCAY — the fixture shape, chosen by exhaustive search, not by iteration (80bb4e2)
- TRDD-WXJTXCAY — the landed work order had three defects the review found (aae5737)
- TRDD-WXJTXCAY — the note landed where it interrupted the flow it was to clarify (dc6f33b)
- TRDD-WXJTXCAY — name the note, do not point at its geometry (435c475)
- TRDD-WXJTXCAY — the pointed-to name must BE the name (e8988c0)
- TRDD-WXJTXCAY — "that rule", not "the rule itself" (0ba030a)
- **tests:** Type the wwdc data-source mocks so the test typecheck can see them (TRDD-A3YGP6I1) (f38ce47)
- Correct five measured claims the adversarial review found wrong (TRDD-A3YGP6I1, TRDD-8LL4DKX5, TRDD-WXJTXCAY) (d3e2adf)
- Lead the scan script's usage with tsx, and drop the misleading "not diverged" phrasing (TRDD-8LL4DKX5) (c6a78bb)
- State the release-gap counts as COMMANDS, not as figures that age (TRDD-8LL4DKX5) (b2aa49b)
- **tests:** Type-check the test files — 216 errors to 0 (TRDD-A3YGP6I1) (1ccdf92)
- **ci:** Report BOTH typecheck failures in one run (TRDD-A3YGP6I1) (ace1f67)
- **ci:** Stop the typecheck gate from losing a broken tree's diagnostics (TRDD-A3YGP6I1) (1815dc9)
- **ci:** Preserve diagnostics on tsc invocation errors (TRDD-A3YGP6I1) (6badd43)
- **cc-docs:** Apply the 5b review findings to the section splitter (TRDD-WXJTXCAY) (3b703de)
- **cc-docs:** Correct the unclosedFences comment and pin it with a test (TRDD-WXJTXCAY) (ca3988f)
- **cc-docs:** Scope page-fetch coalescing to one call (TRDD-WXJTXCAY) (271fae7)
- **cc-docs:** What's New rejection message no longer names the changelog (TRDD-WXJTXCAY) (5ca7fb5)
- **cc-docs:** 7c review fixes - whitespace test proves survival, stale id-format note, slug example (TRDD-WXJTXCAY) (ed1e5be)
- **cc-docs:** 8a review guards - row cap, score alignment, batch id, boundary test (TRDD-WXJTXCAY) (527603c)
- **cc-docs:** 9b review fixes for the query preflight (TRDD-WXJTXCAY) (110eb28)
- **cc-docs:** 9b second-review nits for the query preflight (TRDD-WXJTXCAY) (769008e)
- **cc-docs:** Show the selected windows of an over-budget section (TRDD-9A2NB0UF) (6e7d8b3)
- **cc-docs:** A docs-host redirect loop is an error, not an empty page (TRDD-224NHLVB F3) (41748d6)
- **cc-docs:** Document lead-only and bare-slug reads; reject blank queries (TRDD-224NHLVB F6 F7b) (c94efa3)
- **cc-docs:** Widget stripper reads code fences by the section parser's rules (TRDD-224NHLVB F4) (aa60ea5)
- **cc-docs:** Bound docs body reads by a running byte count (TRDD-224NHLVB F7a) (c39797f)
- **deps:** Update the 7 packages with known vulnerabilities in pnpm-lock.yaml (TRDD-BQLZAZHS) (89e1505)
- **reports:** Restore quoted text that 70f55d1 rewrote, fence it instead (TRDD-BQLZAZHS increment 3) (a4935c4)
- **reports:** Restore two wrapped-prose plus signs and four quoted $ prompts (TRDD-BQLZAZHS increment 3) (211d1d8)
- **cc-docs:** Harden the changelog cache per the 9b5b809 review (TRDD-WVPL9C17 increment 4) (7dae0ac)
- **skills:** Namespace /cc-changelog, accept common argument forms, guard its tool names (TRDD-WVPL9C17 increment 5) (7768899)
- **cc-docs:** Tell agents that maxPages up to 5 always fits (TRDD-224NHLVB F1); block WXJTXCAY on WVPL9C17 (e58dc00)
- **cc-docs:** Fail fast on unrecognised changelog version lines; skip fenced code (TRDD-7A2WHAHV) (acb8f4d)
- **apple-sdk:** Apply the increment-1 review fixes (TRDD-U2RD1RG6) (e6f6010)
- **cc-docs:** Apply the review fixes to the changelog version guard (TRDD-7A2WHAHV) (0c2a452)
- **jev:** Cancel in-flight Jev requests when the caller aborts (TRDD-3MEZ7S9S) (ffb3277)
- **typecheck:** Reject an empty --tsconfig / --tsconfig-test value (TRDD-L2VCKBUH) (50188d0)
- **jev:** Clear abort timers, wrap non-Error abort reasons; test the bounded reader; complete TRDD-3MEZ7S9S (67e467a)
- **apple-sdk:** Apply the increment-2 review fixes after a 351-page scan (TRDD-U2RD1RG6) (df43527)
- Reject a whitespace-only --tsconfig value; word caller cancels plainly (TRDD-L2VCKBUH, TRDD-3MEZ7S9S) (2fc2902)
- **apple-sdk:** Ordered kind entries, structural H2/H3 rule, prerelease kinds, resolved URLs (TRDD-U2RD1RG6) (5abb19e)
- **apple-sdk:** Per-page assembly, revised prerelease labels, review fixes (TRDD-U2RD1RG6) (f3e22c8)
- **skills:** Apply the review fixes to the nine Apple SDK changelog skills (TRDD-U2RD1RG6) (00352d9)
- **apple-sdk:** Prerelease labels from title and first Overview paragraph only; list a too-large single page (TRDD-U2RD1RG6) (b27f9f5)
- **skills:** Valid frontmatter for apple-swift-sdk-changelog; complete TRDD-U2RD1RG6 (10da8bc)
- **skills:** End every changelog SKILL.md with a newline (TRDD-BQLZAZHS) (f4da720)
- **apple-sdk:** Rewrite two slug/beta regexes without a nested quantified group (TRDD-MK1FVPR7) (5a755ad)
- **deps:** Bump transitive hono 4.13.11 -> 4.13.20 and @hono/node-server 2.1.3 -> 2.1.11 (TRDD-MK1FVPR7) (bf8e61a)
- **publish:** G2f shellchecks only shipped scripts, not gitignored scratch (TRDD-MK1FVPR7) (130e3a1)

### Documentation

- Close TRDD-4P6OWTBS after the v2.1.2 release; park TRDD-GZECHF9J (4305af3)
- Add TRDD-8LL4DKX5 — search quality via the relevance route (40d1ceb)
- Correct TRDD-8LL4DKX5 STATE — #104 cause and inferred authorization (163c6c6)
- Bump TRDD-8LL4DKX5 updated after the STATE correction (e453b9d)
- Ranking route, relevance default, maxResults 1-20 (TRDD-8LL4DKX5) (1c6443e)
- Per-route no-strong-match wording, relevance-only pin, latency (TRDD-8LL4DKX5) (2b4ef03)
- TRDD-8LL4DKX5 NEXT lists every open pre-release item with an owner step (c66e2ef)
- TRDD-8LL4DKX5 commits list and NEXT after the a22c933 review (03e8ea0)
- Add TRDD-VM6HX22Q (tool bug fixes, complete) and TRDD-A3YGP6I1 (test typecheck, blocked) (ab9832c)
- TRDD-A3YGP6I1 — the draft tsconfig.test.json moved to docs_dev (c950764)
- Cold first-call latency per tool, WWDC no-strong-match wording (TRDD-8LL4DKX5) (dddd938)
- Add a Contents section to the skill examples reference (6c71139)
- Name the examples reference sections in SKILL.md (7853c14)
- Add TRDD-WXJTXCAY for cc-docs search (d6c2d28)
- TRDD-WXJTXCAY STATE — increment 1 landed (0e6b4a4), next tool registration (27b35e9)
- TRDD-WXJTXCAY STATE — increment 2 landed (a385f6e), next Jev pass 1 (0d302e8)
- TRDD-WXJTXCAY STATE — increment 3 landed (812d94c, verified), next selected-page fetching (9a5a9cd)
- TRDD-WXJTXCAY column todo -> dev (implementation in progress, increments 1-3 landed) (619cbe3)
- TRDD-WXJTXCAY STATE — review adjudication recorded (test-first corroborated, Apple-neutrality additive) (6b9474b)
- TRDD-WXJTXCAY STATE — increment 4 landed (69651da), next end-to-end orchestration quality (c96c7fb)
- TRDD-WXJTXCAY STATE — increment-4 review adjudication recorded (b94515d)
- TRDD-WXJTXCAY STATE — correct adjudication record (verification ran post-commit b94515d, passed) (5a8be9f)
- TRDD-WXJTXCAY — reference local evidence file (docs_dev gitignored), record ACK contingency (d8ba727)
- TRDD-WXJTXCAY — extend ACK contingency with stall branch (status-ping then re-dispatch) (5db2669)
- TRDD-WXJTXCAY STATE — increment-5 worker stall recorded, verification BLOCKED (4ae1fdc)
- TRDD-WXJTXCAY STATE — re-baseline increment 5, record the section-machinery gap (d05626b)
- TRDD-WXJTXCAY STATE — adjudicate the re-baselining review (M1 accepted, claim corrected) (337470c)
- TRDD-WXJTXCAY STATE — adjudicate the second review (M1/M2/M3 accepted and fixed) (79fe7c9)
- TRDD-WXJTXCAY STATE — adjudicate the third review (T14 reframed, budgets separated) (8d18f5f)
- TRDD-WXJTXCAY — resolve T14 against the card's own requirement, split the card (4ab72b7)
- TRDD-WXJTXCAY — settle T14 with a live-corpus measurement, add the operative rules (f07e946)
- TRDD-WXJTXCAY — retract the flawed depth measurement, T14 becomes T14a/T14b (40a88ae)
- TRDD-WXJTXCAY — close the adjudication, apply the seventh review, proceed to inc 5 (0b1da52)
- TRDD-WXJTXCAY — confirm the measurement with the shipped parser, close review 8 (5250549)
- TRDD-WXJTXCAY — record the placement-count distribution the reconciliation rests on (06086ca)
- TRDD-WXJTXCAY — close the population question, tighten the re-check trigger (a3e7771)
- TRDD-WXJTXCAY — close the population question in CANONICAL space (6798fe3)
- TRDD-WXJTXCAY — label the claims to their instruments, fix the T14a heading (ddd7c97)
- TRDD-WXJTXCAY — remove the redundancy the label pass introduced (564b98b)
- TRDD-WXJTXCAY — delete the redundant duplicate, condition the trigger (6320dfb)
- TRDD-WXJTXCAY — restore the lost mechanism, use a same-scale example (622867b)
- TRDD-WXJTXCAY — anchor the mechanism, describe the example as it is (b9ece98)
- TRDD-WXJTXCAY — restore the trigger clause's subject (c434fc9)
- TRDD-WXJTXCAY — record the two T14b decisions inc 5 must make (c027afd)
- TRDD-WXJTXCAY — fix the recorded tie-break fallback and the stale OPEN framing (28bb570)
- TRDD-WXJTXCAY — make the invariant a real partition, union the guards (3f410f1)
- TRDD-WXJTXCAY — close the implementation contract of the two decisions (95125ec)
- TRDD-WXJTXCAY — restate the trigger, close the last three micro-gaps (0fd646e)
- TRDD-WXJTXCAY — remove the permissive counter form, mark the clause inert (6b0b8da)
- TRDD-WXJTXCAY — mark the old counters as superseded, drop the duplication (efa96e3)
- TRDD-WXJTXCAY — kill the stale three-bucket claim, restore the counter's fate (ffc37e6)
- TRDD-WXJTXCAY — name the pronoun's subject, drop the "natural-looking" residue (54735bf)
- TRDD-WXJTXCAY — record the decision record as CLOSED on the card (3901769)
- TRDD-WXJTXCAY — fix the card's stale three-bucket phrase, add the cross-H2 rule (a07a996)
- TRDD-WXJTXCAY — widen the figure warning, make the work order durable (c0b2aa0)
- TRDD-WXJTXCAY — fix a wrong distribution, a false clause, and the work order's home (6d12969)
- TRDD-WXJTXCAY — drop the work order's old path (the git mv was undone) (961c741)
- TRDD-WXJTXCAY — sweep the figures the distribution correction left behind (77342af)
- TRDD-WXJTXCAY — sweep the 239 by its NOUN, not by its string (d8a8328)
- TRDD-WXJTXCAY — fix the percentage and what the parser actually discards (eed6ee1)
- TRDD-WXJTXCAY — the last four wording items, then the record is closed (6cbdcdb)
- TRDD-WXJTXCAY — put the reason clause next to what it explains (1f9a942)
- TRDD-WXJTXCAY — record what the figure audit found on the card (0f3b766)
- TRDD-WXJTXCAY — the recap names each bucket, and the non-figure defects (68598e2)
- TRDD-WXJTXCAY — name the fourth 36-bucket, the two missed defects, the FORMER figures (bf03c9b)
- TRDD-WXJTXCAY — scope the enumeration, label the 275, and freeze the recap (ede9f45)
- TRDD-WXJTXCAY — the scoping clause named one counter-example for both (0461973)
- TRDD-WXJTXCAY — name the buckets, name the frozen set, close the record (1de29f5)
- TRDD-WXJTXCAY — the work order's tool limit was false, and it cost five hours (525dee1)
- TRDD-WXJTXCAY — the work order must be executable, and its scope must be satisfiable (2ebee11)
- TRDD-WXJTXCAY — the fixture needed the cross-H2 case the work order demands (e07d43d)
- TRDD-WXJTXCAY — the work order must carry the tables the worker needs (3d0265e)
- TRDD-WXJTXCAY — the work order must be checkable, and must not contradict the spec (136fccd)
- TRDD-WXJTXCAY — the work order must stay scannable, not just correct (ebb6656)
- TRDD-WXJTXCAY — one definition, one way of pointing at it (9fad2eb)
- TRDD-WXJTXCAY — record inc 5 slice 1 landed; add trap T18 (TRDD-WXJTXCAY) (c3f4083)
- TRDD-WXJTXCAY — correct the spec's stale "index parsing still owed" baseline (TRDD-WXJTXCAY) (5ced391)
- TRDD-WXJTXCAY — narrow the baseline scope, record the fixture constraint (TRDD-WXJTXCAY) (ef0aad8)
- TRDD-WXJTXCAY — operative rule 6 still described the pre-inc-5 parser (TRDD-WXJTXCAY) (f83be00)
- TRDD-WXJTXCAY — mark the superseded tie-break draft; state the across-H2 comparison (TRDD-WXJTXCAY) (a6d6292)
- TRDD-WXJTXCAY — the inc 5 slice 2 work order (section tree, stable sectionIds) (1328916)
- TRDD-WXJTXCAY — amend the inc 5 slice 2 order; record the skill's fresh-index rule (TRDD-WXJTXCAY) (4de8710)
- TRDD-WXJTXCAY — the sectionId format is DECIDED and FIXED (TRDD-WXJTXCAY) (9501703)
- **TRDD-WXJTXCAY:** Fix the sectionId page-part collision and record the document-order deviation (bfe21b4)
- **TRDD-WXJTXCAY:** Fix the sectionId format's three blockers (ordinal alias, empty-path unit, corpus-root trade) (44ee92b)
- **TRDD-WXJTXCAY:** Close the review's remaining gaps in the sectionId format (bf87aa5)
- **TRDD-WXJTXCAY:** Name the ordinal's scope in all three records, with its example (3cc367d)
- **TRDD-WXJTXCAY:** Define the example's page part and record the definition's four copies (eb28c4d)
- **TRDD-WXJTXCAY:** Name the definition's authoring home and state the copies as a set (c57a324)
- **TRDD-WXJTXCAY:** Name the copies by path and make the search for them bounded (197e93b)
- **TRDD-WXJTXCAY:** Fix the copies-count error and close the linkage's two gaps (dd0e898)
- **TRDD-WXJTXCAY:** Match the two pointers and define what counts as a copy (ef9d732)
- **TRDD-WXJTXCAY:** Put the copy criterion before the carve-out and name its hardest case (6a75739)
- **TRDD-WXJTXCAY:** Make the enumeration govern what a copy is, and drop the copies' paraphrase (f857b96)
- **TRDD-WXJTXCAY:** Close the last three gaps in the copy-criterion apparatus (447f948)
- **TRDD-WXJTXCAY:** Give the copies' filter both halves, and name the test's middle case (fcc0fa4)
- **TRDD-WXJTXCAY:** Put the middle case on the test's own criterion (3c23f83)
- **TRDD-WXJTXCAY:** Put the negative example on the subject criterion, and complete the enumeration (16bf75d)
- **TRDD-WXJTXCAY:** Make the framing irrelevant, and move the enumeration's caveat (fadf84e)
- **TRDD-WXJTXCAY:** State the copy rule once, and scope the completeness claim (243863b)
- **TRDD-WXJTXCAY:** Record the step-3 landing, the gates and the remaining work (2e2a304)
- **TRDD-WXJTXCAY:** Give the three remaining parts of inc 5 a slot each, and fix a duplicated qualifier (8da95d8)
- **TRDD-WXJTXCAY:** Sweep the stale "unscheduled" claims, and order inc 5's parts against (6) (f77ee1e)
- **TRDD-WXJTXCAY:** Narrow the increment ordering, and make (5a)'s missing work order explicit (TRDD-WXJTXCAY) (4761059)
- **TRDD-WXJTXCAY:** State the (6) sectionId hazard the ordering defers, and name the copies (5a) must keep in step (TRDD-WXJTXCAY) (6a09f42)
- **TRDD-WXJTXCAY:** Correct the (6) hazard to the reachable invalidation, and fix the wording the last commit left loose (TRDD-WXJTXCAY) (fa5177a)
- **TRDD-WXJTXCAY:** Mark the aliasing invalidation as derived, not measured (TRDD-WXJTXCAY) (3dc8314)
- **TRDD-A3YGP6I1:** Unblock the test-typecheck card — root cause established, blocker premise stale (TRDD-A3YGP6I1) (0621ffa)
- **TRDD-8LL4DKX5:** Re-audit the stale NEXT list against the current tree (TRDD-8LL4DKX5) (3aad6fc)
- **TRDD-WXJTXCAY:** Record the re-grounded retraction decision (Plan A vs Plan B) (TRDD-WXJTXCAY) (0428d67)
- **TRDD-A3YGP6I1:** Record the measured root cause, the third fix form, and the CI wiring decision (TRDD-A3YGP6I1) (d6df48a)
- **TRDD-A3YGP6I1:** Correct four claims the review found wrong, and adjudicate its 12 findings (TRDD-A3YGP6I1) (d9dddbb)
- **TRDD-A3YGP6I1:** Retract the "same object" claim, fix the wrong citation, and cost the alternative (TRDD-A3YGP6I1) (1422be7)
- **TRDD-A3YGP6I1:** Apply the third review's findings, each adjudicated by measurement (TRDD-A3YGP6I1) (4a2b929)
- **TRDD-A3YGP6I1:** Remove a stale "remaining work" claim the reviews did not catch (TRDD-A3YGP6I1) (17a246d)
- **TRDD-A3YGP6I1:** Adjudicate the fourth review; correct the executable-bit claim (TRDD-A3YGP6I1) (9f0b998)
- **TRDD-WXJTXCAY:** Correct the re-baseline finding — the sectionId derivation now exists (TRDD-WXJTXCAY) (1f795fb)
- **TRDD-WXJTXCAY:** Fix the inc5a work order's C1 path typo and C4 status (TRDD-WXJTXCAY) (775f679)
- Add TRDD-PJOD8HQR — queue the typecheck-gate leading-dash config path fix (TRDD-PJOD8HQR) (dd4ccb7)
- **TRDD-PJOD8HQR:** Park the card in backburner and mark its intent a hypothesis (TRDD-PJOD8HQR) (af18097)
- **TRDD-WXJTXCAY:** Re-scope (5b) to block atomicity per user decision 3 (TRDD-WXJTXCAY) (9ba2902)
- **TRDD-WXJTXCAY:** Correct the (5b) re-scope and carry it to every copy (TRDD-WXJTXCAY) (583bd9b)
- **TRDD-WXJTXCAY:** Add the (5b) work order; label the kept scope as interpretation (TRDD-WXJTXCAY) (a13d9f4)
- **TRDD-WXJTXCAY:** Amend the (5b) work order per its review and measurement (TRDD-WXJTXCAY) (4188309)
- **TRDD-WXJTXCAY:** Resolve the final review blockers in the (5b) work order (TRDD-WXJTXCAY) (aa63e4a)
- **TRDD-WXJTXCAY:** Close (5b), point the card at (5c), tighten two 5b tests (TRDD-WXJTXCAY) (14e8ecf)
- **TRDD-WXJTXCAY:** Record (5c) as landed, point the card at inc 6 (TRDD-WXJTXCAY) (4aee69c)
- **TRDD-WXJTXCAY:** Mark stale (5b)/(5c) status text on the card as history (TRDD-WXJTXCAY) (9cf105d)
- **TRDD-WXJTXCAY:** Record increment 6 as landed, point the card at inc 7 (TRDD-WXJTXCAY) (2b8987d)
- **TRDD-WXJTXCAY:** Increment 7 work order, table-split decision, new obligations (TRDD-WXJTXCAY) (e9b6598)
- **cc-docs:** Fix the garbled FenceState comment, scope the regex-flag claim (TRDD-WXJTXCAY) (c9a5d6c)
- **TRDD-WXJTXCAY:** Close the table-edge gap in the 7b spec, mark 7a landed (TRDD-WXJTXCAY) (3faba5c)
- **TRDD-WXJTXCAY:** Record the two 7b level-1 clarifications in the work order (TRDD-WXJTXCAY) (de882b4)
- **TRDD-WXJTXCAY:** 7b list-item rules: one block per item, nested tables split by rows (TRDD-WXJTXCAY) (a169897)
- **TRDD-WXJTXCAY:** 7b lazy continuation stops at block openers; failure rule names both exceptions (TRDD-WXJTXCAY) (d447495)
- **TRDD-WXJTXCAY:** 7b list membership checks indentation first, tables look ahead, generic failure rule (TRDD-WXJTXCAY) (8ec7744)
- **TRDD-WXJTXCAY:** Record 7b landed in feb5557, next is 7c; ATX test bullet names mutation M3 (TRDD-WXJTXCAY) (4600ac0)
- **TRDD-WXJTXCAY:** STATE leads with 7b landed, obligation l moves to INC-7-DECISIONS (TRDD-WXJTXCAY) (d68a4c9)
- **TRDD-WXJTXCAY:** 7c plan in work order section 7; user keeps the changelog searchable (TRDD-WXJTXCAY) (df215e2)
- **TRDD-WXJTXCAY:** 7c plan review fixes - intro body rule, page counts, gap case (TRDD-WXJTXCAY) (727d0f6)
- Add TRDD-WVPL9C17 - changelog search by version blocks (TRDD-WVPL9C17, TRDD-WXJTXCAY) (da5b7a3)
- **TRDD-WVPL9C17:** Changelog design E1-E7 + review amendments R1-R7; 7c recorded landed (TRDD-WVPL9C17, TRDD-WXJTXCAY) (2b5713a)
- **TRDD-WXJTXCAY:** Increment 8 work order - pass 2 and assembly, D1-D11, slices 8a-8c (c704832)
- **TRDD-WXJTXCAY:** Inc 8 work order review round 1 - changelog slot, empty page, D6/D7 fixes (651accf)
- **TRDD-WXJTXCAY:** Inc 8 work order review round 2 - claude-tag is a redirect, parent link, derived budget (34f3a2c)
- **TRDD-WXJTXCAY:** Inc 8 work order review round 3 - budget test that can fail, final pool numbers (413e839)
- **TRDD-WXJTXCAY:** Record slice 8a landing in STATE (98374b4)
- **TRDD-WXJTXCAY:** Record slice 8b landing, NEXT is 8c (03519b4)
- **TRDD-WXJTXCAY:** Mark the increment-5 next step superseded, fix 8b wording (94756eb)
- **TRDD-WXJTXCAY:** Record increment 8 landed at a415721, NEXT is inc 9 (bf86b3f)
- **TRDD-WXJTXCAY:** Q2 is a recommendation, fix (l) evidence, detail 3MEZ7S9S (632ba22)
- **TRDD-WXJTXCAY:** Draft increment 9 work order (pre-review checkpoint) (a978b60)
- **TRDD-WXJTXCAY:** Apply review fixes to the increment 9 work order (727d738)
- **TRDD-WXJTXCAY:** Point the inc 9 work order at the moved concurrency constant (2ae37ab)
- **TRDD-WXJTXCAY:** Record slices 9a and 9b as landed (67fabe4)
- **TRDD-A3YGP6I1:** Move to human_review after re-verifying the gate (3bd174f)
- Add TRDD-EY76IXU3 — restore mock payload type precision in tests (d801449)
- **TRDD-WXJTXCAY:** Record the user's answers to Q2, Q8 and Q9 (8d078ea)
- **TRDD-WXJTXCAY:** Amend the selected-page failure requirement for Q8 (3e96f58)
- **TRDD-WXJTXCAY:** Record the increment 9 landing (9c, 9d, 9e) (f57e792)
- **TRDD-WXJTXCAY:** Close increment 9 in STATE, state the fixture margin (f1116e3)
- **TRDD-WXJTXCAY:** Narrow the bundle smoke-verified claim in STATE (a6f0195)
- **TRDD-WXJTXCAY:** Record the measured cc-docs search cost (10a) (c8a0d1e)
- **skills:** Add the cc-docs-search skill (TRDD-WXJTXCAY 10b) (99f2991)
- Add TRDD-SJW3ALXF, Jev selection on by default with provider auto-detection (f4036ef)
- Describe Jev on by default and the Claude Code docs tools (TRDD-SJW3ALXF, TRDD-WXJTXCAY 10c) (dcdab69)
- **TRDD-SJW3ALXF, TRDD-WXJTXCAY:** Record the Jev default decisions on the cards (30f8805)
- **TRDD-WXJTXCAY, TRDD-SJW3ALXF:** Close increment 10, move both cards to human_review (fcb15eb)
- Document get_claude_code_changelog and the refused changelog read (TRDD-WVPL9C17 inc 1) (8bf6e35)
- **TRDD-WVPL9C17:** Record directive 5 and increment 1, move to dev (576d42d)
- **TRDD-9A2NB0UF:** Record root cause and fix, move to human_review (ebcfedc)
- Add TRDD-224NHLVB, cc-docs code review findings F1 to F7 (e5390bc)
- Add TRDD-BQLZAZHS — unblock the 2.2.0 release under CPV 5.23.0 strict validation (dff1b49)
- Clear the design and skill findings of CPV 5.23.0 strict (TRDD-BQLZAZHS) (971bea9)
- Re-point line citations shifted by 971bea9 and update the card (TRDD-BQLZAZHS) (6905d34)
- Correct three details on the release card (TRDD-BQLZAZHS) (e081b23)
- Record the step-4 measurements on the release card (TRDD-BQLZAZHS) (e1db324)
- Record the ruff correction and the bandit answer on the release card (TRDD-BQLZAZHS) (d2cb8e3)
- Mark step 4 done and record the push consequence on the release card (TRDD-BQLZAZHS) (3e35705)
- Mark step 5 done on the release card (TRDD-BQLZAZHS) (1d51c0c)
- Record the publish.py tag analysis and the worktree audit on the release card (TRDD-BQLZAZHS) (4261815)
- Block the release card on CPV #271 and #272 after the user's decision (TRDD-BQLZAZHS) (51fb66c)
- Record the 2026-11-01 autonomy decisions on four cards (TRDD-BQLZAZHS, TRDD-8LL4DKX5, TRDD-WVPL9C17, TRDD-224NHLVB) (bff9f4a)
- Add TRDD-U2RD1RG6, Apple SDK changelog skills for every Apple platform (7b50bb6)
- Apply the bff9f4a review fixes and add the WVPL9C17 increment-4 work order (TRDD-BQLZAZHS, TRDD-224NHLVB, TRDD-WVPL9C17) (7a2338f)
- Resolve the 304 vs directive 3 conflict in the WVPL9C17 increment-4 work order (TRDD-WVPL9C17) (c4b161e)
- Record the 7a2338f review notes on three cards (TRDD-BQLZAZHS, TRDD-224NHLVB, TRDD-U2RD1RG6) (98725bc)
- Apply the round-2 review fixes to the WVPL9C17 increment-4 work order (TRDD-WVPL9C17) (7a16dfb)
- Record the 2026-11-01 reviews of A3YGP6I1, SJW3ALXF and 9A2NB0UF; complete SJW3ALXF (TRDD-SJW3ALXF, TRDD-A3YGP6I1, TRDD-9A2NB0UF, TRDD-BQLZAZHS) (dbd4a1a)
- Add the U2RD1RG6 work order for the Apple SDK changelog skills (TRDD-U2RD1RG6) (f297e68)
- Complete TRDD-A3YGP6I1; add the acceptance checklist to TRDD-9A2NB0UF (3 items open) (458f8fd)
- Revise the U2RD1RG6 work order per its review (TRDD-U2RD1RG6) (851138e)
- Refresh the TRDD-WVPL9C17 STATE block and implementation commits (c70f6fd)
- Complete TRDD-224NHLVB; record that c70f6fd also completed TRDD-9A2NB0UF (6dab1cf)
- Complete TRDD-WVPL9C17; unblock TRDD-WXJTXCAY back to human_review (fdac8b3)
- Complete TRDD-WXJTXCAY (cc-docs search from the live Claude Code docs) (b78c383)
- Cancel TRDD-PJOD8HQR as wontfix (84efc6a)
- Complete TRDD-7A2WHAHV (fail fast on unrecognised changelog version lines) (cc4cc6c)
- Complete TRDD-L2VCKBUH (reject empty --tsconfig values) (e063005)
- Add TRDD-4ZA7GM1I, llm-ext classify fallback when Jev selection fails (7b47570)
- TRDD-4ZA7GM1I exit codes are from a source comment; mark which were observed (a6b8952)
- TRDD-4ZA7GM1I records the llm-ext config choice and the tool-call timeout (888a319)
- TRDD-4ZA7GM1I unblocked; 14.3.0 measured, server deadline is the budget (adfba04)
- TRDD-BQLZAZHS add CPV #275 to blockers; record 5.23.2 status (2e25244)
- TRDD-BQLZAZHS measured strict counts; add CPV #274; list local blockers (c8f63d9)
- **reports:** Strip terminal color codes from 8 tracked reports (TRDD-BQLZAZHS) (5286199)
- TRDD-BQLZAZHS record local fixes and the archived-card decision (df1df7c)
- TRDD-BQLZAZHS block on the REGEX_DOS and design/archived CPV requests (7243189)
- **reports:** Drop a trailing space exposed by the escape strip (TRDD-BQLZAZHS) (5a123a7)
- TRDD-BQLZAZHS record the measured strict counts after local fixes (6909754)
- TRDD-BQLZAZHS name the commit that fixed the MD009 trailing space (7992cfe)
- TRDD-BQLZAZHS strict run confirms no local finding left; CPV status (18be415)
- **design:** Reword a prose label that CPV reads as an injected rule (TRDD-BQLZAZHS) (ba5a804)
- TRDD-BQLZAZHS record the pin and RC-164 decisions and CPV's answers (fcc2d45)
- Add TRDD-JCCVRHSP, extended Claude Code changelog source (Piebald-AI) (0bc7ebb)
- TRDD-JCCVRHSP record the design points from the proposal review (708cfbd)
- TRDD-JCCVRHSP increment 1 landed in 9c3c997; card to dev (58565fe)
- TRDD-JCCVRHSP move to dev (c0b9a4b)
- TRDD-JCCVRHSP quote the Piebald link form in a code span (66624ac)
- TRDD-JCCVRHSP live fetch check, paging decision, increment 2 notes (e82886a)
- Add TRDD-MK1FVPR7 — clear the CPV 5.28.0 strict blockers, publish 2.2.0 (f44c0c5)
- **reports:** Restate two quoted command records as prose; record 8 reviewed CPV verdicts (TRDD-MK1FVPR7) (54988e3)
- **reports:** Redact session message UUIDs; mark one reviewed trufflehog false positive (TRDD-MK1FVPR7) (5d3ae0f)
- TRDD-MK1FVPR7 record the landed fixes and the dry-run result (cecb5c9)

### Features

- **skill:** Rewrite apple-docs-search from live tool runs (b7005cf)
- Route switch and Jev plumbing for the wide-recall search (step 1) (0c27b07)
- Relevance route, wide recall + Jev (WWDC and Apple docs), step 2 (c24ac1d)
- Make relevance the default ranking route for both search tools (TRDD-8LL4DKX5) (9f574fa)
- **cc-docs:** Keep every placement path, pick the primary by a recorded order (TRDD-WXJTXCAY) (6e31549)
- **cc-docs:** Inc 5 slice 2 step 1 — the section tree's H2 leaf unit (TRDD-WXJTXCAY) (b574709)
- **cc-docs:** Inc 5 slice 2 step 2 — H3 units and the lead-only H2 (TRDD-WXJTXCAY) (a5ca530)
- **cc-docs:** Inc 5 slice 2 — the promotion rule and the byte-range convention (TRDD-WXJTXCAY) (1f0f00a)
- **cc-docs:** State the promotion rule's predicate, the range gap and the orphan (TRDD-WXJTXCAY) (7a0e3f7)
- **cc-docs:** Make the emptiness rule self-contained and the terminator length derived (TRDD-WXJTXCAY) (731f216)
- **cc-docs:** Inc 5 slice 2 — headings are recognised OUTSIDE fences only (TRDD-WXJTXCAY) (00d0070)
- **cc-docs:** Pin the fence rules' untested half, and record the fence limits (TRDD-WXJTXCAY) (c17f1dc)
- **cc-docs:** Make the fence rules' claim TRUE, and land the missing follow-up test (TRDD-WXJTXCAY) (522f7b9)
- **cc-docs:** Implement the sectionId derivation (TRDD-WXJTXCAY) (41cbe48)
- **cc-docs:** Keep HTML/MDX blocks atomic, recognise raw h2/h3 and anchors (TRDD-WXJTXCAY) (256dd5b)
- **cc-docs:** Recognise fences at any indentation per MDX (TRDD-WXJTXCAY) (df50575)
- **cc-docs:** Direct read by exact sectionId with live-index membership (TRDD-WXJTXCAY) (26517c3)
- **cc-docs:** 7b scoring windows split one section unit at element edges (TRDD-WXJTXCAY) (feb5557)
- **cc-docs:** 7c page intro unit, id = bare page slug (TRDD-WXJTXCAY) (5adda11)
- **cc-docs:** 8a Jev pass 2 scores every section window (TRDD-WXJTXCAY) (546c5bd)
- **cc-docs:** 8b structural parent link for section units (TRDD-WXJTXCAY) (9969657)
- **cc-docs:** 8b search response assembly (TRDD-WXJTXCAY) (b8797c4)
- **cc-docs:** 8c wire pass 2 and assembly into search (TRDD-WXJTXCAY) (a415721)
- **cc-docs:** 9a make the search tool contract text true (TRDD-WXJTXCAY) (a77a14b)
- **cc-docs:** 9b reject an over-long query before any request (TRDD-WXJTXCAY) (4e7a704)
- **cc-docs:** 9d cap maxPages and maxResults at 20 (TRDD-WXJTXCAY) (8fd5e42)
- **cc-docs:** 9c report a page that redirects off-host as moved (TRDD-WXJTXCAY) (965e0d4)
- **cc-docs:** 9e cap the search query at 2,000 encoded characters (TRDD-WXJTXCAY) (09fcd08)
- **jev:** Jev selection on by default with provider auto-detection (TRDD-SJW3ALXF) (7f12c1f)
- **cc-docs:** Get_claude_code_changelog returns only the requested versions (TRDD-WVPL9C17 inc 1) (f29137e)
- **cc-docs:** Search_claude_code_changelog, Jev selection over version blocks (TRDD-WVPL9C17 increment 2b) (ef126a2)
- **cc-docs:** Docs-search changelog pointer names the version search (TRDD-WVPL9C17 increment 2d) (b760e1d)
- **cc-docs:** Partial X.Y version bounds in both changelog tools (TRDD-WVPL9C17 increment 2c) (fdb189b)
- **cc-docs:** FromDate/toDate filter in both changelog tools (TRDD-WVPL9C17 increment 3a) (b69775c)
- **cc-docs:** Tag and category bullet filters in both changelog tools (TRDD-WVPL9C17 increment 3b) (6cd83eb)
- **cc-docs:** Per-version changelog cache with a conditional fetch (TRDD-WVPL9C17 increment 4) (9b5b809)
- **skills:** Add the /cc-changelog companion skill (TRDD-WVPL9C17 increment 5) (76df9b9)
- **apple-sdk:** Release-notes fetcher and version index (TRDD-U2RD1RG6 increment 1) (0d7085e)
- **apple-sdk:** Release-notes page parser and inline renderer (TRDD-U2RD1RG6 increment 2) (bdbccea)
- **apple-sdk:** Wire the get_apple_sdk_changelog tool (TRDD-U2RD1RG6 increment 3) (acb1fdb)
- **skills:** Nine Apple SDK changelog skills over get_apple_sdk_changelog (TRDD-U2RD1RG6 increment 4) (4e0e93b)
- **cc-docs:** Source module for the extended Claude Code changelog (TRDD-JCCVRHSP inc 1) (9c3c997)

### Miscellaneous Tasks

- **janitor:** Make the trashcan's .gitignore negations live, so its recovery markers are tracked (7ea0680)
- Track reports/, private reports go to reports_dev (sanitized with sanitize-reports) (e69f7d5)
- **cspell:** Clear the 93 unknown words of the CI pre-flight spelling gate (TRDD-BQLZAZHS) (b29da66)
- **reports:** Keep reports/workers tracked and clear its markdown lint (TRDD-BQLZAZHS increment 3) (70f55d1)
- Pin the CPV validator to v5.28.0 (TRDD-MK1FVPR7) (c2dbb23)
- **lint:** Skip MD056 only for the immutable design/archived/ folder (TRDD-MK1FVPR7) (ec1a622)
- **publish:** Adopt the CPV 5.28.0 bandit canon — .bandit.yml and the _exe() helper (TRDD-MK1FVPR7) (3ccb105)
- **cspell:** Accept 12 domain words found by the CPV CI pre-flight (TRDD-MK1FVPR7) (e5e74a4)
- **hooks:** Take the CPV 5.28.0 canonical pre-push hook, shfmt-formatted (TRDD-MK1FVPR7) (91ed439)

### Refactor

- **cc-docs:** Move Markdown block recognition into markdown-blocks.ts (TRDD-WXJTXCAY) (afaaece)
- **cc-docs:** Move the page-fetch concurrency constant to constants (TRDD-WXJTXCAY) (0dd00af)
- **cc-docs:** Extract scoreJevPool from pass 2 (TRDD-WVPL9C17 increment 2a) (c4fed69)
- Share one bounded body reader between cc-docs and apple-sdk (TRDD-U2RD1RG6) (d95a99e)

### Testing

- **cc-docs:** 8b exact MIX cost and survivor-cap invariant (TRDD-WXJTXCAY) (18b45ba)
- **cc-docs:** 9c review follow-ups for moved pages (TRDD-WXJTXCAY) (1830459)
- **cc-docs:** Read the archived TRDD-WXJTXCAY card in the section-id copy test (7944483)

### Build

- **tests:** Add tsconfig.test.json so the test files can be type-checked (TRDD-A3YGP6I1) (d4ce374)
- **scripts:** Track the corpus fence scan — the re-derivation instrument for the retraction (TRDD-WXJTXCAY) (d2d235a)
- **ci:** Type-check the test files in CI (TRDD-A3YGP6I1) (c71ad09)
- **publish:** Pin the remote CPV validator to v5.23.0 (3a447bb)
- Regenerate the server bundle from the committed tree (8417623)
- Regenerate the server bundle after 2fc2902 (978b3a9)
## [2.1.2] — 2026-10-01

### Bug Fixes

- Install node dependencies in the Release workflow's Validate job (9b43b75)
## [2.1.1] — 2026-10-01

### Bug Fixes

- Make CI green on the release (notify checkout, validate deps, patched transitive deps) (bebf186)
## [2.1.0] — 2026-10-01

### Bug Fixes

- Exit on stdin close in stdio mode (168ab87)
- Exit after draining in-flight requests on stdin EOF (7fbf8e3)
- Send debug/info logs to stderr, never stdout (ac93bcf)
- Search_apple_docs returned 0 results (upstream #51, #43) (e424410)
- Raise stdin-EOF shutdown backstop from 10s to 60s (5632381)
- Exit promptly after client disconnect when offline (TRDD-IHLAOB2W) (525ea76)
- Make server timeouts and tests resilient to CPU peaks (TRDD-0NSMWBTM) (1ea6f82)
- **lint:** Finish ESLint 10 migration; AppError is a real Error (TRDD-4RXQ5L25) (367d04f)
- Clear all non-data CPV strict findings (TRDD-4P6OWTBS step e) (1e8640f)
- Let Jev score every WWDC candidate when select is on (TRDD-UM1PQWDB) (aed74a0)
- Clear the CPV strict security findings (command-injection shape, sha1) (b1c3c0a)

### Documentation

- Sync Korean README with English version ([upstream #35](https://github.com/kimsungwhee/apple-docs-mcp/issues/35)) (3339f30)
- Add Autohand Code MCP setup (6eb0675)
- Bring years and OS versions up to WWDC 2026 / iOS 27; add troubleshooting (c6dbfc7)
- Plan fork independence, dependency updates and Jev result selection as TRDDs (4a67ccf)
- TRDD-UM1PQWDB Jev selection design from research and user clarification (a6d2e27)
- TRDD-4RXQ5L25 drop unproven prerequisite on the test-tooling card (a8a33b2)
- Add TRDD-A1DNMJD9 search backend hardening follow-ups (5bca4a7)
- Correct pnpm-workspace.yaml comment (3b71d68)
- TRDD-UM1PQWDB recall findings, relative cutoff, per-call parameter, license (caca799)
- Close TRDD-IHLAOB2W and TRDD-2DDKQU67 as complete (2b3923e)
- Record plugin restructure decisions in TRDD-4P6OWTBS (ef8bc62)
- Record restructure plan amendments; add TRDD-I8QT4E2L (d3c7b76)
- Correct card provenance; disclose TRDD-YP2TDR2R close in d3c7b76 (230aaa0)
- Rewrite the READMEs for the Claude Code plugin (TRDD-4P6OWTBS step d) (98a8bde)
- Close TRDD-4RXQ5L25 and TRDD-9SMOD8AH, supersede TRDD-TBK20QL4 (d7b2e11)
- Close TRDD-I8QT4E2L and TRDD-0NSMWBTM (1929949)
- Close TRDD-A1DNMJD9; record the CPV blocker on TRDD-4P6OWTBS (c456a82)
- Add TRDD-GZECHF9J; park TRDD-4P6OWTBS behind it with a runnable probe (e83c1aa)
- Probe the installed CPV fix, not PR #238 (TRDD-4P6OWTBS) (ea0f086)
- Probe the latest CPV release, not the local cache (TRDD-4P6OWTBS) (ffca8d0)
- Document Jev selection; finish review fixes (TRDD-UM1PQWDB) (d7f8a50)
- Close TRDD-UM1PQWDB; add TRDD-3LSMA9YE and TRDD-BMP1UIS8 (489cdc5)
- State typical Jev latency, not only the worst case (TRDD-UM1PQWDB) (604ea09)
- Move TRDD-Q23MSNKP to backburner (blocked upstream) (63cee8e)
- State typical Jev latency and the on-demand WWDC download in the skill (a406fdd)
- Track the janitor finding cards in design/ (8cef89e)

### Features

- Add alarmkit support ([upstream #31](https://github.com/kimsungwhee/apple-docs-mcp/issues/31)) (60c2719)
- Add tool annotations for improved LLM tool understanding ([upstream #34](https://github.com/kimsungwhee/apple-docs-mcp/issues/34)) (28c06cb)
- Add WWDC 2026 videos (5a72336)
- Ship the MCP server as a committed esbuild bundle (TRDD-4P6OWTBS step a) (4ea418c)
- Rename to the Claude Code plugin emasoft-apple-documentation-plugin 2.0.0 (TRDD-4P6OWTBS step b) (66209c9)
- Route Apple search through httpClient with caching (TRDD-A1DNMJD9) (bfad413)
- Add the Jev semantic selection core (TRDD-UM1PQWDB phase 1) (842295d)
- Wire Jev selection into WWDC and Apple docs search (TRDD-UM1PQWDB phase 2) (13a871b)
- Download WWDC data on demand; add the apple-docs-search skill (9abe2dd)

### Miscellaneous Tasks

- Remove dependabot configuration (2670a7d)
- Gitignore local reports and janitor state (2665cd4)
- Gitignore the local _dev folders (6efe2ee)
- Decline esbuild/unrs-resolver build scripts in pnpm-workspace.yaml (8837c29)
- Update MCP SDK 1.31.0, zod 4.6.5, cheerio 1.2.0 (TRDD-2DDKQU67) (52351c7)
- Update jest 30.5.2, ts-jest 29.4.14, tsx 4.23.15 (TRDD-YP2TDR2R) (f5c1fb6)
- Adopt the CPV canonical publish pipeline, no npm (TRDD-4P6OWTBS step c) (c42c071)

### Refactor

- Derive stdin-EOF backstop from the request deadline (TRDD-0NSMWBTM) (7296fba)
- Remove dead jsdom WWDC extractors and jsdom (TRDD-I8QT4E2L) (293134d)

### Testing

- Make stdio shutdown test discriminate both shutdown bugs (79175dc)
- Mock the new search backend in response-format tests (40755e0)
- Derive shutdown-test failsafes from the backstop (TRDD-0NSMWBTM) (1027a63)

### Build

- Drop cheerio's unused URL loader from the bundle (TRDD-4P6OWTBS step a2) (5ecbcfa)
- Guard the cheerio load-parse redirect (TRDD-4P6OWTBS A16) (1be4970)
- **lint:** Migrate to ESLint 10 flat config with typed linting (TRDD-4RXQ5L25, partial) (2328da5)
- Require Node 22; release only from v2+ tags (TRDD-9SMOD8AH) (46b695a)
- Allowlist the bundle control-character re-escape (TRDD-4P6OWTBS) (980694a)
- Pin the control-character rewrite count; write the bundle atomically (TRDD-4P6OWTBS) (0b31bcf)
- Set bundle mode explicitly; ignore build temp; extend dependabot note (TRDD-4P6OWTBS) (35ac9be)
- Enable pnpm supply-chain policy with reviewed exceptions (TRDD-4P6OWTBS) (27736c2)
- Pin pnpm supply-chain exceptions to exact versions (TRDD-4P6OWTBS) (db99b0a)

### Data

- Redact the sample JWS token in WWDC25 session 221 (TRDD-4P6OWTBS) (ecd5d55)
## [1.0.26] — 2025-09-15

### Bug Fixes

- Resolve import.meta.url issue in CI environment (e9e2e2c)
- Better handling of import.meta.url for CI environment (48b0b4a)
- Isolate import.meta.url to separate module for CI compatibility (8f02287)
- Remove unused listWWDCYearsSchema import (589e727)

### Features

- Implement list_wwdc_years tool and fix all tests (44ec96e)

### Miscellaneous Tasks

- Release v1.0.26 - implement list_wwdc_years tool (09a1424)
## [1.0.25] — 2025-09-15

### Features

- Add local clone support to avoid GitHub rate limits ([upstream #3](https://github.com/kimsungwhee/apple-docs-mcp/issues/3)) (ac0b74d)

### Miscellaneous Tasks

- Add comprehensive GitHub Actions workflows (3e02299)
- Release v1.0.25 (3713bef)

### Refactor

- Simplify WWDC data source and fix all tests (e893a86)
## [1.0.23] — 2025-09-03

### Bug Fixes

- Resolve http-headers-generator test failures (af2e496)

### Features

- Complete User-Agent pool implementation (cc24680)
## [1.0.22] — 2025-07-21

### Features

- Switch WWDC data source from GitHub raw to jsDelivr CDN (3bb2781)
## [1.0.21] — 2025-07-18

### Documentation

- Update README files (788c498)
- Update to iOS 26 and macOS 26 beta versions (77860f6)

### Features

- Add comprehensive WWDC video tools and documentation (f32982f)

### Miscellaneous Tasks

- Update package description and bump version to 1.0.21 (54e6abe)
## [1.0.20] — 2025-07-18

### Bug Fixes

- Resolve TypeScript compilation error in rate limiter (403e21b)
- Resolve response format issue in searchAppleDocs (0d6a3fa)
- Resolve nested response structure issue in getAppleDocContent (1082557)

### Features

- Enhance error handling and create unified framework mapper (cfdfbd6)
- Add limit parameter to list_technologies tool and remove duplicate tool definitions (135216c)
- Add comprehensive WWDC video tools and documentation (302e97d)

### Refactor

- Major architectural improvements and performance optimization (b884b62)

### Testing

- Add comprehensive response format validation tests (018cc5d)
## [1.0.19] — 2025-07-17

### Features

- Add documentation updates tracking tool (cc5a954)
- Add get_technology_overviews tool for comprehensive technology guides (068d68e)
- Add Apple Sample Code Library browsing tool (1ac4761)
## [1.0.18] — 2025-07-16

### Features

- Add comprehensive test suite and optimize framework search (b7d4d1d)

### Eat

- Implement type filtering, fix URL duplication, remove search cache (b822ac3)
## [1.0.16] — 2025-07-16

### Features

- Streamline MCP tools and update documentation (81d54f2)
## [1.0.14] — 2025-07-15

### Features

- Add bin field and bump version to 1.0.14 (cee9b79)
---
*Generated by [git-cliff](https://git-cliff.org)*
