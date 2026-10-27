/**
 * TRDD-WXJTXCAY increment 8a — Jev pass 2: scoring of section windows.
 *
 * Contract under test (work order design/tasks/WXJTXCAY-inc8-work-order.md, D1-D3, D5, D11, slice 8a):
 * - each window is one Jev row: page-title breadcrumb, the page synopsis as summary (never the parent
 *   lead), URL without fragment, every topic path, the window text as evidence;
 * - measureRow is the UTF-8 size of the row as postBatch serialises it, longest batch id included;
 * - both preflights (window count, payload bytes) fail before any request with the observed value and the cap;
 * - pass 2 has its own Jev statement, so its scores never share pass-1 cache entries;
 * - the window selection cap is JEV_CONFIG.MAX_RESULTS, independent of any caller unit cap;
 * - ids come from resolvePageSections only, so an empty stripped page throws PARSE_ERROR as in direct read.
 *
 * Automated tests make no public-network calls: the Jev provider is a fake behind the fetchImpl seam.
 */

import {
  measureRow,
  scoreJevPool,
  scorePass2Windows,
  windowToJevRow,
  type Pass2Result,
} from '../../../src/tools/cc-docs/cc-docs-pass2.js';
import type { FetchedSelectedPage } from '../../../src/tools/cc-docs/cc-docs-fetch.js';
import { resolvePageSections } from '../../../src/tools/cc-docs/page-sections.js';
import { formatJevUsage, matchStatement, selectWithJev, type JevRow } from '../../../src/utils/jev-select.js';
import * as jevSelect from '../../../src/utils/jev-select.js';
import { jevScoreCache } from '../../../src/utils/cache.js';
import { JEV_CONFIG, WIDE_RECALL_CONFIG } from '../../../src/utils/constants.js';
import { AppError, ErrorType } from '../../../src/types/error.js';

interface Sent {
  state: { rows: Array<Record<string, unknown>> };
  questions: Record<string, { instructions: string }>;
}

const ENV = { APPLE_DOCS_MCP_JEV_PROVIDER: 'openrouter', OPENROUTER_API_KEY: 'test-key' };
const noSleep = (): Promise<void> => Promise.resolve();

/** Fake System One endpoint: records every request body and answers each row with score(row). */
function fakeProvider(score: (row: Record<string, unknown>) => number = () => 0.9): {
  fetchImpl: typeof fetch;
  requests: Sent[];
  rows: () => Array<Record<string, unknown>>;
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
  return { fetchImpl, requests, rows: () => requests.flatMap(r => r.state.rows) };
}

function fetchedPage(
  slug: string,
  title: string,
  text: string,
  extra: { summary?: string; topicPaths?: string[]; index?: number } = {},
): FetchedSelectedPage {
  const topicPaths = extra.topicPaths ?? ['Topics/Section'];
  return {
    index: extra.index ?? 0,
    score: 0.9,
    text,
    page: {
      url: `https://code.claude.com/docs/en/${slug}.md`,
      title,
      topic: topicPaths[0],
      topicPaths,
      summary: extra.summary,
    },
  };
}

/** The row as the provider received it, minus the Jev id. */
const withoutId = (row: Record<string, unknown>): JevRow => {
  const copy = { ...row };
  delete copy.id;
  return copy as unknown as JevRow;
};

function run(
  pages: FetchedSelectedPage[],
  provider: ReturnType<typeof fakeProvider>,
  extra: { payloadCapBytes?: number; signal?: AbortSignal } = {},
): Promise<Pass2Result> {
  return scorePass2Windows('hooks', pages, { env: ENV, fetchImpl: provider.fetchImpl, sleep: noSleep, ...extra });
}

beforeEach(() => {
  jevScoreCache.clear();
});

describe('row-fields (D1)', () => {
  it('builds title, synopsis summary, fragment-free url and joined topics for every window', async () => {
    const provider = fakeProvider();
    const page = fetchedPage(
      'hooks',
      'Hooks',
      '# Hooks\n\nIntro text.\n\n## Setup\n\nParent lead text.\n\n### Child\n\nChild body.\n',
      { summary: 'Hooks synopsis', topicPaths: ['Automation/Hooks', 'Reference/Hooks'] },
    );
    await run([page], provider);
    const rows = provider.rows();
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
      expect(Object.keys(row).sort()).toEqual(['evidence', 'id', 'summary', 'title', 'topics', 'url']);
    }
    expect(String(rows[2].evidence)).toContain('Child body.');
    expect(String(rows[2].evidence)).not.toContain('Parent lead text.');
  });

  it('omits an empty synopsis and an empty topic path instead of sending empty fields', () => {
    const page = fetchedPage('x', 'X', 't', { summary: '', topicPaths: [''] }).page;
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
  it('windows a unit under a 30 KB parent lead without error, because the lead is not in the row', async () => {
    const provider = fakeProvider();
    const lead = Array.from({ length: 300 }, (_, i) => `Lead paragraph ${i} ${'x'.repeat(80)}`).join('\n\n');
    expect(Buffer.byteLength(lead)).toBeGreaterThan(30000);
    const page = fetchedPage('big', 'Big', `# Big\n\nIntro.\n\n## Parent\n\n${lead}\n\n### Child\n\nChild body.\n`, { summary: 'Short synopsis' });
    const result = await run([page], provider);
    expect(result.windows.some(w => w.unit.headingPath.join('/') === 'Parent/Child')).toBe(true);
    for (const row of provider.rows()) {
      expect(measureRow(withoutId(row))).toBeLessThanOrEqual(12288);
    }
  });
});

describe('window-cap-preflight (D3 a)', () => {
  it('fails before any request when the pool exceeds the candidate cap, naming count and cap', async () => {
    const provider = fakeProvider();
    const sections = Array.from({ length: WIDE_RECALL_CONFIG.MAX_CANDIDATES + 1 }, (_, i) => `## S${i}\n\nbody ${i}\n`).join('\n');
    const page = fetchedPage('many', 'Many', `# Many\n\nIntro.\n\n${sections}`);
    const expected = WIDE_RECALL_CONFIG.MAX_CANDIDATES + 2; // intro + sections, one window each
    await expect(run([page], provider)).rejects.toThrow(new RegExp(`${expected} windows.*${WIDE_RECALL_CONFIG.MAX_CANDIDATES} windows`));
    expect(provider.requests).toHaveLength(0);
  });
});

describe('window-cap-boundary (D3 a)', () => {
  it('passes with a pool of exactly the candidate cap', async () => {
    const provider = fakeProvider();
    const sections = Array.from({ length: WIDE_RECALL_CONFIG.MAX_CANDIDATES - 1 }, (_, i) => `## S${i}\n\nbody ${i}\n`).join('\n');
    const page = fetchedPage('exact', 'Exact', `# Exact\n\nIntro.\n\n${sections}`);
    const result = await run([page], provider);
    expect(result.windows).toHaveLength(WIDE_RECALL_CONFIG.MAX_CANDIDATES);
  });
});

describe('payload-cap-preflight (D3 b)', () => {
  const page = fetchedPage('small', 'Small', '# Small\n\nIntro.\n\n## A\n\nalpha\n\n## B\n\nbeta\n', { summary: 'syn' });

  it('fails one byte below the summed row bytes and passes at exactly the summed row bytes', async () => {
    const probe = fakeProvider();
    await run([page], probe);
    const sum = probe.rows().reduce((acc, r) => acc + measureRow(withoutId(r)), 0);
    jevScoreCache.clear();

    const below = fakeProvider();
    await expect(run([page], below, { payloadCapBytes: sum - 1 })).rejects.toThrow(new RegExp(`${sum} B.*${sum - 1} B`));
    expect(below.requests).toHaveLength(0);

    const exact = fakeProvider();
    const result = await run([page], exact, { payloadCapBytes: sum });
    expect(result.windows).toHaveLength(3);
  });
});

describe('statement-isolation (D2)', () => {
  it('gives pass 2 its own statement and leaves the three existing statements byte-identical', () => {
    const q = JSON.stringify('hooks');
    expect(matchStatement('hooks', 'docs')).toBe(`This is the result a developer searching Apple developer documentation for ${q} wants.`);
    expect(matchStatement('hooks', 'wwdc')).toBe(`This WWDC session is what a developer looking for ${q} should watch.`);
    expect(matchStatement('hooks', 'cc-docs')).toBe(
      `This Claude Code documentation page is what a developer looking for ${q} should read. Its "topics" value is a list of the topic paths the page is filed under, separated by " | " (the first one is the primary path).`,
    );
    expect(matchStatement('hooks', 'cc-docs-section')).not.toBe(matchStatement('hooks', 'cc-docs'));
    expect(matchStatement('hooks', 'cc-docs-section')).toContain('section of a Claude Code documentation page');
  });

  it('does not reuse a pass-1 cached score for the same row (the cache key hashes the statement)', async () => {
    const rows: JevRow[] = [{ title: 'Same row' }];
    const provider = fakeProvider();
    const first = await selectWithJev('q', rows, { env: ENV, fetchImpl: provider.fetchImpl, sleep: noSleep, source: 'cc-docs' });
    const second = await selectWithJev('q', rows, { env: ENV, fetchImpl: provider.fetchImpl, sleep: noSleep, source: 'cc-docs-section' });
    expect(first.requests).toBe(1);
    expect(second.requests).toBe(1);
  });

  it('asks the section statement in every pass-2 request', async () => {
    const provider = fakeProvider();
    await run([fetchedPage('p', 'P', '# P\n\nIntro.\n')], provider);
    expect(provider.requests[0].questions['r0.match'].instructions).toContain(matchStatement('hooks', 'cc-docs-section'));
  });
});

describe('selection-cap-20 (D5)', () => {
  it('selects JEV_CONFIG.MAX_RESULTS windows when 25 windows score equally', async () => {
    const provider = fakeProvider(() => 0.9);
    const sections = Array.from({ length: 24 }, (_, i) => `## S${i}\n\nbody ${i}\n`).join('\n');
    const page = fetchedPage('cap', 'Cap', `# Cap\n\nIntro.\n\n${sections}`);
    const result = await run([page], provider);
    expect(result.windows).toHaveLength(25);
    expect(result.jev.selected).toHaveLength(20);
    expect(JEV_CONFIG.MAX_RESULTS).toBe(20);
  });
});

describe('id-alignment (D11 a/b)', () => {
  it('takes every sectionId from resolvePageSections, intro and raw/ATX twins included', async () => {
    const provider = fakeProvider();
    const text = [
      '# P', 'intro', '',
      '## Setup Guide', 'a', '',
      '<h2>Setup Guide</h2>', 'b', '',
      '<h2 id="custom">Other</h2>', 'c', '',
      '### Child', 'd', '',
      '<h3>Child</h3>', 'e', '',
    ].join('\n');
    const page = fetchedPage('p', 'P', text);
    const result = await run([page], provider);
    const expected = resolvePageSections(page.page.url, text).ids;
    expect(result.windows.map(w => w.unit.id)).toEqual(expected);
    expect(expected[0]).toBe('p'); // the bare page slug: the intro, which buildSectionTree alone never yields
    expect(expected).toContain('p--setup-guide~2');
    expect(expected).toContain('p--other--child~2');
  });
});

describe('empty-page-throws (D11 c)', () => {
  it('throws PARSE_ERROR for an empty stripped page, as direct read does, before any request', async () => {
    const provider = fakeProvider();
    const injected = [
      '> ## Documentation Index',
      '> Fetch the complete documentation index at: https://code.claude.com/docs/llms.txt',
      '> Use this file to discover all available pages before exploring further.',
      '',
      '',
    ].join('\n');
    const error = await run([fetchedPage('ok', 'Ok', '# Ok\n\nIntro.\n'), fetchedPage('empty', 'Empty', injected, { index: 1 })], provider).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).type).toBe(ErrorType.PARSE_ERROR);
    expect(provider.requests).toHaveLength(0);
  });
});

describe('alignment-invariant (scores count)', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('throws UNKNOWN with the full docs message when Jev returns the wrong number of scores', async () => {
    const provider = fakeProvider();
    // selectWithJev itself throws on a missing answer, so a count mismatch is only reachable through a stub.
    const real = jevSelect.selectWithJev;
    jest.spyOn(jevSelect, 'selectWithJev').mockImplementation(async (...args) => {
      const result = await real(...args);
      return { ...result, scores: result.scores.slice(0, -1) };
    });
    const error = await run([fetchedPage('p', 'P', '# P\n\nIntro.\n\n## A\n\nalpha\n')], provider).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).type).toBe(ErrorType.UNKNOWN);
    expect((error as AppError).message).toBe(
      'Claude Code docs pass 2: internal invariant: Jev returned 1 scores for 2 windows, or a non-finite score; scores must align one-to-one with the pool.',
    );
  });
});

describe('abort', () => {
  it('fails with the abort reason and returns no partial result', async () => {
    const provider = fakeProvider();
    const controller = new AbortController();
    controller.abort(new Error('deadline'));
    await expect(run([fetchedPage('p', 'P', '# P\n\nIntro.\n')], provider, { signal: controller.signal })).rejects.toThrow('deadline');
    expect(provider.requests).toHaveLength(0);
  });
});

describe('scoreJevPool (generic pool, non-section payload)', () => {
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

  it('words the window-cap error with the passed message parts, before any request', async () => {
    const provider = fakeProvider();
    const entries = Array.from({ length: WIDE_RECALL_CONFIG.MAX_CANDIDATES + 1 }, (_, i) => entry(`1.0.${i}`, `t${i}`));
    const error = await scoreJevPool('hooks', entries, { ...texts, env: ENV, fetchImpl: provider.fetchImpl, sleep: noSleep }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AppError);
    const { message, suggestions } = error as AppError;
    const cap = WIDE_RECALL_CONFIG.MAX_CANDIDATES;
    expect(message).toBe(
      `Changelog pass: the pool of version blocks is ${cap + 1} blocks, above the cap (${cap} blocks). Scoring fewer than every block would hide versions.`,
    );
    expect(suggestions).toEqual(['Narrow the version range.']);
    expect(provider.requests).toHaveLength(0);
  });
});
