/**
 * Jev semantic selection: narrow a large candidate list to the 1-5 rows that best match a query.
 *
 * Ported in design from jgrep's `--rows` mode (https://github.com/kyu1204/jgrep, MIT, npm `jevgrep`):
 * rows batched 16 per System One request, one `noul` question per row, full-jitter retries.
 * Fail fast by design: any batch failure after its retries fails the whole selection, because a
 * partially scored candidate set makes top-k unsound. No unranked fallback: when the provider fails, llm-ext scores a
 * shortlist (llm-ext-rank.ts) and the usage line says so; when that fails too, the selection fails.
 */

import { createHash } from 'node:crypto';
import { JEV_CONFIG, LLM_EXT_CONFIG, WIDE_RECALL_CONFIG } from './constants.js';
import { jevScoreCache } from './cache.js';
import { isLlmExtAllowed, rankWithLlmExt, shortlist, type RankTexts } from './llm-ext-rank.js';
import { AppError, ErrorType } from '../types/error.js';

/** Explicit fields only: never spread a domain object, an `id` field would overwrite the Jev row id. */
export interface JevRow {
  title: string;
  summary?: string;
  url?: string;
  topics?: string;
  evidence?: string;
}

export interface JevSelection {
  /** Index into the candidate array passed in. */
  index: number;
  score: number;
}

export interface JevResult {
  /** Best first, 1..maxResults entries. */
  selected: JevSelection[];
  /** True when the best score is below NO_STRONG_MATCH: `selected` is then the single best row. */
  noStrongMatch: boolean;
  /** True when the best score is below WEAK_MATCH but not below NO_STRONG_MATCH: related, not a confident answer. */
  weakMatch: boolean;
  /** Candidates actually scored (after the WIDE_RECALL_CONFIG.MAX_CANDIDATES cut). */
  scored: number;
  /** Per-candidate score, same order as the input. */
  scores: number[];
  requests: number;
  inputTokens: number;
  costUsd: number;
  /** True when at least one batch reported no cost and it was estimated from inputTokens. */
  costEstimated: boolean;
  /** Set when the provider failed and llm-ext scored a shortlist instead: what happened, for the usage line. Rows outside it have score 0. */
  fallback?: string;
}

export interface JevOptions {
  maxResults?: number;
  /** Which match statement to ask: Apple documentation results (default) or WWDC sessions. */
  source?: JevSource;
  env?: NodeJS.ProcessEnv;
  fetchImpl?: typeof fetch;
  /** When it aborts, no worker starts another batch; the call then fails with the abort reason. */
  signal?: AbortSignal;
  /** Receives the caller's signal so a timer-based sleep can clear itself when the call aborts (TRDD-3MEZ7S9S). */
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
  /** Test seam for the llm-ext fallback; the default runs the llm-ext command unless the user turned it off. */
  rankFallback?: RankTexts;
}

type ProviderName = keyof typeof JEV_CONFIG.PROVIDERS;
interface Backend { name: ProviderName; url: string; model: string; apiKey: string; /** Why this provider was chosen, for the startup line; never holds a key value. */ from: string }
interface BatchOutcome { scores: number[]; inputTokens: number; costUsd: number; costEstimated: boolean }

// One constant, measured on real rows (see TRDD-UM1PQWDB). postBatch adds jgrep's per-row
// "Look only at the row with id" prefix verbatim.
export type JevSource = 'docs' | 'wwdc' | 'cc-docs' | 'cc-docs-page-headings' | 'cc-docs-section' | 'cc-changelog-block';

// JSON.stringify quotes the query so a `"` inside it cannot break the instruction.
export const matchStatement = (query: string, source: JevSource = 'docs'): string =>
  source === 'wwdc'
    ? `This WWDC session is what a developer looking for ${JSON.stringify(query)} should watch.`
    : source === 'cc-changelog-block'
      ? `This version of the Claude Code changelog is what a developer looking for ${JSON.stringify(query)} should read. Its "title" names the version and ends in "window N/M" (a long version is split into windows), its "summary" is the release date, and its "evidence" is part of that version's release notes.`
      : source === 'cc-docs-section'
        ? `This section of a Claude Code documentation page is what a developer looking for ${JSON.stringify(query)} should read. Its "title" is a breadcrumb ending in "window N/M", its "evidence" is part of that section's text, and its "topics" value is a list of the page's topic paths, separated by " | " (the first one is the primary path).`
        : source === 'cc-docs-page-headings'
          ? `This Claude Code documentation page is what a developer looking for ${JSON.stringify(query)} should read. Its "topics" value is a list of the topic paths the page is filed under, separated by " | " (the first one is the primary path), and its "evidence" lists the page section headings in document order, after "Sections: ", separated by "; ".`
          : source === 'cc-docs'
            ? `This Claude Code documentation page is what a developer looking for ${JSON.stringify(query)} should read. Its "topics" value is a list of the topic paths the page is filed under, separated by " | " (the first one is the primary path).`
            : `This is the result a developer searching Apple developer documentation for ${JSON.stringify(query)} wants.`;

const RETRYABLE = new Set([408, 429, 500, 502, 503, 504, 529]);
const NO_ESCAPE = 'Retry with select: false to get the unfiltered results.';

/**
 * Resolves a tool's `select` argument: explicit true while Jev is off is an error
 * (never a silent unranked result); undefined follows the resolver (on when a backend is found).
 */
export function resolveSelect(select: boolean | undefined, env: NodeJS.ProcessEnv = process.env): boolean {
  // WHY first: select:false is the escape hatch every error message points to, so it must work on a misconfigured
  // environment (e.g. RERANK=true) and must never reach the resolver or Jev.
  if (select === false) {
    return false;
  }
  const enabled = resolveJevBackend(env) !== undefined;
  if (select === true && !enabled) {
    throw jevError(
      ErrorType.INVALID_INPUT,
      `select: true needs Jev, which is off: ${JEV_OFF_REASON}.`,
      ['Omit select, or set select: false.'],
    );
  }
  return select ?? enabled;
}

class JevError extends AppError {}

/** True when the ranking service gave no answer; false for a wrong configuration, a caller's abort and every other error. */
export const isJevOutage = (error: unknown): error is AppError => error instanceof JevError && error.type !== ErrorType.INVALID_INPUT;

function jevError(type: ErrorType, message: string, suggestions: string[] = [NO_ESCAPE]): AppError {
  return new JevError({ type, message: `Jev selection failed: ${message}`, suggestions });
}

// Why the resolver says "off": shared by every error that reports it, so each message stays true for the paths that raise it.
export const JEV_OFF_REASON =
  `${JEV_CONFIG.ENABLE_ENV}=0 turns it off, or no provider key was found ` +
  `(set ${JEV_CONFIG.PROVIDER_ENV} and its key, or ${JEV_CONFIG.PROVIDERS.openrouter.keyEnv} or ${JEV_CONFIG.PROVIDERS.typesafe.keyEnv})`;

/**
 * THE one Jev resolver, used by every caller (resolveSelect, selectWithJev, Claude Code docs search).
 * Returns the backend to use, or undefined when Jev is off; throws on a misconfiguration.
 * WHY: user decision 2026-10-27: Jev is on by default when a key is found; DOCS_LIBRARIAN_JEV_RERANK=0 is the off switch.
 * Order: RERANK (0 = off, 1 = require a backend, other = error) -> explicit PROVIDER (gateway is only ever explicit)
 * -> auto-detect openrouter, then typesafe, by their key.
 */
export function resolveJevBackend(env: NodeJS.ProcessEnv = process.env): Backend | undefined {
  const rerank = env[JEV_CONFIG.ENABLE_ENV]?.trim() || undefined;
  if (rerank !== undefined && rerank !== '0' && rerank !== '1') {
    throw jevError(ErrorType.INVALID_INPUT, `${JEV_CONFIG.ENABLE_ENV} must be 0 or 1 (got "${rerank}").`);
  }
  if (rerank === '0') {
    return undefined;
  }
  const explicit = env[JEV_CONFIG.PROVIDER_ENV]?.trim();
  let name: ProviderName | undefined;
  let from: string;
  if (explicit) {
    if (!(explicit in JEV_CONFIG.PROVIDERS)) {
      const choices = Object.keys(JEV_CONFIG.PROVIDERS).join('|');
      throw jevError(ErrorType.INVALID_INPUT, `${JEV_CONFIG.PROVIDER_ENV} must be one of ${choices} (got "${explicit}").`);
    }
    name = explicit as ProviderName;
    from = `set by ${JEV_CONFIG.PROVIDER_ENV}`;
  } else {
    name = (['openrouter', 'typesafe'] as const).find(n => env[JEV_CONFIG.PROVIDERS[n].keyEnv]?.trim());
    from = name === undefined ? '' : `detected from ${JEV_CONFIG.PROVIDERS[name].keyEnv}`;
  }
  if (name === undefined) {
    if (rerank === '1') {
      throw jevError(
        ErrorType.INVALID_INPUT,
        `${JEV_CONFIG.ENABLE_ENV}=1 needs a provider: set ${JEV_CONFIG.PROVIDER_ENV} and its key, ` +
          `or ${JEV_CONFIG.PROVIDERS.openrouter.keyEnv} or ${JEV_CONFIG.PROVIDERS.typesafe.keyEnv}.`,
      );
    }
    return undefined;
  }
  const provider = JEV_CONFIG.PROVIDERS[name];
  const apiKey = env[provider.keyEnv]?.trim();
  if (!apiKey) {
    throw jevError(ErrorType.INVALID_INPUT, `provider "${name}" needs ${provider.keyEnv} to be set.`);
  }
  let url: string = provider.url;
  if (name === 'gateway') {
    url = env[JEV_CONFIG.GATEWAY_URL_ENV]?.trim() ?? '';
    if (!url) {
      throw jevError(
        ErrorType.INVALID_INPUT,
        `provider "gateway" needs ${JEV_CONFIG.GATEWAY_URL_ENV} (the full System One endpoint).`,
      );
    }
  }
  return { name, url, model: provider.model, apiKey, from };
}

const cacheKey = (model: string, statement: string, row: JevRow): string =>
  createHash('sha256').update(`${model}\0${statement}\0${JSON.stringify(row)}`).digest('hex');

/** Retry-After in ms: delta-seconds or an HTTP date; undefined when absent or unparsable. */
function parseRetryAfter(raw: string | null): number | undefined {
  if (!raw) {
    return undefined;
  }
  const secs = Number(raw);
  if (Number.isFinite(secs)) {
    return Math.max(0, secs * 1000);
  }
  const at = Date.parse(raw);
  return Number.isNaN(at) ? undefined : Math.max(0, at - Date.now());
}

function parseBatch(text: string, n: number, backend: Backend): BatchOutcome {
  const malformed = (why: string): AppError =>
    jevError(ErrorType.API_ERROR, `${backend.name} returned a malformed response (${why}): ${text.slice(0, 300)}`);
  let parsed: {
    answers?: Record<string, { noul?: unknown } | undefined>;
    usage?: { input_tokens?: number; cost?: number };
    cost?: number;
    cost_usd?: number;
  };
  try {
    parsed = JSON.parse(text) as typeof parsed;
  } catch {
    throw malformed('not JSON');
  }
  if (parsed === null || typeof parsed !== 'object' || typeof parsed.answers !== 'object' || parsed.answers === null) {
    throw malformed('no answers object');
  }
  const scores: number[] = [];
  for (let i = 0; i < n; i++) {
    const p = parsed.answers[`r${i}.match`]?.noul;
    if (typeof p !== 'number' || Number.isNaN(p)) {
      throw malformed(`answer r${i}.match missing`);
    }
    scores.push(p);
  }
  const inputTokens = parsed.usage?.input_tokens ?? 0;
  const reported = [parsed.cost, parsed.usage?.cost, parsed.cost_usd].find((c): c is number => typeof c === 'number');
  // Never report 0 as if free: with no provider cost, estimate from tokens at jgrep's default price.
  const costUsd = reported ?? (inputTokens * JEV_CONFIG.DEFAULT_PRICE_PER_MTOK) / 1e6;
  return { scores, inputTokens, costUsd, costEstimated: reported === undefined };
}

async function postBatch(
  rows: JevRow[],
  statement: string,
  backend: Backend,
  fetchImpl: typeof fetch,
  sleep: (ms: number, signal?: AbortSignal) => Promise<void>,
  signal?: AbortSignal,
): Promise<BatchOutcome> {
  const questions: Record<string, unknown> = {};
  rows.forEach((_, i) => {
    questions[`r${i}.match`] = { type: 'noul', instructions: `Look only at the row with id "r${i}". ${statement}` };
  });
  const body = JSON.stringify({
    model: backend.model,
    // id LAST: a stray `id` field on a row must never replace the Jev row id (answers would come back keyed wrongly).
    state: { rows: rows.map((r, i) => ({ ...r, id: `r${i}` })) },
    questions,
  });
  // Not httpClient: its Safari headers, 5-slot global limiter and Apple rate budget are for Apple endpoints.
  const headers = {
    Authorization: `Bearer ${backend.apiKey}`,
    'Content-Type': 'application/json',
    'X-Title': JEV_CONFIG.APP_TITLE,
  };
  const deadline = Date.now() + JEV_CONFIG.BATCH_DEADLINE_MS;
  const timedOut = (why: string): AppError =>
    jevError(
      ErrorType.TIMEOUT,
      `${backend.name} batch deadline (${JEV_CONFIG.BATCH_DEADLINE_MS} ms, retries included) exceeded: ${why}`,
    );

  for (let attempt = 0; ; attempt++) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) {
      throw timedOut(`before attempt ${attempt + 1}`);
    }
    let detail: string;
    let retryAfterMs: number | undefined;
    // WHY (TRDD-3MEZ7S9S): the caller's signal must reach the request itself, not only the check between batches,
    // or an aborted search / expired deadline leaves up to MAX_CONCURRENT_BATCHES requests running and billed.
    throwIfCallerAborted(signal);
    const attemptTimeout = attemptSignal(Math.min(JEV_CONFIG.ATTEMPT_TIMEOUT_MS, remaining), signal);
    try {
      const res = await fetchImpl(backend.url, {
        method: 'POST',
        headers,
        body,
        signal: attemptTimeout.signal,
      });
      const text = await res.text();
      if (res.ok) {
        return parseBatch(text, rows.length, backend);
      }
      detail = `HTTP ${res.status}: ${text.slice(0, 300)}`;
      if (!RETRYABLE.has(res.status)) {
        const authHint = res.status === 401 || res.status === 403;
        throw jevError(ErrorType.API_ERROR, `${backend.name} ${detail}`, [
          authHint ? `Check ${JEV_CONFIG.PROVIDERS[backend.name].keyEnv}.` : 'Check the provider account and request.',
          NO_ESCAPE,
        ]);
      }
      retryAfterMs = parseRetryAfter(res.headers.get('retry-after'));
    } catch (err) {
      // WHY (TRDD-3MEZ7S9S): a caller abort surfaces from fetch as an AbortError; it is the caller's reason, never a retryable provider failure.
      throwIfCallerAborted(signal);
      if (err instanceof AppError) {
        throw err;
      }
      detail = err instanceof Error ? err.message : String(err); // network error or per-attempt abort: retryable
    } finally {
      attemptTimeout.dispose();
    }
    if (attempt >= JEV_CONFIG.MAX_RETRIES) {
      throw jevError(ErrorType.API_ERROR, `${backend.name} ${detail} (after ${attempt + 1} attempts)`);
    }
    const jitter = Math.random() * Math.min(JEV_CONFIG.RETRY_CAP_MS, JEV_CONFIG.RETRY_BASE_MS * 2 ** attempt);
    const delay = retryAfterMs ?? jitter;
    // A wait that cannot fit in the deadline is a failure now, not a sleep to the deadline and then a failure.
    if (delay >= deadline - Date.now()) {
      throw timedOut(`next retry in ${Math.round(delay)} ms does not fit (${detail})`);
    }
    await sleepUnlessAborted(sleep, delay, signal);
  }
}

/**
 * Per-attempt timeout, combined with the caller's signal when there is one (TRDD-3MEZ7S9S).
 * WHY a setTimeout controller, not AbortSignal.timeout: its internal timer cannot be driven by fake timers, so a test
 * could never prove the timeout aborts the request, and it cannot be cleared once the attempt has finished.
 */
function attemptSignal(timeoutMs: number, signal?: AbortSignal): { signal: AbortSignal; dispose: () => void } {
  const controller = new AbortController();
  const ms = Math.max(1, Math.floor(timeoutMs));
  const timer = setTimeout(() => controller.abort(timeoutError(ms)), ms);
  return {
    signal: signal === undefined ? controller.signal : AbortSignal.any([controller.signal, signal]),
    dispose: () => clearTimeout(timer),
  };
}
/** Named like the reason of AbortSignal.timeout. */
function timeoutError(ms: number): Error {
  const error = new Error(`The operation timed out after ${ms} ms`);
  error.name = 'TimeoutError';
  return error;
}
/**
 * The caller's abort reason as an Error. WHY (TRDD-3MEZ7S9S): AbortController.abort('text') makes the reason a
 * non-Error; rethrowing it raw breaks the only-throw-error contract and loses the type the tool layer reports.
 * An Error or DOMException (e.g. AbortSignal.timeout) passes through unchanged so callers still see their own reason.
 */
function callerAbortError(signal: AbortSignal): Error {
  const reason: unknown = signal.reason;
  // By shape, not only instanceof: in jest's sandbox a DOMException is not an Error subclass.
  const isErrorLike = typeof reason === 'object' && reason !== null && 'name' in reason && 'message' in reason;
  if (reason instanceof Error || isErrorLike) {
    return reason as Error;
  }
  const text = String(reason);
  return jevError(/timeout|timed out|deadline/i.test(text) ? ErrorType.TIMEOUT : ErrorType.UNKNOWN, `cancelled by the caller: ${text}`);
}
function throwIfCallerAborted(signal: AbortSignal | undefined): void {
  if (signal?.aborted) {
    throw callerAbortError(signal);
  }
}
/**
 * Default retry sleep. WHY the signal (TRDD-3MEZ7S9S): racing a plain setTimeout against the abort left the timer
 * armed for up to RETRY_CAP_MS after the call had already failed, keeping the event loop alive; here the abort clears it.
 */
function timerSleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(callerAbortError(signal));
      return;
    }
    const onAbort = (): void => {
      clearTimeout(timer);
      reject(callerAbortError(signal as AbortSignal));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}
/** Retry sleep that ends the moment the caller aborts, then raises the caller's reason (TRDD-3MEZ7S9S). */
async function sleepUnlessAborted(
  sleep: (ms: number, signal?: AbortSignal) => Promise<void>,
  ms: number,
  signal: AbortSignal | undefined,
): Promise<void> {
  if (signal === undefined) {
    await sleep(ms);
    return;
  }
  throwIfCallerAborted(signal);
  let onAbort: (() => void) | undefined;
  const aborted = new Promise<never>((_, reject) => {
    onAbort = () => reject(callerAbortError(signal));
    signal.addEventListener('abort', onAbort, { once: true });
  });
  try {
    // The race still ends an injected sleep that ignores the signal; the signal lets a timer-based one clear itself.
    await Promise.race([sleep(ms, signal), aborted]);
  } finally {
    if (onAbort) {
      signal.removeEventListener('abort', onAbort);
    }
  }
}
/** Relative cutoff, gap stop and no-strong-match rule over scores (see TRDD-UM1PQWDB). */
export function pickTop(scores: number[], maxResults: number): { selected: JevSelection[]; noStrongMatch: boolean } {
  const sorted = scores
    .map((score, index) => ({ index, score }))
    .sort((a, b) => b.score - a.score || a.index - b.index);
  const best = sorted[0];
  if (!best) {
    return { selected: [], noStrongMatch: false };
  }
  if (best.score < JEV_CONFIG.NO_STRONG_MATCH) {
    return { selected: [best], noStrongMatch: true };
  }
  const selected = [best];
  // NO_STRONG_MATCH is a floor for every row: with a best score of 0.50, half of it would let 0.27 through (TRDD-BMP1UIS8).
  const lowest = Math.max(best.score * JEV_CONFIG.RELATIVE_CUTOFF, JEV_CONFIG.NO_STRONG_MATCH);
  for (const cand of sorted.slice(1, maxResults)) {
    const prev = selected[selected.length - 1];
    const bigGap = prev !== undefined && prev.score - cand.score > JEV_CONFIG.MAX_GAP;
    if (cand.score < lowest || bigGap) {
      break;
    }
    selected.push(cand);
  }
  return { selected, noStrongMatch: false };
}

/**
 * Apple-docs selection: the caller's direct #1 (candidate index 0) always comes first, Jev's picks fill the
 * remaining maxResults-1 slots in score order. WHY: in the 20-query evaluation
 * (reports/eval/20261001_235754+0200-jev-vs-direct.md) the direct #1 was the target in 9/10 Apple-docs
 * queries and Jev dropped it in 3/10 (e.g. AVAudioPlayer for "play a sound effect in a game").
 * WWDC selection is not pinned: Jev won there 8/8 vs 5/8 in the top 5.
 */
export function pinDirectTop(jev: JevResult, maxResults?: number): JevSelection[] {
  const cap = Math.min(Math.max(maxResults ?? JEV_CONFIG.DEFAULT_MAX_RESULTS, 1), JEV_CONFIG.MAX_RESULTS);
  const rest = jev.selected.filter(s => s.index !== 0).slice(0, cap - 1);
  return [{ index: 0, score: jev.scores[0] }, ...rest];
}

/**
 * Scores the candidates with Jev and picks the best. When the provider fails (no credit, offline, any error), llm-ext scores a
 * shortlist instead; a wrong configuration or a caller's abort is never answered that way.
 */
export async function selectWithJev(query: string, candidates: JevRow[], opts: JevOptions = {}): Promise<JevResult> {
  try {
    return await scoreWithJev(query, candidates, opts);
  } catch (error) {
    throwIfCallerAborted(opts.signal);
    const rank = opts.rankFallback ?? (isLlmExtAllowed() ? rankWithLlmExt : undefined);
    if (rank === undefined || !isJevOutage(error)) {
      throw error;
    }
    return await scoreWithLlmExt(query, candidates, opts, rank, error);
  }
}

async function scoreWithLlmExt(query: string, candidates: JevRow[], opts: JevOptions, rank: RankTexts, jevFailure: AppError): Promise<JevResult> {
  const rows = candidates.slice(0, WIDE_RECALL_CONFIG.MAX_CANDIDATES);
  const texts = rows.map(({ title, topics, summary, evidence, url }) =>
    [title, topics, summary, evidence, url].filter(Boolean).join('\n').slice(0, LLM_EXT_CONFIG.MAX_ROW_CHARS));
  const asked = shortlist(query, texts, LLM_EXT_CONFIG.MAX_ROWS);
  const scores = new Array<number>(rows.length).fill(0);
  try {
    const answers = await rank(query, asked.map((index) => texts[index]), opts.signal);
    asked.forEach((index, position) => {
      scores[index] = answers[position];
    });
  } catch (error) {
    throwIfCallerAborted(opts.signal);
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      throw jevFailure; // llm-ext is not installed
    }
    const reason = error instanceof Error ? error.message : String(error);
    throw new JevError({ type: jevFailure.type, message: `${jevFailure.message} The llm-ext fallback failed too: ${reason}.`, suggestions: jevFailure.suggestions });
  }
  return {
    ...selectionOf(scores, opts.maxResults),
    scored: asked.length,
    scores,
    requests: 0,
    inputTokens: 0,
    costUsd: 0,
    costEstimated: false,
    fallback: `not available (${jevFailure.message}); llm-ext scored ${asked.length} of ${rows.length} candidates, chosen by the words they share with the query`,
  };
}

function selectionOf(scores: number[], maxResults: number | undefined): Pick<JevResult, 'selected' | 'noStrongMatch' | 'weakMatch'> {
  const picked = pickTop(scores, Math.min(Math.max(maxResults ?? JEV_CONFIG.DEFAULT_MAX_RESULTS, 1), JEV_CONFIG.MAX_RESULTS));
  const best = picked.selected[0]?.score;
  return { ...picked, weakMatch: !picked.noStrongMatch && best !== undefined && best < JEV_CONFIG.WEAK_MATCH };
}

async function scoreWithJev(query: string, candidates: JevRow[], opts: JevOptions): Promise<JevResult> {
  const backend = resolveJevBackend(opts.env ?? process.env);
  if (backend === undefined) {
    throw jevError(ErrorType.INVALID_INPUT, `Jev is off: ${JEV_OFF_REASON}.`, ['Set select: false to skip Jev.']);
  }
  const fetchImpl = opts.fetchImpl ?? globalThis.fetch; // resolved per call: tests replace global.fetch
  const sleep = opts.sleep ?? timerSleep;
  const statement = matchStatement(query, opts.source);
  // Recall cut, not a selection fallback: the caller's own ranking decides which 1024 survive.
  const rows = candidates.slice(0, WIDE_RECALL_CONFIG.MAX_CANDIDATES);

  const scores: number[] = new Array<number>(rows.length).fill(NaN);
  const misses: number[] = [];
  rows.forEach((row, i) => {
    const hit = jevScoreCache.get<number>(cacheKey(backend.model, statement, row));
    if (hit === undefined) {
      misses.push(i);
    } else {
      scores[i] = hit;
    }
  });

  const batches: number[][] = [];
  for (let i = 0; i < misses.length; i += JEV_CONFIG.BATCH_SIZE) {
    batches.push(misses.slice(i, i + JEV_CONFIG.BATCH_SIZE));
  }
  // Semaphore: MAX_CONCURRENT_BATCHES workers pull the next batch until none is left. Scores are written by row
  // index and outcomes by batch position, so the result is identical to a sequential run. After the first failure
  // no worker starts another batch (fail fast: no point spending on a selection that is already lost).
  const outcomes: BatchOutcome[] = new Array<BatchOutcome>(batches.length);
  let next = 0;
  let failed = false;
  const worker = async (): Promise<void> => {
    while (!failed && next < batches.length) {
      // WHY throw: an abort must not yield a partial score table that pickTop would rank as if complete.
      throwIfCallerAborted(opts.signal);
      const b = next++;
      const idx = batches[b];
      try {
        const out = await postBatch(idx.map(i => rows[i]), statement, backend, fetchImpl, sleep, opts.signal);
        idx.forEach((rowIdx, j) => {
          scores[rowIdx] = out.scores[j];
          jevScoreCache.set(cacheKey(backend.model, statement, rows[rowIdx]), out.scores[j]);
        });
        outcomes[b] = out;
      } catch (err) {
        failed = true;
        throw err;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(JEV_CONFIG.MAX_CONCURRENT_BATCHES, batches.length) }, worker));

  return {
    ...selectionOf(scores, opts.maxResults),
    scored: rows.length,
    scores,
    requests: batches.length,
    inputTokens: outcomes.reduce((a, o) => a + o.inputTokens, 0),
    costUsd: outcomes.reduce((a, o) => a + o.costUsd, 0),
    costEstimated: outcomes.some(o => o.costEstimated),
  };
}

const groupThousands = (n: number): string => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

/** One-line Jev cost for the tool output; undefined jev = the route never called Jev (e.g. maxResults 1). */
export function formatJevUsage(jev: Pick<JevResult, 'requests' | 'inputTokens' | 'costUsd' | 'costEstimated' | 'fallback'> | undefined): string {
  if (jev === undefined) {
    return 'Jev: not called';
  }
  // Requests beside a fallback: the first pass of a search was answered and paid for before the service failed.
  const failure = jev.fallback === undefined ? '' : `; then ${jev.fallback}`;
  if (jev.requests === 0 && jev.fallback !== undefined) {
    return `Jev: ${jev.fallback}`;
  }
  if (jev.requests === 0) {
    return 'Jev: 0 requests (all scores cached)';
  }
  const requests = `${jev.requests} request${jev.requests === 1 ? '' : 's'}`;
  return `Jev: ${requests}, ${groupThousands(jev.inputTokens)} input tokens, $${jev.costUsd.toFixed(4)}${jev.costEstimated ? ' (estimated)' : ''}${failure}`;
}
