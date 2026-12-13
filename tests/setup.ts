/**
 * Jest test setup file
 */

import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Set test environment
process.env.NODE_ENV = 'test';

// Hermetic changelog cache (TRDD-WVPL9C17 increment 4): without this, any test that reads the changelog through the default
// directory would write the developer's real cache folder (~/.cache/docs-librarian-cache/cc-changelog). One temp dir per test file,
// removed after it; tests that assert on cache files pass their own cacheDir option, which wins over this variable.
// WHY inside DLA_TEST_RUN_DIR (TRDD-09IQYO4G, GitHub issue 26): a killed or crashed run never reaches afterAll, and these dirs
// piled up in the user temp folder. Inside the run parent made by tests/global-setup.ts, globalTeardown removes them in one call
// and the next run's sweep removes a crashed run's parent. Fallback os.tmpdir() when unset (or gone), so a file still runs
// outside jest globalSetup.
const tempParent = process.env.DLA_TEST_RUN_DIR && existsSync(process.env.DLA_TEST_RUN_DIR) ? process.env.DLA_TEST_RUN_DIR : os.tmpdir();
const ccChangelogCacheDir = mkdtempSync(path.join(tempParent, 'apple-docs-cc-changelog-setup-'));
process.env.DOCS_LIBRARIAN_CC_CHANGELOG_CACHE_DIR = ccChangelogCacheDir;
// Same for the extended changelog cache (TRDD-JCCVRHSP): its own directory, never shared with the official one.
const ccExtendedChangelogCacheDir = mkdtempSync(path.join(tempParent, 'apple-docs-cc-extended-setup-'));
process.env.DOCS_LIBRARIAN_CC_EXTENDED_CHANGELOG_CACHE_DIR = ccExtendedChangelogCacheDir;
// Same for the docs corpus heading-map cache (TRDD-FG8GXGEF): its own directory, never the developer's real cache.
const ccDocsCorpusCacheDir = mkdtempSync(path.join(tempParent, 'apple-docs-cc-corpus-setup-'));
process.env.DOCS_LIBRARIAN_CC_DOCS_CORPUS_CACHE_DIR = ccDocsCorpusCacheDir;
// The cache root every other cache falls back to (src/utils/cache-root.ts): without this a test would write the developer's real
// ~/.cache/docs-librarian-cache (WWDC data, design downloads, default-location search reports).
const docsLibrarianCacheRoot = mkdtempSync(path.join(tempParent, 'docs-librarian-cache-setup-'));
process.env.DOCS_LIBRARIAN_CACHE_DIR = docsLibrarianCacheRoot;
afterAll(() => {
  rmSync(ccChangelogCacheDir, { recursive: true, force: true });
  rmSync(ccExtendedChangelogCacheDir, { recursive: true, force: true });
  rmSync(ccDocsCorpusCacheDir, { recursive: true, force: true });
  rmSync(docsLibrarianCacheRoot, { recursive: true, force: true });
});

// Hermetic Jev: selection is on by default when a provider key is in the environment (src/utils/jev-select.ts resolveJevBackend),
// so a developer shell with OPENROUTER_API_KEY would send tests to a live backend. Tests that need Jev set these variables
// themselves, per test or per call (explicit env objects).
// WHY always scrub, even with DOCS_LIBRARIAN_JEV_LIVE=1: a developer who exports the LIVE flag must not send the whole suite
// to the real key. The original values are kept in a frozen snapshot that only the by-hand live smoke
// (tests/utils/jev-select.test.ts) reads, and only when the flag is set.
declare global {
  // eslint-disable-next-line no-var
  var __JEV_LIVE_ENV__: Readonly<Record<string, string | undefined>>;
}
const JEV_ENV_NAMES = [
  'DOCS_LIBRARIAN_JEV_RERANK',
  'DOCS_LIBRARIAN_JEV_PROVIDER',
  'OPENROUTER_API_KEY',
  'TYPESAFE_API_KEY',
  'JEV_GATEWAY_API_KEY',
  'JEV_GATEWAY_URL',
];
globalThis.__JEV_LIVE_ENV__ = Object.freeze(Object.fromEntries(JEV_ENV_NAMES.map(name => [name, process.env[name]])));
for (const name of JEV_ENV_NAMES) {
  delete process.env[name];
}

// Mock console.error to avoid noise in tests
const originalConsoleError = console.error;

// plugin-version.ts reads the plugin version through import.meta, which ts-jest (CommonJS) cannot parse.
// The mock returns the REAL package.json version (the one source of truth), never a
// literal that could go stale; tests/index.test.ts asserts the same value and
// tests/standalone-bundle.test.ts exercises the real read against the real bundle.
jest.mock('../src/utils/plugin-version.js', () => ({
  getPluginVersion: () => (JSON.parse(readFileSync(path.resolve(__dirname, '../package.json'), 'utf8')) as { version: string }).version,
}));

beforeEach(() => {
  console.error = jest.fn();
});

afterEach(() => {
  console.error = originalConsoleError;
});

// Global test timeout: single source is jest.config.cjs testTimeout.

// Mock fetch for tests. The real one stays reachable as global.realFetch for the few tests
// that talk to a local in-process HTTP server (tests/utils/wwdc-data-install.test.ts).
(global as any).realFetch = global.fetch;
global.fetch = jest.fn();

// Helper to create mock fetch responses
(global as any).createMockResponse = (data: any, status = 200) => {
  return Promise.resolve({
    ok: status >= 200 && status < 300,
    status,
    statusText: status === 200 ? 'OK' : 'Error',
    json: () => Promise.resolve(data),
    text: () => Promise.resolve(typeof data === 'string' ? data : JSON.stringify(data)),
  } as Response);
};

// Helper to create mock fetch error
(global as any).createMockError = (message: string) => {
  return Promise.reject(new Error(message));
};