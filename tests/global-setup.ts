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

// The run parent, then the names tests used straight in the temp folder before everything went inside the run parent
// (TRDD-R9SLWZJ1). New tests need no entry here. WHY some old names are missing (llm-ext-, cache-sweep-, temp-sweep-test-,
// legacy-cleanup-test-, cheerio-guard-, publish-candidate-): they do not name this project, and the temp folder is shared. On
// 2026-12-26 it held an llm-ext-... folder of another tool, which this sweep would have deleted.
const STALE_PREFIXES = [
  TEST_RUN_DIR_PREFIX,
  'apple-design-test-',
  'apple-docs-bundle-',
  'apple-docs-cc-',
  'apple-docs-plugin-',
  'apple-docs-typecheck-',
  'cc-docs-dispatch-cache-',
  'cc-docs-dispatch-reports-',
  'cc-docs-prune-explicit-',
  'cc-docs-prune-test-',
  'cc-docs-report-project-',
  'cc-docs-report-test-',
  'cc-docs-search-cache-',
  'cc-docs-search-reports-',
  'dla-spawn-',
  'docs-corpus-test-',
  'docs-librarian-cache-setup-',
  'docs-librarian-cli-',
  'wwdc-install-test-',
  'wwdc-traversal-',
];

const ONE_HOUR_MS = 3600000;

export default async function globalSetup(): Promise<void> {
  const tmpRoot = os.tmpdir();
  sweepStaleTempDirs(tmpRoot, STALE_PREFIXES, ONE_HOUR_MS);
  const runDir = path.join(tmpRoot, `${TEST_RUN_DIR_PREFIX}${process.pid}-${Date.now()}`);
  mkdirSync(runDir, { recursive: true });
  process.env.DLA_TEST_RUN_DIR = runDir;
  // WHY TMPDIR too: many test files make folders of their own in os.tmpdir(), and a killed run never cleans them up. Inside
  // the run parent they go with it, whatever their names are.
  process.env.DLA_TEST_ORIGINAL_TMPDIR = process.env.TMPDIR ?? '';
  process.env.TMPDIR = runDir;
}
