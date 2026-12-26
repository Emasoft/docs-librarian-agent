/**
 * jest globalSetup (TRDD-09IQYO4G, GitHub issue 26): one parent folder per test run, plus a sweep of stale leftovers.
 *
 * WHY: tests/setup.ts used to make its temp folders straight in the user temp folder, and a killed or crashed run
 * left them there. Now they go inside ONE run parent, published as DLA_TEST_RUN_DIR (workers inherit process.env),
 * which tests/global-teardown.ts removes in one call. Leftovers of earlier crashed runs, older than one hour, are
 * swept here; the hour keeps a concurrent run's fresh folders safe.
 */

import { mkdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
// No .js suffix: globalSetup is loaded outside the moduleNameMapper of jest.config.cjs.
import { sweepStaleTempDirs } from './helpers/temp-sweep';

export const TEST_RUN_DIR_PREFIX = 'docs-librarian-test-run-';

// The four legacy prefixes of tests/setup.ts (from before the run parent), the run parent itself, and the temp
// prefixes other tests use.
const STALE_PREFIXES = [
  'apple-docs-cc-changelog-setup-',
  'apple-docs-cc-extended-setup-',
  'apple-docs-cc-corpus-setup-',
  'docs-librarian-cache-setup-',
  TEST_RUN_DIR_PREFIX,
  'apple-docs-plugin-',
  'dla-spawn-',
];

const ONE_HOUR_MS = 3600000;

export default async function globalSetup(): Promise<void> {
  const tmpRoot = os.tmpdir();
  sweepStaleTempDirs(tmpRoot, STALE_PREFIXES, ONE_HOUR_MS);
  const runDir = path.join(tmpRoot, `${TEST_RUN_DIR_PREFIX}${process.pid}-${Date.now()}`);
  mkdirSync(runDir, { recursive: true });
  process.env.DLA_TEST_RUN_DIR = runDir;
  // WHY TMPDIR too: about twenty test files make folders of their own in os.tmpdir(). A killed run never cleans them up, and the
  // sweep above does not know their names; inside the run parent they go with it.
  process.env.DLA_TEST_ORIGINAL_TMPDIR = process.env.TMPDIR ?? '';
  process.env.TMPDIR = runDir;
}
