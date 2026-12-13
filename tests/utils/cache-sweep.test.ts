/**
 * The age sweep of downloaded data (TRDD-3RYA5WEJ, owner rule 2026-12-12: downloaded data stays on disk at most 1 hour). Every path
 * lives in a temporary folder passed through an explicit env, so neither the real cache root nor this repository is touched.
 */
import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';
import { existsSync, lutimesSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { resolveCacheMaxAgeSeconds, sweepExpiredCache } from '../../src/utils/cache-sweep.js';
import { DOCS_LIBRARIAN_CACHE_DIR_ENV, DOCS_LIBRARIAN_CACHE_MAX_AGE_ENV, LEGACY_CLEANUP_MARKER_FILE } from '../../src/utils/constants.js';

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;

let base: string;
let root: string;
let project: string;
let outside: string;
let env: NodeJS.ProcessEnv;

const ageBy = (target: string, ms: number): void => {
  const when = new Date(Date.now() - ms);
  utimesSync(target, when, when);
};

/** Writes the file (creating its folder) and sets its mtime ageMs in the past. */
const file = (target: string, ageMs = 0): string => {
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, 'data');
  ageBy(target, ageMs);
  return target;
};

beforeEach(() => {
  const parent = process.env.DLA_TEST_RUN_DIR && existsSync(process.env.DLA_TEST_RUN_DIR) ? process.env.DLA_TEST_RUN_DIR : os.tmpdir();
  base = mkdtempSync(path.join(parent, 'cache-sweep-'));
  root = path.join(base, 'root');
  project = path.join(base, 'project');
  outside = path.join(base, 'outside');
  env = { [DOCS_LIBRARIAN_CACHE_DIR_ENV]: root, CLAUDE_PROJECT_DIR: project };
});

afterEach(() => {
  rmSync(base, { recursive: true, force: true });
});

describe('sweepExpiredCache', () => {
  it('deletes old files in every cache subfolder, keeps fresh ones, removes emptied folders and keeps the root files', async () => {
    const subfolders = ['cc-docs-corpus', 'cc-changelog', 'cc-changelog-extended', 'design-docs', path.join('reports', 'cc-docs-search'), path.join('reports', 'design-images')];
    const old = subfolders.map(sub => file(path.join(root, sub, 'old.txt'), 2 * HOUR_MS));
    const fresh = subfolders.map(sub => file(path.join(root, sub, 'fresh.txt'), 10 * MINUTE_MS));
    const emptied = path.join(root, 'cc-changelog', 'nested');
    file(path.join(emptied, 'old.md'), 2 * HOUR_MS);
    const onlyOld = path.join(root, 'design-docs-only-old');
    const marker = file(path.join(root, LEGACY_CLEANUP_MARKER_FILE), 5 * HOUR_MS);
    const unknown = file(path.join(root, 'not-a-cache-folder', 'old.txt'), 5 * HOUR_MS);
    mkdirSync(onlyOld);

    const result = await sweepExpiredCache({ env });

    for (const target of old) {
      expect(existsSync(target)).toBe(false);
    }
    for (const target of fresh) {
      expect(existsSync(target)).toBe(true);
    }
    expect(existsSync(emptied)).toBe(false);
    expect(existsSync(marker)).toBe(true);
    // Only the named subfolders are swept: a folder the cache root does not own is never touched.
    expect(existsSync(unknown)).toBe(true);
    expect(existsSync(onlyOld)).toBe(true);
    expect(readFileSync(path.join(root, '.gitignore'), 'utf8')).toBe('*\n');
    expect(result.filesRemoved).toBe(old.length + 1);
    expect(result.dirsRemoved).toBe(1);
  });

  it('removes a subfolder left empty and creates the root with its .gitignore when missing', async () => {
    file(path.join(root, 'cc-docs-corpus', 'llms-full.txt'), 2 * HOUR_MS);
    await sweepExpiredCache({ env });
    expect(existsSync(path.join(root, 'cc-docs-corpus'))).toBe(false);
    expect(existsSync(root)).toBe(true);

    rmSync(root, { recursive: true, force: true });
    await sweepExpiredCache({ env });
    expect(readFileSync(path.join(root, '.gitignore'), 'utf8')).toBe('*\n');
  });

  it('never overwrites an existing root .gitignore', async () => {
    file(path.join(root, '.gitignore'), 2 * HOUR_MS);
    await sweepExpiredCache({ env });
    expect(readFileSync(path.join(root, '.gitignore'), 'utf8')).toBe('data');
  });

  it('never follows an old symbolic link: the link and its target both stay', async () => {
    const target = file(path.join(outside, 'precious.txt'), 5 * HOUR_MS);
    const linkedDir = path.join(outside, 'dir');
    const inDir = file(path.join(linkedDir, 'precious.txt'), 5 * HOUR_MS);
    ageBy(linkedDir, 5 * HOUR_MS);
    mkdirSync(path.join(root, 'design-docs'), { recursive: true });
    const fileLink = path.join(root, 'design-docs', 'link.txt');
    const dirLink = path.join(root, 'design-docs', 'link-dir');
    symlinkSync(target, fileLink);
    symlinkSync(linkedDir, dirLink);
    const old = new Date(Date.now() - 5 * HOUR_MS);
    lutimesSync(fileLink, old, old);
    lutimesSync(dirLink, old, old);

    await sweepExpiredCache({ env });

    expect(existsSync(target)).toBe(true);
    expect(existsSync(inDir)).toBe(true);
    expect(existsSync(fileLink)).toBe(true);
    expect(existsSync(dirLink)).toBe(true);
  });

  it('respects DOCS_LIBRARIAN_CACHE_MAX_AGE_S', async () => {
    const ninetyMinutes = file(path.join(root, 'design-docs', 'a.pdf'), 90 * MINUTE_MS);
    await sweepExpiredCache({ env: { ...env, [DOCS_LIBRARIAN_CACHE_MAX_AGE_ENV]: '7200' } });
    expect(existsSync(ninetyMinutes)).toBe(true);
    await sweepExpiredCache({ env: { ...env, [DOCS_LIBRARIAN_CACHE_MAX_AGE_ENV]: '60' } });
    expect(existsSync(ninetyMinutes)).toBe(false);
  });

  it('uses the default of 3600 s for an unset, zero or invalid max age', () => {
    expect(resolveCacheMaxAgeSeconds({})).toBe(3600);
    for (const value of ['0', '-5', '1.5', 'abc', '', ' ']) {
      expect(resolveCacheMaxAgeSeconds({ [DOCS_LIBRARIAN_CACHE_MAX_AGE_ENV]: value })).toBe(3600);
    }
    expect(resolveCacheMaxAgeSeconds({ [DOCS_LIBRARIAN_CACHE_MAX_AGE_ENV]: '120' })).toBe(120);
  });

  it('removes a WWDC version folder whole when its newest entry is stale', async () => {
    const version = path.join(root, 'wwdc-data', 'v2');
    file(path.join(version, 'index.json'), 3 * HOUR_MS);
    file(path.join(version, 'videos', 'a.json'), 3 * HOUR_MS);
    file(path.join(version, '.complete'), 2 * HOUR_MS);
    ageBy(path.join(version, 'videos'), 3 * HOUR_MS);
    ageBy(version, 2 * HOUR_MS);

    const result = await sweepExpiredCache({ env });

    expect(existsSync(version)).toBe(false);
    expect(existsSync(path.join(root, 'wwdc-data'))).toBe(false);
    expect(result.wwdcVersionsRemoved).toBe(1);
  });

  it('keeps a fresh WWDC install whole even when tar restored old mtimes on its data files', async () => {
    const version = path.join(root, 'wwdc-data', 'v2');
    const index = file(path.join(version, 'index.json'), 400 * 24 * HOUR_MS);
    const video = file(path.join(version, 'videos', 'a.json'), 400 * 24 * HOUR_MS);
    ageBy(path.join(version, 'videos'), 400 * 24 * HOUR_MS);
    file(path.join(version, '.complete'), 5 * MINUTE_MS);
    ageBy(version, 400 * 24 * HOUR_MS);

    const result = await sweepExpiredCache({ env });

    expect(existsSync(index)).toBe(true);
    expect(existsSync(video)).toBe(true);
    expect(result.wwdcVersionsRemoved).toBe(0);
  });

  it('deletes only old report-named files in the project default report folder', async () => {
    const dir = path.join(project, 'reports_dev', 'cc-docs-search');
    const oldReport = file(path.join(dir, '20261201_101010+0100-hooks.md'), 2 * HOUR_MS);
    const freshReport = file(path.join(dir, '20261213_101010+0100-hooks-2.md'), 5 * MINUTE_MS);
    const oldOther = file(path.join(dir, 'notes.md'), 2 * HOUR_MS);
    const gitignore = file(path.join(dir, '.gitignore'), 2 * HOUR_MS);
    const explicit = file(path.join(base, 'explicit', '20261201_101010+0100-hooks.md'), 2 * HOUR_MS);

    const result = await sweepExpiredCache({ env: { ...env, DOCS_LIBRARIAN_REPORTS_DIR: path.dirname(explicit) } });

    expect(existsSync(oldReport)).toBe(false);
    expect(existsSync(freshReport)).toBe(true);
    expect(existsSync(oldOther)).toBe(true);
    expect(existsSync(gitignore)).toBe(true);
    expect(existsSync(explicit)).toBe(true);
    expect(result.reportsRemoved).toBe(1);
  });

  it('never throws, even for a relative cache root', async () => {
    await expect(sweepExpiredCache({ env: { [DOCS_LIBRARIAN_CACHE_DIR_ENV]: 'relative/root' } })).resolves.toMatchObject({ filesRemoved: 0 });
  });
});
