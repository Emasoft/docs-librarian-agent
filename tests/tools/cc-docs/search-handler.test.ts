/**
 * TRDD-FG8GXGEF Part 3c — search_claude_code_docs handler wiring: live index, docs corpus (llms-full.txt), recall, report file, inline answer.
 *
 * Contract under test:
 * - the answer is the short inline shape and the report file it names holds the full section text; the line ranges it prints point at the report;
 * - maxResults counts listed sections, maxPages the pages the Jev page pass keeps; only sections scoring at least NO_STRONG_MATCH are listed (the best one always is);
 * - the changelog is scored by the page pass but never searched by section and never takes a maxPages slot; its pointer appears only at WEAK_MATCH or above;
 * - one whole-tool deadline reaches every stage; a caller abort fails with the caller's own reason;
 * - preflights fail before any request; a corpus failure or a report write failure fails the whole call (no stale cache, no partial answer);
 * - displayed sectionIds and their report text equal what direct read returns.
 *
 * No network: ONE fetchImpl routes the index, llms-full.txt, the pages (direct read) and a fake Jev System One endpoint. The corpus cache and the
 * reports directory are real temp directories per test, removed in afterEach. Band boundaries are tested; a live query's band never is.
 */

import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AppError, ErrorType } from '../../../src/types/error.js';
import { handleSearchClaudeCodeDocs } from '../../../src/tools/cc-docs/cc-docs-handlers.js';
import { readClaudeCodeDoc } from '../../../src/tools/cc-docs/cc-docs-direct-read.js';
import { jevScoreCache } from '../../../src/utils/cache.js';
import {
  CC_DOCS_CHANGELOG_URL,
  CC_DOCS_CORPUS_CACHE_DIR_ENV,
  CC_DOCS_FULL_URL,
  CC_DOCS_QUERY_COST_CAP_CHARS,
  CC_DOCS_REPORTS_DIR_ENV,
  JEV_CONFIG,
} from '../../../src/utils/constants.js';

const BASE = 'https://code.claude.com/docs/en/';
const INDEX_URL = 'https://code.claude.com/docs/llms.txt';
const JEV_URL = 'https://openrouter.ai/api/v1/systemone';
const LAST_MODIFIED = 'Sat, 28 Nov 2026 10:00:00 GMT';
const ENV = { DOCS_LIBRARIAN_JEV_PROVIDER: 'openrouter', OPENROUTER_API_KEY: 'test-key' }; // ubs:ignore fake test key, not a secret
const noSleep = (): Promise<void> => Promise.resolve();

const BLOCKQUOTE = [
  '> ## Documentation Index',
  '> Fetch the complete documentation index at: https://code.claude.com/docs/llms.txt',
  '> Use this file to discover all available pages before exploring further.',
].join('\n');

type Stage = 'index' | 'full' | 'page' | 'pageJev' | 'sectionJev';

interface Call {
  url: string;
  init: RequestInit;
  stage: Stage;
  /** The evidence of every row of a Jev request. */
  evidence: string[];
}

interface WorldConfig {
  slugs: string[];
  /** Raw page text by slug (a leading documentation-index blockquote is allowed); a slug without a text has no llms-full.txt entry and answers 404 as a page. */
  pages?: Record<string, string>;
  /** Page-pass score by slug (default 0.1). */
  pageScore?: Record<string, number>;
  /** Section-pass score of a window by its evidence (default: 0.9 when it contains HIT, else 0.1). */
  sectionScore?: (evidence: string) => number;
  /** The status llms-full.txt answers with (default 200). */
  fullStatus?: number;
  /** The stage that never answers; 'abortable' rejects with the signal's reason when aborted, like a real fetch. */
  hang?: { stage: Stage; abortable?: boolean };
  /** The stage that answers normally, but only after this many ms. */
  late?: { stage: Stage; ms: number };
}

const titleOf = (slug: string): string => `Title ${slug}`;

function indexText(slugs: string[]): string {
  return [
    '# Claude Code documentation',
    '',
    '> Test index.',
    '',
    '## Test pages',
    '',
    ...slugs.map(slug => `- [${titleOf(slug)}](${BASE}${slug}.md): Summary of ${slug}`),
    '',
  ].join('\n');
}

function makeResponse(url: string, body: string, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: status === 200 ? 'OK' : String(status),
    headers: new Headers({ 'Content-Type': 'text/plain; charset=utf-8' }),
    url,
    redirected: false,
    text: () => Promise.resolve(body),
  } as unknown as Response;
}

/** The llms-full.txt text of the pages: `# Title`, a Source line, then the page text without its title line (and without the injected blockquote). */
function fullText(slugs: string[], pages: Record<string, string>): string {
  return slugs
    .filter(slug => pages[slug] !== undefined)
    .map(slug => {
      const body = pages[slug].replace(`${BLOCKQUOTE}\n\n`, '');
      return `# ${titleOf(slug)}\nSource: ${BASE}${slug}\n${body.split('\n').slice(1).join('\n')}\n`;
    })
    .join('\n');
}

function makeWorld(config: WorldConfig): {
  fetchImpl: typeof fetch;
  calls: Call[];
  stageCalls: (stage: Stage) => Call[];
} {
  const calls: Call[] = [];
  const delayed = new WeakSet<RequestInit>();
  const pages = config.pages ?? {};
  const sectionScore = config.sectionScore ?? ((evidence: string): number => (evidence.includes('HIT') ? 0.9 : 0.1));
  const full = fullText(config.slugs, pages);
  const fetchImpl = ((input: string, init: RequestInit = {}): Promise<Response> => {
    const url = String(input);
    const rows = url.startsWith(JEV_URL) ? (JSON.parse(init.body as string) as { state: { rows: Array<{ id: string; title: string; evidence?: string }> } }).state.rows : [];
    const stage: Stage = url.startsWith(JEV_URL)
      ? (rows[0]?.evidence ?? 'Sections: ').startsWith('Sections: ')
        ? 'pageJev'
        : 'sectionJev'
      : url === CC_DOCS_FULL_URL
        ? 'full'
        : url.startsWith(INDEX_URL)
          ? 'index'
          : 'page';
    if (!delayed.has(init)) {
      calls.push({ url, init, stage, evidence: rows.map(r => r.evidence ?? '') });
    }
    // Assumes a fresh init object per request (true for every caller today); a reused init would skip both the delay and the recording.
    if (config.late?.stage === stage && !delayed.has(init)) {
      delayed.add(init);
      return new Promise<Response>(resolve => {
        setTimeout(() => resolve(fetchImpl(input, init)), config.late?.ms);
      });
    }
    if (config.hang?.stage === stage) {
      return new Promise<Response>((_resolve, reject) => {
        if (config.hang?.abortable) {
          init.signal?.addEventListener('abort', () => reject(init.signal?.reason as Error), { once: true });
        }
      });
    }
    if (stage === 'index') {
      return Promise.resolve(makeResponse(url, indexText(config.slugs)));
    }
    if (stage === 'full') {
      return Promise.resolve(
        new Response(config.fullStatus !== undefined && config.fullStatus !== 200 ? 'boom' : full, {
          status: config.fullStatus ?? 200,
          headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Last-Modified': LAST_MODIFIED },
        }),
      );
    }
    if (stage === 'page') {
      const slug = new URL(url).pathname.replace(/^.*\/(.*)\.md$/, '$1');
      const body = pages[slug];
      return Promise.resolve(body === undefined ? makeResponse(url, '', 404) : makeResponse(url, body));
    }
    const answers: Record<string, unknown> = {};
    for (const row of rows) {
      const title = String(row.title);
      const score =
        stage === 'sectionJev'
          ? sectionScore(String(row.evidence))
          : (config.pageScore?.[title.replace(/^Title /, '').replace(/ \(window \d+\/\d+\)$/, '')] ?? 0.1);
      answers[`${String(row.id)}.match`] = { type: 'noul', noul: score };
    }
    return Promise.resolve(new Response(JSON.stringify({ answers, usage: { input_tokens: 10 }, cost: 0.0001 }), { status: 200 }));
  }) as unknown as typeof fetch;
  return { fetchImpl, calls, stageCalls: stage => calls.filter(c => c.stage === stage) };
}

/** A page with an intro and the given sections; a section text containing HIT is matched by the default section-pass fake. */
const pageBody = (title: string, sections: Array<[string, string]>): string =>
  `# ${title}\n\nIntro of ${title}.\n\n` + sections.map(([h, t]) => `## ${h}\n\n${t}\n`).join('\n');

const HIT_PAGE = (title: string): string => pageBody(title, [['Alpha', 'HIT alpha text.'], ['Beta', 'plain beta text.']]);

const run = (
  world: ReturnType<typeof makeWorld>,
  maxPages: number,
  maxResults: number,
  extra: { signal?: AbortSignal; deadlineMs?: number; query?: string } = {},
): Promise<string> =>
  handleSearchClaudeCodeDocs(extra.query ?? 'hooks', maxPages, maxResults, {
    env: ENV,
    fetchImpl: world.fetchImpl,
    sleep: noSleep,
    signal: extra.signal,
    deadlineMs: extra.deadlineMs,
  });

async function failure(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error('expected the call to fail');
}

let cacheDir: string;
let reportsDir: string;
beforeEach(() => {
  jevScoreCache.clear();
  cacheDir = mkdtempSync(path.join(os.tmpdir(), 'cc-docs-search-cache-'));
  reportsDir = mkdtempSync(path.join(os.tmpdir(), 'cc-docs-search-reports-'));
  process.env[CC_DOCS_CORPUS_CACHE_DIR_ENV] = cacheDir;
  process.env[CC_DOCS_REPORTS_DIR_ENV] = reportsDir;
});
afterEach(() => {
  delete process.env[CC_DOCS_CORPUS_CACHE_DIR_ENV];
  delete process.env[CC_DOCS_REPORTS_DIR_ENV];
  rmSync(cacheDir, { recursive: true, force: true });
  rmSync(reportsDir, { recursive: true, force: true });
});

/** The report named by the `Report:` line of an answer: its path, text and lines. */
function reportOf(out: string): { file: string; text: string; lines: string[] } {
  const match = /^Report: (\S+) {2}\(grep it; full section text, code intact\)$/m.exec(out);
  if (match === null) {
    throw new Error(`no Report line in the answer:\n${out}`);
  }
  const text = readFileSync(match[1], 'utf8');
  return { file: match[1], text, lines: text.split('\n') };
}

const listingLines = (out: string): string[] => out.split('\n').filter(l => /^\d+\. /.test(l));

describe('handler answer and report', () => {
  it('writes the report first, then answers with the short inline shape whose line ranges point at the report', async () => {
    const world = makeWorld({
      slugs: ['a', 'b', 'c'],
      pages: {
        a: pageBody('A', [['One', 'HIT a1.'], ['Two', 'plain a2.']]),
        b: pageBody('B', [['One', 'plain b1.']]),
        c: pageBody('C', [['One', 'plain c1.']]),
      },
      pageScore: { a: 0.9 },
    });
    const out = await run(world, 2, 5);
    const lines = out.split('\n');
    expect(lines[0]).toBe('Claude Code docs search: "hooks"');
    expect(lines[1]).toBe('Best match: strong (best score 0.900)');
    const report = reportOf(out);
    expect(path.dirname(report.file)).toBe(reportsDir);
    expect(path.basename(report.file)).toMatch(/^\d{8}_\d{6}[+-]\d{4}-hooks\.md$/);
    expect(report.text).toContain('HIT a1.');
    expect(report.text).toContain(`- llms-full.txt Last-Modified: ${LAST_MODIFIED}`);

    const first = listingLines(out)[0];
    const m = /^1\. (.+) \| (\S+) \| 0\.900 \| report lines (\d+)-(\d+) \(best window (\d+)-(\d+)\)$/.exec(first);
    expect(m).not.toBeNull();
    const [, where, id, blockStart, blockEnd, winStart, winEnd] = m!.map((v, i) => (i >= 3 ? Number(v) : v)) as [string, string, string, number, number, number, number];
    expect(where).toBe('Title a > One');
    expect(report.lines[blockStart - 1]).toBe(`### ${where}`);
    expect(report.lines[blockStart]).toContain(`sectionId: ${id} | score: 0.900`);
    expect(report.lines.slice(blockStart + 3, blockEnd).join('\n')).toContain('HIT a1.');
    expect(winStart).toBeGreaterThanOrEqual(blockStart + 4);
    expect(winEnd).toBeLessThanOrEqual(blockEnd);
    // The rank-1 window is printed verbatim under its label, and the label points at the same section lines.
    expect(out).toContain(`Best-scoring part of #1 (window 1/1; the answer may be elsewhere in the section, see report lines ${blockStart}-${blockEnd}):\n## One\n\nHIT a1.`);
    expect(lines[lines.length - 1]).toMatch(/^Jev: \d+ requests?, \d+ input tokens, \$\d/);
  });

  it('lists at most maxResults sections, only those at or above NO_STRONG_MATCH, while the report holds all of them', async () => {
    const pages = {
      a: pageBody('A', [['One', 'HIT a1.'], ['Two', 'HIT a2.']]),
      b: pageBody('B', [['One', 'HIT b1.'], ['Two', 'HIT b2.']]),
      c: pageBody('C', [['One', 'HIT c1.'], ['Two', 'plain c2.']]),
    };
    const few = await run(makeWorld({ slugs: ['a', 'b', 'c'], pages, pageScore: { a: 0.9, b: 0.8, c: 0.7 } }), 5, 2);
    expect(listingLines(few)).toHaveLength(2);
    jevScoreCache.clear();
    const all = await run(makeWorld({ slugs: ['a', 'b', 'c'], pages, pageScore: { a: 0.9, b: 0.8, c: 0.7 } }), 5, 20);
    // Five sections hold HIT (0.9); the intros and the plain section score 0.1 and are neither listed nor reported.
    expect(listingLines(all)).toHaveLength(5);
    expect(reportOf(all).text).toContain('- Reported sections: 5');
    expect(reportOf(few).text).toContain('- Reported sections: 5');
  });

  it('caps the report at 4 times maxResults', async () => {
    const sections: Array<[string, string]> = Array.from({ length: 6 }, (_, i) => [`Sec ${i}`, `HIT text ${i}.`]);
    const world = makeWorld({ slugs: ['a'], pages: { a: pageBody('A', sections) }, pageScore: { a: 0.9 } });
    const out = await run(world, 1, 1);
    expect(listingLines(out)).toHaveLength(1);
    expect(reportOf(out).text).toContain('- Reported sections: 4');
  });

  it('reports the best section and a weak band, or a none band, when nothing reaches the strong threshold; the best section is always listed', async () => {
    const weak = await run(makeWorld({ slugs: ['a'], pages: { a: HIT_PAGE('A') }, sectionScore: () => 0.4 }), 3, 5);
    expect(weak.split('\n')[1]).toBe('Best match: weak (best score 0.400)');
    expect(listingLines(weak).length).toBeGreaterThan(0);
    jevScoreCache.clear();
    const none = await run(makeWorld({ slugs: ['a'], pages: { a: HIT_PAGE('A') }, sectionScore: () => 0.1 }), 3, 5);
    expect(none.split('\n')[1]).toBe('Best match: none (best score 0.100)');
    expect(listingLines(none)).toHaveLength(1);
    expect(reportOf(none).text).toContain('- Reported sections: 1');
  });

  it('uses the band thresholds of JEV_CONFIG exactly: WEAK_MATCH is strong, just below it is weak', async () => {
    const at = await run(makeWorld({ slugs: ['a'], pages: { a: HIT_PAGE('A') }, sectionScore: () => JEV_CONFIG.WEAK_MATCH }), 3, 5);
    expect(at.split('\n')[1]).toContain('Best match: strong');
    jevScoreCache.clear();
    const below = await run(makeWorld({ slugs: ['a'], pages: { a: HIT_PAGE('A') }, sectionScore: () => JEV_CONFIG.WEAK_MATCH - 0.01 }), 3, 5);
    expect(below.split('\n')[1]).toContain('Best match: weak');
  });

  it('maxPages is the number of pages the Jev page pass keeps', async () => {
    const slugs = ['a', 'b', 'c', 'd'];
    const world = makeWorld({
      slugs,
      pages: Object.fromEntries(slugs.map(s => [s, HIT_PAGE(s)])),
      pageScore: { a: 0.9, b: 0.8, c: 0.7, d: 0.6 },
    });
    const out = await run(world, 2, 5);
    expect(reportOf(out).text).toContain(`- Pages kept by the page pass: ${BASE}a.md, ${BASE}b.md`);
    expect(world.stageCalls('pageJev')).toHaveLength(1);
  });

  it('displays only sectionIds whose report text equals what direct read returns; the injected blockquote never appears', async () => {
    const raw = `${BLOCKQUOTE}\n\n${pageBody('Ids', [['Alpha', 'HIT alpha text.'], ['Beta', 'HIT beta text.']])}`;
    const url = `${BASE}ids.md`;
    const world = makeWorld({ slugs: ['ids'], pages: { ids: raw }, pageScore: { ids: 0.9 } });
    const out = await run(world, 3, 5);
    const report = reportOf(out);
    expect(out).not.toContain('Documentation Index');
    expect(report.text).not.toContain('Documentation Index');
    const shown = [...report.text.matchAll(/^sectionId: (\S+) \|/gm)].map(m => m[1]);
    expect(shown.length).toBeGreaterThanOrEqual(2);
    for (const id of shown) {
      const expected = await readClaudeCodeDoc(url, id, { fetchImpl: world.fetchImpl });
      expect(report.text).toContain(expected.replace(/\n$/, ''));
    }
  });
});

describe('handler changelog', () => {
  const changelogPages = {
    changelog: '# Changelog\n\nIntro.\n\n## 2.1.0\n\nHIT CHANGELOG-SECRET entry.\n',
    alpha: HIT_PAGE('Alpha'),
    beta: HIT_PAGE('Beta'),
  };

  it('never searches the changelog by section and never gives it a maxPages slot; the pointer carries its page-pass score', async () => {
    const world = makeWorld({ slugs: ['changelog', 'alpha', 'beta'], pages: changelogPages, pageScore: { changelog: 0.95, alpha: 0.85, beta: 0.5 } });
    const out = await run(world, 1, 5, { query: 'CHANGELOG-SECRET' });
    const report = reportOf(out);
    expect(report.text).toContain(`- Pages kept by the page pass: ${BASE}alpha.md`);
    expect(world.stageCalls('sectionJev').flatMap(c => c.evidence).some(e => e.includes('CHANGELOG-SECRET'))).toBe(false);
    expect(report.text).not.toContain('CHANGELOG-SECRET entry');
    expect(out).toContain(`Changelog: ${CC_DOCS_CHANGELOG_URL}`);
    expect(out).toContain('0.950');
    expect(report.text).toContain(`Changelog: ${CC_DOCS_CHANGELOG_URL}`);
  });

  it('adds no pointer when the changelog page scores below WEAK_MATCH', async () => {
    const world = makeWorld({ slugs: ['changelog', 'alpha'], pages: changelogPages, pageScore: { changelog: JEV_CONFIG.WEAK_MATCH - 0.01, alpha: 0.85 } });
    const out = await run(world, 1, 5);
    expect(out).not.toContain('Changelog:');
    expect(reportOf(out).text).not.toContain('Changelog:');
  });

  it('adds the pointer when the changelog page scores exactly WEAK_MATCH', async () => {
    const world = makeWorld({ slugs: ['changelog', 'alpha'], pages: changelogPages, pageScore: { changelog: JEV_CONFIG.WEAK_MATCH, alpha: 0.85 } });
    expect(await run(world, 1, 5)).toContain('Changelog:');
  });
});

describe('handler deadline: one deadline reaches every stage', () => {
  // WHY real timers and a few hundred ms: the corpus cache is a real directory, and fake timers cannot wait for real file I/O.
  const STAGES: Stage[] = ['index', 'full', 'pageJev', 'sectionJev'];

  for (const stage of STAGES) {
    it(`a ${stage} that never answers fails with TIMEOUT at the deadline and starts no later Jev stage`, async () => {
      const world = makeWorld({ slugs: ['alpha'], pages: { alpha: HIT_PAGE('Alpha') }, pageScore: { alpha: 0.9 }, hang: { stage } });
      const err = await failure(run(world, 3, 5, { deadlineMs: 500 }));
      expect(err).toBeInstanceOf(AppError);
      expect((err as AppError).type).toBe(ErrorType.TIMEOUT);
      expect(world.stageCalls(stage).length).toBeGreaterThan(0);
      if (stage === 'index' || stage === 'full') {
        // The stage's own request was cancelled through the deadline signal.
        expect(world.stageCalls(stage)[0].init.signal?.aborted).toBe(true);
      }
      for (const later of ['pageJev', 'sectionJev'] as const) {
        if (STAGES.indexOf(later) > STAGES.indexOf(stage)) {
          expect(world.stageCalls(later)).toHaveLength(0);
        }
      }
      expect(readdirSync(reportsDir)).toHaveLength(0);
    });
  }

  it('an index that answers AFTER the deadline fails with TIMEOUT and no corpus or Jev request is ever made', async () => {
    const world = makeWorld({ slugs: ['alpha'], pages: { alpha: HIT_PAGE('Alpha') }, pageScore: { alpha: 0.9 }, late: { stage: 'index', ms: 900 } });
    const err = await failure(run(world, 3, 5, { deadlineMs: 300 }));
    expect((err as AppError).type).toBe(ErrorType.TIMEOUT);
    await new Promise(resolve => setTimeout(resolve, 1000));
    expect(world.stageCalls('index')).toHaveLength(1);
    expect(world.stageCalls('pageJev')).toHaveLength(0);
    expect(world.stageCalls('sectionJev')).toHaveLength(0);
    expect(readdirSync(reportsDir)).toHaveLength(0);
  });

  it('rejects with the caller reason, not TIMEOUT, when the caller aborts an in-flight llms-full.txt fetch', async () => {
    const world = makeWorld({ slugs: ['alpha'], pages: { alpha: HIT_PAGE('Alpha') }, pageScore: { alpha: 0.9 }, hang: { stage: 'full', abortable: true } });
    const controller = new AbortController();
    const settled = run(world, 3, 5, { signal: controller.signal }).catch((e: unknown) => e);
    while (world.stageCalls('full').length === 0) {
      await new Promise(resolve => setImmediate(resolve));
    }
    const reason = new Error('caller gave up');
    controller.abort(reason);
    expect(await settled).toBe(reason);
  });
});

describe('handler failures', () => {
  it('fails the whole call when llms-full.txt cannot be fetched: no stale fallback, no Jev request, no report, a retry suggestion', async () => {
    const world = makeWorld({ slugs: ['alpha'], pages: { alpha: HIT_PAGE('Alpha') }, pageScore: { alpha: 0.9 }, fullStatus: 500 });
    const err = await failure(run(world, 3, 5));
    expect(err).toBeInstanceOf(AppError);
    expect((err as AppError).type).toBe(ErrorType.NETWORK_ERROR);
    expect((err as AppError).suggestions?.join(' ')).toMatch(/retry|network/i);
    expect(world.stageCalls('pageJev')).toHaveLength(0);
    expect(readdirSync(reportsDir)).toHaveLength(0);
  });

  it('fails the whole call, naming DOCS_LIBRARIAN_REPORTS_DIR, when the report cannot be written; nothing is returned', async () => {
    const blocker = path.join(reportsDir, 'a-file');
    writeFileSync(blocker, 'x');
    process.env[CC_DOCS_REPORTS_DIR_ENV] = path.join(blocker, 'reports');
    const world = makeWorld({ slugs: ['alpha'], pages: { alpha: HIT_PAGE('Alpha') }, pageScore: { alpha: 0.9 } });
    const err = await failure(run(world, 3, 5));
    expect(err).toBeInstanceOf(AppError);
    expect((err as AppError).type).toBe(ErrorType.CACHE_ERROR);
    expect((err as AppError).suggestions?.join(' ')).toContain(CC_DOCS_REPORTS_DIR_ENV);
  });

  it('with Jev off (no key, or RERANK=0 beside a key) answers from the docs site search endpoint and makes no Jev call', async () => {
    const answer = [
      '# Search results for "hooks"',
      '',
      '## Alpha',
      '',
      'Source: https://code.claude.com/docs/en/alpha#alpha',
      'Path: /en/alpha',
      'Score: 0.91',
      '',
      '## Alpha',
      '',
      'HIT alpha text.',
      '',
    ].join('\n');
    for (const env of [{}, { ...ENV, DOCS_LIBRARIAN_JEV_RERANK: '0' }]) {
      const world = makeWorld({ slugs: ['alpha'], pages: { alpha: HIT_PAGE('Alpha') } });
      const endpointCalls: string[] = [];
      const fetchImpl = ((url: string, init: RequestInit) => {
        if (!url.includes('/.well-known/search')) {
          return world.fetchImpl(url, init);
        }
        endpointCalls.push(url);
        return Promise.resolve(new Response(answer, { headers: { 'Content-Type': 'text/markdown' } }));
      }) as unknown as typeof fetch;
      const out = await handleSearchClaudeCodeDocs('hooks', 3, 5, { env, fetchImpl, sleep: noSleep });
      expect(endpointCalls).toEqual(['https://code.claude.com/docs/.well-known/search?q=hooks']);
      expect(listingLines(out)).toEqual(['1. Alpha | alpha--alpha | 0.91 | https://code.claude.com/docs/en/alpha.md#alpha']);
      expect(out).toContain('because Jev is off');
      const report = /^Report: (\S+)/m.exec(out)?.[1] ?? '';
      expect(readFileSync(report, 'utf8')).toContain('HIT alpha text.');
      expect([...world.stageCalls('pageJev'), ...world.stageCalls('sectionJev')]).toHaveLength(0);
    }
  });

  /** A search with Jev off whose endpoint answers with the given body and status. */
  const withoutJev = (world: ReturnType<typeof makeWorld>, body: string, status = 200): Promise<string> => {
    const fetchImpl = ((url: string, init: RequestInit) =>
      url.includes('/.well-known/search')
        ? Promise.resolve(new Response(body, { status, headers: { 'Content-Type': 'text/markdown' } }))
        : world.fetchImpl(url, init)) as unknown as typeof fetch;
    return handleSearchClaudeCodeDocs('hooks', 3, 5, { env: {}, fetchImpl, sleep: noSleep });
  };
  const oneHit = (source: string): string => `# Search results for "hooks"\n\n## Alpha\n\nSource: ${source}\nPath: /en/x\nScore: 0.9\n\ntext\n`;

  it('with Jev off, an endpoint HTTP error fails the search', async () => {
    const err = await failure(withoutJev(makeWorld({ slugs: ['alpha'] }), 'boom', 500));
    expect((err as AppError).type).toBe(ErrorType.NETWORK_ERROR);
  });

  it('with Jev off, no endpoint result is said plainly and downloads nothing else', async () => {
    const world = makeWorld({ slugs: ['alpha'] });
    expect(await withoutJev(world, '# Search results for "hooks"\n')).toContain('No results.');
    expect(world.calls).toHaveLength(0);
  });

  it('with Jev off, a docs text download failure still lists the results and says why there is no sectionId', async () => {
    const world = makeWorld({ slugs: ['alpha'], pages: { alpha: HIT_PAGE('Alpha') }, fullStatus: 500 });
    const out = await withoutJev(world, oneHit(`${BASE}alpha#alpha`));
    expect(out).toContain('No sectionIds: the docs text could not be loaded');
    expect(listingLines(out)).toEqual([`1. Alpha | no sectionId | 0.9 | ${BASE}alpha.md#alpha`]);
  });

  it('with Jev off, a changelog result points at the changelog tool, even when it matches a section', async () => {
    const world = makeWorld({ slugs: ['alpha', 'changelog'], pages: { changelog: pageBody('Changelog', [['2.1.15', 'fixed a thing.']]) } });
    const out = await withoutJev(world, oneHit(`${BASE}changelog#2-1-15`));
    expect(listingLines(out)).toEqual([`1. Alpha | read with get_claude_code_changelog | 0.9 | ${CC_DOCS_CHANGELOG_URL}#2-1-15`]);
  });

  it('a blank query is INVALID_INPUT naming a blank query, with Jev on or off, and the fetch stub is never called', async () => {
    const world = makeWorld({ slugs: ['alpha'], pages: { alpha: HIT_PAGE('Alpha') } });
    const on = await failure(run(world, 3, 5, { query: '   ' }));
    expect((on as AppError).type).toBe(ErrorType.INVALID_INPUT);
    expect((on as AppError).message).toContain('the query is blank');
    const off = await failure(handleSearchClaudeCodeDocs('\n\t', 3, 5, { env: {}, fetchImpl: world.fetchImpl, sleep: noSleep }));
    expect((off as AppError).message).toContain('the query is blank');
    expect((off as AppError).message).not.toContain('requires Jev');
    expect(world.calls).toHaveLength(0);
  });

  it('an explicit provider without its key rejects with the resolver error and makes zero fetches', async () => {
    const world = makeWorld({ slugs: ['alpha'], pages: { alpha: HIT_PAGE('Alpha') } });
    const err = await failure(handleSearchClaudeCodeDocs('hooks', 3, 5, { env: { DOCS_LIBRARIAN_JEV_PROVIDER: 'openrouter' }, fetchImpl: world.fetchImpl, sleep: noSleep }));
    expect((err as AppError).type).toBe(ErrorType.INVALID_INPUT);
    expect((err as AppError).message).toMatch(/needs OPENROUTER_API_KEY/);
    expect(world.calls).toHaveLength(0);
  });

  it('a key alone (no RERANK, no PROVIDER) lets the search run', async () => {
    const world = makeWorld({ slugs: ['alpha'], pages: { alpha: HIT_PAGE('Alpha') }, pageScore: { alpha: 0.9 } });
    const text = await handleSearchClaudeCodeDocs('hooks', 3, 5, { env: { OPENROUTER_API_KEY: 'test-key' }, fetchImpl: world.fetchImpl, sleep: noSleep }); // ubs:ignore fake test key, not a secret
    expect(text).toContain('Best match:');
    expect(world.calls.length).toBeGreaterThan(0);
  });

  it('an over-long query, and a query one character over the cost cap, are INVALID_INPUT before any request', async () => {
    const world = makeWorld({ slugs: ['alpha'], pages: { alpha: HIT_PAGE('Alpha') } });
    const long = await failure(run(world, 3, 5, { query: 'q'.repeat(60_000) }));
    expect((long as AppError).type).toBe(ErrorType.INVALID_INPUT);
    expect((long as AppError).message).toContain('60002 characters once JSON-encoded');
    const query = 'q'.repeat(CC_DOCS_QUERY_COST_CAP_CHARS - 1);
    expect(JSON.stringify(query).length).toBe(CC_DOCS_QUERY_COST_CAP_CHARS + 1);
    const over = await failure(run(world, 3, 5, { query }));
    expect((over as AppError).message).toContain(`${CC_DOCS_QUERY_COST_CAP_CHARS + 1} characters once JSON-encoded`);
    expect(world.calls).toHaveLength(0);
  });
});
