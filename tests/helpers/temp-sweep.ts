/**
 * Stale temp-folder sweep for the test run (TRDD-09IQYO4G, GitHub issue 26).
 *
 * WHY: tests/setup.ts makes its temp folders per test file and removes them in afterAll, but a killed or crashed
 * run never reaches afterAll, so the folders piled up in the user temp folder (91 were found). jest globalSetup
 * calls this at the start of every run to remove such leftovers.
 *
 * Safety: only DIRECT children of root are considered, only names that start with one of the given prefixes, only
 * entries older than maxAgeMs (so a concurrent run, whose folders are fresh, is left alone), and never a symlink
 * (lstat, not stat: a link is skipped, its target is never followed). It never throws: a throw in globalSetup would
 * fail the whole run, and a concurrent run may delete the same entry while this walks the folder.
 */

import { lstatSync, readdirSync, rmSync } from 'node:fs';
import path from 'node:path';

export function sweepStaleTempDirs(root: string, prefixes: string[], maxAgeMs: number, now = Date.now()): string[] {
  let names: string[];
  try {
    names = readdirSync(root);
  } catch {
    return [];
  }
  const removed: string[] = [];
  for (const name of names) {
    if (!prefixes.some(prefix => prefix.length > 0 && name.startsWith(prefix))) {
      continue;
    }
    const target = path.join(root, name);
    try {
      const info = lstatSync(target);
      if (info.isSymbolicLink()) {
        continue;
      }
      if (now - info.mtimeMs <= maxAgeMs) {
        continue;
      }
      rmSync(target, { recursive: true, force: true });
      removed.push(name);
    } catch {
      // Gone already (a concurrent run removed it) or not removable: leave it for a later sweep.
    }
  }
  return removed;
}
