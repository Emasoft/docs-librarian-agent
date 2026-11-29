/**
 * TRDD-FG8GXGEF — docs corpus: llms-full.txt pages (bodies, headings, sections) joined with the llms.txt index.
 *
 * Seam: ONE Response-level fetchImpl routed by URL (the index and llms-full.txt); the real fetch gate, parse, cache and
 * conditional-request code runs. The fake server honours If-Modified-Since (304 with no body when the header equals its
 * Last-Modified). The cache directory is a REAL temp directory per test, removed in afterEach. No public network is used.
 */

import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AppError, ErrorType } from '../../../src/types/error.js';
import { flattenSections, loadDocsCorpus, parseFullDocs } from '../../../src/tools/cc-docs/docs-corpus.js';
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

const readMeta = (dir: string) => JSON.parse(readFileSync(path.join(dir, 'meta.json'), 'utf8')) as { lastModified: string | null; sha256: string; bytes: number };

describe('TRDD-FG8GXGEF — parseFullDocs', () => {
  it('keys pages by the llms.txt URL (.md appended) and keeps H2, H3 and H4 in document order', () => {
    const map = parseFullDocs(FULL_TEXT);
    expect([...map.keys()]).toEqual([OVERVIEW, QUICKSTART, SETUP]);
    expect(map.get(QUICKSTART)?.headings).toEqual([
      { level: 2, text: 'Step 1: Install' },
      { level: 3, text: 'macOS' },
      { level: 4, text: 'Homebrew cask' },
      { level: 2, text: 'Step 2: Log in' },
    ]);
  });

  it('skips headings inside backtick and tilde fences, and ignores H5 and the file preamble', () => {
    const map = parseFullDocs(FULL_TEXT);
    expect(map.get(OVERVIEW)?.headings).toEqual([
      { level: 2, text: 'What you can do' },
      { level: 3, text: 'Fix bugs' },
      { level: 2, text: 'Next steps' },
    ]);
    expect(JSON.stringify([...map.values()].map(p => p.headings))).not.toMatch(/not a heading|tilde fence|Too deep/);
  });

  it('does not split a page at a fenced "# x" / "Source:" pair and keeps the fenced lines in the body', () => {
    const map = parseFullDocs(FULL_TEXT);
    expect([...map.keys()]).toEqual([OVERVIEW, QUICKSTART, SETUP]);
    expect(map.get(OVERVIEW)?.body).toContain('# Fake page\nSource: https://code.claude.com/docs/en/fake\n');
  });

  it('gives the body as the title line plus every line after the Source line up to the next page', () => {
    const map = parseFullDocs(FULL_TEXT);
    const body = map.get(QUICKSTART)?.body ?? '';
    expect(body.startsWith('# Quickstart\n\nLearn how to set up and use Claude Code.\n\n## Step 1: Install\n')).toBe(true);
    expect(body).not.toContain('Source:');
    expect(body).toContain('~~~bash\n## tilde fence is code too\n~~~');
    expect(body).not.toContain('Setup guide');
  });

  it('rewrites root-relative docs links to absolute ones, without adding .md, and leaves other forms alone', () => {
    const body = parseFullDocs(FULL_TEXT).get(OVERVIEW)?.body ?? '';
    expect(body).toContain('[Quickstart](https://code.claude.com/docs/en/quickstart) and [Setup](https://code.claude.com/docs/en/setup#system-requirements)');
    expect(body).not.toContain('](/docs/');
    const other = parseFullDocs('# T\nSource: https://code.claude.com/docs/en/a\n\n<a href="/docs/en/x">x</a>\n').get('https://code.claude.com/docs/en/a.md');
    expect(other?.body).toContain('href="/docs/en/x"');
  });

  it('decodes the newline entity outside fences and leaves it inside a fence', () => {
    const body = parseFullDocs(FULL_TEXT).get(OVERVIEW)?.body ?? '';
    expect(body).toContain('#system-requirements).\nSecond line.');
    expect(body).not.toContain('Some text, see [Quickstart](https://code.claude.com/docs/en/quickstart) and [Setup](https://code.claude.com/docs/en/setup#system-requirements).&#xA;');
    expect(body).toContain('fenced&#xA;entity');
  });

  it('reads CRLF text and a Source URL that already ends in .md', () => {
    const map = parseFullDocs('# T\r\nSource: https://code.claude.com/docs/en/a.md\r\n\r\n## H\r\n');
    expect(map.get('https://code.claude.com/docs/en/a.md')?.headings).toEqual([{ level: 2, text: 'H' }]);
  });

  it('fails loudly (PARSE_ERROR) when no page header is found', () => {
    expect(() => parseFullDocs('# Title only\n\n## Heading\n')).toThrow(AppError);
    try {
      parseFullDocs('nothing here');
    } catch (error) {
      expect((error as AppError).type).toBe(ErrorType.PARSE_ERROR);
    }
  });

  describe('a URL that appears twice', () => {
    const A_URL = 'https://code.claude.com/docs/en/a.md';
    const page = (slug: string, text: string): string => `# ${slug}\nSource: https://code.claude.com/docs/en/${slug}\n\n## H\n\n${text}\n\n`;

    it('is kept once when the two bodies are identical', () => {
      const map = parseFullDocs(page('a', 'same') + page('b', 'between') + page('a', 'same') + page('c', 'last'));
      expect([...map.keys()]).toEqual([A_URL, 'https://code.claude.com/docs/en/b.md', 'https://code.claude.com/docs/en/c.md']);
      expect(map.get(A_URL)?.body).toContain('same');
    });

    it('throws PARSE_ERROR naming the URL when the bodies differ', () => {
      let error: unknown;
      try {
        parseFullDocs(page('a', 'first') + page('b', 'between') + page('a', 'second') + page('c', 'last'));
      } catch (e) {
        error = e;
      }
      expect(error).toBeInstanceOf(AppError);
      expect((error as AppError).type).toBe(ErrorType.PARSE_ERROR);
      expect((error as AppError).message).toContain(A_URL);
    });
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

  it('builds the sections of each page with the ids direct read accepts, and gives a page missing from llms-full.txt sections []', async () => {
    const world = makeWorld();
    const corpus = await loadDocsCorpus({ fetchImpl: world.fetchImpl, cacheDir });
    // WHY "Step 1: Install" has no section of its own: a level-2 heading with an empty lead
    // contributes no unit when it has level-3 children; "macOS" is then promoted with parentId null.
    expect(corpus.pages[0].sections.map(s => s.id)).toEqual(['overview', 'overview--what-you-can-do', 'overview--what-you-can-do--fix-bugs', 'overview--next-steps']);
    expect(corpus.pages[0].sections.map(s => s.parentId)).toEqual([null, null, 'overview--what-you-can-do', null]);
    expect(corpus.pages[1].sections.map(s => s.id)).toEqual(['quickstart', 'quickstart--step-1-install--macos', 'quickstart--step-2-log-in']);
    expect(corpus.pages[1].sections.map(s => s.parentId)).toEqual([null, null, null]);
    expect(corpus.pages[2].sections.map(s => s.id)).toEqual(['setup', 'setup--system-requirements']);
    const fixBugs = corpus.pages[0].sections[2];
    expect(fixBugs.headingPath).toEqual(['What you can do', 'Fix bugs']);
    expect(fixBugs.level).toBe(3);
    expect(fixBugs.body).toContain('More text.');
    expect(corpus.pages[0].sections[1].body).toContain('https://code.claude.com/docs/en/quickstart');
    expect(corpus.pages[3].sections).toEqual([]);
  });

  it('flattens the sections of every page, one entry each, with the page fields', async () => {
    const world = makeWorld();
    const corpus = await loadDocsCorpus({ fetchImpl: world.fetchImpl, cacheDir });
    const flat = flattenSections(corpus.pages);
    expect(flat).toHaveLength(corpus.pages.reduce((n, p) => n + p.sections.length, 0));
    expect(flat[0]).toEqual({
      pageUrl: OVERVIEW,
      pageTitle: 'Overview',
      slug: 'overview',
      summary: 'Build with Claude Code',
      topicPaths: corpus.pages[0].topicPaths,
      ...corpus.pages[0].sections[0],
    });
    expect(flat.map(s => s.id)).toContain('quickstart--step-2-log-in');
  });

  it('keeps the llms-full.txt body of each page (the text its sections are cut from), and an empty body for a page missing from it', async () => {
    const world = makeWorld();
    const corpus = await loadDocsCorpus({ fetchImpl: world.fetchImpl, cacheDir });
    const full = parseFullDocs(FULL_TEXT);
    expect(corpus.pages[0].body).toBe(full.get(OVERVIEW)?.body);
    expect(corpus.pages[0].body.startsWith('# Overview\n')).toBe(true);
    expect(corpus.pages[1].body).toBe(full.get(QUICKSTART)?.body);
    expect(corpus.pages[3].body).toBe('');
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

  it('caches the raw llms-full.txt and a meta file with Last-Modified, sha256 and byte length (cache round trip)', async () => {
    const world = makeWorld();
    const first = await loadDocsCorpus({ fetchImpl: world.fetchImpl, cacheDir });
    expect(readFileSync(path.join(cacheDir, 'llms-full.txt'), 'utf8')).toBe(FULL_TEXT);
    expect(readMeta(cacheDir)).toEqual({
      lastModified: LM1,
      sha256: createHash('sha256').update(FULL_TEXT, 'utf8').digest('hex'),
      bytes: Buffer.byteLength(FULL_TEXT, 'utf8'),
    });
    expect(world.calls).toEqual([{ ifModifiedSince: undefined }]);
    const second = await loadDocsCorpus({ fetchImpl: world.fetchImpl, cacheDir });
    expect(world.calls).toEqual([{ ifModifiedSince: undefined }, { ifModifiedSince: LM1 }]);
    expect(world.served200).toBe(1);
    expect(second).toEqual(first);
    expect(second.pages[0].sections.length).toBeGreaterThan(0);
  });

  it('ignores an old headings.json', async () => {
    const world = makeWorld();
    writeFileSync(path.join(cacheDir, 'headings.json'), JSON.stringify({ lastModified: LM1, pages: { [OVERVIEW]: [] } }));
    await loadDocsCorpus({ fetchImpl: world.fetchImpl, cacheDir });
    expect(world.calls).toEqual([{ ifModifiedSince: undefined }]);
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
    expect(readMeta(cacheDir).lastModified).toBe(LM2);
    expect(readFileSync(path.join(cacheDir, 'llms-full.txt'), 'utf8')).toBe(world.full);
  });

  it('sends no If-Modified-Since when the server gave no Last-Modified', async () => {
    const world = makeWorld(FULL_TEXT, null);
    const first = await loadDocsCorpus({ fetchImpl: world.fetchImpl, cacheDir });
    await loadDocsCorpus({ fetchImpl: world.fetchImpl, cacheDir });
    expect(first.lastModified).toBeNull();
    expect(world.calls).toEqual([{ ifModifiedSince: undefined }, { ifModifiedSince: undefined }]);
    expect(world.served200).toBe(2);
  });

  it('treats a corrupt meta file as a cold start: one unconditional request, cache rewritten', async () => {
    const world = makeWorld();
    writeFileSync(path.join(cacheDir, 'meta.json'), '{not json');
    const corpus = await loadDocsCorpus({ fetchImpl: world.fetchImpl, cacheDir });
    expect(world.calls).toEqual([{ ifModifiedSince: undefined }]);
    expect(corpus.missingHeadings).toBe(3);
    expect(readMeta(cacheDir).lastModified).toBe(LM1);
  });

  it('treats a cached text that does not match the recorded sha256 as a cold start', async () => {
    const world = makeWorld();
    await loadDocsCorpus({ fetchImpl: world.fetchImpl, cacheDir });
    writeFileSync(path.join(cacheDir, 'llms-full.txt'), `${FULL_TEXT}tampered`);
    const corpus = await loadDocsCorpus({ fetchImpl: world.fetchImpl, cacheDir });
    expect(world.calls).toEqual([{ ifModifiedSince: undefined }, { ifModifiedSince: undefined }]);
    expect(world.served200).toBe(2);
    expect(readFileSync(path.join(cacheDir, 'llms-full.txt'), 'utf8')).toBe(FULL_TEXT);
    expect(corpus.pages[0].sections.length).toBeGreaterThan(0);
  });

  it('treats a meta file without its text as a cold start', async () => {
    const world = makeWorld();
    await loadDocsCorpus({ fetchImpl: world.fetchImpl, cacheDir });
    rmSync(path.join(cacheDir, 'llms-full.txt'));
    await loadDocsCorpus({ fetchImpl: world.fetchImpl, cacheDir });
    expect(world.calls).toEqual([{ ifModifiedSince: undefined }, { ifModifiedSince: undefined }]);
  });

  it('reuses the last parse while the text is unchanged (304) and parses again when it changes', async () => {
    const world = makeWorld();
    const first = await loadDocsCorpus({ fetchImpl: world.fetchImpl, cacheDir });
    const second = await loadDocsCorpus({ fetchImpl: world.fetchImpl, cacheDir });
    expect(world.served200).toBe(1);
    // WHY reference identity: the headings arrays come from the parse result; a 304 that re-parsed would give new arrays.
    expect(second.pages[0].headings).toBe(first.pages[0].headings);
    world.full = `${FULL_TEXT}\n## Appendix heading\n`;
    world.lastModified = LM2;
    const third = await loadDocsCorpus({ fetchImpl: world.fetchImpl, cacheDir });
    expect(third.pages[0].headings).not.toBe(first.pages[0].headings);
  });

  it('never writes the cache for a text whose pages cannot be sectioned', async () => {
    // WHY a page URL that is not a URL: resolvePageSections reads its pathname, so joinCorpus throws after the text parsed.
    const world = makeWorld('# X\nSource: notaurl\n\n## H\n\nbody\n');
    const index = { pages: [{ url: 'notaurl.md', title: 'X', topic: '', topicPaths: [] }], counts: { totalEntries: 1, retainedPages: 1, placements: 1, excluded: 0 } };
    await expect(loadDocsCorpus({ fetchImpl: world.fetchImpl, cacheDir, index })).rejects.toThrow();
    expect(existsSync(path.join(cacheDir, 'llms-full.txt'))).toBe(false);
    expect(existsSync(path.join(cacheDir, 'meta.json'))).toBe(false);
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
    expect(existsSync(path.join(cacheDir, 'meta.json'))).toBe(false);
    expect(existsSync(path.join(cacheDir, 'llms-full.txt'))).toBe(false);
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
