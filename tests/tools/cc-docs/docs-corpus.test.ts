/**
 * TRDD-FG8GXGEF — docs corpus: llms-full.txt heading map joined with the llms.txt index.
 *
 * Seam: ONE Response-level fetchImpl routed by URL (the index and llms-full.txt); the real fetch gate, parse, cache and
 * conditional-request code runs. The fake server honours If-Modified-Since (304 with no body when the header equals its
 * Last-Modified). The cache directory is a REAL temp directory per test, removed in afterEach. No public network is used.
 */

import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AppError, ErrorType } from '../../../src/types/error.js';
import { loadDocsCorpus, parseFullDocs } from '../../../src/tools/cc-docs/docs-corpus.js';
import { INDEX_URL } from '../../../src/tools/cc-docs/live-index.js';
import { CC_DOCS_FULL_URL } from '../../../src/utils/constants.js';

const INDEX_TEXT = readFileSync(path.join(__dirname, '../../fixtures/cc-docs-index-llms-20261019.txt'), 'utf8');
const FULL_TEXT = readFileSync(path.join(__dirname, '../../fixtures/cc-docs-llms-full-slice.txt'), 'utf8');
const LM1 = 'Sat, 28 Nov 2026 10:00:00 GMT';
const LM2 = 'Sun, 29 Nov 2026 10:00:00 GMT';
const OVERVIEW = 'https://code.claude.com/docs/en/overview.md';
const QUICKSTART = 'https://code.claude.com/docs/en/quickstart.md';
const SETUP = 'https://code.claude.com/docs/en/setup.md';

type Mode = 'ok' | 'http500' | 'always304' | 'reject' | 'otherHost' | 'indexDown';

/** The fake docs server: mutable llms-full.txt and Last-Modified, a request log, a count of 200 bodies served. */
function makeWorld(full: string = FULL_TEXT, lastModified: string | null = LM1) {
  const world = {
    full,
    lastModified,
    mode: 'ok' as Mode,
    /** Every llms-full.txt request, with the If-Modified-Since it carried. */
    calls: [] as { ifModifiedSince: string | undefined }[],
    served200: 0,
    fetchImpl: undefined as unknown as typeof fetch,
  };
  world.fetchImpl = ((input: string, init: RequestInit = {}): Promise<Response> => {
    const url = String(input);
    if (url.startsWith(INDEX_URL)) {
      return Promise.resolve(world.mode === 'indexDown'
        ? new Response('down', { status: 500 })
        : new Response(INDEX_TEXT, { status: 200, headers: { 'Content-Type': 'text/plain; charset=utf-8' } }));
    }
    if (url !== CC_DOCS_FULL_URL) {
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
    const response = new Response(world.full, { status: 200, headers });
    if (world.mode === 'otherHost') {
      Object.defineProperty(response, 'url', { value: 'https://evil.example.com/docs/llms-full.txt' });
    }
    return Promise.resolve(response);
  }) as unknown as typeof fetch;
  return world;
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

describe('TRDD-FG8GXGEF — parseFullDocs', () => {
  it('keys pages by the llms.txt URL (.md appended) and keeps H2, H3 and H4 in document order', () => {
    const map = parseFullDocs(FULL_TEXT);
    expect([...map.keys()]).toEqual([OVERVIEW, QUICKSTART, SETUP]);
    expect(map.get(QUICKSTART)).toEqual([
      { level: 2, text: 'Step 1: Install' },
      { level: 3, text: 'macOS' },
      { level: 4, text: 'Homebrew cask' },
      { level: 2, text: 'Step 2: Log in' },
    ]);
  });

  it('skips headings inside backtick and tilde fences, and ignores H5 and the file preamble', () => {
    const map = parseFullDocs(FULL_TEXT);
    expect(map.get(OVERVIEW)).toEqual([
      { level: 2, text: 'What you can do' },
      { level: 3, text: 'Fix bugs' },
      { level: 2, text: 'Next steps' },
    ]);
    expect(JSON.stringify([...map.values()])).not.toMatch(/not a heading|tilde fence|Too deep/);
  });

  it('reads CRLF text and a Source URL that already ends in .md', () => {
    const map = parseFullDocs('# T\r\nSource: https://code.claude.com/docs/en/a.md\r\n\r\n## H\r\n');
    expect(map.get('https://code.claude.com/docs/en/a.md')).toEqual([{ level: 2, text: 'H' }]);
  });

  it('fails loudly (PARSE_ERROR) when no page header is found', () => {
    expect(() => parseFullDocs('# Title only\n\n## Heading\n')).toThrow(AppError);
    try {
      parseFullDocs('nothing here');
    } catch (error) {
      expect((error as AppError).type).toBe(ErrorType.PARSE_ERROR);
    }
  });
});

describe('TRDD-FG8GXGEF — loadDocsCorpus', () => {
  let cacheDir: string;
  beforeEach(() => {
    cacheDir = mkdtempSync(path.join(os.tmpdir(), 'docs-corpus-test-'));
  });
  afterEach(() => {
    rmSync(cacheDir, { recursive: true, force: true });
  });

  it('joins the index pages with their headings, keeps pages with no headings entry and counts them', async () => {
    const world = makeWorld();
    const corpus = await loadDocsCorpus({ fetchImpl: world.fetchImpl, cacheDir });
    expect(corpus.pages.map(p => p.url)).toEqual([
      OVERVIEW,
      QUICKSTART,
      SETUP,
      'https://code.claude.com/docs/en/common-workflows.md',
      'https://code.claude.com/docs/en/cli-reference.md',
      'https://code.claude.com/docs/en/resources.md',
    ]);
    const overview = corpus.pages[0];
    expect(overview.slug).toBe('overview');
    expect(overview.title).toBe('Overview');
    expect(overview.summary).toBe('Build with Claude Code');
    expect(overview.headings.map(h => h.text)).toEqual(['What you can do', 'Fix bugs', 'Next steps']);
    expect(corpus.pages[3].slug).toBe('common-workflows');
    expect(corpus.pages[3].headings).toEqual([]);
    expect(corpus.missingHeadings).toBe(3);
    expect(corpus.lastModified).toBe(LM1);
  });

  it('accepts an already fetched index and then requests only llms-full.txt', async () => {
    const world = makeWorld();
    const requested: string[] = [];
    const spy = ((input: string, init?: RequestInit) => {
      requested.push(String(input));
      return world.fetchImpl(input, init);
    }) as unknown as typeof fetch;
    const { parseLiveIndex } = await import('../../../src/tools/cc-docs/live-index.js');
    const corpus = await loadDocsCorpus({ fetchImpl: spy, cacheDir, index: parseLiveIndex(INDEX_TEXT) });
    expect(requested).toEqual([CC_DOCS_FULL_URL]);
    expect(corpus.pages).toHaveLength(6);
  });

  it('caches only the heading map and Last-Modified, never the page text', async () => {
    const world = makeWorld();
    await loadDocsCorpus({ fetchImpl: world.fetchImpl, cacheDir });
    const raw = readFileSync(path.join(cacheDir, 'headings.json'), 'utf8');
    const cache = JSON.parse(raw) as { lastModified: string; pages: Record<string, unknown[]> };
    expect(cache.lastModified).toBe(LM1);
    expect(Object.keys(cache.pages)).toEqual([OVERVIEW, QUICKSTART, SETUP]);
    expect(raw).not.toContain('Build with Claude Code');
    expect(world.calls).toEqual([{ ifModifiedSince: undefined }]);
  });

  it('revalidates with If-Modified-Since on every call and reuses the cached map on 304', async () => {
    const world = makeWorld();
    const first = await loadDocsCorpus({ fetchImpl: world.fetchImpl, cacheDir });
    const second = await loadDocsCorpus({ fetchImpl: world.fetchImpl, cacheDir });
    expect(world.calls).toEqual([{ ifModifiedSince: undefined }, { ifModifiedSince: LM1 }]);
    expect(world.served200).toBe(1);
    expect(second).toEqual(first);
  });

  it('re-parses and rewrites the cache when the server answers 200 to a stale If-Modified-Since', async () => {
    const world = makeWorld();
    await loadDocsCorpus({ fetchImpl: world.fetchImpl, cacheDir });
    world.full = `${FULL_TEXT}\n## Appendix heading\n`;
    world.lastModified = LM2;
    const corpus = await loadDocsCorpus({ fetchImpl: world.fetchImpl, cacheDir });
    expect(world.calls[1]).toEqual({ ifModifiedSince: LM1 });
    expect(world.served200).toBe(2);
    expect(corpus.lastModified).toBe(LM2);
    expect(corpus.pages[2].headings.map(h => h.text)).toEqual(['System requirements', 'Appendix heading']);
    expect((JSON.parse(readFileSync(path.join(cacheDir, 'headings.json'), 'utf8')) as { lastModified: string }).lastModified).toBe(LM2);
  });

  it('sends no If-Modified-Since when the server gave no Last-Modified', async () => {
    const world = makeWorld(FULL_TEXT, null);
    const first = await loadDocsCorpus({ fetchImpl: world.fetchImpl, cacheDir });
    await loadDocsCorpus({ fetchImpl: world.fetchImpl, cacheDir });
    expect(first.lastModified).toBeNull();
    expect(world.calls).toEqual([{ ifModifiedSince: undefined }, { ifModifiedSince: undefined }]);
    expect(world.served200).toBe(2);
  });

  it('treats a corrupt cache as a cold start: one unconditional request, cache rewritten', async () => {
    const world = makeWorld();
    writeFileSync(path.join(cacheDir, 'headings.json'), '{not json');
    const corpus = await loadDocsCorpus({ fetchImpl: world.fetchImpl, cacheDir });
    expect(world.calls).toEqual([{ ifModifiedSince: undefined }]);
    expect(corpus.missingHeadings).toBe(3);
    expect((JSON.parse(readFileSync(path.join(cacheDir, 'headings.json'), 'utf8')) as { lastModified: string }).lastModified).toBe(LM1);
  });

  it('fails with NETWORK_ERROR on HTTP 500 and never serves the cache after a failed request', async () => {
    const world = makeWorld();
    await loadDocsCorpus({ fetchImpl: world.fetchImpl, cacheDir });
    world.mode = 'http500';
    const error = await failure(loadDocsCorpus({ fetchImpl: world.fetchImpl, cacheDir }));
    expect(error.type).toBe(ErrorType.NETWORK_ERROR);
    expect(error.message).toContain('HTTP 500');
  });

  it('fails with NETWORK_ERROR when the connection is rejected', async () => {
    const world = makeWorld();
    world.mode = 'reject';
    const error = await failure(loadDocsCorpus({ fetchImpl: world.fetchImpl, cacheDir }));
    expect(error.type).toBe(ErrorType.NETWORK_ERROR);
    expect(error.message).toContain('connection reset');
    expect(existsSync(path.join(cacheDir, 'headings.json'))).toBe(false);
  });

  it('fails with NETWORK_ERROR on a 304 to an unconditional request', async () => {
    const world = makeWorld();
    world.mode = 'always304';
    const error = await failure(loadDocsCorpus({ fetchImpl: world.fetchImpl, cacheDir }));
    expect(error.type).toBe(ErrorType.NETWORK_ERROR);
    expect(error.message).toContain('304');
  });

  it('fails when llms-full.txt redirects to another host', async () => {
    const world = makeWorld();
    world.mode = 'otherHost';
    const error = await failure(loadDocsCorpus({ fetchImpl: world.fetchImpl, cacheDir }));
    expect(error.type).toBe(ErrorType.NETWORK_ERROR);
    expect(error.message).toContain('another host');
  });

  it('fails when the index fetch fails', async () => {
    const world = makeWorld();
    world.mode = 'indexDown';
    const error = await failure(loadDocsCorpus({ fetchImpl: world.fetchImpl, cacheDir }));
    expect(error.type).toBe(ErrorType.NETWORK_ERROR);
  });

  it('fails with CACHE_ERROR when the cache directory cannot be created', async () => {
    const world = makeWorld();
    const blocker = path.join(cacheDir, 'a-file');
    writeFileSync(blocker, 'x');
    const error = await failure(loadDocsCorpus({ fetchImpl: world.fetchImpl, cacheDir: path.join(blocker, 'sub') }));
    expect(error.type).toBe(ErrorType.CACHE_ERROR);
  });
});
