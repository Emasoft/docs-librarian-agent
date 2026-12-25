import { spawn } from "node:child_process";
import { LLM_EXT_CONFIG } from "./constants.js";
const isLlmExtAllowed = () => process.env[LLM_EXT_CONFIG.ENABLE_ENV]?.trim() !== "0";
const rankWithLlmExt = async (query, texts, signal) => {
  const input = JSON.stringify({ query, candidates: texts.map((text, index) => ({ id: `r${index}`, text })) });
  return parseRanking(await runLlmExt(input, signal), texts.length);
};
function runLlmExt(input, signal) {
  return new Promise((resolve, reject) => {
    const child = spawn(
      LLM_EXT_CONFIG.COMMAND,
      ["classify", "rank", "--all", "--json", "--command_timeout", String(LLM_EXT_CONFIG.TIMEOUT_S)],
      {
        // Given in full because jest changes only its own copy of process.env, which a child does not inherit by itself.
        env: process.env,
        signal,
        stdio: ["pipe", "pipe", "ignore"],
        timeout: (LLM_EXT_CONFIG.TIMEOUT_S + LLM_EXT_CONFIG.EXIT_GRACE_S) * 1e3
      }
    );
    let output = "";
    child.stdout.setEncoding("utf8").on("data", (chunk) => {
      output += chunk;
    });
    child.stdin.on("error", () => void 0);
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) {
        resolve(output);
      } else {
        reject(new Error(code === LLM_EXT_CONFIG.TIMEOUT_EXIT_CODE || code === null ? `no answer within ${LLM_EXT_CONFIG.TIMEOUT_S} s` : `exit code ${code}`));
      }
    });
    child.stdin.end(input);
  });
}
function parseRanking(output, count) {
  let rows;
  try {
    rows = JSON.parse(output)?.decision?.rows;
  } catch {
    throw new Error("its answer is not JSON");
  }
  const byId = new Map((Array.isArray(rows) ? rows : []).map((row) => [row.id, row.relevance]));
  return Array.from({ length: count }, (_, index) => {
    const relevance = byId.get(`r${index}`);
    if (typeof relevance !== "number" || !(relevance >= 0 && relevance <= 1)) {
      throw new Error(`row ${index + 1} of ${count} got no answer`);
    }
    return relevance;
  });
}
function shortlist(query, texts, size) {
  const lowered = texts.map((text) => text.toLowerCase());
  const queryWords = [...new Set(query.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? [])];
  const totals = new Array(texts.length).fill(0);
  for (const word of queryWords) {
    const found = lowered.flatMap((text, index) => text.includes(word) ? [index] : []);
    for (const index of found) {
      totals[index] += Math.log(1 + texts.length / found.length);
    }
  }
  return texts.map((_, index) => index).sort((a, b) => Number(b === 0) - Number(a === 0) || totals[b] - totals[a] || a - b).slice(0, size).sort((a, b) => a - b);
}
export {
  isLlmExtAllowed,
  parseRanking,
  rankWithLlmExt,
  shortlist
};
