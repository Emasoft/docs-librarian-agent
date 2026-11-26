/**
 * TRDD-JCCVRHSP increment 1 — the extended changelog source (Piebald-AI/real-claude-code-changelog).
 *
 * Fixtures (CC BY 4.0, fetched 2026-11-26): the real README and the real releases/2.1.332.md. The parser runs on them
 * unmodified; each fail-fast rule has one small inline input. The loader runs against ONE Response-level fetchImpl routed by
 * URL (the same seam as changelog-cache.test.ts) and a REAL temp cache directory per test; no public network is used.
 */

import { mkdtempSync, existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AppError, ErrorType } from '../../../src/types/error.js';
import {
  loadExtendedChangelog,
  parseReleaseFile,
  splitExtendedChangelog,
  truncationLinkOf,
  type ExtendedChangelogBlock,
} from '../../../src/tools/cc-docs/cc-changelog-extended.js';
import { resolveChangelogCacheDir } from '../../../src/tools/cc-docs/cc-docs-changelog-cache.js';
import { CC_EXTENDED_CHANGELOG_README_URL, CC_EXTENDED_CHANGELOG_RELEASES_BASE_URL } from '../../../src/utils/constants.js';
import { logger } from '../../../src/utils/logger.js';

const README = readFileSync(path.join(__dirname, '../../fixtures/cc-docs/extended-changelog-README-20261126.md'), 'utf8');
const RELEASE_2_1_332 = readFileSync(path.join(__dirname, '../../fixtures/cc-docs/extended-changelog-2.1.332-20261126.md'), 'utf8');
const RELEASE_URL_2_1_332 = `${CC_EXTENDED_CHANGELOG_RELEASES_BASE_URL}2.1.332.md`;
const BACK = '[Back to the changelog](../README.md#changelog)';

const blockOf = (version: string, text: string): ExtendedChangelogBlock => {
  const [major, minor, patch] = version.split('.').map(Number);
  return { version, major, minor, patch, completeness: 'most', text };
};

function parseFailure(run: () => unknown): AppError {
  try {
    run();
  } catch (error) {
    if (error instanceof AppError) {
      expect(error.type).toBe(ErrorType.PARSE_ERROR);
      return error;
    }
    throw error;
  }
  throw new Error('expected the call to fail');
}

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

describe('TRDD-JCCVRHSP increment 1 — splitExtendedChangelog on the real README', () => {
  const blocks = splitExtendedChangelog(README);

  it('finds the 109 releases, newest first, with the completeness of each heading', () => {
    expect(blocks).toHaveLength(109);
    expect(blocks[0].version).toBe('2.1.332');
    expect(blocks[0].completeness).toBe('most');
    expect(blocks[blocks.length - 1].version).toBe('2.1.111');
    expect(blocks[1].completeness).toBe('complete');
  });

  it('keeps the heading line first and drops the trailing separator and blank lines', () => {
    for (const block of blocks) {
      expect(block.text.startsWith(`### ${block.version} `)).toBe(true);
      const last = block.text.split('\n').pop();
      expect(last).not.toBe('---');
      expect(last?.trim()).not.toBe('');
    }
  });

  it('finds the 30 cut-short blocks, each linking to its own version', () => {
    const linked = blocks.filter(block => truncationLinkOf(block) !== null);
    expect(linked).toHaveLength(30);
    for (const block of linked) {
      expect(truncationLinkOf(block)).toBe(block.version);
    }
    expect(truncationLinkOf(blocks[0])).toBe('2.1.332');
    expect(blocks[0].text.endsWith('[All 1,913 changes in 2.1.332](releases/2.1.332.md)')).toBe(true);
  });
});

describe('TRDD-JCCVRHSP increment 1 — splitExtendedChangelog fail-fast rules', () => {
  const ok = '# Changelog\n\n### 2.1.2 ◆◆◆◆\n\n- a\n\n---\n\n### 2.1.1 ◆◆◇◇\n\n- b\n';

  it('accepts a minimal well-formed README', () => {
    const blocks = splitExtendedChangelog(ok);
    expect(blocks.map(b => b.version)).toEqual(['2.1.2', '2.1.1']);
    expect(blocks[0].text).toBe('### 2.1.2 ◆◆◆◆\n\n- a');
  });

  it('rejects a README without the "# Changelog" line', () => {
    expect(parseFailure(() => splitExtendedChangelog('### 2.1.2 ◆◆◆◆\n\n- a\n')).message).toContain('has no "# Changelog" line');
  });

  it('rejects a README with no version blocks after the changelog heading', () => {
    expect(parseFailure(() => splitExtendedChangelog('# Changelog\n\nnothing here\n')).message).toContain('has no version blocks');
  });

  it('rejects a duplicate version', () => {
    expect(parseFailure(() => splitExtendedChangelog('# Changelog\n\n### 2.1.2 ◆◆◆◆\n\n- a\n\n### 2.1.2 ◆◆◆◆\n\n- b\n')).message).toContain('more than once');
  });

  it('rejects versions that are not strictly descending', () => {
    expect(parseFailure(() => splitExtendedChangelog('# Changelog\n\n### 2.1.1 ◆◆◆◆\n\n- a\n\n### 2.1.2 ◆◆◆◆\n\n- b\n')).message).toContain('strictly descending');
  });

  it('rejects a version heading that does not match the exact form', () => {
    expect(parseFailure(() => splitExtendedChangelog('# Changelog\n\n### 2.1.2 ◆◆◆\n\n- a\n')).message).toContain('does not match "### X.Y.Z');
    expect(parseFailure(() => splitExtendedChangelog('# Changelog\n\n### 2.1 ◆◆◆◆\n\n- a\n')).message).toContain('does not match "### X.Y.Z');
  });

  it('rejects a diamond pattern that is not one of the four defined', () => {
    expect(parseFailure(() => splitExtendedChangelog('# Changelog\n\n### 2.1.2 ◆◇◆◇\n\n- a\n')).message).toContain('unknown completeness marker ◆◇◆◇');
  });
});

describe('TRDD-JCCVRHSP increment 1 — truncationLinkOf', () => {
  it('returns the version of a final truncation link, commas in N allowed', () => {
    expect(truncationLinkOf(blockOf('2.1.9', '### 2.1.9 ◆◆◇◇\n\n- a\n\n[All 1,913 changes in 2.1.9](releases/2.1.9.md)'))).toBe('2.1.9');
  });

  it('returns null for a block without the link', () => {
    expect(truncationLinkOf(blockOf('2.1.9', '### 2.1.9 ◆◆◇◇\n\n- a'))).toBeNull();
  });

  it('fails fast when the link text and its file name name different versions', () => {
    const block = blockOf('2.1.9', '### 2.1.9 ◆◆◇◇\n\n[All 5 changes in 2.1.9](releases/2.1.8.md)');
    expect(parseFailure(() => truncationLinkOf(block)).message).toContain('whose text names 2.1.9 but whose file is releases/2.1.8.md');
  });

  it('fails fast when the link names another version than the block', () => {
    const block = blockOf('2.1.9', '### 2.1.9 ◆◆◇◇\n\n[All 5 changes in 2.1.8](releases/2.1.8.md)');
    expect(parseFailure(() => truncationLinkOf(block)).message).toContain('truncation link to 2.1.8, another version');
  });

  it('fails fast on a final line that starts like the link but does not parse', () => {
    const block = blockOf('2.1.9', '### 2.1.9 ◆◆◇◇\n\n[All changes in 2.1.9](releases/2.1.9.md)');
    expect(parseFailure(() => truncationLinkOf(block)).message).toContain('looks like a truncation link');
  });
});

describe('TRDD-JCCVRHSP increment 1 — parseReleaseFile', () => {
  it('returns the body of the real 2.1.332 release file without its heading and back-link', () => {
    const body = parseReleaseFile(RELEASE_2_1_332, '2.1.332');
    expect(body.startsWith('- Feedback and usage\n')).toBe(true);
    expect(body).not.toContain(BACK);
    expect(body.split('\n').length).toBeGreaterThan(2000);
    expect(body.endsWith('</details>')).toBe(true);
  });

  it('rejects a heading that names another version', () => {
    expect(parseFailure(() => parseReleaseFile(`# 2.1.331 ◆◆◇◇\n\n${BACK}\n\n- a\n`, '2.1.332')).message).toContain('does not start with "# 2.1.332');
  });

  it('rejects a missing heading', () => {
    expect(parseFailure(() => parseReleaseFile(`${BACK}\n\n- a\n`, '2.1.332')).message).toContain('does not start with "# 2.1.332');
  });

  it('rejects an undefined diamond pattern in the heading', () => {
    expect(parseFailure(() => parseReleaseFile(`# 2.1.332 ◆◇◆◇\n\n${BACK}\n\n- a\n`, '2.1.332')).message).toContain('unknown completeness marker');
  });

  it('rejects a file without the back-link line', () => {
    expect(parseFailure(() => parseReleaseFile('# 2.1.332 ◆◆◇◇\n\n- a\n', '2.1.332')).message).toContain('has no "[Back to the changelog]');
  });

  it('rejects a file with no body', () => {
    expect(parseFailure(() => parseReleaseFile(`# 2.1.332 ◆◆◇◇\n\n${BACK}\n\n`, '2.1.332')).message).toContain('has no body');
  });
});

describe('TRDD-JCCVRHSP increment 1 — loadExtendedChangelog', () => {
  let dir: string;
  let warn: jest.SpyInstance;

  beforeEach(() => {
    dir = mkdtempSync(path.join(os.tmpdir(), 'apple-docs-cc-extended-'));
    // A spy that records and silences; the behaviour under test is whether and with what it is called.
    warn = jest.spyOn(logger, 'warn').mockImplementation(() => undefined);
  });
  afterEach(() => {
    warn.mockRestore();
    rmSync(dir, { recursive: true, force: true });
  });

  type Call = { url: string; ifNoneMatch: string | undefined };

  /** The fake GitHub raw server: honours If-None-Match on the README and on releases/2.1.332.md, logs every request. */
  function makeWorld(readme: string = README, etag: string | null = '"r1"') {
    const world = {
      readme,
      etag,
      release: RELEASE_2_1_332,
      releaseEtag: '"e1"' as string | null,
      releaseStatus: 200,
      always304: false,
      calls: [] as Call[],
      fetchImpl: undefined as unknown as typeof fetch,
    };
    const answer = (body: string, serverEtag: string | null, ifNoneMatch: string | undefined): Promise<Response> => {
      if (ifNoneMatch !== undefined && ifNoneMatch === serverEtag) {
        return Promise.resolve(new Response(null, { status: 304 }));
      }
      const headers: Record<string, string> = { 'Content-Type': 'text/plain; charset=utf-8' };
      if (serverEtag !== null) {
        headers.ETag = serverEtag;
      }
      return Promise.resolve(new Response(body, { status: 200, headers }));
    };
    world.fetchImpl = ((input: string, init: RequestInit = {}): Promise<Response> => {
      const url = String(input);
      const ifNoneMatch = (init.headers as Record<string, string> | undefined)?.['If-None-Match'];
      world.calls.push({ url, ifNoneMatch });
      if (world.always304) {
        return Promise.resolve(new Response(null, { status: 304 }));
      }
      if (url === CC_EXTENDED_CHANGELOG_README_URL) {
        return answer(world.readme, world.etag, ifNoneMatch);
      }
      if (url === RELEASE_URL_2_1_332) {
        if (world.releaseStatus !== 200) {
          return Promise.resolve(new Response('gone', { status: world.releaseStatus }));
        }
        return answer(world.release, world.releaseEtag, ifNoneMatch);
      }
      return Promise.resolve(new Response('', { status: 404 }));
    }) as unknown as typeof fetch;
    return world;
  }

  const manifestOf = (): { readme: { etag: string | null }; releases: Record<string, { etag: string | null }> } => JSON.parse(readFileSync(path.join(dir, 'manifest.json'), 'utf8'));

  it('cold start: fetches the README unconditionally and only the selected release file, expands only that block, and caches both', async () => {
    const world = makeWorld();
    const blocks = await loadExtendedChangelog({ expandVersions: ['2.1.332'], fetchImpl: world.fetchImpl, cacheDir: dir });
    expect(world.calls).toEqual([
      { url: CC_EXTENDED_CHANGELOG_README_URL, ifNoneMatch: undefined },
      { url: RELEASE_URL_2_1_332, ifNoneMatch: undefined },
    ]);
    expect(blocks).toHaveLength(109);
    expect(blocks[0].text.startsWith('### 2.1.332 ◆◆◇◇\n\n- Feedback and usage\n')).toBe(true);
    expect(blocks[0].text).not.toContain('[All ');
    // 2.1.331 is cut short too, but was not selected: it keeps its README text and link line.
    expect(blocks[1].text.endsWith('[All 2,340 changes in 2.1.331](releases/2.1.331.md)')).toBe(true);
    expect(readdirSync(dir).sort()).toEqual(['README.md', 'manifest.json', 'release_2_1_332.md']);
    expect(readFileSync(path.join(dir, 'release_2_1_332.md'), 'utf8')).toBe(RELEASE_2_1_332);
    expect(manifestOf().releases['2.1.332'].etag).toBe('"e1"');
  });

  it('second call: the README and the release file are both revalidated, and the 304s keep the cached copies', async () => {
    const world = makeWorld();
    const first = await loadExtendedChangelog({ expandVersions: ['2.1.332'], fetchImpl: world.fetchImpl, cacheDir: dir });
    world.calls.length = 0;
    // Same ETags, different bodies: only the cache can produce the first call's text, so a 304 that served the server's body would fail this.
    world.readme = 'replaced on the server without a new ETag';
    world.release = 'replaced on the server without a new ETag';
    const second = await loadExtendedChangelog({ expandVersions: ['2.1.332'], fetchImpl: world.fetchImpl, cacheDir: dir });
    expect(world.calls).toEqual([
      { url: CC_EXTENDED_CHANGELOG_README_URL, ifNoneMatch: '"r1"' },
      { url: RELEASE_URL_2_1_332, ifNoneMatch: '"e1"' },
    ]);
    expect(second).toEqual(first);
  });

  it('a changed README (new ETag) replaces the cached README and the manifest follows it', async () => {
    const world = makeWorld();
    await loadExtendedChangelog({ expandVersions: [], fetchImpl: world.fetchImpl, cacheDir: dir });
    world.etag = '"r2"';
    world.readme = `${README}\n### 2.1.333 ◆◆◆◆\n\n- not newest-first\n`;
    world.calls.length = 0;
    const error = await failure(loadExtendedChangelog({ expandVersions: [], fetchImpl: world.fetchImpl, cacheDir: dir }));
    // The new body is parsed before it is written: an invalid replacement fails fast and leaves the old copy and manifest untouched.
    expect(error.message).toContain('strictly descending');
    expect(manifestOf().readme.etag).toBe('"r1"');
    world.readme = README.replace('Real Claude Code Changelog', 'Real Claude Code Changelog (edited)');
    world.calls.length = 0;
    await loadExtendedChangelog({ expandVersions: [], fetchImpl: world.fetchImpl, cacheDir: dir });
    expect(world.calls).toEqual([{ url: CC_EXTENDED_CHANGELOG_README_URL, ifNoneMatch: '"r1"' }]);
    expect(manifestOf().readme.etag).toBe('"r2"');
    expect(readFileSync(path.join(dir, 'README.md'), 'utf8')).toBe(world.readme);
  });

  it('a changed release file (new ETag) replaces the cached release file and the manifest follows it', async () => {
    const world = makeWorld();
    await loadExtendedChangelog({ expandVersions: ['2.1.332'], fetchImpl: world.fetchImpl, cacheDir: dir });
    world.releaseEtag = '"e2"';
    world.release = `${RELEASE_2_1_332.trimEnd()}\n- a line added in a later revision\n`;
    world.calls.length = 0;
    const blocks = await loadExtendedChangelog({ expandVersions: ['2.1.332'], fetchImpl: world.fetchImpl, cacheDir: dir });
    expect(world.calls).toEqual([
      { url: CC_EXTENDED_CHANGELOG_README_URL, ifNoneMatch: '"r1"' },
      { url: RELEASE_URL_2_1_332, ifNoneMatch: '"e1"' },
    ]);
    expect(blocks[0].text.endsWith('- a line added in a later revision')).toBe(true);
    expect(readFileSync(path.join(dir, 'release_2_1_332.md'), 'utf8')).toBe(world.release);
    expect(manifestOf().releases['2.1.332'].etag).toBe('"e2"');
  });

  it('a cached release file that does not match its manifest hash is not trusted: warning and an unconditional request', async () => {
    const world = makeWorld();
    await loadExtendedChangelog({ expandVersions: ['2.1.332'], fetchImpl: world.fetchImpl, cacheDir: dir });
    writeFileSync(path.join(dir, 'release_2_1_332.md'), 'tampered', 'utf8');
    world.calls.length = 0;
    const blocks = await loadExtendedChangelog({ expandVersions: ['2.1.332'], fetchImpl: world.fetchImpl, cacheDir: dir });
    expect(world.calls[1]).toEqual({ url: RELEASE_URL_2_1_332, ifNoneMatch: undefined });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(blocks[0].text).toContain('- Feedback and usage');
  });

  it('expandVersions: [] fetches no release file; a block with no truncation link needs none either', async () => {
    const world = makeWorld();
    const blocks = await loadExtendedChangelog({ expandVersions: ['2.1.111'], fetchImpl: world.fetchImpl, cacheDir: dir });
    expect(world.calls.map(c => c.url)).toEqual([CC_EXTENDED_CHANGELOG_README_URL]);
    expect(blocks[blocks.length - 1].version).toBe('2.1.111');
  });

  it('a corrupt manifest is a cold start: one unconditional request and a warning', async () => {
    const world = makeWorld();
    await loadExtendedChangelog({ expandVersions: [], fetchImpl: world.fetchImpl, cacheDir: dir });
    writeFileSync(path.join(dir, 'manifest.json'), '{not json', 'utf8');
    world.calls.length = 0;
    await loadExtendedChangelog({ expandVersions: [], fetchImpl: world.fetchImpl, cacheDir: dir });
    expect(world.calls).toEqual([{ url: CC_EXTENDED_CHANGELOG_README_URL, ifNoneMatch: undefined }]);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('a 200 README that does not parse fails fast and leaves nothing in the cache', async () => {
    const world = makeWorld('no changelog here', null);
    const error = await failure(loadExtendedChangelog({ expandVersions: [], fetchImpl: world.fetchImpl, cacheDir: dir }));
    expect(error.type).toBe(ErrorType.PARSE_ERROR);
    expect(existsSync(path.join(dir, 'manifest.json'))).toBe(false);
  });

  it('a missing release file fails fast with NOT_FOUND', async () => {
    const world = makeWorld();
    world.releaseStatus = 404;
    const error = await failure(loadExtendedChangelog({ expandVersions: ['2.1.332'], fetchImpl: world.fetchImpl, cacheDir: dir }));
    expect(error.type).toBe(ErrorType.NOT_FOUND);
  });

  it('a 304 to an unconditional request fails fast', async () => {
    const world = makeWorld();
    world.always304 = true;
    const error = await failure(loadExtendedChangelog({ expandVersions: [], fetchImpl: world.fetchImpl, cacheDir: dir }));
    expect(error.message).toContain('answered 304 to an unconditional request');
  });

  it('refuses the official changelog cache directory and rejects an expandVersions entry that is not X.Y.Z or not listed', async () => {
    const world = makeWorld();
    expect((await failure(loadExtendedChangelog({ expandVersions: [], fetchImpl: world.fetchImpl, cacheDir: resolveChangelogCacheDir() }))).message).toContain('must not be the official changelog cache directory');
    expect((await failure(loadExtendedChangelog({ expandVersions: ['2.1'], fetchImpl: world.fetchImpl, cacheDir: dir }))).message).toContain('is not X.Y.Z');
    expect((await failure(loadExtendedChangelog({ expandVersions: ['9.9.9'], fetchImpl: world.fetchImpl, cacheDir: dir }))).message).toContain('is not in the extended changelog');
    expect(world.calls.filter(c => c.url !== CC_EXTENDED_CHANGELOG_README_URL)).toEqual([]);
  });
});
