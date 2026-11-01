#!/usr/bin/env node
/**
 * Why this is a script and not a `&&` chain in package.json:
 * `tsc --noEmit && tsc -p tsconfig.test.json --noEmit` only runs the SECOND
 * typecheck when the FIRST one succeeds. A src type error therefore masks every
 * test-file type error: the developer must fix src, re-run, and only then learn
 * that the test files are broken too. This gate exists precisely to make test
 * type errors visible (TRDD-A3YGP6I1), so both typechecks must run and both
 * outputs must be reported in a single run.
 *
 * Do not "simplify" this back into a shell one-liner: package.json scripts run
 * under sh on Unix and cmd on Windows, so a POSIX `; A=$?; ...` chain is not
 * portable. A Node script is.
 *
 * Why the script ends with `process.exitCode = ...` and NOT `process.exit(...)`:
 * `process.exit()` terminates the process immediately and discards whatever
 * stdout has not been flushed yet. When stdout is a PIPE — `pnpm run typecheck
 * | tee log`, or a CI job that captures stdout — `process.stdout.write` is
 * asynchronous, so the tail of a large tsc report was silently lost. MEASURED
 * on this machine: a 2,000,001-byte write reached a pipe as 65,536 bytes (a
 * file received all 2,000,001). The tail of a broken-tree report is exactly
 * what a developer needs, and it was lost in exactly that situation. Setting
 * `process.exitCode` and letting Node exit naturally drains stdout first, so
 * the full report survives the pipe. Do not "fix" this back to `process.exit`.
 *
 * The trade of that natural exit: it waits for the event loop to drain, so this
 * script must not leave a handle open (an open server, a watcher, a
 * referenced timer would hang the job instead of exiting fast). It leaks
 * none today — spawnSync is synchronous — so keep it that way.
 *
 * The spawnSync call also sets an explicit maxBuffer, because Node's 1 MB
 * default silently truncates a catastrophically broken tree's diagnostics —
 * the exact scenario the gate was written for.
 *
 * The optional `--tsconfig <path>` / `--tsconfig-test <path>` overrides exist
 * so the test suite can exercise THIS script — not a copy of its logic —
 * against a temporary fixture. With NO arguments the behaviour is unchanged:
 * the repo's own tsconfig.json and tsconfig.test.json are typechecked.
 */
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

// Resolve the repo root from this script's own location, so the script works
// no matter which directory it was invoked from.
const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(scriptDir, '..');

// Invoke the local TypeScript compiler through the running Node binary rather
// than through node_modules/.bin/tsc: the .bin entry is a shell script on Unix
// and a .cmd on Windows, while node_modules/typescript/bin/tsc is plain
// JavaScript and behaves identically on both.
const tsc = path.join(repoRoot, 'node_modules', 'typescript', 'bin', 'tsc');

/**
 * Read the optional CLI overrides. An unknown argument is a hard error: a
 * mistyped flag must not silently fall back to the repo's own configs, because
 * that would make the fixture test prove nothing.
 */
function parseOverrides(argv) {
  const overrides = { src: undefined, test: undefined };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const eq = arg.indexOf('=');
    const name = eq === -1 ? arg : arg.slice(0, eq);
    const inline = eq === -1 ? undefined : arg.slice(eq + 1);
    if (name !== '--tsconfig' && name !== '--tsconfig-test') {
      throw new Error(`Unknown argument: ${arg}`);
    }
    const value = inline !== undefined ? inline : argv[i + 1];
    if (value === undefined) {
      throw new Error(`${name} requires a path`);
    }
    if (value.trim().length === 0) {
      // WHY (TRDD-L2VCKBUH): an empty value is not a path. It passed every other
      // check (the empty string is not undefined and does not start with two dashes),
      // then TARGETS tested it for truthiness and silently typechecked the repo default
      // config under an empty label. Whitespace-only is rejected the same way: it is not a
      // path either, and it would resolve to a file named with spaces. Reject both here,
      // before the value is stored as an override.
      throw new Error(`${name} requires a path, not an empty value`);
    }
    if (value.startsWith('--')) {
      // A flag was passed where the path belongs (`--tsconfig --tsconfig-test x`).
      // Accepting it would set the override to the literal flag name, so the
      // gate would typecheck a config that does not exist.
      throw new Error(`${name} requires a path, not the flag ${value}`);
    }
    if (inline === undefined) {
      i += 1;
    }
    if (name === '--tsconfig') {
      overrides.src = value;
    } else {
      overrides.test = value;
    }
  }
  return overrides;
}

const overrides = parseOverrides(process.argv.slice(2));

// The default targets reproduce the pre-existing behaviour exactly: the first
// typecheck uses the repo's tsconfig.json (found through the working
// directory), the second uses the repo's tsconfig.test.json. An override
// replaces one of them with an explicit `-p <path>`, which works for any
// absolute path (the fixture case) just as well as for a repo-relative one.
// A relative override path is resolved against repoRoot, NOT the process cwd:
// the tsc child runs with `cwd: repoRoot`, so a path relative to the caller's
// cwd would point somewhere the child never looks.
const TARGETS = [
  {
    label: overrides.src ?? 'tsconfig.json',
    args: overrides.src ? ['-p', path.resolve(repoRoot, overrides.src), '--noEmit'] : ['--noEmit'],
  },
  {
    label: overrides.test ?? 'tsconfig.test.json',
    args: overrides.test
      ? ['-p', path.resolve(repoRoot, overrides.test), '--noEmit']
      : ['-p', 'tsconfig.test.json', '--noEmit'],
  },
];

let failed = false;

for (const target of TARGETS) {
  console.log(`\n=== typecheck (${target.label}) ===`);
  // Never short-circuit: the next typecheck runs even when this one failed,
  // so a single run reports every failure instead of only the first.
  const result = spawnSync(process.execPath, [tsc, ...target.args], {
    cwd: repoRoot,
    encoding: 'utf8',
    // WHY an explicit maxBuffer: Node's default for spawnSync is 1 MB. A
    // catastrophically broken tree (a renamed type, a mass import rewrite)
    // produces MORE than 1 MB of tsc output, and then Node kills the child
    // with ERR_CHILD_PROCESS_STDIO_MAXBUFFER and returns a truncated stdout.
    // Measured on this machine: a 2 MB child output came back as 1,114,112
    // bytes with error.code === 'ENOBUFS'. The default cap therefore
    // discards exactly the diagnostics this gate exists to report.
    maxBuffer: 64 * 1024 * 1024,
  });
  if (result.error) {
    // The tsc INVOCATION failed, so the typecheck did not run: this is NOT a
    // type error and NOT a pass. Say so loudly, and say that the report may
    // be incomplete, so nobody mistakes the missing output for "no errors".
    const overflow = result.error.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER'
      || result.error.code === 'ENOBUFS';
    console.error(
      `Failed to run tsc for ${target.label}: ${result.error.message}` +
      (overflow
        ? ' — the tsc output exceeded the buffer limit, so the report that follows is INCOMPLETE '
          + 'and some type errors may be missing.'
        : ' — the typecheck did not run, so its result is UNKNOWN (this is not a clean typecheck).'),
    );
    failed = true;
  } else if (result.status !== 0) {
    failed = true;
  }
  // Write whatever the child produced, ON THE ERROR PATH TOO: on an overflow
  // Node still captured the first ~maxBuffer bytes of diagnostics, and those
  // are exactly the errors a developer can act on. Discarding them would leave
  // the message above promising a report that never arrives.
  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);
}

// Set the exit code and let Node exit naturally: `process.exit()` would drop
// the still-buffered tail of the report on a pipe (see the header comment).
process.exitCode = failed ? 1 : 0;
