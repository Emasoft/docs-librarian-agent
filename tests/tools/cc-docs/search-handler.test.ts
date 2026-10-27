/**
 * TRDD-WXJTXCAY increment 8c — search_claude_code_docs handler wiring.
 *
 * Contract under test (work order design/tasks/WXJTXCAY-inc8-work-order.md D4, D8-D11, gaps g and h; inc 9c Q8 option 2):
 * - changelog is removed before the maxPages slice, never fetched, and only pointed at;
 * - one whole-tool deadline reaches every stage; a caller abort fails with the caller's own reason;
 * - maxPages counts pages, maxResults counts units; preflights fail before any Jev request;
 * - displayed sectionIds, ranges and texts equal what resolvePageSections / direct read return;
 * - a page that redirects off the docs host is reported as moved and the search continues; HTTPS downgrade and network
 *   errors still fail the whole search and name the page.
 *
 * No network: ONE fetchImpl routes the index, the pages (page fetch keeps its real redirect and host checks) and a
 * fake Jev System One endpoint.
 */

import { AppError, ErrorType } from '../../../src/types/error.js';
import { handleSearchClaudeCodeDocs } from '../../../src/tools/cc-docs/cc-docs-handlers.js';
import { readClaudeCodeDoc } from '../../../src/tools/cc-docs/cc-docs-direct-read.js';
import { resolvePageSections } from '../../../src/tools/cc-docs/page-sections.js';
import { jevScoreCache } from '../../../src/utils/cache.js';
import { JEV_OFF_REASON } from '../../../src/utils/jev-select.js';
import { CC_DOCS_CHANGELOG_URL, CC_DOCS_QUERY_COST_CAP_CHARS } from '../../../src/utils/constants.js';

const BASE = 'https://code.claude.com/docs/en/';
const INDEX_URL = 'https://code.claude.com/docs/llms.txt';
const JEV_URL = 'https://openrouter.ai/api/v1/systemone';
const ENV = { APPLE_DOCS_MCP_JEV_PROVIDER: 'openrouter', OPENROUTER_API_KEY: 'test-key' };
const noSleep = (): Promise<void> => Promise.resolve();

const BLOCKQUOTE = [
  '> ## Documentation Index',
  '> Fetch the complete documentation index at: https://code.claude.com/docs/llms.txt',
  '> Use this file to discover all available pages before exploring further.',
].join('\n');

type Stage = 'index' | 'pass1' | 'page' | 'pass2';

interface Call {
  url: string;
  init: RequestInit;
  stage: Stage;
}

interface WorldConfig {
  slugs: string[];
  /** Raw page bodies by slug; a slug without a body answers 404. */
  pages?: Record<string, string>;
  /** Pass-1 score by slug (default 0.1). */
  pass1?: Record<string, number>;
  /** Pass-2 score of a window by its evidence (default: 0.9 when it contains HIT, else 0.1). */
  pass2?: (evidence: string) => number;
  /** Slugs whose page fetch answers a 307 redirect to this URL. */
  redirects?: Record<string, string>;
  /** Slugs whose page fetch rejects like a dropped connection. */
  networkErrors?: string[];
  /** The stage that never answers; 'abortable' rejects with the signal's reason when aborted, like a real fetch. */
hang?: { stage: Stage; abortable?: boolean };
  /** The stage that answers normally, but only after this many ms (timer based, so fake timers control it). */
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

function makeResponse(url: string, body: string, status = 200, headers: Record<string, string> = {}): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: status === 200 ? 'OK' : String(status),
    headers: new Headers({ 'Content-Type': 'text/plain; charset=utf-8', ...headers }),
    url,
    redirected: false,
    text: () => Promise.resolve(body),
  } as unknown as Response;
}

function makeWorld(config: WorldConfig): {
  fetchImpl: typeof fetch;
  calls: Call[];
  stageCalls: (stage: Stage) => Call[];
} {
  const calls: Call[] = [];
  const delayed = new WeakSet<RequestInit>();
  const pass2 = config.pass2 ?? ((evidence: string): number => (evidence.includes('HIT') ? 0.9 : 0.1));
  const fetchImpl = ((input: string, init: RequestInit = {}): Promise<Response> => {
    const url = String(input);
    const stage: Stage = url.startsWith(INDEX_URL)
      ? 'index'
      : url.startsWith(JEV_URL)
        ? (JSON.parse(init.body as string) as { state: { rows: Array<Record<string, unknown>> } }).state.rows[0]?.evidence !== undefined
          ? 'pass2'
          : 'pass1'
        : 'page';
    if (!delayed.has(init)) {
      calls.push({ url, init, stage });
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
    if (stage === 'page') {
      const slug = new URL(url).pathname.replace(/^.*\/(.*)\.md$/, '$1');
      if (config.networkErrors?.includes(slug)) {
        return Promise.reject(new TypeError('connection reset'));
      }
      const location = config.redirects?.[slug];
      if (location !== undefined) {
        return Promise.resolve(makeResponse(url, '', 307, { Location: location }));
      }
      const body = config.pages?.[slug];
      return Promise.resolve(body === undefined ? makeResponse(url, '', 404) : makeResponse(url, body));
    }
    const rows = (JSON.parse(init.body as string) as { state: { rows: Array<Record<string, unknown>> } }).state.rows;
    const answers: Record<string, unknown> = {};
    for (const row of rows) {
      const score =
        stage === 'pass2'
          ? pass2(String(row.evidence))
          : (config.pass1?.[String(row.title).replace(/^Title /, '')] ?? 0.1);
      answers[`${String(row.id)}.match`] = { type: 'noul', noul: score };
    }
    return Promise.resolve(
      new Response(JSON.stringify({ answers, usage: { input_tokens: 10 }, cost: 0.0001 }), { status: 200 }),
    );
  }) as unknown as typeof fetch;
  return { fetchImpl, calls, stageCalls: stage => calls.filter(c => c.stage === stage) };
}

/** A page with an intro and the given sections; a section text containing HIT is matched by the default pass-2 fake. */
const pageBody = (title: string, sections: Array<[string, string]>): string =>
  `# ${title}\n\nIntro of ${title}.\n\n` + sections.map(([h, t]) => `## ${h}\n\n${t}\n`).join('\n');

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

const HIT_PAGE = (title: string): string => pageBody(title, [['Alpha', 'HIT alpha text.'], ['Beta', 'plain beta text.']]);

beforeEach(() => {
  jevScoreCache.clear();
});

describe('handler-changelog (D4)', () => {
  it('handler-changelog-excluded-before-slice: the changelog takes no maxPages slot; the next page is fetched and the pointer shows the pass-1 score', async () => {
    const world = makeWorld({
      slugs: ['changelog', 'alpha', 'beta'],
      pages: { alpha: HIT_PAGE('Alpha'), beta: HIT_PAGE('Beta'), changelog: '# Changelog\n\nHIT\n' },
      pass1: { changelog: 0.9, alpha: 0.85 },
    });
    const out = await run(world, 1, 5);
    const pageUrls = world.stageCalls('page').map(c => c.url.split('?')[0]);
    expect(pageUrls).toEqual([`${BASE}alpha.md`]);
    expect(out).toContain('Changelog:');
    expect(out).toContain(CC_DOCS_CHANGELOG_URL);
    expect(out).toContain('0.900');
    expect(out).toContain('Pass 1 (pages): 3 candidate pages, 2 selected, 1 fetched.');
  });

  it('handler-only-changelog: no page request, no pass-2 request, "Pass 2: not run" and the pointer', async () => {
    const world = makeWorld({
      slugs: ['changelog', 'alpha'],
      pages: { alpha: HIT_PAGE('Alpha'), changelog: '# Changelog\n\nHIT\n' },
      pass1: { changelog: 0.9 },
    });
    const out = await run(world, 3, 5);
    expect(world.stageCalls('page')).toHaveLength(0);
    expect(world.stageCalls('pass2')).toHaveLength(0);
    expect(out).toContain('Pass 2: not run');
    expect(out).toContain('Changelog:');
    expect(out).toContain(CC_DOCS_CHANGELOG_URL);
  });
});

describe('handler-single-deadline (D9): one deadline reaches every stage', () => {
  const STAGES: Stage[] = ['index', 'pass1', 'page', 'pass2'];

  for (const stage of STAGES) {
    it(`a ${stage} that never answers fails with TIMEOUT at the deadline`, async () => {
      jest.useFakeTimers();
      try {
        const world = makeWorld({
          slugs: ['alpha'],
          pages: { alpha: HIT_PAGE('Alpha') },
          pass1: { alpha: 0.9 },
          hang: { stage },
        });
        const pending = run(world, 3, 5, { deadlineMs: 1000 });
        const settled = pending.catch((e: unknown) => e);
        await jest.advanceTimersByTimeAsync(1100);
        const err = await settled;
        expect(err).toBeInstanceOf(AppError);
        expect((err as AppError).type).toBe(ErrorType.TIMEOUT);
        const hung = world.stageCalls(stage);
        expect(hung.length).toBeGreaterThan(0);
        if (stage === 'index' || stage === 'page') {
          // The stage's own request was cancelled through the deadline signal.
          expect(hung[0].init.signal?.aborted).toBe(true);
        }
        // No later stage started.
        const later = STAGES.slice(STAGES.indexOf(stage) + 1);
        for (const l of later) {
          expect(world.stageCalls(l)).toHaveLength(0);
        }
      } finally {
        jest.useRealTimers();
      }
    });
  }
});

describe('handler-deadline-no-leak: a stage that answers AFTER the deadline starts no later stage', () => {
  it('an index that answers late fails with TIMEOUT and no pass-1, page or pass-2 request is ever made', async () => {
    jest.useFakeTimers();
    try {
      const world = makeWorld({
        slugs: ['alpha'],
        pages: { alpha: HIT_PAGE('Alpha') },
        pass1: { alpha: 0.9 },
        late: { stage: 'index', ms: 2000 },
      });
      const settled = run(world, 3, 5, { deadlineMs: 1000 }).catch((e: unknown) => e);
      await jest.advanceTimersByTimeAsync(1100);
      const err = await settled;
      expect((err as AppError).type).toBe(ErrorType.TIMEOUT);
      await jest.advanceTimersByTimeAsync(5000);
      expect(world.stageCalls('index')).toHaveLength(1);
      expect(world.stageCalls('pass1')).toHaveLength(0);
      expect(world.stageCalls('page')).toHaveLength(0);
      expect(world.stageCalls('pass2')).toHaveLength(0);
    } finally {
      jest.useRealTimers();
    }
  });

  it('a pass 1 that answers late fails with TIMEOUT and no page or pass-2 request is ever made', async () => {
    jest.useFakeTimers();
    try {
      const world = makeWorld({
        slugs: ['alpha'],
        pages: { alpha: HIT_PAGE('Alpha') },
        pass1: { alpha: 0.9 },
        late: { stage: 'pass1', ms: 2000 },
      });
      const settled = run(world, 3, 5, { deadlineMs: 1000 }).catch((e: unknown) => e);
      await jest.advanceTimersByTimeAsync(1100);
      const err = await settled;
      expect((err as AppError).type).toBe(ErrorType.TIMEOUT);
      await jest.advanceTimersByTimeAsync(5000);
      expect(world.stageCalls('pass1')).toHaveLength(1);
      expect(world.stageCalls('page')).toHaveLength(0);
      expect(world.stageCalls('pass2')).toHaveLength(0);
    } finally {
      jest.useRealTimers();
    }
  });
});
describe('handler-caller-abort', () => {
  it('rejects with the caller reason, not TIMEOUT, when the caller aborts an in-flight page fetch', async () => {
    const world = makeWorld({
      slugs: ['alpha'],
      pages: { alpha: HIT_PAGE('Alpha') },
      pass1: { alpha: 0.9 },
      hang: { stage: 'page', abortable: true },
    });
    const controller = new AbortController();
    const pending = run(world, 3, 5, { signal: controller.signal });
    const settled = pending.catch((e: unknown) => e);
    while (world.stageCalls('page').length === 0) {
      await new Promise(resolve => setImmediate(resolve));
    }
    const reason = new Error('caller gave up');
    controller.abort(reason);
    expect(await settled).toBe(reason);
  });
});

describe('handler counts (D5, D10)', () => {
  it('handler-maxresults-units: maxResults cuts UNITS, not pages', async () => {
    const world = makeWorld({
      slugs: ['a', 'b', 'c'],
      pages: {
        a: pageBody('A', [['One', 'HIT a1.'], ['Two', 'HIT a2.']]),
        b: pageBody('B', [['One', 'HIT b1.'], ['Two', 'HIT b2.']]),
        c: pageBody('C', [['One', 'HIT c1.']]),
      },
      pass1: { a: 0.9, b: 0.9, c: 0.9 },
    });
    const out = await run(world, 5, 2);
    expect(world.stageCalls('page')).toHaveLength(3);
    expect(out).toContain('2 units selected of 5 matched');
  });

  it('handler-maxpages-pages: maxPages cuts PAGES (maxPages + 1 are picked by pass 1, maxPages fetched)', async () => {
    const slugs = ['a', 'b', 'c', 'd'];
    const world = makeWorld({
      slugs,
      pages: Object.fromEntries(slugs.map(s => [s, HIT_PAGE(s)])),
      pass1: { a: 0.9, b: 0.9, c: 0.9, d: 0.9 },
    });
    const out = await run(world, 2, 5);
    expect(world.stageCalls('page')).toHaveLength(2);
    expect(out).toContain('Pass 1 (pages): 4 candidate pages, 2 selected, 2 fetched.');
  });
});

describe('handler failures', () => {
  it('handler-preflights-fail-before-requests: an index above the candidate cap makes zero Jev requests', async () => {
    const slugs = Array.from({ length: 1025 }, (_, i) => `p${i}`);
    const world = makeWorld({ slugs });
    const err = await failure(run(world, 3, 5));
    expect(err).toBeInstanceOf(AppError);
    expect((err as AppError).type).toBe(ErrorType.INVALID_INPUT);
    expect(world.stageCalls('pass1')).toHaveLength(0);
    expect(world.stageCalls('pass2')).toHaveLength(0);
  });

  const MOVED_LINE = `Moved outside the docs host (not searched): Title claude-tag ${BASE}claude-tag.md now at https://claude.com/docs/claude-tag.`;

  it('handler-offhost-redirect-continues: a page that redirects off the docs host is reported as moved and the search continues on the healthy page', async () => {
    const world = makeWorld({
      slugs: ['alpha', 'claude-tag'],
      pages: { alpha: HIT_PAGE('Alpha') },
      pass1: { alpha: 0.9, 'claude-tag': 0.9 },
      redirects: { 'claude-tag': 'https://claude.com/docs/claude-tag' },
    });
    const out = await run(world, 3, 5);
    expect(out).toContain(MOVED_LINE);
    expect(out).toContain('Pass 1 (pages): 2 candidate pages, 2 selected, 1 fetched.');
    expect(out).toContain('Pass 2 (sections)');
    expect(out).toContain('HIT alpha text.');
    expect(world.stageCalls('pass2').length).toBeGreaterThan(0);
    // The target is text only: it is never requested.
    expect(world.calls.some(c => c.url.startsWith('https://claude.com/'))).toBe(false);
  });

  it('handler-offhost-only-moved: when every selected page moved, pass 2 is not run, says why, and makes no request', async () => {
    const world = makeWorld({
      slugs: ['claude-tag'],
      pass1: { 'claude-tag': 0.9 },
      redirects: { 'claude-tag': 'https://claude.com/docs/claude-tag' },
    });
    const out = await run(world, 3, 5);
    expect(out).toContain('Pass 2: not run — every selected page moved outside the docs host');
    expect(out).not.toContain('only the changelog was selected');
    expect(out).toContain(MOVED_LINE);
    expect(world.stageCalls('pass2')).toHaveLength(0);
  });

  it('handler-http-downgrade-still-fails: a redirect to http:// fails the whole search and names the page', async () => {
    const world = makeWorld({
      slugs: ['alpha', 'claude-tag'],
      pages: { alpha: HIT_PAGE('Alpha') },
      pass1: { alpha: 0.9, 'claude-tag': 0.9 },
      redirects: { 'claude-tag': 'http://claude.com/docs/claude-tag' },
    });
    const err = await failure(run(world, 3, 5));
    expect(err).toBeInstanceOf(AppError);
    expect((err as AppError).message).toContain(`${BASE}claude-tag.md`);
    expect((err as AppError).message).toContain('must use HTTPS');
    expect(world.stageCalls('pass2')).toHaveLength(0);
  });

  it('handler-network-error-still-fails: a page fetch network error fails the whole search and names the page', async () => {
    const world = makeWorld({
      slugs: ['alpha', 'beta'],
      pages: { alpha: HIT_PAGE('Alpha'), beta: HIT_PAGE('Beta') },
      pass1: { alpha: 0.9, beta: 0.9 },
      networkErrors: ['beta'],
    });
    const err = await failure(run(world, 3, 5));
    expect(err).toBeInstanceOf(AppError);
    expect((err as AppError).type).toBe(ErrorType.NETWORK_ERROR);
    expect((err as AppError).message).toContain(`${BASE}beta.md`);
    expect((err as AppError).message).toContain('connection reset');
    expect(world.stageCalls('pass2')).toHaveLength(0);
  });

  it('handler-requires-jev: with Jev off (no key, or RERANK=0 beside a key) the search is INVALID_INPUT and makes zero requests', async () => {
    for (const env of [{}, { ...ENV, APPLE_DOCS_MCP_JEV_RERANK: '0' }]) {
      const world = makeWorld({ slugs: ['alpha'], pages: { alpha: HIT_PAGE('Alpha') }, pass1: { alpha: 0.9 } });
      const err = await failure(
        handleSearchClaudeCodeDocs('hooks', 3, 5, { env, fetchImpl: world.fetchImpl, sleep: noSleep }),
      );
      expect(err).toBeInstanceOf(AppError);
      expect((err as AppError).type).toBe(ErrorType.INVALID_INPUT);
      expect((err as AppError).message).toBe(
        `Claude Code docs search requires Jev, which is off: ${JEV_OFF_REASON}.`,
      );
      expect(world.calls).toHaveLength(0);
    }
  });

  it('handler-blank-query-jev-on: a blank query is INVALID_INPUT naming a blank query and the fetch stub is never called', async () => {
    const world = makeWorld({ slugs: ['alpha'], pages: { alpha: HIT_PAGE('Alpha') }, pass1: { alpha: 0.9 } });
    const err = await failure(run(world, 3, 5, { query: '   ' }));
    expect(err).toBeInstanceOf(AppError);
    expect((err as AppError).type).toBe(ErrorType.INVALID_INPUT);
    expect((err as AppError).message).toContain('the query is blank');
    expect(world.calls).toHaveLength(0);
  });

  it('handler-blank-query-jev-off: with Jev off a blank query gets the blank-query error, not the Jev-off error', async () => {
    const world = makeWorld({ slugs: ['alpha'], pages: { alpha: HIT_PAGE('Alpha') }, pass1: { alpha: 0.9 } });
    const err = await failure(
      handleSearchClaudeCodeDocs('\n\t', 3, 5, { env: {}, fetchImpl: world.fetchImpl, sleep: noSleep }),
    );
    expect(err).toBeInstanceOf(AppError);
    expect((err as AppError).type).toBe(ErrorType.INVALID_INPUT);
    expect((err as AppError).message).toContain('the query is blank');
    expect((err as AppError).message).not.toContain('requires Jev');
    expect(world.calls).toHaveLength(0);
  });

  it('handler-explicit-provider-without-key: PROVIDER=openrouter with no key rejects with the resolver error and makes zero fetches', async () => {
    const world = makeWorld({ slugs: ['alpha'], pages: { alpha: HIT_PAGE('Alpha') }, pass1: { alpha: 0.9 } });
    const err = await failure(
      handleSearchClaudeCodeDocs('hooks', 3, 5, {
        env: { APPLE_DOCS_MCP_JEV_PROVIDER: 'openrouter' },
        fetchImpl: world.fetchImpl,
        sleep: noSleep,
      }),
    );
    expect(err).toBeInstanceOf(AppError);
    expect((err as AppError).type).toBe(ErrorType.INVALID_INPUT);
    expect((err as AppError).message).toMatch(/needs OPENROUTER_API_KEY/);
    expect(world.calls).toHaveLength(0);
  });

  it('handler-jev-default-on: a key alone (no RERANK, no PROVIDER) lets the search run', async () => {
    const world = makeWorld({ slugs: ['alpha'], pages: { alpha: HIT_PAGE('Alpha') }, pass1: { alpha: 0.9 } });
    const text = await handleSearchClaudeCodeDocs('hooks', 3, 5, {
      env: { OPENROUTER_API_KEY: 'test-key' },
      fetchImpl: world.fetchImpl,
      sleep: noSleep,
    });
    expect(text.length).toBeGreaterThan(0);
    expect(world.calls.length).toBeGreaterThan(0);
  });
  it('handler-overlong-query-fails-early: an over-long query is INVALID_INPUT before any request, index fetch included', async () => {
    const world = makeWorld({ slugs: ['alpha'], pages: { alpha: HIT_PAGE('Alpha') }, pass1: { alpha: 0.9 } });
    const err = await failure(run(world, 3, 5, { query: 'q'.repeat(60_000) }));
    expect(err).toBeInstanceOf(AppError);
    expect((err as AppError).type).toBe(ErrorType.INVALID_INPUT);
    // The preflight is the handler's first statement, so nothing is fetched and no paid Jev call is made.
    expect((err as AppError).message).toContain('60002 characters once JSON-encoded');
    expect(world.calls).toHaveLength(0);
    expect(world.stageCalls('index')).toHaveLength(0);
    expect(world.stageCalls('pass1')).toHaveLength(0);
    expect(world.stageCalls('page')).toHaveLength(0);
    expect(world.stageCalls('pass2')).toHaveLength(0);
  });

  it('query-cost-cap-enforced: a query of encoded length cap + 1 is INVALID_INPUT before any request', async () => {
    const world = makeWorld({ slugs: ['alpha'], pages: { alpha: HIT_PAGE('Alpha') }, pass1: { alpha: 0.9 } });
    const query = 'q'.repeat(CC_DOCS_QUERY_COST_CAP_CHARS - 1);
    expect(JSON.stringify(query).length).toBe(CC_DOCS_QUERY_COST_CAP_CHARS + 1);
    const err = await failure(run(world, 3, 5, { query }));
    expect(err).toBeInstanceOf(AppError);
    expect((err as AppError).type).toBe(ErrorType.INVALID_INPUT);
    expect((err as AppError).message).toContain(`${CC_DOCS_QUERY_COST_CAP_CHARS + 1} characters once JSON-encoded`);
    expect(world.calls).toHaveLength(0);
    expect(world.stageCalls('index')).toHaveLength(0);
    expect(world.stageCalls('pass1')).toHaveLength(0);
    expect(world.stageCalls('page')).toHaveLength(0);
    expect(world.stageCalls('pass2')).toHaveLength(0);
  });
});

describe('handler-ids-from-resolve (D11)', () => {
  it('displays only ids, ranges and stripped texts that resolvePageSections and direct read agree on; the injected blockquote never appears', async () => {
    const raw = `${BLOCKQUOTE}\n\n${pageBody('Ids', [['Alpha', 'HIT alpha text.'], ['Beta', 'HIT beta text.']])}`;
    const url = `${BASE}ids.md`;
    const world = makeWorld({ slugs: ['ids'], pages: { ids: raw }, pass1: { ids: 0.9 } });
    const out = await run(world, 3, 5);
    expect(out).not.toContain('Documentation Index');

    const resolved = resolvePageSections(url, raw);
    const shown = [...out.matchAll(/^sectionId: (\S+) \|/gm)].map(m => m[1]);
    expect(shown.length).toBeGreaterThanOrEqual(2);
    for (const id of shown) {
      const i = resolved.ids.indexOf(id);
      expect(i).toBeGreaterThanOrEqual(0);
      const { start, end } = resolved.units[i].byteRange;
      const expected = resolved.text.slice(start, end);
      expect(out).toContain(expected);
      expect(await readClaudeCodeDoc(url, id, { fetchImpl: world.fetchImpl })).toBe(expected);
    }
  });
});
