/**
 * Ranks a few rows with the llm-ext command on the user's machine, for when the Jev provider fails (TRDD-4ZA7GM1I; user,
 * 2026-11-15: "use the llm-ext as classifier model fallback if jev has exhausted credits or the server is not
 * available/offline/returns-error"). llm-ext picks the model: the user's classifier profile, else its local model.
 *
 * WHY only a few rows: the local model answers one row at a time, 2 to 4 seconds each on an idle Mac.
 */
import { spawn } from 'node:child_process';

import { LLM_EXT_CONFIG } from './constants.js';

/** Relevance from 0 to 1 for each text, in the same order. Fails when any text got no answer. */
export type RankTexts = (query: string, texts: string[], signal?: AbortSignal) => Promise<number[]>;

/** False when the user turned the fallback off. */
export const isLlmExtAllowed = (): boolean => process.env[LLM_EXT_CONFIG.ENABLE_ENV]?.trim() !== '0';

export const rankWithLlmExt: RankTexts = async (query, texts, signal) => {
  const input = JSON.stringify({ query, candidates: texts.map((text, index) => ({ id: `r${index}`, text })) });
  return parseRanking(await runLlmExt(input, signal), texts.length);
};

/** Runs `llm-ext classify rank` with the JSON input on stdin and returns what it printed. */
function runLlmExt(input: string, signal?: AbortSignal): Promise<string> {
  return new Promise((resolve, reject) => {
    // WHY stdin and no shell: the query is free text, and must never be read as an option or a command.
    const child = spawn(
      LLM_EXT_CONFIG.COMMAND,
      ['classify', 'rank', '--all', '--json', '--command_timeout', String(LLM_EXT_CONFIG.TIMEOUT_S)],
      {
        // Given in full because jest changes only its own copy of process.env, which a child does not inherit by itself.
        env: process.env,
        signal,
        stdio: ['pipe', 'pipe', 'ignore'],
        timeout: (LLM_EXT_CONFIG.TIMEOUT_S + LLM_EXT_CONFIG.EXIT_GRACE_S) * 1000,
      },
    );
    let output = '';
    child.stdout.setEncoding('utf8').on('data', (chunk: string) => {
      output += chunk;
    });
    child.stdin.on('error', () => undefined); // it exited before it read the input: 'close' reports why
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) {
        resolve(output);
      } else {
        reject(new Error(code === LLM_EXT_CONFIG.TIMEOUT_EXIT_CODE || code === null ? `no answer within ${LLM_EXT_CONFIG.TIMEOUT_S} s` : `exit code ${code}`));
      }
    });
    child.stdin.end(input);
  });
}

/** Exported for its test. */
export function parseRanking(output: string, count: number): number[] {
  let rows: Array<{ id?: unknown; relevance?: unknown }> | undefined;
  try {
    rows = (JSON.parse(output) as { decision?: { rows?: typeof rows } } | null)?.decision?.rows;
  } catch {
    throw new Error('its answer is not JSON');
  }
  const byId = new Map((Array.isArray(rows) ? rows : []).map((row) => [row.id, row.relevance]));
  return Array.from({ length: count }, (_, index) => {
    const relevance = byId.get(`r${index}`);
    if (typeof relevance !== 'number' || !(relevance >= 0 && relevance <= 1)) {
      throw new Error(`row ${index + 1} of ${count} got no answer`);
    }
    return relevance;
  });
}

/**
 * The rows worth asking about: row 0 (the caller's own best) and those that share the most words with the query, a word
 * found in few rows counting more. Ascending indexes.
 */
export function shortlist(query: string, texts: string[], size: number): number[] {
  const lowered = texts.map((text) => text.toLowerCase());
  const queryWords = [...new Set(query.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? [])];
  const totals = new Array<number>(texts.length).fill(0);
  for (const word of queryWords) {
    const found = lowered.flatMap((text, index) => (text.includes(word) ? [index] : []));
    for (const index of found) {
      totals[index] += Math.log(1 + texts.length / found.length);
    }
  }
  return texts
    .map((_, index) => index)
    .sort((a, b) => Number(b === 0) - Number(a === 0) || totals[b] - totals[a] || a - b)
    .slice(0, size)
    .sort((a, b) => a - b);
}
