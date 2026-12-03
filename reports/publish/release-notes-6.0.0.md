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
