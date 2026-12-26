/**
 * Tests for the stale temp-folder sweep and the per-run parent folder (TRDD-09IQYO4G, GitHub issue 26).
 */

import { existsSync, mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import globalTeardown from './global-teardown.js';
import { sweepStaleTempDirs } from './helpers/temp-sweep.js';

describe('sweepStaleTempDirs', () => {
  let root: string;

  beforeAll(() => {
    root = mkdtempSync(path.join(process.env.DLA_TEST_RUN_DIR || os.tmpdir(), 'temp-sweep-test-'));
  });

  afterAll(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it('removes only the old directory with a listed prefix and returns its name', () => {
    const now = Date.now();
    const twoHoursAgo = new Date(now - 2 * 3600000);
    const oldPrefixed = path.join(root, 'dla-spawn-old');
    const freshPrefixed = path.join(root, 'dla-spawn-fresh');
    const oldUnprefixed = path.join(root, 'unrelated-old');
    for (const dir of [oldPrefixed, freshPrefixed, oldUnprefixed]) {
      mkdirSync(dir);
      writeFileSync(path.join(dir, 'file.txt'), 'x');
    }
    // After the writes, or the mtime would be reset to now.
    utimesSync(oldPrefixed, twoHoursAgo, twoHoursAgo);
    utimesSync(oldUnprefixed, twoHoursAgo, twoHoursAgo);

    const removed = sweepStaleTempDirs(root, ['dla-spawn-'], 3600000, now);

    expect(removed).toEqual(['dla-spawn-old']);
    expect(existsSync(oldPrefixed)).toBe(false);
    expect(existsSync(freshPrefixed)).toBe(true);
    expect(existsSync(oldUnprefixed)).toBe(true);
  });

  it('returns an empty list for a missing root instead of throwing', () => {
    expect(sweepStaleTempDirs(path.join(root, 'missing'), ['dla-spawn-'], 3600000)).toEqual([]);
  });
});

describe('per-run temp parent', () => {
  // Skipped when DLA_TEST_RUN_DIR is unset: tests/setup.ts falls back to os.tmpdir() for a run without jest globalSetup.
  (process.env.DLA_TEST_RUN_DIR ? it : it.skip)('places the setup cache folders inside DLA_TEST_RUN_DIR made by globalSetup', () => {
    const runDir = process.env.DLA_TEST_RUN_DIR;
    expect(runDir).toBeDefined();
    expect(path.basename(runDir as string).startsWith('docs-librarian-test-run-')).toBe(true);
    expect(existsSync(runDir as string)).toBe(true);
    expect(path.dirname(process.env.DOCS_LIBRARIAN_CACHE_DIR as string)).toBe(runDir);
    // Every other test folder too: a killed run then leaves one folder, which the next run knows by name.
    expect(os.tmpdir()).toBe(runDir);
  });
});

describe('globalTeardown', () => {
  // Only the three names it reads or sets are saved and put back: the rest of the run still needs the real run parent.
  const NAMES = ['DLA_TEST_RUN_DIR', 'DLA_TEST_ORIGINAL_TMPDIR', 'TMPDIR'] as const;
  let saved: Array<string | undefined>;
  let root: string;

  beforeEach(() => {
    saved = NAMES.map(name => process.env[name]);
    root = mkdtempSync(path.join(os.tmpdir(), 'teardown-test-'));
  });

  afterEach(() => {
    NAMES.forEach((name, index) => {
      const value = saved[index];
      if (value === undefined) {
        delete process.env[name];
      } else {
        process.env[name] = value;
      }
    });
    rmSync(root, { recursive: true, force: true });
  });

  /** Makes `name` under root, publishes it as the run parent and runs the teardown on it. */
  const tearDown = async (name: string, originalTmpdir: string): Promise<string> => {
    const runDir = path.join(root, name);
    mkdirSync(runDir);
    process.env.DLA_TEST_RUN_DIR = runDir;
    process.env.DLA_TEST_ORIGINAL_TMPDIR = originalTmpdir;
    process.env.TMPDIR = runDir;
    await globalTeardown();
    return runDir;
  };

  // Watch mode runs setup again in the same process: with TMPDIR left inside the removed parent, the next parent would go there.
  it('removes the run parent and gives TMPDIR its earlier value back', async () => {
    const runDir = await tearDown('docs-librarian-test-run-1', '/earlier/tmp');

    expect(existsSync(runDir)).toBe(false);
    expect(process.env.TMPDIR).toBe('/earlier/tmp');
  });

  it('removes TMPDIR when it was not set before the run', async () => {
    await tearDown('docs-librarian-test-run-2', '');

    expect(process.env.TMPDIR).toBeUndefined();
  });

  it('leaves a folder that is not a run parent alone', async () => {
    const other = await tearDown('some-other-folder', '/earlier/tmp');

    expect(existsSync(other)).toBe(true);
    expect(process.env.TMPDIR).toBe(other);
  });
});
