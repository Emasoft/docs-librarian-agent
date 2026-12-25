/**
 * TRDD-WVPL9C17 increment 2b — search_claude_code_changelog.
 *
 * Fixtures: tests/fixtures/cc-docs-changelog-sample.md (the stripped intro plus the real blocks 2.1.309 to 2.1.306) and
 * tests/fixtures/cc-docs-changelog-big-block.md (the real block 2.1.285, 21,390 bytes, so it is split into scoring windows).
 * The only seam is ONE Response-level fetchImpl routed by URL: the index, the changelog page and a recording fake Jev
 * System One endpoint. The real fetch, strip, split, windowing, scoring and assembly code runs.
 */

// French month name used as a deliberate non-English date test input; kept out of the global dictionary.
// cspell:ignore Octobre
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { AppError, ErrorType } from '../../../src/types/error.js';
import { handleSearchClaudeCodeChangelog } from '../../../src/tools/cc-docs/cc-docs-handlers.js';
import { searchClaudeCodeChangelog } from '../../../src/tools/cc-docs/cc-docs-changelog-search.js';
import { splitChangelog } from '../../../src/tools/cc-docs/cc-docs-changelog.js';
import { searchClaudeCodeChangelogSchema } from '../../../src/schemas/cc-docs.schema.js';
import { jevScoreCache } from '../../../src/utils/cache.js';
import { matchStatement, JEV_OFF_REASON } from '../../../src/utils/jev-select.js';
import { CC_CHANGELOG_SEARCH_DEFAULT_LATEST, CC_DOCS_CHANGELOG_URL, CC_DOCS_RESPONSE_CHAR_LIMIT } from '../../../src/utils/constants.js';

const INDEX_FIXTURE = readFileSync(path.join(__dirname, '../../fixtures/cc-docs-index-llms-20261019.txt'), 'utf8');
const SAMPLE = readFileSync(path.join(__dirname, '../../fixtures/cc-docs-changelog-sample.md'), 'utf8');
const BIG_BLOCK = readFileSync(path.join(__dirname, '../../fixtures/cc-docs-changelog-big-block.md'), 'utf8');
// Five real blocks in strictly descending order: 2.1.309, 2.1.308, 2.1.307, 2.1.306 and the over-cap 2.1.285.
const PAGE = `${SAMPLE.trimEnd()}\n\n${BIG_BLOCK.trimEnd()}\n`;
const INDEX_URL = 'https://code.claude.com/docs/llms.txt';
const JEV_URL = 'https://openrouter.ai/api/v1/systemone';
const ENV = { DOCS_LIBRARIAN_JEV_PROVIDER: 'openrouter', OPENROUTER_API_KEY: 'test-key' }; // ubs:ignore fake test key, not a secret
const INDEX_TEXT = `${INDEX_FIXTURE}\n## Changelog test\n\n- [Changelog](${CC_DOCS_CHANGELOG_URL}): release notes\n`;
const noSleep = (): Promise<void> => Promise.resolve();

interface SentRow {
  title: string;
  summary?: string;
  url?: string;
  evidence?: string;
}

function makeResponse(url: string, body: string): Response {
  return {
    ok: true,
    status: 200,
    statusText: 'OK',
    headers: new Headers({ 'Content-Type': 'text/plain; charset=utf-8' }),
    url,
    redirected: false,
    text: () => Promise.resolve(body),
  } as unknown as Response;
}

/** The recording world: every request is logged; the Jev rows are kept so a test can assert the EXACT set sent. */
function makeWorld(page: string = PAGE, score: (row: SentRow) => number = () => 0.9, hangJev = false) {
  const calls: string[] = [];
  const rows: SentRow[] = [];
  const statements: string[] = [];
  const fetchImpl = ((input: string, init: RequestInit = {}): Promise<Response> => {
    const url = String(input);
    calls.push(url);
    if (url.startsWith(INDEX_URL)) {
      return Promise.resolve(makeResponse(url, INDEX_TEXT));
    }
    if (url.startsWith(CC_DOCS_CHANGELOG_URL)) {
      return Promise.resolve(makeResponse(url, page));
    }
    if (url.startsWith(JEV_URL)) {
      if (hangJev) {
        return new Promise<Response>(() => undefined);
      }
      const body = JSON.parse(init.body as string) as {
        state: { rows: Array<SentRow & { id: string }> };
        questions: Record<string, { instructions: string }>;
      };
      statements.push(body.questions['r0.match'].instructions);
      const answers: Record<string, unknown> = {};
      for (const row of body.state.rows) {
        rows.push(row);
        answers[`${row.id}.match`] = { type: 'noul', noul: score(row) };
      }
      return Promise.resolve(new Response(JSON.stringify({ answers, usage: { input_tokens: 10 }, cost: 0.0001 }), { status: 200 }));
    }
    return Promise.resolve({ ...makeResponse(url, ''), ok: false, status: 404 } as unknown as Response);
  }) as unknown as typeof fetch;
  return { fetchImpl, calls, rows, statements, titles: () => rows.map(r => r.title).sort() };
}

type World = ReturnType<typeof makeWorld>;
type Request = Parameters<typeof searchClaudeCodeChangelog>[1];

const search = (world: World, request: Request = {}, charLimit?: number, query = 'effort'): Promise<string> =>
  searchClaudeCodeChangelog(query, request, { env: ENV, fetchImpl: world.fetchImpl, sleep: noSleep, charLimit });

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

const only285 = (row: SentRow): number => (row.title.includes('2.1.285') ? 0.9 : 0.1);
const title = (version: string, n = 1, m = 1): string => `Claude Code changelog > ${version} (window ${n}/${m})`;
const block = (version: string): string => `**${version}**\n\nOctober 1, 2026\n\n- change in ${version}\n`;
/** A synthetic page of N tiny blocks 2.1.(100) downwards, to prove the default scope with a real block count above 50. */
const manyBlocksPage = (n: number): string => `# Claude Code changelog\n\n${Array.from({ length: n }, (_, i) => block(`2.1.${100 - i}`)).join('\n')}`;

beforeEach(() => {
  jevScoreCache.clear();
});

describe('fixture sanity', () => {
  it('the page has five blocks, and 2.1.285 is the one over the 12,288-byte row cap', () => {
    const { blocks } = splitChangelog(PAGE);
    expect(blocks.map(b => b.version)).toEqual(['2.1.309', '2.1.308', '2.1.307', '2.1.306', '2.1.285']);
    expect(Buffer.byteLength(blocks[4].text, 'utf8')).toBeGreaterThan(12288);
  });
});

describe('scope modes (scope sentence on line 1, exact rows sent to Jev)', () => {
  it('default on a 60-block page searches the newest 50 and says how to widen', async () => {
    const world = makeWorld(manyBlocksPage(60));
    const out = await search(world);
    expect(out.split('\n')[0]).toBe(
      `Searched versions 2.1.100 to 2.1.51 (latest ${CC_CHANGELOG_SEARCH_DEFAULT_LATEST} of 60); pass allVersions: true or a range to search older versions.`,
    );
    expect(world.titles()).toEqual(Array.from({ length: 50 }, (_, i) => title(`2.1.${100 - i}`)).sort());
  });

  it('default on the 5-block page covers every block, so it says all versions, not "latest 50 of 5"', async () => {
    const out = await search(makeWorld());
    expect(out.split('\n')[0]).toBe('Searched all 5 versions, 2.1.309 to 2.1.285.');
  });

  it('latest N searches exactly the newest N versions', async () => {
    const world = makeWorld();
    const out = await search(world, { latest: 2 });
    expect(out.split('\n')[0]).toBe('Searched versions 2.1.309 to 2.1.308 (latest 2 of 5).');
    expect(world.titles()).toEqual([title('2.1.308'), title('2.1.309')].sort());
  });

  it('latest above the block count means all versions (no error, no cap)', async () => {
    const out = await search(makeWorld(), { latest: 500 });
    expect(out.split('\n')[0]).toBe('Searched all 5 versions, 2.1.309 to 2.1.285.');
  });

  it('a range includes both bounds', async () => {
    const world = makeWorld();
    const out = await search(world, { fromVersion: '2.1.307', toVersion: '2.1.308' });
    expect(out.split('\n')[0]).toBe('Searched versions 2.1.308 to 2.1.307 (2 of 5, fromVersion 2.1.307 to toVersion 2.1.308).');
    expect(world.titles()).toEqual([title('2.1.307'), title('2.1.308')].sort());
  });

  it('a range with one bound names the open end as oldest or newest', async () => {
    const out = await search(makeWorld(), { toVersion: '2.1.306' });
    expect(out.split('\n')[0]).toBe('Searched versions 2.1.306 to 2.1.285 (2 of 5, fromVersion oldest to toVersion 2.1.306).');
  });

  it('an exact version searches only that block', async () => {
    const world = makeWorld();
    const out = await search(world, { version: '2.1.307' });
    expect(out.split('\n')[0]).toBe('Searched version 2.1.307.');
    expect(world.titles()).toEqual([title('2.1.307')]);
  });

  it('allVersions searches every block, the split one as several windows', async () => {
    const world = makeWorld();
    const out = await search(world, { allVersions: true });
    expect(out.split('\n')[0]).toBe('Searched all 5 versions, 2.1.309 to 2.1.285.');
    const titles = world.titles();
    expect(titles.filter(t => t.includes('2.1.285')).length).toBeGreaterThanOrEqual(2);
    expect(titles.filter(t => !t.includes('2.1.285'))).toEqual([title('2.1.306'), title('2.1.307'), title('2.1.308'), title('2.1.309')]);
  });
});

describe('request errors are raised before any request', () => {
  it.each<[string, Request]>([
    ['latest and allVersions', { latest: 2, allVersions: true }],
    ['version and a range', { version: '2.1.307', fromVersion: '2.1.306' }],
    ['latest and version', { latest: 2, version: '2.1.307' }],
    ['allVersions and toVersion', { allVersions: true, toVersion: '2.1.308' }],
  ])('%s together is INVALID_INPUT', async (_name, request) => {
    const world = makeWorld();
    const error = await failure(search(world, request));
    expect(error.type).toBe(ErrorType.INVALID_INPUT);
    expect(error.message).toContain('mutually exclusive');
    expect(world.calls).toEqual([]);
  });

  it.each<[string, Request, RegExp]>([
    ['a partial version', { version: '2.1' }, /version must be an exact X\.Y\.Z version; for every 2\.1\.x pass/],
    ['an inverted range', { fromVersion: '2.1.308', toVersion: '2.1.307' }, /fromVersion must be <= toVersion/],
    ['latest 0', { latest: 0 }, /latest must be an integer of at least 1/],
    ['a fractional latest', { latest: 1.5 }, /latest must be an integer of at least 1/],
    ['maxResults 0', { maxResults: 0 }, /maxResults must be an integer from 1 to 20/],
    ['maxResults 21', { maxResults: 21 }, /maxResults must be an integer from 1 to 20/],
  ])('%s is INVALID_INPUT', async (_name, request, message) => {
    const world = makeWorld();
    const error = await failure(search(world, request));
    expect(error.type).toBe(ErrorType.INVALID_INPUT);
    expect(error.message).toMatch(message);
    expect(world.calls).toEqual([]);
  });

  it('allVersions: false is the default scope, not a mode', async () => {
    const out = await search(makeWorld(), { allVersions: false, latest: 2 });
    expect(out.split('\n')[0]).toBe('Searched versions 2.1.309 to 2.1.308 (latest 2 of 5).');
  });

  it('an unknown version is NOT_FOUND naming the newest and oldest, with no Jev call', async () => {
    const world = makeWorld();
    const error = await failure(search(world, { version: '2.1.999' }));
    expect(error.type).toBe(ErrorType.NOT_FOUND);
    expect(error.message).toContain('2.1.999');
    expect(error.message).toContain('2.1.309 (newest) to 2.1.285 (oldest)');
    expect(world.rows).toEqual([]);
  });

  it('a range matching no block is NOT_FOUND with no Jev call', async () => {
    const world = makeWorld();
    const error = await failure(search(world, { fromVersion: '3.0.0' }));
    expect(error.type).toBe(ErrorType.NOT_FOUND);
    expect(error.message).toContain('3.0.0 to newest');
    expect(world.rows).toEqual([]);
  });

  it('the argument schema accepts latest above 20 and rejects maxResults above 20', () => {
    expect(searchClaudeCodeChangelogSchema.parse({ query: 'q', latest: 300 }).latest).toBe(300);
    expect(searchClaudeCodeChangelogSchema.parse({ query: 'q' }).maxResults).toBe(5);
    expect(() => searchClaudeCodeChangelogSchema.parse({ query: 'q', maxResults: 21 })).toThrow();
  });
});

describe('handler preflights', () => {
  const handle = (world: World, query: string, request: Request = {}, env: NodeJS.ProcessEnv = ENV, deadlineMs?: number): Promise<string> =>
    handleSearchClaudeCodeChangelog(query, request, { env, fetchImpl: world.fetchImpl, sleep: noSleep, deadlineMs });

  it('a blank query is rejected with Jev on and makes no fetch call', async () => {
    const world = makeWorld();
    const error = await failure(handle(world, '   '));
    expect(error.type).toBe(ErrorType.INVALID_INPUT);
    expect(error.message).toContain('blank');
    expect(world.calls).toEqual([]);
  });

  it('a Jev-off configuration fails before any request, naming why', async () => {
    const world = makeWorld();
    const error = await failure(handle(world, 'effort', {}, { DOCS_LIBRARIAN_JEV_RERANK: '0' }));
    expect(error.type).toBe(ErrorType.INVALID_INPUT);
    expect(error.message).toBe(`Claude Code changelog search requires Jev, which is off: ${JEV_OFF_REASON}.`);
    expect(error.suggestions?.some((s) => s.includes('select: false'))).toBe(true);
    expect(world.calls).toEqual([]);
  });

  it('a bad request is reported before the Jev-off configuration problem', async () => {
    const world = makeWorld();
    const error = await failure(handle(world, 'effort', { latest: 0 }, { DOCS_LIBRARIAN_JEV_RERANK: '0' }));
    expect(error.message).toMatch(/latest must be an integer/);
    expect(world.calls).toEqual([]);
  });

  it('the whole-tool deadline fails the call with TIMEOUT when Jev never answers', async () => {
    const world = makeWorld(PAGE, () => 0.9, true);
    const error = await failure(handle(world, 'effort', {}, ENV, 50));
    expect(error.type).toBe(ErrorType.TIMEOUT);
    expect(error.message).toContain('Claude Code changelog search exceeded the whole-tool deadline (50 ms)');
  });

  it('a valid call goes through the handler and returns the assembled response', async () => {
    const out = await handle(makeWorld(PAGE, only285), 'effort', { latest: 5 });
    expect(out.split('\n')[0]).toBe('Searched all 5 versions, 2.1.309 to 2.1.285.');
  });
});

describe('rows sent to Jev', () => {
  it('every window of a split block carries the version in the title and Released <date> in the summary', async () => {
    const world = makeWorld();
    await search(world, { version: '2.1.285' });
    expect(world.rows.length).toBeGreaterThanOrEqual(2);
    const M = world.rows.length;
    world.rows.forEach((row, i) => {
      expect(row.title).toBe(title('2.1.285', i + 1, M));
      expect(row.summary).toBe('Released September 29, 2026');
      expect(row.url).toBe(CC_DOCS_CHANGELOG_URL);
      expect(row.evidence?.length).toBeGreaterThan(0);
      expect(Buffer.byteLength(JSON.stringify({ ...row, id: 'r15' }), 'utf8')).toBeLessThanOrEqual(12288);
    });
    // The windows together cover the block: the last one ends where the block ends.
    const block285 = splitChangelog(PAGE).blocks[4].text;
    expect(world.rows[M - 1].evidence!.endsWith(block285.slice(-200))).toBe(true);
  });

  it('a block under the cap is one window labelled window 1/1', async () => {
    const world = makeWorld();
    await search(world, { version: '2.1.307' });
    expect(world.rows.map(r => r.title)).toEqual([title('2.1.307')]);
    expect(world.rows[0].summary).toBe(`Released ${splitChangelog(PAGE).blocks[2].dateLine}`);
  });

  it('asks Jev the changelog-block statement, not the docs one', async () => {
    const world = makeWorld();
    await search(world, { latest: 1 }, undefined, 'effort');
    expect(world.statements[0]).toContain(matchStatement('effort', 'cc-changelog-block'));
    expect(world.statements[0]).not.toContain(matchStatement('effort', 'cc-docs-section'));
  });
});

describe('cc-changelog-block match statement', () => {
  it('is its own statement, different from the docs section one, and describes the changelog row', () => {
    const statement = matchStatement('effort', 'cc-changelog-block');
    expect(statement).not.toBe(matchStatement('effort', 'cc-docs-section'));
    expect(statement).not.toBe(matchStatement('effort', 'cc-docs'));
    expect(statement).not.toBe(matchStatement('effort'));
    expect(statement).toContain('version of the Claude Code changelog');
    expect(statement).toContain('"effort"');
    expect(statement).toContain('window N/M');
    expect(statement).toContain('release date');
    expect(statement).toContain("version's release notes");
  });
});

describe('grouping and output', () => {
  it('maxResults counts versions: a version with two selected windows counts once', async () => {
    // Both windows of 2.1.285 and the tiny 2.1.308 are selected; maxResults 2 keeps two VERSIONS.
    const world = makeWorld(PAGE, row => (row.title.includes('2.1.285') ? 0.9 : row.title.includes('2.1.308') ? 0.8 : 0.1));
    const out = await search(world, { allVersions: true, maxResults: 2 });
    expect(out).toContain('Versions matched: 2, selected: 2 (maxResults 2)');
    expect(out).toContain('## 2.1.308');
    // 2.1.285 is shown (whole or by windows) exactly once.
    expect(out.match(/^## 2\.1\.285/gm)).toHaveLength(1);
    expect(out).not.toContain('## 2.1.309');
  });

  it('maxResults 1 keeps only the best version even though Jev selected more', async () => {
    const world = makeWorld(PAGE, row => (row.title.includes('2.1.308') ? 0.9 : row.title.includes('2.1.307') ? 0.8 : 0.1));
    const out = await search(world, { allVersions: true, maxResults: 1 });
    expect(out).toContain('Versions matched: 2, selected: 1 (maxResults 1)');
    expect(out).toContain('## 2.1.308 (');
    expect(out).not.toContain('## 2.1.307');
  });

  it('(a) a version that fits is shown whole with its date and score, best first, and nothing is listed', async () => {
    const world = makeWorld(PAGE, row => (row.title.includes('2.1.307') ? 0.9 : row.title.includes('2.1.308') ? 0.8 : 0.1));
    const out = await search(world, { latest: 4 });
    const { blocks } = splitChangelog(PAGE);
    const b307 = blocks[2];
    expect(out).toContain(`## 2.1.307 (${b307.dateLine}) | score 0.900\n\n${b307.text}`);
    expect(out.indexOf('## 2.1.307')).toBeLessThan(out.indexOf('## 2.1.308'));
    expect(out).not.toContain('Versions not shown whole');
    expect(out).toContain('shown whole: 2, shown partly: 0, listed: 0');
    expect(out).toContain('Jev: 1 request, 10 input tokens, $0.0001');
  });

  it('(b) an over-budget version is shown by whole selected windows and is also listed', async () => {
    const world = makeWorld(PAGE, only285);
    const out = await search(world, { version: '2.1.285' }, 16_000);
    expect(out.length).toBeLessThanOrEqual(16_000);
    expect(out).toMatch(/^## 2\.1\.285 \[partly shown: windows \d+(, \d+)* of \d+; the whole version is 21,\d{3} characters, listed below\]$/m);
    expect(out).toMatch(/^### window \d+\/\d+ \(score 0\.900\)$/m);
    expect(out).toContain('shown whole: 0, shown partly: 1, listed: 1');
    expect(out).toMatch(/^- 2\.1\.285 \(September 29, 2026\) \| score 0\.900 \| get_claude_code_changelog \{"version": "2\.1\.285"\}$/m);
    // The shown window text is the exact slice of the block, never cut.
    const windowRow = world.rows[0];
    expect(out).toContain(windowRow.evidence as string);
  });

  it('(c) a version with no fitting window is only listed, with the ready call', async () => {
    const world = makeWorld(PAGE, only285);
    const out = await search(world, { version: '2.1.285' }, 1_400);
    expect(out.length).toBeLessThanOrEqual(1_400);
    expect(out).not.toContain('### window');
    expect(out).not.toContain('## 2.1.285');
    expect(out).toContain('shown whole: 0, shown partly: 0, listed: 1');
    expect(out).toContain('Versions not shown whole (read each one with the instruction on its line):');
    expect(out).toContain('- 2.1.285 (September 29, 2026) | score 0.900 | get_claude_code_changelog {"version": "2.1.285"}');
  });

  it('a whole version that fits is not displaced by an over-budget one that scores higher', async () => {
    const world = makeWorld(PAGE, row => (row.title.includes('2.1.285') ? 0.9 : row.title.includes('2.1.308') ? 0.8 : 0.1));
    const out = await search(world, { allVersions: true }, 3_000);
    expect(out.length).toBeLessThanOrEqual(3_000);
    expect(out).toMatch(/^## 2\.1\.308 \(/m);
    expect(out).toContain('- 2.1.285 (');
  });

  it('never exceeds an injected character limit, at any limit above the fixed parts', async () => {
    for (const limit of [1_200, 1_400, 2_000, 5_000, 12_000, 14_000, 16_000, 25_000, 40_000, CC_DOCS_RESPONSE_CHAR_LIMIT]) {
      const world = makeWorld(PAGE, row => (row.title.includes('2.1.285') ? 0.9 : 0.8));
      const out = await search(world, { allVersions: true }, limit);
      expect(out.length).toBeLessThanOrEqual(limit);
      expect(out.split('\n')[0]).toBe('Searched all 5 versions, 2.1.309 to 2.1.285.');
    }
  });

  it('a limit below the fixed parts plus the listing is INVALID_INPUT, not an overlong response', async () => {
    const error = await failure(search(makeWorld(PAGE, only285), { allVersions: true }, 300));
    expect(error.type).toBe(ErrorType.INVALID_INPUT);
    expect(error.message).toContain('exceed the 300 limit');
  });

  it('the default limit holds on the full page of five versions (every version selected)', async () => {
    const out = await search(makeWorld(), { allVersions: true, maxResults: 20 });
    expect(out.length).toBeLessThanOrEqual(CC_DOCS_RESPONSE_CHAR_LIMIT);
  });

  it('says so when no selected window is a strong match', async () => {
    const out = await search(makeWorld(PAGE, () => 0.1), { latest: 2 });
    expect(out).toContain('No strong match: yes');
    expect(out).toContain('[no strong match: the single best version]');
  });

  it('carries the Jev usage line and the counts line after the scope sentence', async () => {
    const out = await search(makeWorld(PAGE, only285), { allVersions: true });
    const lines = out.split('\n');
    expect(lines[0]).toBe('Searched all 5 versions, 2.1.309 to 2.1.285.');
    expect(lines[1]).toBe('');
    expect(lines[2]).toMatch(/^Versions searched: 5\. Windows scored: \d+, selected by Jev: \d+\. Versions matched: 1, selected: 1 \(maxResults 5\)/);
    expect(lines[3]).toMatch(/\$|USD|cost|request/i);
  });
});

describe('window evidence and the response budget', () => {
  /** One block (2.1.400) that is a single GFM table of 600 rows (about 46 KB), so it splits into several windows with a repeated header prefix. */
  const tableBlock = (): string => {
    const rows = Array.from({ length: 600 }, (_, i) => `| setting${String(i).padStart(3, '0')} | description of the setting number ${i} |`);
    return `**2.1.400**\n\nOctober 1, 2026\n\n| Setting | Description |\n| --- | --- |\n${rows.join('\n')}\n`;
  };
  const TABLE_PAGE = `# Claude Code changelog\n\n${tableBlock()}`;
  const windowRow = (world: World, index: number, count: number): SentRow => {
    const found = world.rows.find(r => r.title === title('2.1.400', index, count));
    if (!found) {
      throw new Error(`no row was sent for window ${index}/${count}`);
    }
    return found;
  };

  it('every partly shown window of a table block displays exactly the evidence Jev scored for it, repeated header included', async () => {
    // Windows 2 and later outrank window 1, so they are the ones shown at a limit that fits about one window.
    const world = makeWorld(TABLE_PAGE, row => (row.title.includes('(window 1/') ? 0.5 : 0.9));
    const out = await search(world, { version: '2.1.400' }, 20_000);
    expect(out.length).toBeLessThanOrEqual(20_000);
    const count = world.rows.length;
    expect(count).toBeGreaterThanOrEqual(3);
    const shown = [...out.matchAll(/^### window (\d+)\/(\d+) \(score [\d.]+\)$/gm)];
    expect(shown.length).toBeGreaterThan(0);
    expect(shown.some(m => Number(m[1]) >= 2)).toBe(true);
    for (const m of shown) {
      expect(Number(m[2])).toBe(count);
      const evidence = windowRow(world, Number(m[1]), count).evidence as string;
      if (Number(m[1]) >= 2) {
        // The prefix path: a window after the first starts with the repeated header and delimiter rows.
        expect(evidence.startsWith('| Setting | Description |\n| --- | --- |\n')).toBe(true);
      }
      // Exactly the scored evidence: it follows its heading line and is followed by the blank separator line or the chunk separator.
      expect(out).toContain(`${m[0]}\n${evidence}\n\n`);
    }
  });

  it('boundary: the output length is a sufficient limit to show the same versions the same way, and one less degrades but stays within the limit', async () => {
    const score = (row: SentRow): number => (row.title.includes('2.1.285') ? 0.9 : row.title.includes('2.1.308') || row.title.includes('2.1.307') ? 0.8 : 0.1);
    const shape = (out: string): { whole: string[]; partly: string[] } => ({
      whole: [...out.matchAll(/^## (\d+\.\d+\.\d+) \(/gm)].map(m => m[1]),
      partly: [...out.matchAll(/^## (\d+\.\d+\.\d+)[^\n]*\[partly shown/gm)].map(m => m[1]),
    });
    // The score cache is cleared per run, so every run pays and reports the same Jev usage line (a cached run prints a different, shorter one).
    const run = (limit: number): Promise<string> => {
      jevScoreCache.clear();
      return search(makeWorld(PAGE, score), { allVersions: true }, limit);
    };
    // A limit that shows the small versions whole and 2.1.285 only in part, so a listing line exists too.
    const base = await run(20_000);
    const baseShape = shape(base);
    expect(baseShape.whole.length).toBeGreaterThan(0);
    expect(baseShape.partly).toEqual(['2.1.285']);

    const exact = await run(base.length);
    expect(exact).toBe(base);

    const tighter = await run(base.length - 1);
    expect(tighter.length).toBeLessThanOrEqual(base.length - 1);
    // One character less no longer fits window 1 of 2.1.285 (the larger window, tried first); the smaller window 2 is shown instead, the small versions stay whole.
    expect(shape(tighter)).toEqual(baseShape);
    expect(tighter).toContain('[partly shown: windows 2 of 2;');
    expect(tighter).not.toContain('windows 1 of 2');
  });
});

describe('partial X.Y range bounds (card decision E2)', () => {
  const MINORS = `# Claude Code changelog\n\n${['2.2.1', '2.1.7', '2.1.6', '2.1.5', '2.0.5', '2.0.4'].map(v => block(v)).join('\n')}`;

  it('a range from "2.1" to "2.1" sends exactly the 2.1.x row titles to Jev', async () => {
    const world = makeWorld(MINORS);
    const out = await search(world, { fromVersion: '2.1', toVersion: '2.1' });
    expect(world.titles()).toEqual([title('2.1.5'), title('2.1.6'), title('2.1.7')].sort());
    expect(out.split('\n')[0]).toBe('Searched versions 2.1.7 to 2.1.5 (3 of 6, fromVersion 2.1 to toVersion 2.1).');
  });

  it('only fromVersion "2.1" excludes 2.0.x and the scope sentence names the open end, never "undefined"', async () => {
    const world = makeWorld(MINORS);
    const out = await search(world, { fromVersion: '2.1' });
    expect(world.titles()).toEqual([title('2.1.5'), title('2.1.6'), title('2.1.7'), title('2.2.1')].sort());
    expect(out.split('\n')[0]).toBe('Searched versions 2.2.1 to 2.1.5 (4 of 6, fromVersion 2.1 to toVersion newest).');
    expect(out).not.toContain('undefined');
  });

  it('only toVersion "2.1" excludes 2.2.x', async () => {
    const world = makeWorld(MINORS);
    await search(world, { toVersion: '2.1' });
    expect(world.titles()).toEqual([title('2.0.4'), title('2.0.5'), title('2.1.5'), title('2.1.6'), title('2.1.7')].sort());
  });

  it('an empty partial range is NOT_FOUND with the partial note and no Jev call', async () => {
    const world = makeWorld(MINORS);
    const error = await failure(search(world, { fromVersion: '1.9', toVersion: '1.9' }));
    expect(error.type).toBe(ErrorType.NOT_FOUND);
    expect(error.message).toContain('(a partial X.Y covers every X.Y.z)');
    expect(world.rows).toEqual([]);
  });

  it('from "2.2" to "2.1.5" is INVALID_INPUT before any request', async () => {
    const world = makeWorld(MINORS);
    const error = await failure(search(world, { fromVersion: '2.2', toVersion: '2.1.5' }));
    expect(error.message).toBe('fromVersion must be <= toVersion.');
    expect(world.calls).toEqual([]);
  });
});

describe('fromDate / toDate (card decision R5)', () => {
  const dblock = (version: string, date: string): string => `**${version}**\n\n${date}\n\n- change in ${version}\n`;
  // 2.1.7 and 2.1.6 share October 22, so the inclusive edge sends both.
  const DATED = [
    ['2.2.1', 'October 27, 2026'],
    ['2.1.7', 'October 22, 2026'],
    ['2.1.6', 'October 22, 2026'],
    ['2.1.5', 'October 10, 2026'],
    ['2.0.5', 'September 30, 2026'],
    ['2.0.4', 'March 3, 2026'],
  ];
  const pageOf = (rows: string[][]): string => `# Claude Code changelog\n\n${rows.map(([v, d]) => dblock(v, d)).join('\n')}`;
  const DATED_PAGE = pageOf(DATED);

  it('fromDate and toDate send exactly the in-date versions to Jev, the shared date included on both edges', async () => {
    const world = makeWorld(DATED_PAGE);
    const out = await search(world, { fromDate: '2026-10-22', toDate: '2026-10-22' });
    expect(world.titles()).toEqual([title('2.1.6'), title('2.1.7')].sort());
    expect(out.split('\n')[0]).toBe('Searched versions 2.1.7 to 2.1.6 (2 of 6); dates 2026-10-22 to 2026-10-22.');
  });

  it('a date-only scope names the open end as earliest or latest', async () => {
    const world = makeWorld(DATED_PAGE);
    const out = await search(world, { toDate: '2026-10-10' });
    expect(world.titles()).toEqual([title('2.0.4'), title('2.0.5'), title('2.1.5')].sort());
    expect(out.split('\n')[0]).toBe('Searched versions 2.1.5 to 2.0.4 (3 of 6); dates earliest to 2026-10-10.');
    const from = await search(makeWorld(DATED_PAGE), { fromDate: '2026-10-22' });
    expect(from.split('\n')[0]).toBe('Searched versions 2.2.1 to 2.1.6 (3 of 6); dates 2026-10-22 to latest.');
  });

  it('a date bound replaces the default newest 50: all 60 versions in the dates are searched', async () => {
    const world = makeWorld(manyBlocksPage(60));
    const out = await search(world, { fromDate: '2026-10-01' });
    expect(world.rows).toHaveLength(60);
    expect(out.split('\n')[0]).toBe('Searched all 60 versions, 2.1.100 to 2.1.41; dates 2026-10-01 to latest.');
  });

  it('dates AND latest: the newest N versions inside the dates', async () => {
    const world = makeWorld(DATED_PAGE);
    const out = await search(world, { latest: 2, toDate: '2026-10-22' });
    expect(world.titles()).toEqual([title('2.1.6'), title('2.1.7')].sort());
    expect(out.split('\n')[0]).toBe('Searched versions 2.1.7 to 2.1.6 (latest 2 of 6); dates earliest to 2026-10-22.');
  });

  it('dates AND latest with fewer than N versions in the dates prints the real count', async () => {
    const world = makeWorld(DATED_PAGE);
    const out = await search(world, { latest: 5, fromDate: '2026-10-22' });
    expect(world.titles()).toEqual([title('2.1.6'), title('2.1.7'), title('2.2.1')].sort());
    expect(out.split('\n')[0]).toBe('Searched versions 2.2.1 to 2.1.6 (3 in the dates, latest 5 requested, of 6); dates 2026-10-22 to latest.');
  });

  it('dates AND a version range', async () => {
    const world = makeWorld(DATED_PAGE);
    const out = await search(world, { fromVersion: '2.1', toVersion: '2.1', toDate: '2026-10-22' });
    expect(world.titles()).toEqual([title('2.1.5'), title('2.1.6'), title('2.1.7')].sort());
    expect(out.split('\n')[0]).toBe('Searched versions 2.1.7 to 2.1.5 (3 of 6, fromVersion 2.1 to toVersion 2.1); dates earliest to 2026-10-22.');
    const narrow = makeWorld(DATED_PAGE);
    // A different query: jevScoreCache would otherwise answer the same rows without sending them.
    const narrowOut = await search(narrow, { fromVersion: '2.1', toVersion: '2.1', fromDate: '2026-10-22' }, undefined, 'narrow query');
    expect(narrow.titles()).toEqual([title('2.1.6'), title('2.1.7')].sort());
    expect(narrowOut.split('\n')[0]).toBe('Searched versions 2.1.7 to 2.1.6 (2 of 6, fromVersion 2.1 to toVersion 2.1); dates 2026-10-22 to latest.');
  });

  it('dates AND an exact version', async () => {
    const world = makeWorld(DATED_PAGE);
    const out = await search(world, { version: '2.1.7', fromDate: '2026-10-22' });
    expect(world.titles()).toEqual([title('2.1.7')]);
    expect(out.split('\n')[0]).toBe('Searched version 2.1.7; dates 2026-10-22 to latest.');
    const error = await failure(search(makeWorld(DATED_PAGE), { version: '2.1.5', fromDate: '2026-10-22' }));
    expect(error.type).toBe(ErrorType.NOT_FOUND);
  });

  it('dates AND allVersions', async () => {
    const world = makeWorld(DATED_PAGE);
    const out = await search(world, { allVersions: true, fromDate: '2026-10-01' });
    expect(world.rows).toHaveLength(4);
    expect(out.split('\n')[0]).toBe('Searched versions 2.2.1 to 2.1.5 (4 of 6); dates 2026-10-01 to latest.');
  });

  it('an empty result is NOT_FOUND naming the dates and the date span, with no Jev call', async () => {
    const world = makeWorld(DATED_PAGE);
    const error = await failure(search(world, { fromDate: '2027-01-01' }));
    expect(error.type).toBe(ErrorType.NOT_FOUND);
    expect(error.message).toContain('dates 2027-01-01 to latest');
    expect(error.message).toContain('March 3, 2026 (2.0.4)');
    expect(world.rows).toEqual([]);
  });

  it.each([['2026-13-01'], ['2026-02-30'], ['26-10-01']])('the date %j is INVALID_INPUT naming the argument before any request', async bad => {
    for (const name of ['fromDate', 'toDate']) {
      const world = makeWorld(DATED_PAGE);
      const error = await failure(search(world, { [name]: bad }));
      expect(error.type).toBe(ErrorType.INVALID_INPUT);
      expect(error.message).toContain(`${name} "${bad}"`);
      expect(world.calls).toEqual([]);
    }
  });

  it('fromDate after toDate is INVALID_INPUT before any request', async () => {
    const world = makeWorld(DATED_PAGE);
    const error = await failure(search(world, { fromDate: '2026-10-02', toDate: '2026-10-01' }));
    expect(error.message).toBe('fromDate must be <= toDate.');
    expect(world.calls).toEqual([]);
  });

  it('an unparseable date line fails a date-filtered search naming the version, and the same page searches without a filter', async () => {
    const odd = pageOf(DATED.map(([v, d]) => (v === '2.1.6' ? [v, 'Octobre 22, 2026'] : [v, d])));
    const world = makeWorld(odd);
    const error = await failure(search(world, { fromDate: '2026-10-01' }));
    expect(error.type).toBe(ErrorType.PARSE_ERROR);
    expect(error.message).toContain('Version 2.1.6');
    expect(world.rows).toEqual([]);
    const plain = makeWorld(odd);
    await search(plain);
    expect(plain.rows).toHaveLength(6);
  });

  it('the schema accepts fromDate and toDate as strings', () => {
    expect(searchClaudeCodeChangelogSchema.parse({ query: 'x', fromDate: '2026-10-01', toDate: '2026-10-27' })).toMatchObject({ fromDate: '2026-10-01', toDate: '2026-10-27' });
  });
});
