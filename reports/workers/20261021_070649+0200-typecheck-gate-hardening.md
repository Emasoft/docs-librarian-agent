# Typecheck gate hardening — report

Repo: `$CLAUDE_PROJECT_DIR`
Date: 2026-10-21
Scope: `scripts/typecheck.mjs` + `tests/typecheck-gate.test.ts`

## Defect 1 — output truncated on a pipe

`scripts/typecheck.mjs` ended with `process.exit(failed ? 1 : 0)`. On a PIPE,
`process.stdout.write` is asynchronous, so `process.exit()` discarded the
unflushed tail of the report.

**Fixed** by setting `process.exitCode = failed ? 1 : 0` and letting Node exit
naturally, which drains stdout first.

### Standalone reproduction of the mechanism

`/tmp/tc-bigwrite.mjs` writes a 2,000,001-byte buffer, once with
`process.exit(0)` and once with `process.exitCode = 0`.

| mode | pipe bytes | file bytes |
|---|---|---|
| BEFORE (`process.exit`) | 131,072 | 2,000,001 |
| AFTER (`process.exitCode`) | 2,000,001 | 2,000,001 |

(A first run of this measurement showed 65,536 bytes on the pipe; the exact
figure varies with the pipe's buffer state. The conclusion is the same:
`process.exit()` loses the tail, `process.exitCode` does not.)

### End-to-end proof through the ACTUAL script

A fixture with 2,885 deliberate type errors, run through a real pipe
(`node scripts/typecheck.mjs ... | cat > file`):

| script | bytes through the pipe | last error present |
|---|---|---|
| OLD (`process.exit` + default 1 MB buffer) | 1,291 | no |
| NEW (`process.exitCode` + 64 MB `maxBuffer`) | 2,114,941 | yes |

Raw `tsc` output for the same fixture, written straight to a file: 2,096,288
bytes. The new script's 2,114,941 bytes are that output plus the script's own
section headers — nothing lost.

Clean-tree comparison (`node scripts/typecheck.mjs | cat > f` vs
`node scripts/typecheck.mjs > f`): 75 bytes both, byte-identical, exit 0 both.

## Defect 1b (coordinator F1) — spawnSync 1 MB default buffer

`spawnSync` was called with `encoding: 'utf8'` and NO `maxBuffer`. Node's
default is 1 MB, so a catastrophically broken tree whose tsc output exceeded
1 MB got its child killed with `ERR_CHILD_PROCESS_STDIO_MAXBUFFER` and a
truncated stdout — the diagnostics were replaced by a buffer-overflow message.

**Fixed**: `maxBuffer: 64 * 1024 * 1024` on the `spawnSync` call, plus an
error branch that is loud and specific about the overflow case.

Measured on the overflow fixture, old script vs new:

- OLD: `stdoutLen = 5,097`, `error.code = ENOBUFS` — all type errors gone.
- NEW: `stdoutLen = 2,115,528`, `error = undefined` — complete.

The coordinator independently confirmed the same settling command: a 2 MB
child output comes back as 2,097,152 bytes with `error = undefined`.

## Defect 2 — no durable test of the gate's key property

Added `tests/typecheck-gate.test.ts` (220 lines). It runs the ACTUAL
`scripts/typecheck.mjs` as a child process — never a copy of its logic —
against temporary fixtures created by the test in `os.tmpdir()` via
`fs.mkdtempSync`. It never depends on a repo file being in a broken state and
never leaves the repo tree modified.

The script gained an OPTIONAL CLI override, `--tsconfig <path>` and
`--tsconfig-test <path>`, so the test can point it at a fixture. With NO
arguments the default behaviour is unchanged: the repo's own `tsconfig.json`
and `tsconfig.test.json` are typechecked, in that order. An unknown argument
is a hard error, so a mistyped flag cannot silently fall back to the repo's own
configs and make the fixture test prove nothing.

### The four tests

1. `reports BOTH failures when the src typecheck fails (does not mask)` —
   fixture with an error in BOTH the src and the test-config file sets. Proves
   the FIRST typecheck failing does not stop the SECOND one: the output must
   contain `gate-src.ts` AND `gate-test.ts`, and the exit code must be
   non-zero. This is the case a `&&` chain could not produce.
2. `reports a test-config-only error and exits non-zero` — the ordinary case.
3. `exits 0 when both configs are clean` — the clean case.
4. `🐌 reports a >1 MB output in full, through a pipe, without truncating it` —
   the truncation/overflow case. The fixture nests the project under 14 long
   directories so tsc prints a long path in every diagnostic; 2,885 errors
   then produce 2,096,288 bytes of raw tsc output. The test asserts the report
   is larger than 1 MB, that the LAST error (line 2885) is present, and that
   the gate did not print "Failed to run tsc".

### Mutation testing (the test is not vacuous)

Both defects were reintroduced temporarily and the test was re-run. The script
was restored byte-identical afterwards (sha256 verified).

| mutation | result |
|---|---|
| `maxBuffer` removed from the script | test FAILS — "the LAST error (line 2815) is missing from the piped output" |
| `break` added after `failed = true` (re-introducing the `&&` short-circuit) | test FAILS — "the test-config typecheck error is MISSING: the src failure masked the second typecheck" |

The coordinator's question — is the "never exceeded the 1 MB buffer" guard real
or a tautology? — is answered by measurement: the fixture's raw tsc output is
2,096,288 bytes (2.0 MB), comfortably over 1 MB, and the guard fires with the
mutated script (report only 1,343 bytes) while passing with the fixed one.

## Verification results

| check | command | result |
|---|---|---|
| gate on clean tree | `node scripts/typecheck.mjs` | exit 0, both sections printed |
| pipe vs file (clean) | `node scripts/typecheck.mjs \| cat > f` vs `> f` | 75 bytes each, byte-identical |
| package script | `pnpm run typecheck` | exit 0 |
| new test | `npx jest tests/typecheck-gate.test.ts` | 4 passed, 4 total |
| full suite | `npx jest` | 61 passed / 1 skipped suites; 814 passed, 15 skipped, 0 failed; 95.8 s |
| lint | `npx eslint . --quiet` | exit 0 |
| typecheck src | `npx tsc --noEmit` | exit 0 |
| typecheck tests | `npx tsc -p tsconfig.test.json --noEmit` | exit 0 |

### Durations

- `npx jest tests/typecheck-gate.test.ts`: 6.2 s (last run), 11.7 s and 54.4 s
  on earlier runs under a loaded machine. The suite's own `tsc` startup on this
  repo dominates: a single bare `tsc` run against a trivial one-file project
  took 1.9–4.6 s measured on this machine.
- `npx jest` (full suite): 95.8 s.

### One note on the full-suite run

The first full-suite run failed on `tests/probe5/probe.test.ts` with
`ENOENT: no such file or directory`. That file does not exist in the tree —
it was a stale Jest haste-map entry from another agent's in-flight work. After
`npx jest --clearCache` the full suite was green. No file of that name was
touched by this task.

## Files

- `scripts/typecheck.mjs` — modified (also edited by the coordinator while
  this task was in flight: the error-path writes and the `--tsconfig` path
  resolution; the final on-disk state is the one verified above).
- `tests/typecheck-gate.test.ts` — new. (Also edited by another agent while
  this task was in flight: the slow-test emoji on the overflow test.)

No other file was modified by this task. `package.json` was NOT changed — the
existing `typecheck` script already invokes `node scripts/typecheck.mjs`.

## Files edited by this task in the last few minutes

- `scripts/typecheck.mjs` — mutated (maxBuffer removed) and restored
  byte-identical for the mutation test; sha256
  `f4dd8fd84bda366d49ef627d89fce930aabba033d574838348fa0811404357d3`.
- `tests/typecheck-gate.test.ts` — written by this task, then further edited by
  another agent (emoji + wording). Not written by this task after that point.
