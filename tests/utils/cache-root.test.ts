/**
 * One cache root for every cache (user order 2026-12-03): ~/.cache/docs-librarian-cache, moved by DOCS_LIBRARIAN_CACHE_DIR,
 * never the plugin data folder. These tests only compute paths; none of them creates a folder.
 */
import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';
import os from 'node:os';
import path from 'node:path';
import { resolveExtendedChangelogCacheDir } from '../../src/tools/cc-docs/cc-changelog-extended.js';
import { resolveChangelogCacheDir } from '../../src/tools/cc-docs/cc-docs-changelog-cache.js';
import { resolveReportsDir } from '../../src/tools/cc-docs/cc-docs-report.js';
import { resolveDocsCorpusCacheDir } from '../../src/tools/cc-docs/docs-corpus.js';
import { getDesignCacheDirectory } from '../../src/tools/design-docs.js';
import { resolveCacheRoot } from '../../src/utils/cache-root.js';
import {
  CC_CHANGELOG_CACHE_DIR_ENV,
  CC_DOCS_CORPUS_CACHE_DIR_ENV,
  CC_EXTENDED_CHANGELOG_CACHE_DIR_ENV,
  DOCS_LIBRARIAN_CACHE_DIR_ENV,
  WWDC_DATA,
} from '../../src/utils/constants.js';
import { getWWDCDataDirectory } from '../../src/utils/wwdc-data-source-path.js';

const SENTINEL_PLUGIN_DATA = path.join(os.tmpdir(), 'sentinel-home', '.claude', 'plugins', 'data', 'sentinel-plugin');
const DEFAULT_ROOT = path.join(os.homedir(), '.cache', 'docs-librarian-cache');
const MOVED_ROOT = path.join(os.tmpdir(), 'docs-librarian-root-test');

const TOUCHED = [
  DOCS_LIBRARIAN_CACHE_DIR_ENV,
  CC_CHANGELOG_CACHE_DIR_ENV,
  CC_EXTENDED_CHANGELOG_CACHE_DIR_ENV,
  CC_DOCS_CORPUS_CACHE_DIR_ENV,
  WWDC_DATA.DIR_ENV,
  'APPLE_DOCS_MCP_CACHE_DIR',
  'CLAUDE_PLUGIN_DATA',
  'XDG_CACHE_HOME',
];

let saved: Record<string, string | undefined>;
beforeEach(() => {
  // tests/setup.ts points these at temp folders; the cases below need them unset so the defaults show.
  saved = Object.fromEntries(TOUCHED.map(name => [name, process.env[name]]));
  for (const name of TOUCHED) {
    delete process.env[name];
  }
  process.env.CLAUDE_PLUGIN_DATA = SENTINEL_PLUGIN_DATA;
  process.env.XDG_CACHE_HOME = path.join(os.tmpdir(), 'sentinel-xdg');
});
afterEach(() => {
  for (const name of TOUCHED) {
    const value = saved[name];
    if (value === undefined) {
      delete process.env[name];
    } else {
      process.env[name] = value;
    }
  }
});

/** The five resolvers, each as a function of nothing, so a case can loop over them. */
const RESOLVERS: Array<[string, () => string, string]> = [
  ['WWDC data', () => getWWDCDataDirectory(), 'wwdc-data'],
  ['changelog cache', () => resolveChangelogCacheDir(), 'cc-changelog'],
  ['extended changelog cache', () => resolveExtendedChangelogCacheDir(), 'cc-changelog-extended'],
  ['docs corpus cache', () => resolveDocsCorpusCacheDir(), 'cc-docs-corpus'],
  ['design downloads', () => getDesignCacheDirectory(), 'design-docs'],
];

describe('resolveCacheRoot', () => {
  it('defaults to <home>/.cache/docs-librarian-cache on every platform, ignoring XDG_CACHE_HOME and CLAUDE_PLUGIN_DATA', () => {
    expect(resolveCacheRoot()).toBe(DEFAULT_ROOT);
    expect(resolveCacheRoot({})).toBe(DEFAULT_ROOT);
  });

  it('is moved by DOCS_LIBRARIAN_CACHE_DIR, and an empty value counts as unset', () => {
    expect(resolveCacheRoot({ [DOCS_LIBRARIAN_CACHE_DIR_ENV]: MOVED_ROOT })).toBe(MOVED_ROOT);
    expect(resolveCacheRoot({ [DOCS_LIBRARIAN_CACHE_DIR_ENV]: '' })).toBe(DEFAULT_ROOT);
  });

  it('rejects a relative DOCS_LIBRARIAN_CACHE_DIR, naming the variable', () => {
    expect(() => resolveCacheRoot({ [DOCS_LIBRARIAN_CACHE_DIR_ENV]: 'relative/dir' })).toThrow(/DOCS_LIBRARIAN_CACHE_DIR must be an absolute path/);
  });
});

describe('every resolver defaults to a folder under the cache root', () => {
  it.each(RESOLVERS)('%s: under the default root, never under .claude or CLAUDE_PLUGIN_DATA', (_name, resolve, subdir) => {
    const dir = resolve();
    expect(dir).toBe(path.join(DEFAULT_ROOT, ...(subdir === 'wwdc-data' ? [subdir, WWDC_DATA.VERSION] : [subdir])));
    expect(dir).not.toContain('.claude');
    expect(dir.startsWith(SENTINEL_PLUGIN_DATA)).toBe(false);
  });

  it.each(RESOLVERS)('%s: follows DOCS_LIBRARIAN_CACHE_DIR', (_name, resolve) => {
    process.env[DOCS_LIBRARIAN_CACHE_DIR_ENV] = MOVED_ROOT;
    const dir = resolve();
    expect(dir.startsWith(MOVED_ROOT + path.sep)).toBe(true);
    expect(dir).not.toContain('.claude');
    expect(dir.startsWith(SENTINEL_PLUGIN_DATA)).toBe(false);
  });

  it('puts the default-location search reports in <root>/reports/cc-docs-search, never in the os tmpdir or the plugin data folder', () => {
    const result = resolveReportsDir({ [DOCS_LIBRARIAN_CACHE_DIR_ENV]: MOVED_ROOT });
    expect(result).toEqual({ dir: path.join(MOVED_ROOT, 'reports', 'cc-docs-search'), source: 'tmp-default' });
    expect(resolveReportsDir({}).dir).toBe(path.join(DEFAULT_ROOT, 'reports', 'cc-docs-search'));
  });
});

describe('WWDC data folder order', () => {
  it('APPLE_DOCS_MCP_WWDC_DATA_DIR beats the cache root, and the cache root is used otherwise; the old APPLE_DOCS_MCP_CACHE_DIR is not read', () => {
    const local = path.join(os.tmpdir(), 'local-wwdc-copy');
    process.env.APPLE_DOCS_MCP_CACHE_DIR = path.join(os.tmpdir(), 'old-alias-root');
    process.env[DOCS_LIBRARIAN_CACHE_DIR_ENV] = MOVED_ROOT;
    process.env[WWDC_DATA.DIR_ENV] = local;
    expect(getWWDCDataDirectory()).toBe(local);
    delete process.env[WWDC_DATA.DIR_ENV];
    expect(getWWDCDataDirectory()).toBe(path.join(MOVED_ROOT, 'wwdc-data', WWDC_DATA.VERSION));
    delete process.env[DOCS_LIBRARIAN_CACHE_DIR_ENV];
    expect(getWWDCDataDirectory()).toBe(path.join(DEFAULT_ROOT, 'wwdc-data', WWDC_DATA.VERSION));
  });
});
