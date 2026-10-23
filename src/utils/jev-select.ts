/**
 * Jev semantic selection: narrow a large candidate list to the 1-5 rows that best match a query.
 *
 * Ported in design from jgrep's `--rows` mode (https://github.com/kyu1204/jgrep, MIT, npm `jevgrep`):
 * rows batched 16 per System One request, one `noul` question per row, full-jitter retries.
 * Fail fast by design: any batch failure after its retries fails the whole selection, because a
 * partially scored candidate set makes top-k unsound. No unranked fallback.
 */

import { createHash } from 'node:crypto';
import { JEV_CONFIG, WIDE_RECALL_CONFIG } from './constants.js';
import { jevScoreCache } from './cache.js';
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
}

export interface JevOptions {
  maxResults?: number;
  /** Which match statement to ask: Apple documentation results (default) or WWDC sessions. */
  source?: JevSource;
  env?: NodeJS.ProcessEnv;
  fetchImpl?: typeof fetch;
  /** When it aborts, no worker starts another batch; the call then fails with the abort reason. */
  signal?: AbortSignal;
  sleep?: (ms: number) => Promise<void>;
}

type ProviderName = keyof typeof JEV_CONFIG.PROVIDERS;
interface Backend { name: ProviderName; url: string; model: string; apiKey: string }
interface BatchOutcome { scores: number[]; inputTokens: number; costUsd: number; costEstimated: boolean }

// One constant, measured on real rows (see TRDD-UM1PQWDB). postBatch adds jgrep's per-row
// "Look only at the row with id" prefix verbatim.
export type JevSource = 'docs' | 'wwdc' | 'cc-docs' | 'cc-docs-section';

// JSON.stringify quotes the query so a `"` inside it cannot break the instruction.
export const matchStatement = (query: string, source: JevSource = 'docs'): string =>
  source === 'wwdc'
    ? `This WWDC session is what a developer looking for ${JSON.stringify(query)} should watch.`
    : source === 'cc-docs-section'
      ? `This section of a Claude Code documentation page is what a developer looking for ${JSON.stringify(query)} should read. Its "title" is a breadcrumb ending in "window N/M", its "evidence" is part of that section's text, and its "topics" value is a list of the page's topic paths, separated by " | " (the first one is the primary path).`
      : source === 'cc-docs'
        ? `This Claude Code documentation page is what a developer looking for ${JSON.stringify(query)} should read. Its "topics" value is a list of the topic paths the page is filed under, separated by " | " (the first one is the primary path).`
        : `This is the result a developer searching Apple developer documentation for ${JSON.stringify(query)} wants.`;

const RETRYABLE = new Set([408, 429, 500, 502, 503, 504, 529]);
const NO_ESCAPE = 'Retry with select: false to get the unfiltered results.';

export function isJevEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return env[JEV_CONFIG.ENABLE_ENV] === '1';
}

/**
 * Resolves a tool's `select` argument: explicit true while Jev is not enabled is an error
 * (never a silent unranked result); undefined follows the env switch.
 */
export function resolveSelect(select: boolean | undefined, env: NodeJS.ProcessEnv = process.env): boolean {
  const enabled = isJevEnabled(env);
  if (select === true && !enabled) {
    throw jevError(
      ErrorType.INVALID_INPUT,
      `select: true requires ${JEV_CONFIG.ENABLE_ENV}=1 and ${JEV_CONFIG.PROVIDER_ENV} to be set.`,
      ['Omit select, or set select: false.'],
    );
  }
  return select ?? enabled;
}

function jevError(type: ErrorType, message: string, suggestions: string[] = [NO_ESCAPE]): AppError {
  return new AppError({ type, message: `Jev selection failed: ${message}`, suggestions });
}

function resolveBackend(env: NodeJS.ProcessEnv): Backend {
  const name = env[JEV_CONFIG.PROVIDER_ENV]?.trim();
  if (!name || !(name in JEV_CONFIG.PROVIDERS)) {
    const choices = Object.keys(JEV_CONFIG.PROVIDERS).join('|');
    throw jevError(
      ErrorType.INVALID_INPUT,
      `${JEV_CONFIG.ENABLE_ENV}=1 requires ${JEV_CONFIG.PROVIDER_ENV} to be one of ${choices} ` +
        `(got ${name ? `"${name}"` : 'nothing'}).`,
    );
  }
  const provider = JEV_CONFIG.PROVIDERS[name as ProviderName];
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
  return { name: name as ProviderName, url, model: provider.model, apiKey };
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
  sleep: (ms: number) => Promise<void>,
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
    try {
      const res = await fetchImpl(backend.url, {
        method: 'POST',
        headers,
        body,
        signal: AbortSignal.timeout(Math.max(1, Math.floor(Math.min(JEV_CONFIG.ATTEMPT_TIMEOUT_MS, remaining)))),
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
      if (err instanceof AppError) {
        throw err;
      }
      detail = err instanceof Error ? err.message : String(err); // network error or per-attempt abort: retryable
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
    await sleep(delay);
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
  for (const cand of sorted.slice(1, maxResults)) {
    const prev = selected[selected.length - 1];
    const tooLow = cand.score < best.score * JEV_CONFIG.RELATIVE_CUTOFF;
    const bigGap = prev !== undefined && prev.score - cand.score > JEV_CONFIG.MAX_GAP;
    if (tooLow || bigGap) {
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

export async function selectWithJev(query: string, candidates: JevRow[], opts: JevOptions = {}): Promise<JevResult> {
  const maxResults = Math.min(Math.max(opts.maxResults ?? JEV_CONFIG.DEFAULT_MAX_RESULTS, 1), JEV_CONFIG.MAX_RESULTS);
  const backend = resolveBackend(opts.env ?? process.env);
  const fetchImpl = opts.fetchImpl ?? globalThis.fetch; // resolved per call: tests replace global.fetch
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms)));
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
      opts.signal?.throwIfAborted();
      const b = next++;
      const idx = batches[b];
      try {
        const out = await postBatch(idx.map(i => rows[i]), statement, backend, fetchImpl, sleep);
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

  const picked = pickTop(scores, maxResults);
  const best = picked.selected[0]?.score;
  return {
    ...picked,
    weakMatch: !picked.noStrongMatch && best !== undefined && best < JEV_CONFIG.WEAK_MATCH,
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
export function formatJevUsage(jev: JevResult | undefined): string {
  if (jev === undefined) {
    return 'Jev: not called';
  }
  if (jev.requests === 0) {
    return 'Jev: 0 requests (all scores cached)';
  }
  const requests = `${jev.requests} request${jev.requests === 1 ? '' : 's'}`;
  return `Jev: ${requests}, ${groupThousands(jev.inputTokens)} input tokens, $${jev.costUsd.toFixed(4)}${jev.costEstimated ? ' (estimated)' : ''}`;
}
