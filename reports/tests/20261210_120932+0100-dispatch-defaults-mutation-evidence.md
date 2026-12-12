# Evidence: dispatch test defaults and skip comparison (TRDD-HXFYU1PA)

Date: 2026-12-10

Baseline: tool-registration.test.ts 24/24 pass; skill-tool-names.test.ts 82/82 pass.

| mutation | result |
|---|---|
| maxPages default 2 | fails: expected 3 pages, received 2 |
| maxPages default 4 | fails: expected 3 pages, received 4 |
| maxResults default 4 | fails: expected 5 sections, received 4 |
| maxResults default 6 | fails: expected 5 sections, received 6 |
| SKILL.md maxResults default 6 | skill test fails: expected [20, 5], received [20, 6] |

Sources restored byte for byte after each run. The assertion for the "outside 1 to 20" wording was added afterwards (82/82 pass); it was not mutation-checked.

## Skip markers, v3.0.0 compared with the working tree

Static search. Both have the live-Jev test (env gated) and the WWDC real-data suite (data-folder gated).
New since v3.0.0: one test in tests/utils/legacy-cache-cleanup.test.ts that is skipped only when run as root.
No unconditional skip found in either. Skipped test counts were not re-measured.
