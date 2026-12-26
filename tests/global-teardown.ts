/**
 * jest globalTeardown (TRDD-09IQYO4G, GitHub issue 26): removes the run parent made by tests/global-setup.ts.
 *
 * WHY the basename check: DLA_TEST_RUN_DIR could be inherited from a developer shell; only a folder this setup
 * names (docs-librarian-test-run-...) is ever removed.
 */

import { rmSync } from 'node:fs';
import path from 'node:path';

export default async function globalTeardown(): Promise<void> {
  const runDir = process.env.DLA_TEST_RUN_DIR;
  if (runDir && path.basename(runDir).startsWith('docs-librarian-test-run-')) {
    rmSync(runDir, { recursive: true, force: true });
    // In watch mode the next run starts in this process: it must not make its run parent inside the folder removed here.
    if (process.env.DLA_TEST_ORIGINAL_TMPDIR) {
      process.env.TMPDIR = process.env.DLA_TEST_ORIGINAL_TMPDIR;
    } else {
      delete process.env.TMPDIR;
    }
  }
}
