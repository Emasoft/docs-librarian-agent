/**
 * TRDD-WVPL9C17 increment 4 — per-version changelog cache with a conditional fetch.
 *
 * Seam: ONE Response-level fetchImpl routed by URL (the index and the changelog page), the same pattern as
 * changelog-search.test.ts; the real fetch, strip, split, cache and conditional-request code runs. The fake server honours
 * If-Modified-Since (304 with no body when the header equals its Last-Modified). The cache directory is a REAL temp
 * directory per test, removed in afterEach. No public network is used.
 *
 * Page: 8 synthetic blocks 2.1.310 to 2.1.303, so there are versions older than the newest 4 (2.1.306 to 2.1.303).
 */

import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AppError, ErrorType } from '../../../src/types/error.js';
import { readClaudeCodeChangelog, type ChangelogBlock } from '../../../src/tools/cc-docs/cc-docs-changelog.js';
import { assertSelectedHaveText } from '../../../src/tools/cc-docs/cc-docs-changelog-cache.js';
import { logger } from '../../../src/utils/logger.js';
import { CC_DOCS_CHANGELOG_URL } from '../../../src/utils/constants.js';

const INDEX_FIXTURE = readFileSync(path.join(__dirname, '../../fixtures/cc-docs-index-llms-20261019.txt'), 'utf8');
const INDEX_URL = 'https://code.claude.com/docs/llms.txt';
const INDEX_TEXT = `${INDEX_FIXTURE}\n## Changelog test\n\n- [Changelog](${CC_DOCS_CHANGELOG_URL}): release notes\n`;
const VERSIONS = ['2.1.310', '2.1.309', '2.1.308', '2.1.307', '2.1.306', '2.1.305', '2.1.304', '2.1.303'];
const LM1 = 'Fri, 30 Oct 2026 10:00:00 GMT';
const LM2 = 'Sat, 31 Oct 2026 10:00:00 GMT';
const LM3 = 'Sun, 01 Nov 2026 10:00:00 GMT';

const block = (version: string, extra = ''): string => `**${version}**\n\nOctober 1, 2026\n\n- change in ${version}${extra}\n`;
const pageOf = (versions: string[], extras: Record<string, string> = {}): string =>
  `# Claude Code changelog\n\n${versions.map(v => block(v, extras[v] ?? '')).join('\n')}`;
const sha = (text: string): string => createHash('sha256').update(text, 'utf8').digest('hex');

type Mode = 'ok' | 'http500' | 'always304' | 'reject';

/** The fake docs server: mutable page and Last-Modified, a request log, and a count of 200 page bodies served. */
function makeWorld(page: string, lastModified: string | null = LM1) {
  const world = {
    page,
    lastModified,
    mode: 'ok' as Mode,
    /** Every changelog-page request, with the If-Modified-Since it carried. */
    calls: [] as { ifModifiedSince: string | undefined }[],
    served200: 0,
    fetchImpl: undefined as unknown as typeof fetch,
  };
  world.fetchImpl = ((input: string, init: RequestInit = {}): Promise<Response> => {
    const url = String(input);
    if (url.startsWith(INDEX_URL)) {
      return Promise.resolve(new Response(INDEX_TEXT, { status: 200, headers: { 'Content-Type': 'text/plain; charset=utf-8' } }));
    }
    if (!url.startsWith(CC_DOCS_CHANGELOG_URL)) {
      return Promise.resolve(new Response('', { status: 404 }));
    }
    const ims = (init.headers as Record<string, string> | undefined)?.['If-Modified-Since'];
    world.calls.push({ ifModifiedSince: ims });
    if (world.mode === 'reject') {
      return Promise.reject(new Error('connection reset'));
    }
    if (world.mode === 'http500') {
      return Promise.resolve(new Response('boom', { status: 500 }));
    }
    if (world.mode === 'always304' || (ims !== undefined && ims === world.lastModified)) {
      return Promise.resolve(new Response(null, { status: 304 }));
    }
    world.served200++;
    const headers: Record<string, string> = { 'Content-Type': 'text/plain; charset=utf-8' };
    if (world.lastModified !== null) {
      headers['Last-Modified'] = world.lastModified;
    }
    return Promise.resolve(new Response(world.page, { status: 200, headers }));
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

describe('TRDD-WVPL9C17 increment 4 — changelog cache', () => {
  let dir: string;
  let warn: jest.SpyInstance;

  beforeEach(() => {
    dir = mkdtempSync(path.join(os.tmpdir(), 'apple-docs-cc-changelog-'));
    // A spy that records and silences; the behaviour under test is whether and with what it is called.
    warn = jest.spyOn(logger, 'warn').mockImplementation(() => undefined);
  });
  afterEach(() => {
    warn.mockRestore();
    rmSync(dir, { recursive: true, force: true });
  });

  const read = (world: World, request: Parameters<typeof readClaudeCodeChangelog>[0], cacheDir: string = dir): Promise<string> =>
    readClaudeCodeChangelog(request, { fetchImpl: world.fetchImpl, cacheDir });
  const manifest = (): { lastModified: string | null; bodySha256: string; versions: { version: string; dateLine: string; sha256: string }[] } =>
    JSON.parse(readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
  const file = (version: string): string => path.join(dir, `ver_${version.replaceAll('.', '_')}.md`);

  it('first-run: no manifest sends no If-Modified-Since, writes files for versions older than the newest 4 only, and a manifest of all versions', async () => {
    const world = makeWorld(pageOf(VERSIONS));
    const out = await read(world, { latest: 2 });
    expect(out).toContain('change in 2.1.310');
    expect(world.calls).toEqual([{ ifModifiedSince: undefined }]);
    for (const v of ['2.1.306', '2.1.305', '2.1.304', '2.1.303']) {
      expect(readFileSync(file(v), 'utf8')).toBe(block(v).trimEnd());
    }
    for (const v of ['2.1.310', '2.1.309', '2.1.308', '2.1.307']) {
      expect(existsSync(file(v))).toBe(false);
    }
    const m = manifest();
    expect(m.lastModified).toBe(LM1);
    expect(m.versions.map(e => e.version)).toEqual(VERSIONS);
    expect(m.versions[0].dateLine).toBe('October 1, 2026');
    expect(m.versions[5].sha256).toBe(sha(block('2.1.305').trimEnd()));
    expect(JSON.stringify(m)).not.toContain('change in');
  });

  it('304-older-range: a range wholly older than the newest 4 is sent conditionally, answered 304 and served from the files with the same output', async () => {
    const world = makeWorld(pageOf(VERSIONS));
    await read(world, { latest: 1 });
    const second = await read(world, { version: '2.1.304' });
    expect(world.calls).toHaveLength(2);
    expect(world.calls[1].ifModifiedSince).toBe(LM1);
    expect(world.served200).toBe(1);
    const refDir = mkdtempSync(path.join(os.tmpdir(), 'apple-docs-cc-changelog-ref-'));
    let reference: string;
    try {
      reference = await read(makeWorld(pageOf(VERSIONS)), { version: '2.1.304' }, refDir);
    } finally {
      rmSync(refDir, { recursive: true, force: true });
    }
    expect(second).toBe(reference);
    expect(second).toContain('change in 2.1.304');
    // header: total and newest come from the manifest, which a 304 proves identical to the page.
    expect(second).toContain('2.1.310');
  });

  it('304-filtered-older-range: a tag and a category filtered older-range query returns the same blocks and bullets on a 304 as on a 200', async () => {
    // BLOCKER 9b5b809 review: the plan must not depend on block text (stubs have none), so a filter cannot turn a 304 into "no matches".
    const bulletBlock = (v: string): string => `**${v}**\n\nOctober 1, 2026\n\n**Added**\n\n* \\[VSCode] vscode thing in ${v}\n* plain thing in ${v}\n\n**Fixed**\n\n* \\[CLI] cli fix in ${v}\n`;
    const page = `# Claude Code changelog\n\n${VERSIONS.map(bulletBlock).join('\n')}`;
    const request = { fromVersion: '2.1.303', toVersion: '2.1.306', tags: ['VSCode'], categories: ['Added'] };
    const world = makeWorld(page);
    const first = await read(world, request);
    const second = await read(world, request);
    expect(world.calls[1].ifModifiedSince).toBe(LM1);
    expect(world.served200).toBe(1);
    expect(second).toBe(first);
    expect(second).toContain('vscode thing in 2.1.304');
    expect(second).not.toContain('plain thing');
    expect(second).not.toContain('cli fix');
  });

  it('newest4-always-unconditional: a range with a newest-4 version sends no If-Modified-Since and is parsed from the new body, never from a file', async () => {
    const world = makeWorld(pageOf(VERSIONS));
    await read(world, { latest: 1 });
    world.page = pageOf(VERSIONS, { '2.1.309': ' EDITED AFTER RELEASE' });
    const out = await read(world, { version: '2.1.309' });
    expect(world.calls[1].ifModifiedSince).toBeUndefined();
    expect(out).toContain('EDITED AFTER RELEASE');
    expect(existsSync(file('2.1.309'))).toBe(false);
    // The default-style range (latest N) includes the newest 4 too.
    await read(world, { latest: 8 });
    expect(world.calls[2].ifModifiedSince).toBeUndefined();
  });

  it('request count: every path sends exactly one changelog-page request per call', async () => {
    const world = makeWorld(pageOf(VERSIONS));
    await read(world, { latest: 3 });
    await read(world, { version: '2.1.305' });
    await read(world, { fromVersion: '2.1.303', toVersion: '2.1.306' });
    await read(world, { latest: 8 });
    expect(world.calls).toHaveLength(4);
  });

  it('200-refresh: a conditional request answered 200 rewrites the changed file and manifest hash; a new release writes the version that became 5th', async () => {
    const world = makeWorld(pageOf(VERSIONS));
    await read(world, { latest: 1 });
    world.page = pageOf(VERSIONS, { '2.1.304': ' REVISED' });
    world.lastModified = LM2;
    const out = await read(world, { version: '2.1.304' });
    expect(world.calls[1].ifModifiedSince).toBe(LM1);
    expect(out).toContain('REVISED');
    const revised = readFileSync(file('2.1.304'), 'utf8');
    expect(revised).toContain('REVISED');
    expect(manifest().versions.find(e => e.version === '2.1.304')?.sha256).toBe(sha(revised));
    expect(manifest().lastModified).toBe(LM2);

    expect(existsSync(file('2.1.307'))).toBe(false);
    world.page = pageOf(['2.1.311', ...VERSIONS], { '2.1.304': ' REVISED' });
    world.lastModified = LM3;
    await read(world, { version: '2.1.306' });
    expect(world.calls[2].ifModifiedSince).toBe(LM2);
    expect(existsSync(file('2.1.307'))).toBe(true);
    expect(existsSync(file('2.1.308'))).toBe(false);
    expect(manifest().versions[0].version).toBe('2.1.311');
    expect(manifest().versions).toHaveLength(9);
  });

  it('stale-plan: a version missing from the manifest is a plan error, so ONE unconditional request is sent and the fresh page answers', async () => {
    const world = makeWorld(pageOf(VERSIONS));
    await read(world, { latest: 1 });
    world.page = pageOf(['2.1.311', ...VERSIONS]);
    world.lastModified = LM2;
    const out = await read(world, { version: '2.1.311' });
    expect(world.calls).toHaveLength(2);
    expect(world.calls[1].ifModifiedSince).toBeUndefined();
    expect(out).toContain('change in 2.1.311');
    // A genuinely missing version surfaces the real select() error from the fresh body, after one request.
    const error = await failure(read(world, { version: '9.9.9' }));
    expect(error.type).toBe(ErrorType.NOT_FOUND);
    expect(world.calls).toHaveLength(3);
  });

  it.each<[Mode]>([['http500'], ['reject']])('fail-fast (%s): a failed request after the plan throws and no cached text is returned although the files exist', async mode => {
    const world = makeWorld(pageOf(VERSIONS));
    await read(world, { latest: 1 });
    world.mode = mode;
    const error = await failure(read(world, { version: '2.1.304' }));
    expect(error.type).toBe(ErrorType.NETWORK_ERROR);
    expect(existsSync(file('2.1.304'))).toBe(true);
  });

  it('304-to-unconditional: a server answering 304 to a request without If-Modified-Since fails the call', async () => {
    const world = makeWorld(pageOf(VERSIONS));
    world.mode = 'always304';
    const error = await failure(read(world, { latest: 1 }));
    expect(error.type).toBe(ErrorType.NETWORK_ERROR);
    expect(error.message).toContain('304');
  });

  describe('cold start: bad cache state found before the request', () => {
    const prime = async (): Promise<World> => {
      const world = makeWorld(pageOf(VERSIONS));
      await read(world, { latest: 1 });
      return world;
    };
    const expectColdStart = async (world: World): Promise<void> => {
      warn.mockClear();
      const before = world.calls.length;
      const out = await read(world, { version: '2.1.304' });
      expect(world.calls).toHaveLength(before + 1);
      expect(world.calls[before].ifModifiedSince).toBeUndefined();
      expect(out).toContain('change in 2.1.304');
      expect(warn).toHaveBeenCalledTimes(1);
      expect(readFileSync(file('2.1.304'), 'utf8')).toBe(block('2.1.304').trimEnd());
      expect(manifest().versions).toHaveLength(8);
    };

    it('a corrupt manifest: one unconditional request, cache rewritten, one log line', async () => {
      const world = await prime();
      writeFileSync(path.join(dir, 'manifest.json'), '{ not json');
      await expectColdStart(world);
    });

    it('a manifest with the wrong shape', async () => {
      const world = await prime();
      writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify({ lastModified: LM1, bodySha256: 'x', versions: [] }));
      await expectColdStart(world);
    });

    it('a missing planned file', async () => {
      const world = await prime();
      rmSync(file('2.1.304'));
      await expectColdStart(world);
    });

    it('a planned file whose sha256 differs from the manifest', async () => {
      const world = await prime();
      writeFileSync(file('2.1.304'), 'tampered');
      await expectColdStart(world);
    });
  });

  it('body-hash-guard: a 200 with the same Last-Modified but a different body warns once, stores lastModified null, and disables conditional requests', async () => {
    const world = makeWorld(pageOf(VERSIONS));
    await read(world, { latest: 1 });
    expect(warn).not.toHaveBeenCalled();
    const oldBodySha = manifest().bodySha256;
    world.page = pageOf(VERSIONS, { '2.1.309': ' CHANGED' });
    await read(world, { latest: 1 });
    expect(warn).toHaveBeenCalledTimes(1);
    const message = String(warn.mock.calls[0][0]);
    expect(message).toContain(oldBodySha);
    expect(message).toContain(manifest().bodySha256);
    expect(message).toContain(LM1);
    expect(message).toContain(dir);
    expect(manifest().lastModified).toBeNull();
    // lastModified null: the next older-range read is unconditional (and the cold-start log line is the only new warn).
    await read(world, { version: '2.1.304' });
    expect(world.calls[2].ifModifiedSince).toBeUndefined();
  });

  it('body-hash-guard: a different Last-Modified with a different body does not warn', async () => {
    const world = makeWorld(pageOf(VERSIONS));
    await read(world, { latest: 1 });
    world.page = pageOf(VERSIONS, { '2.1.309': ' CHANGED' });
    world.lastModified = LM2;
    await read(world, { latest: 1 });
    expect(warn).not.toHaveBeenCalled();
    expect(manifest().lastModified).toBe(LM2);
  });

  it('a server without Last-Modified stores lastModified null and never sends a conditional request', async () => {
    const world = makeWorld(pageOf(VERSIONS), null);
    await read(world, { latest: 1 });
    expect(manifest().lastModified).toBeNull();
    await read(world, { version: '2.1.304' });
    expect(world.calls[1].ifModifiedSince).toBeUndefined();
  });

  it('atomic-write: no temp file remains after a call, and leftover temp files and stale version files are ignored', async () => {
    const world = makeWorld(pageOf(VERSIONS));
    await read(world, { latest: 1 });
    expect(readdirSync(dir).filter(name => name.includes('.tmp-'))).toEqual([]);
    writeFileSync(`${file('2.1.304')}.tmp-1-deadbeef`, 'half written');
    writeFileSync(file('1.0.0'), 'stale file of a version no longer on the page');
    const out = await read(world, { version: '2.1.304' });
    expect(world.calls[1].ifModifiedSince).toBe(LM1);
    expect(out).toContain('change in 2.1.304');
    // A range spanning an old stale version still comes only from the manifest's list.
    const error = await failure(read(world, { version: '1.0.0' }));
    expect(error.type).toBe(ErrorType.NOT_FOUND);
  });

  it('unchanged-skip: a 200 with the same body rewrites neither a block file nor the manifest, and a changed block rewrites only itself', async () => {
    const world = makeWorld(pageOf(VERSIONS));
    await read(world, { latest: 1 });
    const old = new Date('2001-01-01T00:00:00Z');
    const names = ['manifest.json', 'ver_2_1_306.md', 'ver_2_1_305.md', 'ver_2_1_304.md', 'ver_2_1_303.md'];
    for (const n of names) {
      utimesSync(path.join(dir, n), old, old);
    }
    const mtimes = (): number[] => names.map(n => statSync(path.join(dir, n)).mtimeMs);
    // latest 8 selects the newest 4: always unconditional, answered 200 with the identical body.
    await read(world, { latest: 8 });
    expect(world.served200).toBe(2);
    expect(mtimes()).toEqual(names.map(() => old.getTime()));
    world.page = pageOf(VERSIONS, { '2.1.304': ' REVISED' });
    world.lastModified = LM2;
    await read(world, { latest: 8 });
    const after = mtimes();
    expect(after[0]).toBeGreaterThan(old.getTime());
    expect(after[3]).toBeGreaterThan(old.getTime());
    expect([after[1], after[2], after[4]]).toEqual([old.getTime(), old.getTime(), old.getTime()]);
  });

  it('refresh-failure: on the 200 path an unwritable cache directory returns the fresh result with one visible warning and a logger.error; the files stay absent', async () => {
    const world = makeWorld(pageOf(VERSIONS));
    const blocker = path.join(dir, 'a-file');
    writeFileSync(blocker, 'not a directory');
    const err = jest.spyOn(logger, 'error').mockImplementation(() => undefined);
    try {
      const out = await read(world, { version: '2.1.304' }, path.join(blocker, 'cache'));
      expect(out).toContain('change in 2.1.304');
      expect(out).toContain('Warning: the changelog cache could not be updated');
      expect(err).toHaveBeenCalledTimes(1);
    } finally {
      err.mockRestore();
    }
  });
  describe('stub-assertion', () => {
    const full: ChangelogBlock = { version: '2.1.5', major: 2, minor: 1, patch: 5, dateLine: 'October 1, 2026', text: block('2.1.5') };

    it('throws for a selected block with empty text and passes full blocks', () => {
      expect(() => assertSelectedHaveText([full])).not.toThrow();
      expect(() => assertSelectedHaveText([full, { ...full, version: '2.1.4', text: '' }])).toThrow(/2\.1\.4/);
    });
  });
});