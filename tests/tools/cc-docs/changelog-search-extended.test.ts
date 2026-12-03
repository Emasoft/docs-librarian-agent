/**
 * TRDD-JCCVRHSP increment 3 step (b) — search_claude_code_changelog on the extended source: request validation, scope and pool.
 *
 * Fixtures are generated inline (a synthetic extended README plus release files). The only seam is ONE Response-level fetchImpl
 * routed by URL: the README, the release files and a recording fake Jev System One endpoint, with a REAL temp cache directory
 * per test. The real loader, item window builder, scope walk, scoring and cache code runs; no public network is used.
 */

import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AppError, ErrorType } from '../../../src/types/error.js';
import { readExtendedChangelog } from '../../../src/tools/cc-docs/cc-changelog-extended.js';
import { scoreExtendedChangelog, type ExtendedSearchOptions } from '../../../src/tools/cc-docs/cc-changelog-extended-search.js';
import { validateRequest } from '../../../src/tools/cc-docs/cc-docs-changelog.js';
import { searchClaudeCodeChangelog, validateSearchRequest, type ChangelogSearchRequest } from '../../../src/tools/cc-docs/cc-docs-changelog-search.js';
import { measureRow } from '../../../src/tools/cc-docs/cc-docs-pass2.js';
import { searchClaudeCodeChangelogSchema } from '../../../src/schemas/cc-docs.schema.js';
import { CC_EXTENDED_CHANGELOG_README_URL, CC_EXTENDED_CHANGELOG_RELEASES_BASE_URL, CC_EXTENDED_CHANGELOG_REPO_URL } from '../../../src/utils/constants.js';
import { jevScoreCache } from '../../../src/utils/cache.js';

const JEV_URL = 'https://openrouter.ai/api/v1/systemone';
const ENV = { DOCS_LIBRARIAN_JEV_PROVIDER: 'openrouter', OPENROUTER_API_KEY: 'test-key' }; // ubs:ignore -- fake test fixture, not a real secret
const BACK = '[Back to the changelog](../README.md#changelog)';
const SUGGESTION = 'Search fewer versions: pass latest N, a fromVersion/toVersion range or one version.';
const noSleep = (): Promise<void> => Promise.resolve();

interface VersionSpec {
  version: string;
  /** The item lines of the README block. */
  items: string[];
  /** Item lines only the release file has: a version with this is cut short in the README. */
  extra?: string[];
}

/** The README text: newest first, a cut-short block ends with its truncation link. */
function readmeOf(specs: VersionSpec[]): string {
  const blocks = specs.map(s => {
    const link = s.extra === undefined ? '' : `\n\n[All ${s.items.length + s.extra.length} changes in ${s.version}](releases/${s.version}.md)`;
    return `### ${s.version} ◆◆◇◇\n\n${s.items.join('\n')}${link}`;
  });
  return `# Changelog\n\n${blocks.join('\n\n---\n\n')}\n`;
}

const releaseOf = (s: VersionSpec): string => `# ${s.version} ◆◆◆◆\n\n${BACK}\n\n${[...s.items, ...(s.extra ?? [])].join('\n')}\n`;

/** n versions 2.1.200, 2.1.199, ... with three equal-size items each; `cutShort` gives every one a release file with one more item. */
function makeSpecs(n: number, cutShort: boolean): VersionSpec[] {
  return Array.from({ length: n }, (_, i) => {
    const version = `2.1.${200 - i}`;
    return {
      version,
      items: [1, 2, 3].map(k => `- 🟢 change ${k} of ${version}`),
      extra: cutShort ? [`- 🔴 extra item of ${version}`] : undefined,
    };
  });
}

interface SentRow {
  id: string;
  title: string;
  summary?: string;
  url?: string;
  evidence?: string;
}

/** The recording world: the fake GitHub raw server (ETags honoured) and the fake Jev, every request logged. */
function makeWorld(specs: VersionSpec[]) {
  const world = {
    readme: readmeOf(specs),
    releases: new Map(specs.filter(s => s.extra !== undefined).map(s => [s.version, releaseOf(s)])),
    /** When true the server bodies are junk under the SAME ETags: only a cached copy can then produce the real text. */
    junk: false,
    calls: [] as string[],
    rows: [] as SentRow[],
    fetchImpl: undefined as unknown as typeof fetch,
  };
  const answer = (body: string, etag: string, ifNoneMatch: string | undefined): Response =>
    ifNoneMatch === etag ? new Response(null, { status: 304 }) : new Response(world.junk ? 'junk' : body, { status: 200, headers: { 'Content-Type': 'text/plain; charset=utf-8', ETag: etag } });
  world.fetchImpl = ((input: string, init: RequestInit = {}): Promise<Response> => {
    const url = String(input);
    world.calls.push(url);
    const ifNoneMatch = (init.headers as Record<string, string> | undefined)?.['If-None-Match'];
    if (url === CC_EXTENDED_CHANGELOG_README_URL) {
      return Promise.resolve(answer(world.readme, '"r1"', ifNoneMatch));
    }
    if (url.startsWith(CC_EXTENDED_CHANGELOG_RELEASES_BASE_URL)) {
      const version = url.slice(CC_EXTENDED_CHANGELOG_RELEASES_BASE_URL.length).replace(/\.md$/, '');
      const body = world.releases.get(version);
      return Promise.resolve(body === undefined ? new Response('', { status: 404 }) : answer(body, `"e-${version}"`, ifNoneMatch));
    }
    if (url.startsWith(JEV_URL)) {
      const body = JSON.parse(init.body as string) as { state: { rows: SentRow[] } };
      const answers: Record<string, unknown> = {};
      for (const row of body.state.rows) {
        world.rows.push(row);
        answers[`${row.id}.match`] = { type: 'noul', noul: 0.9 };
      }
      return Promise.resolve(new Response(JSON.stringify({ answers, usage: { input_tokens: 10 }, cost: 0.0001 }), { status: 200 }));
    }
    return Promise.resolve(new Response('', { status: 404 }));
  }) as unknown as typeof fetch;
  return world;
}

type World = ReturnType<typeof makeWorld>;

async function failure(promise: Promise<unknown>): Promise<AppError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof AppError) {
      return error;
    }
    throw error;
  }
  throw new Error('expected the call to fail');
}

function thrown(run: () => unknown): AppError {
  try {
    run();
  } catch (error) {
    if (error instanceof AppError) {
      return error;
    }
    throw error;
  }
  throw new Error('expected the call to fail');
}

describe('TRDD-JCCVRHSP increment 3 (b): the search request', () => {
  it.each([
    ['tags', { tags: ['VSCode'] }],
    ['categories', { categories: ['Fixed'] }],
    ['fromDate', { fromDate: '2026-01-01' }],
  ] as [string, ChangelogSearchRequest][])('%s with extended: the search and the read side raise the same message', (_name, extra) => {
    const search = thrown(() => validateSearchRequest({ source: 'extended', latest: 1, ...extra }));
    const read = thrown(() => validateRequest({ source: 'extended', latest: 1, ...extra }));
    expect(search.type).toBe(ErrorType.INVALID_INPUT);
    expect(search.message).toBe(read.message);
    expect(search.suggestions).toEqual(read.suggestions);
  });

  it('badges with official: the search and the read side raise the same message', () => {
    const search = thrown(() => validateSearchRequest({ source: 'official', badges: ['documented'] }));
    const read = thrown(() => validateRequest({ source: 'official', latest: 1, badges: ['documented'] }));
    expect(search.message).toBe(read.message);
    expect(search.suggestions).toEqual(read.suggestions);
  });

  it.each(['official', 'extended'] as const)('page is rejected on search with source %s: paging is read-side only', source => {
    const error = thrown(() => validateSearchRequest({ source, page: 1 }));
    expect(error.type).toBe(ErrorType.INVALID_INPUT);
    expect(error.message).toContain('paging is read-side only');
    expect(error.suggestions?.join(' ')).toContain('get_claude_code_changelog');
  });

  it('accepts badges and every version mode with extended', () => {
    expect(() => validateSearchRequest({ source: 'extended', badges: ['documented', 'undocumented'] })).not.toThrow();
    expect(() => validateSearchRequest({ source: 'extended', allVersions: true })).not.toThrow();
    expect(() => validateSearchRequest({ source: 'extended', fromVersion: '2.1.190', toVersion: '2.1.195' })).not.toThrow();
  });

  it('the tool schema gains source (default official) and badges', () => {
    expect(searchClaudeCodeChangelogSchema.parse({ query: 'q' }).source).toBe('official');
    const parsed = searchClaudeCodeChangelogSchema.parse({ query: 'q', source: 'extended', badges: ['wrong-version'] });
    expect(parsed.source).toBe('extended');
    expect(parsed.badges).toEqual(['wrong-version']);
    expect(() => searchClaudeCodeChangelogSchema.parse({ query: 'q', badges: ['nope'] })).toThrow();
  });

  it('searchClaudeCodeChangelog answers an extended request from the extended changelog (step c)', async () => {
    // WHY its own cache directory: this describe has none, and a search without one would write the platform cache.
    const cacheDir = mkdtempSync(path.join(os.tmpdir(), 'apple-docs-cc-extended-search-'));
    jevScoreCache.clear();
    try {
      const world = makeWorld(makeSpecs(2, false));
      const text = await searchClaudeCodeChangelog('effort', { source: 'extended', latest: 1 }, { env: ENV, fetchImpl: world.fetchImpl, sleep: noSleep, cacheDir });
      expect(text).toContain(CC_EXTENDED_CHANGELOG_REPO_URL);
      expect(text).toContain('Searched version 2.1.200');
      expect(text).toContain('get_claude_code_changelog {"version": "2.1.200", "source": "extended", "page": 1}');
      expect(world.calls).toContain(CC_EXTENDED_CHANGELOG_README_URL);
    } finally {
      rmSync(cacheDir, { recursive: true, force: true });
    }
  });
});

describe('TRDD-JCCVRHSP increment 3 (b): the extended scored pool', () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(path.join(os.tmpdir(), 'apple-docs-cc-extended-search-'));
    jevScoreCache.clear();
  });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  const run = (world: World, request: ChangelogSearchRequest = {}, opts: ExtendedSearchOptions = {}) =>
    scoreExtendedChangelog('effort', { source: 'extended', ...request }, { env: ENV, fetchImpl: world.fetchImpl, sleep: noSleep, cacheDir: dir, ...opts });
  const releaseCalls = (world: World): string[] => world.calls.filter(u => u.startsWith(CC_EXTENDED_CHANGELOG_RELEASES_BASE_URL)).map(u => u.slice(CC_EXTENDED_CHANGELOG_RELEASES_BASE_URL.length));

  it('rejects a request whose source is not extended', async () => {
    const error = await failure(scoreExtendedChangelog('q', {}, { env: ENV }));
    expect(error.type).toBe(ErrorType.INVALID_INPUT);
  });

  it('default scope stops at the newest 50 versions, says why, and names the first version it left out', async () => {
    const world = makeWorld(makeSpecs(60, false));
    const { scored, scope } = await run(world);
    expect(scope.defaultScope).toBe(true);
    expect(scope.searched).toHaveLength(50);
    expect(scope.searched[0].version).toBe('2.1.200');
    expect(scope.searched[49].version).toBe('2.1.151');
    expect(scope.allBlocks).toHaveLength(60);
    expect(scope.stoppedBy).toBe('count');
    expect(scope.nextOlder).toBe('2.1.150');
    expect(scope.readmeEtag).toBe('"r1"');
    expect(scored).toHaveLength(50);
    expect(scored[0].payload).toMatchObject({ version: '2.1.200', windowIndex: 1, windowCount: 1, label: 'window 1/1' });
    expect(world.rows).toHaveLength(50);
    expect(releaseCalls(world)).toEqual([]);
  });

  it('builds the Jev row like the official path, with the extended title and the repository URL and no summary', async () => {
    const world = makeWorld(makeSpecs(2, false));
    await run(world);
    const row = world.rows.find(r => r.title.includes('2.1.200'));
    expect(row).toMatchObject({ title: 'Claude Code extended changelog > 2.1.200 (window 1/1)', url: CC_EXTENDED_CHANGELOG_REPO_URL });
    expect(row?.evidence).toBe(['- 🟢 change 1 of 2.1.200', '- 🟢 change 2 of 2.1.200', '- 🟢 change 3 of 2.1.200'].join('\n'));
    expect(row).not.toHaveProperty('summary');
  });

  it('a default scope that covers every version reports no early stop', async () => {
    const { scope } = await run(makeWorld(makeSpecs(4, false)));
    expect(scope.searched).toHaveLength(4);
    expect(scope.stoppedBy).toBeNull();
    expect(scope.nextOlder).toBeNull();
  });

  it('default scope stops before the first version that would pass the window cap, fetching only the versions it looked at', async () => {
    const world = makeWorld(makeSpecs(10, true));
    const { scope, scored } = await run(world, {}, { maxWindows: 4 });
    expect(scope.searched.map(b => b.version)).toEqual(['2.1.200', '2.1.199', '2.1.198', '2.1.197']);
    expect(scope.stoppedBy).toBe('cap');
    expect(scope.nextOlder).toBe('2.1.196');
    expect(scored).toHaveLength(4);
    // The four searched versions plus the one that did not fit, which had to be fetched to be measured; never the other five.
    expect(releaseCalls(world)).toEqual(['2.1.200.md', '2.1.199.md', '2.1.198.md', '2.1.197.md', '2.1.196.md']);
  });

  it('default scope stops before the first version that would pass the payload cap', async () => {
    const world = makeWorld(makeSpecs(10, false));
    await run(world, { latest: 1 });
    const oneRow = measureRow(world.rows[0]);
    jevScoreCache.clear();
    world.rows.length = 0;
    const { scope } = await run(world, {}, { payloadCapBytes: 3 * oneRow + 5 });
    expect(scope.searched.map(b => b.version)).toEqual(['2.1.200', '2.1.199', '2.1.198']);
    expect(scope.stoppedBy).toBe('cap');
    expect(scope.nextOlder).toBe('2.1.197');
    expect(world.rows).toHaveLength(3);
  });

  it('throws INVALID_INPUT naming the newest version and its size when it alone is over a cap, before any Jev request', async () => {
    const world = makeWorld(makeSpecs(5, false));
    const error = await failure(run(world, {}, { payloadCapBytes: 10 }));
    expect(error.type).toBe(ErrorType.INVALID_INPUT);
    expect(error.message).toMatch(/the newest version 2\.1\.200 alone is 1 windows and \d+ B, above the pool cap \(1024 windows, 10 B\)/);
    expect(world.rows).toHaveLength(0);
  });

  it('an explicit scope is built whole and an over-cap pool gets the pool error with the extended suggestion', async () => {
    const world = makeWorld(makeSpecs(5, false));
    const error = await failure(run(world, { latest: 3 }, { payloadCapBytes: 10 }));
    expect(error.type).toBe(ErrorType.INVALID_INPUT);
    expect(error.message).toContain('Claude Code extended changelog search: the pool payload is');
    expect(error.message).toContain('above the cap (10 B)');
    expect(error.suggestions).toEqual([SUGGESTION]);
    expect(world.rows).toHaveLength(0);
  });

  it('fetches only the cut-short versions of an explicit range, and only that range is searched', async () => {
    const world = makeWorld(makeSpecs(10, true));
    const { scope, scored } = await run(world, { fromVersion: '2.1.193', toVersion: '2.1.195' });
    expect(scope.searched.map(b => b.version)).toEqual(['2.1.195', '2.1.194', '2.1.193']);
    expect(scope.defaultScope).toBe(false);
    expect(scope.stoppedBy).toBeNull();
    expect(scope.nextOlder).toBeNull();
    expect(scope.allBlocks).toHaveLength(10);
    expect(releaseCalls(world)).toEqual(['2.1.195.md', '2.1.194.md', '2.1.193.md']);
    // The windows are built from the expanded text: the release-file-only item is in the rows.
    expect(scored.map(s => s.payload.text).every(t => t.includes('extra item of'))).toBe(true);
  });

  it('a version outside the coverage fails with the read side coverage error, before any Jev request', async () => {
    const world = makeWorld(makeSpecs(3, false));
    const error = await failure(run(world, { version: '2.1.50' }));
    expect(error.type).toBe(ErrorType.NOT_FOUND);
    expect(error.message).toContain('Version 2.1.50 is not in the extended changelog.');
    expect(world.rows).toHaveLength(0);
  });

  it('allVersions searches every version', async () => {
    const { scope } = await run(makeWorld(makeSpecs(7, false)), { allVersions: true });
    expect(scope.searched).toHaveLength(7);
    expect(scope.defaultScope).toBe(false);
  });

  it('applies badges before windowing: the filtered version is one window of the kept items only', async () => {
    const big = (badge: string, tag: string): string => `- ${badge} ${tag} ${'x'.repeat(4000)}`;
    const spec: VersionSpec = { version: '2.1.200', items: [big('🟢', 'first'), big('🟢', 'second'), '- 🔴 small undocumented item'] };
    const unfiltered = await run(makeWorld([spec]));
    expect(unfiltered.scored.length).toBeGreaterThan(1);
    jevScoreCache.clear();
    const world = makeWorld([spec]);
    const filtered = await run(world, { badges: ['undocumented'] });
    expect(filtered.scored.map(s => s.payload.text)).toEqual(['- 🔴 small undocumented item']);
    expect(filtered.scored[0].payload.windowCount).toBe(1);
    expect(world.rows.map(r => r.evidence)).toEqual(['- 🔴 small undocumented item']);
  });

  it('a badges filter that drops every item leaves an empty pool, which is an error', async () => {
    const world = makeWorld(makeSpecs(3, false));
    const error = await failure(run(world, { badges: ['undocumented'] }));
    expect(error.type).toBe(ErrorType.INVALID_INPUT);
    expect(error.message).toContain('found no scoring windows');
    expect(world.rows).toHaveLength(0);
  });

  it('the cache written through the onBlock path is read back by readExtendedChangelog', async () => {
    const world = makeWorld(makeSpecs(5, true));
    await run(world, { latest: 2 });
    expect(readdirSync(dir).sort()).toEqual(['README.md', 'manifest.json', 'release_2_1_199.md', 'release_2_1_200.md']);
    // Same ETags, junk bodies: a 304 can only be answered from the cache the search wrote, and a missing copy would fail the read.
    world.junk = true;
    world.calls.length = 0;
    const text = await readExtendedChangelog({ source: 'extended', fromVersion: '2.1.199', toVersion: '2.1.200' }, { fetchImpl: world.fetchImpl, cacheDir: dir });
    expect(text).toContain('- 🔴 extra item of 2.1.200');
    expect(text).toContain('- 🔴 extra item of 2.1.199');
    expect(releaseCalls(world)).toEqual(['2.1.200.md', '2.1.199.md']);
  });
});
