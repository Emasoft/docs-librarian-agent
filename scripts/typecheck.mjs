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

const TARGETS = [
  { label: 'tsconfig.json', args: ['--noEmit'] },
  { label: 'tsconfig.test.json', args: ['-p', 'tsconfig.test.json', '--noEmit'] },
];

let failed = false;

for (const target of TARGETS) {
  console.log(`\n=== typecheck (${target.label}) ===`);
  // Never short-circuit: the next typecheck runs even when this one failed,
  // so a single run reports every failure instead of only the first.
  const result = spawnSync(process.execPath, [tsc, ...target.args], {
    cwd: repoRoot,
    encoding: 'utf8',
  });
  if (result.error) {
    console.error(`Failed to run tsc for ${target.label}: ${result.error.message}`);
    failed = true;
    continue;
  }
  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);
  if (result.status !== 0) {
    failed = true;
  }
}

process.exit(failed ? 1 : 0);
