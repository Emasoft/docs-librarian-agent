import { createHash } from "node:crypto";
import { JEV_CONFIG, LLM_EXT_CONFIG, WIDE_RECALL_CONFIG } from "./constants.js";
import { jevScoreCache } from "./cache.js";
import { isLlmExtAllowed, rankWithLlmExt, shortlist } from "./llm-ext-rank.js";
import { AppError, ErrorType } from "../types/error.js";
const matchStatement = (query, source = "docs") => source === "wwdc" ? `This WWDC session is what a developer looking for ${JSON.stringify(query)} should watch.` : source === "cc-changelog-block" ? `This version of the Claude Code changelog is what a developer looking for ${JSON.stringify(query)} should read. Its "title" names the version and ends in "window N/M" (a long version is split into windows), its "summary" is the release date, and its "evidence" is part of that version's release notes.` : source === "cc-docs-section" ? `This section of a Claude Code documentation page is what a developer looking for ${JSON.stringify(query)} should read. Its "title" is a breadcrumb ending in "window N/M", its "evidence" is part of that section's text, and its "topics" value is a list of the page's topic paths, separated by " | " (the first one is the primary path).` : source === "cc-docs-page-headings" ? `This Claude Code documentation page is what a developer looking for ${JSON.stringify(query)} should read. Its "topics" value is a list of the topic paths the page is filed under, separated by " | " (the first one is the primary path), and its "evidence" lists the page section headings in document order, after "Sections: ", separated by "; ".` : source === "cc-docs" ? `This Claude Code documentation page is what a developer looking for ${JSON.stringify(query)} should read. Its "topics" value is a list of the topic paths the page is filed under, separated by " | " (the first one is the primary path).` : `This is the result a developer searching Apple developer documentation for ${JSON.stringify(query)} wants.`;
const RETRYABLE = /* @__PURE__ */ new Set([408, 429, 500, 502, 503, 504, 529]);
const NO_ESCAPE = "Retry with select: false to get the unfiltered results.";
function resolveSelect(select, env = process.env) {
  if (select === false) {
    return false;
  }
  const enabled = resolveJevBackend(env) !== void 0;
  if (select === true && !enabled) {
    throw jevError(
      ErrorType.INVALID_INPUT,
      `select: true needs Jev, which is off: ${JEV_OFF_REASON}.`,
      ["Omit select, or set select: false."]
    );
  }
  return select ?? enabled;
}
class JevError extends AppError {
}
const isJevOutage = (error) => error instanceof JevError && error.type !== ErrorType.INVALID_INPUT;
function jevError(type, message, suggestions = [NO_ESCAPE]) {
  return new JevError({ type, message: `Jev selection failed: ${message}`, suggestions });
}
const JEV_OFF_REASON = `${JEV_CONFIG.ENABLE_ENV}=0 turns it off, or no provider key was found (set ${JEV_CONFIG.PROVIDER_ENV} and its key, or ${JEV_CONFIG.PROVIDERS.openrouter.keyEnv} or ${JEV_CONFIG.PROVIDERS.typesafe.keyEnv})`;
function resolveJevBackend(env = process.env) {
  const rerank = env[JEV_CONFIG.ENABLE_ENV]?.trim() || void 0;
  if (rerank !== void 0 && rerank !== "0" && rerank !== "1") {
    throw jevError(ErrorType.INVALID_INPUT, `${JEV_CONFIG.ENABLE_ENV} must be 0 or 1 (got "${rerank}").`);
  }
  if (rerank === "0") {
    return void 0;
  }
  const explicit = env[JEV_CONFIG.PROVIDER_ENV]?.trim();
  let name;
  let from;
  if (explicit) {
    if (!(explicit in JEV_CONFIG.PROVIDERS)) {
      const choices = Object.keys(JEV_CONFIG.PROVIDERS).join("|");
      throw jevError(ErrorType.INVALID_INPUT, `${JEV_CONFIG.PROVIDER_ENV} must be one of ${choices} (got "${explicit}").`);
    }
    name = explicit;
    from = `set by ${JEV_CONFIG.PROVIDER_ENV}`;
  } else {
    name = ["openrouter", "typesafe"].find((n) => env[JEV_CONFIG.PROVIDERS[n].keyEnv]?.trim());
    from = name === void 0 ? "" : `detected from ${JEV_CONFIG.PROVIDERS[name].keyEnv}`;
  }
  if (name === void 0) {
    if (rerank === "1") {
      throw jevError(
        ErrorType.INVALID_INPUT,
        `${JEV_CONFIG.ENABLE_ENV}=1 needs a provider: set ${JEV_CONFIG.PROVIDER_ENV} and its key, or ${JEV_CONFIG.PROVIDERS.openrouter.keyEnv} or ${JEV_CONFIG.PROVIDERS.typesafe.keyEnv}.`
      );
    }
    return void 0;
  }
  const provider = JEV_CONFIG.PROVIDERS[name];
  const apiKey = env[provider.keyEnv]?.trim();
  if (!apiKey) {
    throw jevError(ErrorType.INVALID_INPUT, `provider "${name}" needs ${provider.keyEnv} to be set.`);
  }
  let url = provider.url;
  if (name === "gateway") {
    url = env[JEV_CONFIG.GATEWAY_URL_ENV]?.trim() ?? "";
    if (!url) {
      throw jevError(
        ErrorType.INVALID_INPUT,
        `provider "gateway" needs ${JEV_CONFIG.GATEWAY_URL_ENV} (the full System One endpoint).`
      );
    }
  }
  return { name, url, model: provider.model, apiKey, from };
}
const cacheKey = (model, statement, row) => createHash("sha256").update(`${model}\0${statement}\0${JSON.stringify(row)}`).digest("hex");
function parseRetryAfter(raw) {
  if (!raw) {
    return void 0;
  }
  const secs = Number(raw);
  if (Number.isFinite(secs)) {
    return Math.max(0, secs * 1e3);
  }
  const at = Date.parse(raw);
  return Number.isNaN(at) ? void 0 : Math.max(0, at - Date.now());
}
function parseBatch(text, n, backend) {
  const malformed = (why) => jevError(ErrorType.API_ERROR, `${backend.name} returned a malformed response (${why}): ${text.slice(0, 300)}`);
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw malformed("not JSON");
  }
  if (parsed === null || typeof parsed !== "object" || typeof parsed.answers !== "object" || parsed.answers === null) {
    throw malformed("no answers object");
  }
  const scores = [];
  for (let i = 0; i < n; i++) {
    const p = parsed.answers[`r${i}.match`]?.noul;
    if (typeof p !== "number" || Number.isNaN(p)) {
      throw malformed(`answer r${i}.match missing`);
    }
    scores.push(p);
  }
  const inputTokens = parsed.usage?.input_tokens ?? 0;
  const reported = [parsed.cost, parsed.usage?.cost, parsed.cost_usd].find((c) => typeof c === "number");
  const costUsd = reported ?? inputTokens * JEV_CONFIG.DEFAULT_PRICE_PER_MTOK / 1e6;
  return { scores, inputTokens, costUsd, costEstimated: reported === void 0 };
}
async function postBatch(rows, statement, backend, fetchImpl, sleep, signal) {
  const questions = {};
  rows.forEach((_, i) => {
    questions[`r${i}.match`] = { type: "noul", instructions: `Look only at the row with id "r${i}". ${statement}` };
  });
  const body = JSON.stringify({
    model: backend.model,
    // id LAST: a stray `id` field on a row must never replace the Jev row id (answers would come back keyed wrongly).
    state: { rows: rows.map((r, i) => ({ ...r, id: `r${i}` })) },
    questions
  });
  const headers = {
    Authorization: `Bearer ${backend.apiKey}`,
    "Content-Type": "application/json",
    "X-Title": JEV_CONFIG.APP_TITLE
  };
  const deadline = Date.now() + JEV_CONFIG.BATCH_DEADLINE_MS;
  const timedOut = (why) => jevError(
    ErrorType.TIMEOUT,
    `${backend.name} batch deadline (${JEV_CONFIG.BATCH_DEADLINE_MS} ms, retries included) exceeded: ${why}`
  );
  for (let attempt = 0; ; attempt++) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) {
      throw timedOut(`before attempt ${attempt + 1}`);
    }
    let detail;
    let retryAfterMs;
    throwIfCallerAborted(signal);
    const attemptTimeout = attemptSignal(Math.min(JEV_CONFIG.ATTEMPT_TIMEOUT_MS, remaining), signal);
    try {
      const res = await fetchImpl(backend.url, {
        method: "POST",
        headers,
        body,
        signal: attemptTimeout.signal
      });
      const text = await res.text();
      if (res.ok) {
        return parseBatch(text, rows.length, backend);
      }
      detail = `HTTP ${res.status}: ${text.slice(0, 300)}`;
      if (!RETRYABLE.has(res.status)) {
        const authHint = res.status === 401 || res.status === 403;
        throw jevError(ErrorType.API_ERROR, `${backend.name} ${detail}`, [
          authHint ? `Check ${JEV_CONFIG.PROVIDERS[backend.name].keyEnv}.` : "Check the provider account and request.",
          NO_ESCAPE
        ]);
      }
      retryAfterMs = parseRetryAfter(res.headers.get("retry-after"));
    } catch (err) {
      throwIfCallerAborted(signal);
      if (err instanceof AppError) {
        throw err;
      }
      detail = err instanceof Error ? err.message : String(err);
    } finally {
      attemptTimeout.dispose();
    }
    if (attempt >= JEV_CONFIG.MAX_RETRIES) {
      throw jevError(ErrorType.API_ERROR, `${backend.name} ${detail} (after ${attempt + 1} attempts)`);
    }
    const jitter = Math.random() * Math.min(JEV_CONFIG.RETRY_CAP_MS, JEV_CONFIG.RETRY_BASE_MS * 2 ** attempt);
    const delay = retryAfterMs ?? jitter;
    if (delay >= deadline - Date.now()) {
      throw timedOut(`next retry in ${Math.round(delay)} ms does not fit (${detail})`);
    }
    await sleepUnlessAborted(sleep, delay, signal);
  }
}
function attemptSignal(timeoutMs, signal) {
  const controller = new AbortController();
  const ms = Math.max(1, Math.floor(timeoutMs));
  const timer = setTimeout(() => controller.abort(timeoutError(ms)), ms);
  return {
    signal: signal === void 0 ? controller.signal : AbortSignal.any([controller.signal, signal]),
    dispose: () => clearTimeout(timer)
  };
}
function timeoutError(ms) {
  const error = new Error(`The operation timed out after ${ms} ms`);
  error.name = "TimeoutError";
  return error;
}
function callerAbortError(signal) {
  const reason = signal.reason;
  const isErrorLike = typeof reason === "object" && reason !== null && "name" in reason && "message" in reason;
  if (reason instanceof Error || isErrorLike) {
    return reason;
  }
  const text = String(reason);
  return jevError(/timeout|timed out|deadline/i.test(text) ? ErrorType.TIMEOUT : ErrorType.UNKNOWN, `cancelled by the caller: ${text}`);
}
function throwIfCallerAborted(signal) {
  if (signal?.aborted) {
    throw callerAbortError(signal);
  }
}
function timerSleep(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(callerAbortError(signal));
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      reject(callerAbortError(signal));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}
async function sleepUnlessAborted(sleep, ms, signal) {
  if (signal === void 0) {
    await sleep(ms);
    return;
  }
  throwIfCallerAborted(signal);
  let onAbort;
  const aborted = new Promise((_, reject) => {
    onAbort = () => reject(callerAbortError(signal));
    signal.addEventListener("abort", onAbort, { once: true });
  });
  try {
    await Promise.race([sleep(ms, signal), aborted]);
  } finally {
    if (onAbort) {
      signal.removeEventListener("abort", onAbort);
    }
  }
}
function pickTop(scores, maxResults) {
  const sorted = scores.map((score, index) => ({ index, score })).sort((a, b) => b.score - a.score || a.index - b.index);
  const best = sorted[0];
  if (!best) {
    return { selected: [], noStrongMatch: false };
  }
  if (best.score < JEV_CONFIG.NO_STRONG_MATCH) {
    return { selected: [best], noStrongMatch: true };
  }
  const selected = [best];
  const lowest = Math.max(best.score * JEV_CONFIG.RELATIVE_CUTOFF, JEV_CONFIG.NO_STRONG_MATCH);
  for (const cand of sorted.slice(1, maxResults)) {
    const prev = selected[selected.length - 1];
    const bigGap = prev !== void 0 && prev.score - cand.score > JEV_CONFIG.MAX_GAP;
    if (cand.score < lowest || bigGap) {
      break;
    }
    selected.push(cand);
  }
  return { selected, noStrongMatch: false };
}
function pinDirectTop(jev, maxResults) {
  const cap = Math.min(Math.max(maxResults ?? JEV_CONFIG.DEFAULT_MAX_RESULTS, 1), JEV_CONFIG.MAX_RESULTS);
  const rest = jev.selected.filter((s) => s.index !== 0).slice(0, cap - 1);
  return [{ index: 0, score: jev.scores[0] }, ...rest];
}
async function selectWithJev(query, candidates, opts = {}) {
  try {
    return await scoreWithJev(query, candidates, opts);
  } catch (error) {
    throwIfCallerAborted(opts.signal);
    const rank = opts.rankFallback ?? (isLlmExtAllowed() ? rankWithLlmExt : void 0);
    if (rank === void 0 || !isJevOutage(error)) {
      throw error;
    }
    return await scoreWithLlmExt(query, candidates, opts, rank, error);
  }
}
async function scoreWithLlmExt(query, candidates, opts, rank, jevFailure) {
  const rows = candidates.slice(0, WIDE_RECALL_CONFIG.MAX_CANDIDATES);
  const texts = rows.map(({ title, topics, summary, evidence, url }) => [title, topics, summary, evidence, url].filter(Boolean).join("\n").slice(0, LLM_EXT_CONFIG.MAX_ROW_CHARS));
  const asked = shortlist(query, texts, LLM_EXT_CONFIG.MAX_ROWS);
  const scores = new Array(rows.length).fill(0);
  try {
    const answers = await rank(query, asked.map((index) => texts[index]), opts.signal);
    asked.forEach((index, position) => {
      scores[index] = answers[position];
    });
  } catch (error) {
    throwIfCallerAborted(opts.signal);
    if (error.code === "ENOENT") {
      throw jevFailure;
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
    fallback: `not available (${jevFailure.message}); llm-ext scored ${asked.length} of ${rows.length} candidates, chosen by the words they share with the query`
  };
}
function selectionOf(scores, maxResults) {
  const picked = pickTop(scores, Math.min(Math.max(maxResults ?? JEV_CONFIG.DEFAULT_MAX_RESULTS, 1), JEV_CONFIG.MAX_RESULTS));
  const best = picked.selected[0]?.score;
  return { ...picked, weakMatch: !picked.noStrongMatch && best !== void 0 && best < JEV_CONFIG.WEAK_MATCH };
}
async function scoreWithJev(query, candidates, opts) {
  const backend = resolveJevBackend(opts.env ?? process.env);
  if (backend === void 0) {
    throw jevError(ErrorType.INVALID_INPUT, `Jev is off: ${JEV_OFF_REASON}.`, ["Set select: false to skip Jev."]);
  }
  const fetchImpl = opts.fetchImpl ?? globalThis.fetch;
  const sleep = opts.sleep ?? timerSleep;
  const statement = matchStatement(query, opts.source);
  const rows = candidates.slice(0, WIDE_RECALL_CONFIG.MAX_CANDIDATES);
  const scores = new Array(rows.length).fill(NaN);
  const misses = [];
  rows.forEach((row, i) => {
    const hit = jevScoreCache.get(cacheKey(backend.model, statement, row));
    if (hit === void 0) {
      misses.push(i);
    } else {
      scores[i] = hit;
    }
  });
  const batches = [];
  for (let i = 0; i < misses.length; i += JEV_CONFIG.BATCH_SIZE) {
    batches.push(misses.slice(i, i + JEV_CONFIG.BATCH_SIZE));
  }
  const outcomes = new Array(batches.length);
  let next = 0;
  let failed = false;
  const worker = async () => {
    while (!failed && next < batches.length) {
      throwIfCallerAborted(opts.signal);
      const b = next++;
      const idx = batches[b];
      try {
        const out = await postBatch(idx.map((i) => rows[i]), statement, backend, fetchImpl, sleep, opts.signal);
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
    costEstimated: outcomes.some((o) => o.costEstimated)
  };
}
const groupThousands = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
function formatJevUsage(jev) {
  if (jev === void 0) {
    return "Jev: not called";
  }
  const failure = jev.fallback === void 0 ? "" : `; then ${jev.fallback}`;
  if (jev.requests === 0 && jev.fallback !== void 0) {
    return `Jev: ${jev.fallback}`;
  }
  if (jev.requests === 0) {
    return "Jev: 0 requests (all scores cached)";
  }
  const requests = `${jev.requests} request${jev.requests === 1 ? "" : "s"}`;
  return `Jev: ${requests}, ${groupThousands(jev.inputTokens)} input tokens, $${jev.costUsd.toFixed(4)}${jev.costEstimated ? " (estimated)" : ""}${failure}`;
}
export {
  JEV_OFF_REASON,
  formatJevUsage,
  isJevOutage,
  matchStatement,
  pickTop,
  pinDirectTop,
  resolveJevBackend,
  resolveSelect,
  selectWithJev
};
