/**
 * One-time removal of the cache folders of earlier versions (user order 2026-12-03). Every path here lives in a temporary
 * directory: home, tmpdir (through env.TMPDIR), plugin data and the cache root are all passed explicitly, so the real home is never touched.
 */
import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DOCS_LIBRARIAN_CACHE_DIR_ENV, LEGACY_CLEANUP_MARKER_FILE } from '../../src/utils/constants.js';
import { cleanupLegacyCaches } from '../../src/utils/legacy-cache-cleanup.js';

let base: string;
let home: string;
let tmp: string;
let pluginData: string;
let xdg: string;
let root: string;
let env: NodeJS.ProcessEnv;

const touch = (dir: string, file = 'x.txt'): string => {
  mkdirSync(dir, { recursive: true });
  const target = path.join(dir, file);
  writeFileSync(target, 'data');
  return target;
};

/** Creates every legacy location and returns the folders the cleanup must remove. */
function makeLegacyFolders(): string[] {
  const legacy = [
    path.join(home, 'Library', 'Caches', 'apple-docs-mcp'),
    path.join(home, '.cache', 'apple-docs-mcp'),
    path.join(xdg, 'apple-docs-mcp'),
    path.join(tmp, 'apple-docs-mcp'),
    path.join(tmp, 'apple-docs-mcp-design-AAAAAA'),
    path.join(tmp, 'apple-docs-mcp-design-BBBBBB'),
    path.join(pluginData, 'wwdc-data'),
    path.join(home, '.claude', 'plugins', 'data', 'emasoft-apple-documentation-plugin-foo', 'wwdc-data'),
    path.join(home, '.claude', 'plugins', 'data', 'emasoft-apple-documentation-plugin-bar', 'wwdc-data'),
  ];
  for (const dir of legacy) {
    touch(path.join(dir, 'nested'));
  }
  return legacy;
}

beforeEach(() => {
  base = mkdtempSync(path.join(os.tmpdir(), 'legacy-cleanup-test-'));
  home = path.join(base, 'home');
  tmp = path.join(base, 'tmp');
  pluginData = path.join(base, 'plugin-data');
  xdg = path.join(base, 'xdg');
  root = path.join(home, '.cache', 'docs-librarian-cache');
  for (const dir of [home, tmp, pluginData, xdg]) {
    mkdirSync(dir, { recursive: true });
  }
  env = { TMPDIR: tmp, CLAUDE_PLUGIN_DATA: pluginData, XDG_CACHE_HOME: xdg, [DOCS_LIBRARIAN_CACHE_DIR_ENV]: root };
});
afterEach(() => {
  rmSync(base, { recursive: true, force: true });
});

describe('cleanupLegacyCaches', () => {
  it('removes every legacy location, writes the marker, and leaves siblings, the new cache root and the plugin data folder alone', async () => {
    const legacy = makeLegacyFolders();
    const survivors = [
      touch(path.join(home, 'Library', 'Caches', 'other-app')),
      touch(path.join(home, '.cache', 'other-tool')),
      touch(root, 'keep.txt'),
      touch(path.join(tmp, 'other-tool')),
      touch(path.join(tmp, 'apple-docs-mcp-unrelated-name')),
      touch(path.join(pluginData, 'other-data')),
      touch(path.join(home, '.claude', 'plugins', 'data', 'emasoft-apple-documentation-plugin-foo'), 'node_modules.json'),
      touch(path.join(home, '.claude', 'plugins', 'data', 'another-plugin', 'wwdc-data')),
    ];

    const removed = await cleanupLegacyCaches(env, home);

    expect([...removed].sort()).toEqual([...legacy].sort());
    for (const dir of legacy) {
      expect(existsSync(dir)).toBe(false);
    }
    for (const file of survivors) {
      expect(existsSync(file)).toBe(true);
    }
    expect(existsSync(pluginData)).toBe(true);
    const marker = readFileSync(path.join(root, LEGACY_CLEANUP_MARKER_FILE), 'utf8');
    expect(marker).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    for (const dir of legacy) {
      expect(marker).toContain(dir);
    }
  });

  it('runs once: with the marker present it removes nothing, even from a recreated legacy folder', async () => {
    const legacy = makeLegacyFolders();
    await cleanupLegacyCaches(env, home);
    const recreated = touch(legacy[1]);

    expect(await cleanupLegacyCaches(env, home)).toEqual([]);
    expect(existsSync(recreated)).toBe(true);
  });

  it('does not follow a symbolic link: the link is skipped and its target survives', async () => {
    const outside = path.join(base, 'outside');
    const precious = touch(outside, 'precious.txt');
    const link = path.join(home, 'Library', 'Caches', 'apple-docs-mcp');
    mkdirSync(path.dirname(link), { recursive: true });
    symlinkSync(outside, link, 'dir');

    const removed = await cleanupLegacyCaches(env, home);

    expect(removed).not.toContain(link);
    expect(existsSync(precious)).toBe(true);
    expect(existsSync(link)).toBe(true);
  });

  it('skips a legacy path that contains the cache root', async () => {
    const legacyRoot = path.join(home, '.cache', 'apple-docs-mcp', 'nested-root');
    touch(legacyRoot, 'keep.txt');

    const removed = await cleanupLegacyCaches({ ...env, [DOCS_LIBRARIAN_CACHE_DIR_ENV]: legacyRoot }, home);

    expect(removed).not.toContain(path.join(home, '.cache', 'apple-docs-mcp'));
    expect(existsSync(path.join(legacyRoot, 'keep.txt'))).toBe(true);
  });

  it('never throws, even when the cache root setting is invalid', async () => {
    makeLegacyFolders();

    await expect(cleanupLegacyCaches({ ...env, [DOCS_LIBRARIAN_CACHE_DIR_ENV]: 'relative/dir' }, home)).resolves.toEqual([]);
  });

  // WHY skipped as root: root ignores the read-only parent, so the removal would succeed
  // and the test could not make a candidate unremovable.
  const itUnlessRoot = process.getuid?.() === 0 ? it.skip : it;
  itUnlessRoot('writes no marker while a legacy folder cannot be removed, and a later run removes it and writes the marker', async () => {
    const parent = path.join(home, '.cache');
    const stuck = path.join(parent, 'apple-docs-mcp');
    touch(path.join(stuck, 'nested'));
    // WHY a read-only parent: removing a folder needs write permission on the folder that contains it, so this candidate fails to remove.
    chmodSync(parent, 0o500);
    try {
      await cleanupLegacyCaches(env, home);

      expect(existsSync(stuck)).toBe(true);
      expect(existsSync(path.join(root, LEGACY_CLEANUP_MARKER_FILE))).toBe(false);
    } finally {
      chmodSync(parent, 0o700);
    }

    const removed = await cleanupLegacyCaches(env, home);

    expect(removed).toContain(stuck);
    expect(existsSync(stuck)).toBe(false);
    expect(existsSync(path.join(root, LEGACY_CLEANUP_MARKER_FILE))).toBe(true);
  });
});
