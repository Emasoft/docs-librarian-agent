import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { formatJevUsage, selectWithJev, type JevOptions, type JevRow } from '../../src/utils/jev-select.js';
import { parseRanking, rankWithLlmExt, shortlist } from '../../src/utils/llm-ext-rank.js';

const answer = (...relevance: number[]): string =>
  JSON.stringify({ decision: { rows: relevance.map((value, index) => ({ id: `r${index}`, relevance: value })).reverse() } });

describe('parseRanking', () => {
  it('puts the answers back in the order of the texts', () => {
    expect(parseRanking(answer(0.2, 0.9, 0), 3)).toEqual([0.2, 0.9, 0]);
  });

  it.each([
    ['', 'not JSON'],
    ['null', 'row 1 of 2 got no answer'],
    [answer(0.5), 'row 2 of 2 got no answer'],
    [answer(0.5, 3.2), 'row 2 of 2 got no answer'],
  ])('refuses the answer %j', (output, message) => {
    expect(() => parseRanking(output, 2)).toThrow(message);
  });
});

describe('shortlist', () => {
  it("keeps the caller's first row and the rows with the rarest query words, in the order given", () => {
    const texts = ['Overview', 'play video', 'play audio', 'table', 'play a sound effect', 'play music'];
    expect(shortlist('Play a SOUND effect', texts, 3)).toEqual([0, 1, 4]);
  });

  it('keeps the first rows when no word matches', () => {
    expect(shortlist('zz', ['a', 'b', 'c'], 2)).toEqual([0, 1]);
  });
});

describe('rankWithLlmExt', () => {
  let folder: string;
  const oldPath = process.env.PATH;

  /** Puts a stand-in llm-ext first on PATH; it saves its arguments and its input. */
  const install = (body: string): void => {
    const file = path.join(folder, 'llm-ext');
    writeFileSync(file, `#!/bin/sh\necho "$@" > "${folder}/args"\ncat > "${folder}/input"\n${body}\n`);
    chmodSync(file, 0o755);
  };

  beforeEach(() => {
    folder = mkdtempSync(path.join(process.env.DLA_TEST_RUN_DIR ?? tmpdir(), 'llm-ext-'));
    process.env.PATH = `${folder}:/usr/bin:/bin`;
  });
  afterEach(() => {
    process.env.PATH = oldPath;
    rmSync(folder, { recursive: true, force: true });
  });

  it('sends the query on stdin, never as an argument', async () => {
    install(`echo '${answer(0.1, 0.8)}'`);
    await expect(rankWithLlmExt('--profile x; $(id)', ['one', 'two'])).resolves.toEqual([0.1, 0.8]);
    expect(JSON.parse(readFileSync(path.join(folder, 'input'), 'utf8'))).toEqual({
      query: '--profile x; $(id)',
      candidates: [{ id: 'r0', text: 'one' }, { id: 'r1', text: 'two' }],
    });
    expect(readFileSync(path.join(folder, 'args'), 'utf8')).not.toContain('profile');
  });

  it('names the reason when llm-ext gives no answer', async () => {
    install('exit 124');
    await expect(rankWithLlmExt('q', ['one'])).rejects.toThrow('no answer within 45 s');
    install('exit 3');
    await expect(rankWithLlmExt('q', ['one'])).rejects.toThrow('exit code 3');
  });

  it('stops the command when the caller aborts', async () => {
    install('exec sleep 60');
    const controller = new AbortController();
    const ranking = rankWithLlmExt('q', ['one'], controller.signal);
    setTimeout(() => controller.abort(), 100);
    await expect(ranking).rejects.toMatchObject({ code: 'ABORT_ERR' });
  });
});

describe('selectWithJev when the provider fails', () => {
  const rows: JevRow[] = Array.from({ length: 20 }, (_, index) => ({ title: index === 15 ? 'Sound effects' : `Page ${index}` }));
  const noCredit = (() => Promise.resolve(new Response('Insufficient credits', { status: 402 }))) as typeof fetch;
  const options = (rankFallback: JevOptions['rankFallback']): JevOptions => ({
    env: { OPENROUTER_API_KEY: 'test' }, fetchImpl: noCredit, rankFallback,
  });

  it('scores a shortlist of 8 with llm-ext, and the usage line says so', async () => {
    const result = await selectWithJev('sound effects', rows, options((_query, texts) =>
      Promise.resolve(texts.map((text) => (text.startsWith('Sound') ? 0.9 : 0.1)))));
    expect(result.selected).toEqual([{ index: 15, score: 0.9 }]);
    expect(result.scored).toBe(8);
    expect(result.scores).toHaveLength(rows.length);
    expect(result.scores.every(Number.isFinite)).toBe(true);
    const usage = formatJevUsage(result);
    expect(usage).toContain('HTTP 402');
    expect(usage).toContain('llm-ext scored 8 of 20 candidates');
  });

  it('keeps the cost of a pass that was answered before the provider failed', () => {
    const line = formatJevUsage({ requests: 14, inputTokens: 40000, costUsd: 0.0016, costEstimated: false, fallback: 'not available (HTTP 402)' });
    expect(line).toBe('Jev: 14 requests, 40 000 input tokens, $0.0016; then not available (HTTP 402)');
  });

  it('names both failures when llm-ext fails too', async () => {
    await expect(selectWithJev('sound', rows, options(() => Promise.reject(new Error('exit code 3')))))
      .rejects.toThrow(/HTTP 402.*llm-ext fallback failed too: exit code 3/s);
  });

  it('gives only the provider error when llm-ext is not installed', async () => {
    const missing = Object.assign(new Error('spawn llm-ext ENOENT'), { code: 'ENOENT' });
    const failure = selectWithJev('sound', rows, options(() => Promise.reject(missing)));
    await expect(failure).rejects.toThrow('HTTP 402');
    await expect(failure).rejects.not.toThrow('llm-ext');
  });

  it('never asks llm-ext after a wrong configuration or an abort', async () => {
    const rank = jest.fn<Promise<number[]>, []>();
    await expect(selectWithJev('sound', rows, { ...options(rank), env: { DOCS_LIBRARIAN_JEV_PROVIDER: 'nope' } })).rejects.toThrow('must be one of');
    await expect(selectWithJev('sound', rows, { ...options(rank), signal: AbortSignal.abort(new Error('stop')) })).rejects.toThrow('stop');
    expect(rank).not.toHaveBeenCalled();
  });

  it('does not run llm-ext when the user turned it off', async () => {
    expect(process.env.DOCS_LIBRARIAN_LLM_EXT_FALLBACK).toBe('0');
    await expect(selectWithJev('sound', rows, options(undefined))).rejects.toThrow('HTTP 402');
  });
});
