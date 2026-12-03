import https from 'node:https';
import { selectWithJev, pickTop, resolveJevBackend, resolveSelect, formatJevUsage, jevStartupLine, type JevRow } from '../../src/utils/jev-select';
import { jevScoreCache } from '../../src/utils/cache';
import { AppError, ErrorType } from '../../src/types/error';
import { JEV_CONFIG } from '../../src/utils/constants';
import fixture from '../fixtures/jev-apple-navigationstack.json';

interface Sent {
  model: string;
  state: { rows: Array<Record<string, unknown>> };
  questions: Record<string, { type: string; instructions: string }>;
}
type Handler = (body: Sent, call: number) => Response;

const OPENROUTER_ENV = { DOCS_LIBRARIAN_JEV_PROVIDER: 'openrouter', OPENROUTER_API_KEY: 'test-key' }; // ubs:ignore -- fake test fixture, not a real secret
const noSleep = async (): Promise<void> => undefined;

/** Fake System One endpoint: records every request, answers via `handler`. */
function fakeFetch(handler: Handler): jest.Mock {
  let call = 0;
  return jest.fn(async (_url: string, init: RequestInit) => handler(JSON.parse(init.body as string) as Sent, call++));
}

const answerWith = (score: (row: Record<string, unknown>, i: number) => number): Handler => body => {
  const answers: Record<string, unknown> = {};
  body.state.rows.forEach((r, i) => {
    answers[`${String(r.id)}.match`] = { type: 'noul', noul: score(r, i) };
  });
  return new Response(JSON.stringify({ answers, usage: { input_tokens: 100 }, cost: 0.0001 }), { status: 200 });
};

const rows = (n: number): JevRow[] => Array.from({ length: n }, (_, i) => ({ title: `row ${i}`, summary: `s${i}` }));
// score decreasing with the row number, so the selection is predictable
const byNumber = answerWith(r => 1 - Number(String(r.title).split(' ')[1]) / 1000);

beforeEach(() => {
  jevScoreCache.clear();
});

describe('selectWithJev batching', () => {
  it('sends 120 rows as 8 requests of at most 16 rows and keeps at most 5', async () => {
    const fetchImpl = fakeFetch(byNumber);
    const res = await selectWithJev('q', rows(120), { env: OPENROUTER_ENV, fetchImpl });
    expect(fetchImpl).toHaveBeenCalledTimes(8);
    expect(res.requests).toBe(8);
    expect(res.scored).toBe(120);
    expect(res.selected.length).toBeLessThanOrEqual(5);
    expect(res.selected[0].index).toBe(0);
    expect(res.inputTokens).toBe(800);
    expect(res.costUsd).toBeCloseTo(0.0008);
  });

  it('sends no request when the signal is already aborted, and fails with the abort reason', async () => {
    const fetchImpl = fakeFetch(byNumber);
    const controller = new AbortController();
    controller.abort(new Error('deadline'));

    await expect(selectWithJev('q', rows(120), { env: OPENROUTER_ENV, fetchImpl, signal: controller.signal })).rejects.toThrow('deadline');
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('starts no further batch once the signal aborts mid-run', async () => {
    const controller = new AbortController();
    // 20 batches of 16 rows run in waves of MAX_CONCURRENT_BATCHES (16): the abort lands during the first wave.
    const fetchImpl = fakeFetch((body, call) => {
      if (call === 0) {
        controller.abort(new Error('deadline'));
      }
      return byNumber(body, call);
    });

    await expect(selectWithJev('q', rows(320), { env: OPENROUTER_ENV, fetchImpl, signal: controller.signal })).rejects.toThrow('deadline');
    expect(fetchImpl.mock.calls.length).toBeLessThanOrEqual(16);
  });

  it('aborts every in-flight request when the caller signal aborts, and does not retry (TRDD-3MEZ7S9S)', async () => {
    const controller = new AbortController();
    const signals: AbortSignal[] = [];
    // Never resolves until its own request signal aborts, like a real fetch; rejects with that signal's reason.
    const fetchImpl = jest.fn((_url: string | URL | Request, init?: RequestInit) => {
      const s = init?.signal as AbortSignal;
      signals.push(s);
      return new Promise<Response>((_resolve, reject) => {
        s.addEventListener('abort', () => reject(s.reason as Error), { once: true });
      });
    });
    const sleep = jest.fn(noSleep);

    const pending = selectWithJev('q', rows(48), { env: OPENROUTER_ENV, fetchImpl, sleep, signal: controller.signal });
    const outcome = pending.catch((e: unknown) => e);
    await new Promise(resolve => setImmediate(resolve));
    expect(signals).toHaveLength(3);
    expect(signals.every(s => !s.aborted)).toBe(true);

    const reason = new Error('deadline');
    controller.abort(reason);

    expect(await outcome).toBe(reason);
    expect(signals.every(s => s.aborted)).toBe(true);
    expect(fetchImpl).toHaveBeenCalledTimes(3);
    expect(sleep).not.toHaveBeenCalled();
  });

  it('ends the retry sleep on abort with the caller reason and sends no further attempt (TRDD-3MEZ7S9S)', async () => {
    const controller = new AbortController();
    const fetchImpl = fakeFetch(() => new Response('down', { status: 503 }));
    const reason = new Error('deadline');
    const sleep = jest.fn(() => {
      controller.abort(reason);
      return new Promise<void>(() => undefined); // never resolves: only the abort can end the wait
    });

    const err = await selectWithJev('q', rows(2), { env: OPENROUTER_ENV, fetchImpl, sleep, signal: controller.signal }).catch((e: unknown) => e);

    expect(err).toBe(reason);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(sleep).toHaveBeenCalledTimes(1);
  });

  it('aborts a hanging request at ATTEMPT_TIMEOUT_MS when there is no caller signal (TRDD-3MEZ7S9S)', async () => {
    jest.useFakeTimers();
    try {
      const signals: AbortSignal[] = [];
      // Never answers until its own request signal aborts, like a real fetch.
      const fetchImpl = jest.fn(
        (_url: string | URL | Request, init?: RequestInit) =>
          new Promise<Response>((_, reject) => {
            const s = init?.signal as AbortSignal;
            signals.push(s);
            s.addEventListener('abort', () => reject(s.reason as Error), { once: true });
          }),
      );
      const pending = selectWithJev('q', rows(3), { env: OPENROUTER_ENV, fetchImpl, sleep: noSleep }).catch((e: unknown) => e);
      await jest.advanceTimersByTimeAsync(JEV_CONFIG.ATTEMPT_TIMEOUT_MS - 1);
      expect(signals).toHaveLength(1);
      expect(signals[0].aborted).toBe(false);
      await jest.advanceTimersByTimeAsync(1);
      expect(signals[0].aborted).toBe(true);
      // The retries run into the batch deadline and the call fails; nothing is left hanging.
      await jest.advanceTimersByTimeAsync(JEV_CONFIG.BATCH_DEADLINE_MS);
      expect(await pending).toBeInstanceOf(AppError);
    } finally {
      jest.useRealTimers();
    }
  });

  it('wraps a non-Error abort reason in an AppError and passes an Error reason through unchanged (TRDD-3MEZ7S9S)', async () => {
    const timeoutController = new AbortController();
    timeoutController.abort('whole-tool deadline exceeded');
    const timeoutErr = await selectWithJev('q', rows(2), { env: OPENROUTER_ENV, fetchImpl: fakeFetch(byNumber), signal: timeoutController.signal }).catch((e: unknown) => e);
    expect(timeoutErr).toBeInstanceOf(AppError);
    expect((timeoutErr as AppError).type).toBe(ErrorType.TIMEOUT);
    expect((timeoutErr as AppError).message).toContain('whole-tool deadline exceeded');

    const otherController = new AbortController();
    otherController.abort('user cancelled');
    const otherErr = await selectWithJev('q', rows(2), { env: OPENROUTER_ENV, fetchImpl: fakeFetch(byNumber), signal: otherController.signal }).catch((e: unknown) => e);
    expect(otherErr).toBeInstanceOf(AppError);
    expect((otherErr as AppError).type).toBe(ErrorType.UNKNOWN);

    const domReason = new DOMException('The operation was aborted', 'AbortError');
    const domController = new AbortController();
    domController.abort(domReason);
    const domErr = await selectWithJev('q', rows(2), { env: OPENROUTER_ENV, fetchImpl: fakeFetch(byNumber), signal: domController.signal }).catch((e: unknown) => e);
    expect(domErr).toBe(domReason);
  });

  it('the default retry sleep clears its timer when the caller aborts (TRDD-3MEZ7S9S)', async () => {
    jest.useFakeTimers();
    try {
      const controller = new AbortController();
      const reason = new Error('deadline');
      const fetchImpl = fakeFetch(() => new Response('down', { status: 503 }));
      const pending = selectWithJev('q', rows(2), { env: OPENROUTER_ENV, fetchImpl, signal: controller.signal }).catch((e: unknown) => e);
      await jest.advanceTimersByTimeAsync(0);
      expect(jest.getTimerCount()).toBeGreaterThan(0); // the retry sleep is armed
      controller.abort(reason);
      expect(await pending).toBe(reason);
      expect(jest.getTimerCount()).toBe(0);
    } finally {
      jest.useRealTimers();
    }
  });

  it('caps candidates at 1024 (64 requests)', async () => {
    const fetchImpl = fakeFetch(byNumber);
    const res = await selectWithJev('q', rows(1100), { env: OPENROUTER_ENV, fetchImpl });
    expect(res.scored).toBe(1024);
    expect(fetchImpl).toHaveBeenCalledTimes(64);
  });

  it('runs 1024 rows as 64 batches, at most 16 in flight, with scores identical to the sequential order', async () => {
    let inFlight = 0;
    let maxInFlight = 0;
    const expected = (n: number): number => ((n * 7919) % 1000) / 1000;
    const fetchImpl = jest.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      inFlight++;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await new Promise(resolve => setTimeout(resolve, 2));
      inFlight--;
      return answerWith(r => expected(Number(String(r.title).split(' ')[1])))(JSON.parse(init?.body as string) as Sent, 0);
    });
    const res = await selectWithJev('q', rows(1024), { env: OPENROUTER_ENV, fetchImpl });
    expect(res.requests).toBe(64);
    expect(maxInFlight).toBe(16);
    expect(res.scores).toEqual(Array.from({ length: 1024 }, (_, i) => expected(i)));
    expect(res.inputTokens).toBe(6400);
  });

  it('stops starting new batches after the first failure', async () => {
    const fetchImpl = jest.fn(async () => new Response('no', { status: 401 }));
    await expect(selectWithJev('q', rows(1024), { env: OPENROUTER_ENV, fetchImpl })).rejects.toBeInstanceOf(AppError);
    expect(fetchImpl.mock.calls.length).toBeLessThanOrEqual(16);
  });

  it('defaults maxResults to 5 and accepts up to 20', async () => {
    const flat = answerWith(() => 0.9);
    expect((await selectWithJev('q', rows(40), { env: OPENROUTER_ENV, fetchImpl: fakeFetch(flat) })).selected).toHaveLength(5);
    jevScoreCache.clear();
    expect((await selectWithJev('q', rows(40), { env: OPENROUTER_ENV, fetchImpl: fakeFetch(flat), maxResults: 20 })).selected).toHaveLength(20);
    jevScoreCache.clear();
    expect((await selectWithJev('q', rows(40), { env: OPENROUTER_ENV, fetchImpl: fakeFetch(flat), maxResults: 99 })).selected).toHaveLength(20);
  });

  it('builds the request from explicit row fields, with row ids that a row id field cannot overwrite', async () => {
    const fetchImpl = fakeFetch(answerWith(() => 0.9));
    const withId = { title: 'T', id: 'evil', url: 'https://x' } as JevRow;
    await selectWithJev('my query', [withId], { env: OPENROUTER_ENV, fetchImpl });
    const [url, init] = fetchImpl.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(init.body as string) as Sent;
    expect(url).toBe('https://openrouter.ai/api/v1/systemone');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer test-key');
    expect(body.model).toBe('~typesafe/jev-latest');
    expect(Object.keys(body.questions)).toEqual(['r0.match']);
    expect(body.questions['r0.match'].type).toBe('noul');
    expect(body.questions['r0.match'].instructions).toMatch(/^Look only at the row with id "r0"\. .*"my query"/);
    expect(body.state.rows[0].title).toBe('T');
  });
});

describe('weakMatch and formatJevUsage', () => {
  const scoreAll = (s: number) => fakeFetch(answerWith(() => s));
  it.each([
    [0.48, false, true],
    [0.5, false, false],
    [0.9, false, false],
    [0.22, true, false],
  ])('best score %s: noStrongMatch %s, weakMatch %s', async (score, noStrong, weak) => {
    jevScoreCache.clear();
    const res = await selectWithJev('q', rows(3), { env: OPENROUTER_ENV, fetchImpl: scoreAll(score) });
    expect(res.noStrongMatch).toBe(noStrong);
    expect(res.weakMatch).toBe(weak);
  });

  it('formats the cost line, the cached line, the not-called line and the estimated marker', async () => {
    const res = await selectWithJev('q', rows(3), { env: OPENROUTER_ENV, fetchImpl: scoreAll(0.9) });
    expect(formatJevUsage(res)).toBe('Jev: 1 request, 100 input tokens, $0.0001');
    expect(formatJevUsage({ ...res, requests: 27, inputTokens: 29410, costUsd: 0.0041, costEstimated: true }))
      .toBe('Jev: 27 requests, 29 410 input tokens, $0.0041 (estimated)');
    expect(formatJevUsage({ ...res, requests: 0 })).toBe('Jev: 0 requests (all scores cached)');
    expect(formatJevUsage(undefined)).toBe('Jev: not called');
  });
});

describe('pickTop selection rules', () => {
  it('drops scores below 50 percent of the top', () => {
    const r = pickTop([0.9, 0.8, 0.44, 0.7], 5);
    expect(r.selected.map(s => s.index)).toEqual([0, 1, 3]);
    expect(r.noStrongMatch).toBe(false);
  });

  it('stops at a gap larger than 0.25 between consecutive scores', () => {
    const r = pickTop([0.95, 0.9, 0.6, 0.55], 5); // 0.9 -> 0.6 is a 0.30 gap, 0.6 is still above 50 percent
    expect(r.selected.map(s => s.index)).toEqual([0, 1]);
  });

  it('returns only the best row, labelled, when the top score is below 0.3', () => {
    const r = pickTop([0.21, 0.2, 0.1], 5);
    expect(r.selected).toEqual([{ index: 0, score: 0.21 }]);
    expect(r.noStrongMatch).toBe(true);
  });

  it('honours maxResults', () => {
    expect(pickTop([0.9, 0.89, 0.88, 0.87], 2).selected).toHaveLength(2);
  });
});

describe('selectWithJev failures', () => {
  it('retries a 429 honouring Retry-After, then succeeds', async () => {
    const sleep = jest.fn(noSleep);
    const fetchImpl = fakeFetch((body, call) =>
      call === 0
        ? new Response('slow down', { status: 429, headers: { 'retry-after': '2' } })
        : answerWith(() => 0.9)(body, call));
    const res = await selectWithJev('q', rows(3), { env: OPENROUTER_ENV, fetchImpl, sleep });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledWith(2000);
    expect(res.selected.length).toBe(3);
  });

  it('fails immediately on 401 with the status, the key variable and the select:false hint', async () => {
    const fetchImpl = fakeFetch(() => new Response('bad key', { status: 401 }));
    const err = await selectWithJev('q', rows(3), { env: OPENROUTER_ENV, fetchImpl, sleep: noSleep }).catch((e: unknown) => e);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(err).toBeInstanceOf(AppError);
    const e = err as AppError;
    expect(e.message).toContain('HTTP 401');
    expect(e.suggestions?.join(' ')).toContain('OPENROUTER_API_KEY');
    expect(e.suggestions?.join(' ')).toContain('select: false');
  });

  it('fails after the retries are exhausted on a persistent 503', async () => {
    const fetchImpl = fakeFetch(() => new Response('down', { status: 503 }));
    await expect(selectWithJev('q', rows(2), { env: OPENROUTER_ENV, fetchImpl, sleep: noSleep })).rejects.toThrow(/after 5 attempts/);
    expect(fetchImpl).toHaveBeenCalledTimes(5);
  });

  it('fails with the deadline error when Retry-After does not fit the batch deadline', async () => {
    const fetchImpl = fakeFetch(() => new Response('busy', { status: 429, headers: { 'retry-after': '60' } }));
    await expect(selectWithJev('q', rows(2), { env: OPENROUTER_ENV, fetchImpl, sleep: noSleep })).rejects.toThrow(/batch deadline/);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('fails on a response that lacks an answer for a row', async () => {
    const fetchImpl = fakeFetch(() => new Response(JSON.stringify({ answers: {} }), { status: 200 }));
    await expect(selectWithJev('q', rows(2), { env: OPENROUTER_ENV, fetchImpl })).rejects.toThrow(/malformed/);
  });

  it('fails the whole selection when one batch fails, with no partial result', async () => {
    const fetchImpl = fakeFetch((body, call) =>
      call === 1 ? new Response('nope', { status: 400 }) : answerWith(() => 0.9)(body, call));
    await expect(selectWithJev('q', rows(40), { env: OPENROUTER_ENV, fetchImpl, sleep: noSleep })).rejects.toThrow(/HTTP 400/);
  });
});

describe('selectWithJev configuration', () => {
  const fetchImpl = fakeFetch(answerWith(() => 0.9));

  it('names the provider and both key variables when RERANK=1 finds nothing to use', async () => {
    const err = selectWithJev('q', rows(1), { env: { DOCS_LIBRARIAN_JEV_RERANK: '1' }, fetchImpl });
    await expect(err).rejects.toThrow(/DOCS_LIBRARIAN_JEV_PROVIDER.*OPENROUTER_API_KEY.*TYPESAFE_API_KEY/);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('names the key variable when the chosen provider has no key', async () => {
    await expect(selectWithJev('q', rows(1), { env: { DOCS_LIBRARIAN_JEV_PROVIDER: 'typesafe' }, fetchImpl })).rejects.toThrow(/TYPESAFE_API_KEY/);
  });

  it('requires JEV_GATEWAY_URL for the gateway provider', async () => {
    const env = { DOCS_LIBRARIAN_JEV_PROVIDER: 'gateway', JEV_GATEWAY_API_KEY: 'k' };
    await expect(selectWithJev('q', rows(1), { env, fetchImpl })).rejects.toThrow(/JEV_GATEWAY_URL/);
  });

  it('selectWithJev with Jev off throws and sends no request', async () => {
    await expect(selectWithJev('q', rows(1), { env: {}, fetchImpl })).rejects.toThrow(/Jev is off/);
    await expect(selectWithJev('q', rows(1), { env: { ...OPENROUTER_ENV, DOCS_LIBRARIAN_JEV_RERANK: '0' }, fetchImpl })).rejects.toThrow(/Jev is off/);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe('resolveJevBackend (one resolver, user decision 2026-10-27: on by default when a key is found)', () => {
  it('RERANK=0 is off whatever keys exist, explicit provider included', () => {
    expect(resolveJevBackend({ DOCS_LIBRARIAN_JEV_RERANK: '0', OPENROUTER_API_KEY: 'k', TYPESAFE_API_KEY: 'k' })).toBeUndefined();
    expect(resolveJevBackend({ DOCS_LIBRARIAN_JEV_RERANK: ' 0 ', DOCS_LIBRARIAN_JEV_PROVIDER: 'typesafe', TYPESAFE_API_KEY: 'k' })).toBeUndefined();
  });

  it('an explicit provider wins over auto-detection and uses its own key', () => {
    const b = resolveJevBackend({ DOCS_LIBRARIAN_JEV_PROVIDER: 'typesafe', TYPESAFE_API_KEY: 'tk', OPENROUTER_API_KEY: 'ok' });
    expect(b?.name).toBe('typesafe');
    expect(b?.apiKey).toBe('tk');
  });

  it('an explicit provider without its key is an error naming the key variable, even when another key exists', () => {
    expect(() => resolveJevBackend({ DOCS_LIBRARIAN_JEV_PROVIDER: 'typesafe', OPENROUTER_API_KEY: 'ok' })).toThrow(/TYPESAFE_API_KEY/);
    expect(() => resolveJevBackend({ DOCS_LIBRARIAN_JEV_PROVIDER: 'openrouter', OPENROUTER_API_KEY: '  ' })).toThrow(/OPENROUTER_API_KEY/);
  });

  it('an unknown explicit provider is an error listing the choices', () => {
    expect(() => resolveJevBackend({ DOCS_LIBRARIAN_JEV_PROVIDER: 'nope', OPENROUTER_API_KEY: 'k' })).toThrow(/typesafe\|openrouter\|gateway.*"nope"/);
  });

  it('gateway is only ever explicit: its key alone does not enable Jev', () => {
    expect(resolveJevBackend({ JEV_GATEWAY_API_KEY: 'k', JEV_GATEWAY_URL: 'https://gw.example/systemone' })).toBeUndefined();
    expect(resolveJevBackend({ DOCS_LIBRARIAN_JEV_PROVIDER: 'gateway', JEV_GATEWAY_API_KEY: 'k', JEV_GATEWAY_URL: 'https://gw.example/systemone' })?.url).toBe('https://gw.example/systemone');
  });

  it('with no provider set it auto-detects openrouter first, then typesafe, by trimmed non-empty key', () => {
    expect(resolveJevBackend({ OPENROUTER_API_KEY: 'o', TYPESAFE_API_KEY: 't' })?.name).toBe('openrouter');
    expect(resolveJevBackend({ TYPESAFE_API_KEY: 't' })?.name).toBe('typesafe');
    expect(resolveJevBackend({ OPENROUTER_API_KEY: '   ', TYPESAFE_API_KEY: 't' })?.name).toBe('typesafe');
  });

  it('RERANK=1 with nothing resolvable is an error naming the provider and both keys', () => {
    expect(() => resolveJevBackend({ DOCS_LIBRARIAN_JEV_RERANK: '1' })).toThrow(/DOCS_LIBRARIAN_JEV_PROVIDER.*OPENROUTER_API_KEY.*TYPESAFE_API_KEY/);
    expect(resolveJevBackend({ DOCS_LIBRARIAN_JEV_RERANK: '1', OPENROUTER_API_KEY: 'k' })?.name).toBe('openrouter');
  });

  it('RERANK set to anything but 0 or 1 is an error', () => {
    expect(() => resolveJevBackend({ DOCS_LIBRARIAN_JEV_RERANK: 'true', OPENROUTER_API_KEY: 'k' })).toThrow(/must be 0 or 1.*"true"/);
  });

  it('nothing resolvable and RERANK unset is off, not an error', () => {
    expect(resolveJevBackend({})).toBeUndefined();
    expect(resolveJevBackend({ DOCS_LIBRARIAN_JEV_RERANK: '' })).toBeUndefined();
  });

  it('an empty RERANK string is treated as unset: a key alone still turns Jev on', () => {
    expect(resolveJevBackend({ DOCS_LIBRARIAN_JEV_RERANK: '', OPENROUTER_API_KEY: 'k' })?.name).toBe('openrouter');
  });
});

describe('resolveSelect', () => {
  it('follows the resolver when select is omitted', () => {
    expect(resolveSelect(undefined, { OPENROUTER_API_KEY: 'k' })).toBe(true);
    expect(resolveSelect(undefined, {})).toBe(false);
    expect(resolveSelect(undefined, { OPENROUTER_API_KEY: 'k', DOCS_LIBRARIAN_JEV_RERANK: '0' })).toBe(false);
  });

  it('explicit false stays false even with a key; explicit true while off is an error naming the new rule', () => {
    expect(resolveSelect(false, { OPENROUTER_API_KEY: 'k' })).toBe(false);
    expect(() => resolveSelect(true, {})).toThrow(/DOCS_LIBRARIAN_JEV_RERANK=0.*OPENROUTER_API_KEY.*TYPESAFE_API_KEY/);
    expect(resolveSelect(true, { TYPESAFE_API_KEY: 'k' })).toBe(true);
  });

  it('explicit false never reaches the resolver: a misconfigured environment does not make it throw', () => {
    expect(resolveSelect(false, { DOCS_LIBRARIAN_JEV_RERANK: 'true' })).toBe(false);
    expect(resolveSelect(false, { DOCS_LIBRARIAN_JEV_PROVIDER: 'openrouter' })).toBe(false);
    expect(() => resolveSelect(undefined, { DOCS_LIBRARIAN_JEV_PROVIDER: 'openrouter' })).toThrow(/OPENROUTER_API_KEY/);
  });

  it('the startup line names the provider and where it came from, never a key value', () => {
    const detected = jevStartupLine({ OPENROUTER_API_KEY: 'secret-or-key' }); // ubs:ignore -- fake test fixture, not a real secret
    expect(detected).toBe('Jev selection on: provider openrouter (detected from OPENROUTER_API_KEY); searches spend Jev credit; set DOCS_LIBRARIAN_JEV_RERANK=0 to turn it off.');
    expect(jevStartupLine({ TYPESAFE_API_KEY: 'secret-ts-key' })).toContain('provider typesafe (detected from TYPESAFE_API_KEY)'); // ubs:ignore -- fake test fixture, not a real secret
    const explicit = jevStartupLine({ DOCS_LIBRARIAN_JEV_PROVIDER: 'typesafe', TYPESAFE_API_KEY: 'secret-ts-key' }); // ubs:ignore -- fake test fixture, not a real secret
    expect(explicit).toContain('provider typesafe (set by DOCS_LIBRARIAN_JEV_PROVIDER)');
    expect(explicit).not.toContain('secret');
    expect(detected).not.toContain('secret');
  });

  it('the startup line is absent when Jev is off and throws the resolver error when misconfigured', () => {
    expect(jevStartupLine({})).toBeUndefined();
    expect(jevStartupLine({ OPENROUTER_API_KEY: 'k', DOCS_LIBRARIAN_JEV_RERANK: '0' })).toBeUndefined();
    expect(() => jevStartupLine({ DOCS_LIBRARIAN_JEV_RERANK: 'true' })).toThrow(/must be 0 or 1/);
  });
});

describe('selectWithJev cache', () => {
  it('scores a row once: a second identical call sends no request', async () => {
    const fetchImpl = fakeFetch(byNumber);
    const first = await selectWithJev('q', rows(20), { env: OPENROUTER_ENV, fetchImpl });
    const second = await selectWithJev('q', rows(20), { env: OPENROUTER_ENV, fetchImpl });
    expect(fetchImpl).toHaveBeenCalledTimes(2); // 20 rows = 2 batches, first call only
    expect(second.requests).toBe(0);
    expect(second.selected).toEqual(first.selected);
  });

  it('keys the cache on the query', async () => {
    const fetchImpl = fakeFetch(byNumber);
    await selectWithJev('one', rows(3), { env: OPENROUTER_ENV, fetchImpl });
    await selectWithJev('two', rows(3), { env: OPENROUTER_ENV, fetchImpl });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });
});

describe('recorded real Jev scores (offline fixture)', () => {
  it('replays the real SwiftUI NavigationStack rows and selects the recorded winner', async () => {
    const recorded = new Map(fixture.rows.map((r, i) => [JSON.stringify(r), fixture.scores[i]]));
    const fetchImpl = fakeFetch(answerWith(r => {
      const fields = { ...r };
      delete fields.id; // the request row carries the Jev row id; the recorded rows do not
      return recorded.get(JSON.stringify(fields)) as number;
    }));
    const res = await selectWithJev(fixture.query, fixture.rows, { env: OPENROUTER_ENV, fetchImpl });
    expect(fetchImpl).toHaveBeenCalledTimes(2); // 17 rows
    expect(res.selected.map(s => fixture.rows[s.index].title)).toEqual(fixture.expectedTitles);
  });
});

// Real provider call, run by hand: DOCS_LIBRARIAN_JEV_LIVE=1 OPENROUTER_API_KEY=... npx jest tests/utils/jev-select.test.ts
// tests/setup.ts replaces global.fetch with a mock, so the live call goes through node:https.
const httpsFetch = ((url: string, init: RequestInit) =>
  new Promise<Response>((resolve, reject) => {
    const req = https.request(url, { method: 'POST', headers: init.headers as Record<string, string> }, res => {
      const chunks: Buffer[] = [];
      res.on('data', (c: Buffer) => chunks.push(c));
      res.on('end', () => resolve(new Response(Buffer.concat(chunks).toString('utf8'), {
        status: res.statusCode,
        headers: res.headers as Record<string, string>,
      })));
    });
    req.on('error', reject);
    req.end(init.body as string);
  })) as unknown as typeof fetch;

(process.env.DOCS_LIBRARIAN_JEV_LIVE === '1' ? it : it.skip)('live smoke: the real provider ranks NavigationStack first', async () => { // ubs:ignore -- compares an on/off test flag, not a secret
  // tests/setup.ts scrubs the Jev variables from process.env for every test; the by-hand run reads the frozen snapshot of the original values.
  const live = globalThis.__JEV_LIVE_ENV__;
  const env: NodeJS.ProcessEnv = { ...live, DOCS_LIBRARIAN_JEV_PROVIDER: live.DOCS_LIBRARIAN_JEV_PROVIDER ?? 'openrouter' };
  const res = await selectWithJev(fixture.query, fixture.rows, { env, fetchImpl: httpsFetch });
  expect(fixture.rows[res.selected[0].index].title).toBe('NavigationStack');
  expect(res.inputTokens).toBeGreaterThan(0);
}, 60000);

describe('match statement, query quoting and cost estimate', () => {
  it('asks the WWDC statement for source wwdc and keeps the docs statement otherwise', async () => {
    const fetchImpl = fakeFetch(byNumber);
    await selectWithJev('AsyncStream', rows(2), { env: OPENROUTER_ENV, fetchImpl, source: 'wwdc' });
    const wwdc = (JSON.parse(fetchImpl.mock.calls[0][1].body as string) as Sent).questions['r0.match'].instructions;
    expect(wwdc).toContain('This WWDC session is what a developer looking for "AsyncStream" should watch.');

    const docsFetch = fakeFetch(byNumber);
    await selectWithJev('AsyncStream', rows(2), { env: OPENROUTER_ENV, fetchImpl: docsFetch });
    const docs = (JSON.parse(docsFetch.mock.calls[0][1].body as string) as Sent).questions['r0.match'].instructions;
    expect(docs).toContain('This is the result a developer searching Apple developer documentation for "AsyncStream" wants.');
  });

  it('does not share cached scores between sources', async () => {
    const fetchImpl = fakeFetch(byNumber);
    await selectWithJev('q', rows(2), { env: OPENROUTER_ENV, fetchImpl, source: 'wwdc' });
    await selectWithJev('q', rows(2), { env: OPENROUTER_ENV, fetchImpl, source: 'docs' });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('JSON-quotes a query containing a double quote', async () => {
    const fetchImpl = fakeFetch(byNumber);
    await selectWithJev('say "hi"', rows(1), { env: OPENROUTER_ENV, fetchImpl });
    const text = (JSON.parse(fetchImpl.mock.calls[0][1].body as string) as Sent).questions['r0.match'].instructions;
    expect(text).toContain('for "say \\"hi\\"" wants.');
  });

  it('asks the cc-docs-page-headings statement to read the evidence as the page section headings', async () => {
    const fetchImpl = fakeFetch(byNumber);
    await selectWithJev('say "hi"', rows(1), { env: OPENROUTER_ENV, fetchImpl, source: 'cc-docs-page-headings' });
    const text = (JSON.parse(fetchImpl.mock.calls[0][1].body as string) as Sent).questions['r0.match'].instructions;
    expect(text).toContain(`for ${JSON.stringify('say "hi"')} should read.`);
    expect(text).toContain('its "evidence" lists the page section headings in document order, after "Sections: ", separated by "; ".');
  });

  it('estimates the cost from input tokens when the provider reports none, and says so', async () => {
    const noCost: Handler = body => {
      const answers: Record<string, unknown> = {};
      body.state.rows.forEach(r => {
        answers[String(r.id) + '.match'] = { type: 'noul', noul: 0.9 };
      });
      return new Response(JSON.stringify({ answers, usage: { input_tokens: 1000000 } }), { status: 200 });
    };
    const res = await selectWithJev('q', rows(3), { env: OPENROUTER_ENV, fetchImpl: fakeFetch(noCost) });
    expect(res.costUsd).toBeCloseTo(0.042);
    expect(res.costEstimated).toBe(true);
  });

  it('does not flag a provider-reported cost as estimated', async () => {
    const res = await selectWithJev('q', rows(3), { env: OPENROUTER_ENV, fetchImpl: fakeFetch(byNumber) });
    expect(res.costEstimated).toBe(false);
  });
});
