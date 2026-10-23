/**
 * TRDD-WXJTXCAY increment 3 — Jev pass 1: scoring of index pages (test-first).
 *
 * Contract under test (card Requirements, "Jev pass 1"):
 * - every deduplicated page is scored as title, summary, canonical URL and all
 *   topic paths (explicit JevRow conversion from LiveIndexPage);
 * - provider resolution, complete-row hashing, 16-row batches, bounded
 *   workers, retries, deadline and all-or-nothing failure come from the shared
 *   selectWithJev seam, exercised here through the cc-docs entry point;
 * - active candidate caps are preflighted: an index above the cap FAILS with
 *   the observed count and the cap instead of being silently sliced;
 * - no direct-top pin and no separate pickTop call: Jev's own selection is used;
 * - the selected list is sorted by score then index order (fetching the
 *   selected pages is increment 4 — only the list is defined here);
 * - the Claude Code source has its own Jev statement/cache namespace, isolated
 *   from the Apple docs and WWDC sources;
 * - pass usage/cost is reported through the shared formatter.
 *
 * Automated tests make no public-network calls: fetch is injected.
 */

import { parseLiveIndex, type LiveIndexPage } from '../../../src/tools/cc-docs/live-index.js';
import {
  liveIndexPageToJevRow,
  scoreIndexPagesWithJev,
} from '../../../src/tools/cc-docs/cc-docs-search.js';
import { matchStatement, selectWithJev } from '../../../src/utils/jev-select.js';
import { jevScoreCache } from '../../../src/utils/cache.js';
import { WIDE_RECALL_CONFIG } from '../../../src/utils/constants.js';
import { AppError } from '../../../src/types/error.js';

interface Sent {
  state: { rows: Array<Record<string, unknown>> };
  questions: Record<string, { instructions: string }>;
}
type Handler = (body: Sent, call: number) => Response;

const ENV = { APPLE_DOCS_MCP_JEV_PROVIDER: 'openrouter', OPENROUTER_API_KEY: 'test-key' };

function fakeFetch(handler: Handler): jest.Mock {
  let call = 0;
  return jest.fn(async (_url: string, init: RequestInit) =>
    handler(JSON.parse(init.body as string) as Sent, call++),
  );
}

/** Fake System One endpoint: answers each row with score(row). */
const answerWith = (score: (row: Record<string, unknown>) => number): Handler => body => {
  const answers: Record<string, unknown> = {};
  body.state.rows.forEach(r => {
    answers[String(r.id) + '.match'] = { type: 'noul', noul: score(r) };
  });
  return new Response(JSON.stringify({ answers, usage: { input_tokens: 10 }, cost: 0.0001 }), { status: 200 });
};

const noSleep = (): Promise<void> => Promise.resolve();

const makePages = (n: number): LiveIndexPage[] =>
  Array.from({ length: n }, (_, i) => ({
    url: `https://code.claude.com/docs/en/page-${i}.md`,
    title: `Page ${i}`,
    topic: `Topics/Section ${i}`,
    topicPaths: [`Topics/Section ${i}`],
    summary: `Summary ${i}`,
  }));

/** Score decreasing with the page number, so the selection is predictable. */
const byTitle = answerWith(r => 1 - Number(String(r.title).split(' ')[1]) / 1000);

beforeEach(() => {
  jevScoreCache.clear();
});

describe('liveIndexPageToJevRow conversion (TRDD-WXJTXCAY increment 3)', () => {
  it('maps title, summary, canonical URL and the full topic path', () => {
    const row = liveIndexPageToJevRow({
      url: 'https://code.claude.com/docs/en/cli-reference.md',
      title: 'CLI reference',
      topic: 'Getting started/CLI reference',
      topicPaths: ['Getting started/CLI reference'],
      summary: 'Complete reference for Claude Code commands',
    });
    expect(row).toEqual({
      title: 'CLI reference',
      summary: 'Complete reference for Claude Code commands',
      url: 'https://code.claude.com/docs/en/cli-reference.md',
      topics: 'Getting started/CLI reference',
    });
  });

  it('omits a missing or empty summary and an empty topic path instead of sending empty fields', () => {
    const base = { url: 'https://code.claude.com/docs/en/x.md', title: 'T' };
    expect(liveIndexPageToJevRow({ ...base, topic: 'T/Sub', topicPaths: ['T/Sub'], summary: undefined }).summary).toBeUndefined();
    expect(liveIndexPageToJevRow({ ...base, topic: 'T/Sub', topicPaths: ['T/Sub'], summary: '' }).summary).toBeUndefined();
    expect(liveIndexPageToJevRow({ ...base, topic: '', topicPaths: [''], summary: 's' }).topics).toBeUndefined();
  });

  it('sends explicit fields only, so a page field can never leak over the Jev row shape', () => {
    const row = liveIndexPageToJevRow({
      url: 'https://code.claude.com/docs/en/x.md',
      title: 'T',
      topic: 'T',
      topicPaths: ['T'],
      summary: 's',
    });
    expect(Object.keys(row).sort()).toEqual(['summary', 'title', 'topics', 'url']);
  });

  it('sends a multi-placement page as ONE row whose topics join every path with " | "', () => {
    const row = liveIndexPageToJevRow({
      url: 'https://code.claude.com/docs/en/cli-reference.md',
      title: 'CLI reference',
      topic: 'Reference/Exhaustive',
      topicPaths: ['Reference/Exhaustive', 'Getting started/CLI reference', 'Appendix/Index'],
      summary: 'Complete reference for Claude Code commands',
    });
    expect(row.topics).toBe(
      'Reference/Exhaustive | Getting started/CLI reference | Appendix/Index',
    );
    expect(Object.keys(row).sort()).toEqual(['summary', 'title', 'topics', 'url']);
  });


  it('scores a multi-placement page once, with every topic path in the row', async () => {
    const fetchImpl = fakeFetch(answerWith(() => 0.8));
    const pages: LiveIndexPage[] = [
      {
        url: 'https://code.claude.com/docs/en/cli-reference.md',
        title: 'CLI reference',
        topic: 'Reference/Exhaustive',
        topicPaths: ['Reference/Exhaustive', 'Getting started/CLI reference', 'Appendix/Index'],
        summary: 'Complete reference for Claude Code commands',
      },
    ];
    const { selected } = await scoreIndexPagesWithJev('cli', pages, { env: ENV, fetchImpl });
    expect(selected).toHaveLength(1);
    expect(selected[0]?.page).toBe(pages[0]);
    const sent = JSON.parse(fetchImpl.mock.calls[0][1].body as string) as Sent;
    expect(sent.state.rows).toHaveLength(1);
    expect(sent.state.rows[0]?.topics).toBe(
      'Reference/Exhaustive | Getting started/CLI reference | Appendix/Index',
    );
  });

});

describe('index entry summaries feed pass 1 (parser)', () => {
  it('captures the entry description as the page summary and tolerates entries without one', () => {
    const index = parseLiveIndex(
      '- [Overview](https://code.claude.com/docs/en/overview.md): Build with Claude Code\n' +
        '- [Bare](https://code.claude.com/docs/en/bare.md)\n',
    );
    expect(index.pages[0]?.summary).toBe('Build with Claude Code');
    expect(index.pages[1]?.summary).toBeUndefined();
  });
});

describe('batching, bounded workers, retries, deadline, all-or-nothing (shared seam)', () => {
  it('scores 40 pages as 3 requests of at most 16 rows and keeps at most 5', async () => {
    const fetchImpl = fakeFetch(byTitle);
    const { selected, jev } = await scoreIndexPagesWithJev('hooks', makePages(40), { env: ENV, fetchImpl });
    expect(jev.requests).toBe(3);
    expect(fetchImpl).toHaveBeenCalledTimes(3);
    expect(jev.scored).toBe(40);
    expect(selected.length).toBeLessThanOrEqual(5);
    expect(selected[0]?.index).toBe(0);
  });

  it('runs 256 pages as 16 batches with at most 16 in flight', async () => {
    let inFlight = 0;
    let maxInFlight = 0;
    const fetchImpl = jest.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      inFlight++;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await new Promise(resolve => setTimeout(resolve, 2));
      inFlight--;
      return byTitle(JSON.parse(init?.body as string) as Sent, 0);
    });
    const { jev } = await scoreIndexPagesWithJev('q', makePages(256), { env: ENV, fetchImpl });
    expect(jev.requests).toBe(16);
    expect(maxInFlight).toBe(16);
  });

  it('retries a 429 honouring Retry-After, then succeeds', async () => {
    const sleep = jest.fn(noSleep);
    const fetchImpl = fakeFetch((body, call) =>
      call === 0
        ? new Response('slow down', { status: 429, headers: { 'retry-after': '2' } })
        : byTitle(body, call),
    );
    const { selected } = await scoreIndexPagesWithJev('q', makePages(3), { env: ENV, fetchImpl, sleep });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledWith(2000);
    expect(selected).toHaveLength(3);
  });

  it('fails the whole pass when one batch fails, with no partial selected list', async () => {
    const fetchImpl = fakeFetch((body, call) =>
      call === 1 ? new Response('nope', { status: 400 }) : byTitle(body, call),
    );
    await expect(
      scoreIndexPagesWithJev('q', makePages(40), { env: ENV, fetchImpl, sleep: noSleep }),
    ).rejects.toThrow(/HTTP 400/);
  });

  it('fails with the deadline error when Retry-After does not fit the batch deadline', async () => {
    const fetchImpl = fakeFetch(() => new Response('busy', { status: 429, headers: { 'retry-after': '60' } }));
    await expect(
      scoreIndexPagesWithJev('q', makePages(2), { env: ENV, fetchImpl, sleep: noSleep }),
    ).rejects.toThrow(/batch deadline/);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});

describe('candidate cap preflight', () => {
  it('fails with the observed count and the cap instead of silently slicing', async () => {
    const fetchImpl = fakeFetch(byTitle);
    const pages = makePages(WIDE_RECALL_CONFIG.MAX_CANDIDATES + 1);
    const err = await scoreIndexPagesWithJev('q', pages, { env: ENV, fetchImpl }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AppError);
    expect((err as AppError).message).toContain(String(pages.length));
    expect((err as AppError).message).toContain(String(WIDE_RECALL_CONFIG.MAX_CANDIDATES));
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('scores an index exactly at the cap without failing', async () => {
    const fetchImpl = fakeFetch(byTitle);
    const { jev } = await scoreIndexPagesWithJev('q', makePages(WIDE_RECALL_CONFIG.MAX_CANDIDATES), {
      env: ENV,
      fetchImpl,
    });
    expect(jev.scored).toBe(WIDE_RECALL_CONFIG.MAX_CANDIDATES);
    expect(jev.requests).toBe(WIDE_RECALL_CONFIG.MAX_CANDIDATES / 16);
  });
});

describe('selection semantics: no direct-top pin, score-then-index ordering', () => {
  it('does not pin index 0 to the top when Jev scores it worst', async () => {
    const fetchImpl = fakeFetch(answerWith(r => (String(r.title) === 'Page 0' ? 0.1 : 0.9)));
    const { selected } = await scoreIndexPagesWithJev('q', makePages(5), { env: ENV, fetchImpl, maxSelectedPages: 3 });
    expect(selected[0]?.index).not.toBe(0);
    expect(selected[0]?.score).toBe(0.9);
    expect(selected.every(s => s.page.url !== 'https://code.claude.com/docs/en/page-0.md')).toBe(true);
  });

  it('sorts equal scores by index order and maps selections back to their pages', async () => {
    const fetchImpl = fakeFetch(answerWith(() => 0.6));
    const pages = makePages(8);
    const { selected } = await scoreIndexPagesWithJev('q', pages, { env: ENV, fetchImpl, maxSelectedPages: 5 });
    expect(selected.map(s => s.index)).toEqual([0, 1, 2, 3, 4]);
    for (const s of selected) {
      expect(s.page).toBe(pages[s.index]);
    }
  });

  it('sorts by score before index when scores differ', async () => {
    const fetchImpl = fakeFetch(answerWith(r => (String(r.title) === 'Page 2' ? 0.95 : 0.5)));
    const { selected } = await scoreIndexPagesWithJev('q', makePages(4), { env: ENV, fetchImpl, maxSelectedPages: 3 });
    expect(selected[0]?.index).toBe(2);
    expect(selected[0]?.score).toBe(0.95);
  });

  it('respects maxSelectedPages', async () => {
    const fetchImpl = fakeFetch(byTitle);
    const { selected } = await scoreIndexPagesWithJev('q', makePages(40), { env: ENV, fetchImpl, maxSelectedPages: 2 });
    expect(selected).toHaveLength(2);
  });
});

describe('cost reporting', () => {
  it('aggregates requests, tokens and provider-reported cost across batches', async () => {
    const fetchImpl = fakeFetch(byTitle);
    const { jev, usage } = await scoreIndexPagesWithJev('q', makePages(40), { env: ENV, fetchImpl });
    expect(jev.inputTokens).toBe(30);
    expect(jev.costUsd).toBeCloseTo(0.0003);
    expect(jev.costEstimated).toBe(false);
    expect(usage).toBe('Jev: 3 requests, 30 input tokens, $0.0003');
  });

  it('reports an all-cached pass with zero requests', async () => {
    const fetchImpl = fakeFetch(byTitle);
    await scoreIndexPagesWithJev('q', makePages(3), { env: ENV, fetchImpl });
    const second = await scoreIndexPagesWithJev('q', makePages(3), { env: ENV, fetchImpl });
    expect(second.jev.requests).toBe(0);
    expect(second.usage).toBe('Jev: 0 requests (all scores cached)');
  });
});

describe('source-specific statement and cache namespace', () => {
  it('asks a Claude-Code-specific statement that differs from the Apple docs and WWDC statements', () => {
    const cc = matchStatement('hooks', 'cc-docs');
    expect(cc).toContain('"hooks"');
    expect(cc).toContain('Claude Code');
    expect(cc).not.toBe(matchStatement('hooks', 'docs'));
    expect(cc).not.toBe(matchStatement('hooks', 'wwdc'));
  });

  it('does not share cached scores with the Apple docs or WWDC sources', async () => {
    const fetchImpl = fakeFetch(byTitle);
    const rows = makePages(3).map(liveIndexPageToJevRow);
    await scoreIndexPagesWithJev('q', makePages(3), { env: ENV, fetchImpl });
    await selectWithJev('q', rows, { env: ENV, fetchImpl, source: 'docs' });
    await selectWithJev('q', rows, { env: ENV, fetchImpl, source: 'wwdc' });
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  it('hashes the complete row: a changed summary re-scores the page', async () => {
    const fetchImpl = fakeFetch(byTitle);
    const pages = makePages(2);
    await scoreIndexPagesWithJev('q', pages, { env: ENV, fetchImpl });
    const changed = pages.map(p => ({ ...p, summary: `${p.summary}!` }));
    await scoreIndexPagesWithJev('q', changed, { env: ENV, fetchImpl });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });
});
