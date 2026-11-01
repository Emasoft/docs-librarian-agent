/**
 * The CI typecheck gate (scripts/typecheck.mjs) exists for one reason: it does
 * NOT MASK. A src type error must not hide a test-file type error, so both
 * typechecks run in one invocation and both failures are reported.
 *
 * That property was previously asserted only in a commit message and a card:
 * an early `return`, an `&&`, or a `process.exit` inside the loop would
 * silently destroy it. This test exercises the ACTUAL script as a child
 * process (never a copy of its logic) against temporary fixtures, so it proves
 * the property regardless of how the script is implemented.
 *
 * Every fixture lives in a fresh os.tmpdir() directory created by the test:
 * the test never depends on a repo file being in a broken state, and it never
 * leaves the repo tree modified.
 *
 * SLOW BY DESIGN: this suite spawns the real `tsc` several times, and the
 * overflow test writes ~2,000+ source lines into a 14-level-deep temp tree
 * (the deep paths lengthen every diagnostic so the report exceeds 1 MB). It
 * measured 51s and 58s on two runs; the overflow test is marked with the
 * project's slow-test marker (🐌). Do not "optimise" the fixtures into a
 * smaller, faster report — the size IS the property under test.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '..');
const scriptPath = path.join(repoRoot, 'scripts', 'typecheck.mjs');

/**
 * Compiler options for the fixture projects. They are deliberately minimal:
 * a fixture that pulled in the repo's real tsconfig.json would typecheck the
 * whole repository instead of the two tiny fixture files.
 */
const FIXTURE_COMPILER_OPTIONS = {
  target: 'ES2022',
  lib: ['ES2022'],
  module: 'ESNext',
  moduleResolution: 'Bundler',
  strict: true,
  skipLibCheck: true,
  noEmit: true,
};

interface Fixture {
  readonly dir: string;
  readonly projectDir: string;
  readonly srcConfig: string;
  readonly testConfig: string;
}

/** A src file whose type error is reported as `src/gate-src.ts`. */
const BROKEN_SRC = 'export const gateSrc: string = 1;\n';
/** A test file whose type error is reported as `test/gate-test.ts`. */
const BROKEN_TEST = 'export const gateTest: string = 1;\n';
const CLEAN_SRC = 'export const gateSrc: string = "ok";\n';
const CLEAN_TEST = 'export const gateTest: string = "ok";\n';

/**
 * Build a temporary fixture project with one src config and one test config,
 * each including only its own file set.
 *
 * `depth` nests the project under a few long directories, which lengthens the
 * file path tsc prints in every diagnostic. The overflow fixture uses that to
 * produce a report larger than Node's default 1 MB spawnSync buffer without
 * needing thousands of files.
 */
function makeFixture(name: string, srcBody: string, testBody: string, depth = 0): Fixture {
  const dir = mkdtempSync(path.join(tmpdir(), `apple-docs-typecheck-${name}-`));
  let projectDir = dir;
  for (let i = 0; i < depth; i += 1) {
    projectDir = path.join(projectDir, 'apple-docs-typecheck-fixture-directory');
    mkdirSync(projectDir, { recursive: true });
  }
  mkdirSync(path.join(projectDir, 'src'), { recursive: true });
  mkdirSync(path.join(projectDir, 'test'), { recursive: true });
  writeFileSync(path.join(projectDir, 'src', 'gate-src.ts'), srcBody);
  writeFileSync(path.join(projectDir, 'test', 'gate-test.ts'), testBody);
  writeFileSync(
    path.join(projectDir, 'tsconfig.src.json'),
    JSON.stringify({ compilerOptions: FIXTURE_COMPILER_OPTIONS, include: ['src/**/*.ts'] }, null, 2),
  );
  writeFileSync(
    path.join(projectDir, 'tsconfig.test.json'),
    JSON.stringify({ compilerOptions: FIXTURE_COMPILER_OPTIONS, include: ['test/**/*.ts'] }, null, 2),
  );
  return {
    dir,
    projectDir,
    srcConfig: path.join(projectDir, 'tsconfig.src.json'),
    testConfig: path.join(projectDir, 'tsconfig.test.json'),
  };
}

/**
 * Run the real gate script against a fixture. stdout is a PIPE here (spawnSync
 * collects it), which is exactly the situation in which `process.exit()` used
 * to truncate the tail of the report.
 */
function runGate(fixture: Fixture) {
  return runGateArgs(['--tsconfig', fixture.srcConfig, '--tsconfig-test', fixture.testConfig]);
}

/** Run the real gate script with the given CLI arguments; stdout is a pipe, as in runGate. */
function runGateArgs(args: string[]) {
  const result = spawnSync(process.execPath, [scriptPath, ...args], {
    cwd: repoRoot,
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
  });
  if (result.error) {
    throw new Error(`failed to run ${scriptPath}: ${result.error.message}`);
  }
  return result;
}

describe('typecheck gate (scripts/typecheck.mjs)', () => {
  const fixtures: string[] = [];

  afterAll(() => {
    for (const dir of fixtures) {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  function fixture(name: string, srcBody: string, testBody: string, depth = 0): Fixture {
    const created = makeFixture(name, srcBody, testBody, depth);
    fixtures.push(created.dir);
    return created;
  }

  it('reports BOTH failures when the src typecheck fails (does not mask)', () => {
    const built = fixture('masking', BROKEN_SRC, BROKEN_TEST);
    const result = runGate(built);

    if (result.status === 0) {
      throw new Error('expected a non-zero exit code when a fixture file has a type error');
    }
    if (!result.stdout.includes('gate-src.ts')) {
      throw new Error(`the src typecheck error is missing from the report:\n${result.stdout}`);
    }
    if (!result.stdout.includes('gate-test.ts')) {
      throw new Error(
        'the test-config typecheck error is MISSING: the src failure masked the second ' +
        `typecheck, which is exactly what this gate must never do:\n${result.stdout}`,
      );
    }
  }, 120_000);

  it('reports a test-config-only error and exits non-zero', () => {
    const built = fixture('testonly', CLEAN_SRC, BROKEN_TEST);
    const result = runGate(built);

    if (result.status === 0) {
      throw new Error('expected a non-zero exit code when only the test config has a type error');
    }
    if (!result.stdout.includes('gate-test.ts')) {
      throw new Error(`the test-config typecheck error is missing from the report:\n${result.stdout}`);
    }
  }, 120_000);

  it('exits 0 when both configs are clean', () => {
    const built = fixture('clean', CLEAN_SRC, CLEAN_TEST);
    const result = runGate(built);

    if (result.status !== 0) {
      throw new Error(
        `expected exit 0 on a clean fixture, got ${result.status}:\n${result.stdout}\n${result.stderr}`,
      );
    }
  }, 120_000);

  it('rejects an empty inline --tsconfig= value, not the default config', () => {
    const result = runGateArgs(['--tsconfig=']);

    if (result.status === 0) {
      throw new Error('expected a non-zero exit code for an empty --tsconfig= value');
    }
    if (!result.stderr.includes('--tsconfig requires a path, not an empty value')) {
      throw new Error(`no rejection message in the output:\n${result.stderr}`);
    }
  }, 120_000);

  it('rejects an empty inline --tsconfig-test= value, not the default config', () => {
    const result = runGateArgs(['--tsconfig-test=']);

    if (result.status === 0) {
      throw new Error('expected a non-zero exit code for an empty --tsconfig-test= value');
    }
    if (!result.stderr.includes('--tsconfig-test requires a path, not an empty value')) {
      throw new Error(`no rejection message in the output:\n${result.stderr}`);
    }
  }, 120_000);

  it('rejects an empty --tsconfig value given as a separate argument, not the default config', () => {
    const result = runGateArgs(['--tsconfig', '']);

    if (result.status === 0) {
      throw new Error('expected a non-zero exit code for an empty --tsconfig value');
    }
    if (!result.stderr.includes('--tsconfig requires a path, not an empty value')) {
      throw new Error(`no rejection message in the output:\n${result.stderr}`);
    }
  }, 120_000);

  it('rejects a whitespace-only --tsconfig-test value, not the default config', () => {
    const result = runGateArgs(['--tsconfig-test', '  ']);

    if (result.status === 0) {
      throw new Error('expected a non-zero exit code for a whitespace-only --tsconfig-test value');
    }
    if (!result.stderr.includes('--tsconfig-test requires a path, not an empty value')) {
      throw new Error(`no rejection message in the output:\n${result.stderr}`);
    }
  }, 120_000);

  it('🐌 reports a >1 MB output in full, through a pipe, without truncating it', () => {
    // Node's default spawnSync buffer is 1 MB, and `process.exit()` discards
    // unflushed stdout on a pipe. Both would silently eat the tail of a large
    // report. The fixture nests the project under long directories so tsc
    // prints a long path in every diagnostic: a few thousand errors then
    // produce well over 1 MB of output.
    const DEPTH = 14;
    const built = fixture('overflow', '', CLEAN_TEST, DEPTH);
    const perErrorBytes = built.srcConfig.length + 96;
    const errorCount = Math.ceil((2 * 1024 * 1024) / perErrorBytes);
    const lines: string[] = [];
    for (let i = 0; i < errorCount; i += 1) {
      lines.push(`export const v${i}: string = ${i};`);
    }
    writeFileSync(path.join(built.projectDir, 'src', 'gate-src.ts'), `${lines.join('\n')}\n`);
    // The error on the LAST line is the tail marker: if anything truncates the
    // report, it is the one that disappears.
    const lastLine = errorCount;

    const result = runGate(built);

    if (result.status === 0) {
      throw new Error('expected a non-zero exit code for a fixture full of type errors');
    }
    if (result.stdout.length <= 1024 * 1024) {
      // Two very different causes land here, and the difference matters: a
      // fixture that never got big enough makes the test vacuous, while a
      // TRUNCATED report is the defect this test exists to catch. The stderr
      // tells them apart: the gate says so when the tsc invocation itself
      // failed (the default 1 MB spawnSync buffer kills the child).
      const truncated = result.stderr.includes('Failed to run tsc');
      throw new Error(
        `the report is only ${result.stdout.length} bytes, which is not more than the 1 MB ` +
        (truncated
          ? 'spawnSync buffer: the gate TRUNCATED the report (the default 1 MB spawnSync buffer ' +
            'killed the tsc child). The error output below shows it:\n' + result.stderr
          : 'spawnSync buffer, so the fixture never produced a report big enough to test the ' +
            'overflow case and this test proves nothing.'),
      );
    }
    if (!result.stdout.includes(`gate-src.ts(${lastLine},14): error`)) {
      throw new Error(
        `the LAST error (line ${lastLine}) is missing from the piped output: the gate truncated ` +
        'its report (process.exit() discards unflushed stdout on a pipe, and the default 1 MB ' +
        'spawnSync buffer kills the tsc child on a bigger report)',
      );
    }
    if (result.stderr.includes('Failed to run tsc')) {
      throw new Error(`the tsc invocation itself failed:\n${result.stderr}`);
    }
  }, 240_000);
});
