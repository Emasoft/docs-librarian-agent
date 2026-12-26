/**
 * Tests for the stale temp-folder sweep and the per-run parent folder (TRDD-09IQYO4G, GitHub issue 26).
 */

import { existsSync, mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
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
