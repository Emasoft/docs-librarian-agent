/**
 * TRDD-FG8GXGEF Part 3a — the recall module: Jev heading-page pass, BM25 side, union, chunked section pass.
 *
 * Contract under test (design/specs/TRDD-FG8GXGEF-part3a-recall-module.md):
 * - a page row lists the H2-H4 headings as evidence; a page row over the row cap is split on heading boundaries, and one
 *   heading that cannot fit alone throws;
 * - the page pass keeps a plain top-N of the page scores (ties by index), never a pickTop precision cut;
 * - the pool is the BM25 sections first, then the kept pages' sections, deduplicated by sectionId;
 * - BM25_SECTIONS 0 leaves only the page sections;
 * - scoring in chunks gives the same scores as one chunk and sums the Jev cost;
 * - a section scores as its best window.
 *
 * No public-network calls and no exact live Jev ranks: the Jev provider is a fake behind the fetchImpl seam.
 */

import { measureRow } from '../../../src/tools/cc-docs/cc-docs-pass2.js';
import { buildHeadingPageRows, recallSections, topPagesByScore, windowText } from '../../../src/tools/cc-docs/cc-docs-recall.js';
import { joinCorpus, parseFullDocs, type DocsCorpus, type DocsCorpusPage } from '../../../src/tools/cc-docs/docs-corpus.js';
import type { LiveIndex } from '../../../src/tools/cc-docs/live-index.js';
import { resolvePageSections } from '../../../src/tools/cc-docs/page-sections.js';
import { DEFAULT_ROW_CAP_BYTES } from '../../../src/tools/cc-docs/scoring-windows.js';
import { jevScoreCache } from '../../../src/utils/cache.js';
import { CC_DOCS_RECALL_CONFIG, WIDE_RECALL_CONFIG } from '../../../src/utils/constants.js';
import { AppError, ErrorType } from '../../../src/types/error.js';

interface Sent {
  state: { rows: Array<Record<string, unknown>> };
}

type Row = Record<string, unknown>;

const ENV = { DOCS_LIBRARIAN_JEV_PROVIDER: 'openrouter', OPENROUTER_API_KEY: 'test-key' }; // ubs:ignore -- fake test fixture, not a real secret
const noSleep = (): Promise<void> => Promise.resolve();

/** Fake System One endpoint: records every request body and answers each row with score(row); every request costs 0.0001 USD and 10 input tokens. */
function fakeProvider(score: (row: Row) => number): { fetchImpl: typeof fetch; requests: Sent[] } {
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

/** A page-pass row lists the headings after "Sections: "; a section-pass row never does. */
const isPageRow = (row: Row): boolean => typeof row.evidence === 'string' && row.evidence.startsWith('Sections: ');

const PAGE_SCORE: Record<string, number> = { Alpha: 0.9, Beta: 0.8, Gamma: 0.7, Delta: 0.1, Long: 0.95 };

/** Page rows score by page title, section rows by sectionScore (default flat 0.5, so the ranking order is the pool order). */
const scorer = (sectionScore: (row: Row) => number = () => 0.5) => (row: Row): number =>
  isPageRow(row) ? (PAGE_SCORE[String(row.title)] ?? 0.1) : sectionScore(row);

interface PageSpec {
  slug: string;
  title: string;
  body: string;
}

/** A real corpus: the llms-full.txt text of the specs parsed and joined with a hand-made index by the production code. */
function corpusOf(specs: PageSpec[]): DocsCorpus {
  const full = specs.map(s => `# ${s.title}\nSource: https://code.claude.com/docs/en/${s.slug}\n\n${s.body}`).join('\n');
  const index = {
    pages: specs.map(s => ({
      url: `https://code.claude.com/docs/en/${s.slug}.md`,
      title: s.title,
      topic: 'Topics',
      topicPaths: ['Topics'],
      summary: `${s.title} summary`,
    })),
    counts: { totalEntries: specs.length, retainedPages: specs.length, placements: specs.length, excluded: 0 },
  } as LiveIndex;
  return { ...joinCorpus(index, parseFullDocs(full)), lastModified: null };
}

const ALPHA: PageSpec = { slug: 'alpha', title: 'Alpha', body: 'Alpha intro.\n\n## Install\n\nInstall text.\n\n## Frobnicate\n\nFrob text.\n' };
const BETA: PageSpec = { slug: 'beta', title: 'Beta', body: 'Beta intro.\n\n## Usage\n\nUsage text.\n' };
const GAMMA: PageSpec = { slug: 'gamma', title: 'Gamma', body: 'Gamma intro.\n\n## Config\n\nConfig text.\n' };
const DELTA: PageSpec = { slug: 'delta', title: 'Delta', body: 'Delta intro.\n\n## Zebra quasar\n\nZebra quasar text.\n\n## Other\n\nOther text.\n' };
const FOUR_PAGES = (): DocsCorpus => corpusOf([ALPHA, BETA, GAMMA, DELTA]);

const idsOf = (r: { sections: { section: { id: string } }[] }): string[] => r.sections.map(s => s.section.id);

const bigPage = (headingTexts: string[]): DocsCorpusPage => ({
  url: 'https://code.claude.com/docs/en/big.md',
  slug: 'big',
  title: 'Big',
  summary: 'Big summary',
  topicPaths: ['Topics'],
  headings: headingTexts.map(text => ({ level: 2 as const, text })),
  body: '',
  sections: [],
});

beforeEach(() => {
  jevScoreCache.clear();
});

describe('buildHeadingPageRows', () => {
  it('makes one row per page with the headings as evidence and maps rows to pages', () => {
    const corpus = corpusOf([ALPHA, { slug: 'bare', title: 'Bare', body: 'Only an intro.\n' }, BETA]);
    const { rows, pageOf } = buildHeadingPageRows(corpus.pages);
    expect(pageOf).toEqual([0, 1, 2]);
    expect(rows[0]).toEqual({
      title: 'Alpha',
      summary: 'Alpha summary',
      url: 'https://code.claude.com/docs/en/alpha.md',
      topics: 'Topics',
      evidence: 'Sections: Install; Frobnicate',
    });
    // A page with no H2-H4 keeps its plain index row (no evidence key).
    expect(Object.keys(rows[1]).sort()).toEqual(['summary', 'title', 'topics', 'url']);
    expect(rows[2].evidence).toBe('Sections: Usage');
  });

  it('splits a page row over the cap on heading boundaries, titles the rows window N/M, and keeps every heading in order', () => {
    const texts = Array.from({ length: 5 }, (_, i) => `H${i} ${'x'.repeat(3000)}`);
    const small = bigPage(['Small heading']);
    const { rows, pageOf } = buildHeadingPageRows([bigPage(texts), small]);
    expect(rows.length).toBeGreaterThan(2);
    // The last row belongs to the second page; every earlier row to the first.
    expect(pageOf).toEqual([...Array.from({ length: rows.length - 1 }, () => 0), 1]);
    const bigRows = rows.slice(0, -1);
    bigRows.forEach((row, k) => {
      expect(row.title).toBe(`Big (window ${k + 1}/${bigRows.length})`);
      expect(measureRow(row)).toBeLessThanOrEqual(DEFAULT_ROW_CAP_BYTES);
      expect(String(row.evidence).startsWith('Sections: ')).toBe(true);
    });
    // Cut only on heading boundaries: re-joining the rows' heading lists gives back the original headings.
    const rejoined = bigRows.flatMap(row => String(row.evidence).slice('Sections: '.length).split('; '));
    expect(rejoined).toEqual(texts);
    expect(rows[rows.length - 1].title).toBe('Big');
  });

  it('throws when one heading alone does not fit a row', () => {
    expect(() => buildHeadingPageRows([bigPage(['y'.repeat(13000)])])).toThrow(/does not fit one page row/);
    try {
      buildHeadingPageRows([bigPage(['y'.repeat(13000)])]);
    } catch (error) {
      expect(error).toBeInstanceOf(AppError);
      expect((error as AppError).type).toBe(ErrorType.PARSE_ERROR);
    }
  });
});

describe('topPagesByScore', () => {
  it('orders by score descending, breaks ties by lower index, and takes the first n', () => {
    expect(topPagesByScore([0.2, 0.9, 0.9, 0.5, 0.9], 3)).toEqual([1, 2, 4]);
    expect(topPagesByScore([0.5, 0.5, 0.5, 0.5], 2)).toEqual([0, 1]);
    expect(topPagesByScore([0.1, 0.3], 5)).toEqual([1, 0]);
    expect(topPagesByScore([0.1, 0.3], 0)).toEqual([]);
  });
});

describe('recallSections', () => {
  it('keeps the top PAGES pages by plain top-N even when every score is flat and weak (no precision cut)', async () => {
    const provider = fakeProvider(() => 0.1);
    const r = await recallSections('anything', FOUR_PAGES(), { env: ENV, fetchImpl: provider.fetchImpl, sleep: noSleep, bm25Sections: 0 });
    expect(CC_DOCS_RECALL_CONFIG.PAGES).toBe(3);
    expect(r.pageUrls).toEqual(['alpha', 'beta', 'gamma'].map(s => `https://code.claude.com/docs/en/${s}.md`));
    expect(r.pageRows).toBe(4);
  });

  it('puts the BM25 sections first, then the kept pages sections in page rank and document order', async () => {
    const provider = fakeProvider(scorer());
    // The default BM25_SECTIONS (20) is read from the constant: "zebra quasar" matches only the Delta section, a page the page pass drops.
    const r = await recallSections('zebra quasar', FOUR_PAGES(), { env: ENV, fetchImpl: provider.fetchImpl, sleep: noSleep });
    expect(idsOf(r)).toEqual(['delta--zebra-quasar', 'alpha', 'alpha--install', 'alpha--frobnicate', 'beta', 'beta--usage', 'gamma', 'gamma--config']);
    expect(r.poolSections).toBe(8);
    expect(r.poolWindows).toBe(8);
  });

  it('deduplicates a section both sides found and keeps its BM25 place', async () => {
    const provider = fakeProvider(scorer());
    const r = await recallSections('frobnicate', FOUR_PAGES(), { env: ENV, fetchImpl: provider.fetchImpl, sleep: noSleep, bm25Sections: 1 });
    expect(idsOf(r)).toEqual(['alpha--frobnicate', 'alpha', 'alpha--install', 'beta', 'beta--usage', 'gamma', 'gamma--config']);
    expect(new Set(idsOf(r)).size).toBe(r.sections.length);
  });

  it('gives only the kept pages sections when BM25_SECTIONS is 0', async () => {
    const provider = fakeProvider(scorer());
    const r = await recallSections('zebra quasar', FOUR_PAGES(), { env: ENV, fetchImpl: provider.fetchImpl, sleep: noSleep, bm25Sections: 0 });
    expect(idsOf(r)).toEqual(['alpha', 'alpha--install', 'alpha--frobnicate', 'beta', 'beta--usage', 'gamma', 'gamma--config']);
    expect(idsOf(r)).not.toContain('delta--zebra-quasar');
  });

  it('scores in chunks to the same scores as one chunk and sums the Jev cost of every chunk', async () => {
    const sectionScore = (row: Row): number => ((String(row.evidence).length % 89) + 1) / 100;
    const query = 'zebra quasar';
    const one = fakeProvider(scorer(sectionScore));
    const whole = await recallSections(query, FOUR_PAGES(), { env: ENV, fetchImpl: one.fetchImpl, sleep: noSleep });
    jevScoreCache.clear();
    const two = fakeProvider(scorer(sectionScore));
    const chunked = await recallSections(query, FOUR_PAGES(), { env: ENV, fetchImpl: two.fetchImpl, sleep: noSleep, chunkSize: 2 });

    expect(whole.chunks).toBe(1);
    expect(chunked.chunks).toBe(4);
    expect(chunked.poolWindows).toBe(8);
    expect(chunked.sections.map(s => [s.section.id, s.score, s.windows])).toEqual(whole.sections.map(s => [s.section.id, s.score, s.windows]));
    // One 16-row batch per chunk: 1 request for the whole pool, 4 for four chunks of 2.
    expect(whole.sectionCost.requests).toBe(1);
    expect(chunked.sectionCost.requests).toBe(4);
    expect(chunked.sectionCost.inputTokens).toBe(40);
    expect(chunked.sectionCost.costUsd).toBeCloseTo(0.0004, 10);
    // The page pass (4 rows, 1 request) is the same in both and is added to the total.
    expect(chunked.pageCost).toEqual(whole.pageCost);
    expect(chunked.cost.requests).toBe(5);
    expect(chunked.cost.costUsd).toBeCloseTo(0.0005, 10);
  });

  it('scores a section as its best window and returns every window with the best one', async () => {
    const paragraphs = Array.from({ length: 8 }, (_, i) => (i === 4 ? 'NEEDLE ' : '') + 'lorem ipsum '.repeat(400));
    const big: PageSpec = { slug: 'long', title: 'Long', body: `Long intro.\n\n## Big\n\n${paragraphs.join('\n\n')}\n` };
    const corpus = corpusOf([big, BETA, GAMMA, DELTA]);
    const sectionScore = (row: Row): number => (String(row.evidence).includes('NEEDLE') ? 0.95 : String(row.title).startsWith('Long > Big') ? 0.1 : 0.5);
    const provider = fakeProvider(scorer(sectionScore));
    const r = await recallSections('needle', corpus, { env: ENV, fetchImpl: provider.fetchImpl, sleep: noSleep, bm25Sections: 0 });

    const top = r.sections[0];
    expect(top.section.id).toBe('long--big');
    expect(top.windows.length).toBeGreaterThan(2);
    expect(top.windows.every(w => w.windowCount === top.windows.length)).toBe(true);
    expect(top.windows.map(w => w.windowIndex)).toEqual(top.windows.map((_, i) => i + 1));
    expect(top.windows.some(w => w.score === 0.1)).toBe(true);
    expect(top.score).toBe(0.95);
    expect(top.bestWindow.score).toBe(0.95);
    // The best window's range holds the needle in the stripped page text (the text direct read slices).
    const page = corpus.pages[0];
    const stripped = resolvePageSections(page.url, page.body).text;
    expect(stripped.slice(top.bestWindow.range.start, top.bestWindow.range.end)).toContain('NEEDLE');
    // Every other pool section scores flat 0.5, below the needle section.
    expect(r.sections.slice(1).every(s => s.score === 0.5)).toBe(true);
  });

  it('rejects an empty corpus and a page pass above the candidate cap before any request', async () => {
    const provider = fakeProvider(scorer());
    const empty: DocsCorpus = { pages: [], missingHeadings: 0, lastModified: null };
    await expect(recallSections('q', empty, { env: ENV, fetchImpl: provider.fetchImpl, sleep: noSleep })).rejects.toThrow(/no pages/);
    const tooMany: DocsCorpus = { pages: Array.from({ length: WIDE_RECALL_CONFIG.MAX_CANDIDATES + 1 }, () => bigPage(['h'])), missingHeadings: 0, lastModified: null };
    await expect(recallSections('q', tooMany, { env: ENV, fetchImpl: provider.fetchImpl, sleep: noSleep })).rejects.toThrow(/above the cap/);
    expect(provider.requests).toHaveLength(0);
  });
  it('rejects a chunk size below 1', async () => {
    const provider = fakeProvider(scorer());
    await expect(recallSections('q', FOUR_PAGES(), { env: ENV, fetchImpl: provider.fetchImpl, sleep: noSleep, chunkSize: 0 })).rejects.toThrow(/chunkSize/);
    expect(provider.requests).toHaveLength(0);
  });

  // TRDD-FG8GXGEF Part 3c: the options the wired search uses.
  const urlOf = (slug: string): string => `https://code.claude.com/docs/en/${slug}.md`;

  it('keeps pages = N pages when the option is given and rejects a value below 1 or a fraction before any request', async () => {
    const provider = fakeProvider(scorer());
    const r = await recallSections('anything', FOUR_PAGES(), { env: ENV, fetchImpl: provider.fetchImpl, sleep: noSleep, bm25Sections: 0, pages: 1 });
    expect(r.pageUrls).toEqual([urlOf('alpha')]);
    expect(idsOf(r)).toEqual(['alpha', 'alpha--install', 'alpha--frobnicate']);
    const before = provider.requests.length;
    for (const pages of [0, 1.5, -1]) {
      await expect(recallSections('q', FOUR_PAGES(), { env: ENV, fetchImpl: provider.fetchImpl, sleep: noSleep, pages })).rejects.toThrow(/pages must be an integer/);
    }
    expect(provider.requests).toHaveLength(before);
  });

  it('returns the page score of every corpus page in corpus order, a split page by its best row', async () => {
    const provider = fakeProvider(scorer());
    const r = await recallSections('anything', FOUR_PAGES(), { env: ENV, fetchImpl: provider.fetchImpl, sleep: noSleep, bm25Sections: 0 });
    expect(r.pageScores).toEqual([0.9, 0.8, 0.7, 0.1]);
  });

  it('sectionsExclude: the page is scored and returned in pageScores but never takes a kept slot and adds no section, BM25 included', async () => {
    const provider = fakeProvider(scorer());
    // "frobnicate" matches only an Alpha section, and Alpha is the best page: both ways into the pool are closed by the exclusion.
    const r = await recallSections('frobnicate', FOUR_PAGES(), { env: ENV, fetchImpl: provider.fetchImpl, sleep: noSleep, pages: 2, sectionsExclude: [urlOf('alpha')] });
    expect(r.pageScores[0]).toBe(0.9);
    expect(r.pageUrls).toEqual([urlOf('beta'), urlOf('gamma')]);
    expect(idsOf(r).some(id => id.startsWith('alpha'))).toBe(false);
    expect(idsOf(r)).toEqual(['beta', 'beta--usage', 'gamma', 'gamma--config']);
  });

  it('without sectionsExclude (the default is none) the same page takes the first kept slot and its sections enter the pool', async () => {
    const provider = fakeProvider(scorer());
    const r = await recallSections('frobnicate', FOUR_PAGES(), { env: ENV, fetchImpl: provider.fetchImpl, sleep: noSleep, pages: 2 });
    expect(r.pageUrls).toEqual([urlOf('alpha'), urlOf('beta')]);
    expect(idsOf(r)).toContain('alpha--frobnicate');
    expect(idsOf(r)).toEqual(['alpha--frobnicate', 'alpha', 'alpha--install', 'beta', 'beta--usage']);
  });

  it('windowText cuts the best window out of the unit text; the unit text is the stripped page text at the unit range', async () => {
    const provider = fakeProvider(scorer());
    const r = await recallSections('anything', FOUR_PAGES(), { env: ENV, fetchImpl: provider.fetchImpl, sleep: noSleep, bm25Sections: 0, pages: 1 });
    const install = r.sections.find(s => s.section.id === 'alpha--install');
    expect(install).toBeDefined();
    expect(install!.unit.text).toBe('## Install\n\nInstall text.\n\n');
    expect(windowText(install!, install!.bestWindow)).toBe(install!.unit.text);
  });
});
