/**
 * TRDD-FG8GXGEF Part 3e: the window/row builder and the Jev pool scorer of cc-docs-pass2.ts.
 *
 * Contract under test (work order design/tasks/WXJTXCAY-inc8-work-order.md, D1-D3, D5, D11):
 * - each window is one Jev row: page-title breadcrumb, the page synopsis as summary (never the parent
 *   lead), URL without fragment, every topic path, the window text as evidence;
 * - measureRow is the UTF-8 size of the row as postBatch serialises it, longest batch id included;
 * - ids come from resolvePageSections only, so an empty stripped page throws PARSE_ERROR as in direct read;
 * - scoreJevPool: both preflights (candidate count, payload bytes) and the empty-pool check fail before any
 *   request with the observed value and the cap, scores align one-to-one with the entries, Jev failures and an
 *   aborted signal propagate, the section statement is its own (never a page-pass cache entry), and the selection
 *   cap is JEV_CONFIG.MAX_RESULTS.
 *
 * Automated tests make no public-network calls: the Jev provider is a fake behind the fetchImpl seam.
 */

import {
  buildPageUnitWindows,
  measureRow,
  scoreJevPool,
  windowToJevRow,
} from '../../../src/tools/cc-docs/cc-docs-pass2.js';
import { resolvePageSections } from '../../../src/tools/cc-docs/page-sections.js';
import { DEFAULT_ROW_CAP_BYTES } from '../../../src/tools/cc-docs/scoring-windows.js';
import { formatJevUsage, matchStatement, selectWithJev, type JevRow } from '../../../src/utils/jev-select.js';
import * as jevSelect from '../../../src/utils/jev-select.js';
import { jevScoreCache } from '../../../src/utils/cache.js';
import { JEV_CONFIG, WIDE_RECALL_CONFIG } from '../../../src/utils/constants.js';
import { AppError, ErrorType } from '../../../src/types/error.js';

interface Sent {
  state: { rows: Array<Record<string, unknown>> };
  questions: Record<string, { instructions: string }>;
}

const ENV = { DOCS_LIBRARIAN_JEV_PROVIDER: 'openrouter', OPENROUTER_API_KEY: 'test-key' }; // ubs:ignore -- fake test fixture, not a real secret
const noSleep = (): Promise<void> => Promise.resolve();

/** Fake System One endpoint: records every request body and answers each row with score(row). */
function fakeProvider(score: (row: Record<string, unknown>) => number = () => 0.9): {
  fetchImpl: typeof fetch;
  requests: Sent[];
} {
  const requests: Sent[] = [];
  const fetchImpl = jest.fn(async (_url: string, init: RequestInit) => {
    const body = JSON.parse(init.body as string) as Sent;
    requests.push(body);
    const answers: Record<string, unknown> = {};
    body.state.rows.forEach(r => {
      answers[String(r.id) + '.match'] = { type: 'noul', noul: score(r) };
    });
    return new Response(JSON.stringify({ answers, usage: { input_tokens: 10 }, cost: 0.0001 }), { status: 200 });
  }) as unknown as typeof fetch;
  return { fetchImpl, requests };
}

/** The page fields the builder reads (the narrow page type of windowToJevRow). */
function pageOf(
  slug: string,
  title: string,
  extra: { summary?: string; topicPaths?: string[] } = {},
): { url: string; title: string; summary: string | undefined; topicPaths: string[] } {
  return {
    url: `https://code.claude.com/docs/en/${slug}.md`,
    title,
    summary: extra.summary,
    topicPaths: extra.topicPaths ?? ['Topics/Section'],
  };
}

describe('row-fields (D1)', () => {
  it('builds title, synopsis summary, fragment-free url and joined topics for every window', () => {
    const page = pageOf('hooks', 'Hooks', { summary: 'Hooks synopsis', topicPaths: ['Automation/Hooks', 'Reference/Hooks'] });
    const text = '# Hooks\n\nIntro text.\n\n## Setup\n\nParent lead text.\n\n### Child\n\nChild body.\n';
    const rows = buildPageUnitWindows(page, text).flatMap(u => u.windows.map(w => w.row));
    expect(rows.map(r => r.title)).toEqual([
      'Hooks (window 1/1)',
      'Hooks > Setup (window 1/1)',
      'Hooks > Setup > Child (window 1/1)',
    ]);
    for (const row of rows) {
      expect(row.url).toBe('https://code.claude.com/docs/en/hooks.md');
      expect(String(row.url)).not.toContain('#');
      expect(row.topics).toBe('Automation/Hooks | Reference/Hooks');
      // The synopsis, also for the level-3 unit whose parent lead is nonempty.
      expect(row.summary).toBe('Hooks synopsis');
      expect(Object.keys(row).sort()).toEqual(['evidence', 'summary', 'title', 'topics', 'url']);
    }
    expect(String(rows[2].evidence)).toContain('Child body.');
    expect(String(rows[2].evidence)).not.toContain('Parent lead text.');
  });

  it('omits an empty synopsis and an empty topic path instead of sending empty fields', () => {
    const page = pageOf('x', 'X', { summary: '', topicPaths: [''] });
    expect(Object.keys(windowToJevRow(page, [], 'e', 'window 1/1')).sort()).toEqual(['evidence', 'title', 'url']);
  });
});

describe('measure-row-bytes (D1)', () => {
  it('measures the UTF-8 size of the row serialised with the longest batch id', () => {
    const row: JevRow = {
      title: 'T "quoted" > back\\slash (window 1/1)',
      summary: 's',
      url: 'https://code.claude.com/docs/en/x.md',
      evidence: 'line one\nline "two" \\ end €€€',
    };
    // A batch-size change moves the longest id; forcing review here keeps measureRow honest.
    expect(JEV_CONFIG.BATCH_SIZE).toBe(16);
    const serialised = JSON.stringify({ ...row, id: `r${JEV_CONFIG.BATCH_SIZE - 1}` });
    expect(measureRow(row)).toBe(Buffer.byteLength(serialised, 'utf8'));
    // 3-byte characters: bytes exceed the string length, so a length-based measure would under-count.
    expect(measureRow(row)).toBeGreaterThan(serialised.length);
  });
});

describe('no-throw-on-big-lead (D1)', () => {
  it('windows a unit under a 30 KB parent lead without error and keeps every row under the row cap, because the lead is not in the row', () => {
    const lead = Array.from({ length: 300 }, (_, i) => `Lead paragraph ${i} ${'x'.repeat(80)}`).join('\n\n');
    expect(Buffer.byteLength(lead)).toBeGreaterThan(30000);
    const page = pageOf('big', 'Big', { summary: 'Short synopsis' });
    const built = buildPageUnitWindows(page, `# Big\n\nIntro.\n\n## Parent\n\n${lead}\n\n### Child\n\nChild body.\n`);
    expect(built.some(u => u.unit.headingPath.join('/') === 'Parent/Child')).toBe(true);
    const windows = built.flatMap(u => u.windows);
    expect(windows.length).toBeGreaterThan(0);
    for (const w of windows) {
      expect(w.rowBytes).toBe(measureRow(w.row));
      expect(w.rowBytes).toBeLessThanOrEqual(DEFAULT_ROW_CAP_BYTES);
    }
  });
});

describe('id-alignment (D11 a/b)', () => {
  it('takes every sectionId from resolvePageSections, intro and raw/ATX twins included', () => {
    const text = [
      '# P', 'intro', '',
      '## Setup Guide', 'a', '',
      '<h2>Setup Guide</h2>', 'b', '',
      '<h2 id="custom">Other</h2>', 'c', '',
      '### Child', 'd', '',
      '<h3>Child</h3>', 'e', '',
    ].join('\n');
    const page = pageOf('p', 'P');
    const expected = resolvePageSections(page.url, text).ids;
    expect(buildPageUnitWindows(page, text).map(u => u.unit.id)).toEqual(expected);
    expect(expected[0]).toBe('p'); // the bare page slug: the intro, which buildSectionTree alone never yields
    expect(expected).toContain('p--setup-guide~2');
    expect(expected).toContain('p--other--child~2');
  });
});

describe('empty-page-throws (D11 c)', () => {
  it('throws PARSE_ERROR for an empty stripped page, as direct read does', () => {
    const injected = [
      '> ## Documentation Index',
      '> Fetch the complete documentation index at: https://code.claude.com/docs/llms.txt',
      '> Use this file to discover all available pages before exploring further.',
      '',
      '',
    ].join('\n');
    let error: unknown;
    try {
      buildPageUnitWindows(pageOf('empty', 'Empty'), injected);
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).type).toBe(ErrorType.PARSE_ERROR);
  });
});

describe('scoreJevPool', () => {
  const texts = {
    source: 'cc-docs-section' as const,
    messages: {
      messagePrefix: 'Changelog pass',
      emptyMessage: 'Changelog pass found no version blocks.',
      poolWhat: 'the pool of version blocks',
      entryNoun: 'blocks',
      payloadWhat: 'the block payload',
      dropSentence: 'Scoring fewer than every block would hide versions.',
      suggestion: 'Narrow the version range.',
    },
  };
  const entry = (version: string, title: string): { payload: { version: string }; row: JevRow; rowBytes: number } => {
    const row: JevRow = { title, evidence: `notes of ${version}` };
    return { payload: { version }, row, rowBytes: measureRow(row) };
  };
  const manyEntries = (n: number): ReturnType<typeof entry>[] => Array.from({ length: n }, (_, i) => entry(`1.0.${i}`, `t${i}`));

  beforeEach(() => {
    jevScoreCache.clear();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('returns each payload aligned with the score of its own row', async () => {
    const provider = fakeProvider(r => (String(r.title) === 'second' ? 0.3 : 0.8));
    const result = await scoreJevPool('hooks', [entry('2.1.0', 'first'), entry('2.2.0', 'second')], {
      ...texts,
      env: ENV,
      fetchImpl: provider.fetchImpl,
      sleep: noSleep,
    });
    expect(result.scored.map(s => s.payload.version)).toEqual(['2.1.0', '2.2.0']);
    expect(result.scored.map(s => s.score)).toEqual([0.8, 0.3]);
    expect(result.usage).toBe(formatJevUsage(result.jev));
  });

  it('words the candidate-cap error with the passed message parts, before any request (D3 a)', async () => {
    const provider = fakeProvider();
    const error = await scoreJevPool('hooks', manyEntries(WIDE_RECALL_CONFIG.MAX_CANDIDATES + 1), {
      ...texts,
      env: ENV,
      fetchImpl: provider.fetchImpl,
      sleep: noSleep,
    }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AppError);
    const { message, suggestions } = error as AppError;
    const cap = WIDE_RECALL_CONFIG.MAX_CANDIDATES;
    expect(message).toBe(
      `Changelog pass: the pool of version blocks is ${cap + 1} blocks, above the cap (${cap} blocks). Scoring fewer than every block would hide versions.`,
    );
    expect(suggestions).toEqual(['Narrow the version range.']);
    expect(provider.requests).toHaveLength(0);
  });

  it('passes with a pool of exactly the candidate cap (D3 a boundary)', async () => {
    const provider = fakeProvider();
    const result = await scoreJevPool('hooks', manyEntries(WIDE_RECALL_CONFIG.MAX_CANDIDATES), {
      ...texts,
      env: ENV,
      fetchImpl: provider.fetchImpl,
      sleep: noSleep,
    });
    expect(result.scored).toHaveLength(WIDE_RECALL_CONFIG.MAX_CANDIDATES);
  });

  it('fails one byte below the summed row bytes and passes at exactly the summed row bytes (D3 b)', async () => {
    const entries = [entry('1.0.0', 'alpha'), entry('1.0.1', 'beta'), entry('1.0.2', 'gamma')];
    const sum = entries.reduce((acc, e) => acc + e.rowBytes, 0);

    const below = fakeProvider();
    const error = await scoreJevPool('hooks', entries, {
      ...texts,
      payloadCapBytes: sum - 1,
      env: ENV,
      fetchImpl: below.fetchImpl,
      sleep: noSleep,
    }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).message).toBe(
      `Changelog pass: the block payload is ${sum} B, above the cap (${sum - 1} B). Scoring fewer than every block would hide versions.`,
    );
    expect(below.requests).toHaveLength(0);

    const exact = fakeProvider();
    const result = await scoreJevPool('hooks', entries, { ...texts, payloadCapBytes: sum, env: ENV, fetchImpl: exact.fetchImpl, sleep: noSleep });
    expect(result.scored).toHaveLength(3);
  });

  it('fails an empty pool with the caller wording, before any request', async () => {
    const provider = fakeProvider();
    const error = await scoreJevPool('hooks', [], { ...texts, env: ENV, fetchImpl: provider.fetchImpl, sleep: noSleep }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).type).toBe(ErrorType.INVALID_INPUT);
    expect((error as AppError).message).toBe('Changelog pass found no version blocks.');
    expect(provider.requests).toHaveLength(0);
  });

  it('propagates a Jev failure instead of returning a partial result', async () => {
    const fetchImpl = jest.fn(async () => new Response('denied', { status: 401 })) as unknown as typeof fetch;
    const error = await scoreJevPool('hooks', [entry('1.0.0', 'alpha')], { ...texts, env: ENV, fetchImpl, sleep: noSleep }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).type).toBe(ErrorType.API_ERROR);
    expect((error as AppError).message).toContain('HTTP 401');
  });

  it('throws UNKNOWN with the caller wording when Jev returns the wrong number of scores', async () => {
    const provider = fakeProvider();
    // selectWithJev itself throws on a missing answer, so a count mismatch is only reachable through a stub.
    const real = jevSelect.selectWithJev;
    jest.spyOn(jevSelect, 'selectWithJev').mockImplementation(async (...args) => {
      const result = await real(...args);
      return { ...result, scores: result.scores.slice(0, -1) };
    });
    const error = await scoreJevPool('hooks', [entry('1.0.0', 'alpha'), entry('1.0.1', 'beta')], {
      ...texts,
      env: ENV,
      fetchImpl: provider.fetchImpl,
      sleep: noSleep,
    }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).type).toBe(ErrorType.UNKNOWN);
    expect((error as AppError).message).toBe(
      'Changelog pass: internal invariant: Jev returned 1 scores for 2 blocks, or a non-finite score; scores must align one-to-one with the pool.',
    );
  });

  it('fails with the abort reason and returns no partial result', async () => {
    const provider = fakeProvider();
    const controller = new AbortController();
    controller.abort(new Error('deadline'));
    await expect(
      scoreJevPool('hooks', [entry('1.0.0', 'alpha')], { ...texts, env: ENV, fetchImpl: provider.fetchImpl, sleep: noSleep, signal: controller.signal }),
    ).rejects.toThrow('deadline');
    expect(provider.requests).toHaveLength(0);
  });

  it('selects JEV_CONFIG.MAX_RESULTS entries when 25 entries score equally (D5)', async () => {
    const provider = fakeProvider(() => 0.9);
    const result = await scoreJevPool('hooks', manyEntries(25), { ...texts, env: ENV, fetchImpl: provider.fetchImpl, sleep: noSleep });
    expect(result.scored).toHaveLength(25);
    expect(result.jev.selected).toHaveLength(20);
    expect(JEV_CONFIG.MAX_RESULTS).toBe(20);
  });

  it('asks the section statement in every request (D2)', async () => {
    const provider = fakeProvider();
    await scoreJevPool('hooks', [entry('1.0.0', 'alpha')], { ...texts, env: ENV, fetchImpl: provider.fetchImpl, sleep: noSleep });
    expect(provider.requests[0].questions['r0.match'].instructions).toContain(matchStatement('hooks', 'cc-docs-section'));
  });
});

describe('statement-isolation (D2)', () => {
  beforeEach(() => {
    jevScoreCache.clear();
  });

  it('gives the section pass its own statement and leaves the three existing statements byte-identical', () => {
    const q = JSON.stringify('hooks');
    expect(matchStatement('hooks', 'docs')).toBe(`This is the result a developer searching Apple developer documentation for ${q} wants.`);
    expect(matchStatement('hooks', 'wwdc')).toBe(`This WWDC session is what a developer looking for ${q} should watch.`);
    expect(matchStatement('hooks', 'cc-docs')).toBe(
      `This Claude Code documentation page is what a developer looking for ${q} should read. Its "topics" value is a list of the topic paths the page is filed under, separated by " | " (the first one is the primary path).`,
    );
    expect(matchStatement('hooks', 'cc-docs-section')).not.toBe(matchStatement('hooks', 'cc-docs'));
    expect(matchStatement('hooks', 'cc-docs-section')).toContain('section of a Claude Code documentation page');
  });

  it('does not reuse a page-pass cached score for the same row (the cache key hashes the statement)', async () => {
    const rows: JevRow[] = [{ title: 'Same row' }];
    const provider = fakeProvider();
    const first = await selectWithJev('q', rows, { env: ENV, fetchImpl: provider.fetchImpl, sleep: noSleep, source: 'cc-docs' });
    const second = await selectWithJev('q', rows, { env: ENV, fetchImpl: provider.fetchImpl, sleep: noSleep, source: 'cc-docs-section' });
    expect(first.requests).toBe(1);
    expect(second.requests).toBe(1);
  });
});
