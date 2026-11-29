## [3.0.0] — 2026-11-28

### Breaking change

Every skill of the plugin now has the `adm-` prefix, so every slash command name changed. Replace the old name with the new one after the plugin prefix `/emasoft-apple-documentation-plugin:`:

| Old skill | New skill |
|---|---|
| `apple-docs-search` | `adm-apple-docs-search` |
| `apple-ios-sdk-changelog` | `adm-apple-ios-sdk-changelog` |
| `apple-ipados-sdk-changelog` | `adm-apple-ipados-sdk-changelog` |
| `apple-macos-sdk-changelog` | `adm-apple-macos-sdk-changelog` |
| `apple-watchos-sdk-changelog` | `adm-apple-watchos-sdk-changelog` |
| `apple-tvos-sdk-changelog` | `adm-apple-tvos-sdk-changelog` |
| `apple-visionos-sdk-changelog` | `adm-apple-visionos-sdk-changelog` |
| `apple-xcode-sdk-changelog` | `adm-apple-xcode-sdk-changelog` |
| `apple-swift-sdk-changelog` | `adm-apple-swift-sdk-changelog` |
| `apple-safari-sdk-changelog` | `adm-apple-safari-sdk-changelog` |
| `cc-docs-search` | `adm-cc-docs-search` |
| `cc-changelog` | `adm-cc-changelog` |

New: `adm-the-skills-menu` lists every skill and the `Skill()` call that loads it. The MCP tool names did not change.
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

- **skills:** Prefix every skill with adm- (TRDD-QH6LE3C3) (8bee7ee)

### Testing

- **apple-sdk:** Pin macOS codename slug parsing after the prefix rewrite (TRDD-MK1FVPR7) (3ed8415)

### Build

- Pin CPV v5.32.0 in publish.py and both workflows (TRDD-IFC20FZB) (943c2ab)
