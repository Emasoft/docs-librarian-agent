import { AppError, ErrorType } from "../../types/error.js";
import { CC_CHANGELOG_SEARCH_DEFAULT_LATEST, CC_EXTENDED_CHANGELOG_REPO_URL, PASS2_PAYLOAD_CAP_BYTES, WIDE_RECALL_CONFIG } from "../../utils/constants.js";
import { assertCoverage, loadPicked, parseExtendedItems, selectBlocks } from "./cc-changelog-extended.js";
import { invalidInput, versionScopeOf } from "./cc-docs-changelog.js";
import { measureRow, scoreJevPool, windowToJevRow } from "./cc-docs-pass2.js";
import { buildItemWindows, EXTENDED_ROW_CAP_BYTES, itemWindowText } from "./scoring-windows.js";
const EXTENDED_POOL_MESSAGES = {
  messagePrefix: "Claude Code extended changelog search",
  emptyMessage: "Claude Code extended changelog search found no scoring windows in the selected versions (a badges filter may have dropped every item); nothing to score.",
  poolWhat: "the pool of scoring windows",
  entryNoun: "windows",
  payloadWhat: "the pool payload",
  dropSentence: "Scoring fewer than every window would silently drop items Jev must see.",
  suggestion: "Search fewer versions: pass latest N, a fromVersion/toVersion range or one version."
};
const EXTENDED_PAGE = { title: "Claude Code extended changelog", url: CC_EXTENDED_CHANGELOG_REPO_URL, summary: "", topicPaths: [] };
function entriesOf(block, request) {
  const wanted = request.badges;
  const items = parseExtendedItems(block).filter((i) => wanted === void 0 || i.badge !== null && wanted.includes(i.badge));
  const measure = (evidence, label) => measureRow(windowToJevRow(EXTENDED_PAGE, [block.version], evidence, label));
  let cursor = 0;
  const entries = buildItemWindows(items, measure, EXTENDED_ROW_CAP_BYTES).map((w) => {
    const firstItem = cursor;
    let joined = "";
    while (joined.length < w.text.length) {
      if (cursor >= items.length) {
        throw invariant(`the window ${w.label} of ${block.version} is longer than the items left to build it.`);
      }
      const text = itemWindowText(items[cursor++]);
      joined = joined === "" ? text : `${joined}
${text}`;
    }
    if (joined !== w.text) {
      throw invariant(`the window ${w.label} of ${block.version} is not made of consecutive whole items.`);
    }
    const row = windowToJevRow(EXTENDED_PAGE, [block.version], w.text, w.label);
    return { payload: { version: block.version, windowIndex: w.windowIndex, windowCount: w.windowCount, label: w.label, text: w.text, firstItem, block }, row, rowBytes: measureRow(row) };
  });
  if (cursor !== items.length) {
    throw invariant(`the windows of ${block.version} cover ${cursor} of its ${items.length} items.`);
  }
  return entries;
}
function invariant(message) {
  return new AppError({ type: ErrorType.UNKNOWN, message: `Claude Code extended changelog search: internal invariant: ${message}` });
}
async function scoreExtendedChangelog(query, request, opts = {}) {
  opts.signal?.throwIfAborted();
  if (request.source !== "extended") {
    throw new AppError({ type: ErrorType.INVALID_INPUT, message: 'scoreExtendedChangelog scores only source "extended".', suggestions: ["Call searchClaudeCodeChangelog for the official changelog."] });
  }
  const explicit = request.latest !== void 0 || request.version !== void 0 || request.fromVersion !== void 0 || request.toVersion !== void 0 || request.allVersions === true;
  const scope = request.allVersions === true ? {} : versionScopeOf(request);
  const maxWindows = opts.maxWindows ?? WIDE_RECALL_CONFIG.MAX_CANDIDATES;
  const payloadCap = opts.payloadCapBytes ?? PASS2_PAYLOAD_CAP_BYTES;
  const pool = [];
  const searched = [];
  let poolBytes = 0;
  let stoppedByCap = false;
  const onBlock = (block) => {
    const entries = entriesOf(block, request);
    const blockBytes = entries.reduce((sum, e) => sum + e.rowBytes, 0);
    if (!explicit && (pool.length + entries.length > maxWindows || poolBytes + blockBytes > payloadCap)) {
      if (searched.length === 0) {
        throw invalidInput(
          `Claude Code extended changelog search: the newest version ${block.version} alone is ${entries.length} windows and ${blockBytes} B, above the pool cap (${maxWindows} windows, ${payloadCap} B).`,
          ['Pass a badges filter to shrink the pool, or search other versions: {"version": "X.Y.Z"} or a fromVersion/toVersion range that leaves this one out.']
        );
      }
      stoppedByCap = true;
      return "stop";
    }
    searched.push(block);
    pool.push(...entries);
    poolBytes += blockBytes;
    return "continue";
  };
  const loadOptions = { fetchImpl: opts.fetchImpl, signal: opts.signal, deadlineMs: opts.deadlineMs, cacheDir: opts.cacheDir };
  const { blocks, readmeEtag } = await loadPicked(
    loadOptions,
    (readmeBlocks) => {
      if (!explicit) {
        return readmeBlocks.slice(0, CC_CHANGELOG_SEARCH_DEFAULT_LATEST).map((b) => b.version);
      }
      assertCoverage(readmeBlocks, scope);
      return selectBlocks(readmeBlocks, scope).map((b) => b.version);
    },
    onBlock
  );
  const { scored, jev, usage } = await scoreJevPool(query, pool, { ...opts, source: "cc-changelog-block", messages: EXTENDED_POOL_MESSAGES });
  const nextOlder = !explicit && searched.length < blocks.length ? blocks[searched.length].version : null;
  return {
    scored,
    jev,
    usage,
    scope: { searched, allBlocks: blocks, readmeEtag, defaultScope: !explicit, stoppedBy: nextOlder === null ? null : stoppedByCap ? "cap" : "count", nextOlder }
  };
}
export {
  scoreExtendedChangelog
};
