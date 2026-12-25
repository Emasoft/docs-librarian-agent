/**
 * TRDD-WVPL9C17 increment 1 — get_claude_code_changelog (deterministic changelog reader).
 *
 * The fixture tests/fixtures/cc-docs-changelog-sample.md is the stripped intro plus four consecutive real blocks
 * (2.1.309 to 2.1.306) of the live page. The only seam is a Response-level fetchImpl routed by URL; the real
 * fetch, strip, split and render code runs.
 */

// French month name used as a deliberate non-English date test input; kept out of the global dictionary.
// cspell:ignore Octobre
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { AppError, ErrorType } from '../../../src/types/error.js';
import { readClaudeCodeDoc } from '../../../src/tools/cc-docs/cc-docs-direct-read.js';
import { readClaudeCodeChangelog, splitChangelog } from '../../../src/tools/cc-docs/cc-docs-changelog.js';
import { ccDocsChangelogPointer } from '../../../src/tools/cc-docs/cc-docs-assemble.js';
import { getClaudeCodeChangelogSchema } from '../../../src/schemas/cc-docs.schema.js';
import { CC_DOCS_CHANGELOG_URL } from '../../../src/utils/constants.js';

const INDEX_FIXTURE = readFileSync(path.join(__dirname, '../../fixtures/cc-docs-index-llms-20261019.txt'), 'utf8');
const CHANGELOG = readFileSync(path.join(__dirname, '../../fixtures/cc-docs-changelog-sample.md'), 'utf8');
const INDEX_URL = 'https://code.claude.com/docs/llms.txt';
const INDEX_TEXT = `${INDEX_FIXTURE}\n## Changelog test\n\n- [Changelog](${CC_DOCS_CHANGELOG_URL}): release notes\n`;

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

function makeFetch(changelog: string = CHANGELOG): { fetchImpl: typeof fetch; calls: string[] } {
  const calls: string[] = [];
  const fetchImpl = ((input: string) => {
    const url = String(input);
    calls.push(url);
    if (url.startsWith(INDEX_URL)) {
      return Promise.resolve(makeResponse(url, INDEX_TEXT));
    }
    if (url.startsWith(CC_DOCS_CHANGELOG_URL)) {
      return Promise.resolve(makeResponse(url, changelog));
    }
    return Promise.resolve({ ...makeResponse(url, ''), ok: false, status: 404 } as unknown as Response);
  }) as unknown as typeof fetch;
  return { fetchImpl, calls };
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

const block = (version: string, extra = ''): string => `**${version}**\n\nOctober 1, 2026\n\n- change in ${version}${extra}\n`;

describe('splitChangelog', () => {
  it('splits the real fixture into four blocks with version, date line, first and last line', () => {
    const { intro, blocks } = splitChangelog(CHANGELOG);
    expect(intro.startsWith('# Claude Code changelog')).toBe(true);
    expect(blocks.map(b => b.version)).toEqual(['2.1.309', '2.1.308', '2.1.307', '2.1.306']);
    expect(blocks.map(b => b.dateLine)).toEqual(blocks.map(b => b.text.split('\n').slice(1).find(l => l.trim() !== '')));
    expect(blocks[0].dateLine).toBe('October 22, 2026');
    for (const b of blocks) {
      const lines = b.text.split('\n');
      expect(lines[0]).toBe(`**${b.version}**`);
      expect(lines[lines.length - 1].trim()).not.toBe('');
    }
    // The text of the blocks and the intro cover the page with nothing lost.
    expect(intro + blocks.map(b => b.text).join('\n\n')).toBe(CHANGELOG.trimEnd());
  });

  it('does not start a block at an in-block bold line such as **N bug fixes**', () => {
    const { blocks } = splitChangelog(CHANGELOG);
    const withCounts = blocks.find(b => /\*\*\d+ (bug fixes|improvements)\*\*/.test(b.text));
    expect(withCounts).toBeDefined();
    expect(blocks).toHaveLength(4);
  });

  it('fails on a page with zero version blocks', () => {
    expect(() => splitChangelog('# Claude Code changelog\n\nNothing here.\n')).toThrow(/no version blocks/);
  });

  it('fails on a duplicate version', () => {
    expect(() => splitChangelog(`${block('2.1.5')}\n${block('2.1.4')}\n${block('2.1.4')}`)).toThrow(/2\.1\.4 more than once/);
  });

  it('fails on an ascending pair and names both versions', () => {
    expect(() => splitChangelog(`${block('2.1.4')}\n${block('2.1.5')}`)).toThrow(/2\.1\.4 is followed by 2\.1\.5/);
  });

  it('fails on a version line with trailing spaces and names that line (never glues it onto the previous block)', () => {
    const page = `${block('2.1.5')}\n**2.1.4**  \n\nOctober 1, 2026\n\n- change in 2.1.4\n`;
    const run = () => splitChangelog(page);
    expect(run).toThrow(AppError);
    expect(run).toThrow(/"\*\*2\.1\.4\*\*".*version line format changed/);
  });

  it('a CRLF version line inside otherwise LF text is still split as its own block (JS multiline $ matches before CR), never merged', () => {
    const page = `${block('2.1.5')}\n**2.1.4**\r\n\nOctober 1, 2026\n\n- change in 2.1.4\n`;
    expect(splitChangelog(page).blocks.map(b => b.version)).toEqual(['2.1.5', '2.1.4']);
  });
  it('treats a version line inside a code fence as content, not a block start (TRDD-7A2WHAHV)', () => {
    const page = `${block('2.1.5', '\n\n```\n**9.9.9**\n```\n')}\n${block('2.1.4')}`;
    const { blocks } = splitChangelog(page);
    expect(blocks.map(b => b.version)).toEqual(['2.1.5', '2.1.4']);
    expect(blocks[0].text).toContain('**9.9.9**');
    const tilde = splitChangelog(`${block('2.1.5', '\n\n~~~\n**2.2.0-beta.1**\n~~~\n')}`);
    expect(tilde.blocks).toHaveLength(1);
  });

  it('fails on a pre-release version line and names its line number (TRDD-7A2WHAHV)', () => {
    const page = `${block('2.1.5')}\n**2.2.0-beta.1**\n\nOctober 1, 2026\n\n- beta\n`;
    expect(() => splitChangelog(page)).toThrow(AppError);
    expect(() => splitChangelog(page)).toThrow(/at line 7: "\*\*2\.2\.0-beta\.1\*\*"/);
    try {
      splitChangelog(page);
    } catch (error) {
      expect((error as AppError).type).toBe(ErrorType.PARSE_ERROR);
      expect((error as AppError).suggestions?.join(' ')).toContain('get_claude_code_doc_content');
    }
  });

  it('fails on a 4-part version line (TRDD-7A2WHAHV)', () => {
    const run = () => splitChangelog(`${block('2.1.5')}\n**2.1.3.1**\n\nOctober 1, 2026\n\n- patch\n`);
    expect(run).toThrow(AppError);
    expect(run).toThrow(/"\*\*2\.1\.3\.1\*\*"/);
  });

  it('a CRLF page parses and its block text carries no carriage return (TRDD-7A2WHAHV)', () => {
    const page = `${block('2.1.5')}\n${block('2.1.4')}`.replace(/\n/g, '\r\n');
    const { blocks, intro } = splitChangelog(page);
    expect(blocks.map(b => b.version)).toEqual(['2.1.5', '2.1.4']);
    expect(blocks.every(b => !b.text.includes('\r') && !b.dateLine.includes('\r'))).toBe(true);
    expect(intro).not.toContain('\r');
  });

  it('an unclosed code fence throws and names the line it opened on (TRDD-7A2WHAHV)', () => {
    const page = `${block('2.1.5')}\n${block('2.1.4', '\n\n```\n**9.9.9**\n')}\n${block('2.1.3')}`;
    const run = () => splitChangelog(page);
    expect(run).toThrow(AppError);
    expect(run).toThrow(/code fence opened at line 13 is never closed/);
  });

  it('an inline "```foo``` text" line is not a fence, so a following version line still starts a block (TRDD-7A2WHAHV)', () => {
    const page = `${block('2.1.5', '\n\n```foo``` text\n')}\n${block('2.1.4')}`;
    expect(splitChangelog(page).blocks.map(b => b.version)).toEqual(['2.1.5', '2.1.4']);
  });

  it('a backtick fence is not closed by a tilde fence (TRDD-7A2WHAHV)', () => {
    const page = `${block('2.1.5', '\n\n```\n~~~\n**9.9.9**\n```\n')}\n${block('2.1.4')}`;
    const { blocks } = splitChangelog(page);
    expect(blocks.map(b => b.version)).toEqual(['2.1.5', '2.1.4']);
    expect(blocks[0].text).toContain('**9.9.9**');
  });

  it('in-block bold lines that merely start with a number or are category labels do not throw (TRDD-7A2WHAHV)', () => {
    const page = `${block('2.1.5', '\n\n**1.5x faster startup**\n\n**16 improvements**\n\n**Added**\n')}\n${block('2.1.4')}`;
    expect(splitChangelog(page).blocks.map(b => b.version)).toEqual(['2.1.5', '2.1.4']);
  });

  it.each(['**v2.2.0**', '**2.2**', '**2.2.0 (beta)**', '**2.1.3.1**', '**2.2.0-beta.1**'])('a version-shaped line %s throws (TRDD-7A2WHAHV)', line => {
    const run = () => splitChangelog(`${block('2.1.5')}\n${line}\n\nOctober 1, 2026\n\n- x\n`);
    expect(run).toThrow(AppError);
    expect(run).toThrow(/version line format changed/);
  });

  it('a version rendered as a heading throws instead of being glued onto the previous block (TRDD-7A2WHAHV)', () => {
    const run = () => splitChangelog(`${block('2.1.5')}\n## 2.1.4\n\nOctober 1, 2026\n\n- x\n`);
    expect(run).toThrow(/version line format changed/);
  });

  it('parses the recorded live changelog page (2026-11-01) with no error and at least 434 blocks (TRDD-7A2WHAHV)', () => {
    const live = readFileSync(path.join(__dirname, '../../fixtures/cc-docs/changelog-20261101.md'), 'utf8');
    const { blocks } = splitChangelog(live);
    expect(blocks.length).toBeGreaterThanOrEqual(434);
  });
  it('a longer backtick fence is not closed by a shorter one inside it (TRDD-7A2WHAHV)', () => {
    const page = `${block('2.1.5', '\n\n````\n```\n**9.9.9**\n````\n')}\n${block('2.1.4')}`;
    expect(splitChangelog(page).blocks.map(b => b.version)).toEqual(['2.1.5', '2.1.4']);
  });
});

describe('readClaudeCodeChangelog selection', () => {
  const read = (request: Parameters<typeof readClaudeCodeChangelog>[0], opts: { charLimit?: number } = {}) =>
    readClaudeCodeChangelog(request, { fetchImpl: makeFetch().fetchImpl, ...opts });

  it('latest 2 returns the two newest blocks verbatim, newest first, with the header', async () => {
    const out = await read({ latest: 2 });
    const { blocks } = splitChangelog(CHANGELOG);
    expect(out).toBe(
      `Claude Code changelog: versions 2.1.309 to 2.1.308, 2 of 4 versions on the page (newest 2.1.309).\n\n${blocks[0].text}\n\n${blocks[1].text}`,
    );
  });

  it('an exact version returns only that block', async () => {
    const out = await read({ version: '2.1.307' });
    expect(out).toContain('**2.1.307**');
    expect(out).not.toContain('**2.1.308**');
    expect(out).not.toContain('**2.1.306**');
    expect(out.split('\n')[0]).toBe('Claude Code changelog: versions 2.1.307 to 2.1.307, 1 of 4 versions on the page (newest 2.1.309).');
  });

  it('a range includes both bounds', async () => {
    const out = await read({ fromVersion: '2.1.307', toVersion: '2.1.308' });
    expect(out).toContain('**2.1.308**');
    expect(out).toContain('**2.1.307**');
    expect(out).not.toContain('**2.1.309**');
    expect(out).not.toContain('**2.1.306**');
  });

  it('a range with only fromVersion runs to the newest; with only toVersion it starts at the oldest', async () => {
    const fromOnly = await read({ fromVersion: '2.1.308' });
    expect(fromOnly.split('\n')[0]).toContain('versions 2.1.309 to 2.1.308');
    const toOnly = await read({ toVersion: '2.1.307' });
    expect(toOnly.split('\n')[0]).toContain('versions 2.1.307 to 2.1.306');
  });

  it('an unknown version is NOT_FOUND and the message states the newest and oldest versions', async () => {
    const error = await failure(read({ version: '9.9.9' }));
    expect(error.type).toBe(ErrorType.NOT_FOUND);
    expect(error.message).toContain('2.1.309 (newest)');
    expect(error.message).toContain('2.1.306 (oldest)');
  });

  it('a range matching no version is NOT_FOUND with the page span', async () => {
    const error = await failure(read({ fromVersion: '3.0.0', toVersion: '3.1.0' }));
    expect(error.type).toBe(ErrorType.NOT_FOUND);
    expect(error.message).toContain('2.1.309 (newest)');
  });

  it('fromVersion greater than toVersion is INVALID_INPUT', async () => {
    const error = await failure(read({ fromVersion: '2.1.308', toVersion: '2.1.307' }));
    expect(error.type).toBe(ErrorType.INVALID_INPUT);
    expect(error.message).toBe('fromVersion must be <= toVersion.');
  });

  it('no mode and two modes are INVALID_INPUT, and nothing is fetched', async () => {
    const { fetchImpl, calls } = makeFetch();
    const none = await failure(readClaudeCodeChangelog({}, { fetchImpl }));
    expect(none.type).toBe(ErrorType.INVALID_INPUT);
    const two = await failure(readClaudeCodeChangelog({ latest: 1, version: '2.1.309' }, { fetchImpl }));
    expect(two.type).toBe(ErrorType.INVALID_INPUT);
    const mixed = await failure(readClaudeCodeChangelog({ version: '2.1.309', fromVersion: '2.1.306' }, { fetchImpl }));
    expect(mixed.type).toBe(ErrorType.INVALID_INPUT);
    expect(calls).toHaveLength(0);
  });

  it.each([['2'], ['v2.1.3'], ['2.1.3-beta'], ['']])('the version string %j is INVALID_INPUT with the X.Y.Z hint', async bad => {
    const error = await failure(read({ version: bad }));
    expect(error.type).toBe(ErrorType.INVALID_INPUT);
    expect(error.message).toContain('use an exact X.Y.Z version, e.g. 2.1.311');
  });

  it('latest 0 and 21 are rejected by the schema (never clamped)', () => {
    expect(() => getClaudeCodeChangelogSchema.parse({ latest: 0 })).toThrow();
    expect(() => getClaudeCodeChangelogSchema.parse({ latest: 21 })).toThrow();
    // The source default rides on every parsed request: the official path must keep working with it present (TRDD-JCCVRHSP).
    expect(getClaudeCodeChangelogSchema.parse({ latest: 20 })).toMatchObject({ latest: 20, source: 'official' });
  });

  it('latest above the cap is INVALID_INPUT in the module too', async () => {
    const error = await failure(read({ latest: 21 }));
    expect(error.type).toBe(ErrorType.INVALID_INPUT);
  });
});

describe('readClaudeCodeChangelog size budget', () => {
  it('with a limit that fits exactly N-1 of N blocks it returns N-1 blocks and the not-shown line, within the limit', async () => {
    const { blocks } = splitChangelog(CHANGELOG);
    const full = await readClaudeCodeChangelog({ latest: 4 }, { fetchImpl: makeFetch().fetchImpl });
    expect(full).not.toContain('Not shown');
    // The limit is the exact length of the 3-block rendering including its not-shown line.
    const three = await readClaudeCodeChangelog({ latest: 4 }, { fetchImpl: makeFetch().fetchImpl, charLimit: full.length - 1 });
    expect(three.length).toBeLessThanOrEqual(full.length - 1);
    const lines = three.split('\n');
    expect(lines[lines.length - 1]).toBe(
      'Not shown (size limit): 1 versions, 2.1.306 to 2.1.306. Read them with get_claude_code_changelog {"fromVersion": "2.1.306", "toVersion": "2.1.306"}.',
    );
    expect(three).toContain(blocks[2].text);
    expect(three).not.toContain(blocks[3].text);
    expect(three.split('\n')[0]).toContain('versions 2.1.309 to 2.1.307, 3 of 4');
  });

  it('a limit that fits only the first block leaves the rest in the not-shown range', async () => {
    const { blocks } = splitChangelog(CHANGELOG);
    const header = 'Claude Code changelog: versions 2.1.309 to 2.1.309, 1 of 4 versions on the page (newest 2.1.309).';
    const notShown =
      'Not shown (size limit): 3 versions, 2.1.308 to 2.1.306. Read them with get_claude_code_changelog {"fromVersion": "2.1.306", "toVersion": "2.1.308"}.';
    const limit = header.length + 2 + blocks[0].text.length + 2 + notShown.length;
    const out = await readClaudeCodeChangelog({ latest: 4 }, { fetchImpl: makeFetch().fetchImpl, charLimit: limit });
    expect(out).toBe(`${header}\n\n${blocks[0].text}\n\n${notShown}`);
    expect(out.length).toBeLessThanOrEqual(limit);
  });

  it('fails when even the first block does not fit, and never truncates it', async () => {
    const error = await failure(readClaudeCodeChangelog({ latest: 1 }, { fetchImpl: makeFetch().fetchImpl, charLimit: 100 }));
    expect(error.type).toBe(ErrorType.INVALID_INPUT);
    expect(error.message).toContain('2.1.309');
  });
});

describe('changelog direct read refusal', () => {
  it.each([undefined, 'changelog'])('refuses the changelog URL with sectionId %s, names the new tool and makes no request', async sectionId => {
    const { fetchImpl, calls } = makeFetch();
    const error = await failure(readClaudeCodeDoc(CC_DOCS_CHANGELOG_URL, sectionId, { fetchImpl }));
    expect(error.type).toBe(ErrorType.INVALID_INPUT);
    expect(error.message).toContain('get_claude_code_changelog');
    expect(calls).toHaveLength(0);
  });

  it('a non-changelog page direct read still works', async () => {
    const pageUrl = 'https://code.claude.com/docs/en/overview.md';
    const calls: string[] = [];
    const fetchImpl = ((input: string) => {
      const url = String(input);
      calls.push(url);
      return Promise.resolve(makeResponse(url, url.startsWith(INDEX_URL) ? INDEX_TEXT : '# Overview\n\nBody text.\n'));
    }) as unknown as typeof fetch;
    const text = await readClaudeCodeDoc(pageUrl, undefined, { fetchImpl });
    expect(text).toContain('Body text.');
    expect(calls.length).toBeGreaterThan(0);
  });
});

describe('changelog pointer line in the search response', () => {
  // The wording before TRDD-WVPL9C17 inc 1; the measured reserve CC_DOCS_QUERY_RESERVE_CHARS was taken with it.
  const oldLine = (url: string, score: number): string =>
    `Changelog: ${url} matched in pass 1 (score ${score.toFixed(3)}) and is not searched by section. Read it with get_claude_code_doc_content {"url": ${JSON.stringify(url)}}.`;

  it('is no longer than the old line at the same score width, and the old line is the 217-character template', () => {
    expect(CC_DOCS_CHANGELOG_URL).toHaveLength(44);
    for (const score of [0, 0.5, 1]) {
      // Score renders as 5 characters (0.xxx / 1.000), so the old line is 217 characters at every score here.
      expect(oldLine(CC_DOCS_CHANGELOG_URL, score)).toHaveLength(217);
      expect(ccDocsChangelogPointer(CC_DOCS_CHANGELOG_URL, score).length).toBeLessThanOrEqual(217);
    }
  });

  it('names search_claude_code_changelog first, then get_claude_code_changelog, in at most 217 characters', () => {
    const line = ccDocsChangelogPointer(CC_DOCS_CHANGELOG_URL, 0.912);
    expect(line).toContain('search_claude_code_changelog');
    expect(line.indexOf('search_claude_code_changelog')).toBeLessThan(line.indexOf('read with get_claude_code_changelog'));
    expect(line.length).toBeLessThanOrEqual(217);
    expect(line).not.toContain('get_claude_code_doc_content');
  });
});

describe('partial X.Y range bounds (card decision E2)', () => {
  // Three minors: 2.2.x, 2.1.x, 2.0.x. 2.1.5 to 2.1.7 are the whole 2.1.x set on this page.
  const MINORS = `# Claude Code changelog\n\n${['2.2.1', '2.1.7', '2.1.6', '2.1.5', '2.0.5', '2.0.4'].map(v => block(v)).join('\n')}`;
  const read = (request: Parameters<typeof readClaudeCodeChangelog>[0], opts: { charLimit?: number } = {}) =>
    readClaudeCodeChangelog(request, { fetchImpl: makeFetch(MINORS).fetchImpl, ...opts });
  const versionsOf = (out: string): string[] => [...out.matchAll(/^\*\*(\d+\.\d+\.\d+)\*\*$/gm)].map(m => m[1]);

  it('fromVersion "2.1" alone starts at 2.1.0 and excludes 2.0.x', async () => {
    expect(versionsOf(await read({ fromVersion: '2.1' }))).toEqual(['2.2.1', '2.1.7', '2.1.6', '2.1.5']);
  });

  it('toVersion "2.1" alone ends at the last 2.1.z and excludes 2.2.x', async () => {
    expect(versionsOf(await read({ toVersion: '2.1' }))).toEqual(['2.1.7', '2.1.6', '2.1.5', '2.0.5', '2.0.4']);
  });

  it('both bounds "2.1" give exactly the 2.1.x set', async () => {
    expect(versionsOf(await read({ fromVersion: '2.1', toVersion: '2.1' }))).toEqual(['2.1.7', '2.1.6', '2.1.5']);
  });

  it('an exact bound mixed with a partial one keeps the exact edge', async () => {
    expect(versionsOf(await read({ fromVersion: '2.1.6', toVersion: '2.1' }))).toEqual(['2.1.7', '2.1.6']);
    expect(versionsOf(await read({ fromVersion: '2.1', toVersion: '2.1.6' }))).toEqual(['2.1.6', '2.1.5']);
  });

  it('a from bound above the whole X.Y series with to X.Y is a valid order, then NOT_FOUND', async () => {
    const error = await failure(read({ fromVersion: '2.1.900', toVersion: '2.1' }));
    expect(error.type).toBe(ErrorType.NOT_FOUND);
  });

  it('from "2.2" to "2.1.5" is the existing order error', async () => {
    const error = await failure(read({ fromVersion: '2.2', toVersion: '2.1.5' }));
    expect(error.type).toBe(ErrorType.INVALID_INPUT);
    expect(error.message).toBe('fromVersion must be <= toVersion.');
  });

  it.each([['2'], ['2.1.'], ['2.1.x']])('the bound %j is INVALID_INPUT', async bad => {
    for (const request of [{ fromVersion: bad }, { toVersion: bad }]) {
      const error = await failure(read(request));
      expect(error.type).toBe(ErrorType.INVALID_INPUT);
      expect(error.message).toContain('use X.Y.Z or X.Y');
    }
  });

  it('a partial version is rejected with the range hint using the caller X.Y', async () => {
    const error = await failure(read({ version: '2.1' }));
    expect(error.type).toBe(ErrorType.INVALID_INPUT);
    expect(error.message).toBe('version must be an exact X.Y.Z version; for every 2.1.x pass {"fromVersion": "2.1", "toVersion": "2.1"}.');
    expect((error.suggestions ?? []).join(' ')).toContain('{"latest": N}');
  });

  it('an empty range with a partial bound is NOT_FOUND, keeps the bounds as written and notes the partial form', async () => {
    const error = await failure(read({ fromVersion: '1.9', toVersion: '1.9' }));
    expect(error.type).toBe(ErrorType.NOT_FOUND);
    expect(error.message).toContain('in the range 1.9 to 1.9 (a partial X.Y covers every X.Y.z).');
  });

  it('an empty range with exact bounds carries no partial note', async () => {
    const error = await failure(read({ fromVersion: '9.9.1', toVersion: '9.9.2' }));
    expect(error.type).toBe(ErrorType.NOT_FOUND);
    expect(error.message).not.toContain('partial');
  });

  it('the not-shown line keeps exact X.Y.Z versions when the bound is partial', async () => {
    const full = await read({ toVersion: '2.1' });
    const out = await read({ toVersion: '2.1' }, { charLimit: full.length - 1 });
    const lines = out.split('\n');
    const match = /^Not shown \(size limit\): \d+ versions, (\d+\.\d+\.\d+) to (\d+\.\d+\.\d+)\. Read them with get_claude_code_changelog \{"fromVersion": "(\d+\.\d+\.\d+)", "toVersion": "(\d+\.\d+\.\d+)"\}\.$/.exec(
      lines[lines.length - 1],
    );
    expect(match).not.toBeNull();
    // The oldest selected version is 2.0.4; the oldest not-shown version must be exactly it, and from/to repeat the shown pair.
    expect(match?.[2]).toBe('2.0.4');
    expect(match?.[3]).toBe(match?.[2]);
    expect(match?.[4]).toBe(match?.[1]);
  });
});

describe('fromDate / toDate (card decision R5)', () => {
  const dblock = (version: string, date: string): string => `**${version}**\n\n${date}\n\n- change in ${version}\n`;
  // 2.1.7 and 2.1.6 share October 22, so the inclusive edge returns both.
  const DATED = [
    ['2.2.1', 'October 27, 2026'],
    ['2.1.7', 'October 22, 2026'],
    ['2.1.6', 'October 22, 2026'],
    ['2.1.5', 'October 10, 2026'],
    ['2.0.5', 'September 30, 2026'],
    ['2.0.4', 'March 3, 2026'],
  ];
  const pageOf = (rows: string[][]): string => `# Claude Code changelog\n\n${rows.map(([v, d]) => dblock(v, d)).join('\n')}`;
  const PAGE = pageOf(DATED);
  const read = (request: Parameters<typeof readClaudeCodeChangelog>[0], opts: { charLimit?: number } = {}, page: string = PAGE) =>
    readClaudeCodeChangelog(request, { fetchImpl: makeFetch(page).fetchImpl, ...opts });
  const versionsOf = (out: string): string[] => [...out.matchAll(/^\*\*(\d+\.\d+\.\d+)\*\*$/gm)].map(m => m[1]);

  it('fromDate alone returns every version released from that date on, with no other mode', async () => {
    expect(versionsOf(await read({ fromDate: '2026-10-22' }))).toEqual(['2.2.1', '2.1.7', '2.1.6']);
  });

  it('toDate alone returns every version released up to that date', async () => {
    expect(versionsOf(await read({ toDate: '2026-10-10' }))).toEqual(['2.1.5', '2.0.5', '2.0.4']);
  });

  it('both bounds give the dates between them, both inclusive', async () => {
    expect(versionsOf(await read({ fromDate: '2026-09-30', toDate: '2026-10-10' }))).toEqual(['2.1.5', '2.0.5']);
  });

  it('the inclusive edge on a date shared by two versions returns both', async () => {
    expect(versionsOf(await read({ fromDate: '2026-10-22', toDate: '2026-10-22' }))).toEqual(['2.1.7', '2.1.6']);
  });

  it('dates AND latest: the newest N versions inside the dates', async () => {
    expect(versionsOf(await read({ latest: 2, toDate: '2026-10-22' }))).toEqual(['2.1.7', '2.1.6']);
  });

  it('dates AND a version range: the intersection', async () => {
    expect(versionsOf(await read({ fromVersion: '2.1', toVersion: '2.1', fromDate: '2026-10-22' }))).toEqual(['2.1.7', '2.1.6']);
  });

  it('dates AND an exact version: NOT_FOUND when that version is outside the dates', async () => {
    expect(versionsOf(await read({ version: '2.1.7', fromDate: '2026-10-22' }))).toEqual(['2.1.7']);
    const error = await failure(read({ version: '2.1.5', fromDate: '2026-10-22' }));
    expect(error.type).toBe(ErrorType.NOT_FOUND);
    expect(error.message).toContain('2.1.5');
  });

  it.each([['2026-13-01'], ['2026-02-30'], ['2026-02-29'], ['26-10-01']])('the date %j is INVALID_INPUT naming the argument, before any fetch', async bad => {
    for (const name of ['fromDate', 'toDate']) {
      const { fetchImpl, calls } = makeFetch();
      const error = await failure(readClaudeCodeChangelog({ latest: 1, [name]: bad }, { fetchImpl }));
      expect(error.type).toBe(ErrorType.INVALID_INPUT);
      expect(error.message).toContain(`${name} "${bad}"`);
      expect(calls).toEqual([]);
    }
  });

  it('a leap day is a real date', async () => {
    expect(versionsOf(await read({ fromDate: '2024-02-29' }))).toHaveLength(6);
  });

  it('2100 is not a leap year: 2100-02-29 is INVALID_INPUT', async () => {
    const { fetchImpl, calls } = makeFetch();
    const error = await failure(readClaudeCodeChangelog({ fromDate: '2100-02-29' }, { fetchImpl }));
    expect(error.type).toBe(ErrorType.INVALID_INPUT);
    expect(calls).toEqual([]);
  });

  it('the registered read schema keeps fromDate through the schema parse', () => {
    expect(getClaudeCodeChangelogSchema.parse({ fromDate: '2026-10-01' })).toMatchObject({ fromDate: '2026-10-01' });
  });

  it('fromDate after toDate is INVALID_INPUT before any fetch', async () => {
    const { fetchImpl, calls } = makeFetch();
    const error = await failure(readClaudeCodeChangelog({ fromDate: '2026-10-02', toDate: '2026-10-01' }, { fetchImpl }));
    expect(error.type).toBe(ErrorType.INVALID_INPUT);
    expect(error.message).toBe('fromDate must be <= toDate.');
    expect(calls).toEqual([]);
  });

  it('no mode and no date is still rejected, and the message names the dates', async () => {
    const error = await failure(read({}));
    expect(error.type).toBe(ErrorType.INVALID_INPUT);
    expect(error.message).toContain('fromDate/toDate');
  });

  it('an unparseable date line fails a date filter naming the version and the line, but the same page reads without one', async () => {
    const odd = pageOf(DATED.map(([v, d]) => (v === '2.1.6' ? [v, 'Octobre 22, 2026'] : [v, d])));
    const error = await failure(read({ fromDate: '2026-10-01' }, {}, odd));
    expect(error.type).toBe(ErrorType.PARSE_ERROR);
    expect(error.message).toContain('Version 2.1.6');
    expect(error.message).toContain('"Octobre 22, 2026"');
    expect(versionsOf(await read({ latest: 6 }, {}, odd))).toHaveLength(6);
  });

  it('only the versions in scope are parsed: an odd date line outside latest N does not break the call', async () => {
    const odd = pageOf(DATED.map(([v, d]) => (v === '2.0.4' ? [v, 'Month 3, 2026'] : [v, d])));
    expect(versionsOf(await read({ latest: 1, toDate: '2026-10-27' }, {}, odd))).toEqual(['2.2.1']);
  });

  it('an empty result is NOT_FOUND naming the dates and the date span of the page', async () => {
    const error = await failure(read({ fromDate: '2027-01-01' }));
    expect(error.type).toBe(ErrorType.NOT_FOUND);
    expect(error.message).toContain('dates 2027-01-01 to latest');
    expect(error.message).toContain('March 3, 2026 (2.0.4)');
    expect(error.message).toContain('October 27, 2026 (2.2.1)');
  });

  it('the header carries the active date filter and the version bounds it already had', async () => {
    const out = await read({ fromDate: '2026-10-22', toDate: '2026-10-22' });
    expect(out.split('\n')[0]).toBe('Claude Code changelog: versions 2.1.7 to 2.1.6, 2 of 6 versions on the page (newest 2.2.1); dates 2026-10-22 to 2026-10-22.');
    const open = await read({ toDate: '2026-10-10' });
    expect(open.split('\n')[0]).toContain('; dates earliest to 2026-10-10.');
  });

  it('the not-shown line under an injected limit carries both dates in its suggested call', async () => {
    // Padded blocks: the not-shown line is longer than a tiny block, so a one-character cut would otherwise drop several blocks.
    const padded = PAGE.replaceAll('- change in', `- ${'x'.repeat(300)} change in`);
    const full = await read({ fromDate: '2026-10-10', toDate: '2026-10-27' }, {}, padded);
    const out = await read({ fromDate: '2026-10-10', toDate: '2026-10-27' }, { charLimit: full.length - 1 }, padded);
    expect(out.length).toBeLessThanOrEqual(full.length - 1);
    const last = out.split('\n').pop();
    expect(last).toMatch(/^Not shown \(size limit\): \d+ versions, \S+ to \S+\. Read them with get_claude_code_changelog \{"fromVersion": "\S+", "toVersion": "\S+", "fromDate": "2026-10-10", "toDate": "2026-10-27"\}\.$/);
  });

  it('a one-sided filter puts only that side in the not-shown call', async () => {
    const padded = PAGE.replaceAll('- change in', `- ${'x'.repeat(300)} change in`);
    const full = await read({ toDate: '2026-10-22' }, {}, padded);
    const out = await read({ toDate: '2026-10-22' }, { charLimit: full.length - 1 }, padded);
    const last = out.split('\n').pop() ?? '';
    expect(last).toContain('"toDate": "2026-10-22"}.');
    expect(last).not.toContain('fromDate');
  });
});
