/**
 * TRDD-WVPL9C17 increment 3b: tag and category bullet filters of get_claude_code_changelog and search_claude_code_changelog.
 *
 * The page is synthetic (five blocks built to cover every shape the filters must handle: headings in both spellings,
 * bullets before any heading, a block with no headings, escaped and lower-case tags, a two-word tag, an unbracketed prefix).
 * The only seam is a Response-level fetchImpl routed by URL, with a recording fake Jev endpoint for the search; the real
 * fetch, strip, split, filter, window, score and assemble code runs.
 */

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { AppError, ErrorType } from '../../../src/types/error.js';
import { filterBlockBullets, readClaudeCodeChangelog, splitChangelog } from '../../../src/tools/cc-docs/cc-docs-changelog.js';
import { searchClaudeCodeChangelog } from '../../../src/tools/cc-docs/cc-docs-changelog-search.js';
import { getClaudeCodeChangelogSchema, searchClaudeCodeChangelogSchema } from '../../../src/schemas/cc-docs.schema.js';
import { jevScoreCache } from '../../../src/utils/cache.js';
import { CC_CHANGELOG_SEARCH_DEFAULT_LATEST, CC_DOCS_CHANGELOG_URL } from '../../../src/utils/constants.js';

const INDEX_FIXTURE = readFileSync(path.join(__dirname, '../../fixtures/cc-docs-index-llms-20261019.txt'), 'utf8');
const INDEX_URL = 'https://code.claude.com/docs/llms.txt';
const JEV_URL = 'https://openrouter.ai/api/v1/systemone';
const ENV = { DOCS_LIBRARIAN_JEV_PROVIDER: 'openrouter', OPENROUTER_API_KEY: 'test-key' }; // ubs:ignore -- fake test fixture, not a real secret
const INDEX_TEXT = `${INDEX_FIXTURE}\n## Changelog test\n\n- [Changelog](${CC_DOCS_CHANGELOG_URL}): release notes\n`;
const noSleep = (): Promise<void> => Promise.resolve();

// 2.1.20: headings in both spellings, a lower-case escaped tag, a continuation line, an unbracketed prefix, a two-word tag.
const A = String.raw`**2.1.20**

October 20, 2026

**Added**

* \[VSCode] Added vscode thing
* Added plain thing
* \[Claude Tag] Added claude tag thing
* \[Code Review] Added review thing

**Changed**

* VSCode: changed with prefix not a tag
* \[vscode] Changed lower case tag
  continuation of the changed bullet

**Improved**

* Improved untagged

**2 bug fixes**

* \[VSCode] Fixed vscode crash
* Fixed plain crash`;
// 2.1.19: the other two spellings.
const B = String.raw`**2.1.19**

October 19, 2026

**Fixed**

* \[SDK] Fixed sdk thing
* Fixed other

**3 improvements**

* \[VSCode] Improved vscode
* Improved plain`;
// 2.1.18: bullets before any heading, then one heading.
const C = String.raw`**2.1.18**

October 18, 2026

* \[VSCode] Early vscode bullet
* Early plain bullet

**Added**

* Added late thing`;
// 2.1.17: no heading at all.
const D = String.raw`**2.1.17**

October 17, 2026

* \[VSCode] Flat vscode
* Flat plain`;
// 2.1.16: headings, no tag.
const E = String.raw`**2.1.16**

October 16, 2026

**Added**

* Added bare`;
const PAGE = `# Claude Code changelog\n\nIntro text.\n\n${[A, B, C, D, E].join('\n\n')}\n`;

const blocks = splitChangelog(PAGE).blocks;
const [blockA, blockB, blockC, blockD, blockE] = blocks;
const textOf = (block: Parameters<typeof filterBlockBullets>[0], filters: Parameters<typeof filterBlockBullets>[1]): string | null => filterBlockBullets(block, filters)?.text ?? null;

describe('filterBlockBullets (pure)', () => {
  it('fixture sanity: five blocks, newest first', () => {
    expect(blocks.map(b => b.version)).toEqual(['2.1.20', '2.1.19', '2.1.18', '2.1.17', '2.1.16']);
  });

  it('no filter returns the block itself', () => {
    expect(filterBlockBullets(blockA, {})).toBe(blockA);
  });

  it('a tag keeps its bullets under their headings, matches the escaped form ignoring case, and drops the unbracketed prefix', () => {
    expect(textOf(blockA, { tags: ['VSCODE'] })).toBe(
      String.raw`**2.1.20**

October 20, 2026

**Added**

* \[VSCode] Added vscode thing

**Changed**

* \[vscode] Changed lower case tag
  continuation of the changed bullet

**2 bug fixes**

* \[VSCode] Fixed vscode crash`,
    );
  });

  it('a two-word tag is given whole and matches', () => {
    expect(textOf(blockA, { tags: ['claude tag'] })).toBe(String.raw`**2.1.20**

October 20, 2026

**Added**

* \[Claude Tag] Added claude tag thing`);
  });

  it('Code does not match [Code Review], and Code Review does', () => {
    expect(filterBlockBullets(blockA, { tags: ['Code'] })).toBeNull();
    expect(textOf(blockA, { tags: ['Code Review'] })).toBe(String.raw`**2.1.20**

October 20, 2026

**Added**

* \[Code Review] Added review thing`);
  });

  it('an unbracketed VSCode: prefix is not a tag, so a block with only that has no match', () => {
    const only = splitChangelog('**2.0.1**\n\nMarch 1, 2026\n\n**Changed**\n\n* VSCode: changed with prefix\n').blocks[0];
    expect(filterBlockBullets(only, { tags: ['VSCode'] })).toBeNull();
  });

  it('an unescaped bracket is accepted as a tag too', () => {
    const raw = splitChangelog('**2.0.1**\n\nMarch 1, 2026\n\n**Changed**\n\n* [VSCode] plain bracket\n* other\n').blocks[0];
    expect(textOf(raw, { tags: ['vscode'] })).toBe('**2.0.1**\n\nMarch 1, 2026\n\n**Changed**\n\n* [VSCode] plain bracket');
  });

  it('Fixed matches both **Fixed** and **N bug fixes**', () => {
    expect(textOf(blockA, { categories: ['Fixed'] })).toBe(String.raw`**2.1.20**

October 20, 2026

**2 bug fixes**

* \[VSCode] Fixed vscode crash
* Fixed plain crash`);
    expect(textOf(blockB, { categories: ['fixed'] })).toBe(String.raw`**2.1.19**

October 19, 2026

**Fixed**

* \[SDK] Fixed sdk thing
* Fixed other`);
  });

  it('Improved matches both **Improved** and **N improvements**', () => {
    expect(textOf(blockA, { categories: ['Improved'] })).toBe('**2.1.20**\n\nOctober 20, 2026\n\n**Improved**\n\n* Improved untagged');
    expect(textOf(blockB, { categories: ['IMPROVED'] })).toBe(String.raw`**2.1.19**

October 19, 2026

**3 improvements**

* \[VSCode] Improved vscode
* Improved plain`);
  });

  it('two categories keep both sections in page order', () => {
    expect(textOf(blockB, { categories: ['Improved', 'Fixed'] })).toBe(B);
  });

  it('tags AND categories: a bullet must match both, and headings without a kept bullet are removed', () => {
    expect(textOf(blockA, { tags: ['VSCode'], categories: ['Fixed'] })).toBe(String.raw`**2.1.20**

October 20, 2026

**2 bug fixes**

* \[VSCode] Fixed vscode crash`);
    expect(filterBlockBullets(blockA, { tags: ['SDK'], categories: ['Fixed'] })).toBeNull();
  });

  it('bullets before any heading: dropped by a category filter, kept by a tag-only filter with no heading invented', () => {
    expect(textOf(blockC, { tags: ['VSCode'] })).toBe(String.raw`**2.1.18**

October 18, 2026

* \[VSCode] Early vscode bullet`);
    expect(textOf(blockC, { categories: ['Added'] })).toBe('**2.1.18**\n\nOctober 18, 2026\n\n**Added**\n\n* Added late thing');
    expect(filterBlockBullets(blockC, { tags: ['VSCode'], categories: ['Added'] })).toBeNull();
  });

  it('a block with no headings drops under any category filter and is kept by a tag filter', () => {
    for (const category of ['Added', 'Changed', 'Improved', 'Fixed']) {
      expect(filterBlockBullets(blockD, { categories: [category] })).toBeNull();
    }
    expect(textOf(blockD, { tags: ['VSCode'] })).toBe(String.raw`**2.1.17**

October 17, 2026

* \[VSCode] Flat vscode`);
  });

  it('a block left with no bullet is null, and the kept block keeps its version, dateLine and numbers', () => {
    expect(filterBlockBullets(blockE, { tags: ['VSCode'] })).toBeNull();
    const kept = filterBlockBullets(blockB, { tags: ['SDK'] });
    expect(kept).toMatchObject({ version: '2.1.19', major: 2, minor: 1, patch: 19, dateLine: 'October 19, 2026' });
  });

  it('an indented bold-only line is a continuation of the bullet above, not a category heading', () => {
    const block = splitChangelog('**2.1.9**\n\nOctober 9, 2026\n\n**Added**\n\n* \\[VSCode] first\n  **Note**\n  more of first\n\n**Fixed**\n\n* \\[VSCode] fixed one\n').blocks[0];
    const added = textOf(block, { categories: ['Added'] });
    expect(added).toContain('  **Note**\n  more of first');
    expect(added).not.toContain('fixed one');
    expect(textOf(block, { categories: ['Fixed'] })).not.toContain('first');
    expect(textOf(block, { tags: ['VSCode'] })).toContain('**Added**\n\n* \\[VSCode] first\n  **Note**\n  more of first\n\n**Fixed**\n\n* \\[VSCode] fixed one');
  });
});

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

interface SentRow {
  title: string;
  evidence?: string;
}

/** The recording world: every request is logged and the Jev rows are kept so a test can assert the EXACT text sent. */
function makeWorld(page: string = PAGE) {
  const calls: string[] = [];
  const rows: SentRow[] = [];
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
      const body = JSON.parse(init.body as string) as { state: { rows: Array<SentRow & { id: string }> } };
      const answers: Record<string, unknown> = {};
      for (const row of body.state.rows) {
        rows.push(row);
        answers[`${row.id}.match`] = { type: 'noul', noul: 0.9 };
      }
      return Promise.resolve(new Response(JSON.stringify({ answers, usage: { input_tokens: 10 }, cost: 0.0001 }), { status: 200 }));
    }
    return Promise.resolve({ ...makeResponse(url, ''), ok: false, status: 404 } as unknown as Response);
  }) as unknown as typeof fetch;
  return { fetchImpl, calls, rows, titles: () => rows.map(r => r.title).sort(), evidence: () => rows.map(r => r.evidence ?? '').join('\n') };
}

type World = ReturnType<typeof makeWorld>;

const read = (request: Parameters<typeof readClaudeCodeChangelog>[0], world: World = makeWorld(), charLimit?: number): Promise<string> =>
  readClaudeCodeChangelog(request, { fetchImpl: world.fetchImpl, charLimit });
const search = (world: World, request: Parameters<typeof searchClaudeCodeChangelog>[1], query = 'effort'): Promise<string> =>
  searchClaudeCodeChangelog(query, request, { env: ENV, fetchImpl: world.fetchImpl, sleep: noSleep });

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

const title = (version: string): string => `Claude Code changelog > ${version} (window 1/1)`;
/** A page of N tiny blocks 2.1.100 downwards; every fifth one (the newest first) carries a [VSCode] bullet. */
const manyBlocksPage = (n: number): string =>
  `# Claude Code changelog\n\n${Array.from({ length: n }, (_, i) => `**2.1.${100 - i}**\n\nOctober 1, 2026\n\n* ${i % 5 === 0 ? '\\[VSCode] ' : ''}change in 2.1.${100 - i}\n* other change in 2.1.${100 - i}\n`).join('\n')}`;
/** A page of N blocks that each carry one long [VSCode] bullet under **Added**, so a size limit can be injected. */
const bigPage = (n: number): string =>
  `# Claude Code changelog\n\n${Array.from({ length: n }, (_, i) => `**2.1.${100 - i}**\n\nOctober 1, 2026\n\n**Added**\n\n* \\[VSCode] ${'y'.repeat(400)} change\n* other change\n`).join('\n')}`;

beforeEach(() => {
  jevScoreCache.clear();
});

describe('get_claude_code_changelog with tags and categories', () => {
  it('the header names the filters, a count line says how many versions matched, and only kept bullets are returned', async () => {
    const out = await read({ latest: 5, tags: ['VSCode'] });
    const lines = out.split('\n');
    expect(lines[0]).toBe('Claude Code changelog: versions 2.1.20 to 2.1.17, 4 of 5 versions on the page (newest 2.1.20); tags VSCode.');
    expect(lines[1]).toBe('4 of 5 versions in scope had matching bullets.');
    expect(out).toContain('* \\[VSCode] Flat vscode');
    expect(out).not.toContain('Flat plain');
    expect(out).not.toContain('Added bare');
  });

  it('categories: the no-heading line says plainly which versions can never match', async () => {
    const out = await read({ latest: 5, categories: ['Fixed'] });
    expect(out.split('\n').slice(0, 3)).toEqual([
      'Claude Code changelog: versions 2.1.20 to 2.1.19, 2 of 5 versions on the page (newest 2.1.20); categories Fixed.',
      '2 of 5 versions in scope had matching bullets.',
      '1 version in scope (2.1.17) has no category headings and is excluded by any category filter; search it without categories.',
    ]);
  });

  it('several versions without headings are counted with their newest and oldest, not as a span', async () => {
    const flat = (v: string): string => `**${v}**\n\nOctober 1, 2026\n\n* a change\n`;
    const headed = '**2.1.3**\n\nOctober 1, 2026\n\n**Added**\n\n* new thing\n';
    const page = `# Claude Code changelog\n\n${[headed, flat('2.1.2'), flat('2.1.1')].join('\n')}`;
    const out = await read({ latest: 3, categories: ['Added'] }, makeWorld(page));
    expect(out.split('\n')[2]).toBe('2 versions in scope have no category headings (newest 2.1.2, oldest 2.1.1) and are excluded by any category filter; search them without categories.');
  });

  it('versions without headings that are not contiguous (a headed one in between and the oldest headed) do not read as a run', async () => {
    const flat = (v: string): string => `**${v}**\n\nOctober 1, 2026\n\n* a change\n`;
    const headed = (v: string): string => `**${v}**\n\nOctober 1, 2026\n\n**Added**\n\n* new thing\n`;
    const page = `# Claude Code changelog\n\n${[flat('2.1.4'), headed('2.1.3'), flat('2.1.2'), headed('2.1.1')].join('\n')}`;
    const out = await read({ latest: 4, categories: ['Added'] }, makeWorld(page));
    expect(out.split('\n')[2]).toBe('2 versions in scope have no category headings (newest 2.1.4, oldest 2.1.2) and are excluded by any category filter; search them without categories.');
    expect(out).not.toContain(' to 2.1.2)');
  });

  it('tags or categories without a mode or date: the error says they only filter inside a scope', async () => {
    const world = makeWorld();
    for (const request of [{ tags: ['VSCode'] }, { categories: ['Fixed'] }]) {
      const error = await failure(read(request, world));
      expect(error.type).toBe(ErrorType.INVALID_INPUT);
      expect(error.message).toBe('No mode given: tags and categories only filter bullets inside a scope; also pass latest, version, fromVersion/toVersion, or fromDate/toDate.');
    }
    const plain = await failure(read({}, world));
    expect(plain.message).toBe('No mode given: pass latest, version, fromVersion/toVersion, or fromDate/toDate.');
    expect(world.calls).toEqual([]);
  });

  it('latest N is cut BEFORE the bullet filters (card R8): fewer than N versions come back', async () => {
    const out = await read({ latest: 10, tags: ['VSCode'] }, makeWorld(manyBlocksPage(60)));
    const lines = out.split('\n');
    expect(lines[0]).toBe('Claude Code changelog: versions 2.1.100 to 2.1.95, 2 of 60 versions on the page (newest 2.1.100); tags VSCode.');
    expect(lines[1]).toBe('2 of 10 versions in scope had matching bullets.');
  });

  it('nothing left is NOT_FOUND naming the filters and listing the tags present, so a typo gets a hint', async () => {
    const error = await failure(read({ latest: 5, tags: ['VSCod'] }));
    expect(error.type).toBe(ErrorType.NOT_FOUND);
    expect(error.message).toContain('matches tags VSCod.');
    expect(error.message).toContain('Tags present in those versions: VSCode (6), Claude Tag (1), Code Review (1), SDK (1).');
  });

  it('NOT_FOUND on tags AND categories names both filters', async () => {
    const error = await failure(read({ latest: 2, tags: ['SDK'], categories: ['Added'] }));
    expect(error.type).toBe(ErrorType.NOT_FOUND);
    expect(error.message).toContain('matches tags SDK; categories Added.');
  });

  it('an unknown category is INVALID_INPUT before any fetch and lists the four', async () => {
    const world = makeWorld();
    const error = await failure(read({ latest: 2, categories: ['Removed'] }, world));
    expect(error.type).toBe(ErrorType.INVALID_INPUT);
    expect(error.message).toContain('Added, Changed, Improved, Fixed');
    expect(world.calls).toEqual([]);
  });

  it('the not-shown line under an injected limit carries dates, tags and categories in its suggested call', async () => {
    const request = { latest: 12, tags: ['VSCode', 'SDK'], categories: ['Added'], fromDate: '2026-10-01' };
    const full = await read(request, makeWorld(bigPage(12)));
    expect(full).not.toContain('Not shown');
    const out = await read(request, makeWorld(bigPage(12)), full.length - 1);
    expect(out.length).toBeLessThanOrEqual(full.length - 1);
    const last = out.split('\n').pop() ?? '';
    expect(last).toMatch(/^Not shown \(size limit\): \d+ versions, /);
    expect(last).toContain('"fromDate": "2026-10-01", "tags": ["VSCode","SDK"], "categories": ["Added"]}.');
  });

  it('the registered schemas keep both arrays and reject an empty list, a blank entry and more than 20', () => {
    expect(getClaudeCodeChangelogSchema.parse({ latest: 1, tags: ['VSCode'], categories: ['Fixed'] })).toMatchObject({ tags: ['VSCode'], categories: ['Fixed'] });
    expect(() => getClaudeCodeChangelogSchema.parse({ latest: 1, tags: [] })).toThrow();
    expect(() => getClaudeCodeChangelogSchema.parse({ latest: 1, categories: [''] })).toThrow();
    expect(() => getClaudeCodeChangelogSchema.parse({ latest: 1, tags: Array.from({ length: 21 }, (_, i) => `t${i}`) })).toThrow();
    expect(searchClaudeCodeChangelogSchema.parse({ query: 'x', tags: ['SDK'] }).tags).toEqual(['SDK']);
    // TRDD-JCCVRHSP: increment 2 added source/badges/page to the get tool; increment 3 step (b) adds source/badges (never page: paging is read-side only) to the search tool.
    expect(getClaudeCodeChangelogSchema.parse({ latest: 1, tags: ['VSCode'] }).source).toBe('official');
    expect(searchClaudeCodeChangelogSchema.parse({ query: 'x' }).source).toBe('official');
    expect(searchClaudeCodeChangelogSchema.parse({ query: 'x' })).not.toHaveProperty('page');
  });
});

describe('search_claude_code_changelog with tags and categories', () => {
  it('categories Fixed: Jev rows come only from versions with a Fixed bullet and carry no dropped bullet text', async () => {
    const world = makeWorld();
    const out = await search(world, { categories: ['Fixed'] });
    expect(world.titles()).toEqual([title('2.1.19'), title('2.1.20')]);
    const sent = world.evidence();
    expect(sent).toContain('Fixed plain crash');
    expect(sent).toContain('Fixed sdk thing');
    for (const dropped of ['Added vscode thing', 'Improved untagged', 'Changed lower case tag', 'Early plain bullet', 'Flat vscode', 'Added bare', 'Improved plain']) {
      expect(sent).not.toContain(dropped);
      expect(out).not.toContain(dropped);
    }
    expect(out.split('\n').slice(0, 3)).toEqual([
      'Searched all 5 versions, 2.1.20 to 2.1.16; categories Fixed.',
      '2 of 5 versions in scope had matching bullets.',
      '1 version in scope (2.1.17) has no category headings and is excluded by any category filter; search it without categories.',
    ]);
    expect(out).toContain('Versions searched: 2.');
  });

  it('tags: only the kept bullets reach Jev and the answer, headings without a kept bullet are gone', async () => {
    const world = makeWorld();
    const out = await search(world, { tags: ['sdk'] });
    expect(world.titles()).toEqual([title('2.1.19')]);
    expect(world.evidence()).toContain('Fixed sdk thing');
    expect(world.evidence()).not.toContain('Fixed other');
    expect(world.evidence()).not.toContain('3 improvements');
    expect(out.split('\n')[0]).toBe('Searched all 5 versions, 2.1.20 to 2.1.16; tags sdk.');
    expect(out.split('\n')[1]).toBe('1 of 5 versions in scope had matching bullets.');
  });

  it('the default newest 50 is cut first (card R8): the scope sentence says so, the count line says how many of the 50 matched', async () => {
    const world = makeWorld(manyBlocksPage(60));
    const out = await search(world, { tags: ['VSCode'] });
    const lines = out.split('\n');
    expect(lines[0]).toBe(`Searched versions 2.1.100 to 2.1.51 (latest ${CC_CHANGELOG_SEARCH_DEFAULT_LATEST} of 60); tags VSCode; pass allVersions: true or a range to search older versions.`);
    expect(lines[1]).toBe(`10 of ${CC_CHANGELOG_SEARCH_DEFAULT_LATEST} versions in scope had matching bullets.`);
    const expected = Array.from({ length: 10 }, (_, i) => title(`2.1.${100 - i * 5}`)).sort();
    expect(world.titles()).toEqual(expected);
    expect(world.evidence()).not.toContain('other change');
  });

  it('dates and filters share the scope sentence, dates first', async () => {
    const out = await search(makeWorld(), { fromDate: '2026-10-18', tags: ['VSCode'], categories: ['Added'] });
    expect(out.split('\n')[0]).toBe('Searched versions 2.1.20 to 2.1.18 (3 of 5); dates 2026-10-18 to latest; tags VSCode; categories Added.');
  });

  it('an unknown category is INVALID_INPUT before any fetch and any Jev call', async () => {
    const world = makeWorld();
    const error = await failure(search(world, { categories: ['Removed'] }));
    expect(error.type).toBe(ErrorType.INVALID_INPUT);
    expect(error.message).toContain('Added, Changed, Improved, Fixed');
    expect(world.calls).toEqual([]);
  });

  it('nothing left is NOT_FOUND with the tags present, before any Jev call', async () => {
    const world = makeWorld();
    const error = await failure(search(world, { tags: ['VSCod'] }));
    expect(error.type).toBe(ErrorType.NOT_FOUND);
    expect(error.message).toContain('Tags present in those versions: VSCode (6)');
    expect(world.rows).toEqual([]);
    expect(world.calls.some(url => url.startsWith(JEV_URL))).toBe(false);
  });

  it('under bullet filters the listing line carries the filters in its follow-up call; without filters it is unchanged', async () => {
    const filtered = await searchClaudeCodeChangelog('effort', { latest: 3, tags: ['VSCode'], categories: ['Added'] }, { env: ENV, fetchImpl: makeWorld(bigPage(3)).fetchImpl, sleep: noSleep, charLimit: 1000 });
    expect(filtered).toContain('get_claude_code_changelog {"version": "2.1.100", "tags": ["VSCode"], "categories": ["Added"]}');
    expect(filtered).not.toContain('get_claude_code_changelog {"version": "2.1.100"}');
    jevScoreCache.clear();
    const plain = await searchClaudeCodeChangelog('effort', { latest: 3 }, { env: ENV, fetchImpl: makeWorld(bigPage(3)).fetchImpl, sleep: noSleep, charLimit: 1000 });
    expect(plain).toContain('get_claude_code_changelog {"version": "2.1.100"}');
  });

  it('a partly shown version under filters says "filtered version" with the filtered length; without filters it says "whole version"', async () => {
    const page = `# Claude Code changelog\n\n**2.1.100**\n\nOctober 1, 2026\n\n**Added**\n\n${Array.from({ length: 120 }, (_, i) => `* \\[VSCode] bullet ${i} ${'z'.repeat(300)}`).join('\n')}\n`;
    const run = (request: Parameters<typeof searchClaudeCodeChangelog>[1]): Promise<string> =>
      searchClaudeCodeChangelog('effort', request, { env: ENV, fetchImpl: makeWorld(page).fetchImpl, sleep: noSleep, charLimit: 20000 });
    const filtered = await run({ latest: 1, tags: ['VSCode'] });
    expect(filtered).toMatch(/\[partly shown: windows [\d, ]+ of \d+; the filtered version is [\d,]+ characters, listed below\]/);
    expect(filtered).not.toContain('the whole version is');
    jevScoreCache.clear();
    const plain = await run({ latest: 1 });
    expect(plain).toMatch(/\[partly shown: windows [\d, ]+ of \d+; the whole version is [\d,]+ characters, listed below\]/);
    expect(plain).not.toContain('the filtered version is');
  });
});
