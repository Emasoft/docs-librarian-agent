/**
 * TRDD-JCCVRHSP increment 3 step (b) — the scored pool of search_claude_code_changelog on source "extended".
 *
 * The extended changelog is windowed by ITEMS (buildItemWindows, row cap EXTENDED_ROW_CAP_BYTES): the official window builder refuses its
 * text. The versions in scope are loaded and expanded by the same loadPicked the read path uses; an onBlock callback windows each
 * block as it arrives, so a default scope can stop before the first version that would push the pool over a cap, and the
 * versions after it are never fetched. ONE Jev pass then scores every window (scoreJevPool, shared with the other searches).
 * This module returns the scored windows plus the scope facts; the response text is step (c).
 */

import { AppError, ErrorType } from '../../types/error.js';
import { CC_CHANGELOG_SEARCH_DEFAULT_LATEST, CC_EXTENDED_CHANGELOG_REPO_URL, PASS2_PAYLOAD_CAP_BYTES, WIDE_RECALL_CONFIG } from '../../utils/constants.js';
import type { JevResult, JevRow } from '../../utils/jev-select.js';
import { assertCoverage, loadPicked, parseExtendedItems, selectBlocks, type ExtendedBlockVerdict, type ExtendedChangelogBlock, type ExtendedChangelogOptions } from './cc-changelog-extended.js';
import type { ChangelogSearchRequest } from './cc-docs-changelog-search.js';
import { invalidInput, versionScopeOf } from './cc-docs-changelog.js';
import { measureRow, scoreJevPool, windowToJevRow, type JevPoolMessages, type Pass2Options } from './cc-docs-pass2.js';
import { buildItemWindows, EXTENDED_ROW_CAP_BYTES, itemWindowText } from './scoring-windows.js';

// The caller-worded Jev pool errors of the extended search; the suggestion names only what the extended source accepts (no dates).
const EXTENDED_POOL_MESSAGES: JevPoolMessages = {
  messagePrefix: 'Claude Code extended changelog search',
  emptyMessage: 'Claude Code extended changelog search found no scoring windows in the selected versions (a badges filter may have dropped every item); nothing to score.',
  poolWhat: 'the pool of scoring windows',
  entryNoun: 'windows',
  payloadWhat: 'the pool payload',
  dropSentence: 'Scoring fewer than every window would silently drop items Jev must see.',
  suggestion: 'Search fewer versions: pass latest N, a fromVersion/toVersion range or one version.',
};

/** The window the extended pool carries through scoring; its text is the whole items of the window, joined by newlines. */
export interface ExtendedWindowPayload {
  version: string;
  windowIndex: number;
  windowCount: number;
  /** `window N/M`. */
  label: string;
  text: string;
  /** Index, in the badge-filtered items of the version, of the window's first item: the read side page of the hit follows from it. */
  firstItem: number;
  block: ExtendedChangelogBlock;
}

/** What the scope of one extended search turned out to be, for the response of step (c). */
export interface ExtendedScopeFacts {
  /** The versions searched, newest first, release-file text included. */
  searched: ExtendedChangelogBlock[];
  /** The README's block list, newest first (the cut-short blocks beyond the searched ones keep their README text): the read side coverage sentence and its page plan need it, and its length is the number of versions in the extended changelog. */
  allBlocks: ExtendedChangelogBlock[];
  readmeEtag: string | null;
  /** True when the request named no latest, version, range or allVersions. */
  defaultScope: boolean;
  /** Default scope only: why the walk ended before the oldest version (the newest 50 reached, or the next version would have exceeded a pool cap); null when it ran to the oldest. */
  stoppedBy: 'count' | 'cap' | null;
  /** Default scope only: the newest version NOT searched when it stopped early; null otherwise. */
  nextOlder: string | null;
}

export interface ExtendedScoredPool {
  /** Every scored window, in pool order (newest version first, windows in item order). */
  scored: { payload: ExtendedWindowPayload; score: number }[];
  jev: JevResult;
  usage: string;
  scope: ExtendedScopeFacts;
}

export interface ExtendedSearchOptions extends Pass2Options {
  /** Test seam: replaces the platform cache directory of the extended changelog. */
  cacheDir?: string;
  deadlineMs?: number;
  /** Test seam: the window count a DEFAULT scope may reach (default WIDE_RECALL_CONFIG.MAX_CANDIDATES); scoreJevPool still enforces its own constant. */
  maxWindows?: number;
}

interface PoolEntry {
  payload: ExtendedWindowPayload;
  row: JevRow;
  rowBytes: number;
}

// WHY an empty summary: the source prints no release dates, and the cap was measured with rows built exactly like this (TRDD-JCCVRHSP).
const EXTENDED_PAGE = { title: 'Claude Code extended changelog', url: CC_EXTENDED_CHANGELOG_REPO_URL, summary: '', topicPaths: [] };

/** The windows of one block as pool entries: the badges filter first, then whole-item windows measured as real Jev rows. */
function entriesOf(block: ExtendedChangelogBlock, request: ChangelogSearchRequest): PoolEntry[] {
  const wanted = request.badges;
  const items = parseExtendedItems(block).filter(i => wanted === undefined || (i.badge !== null && wanted.includes(i.badge)));
  const measure = (evidence: string, label: string): number => measureRow(windowToJevRow(EXTENDED_PAGE, [block.version], evidence, label));
  // WHY the items are re-walked: buildItemWindows packs whole items in order and returns only the window text, while the response (step c) needs each window's first item to find its page on the read side. The re-join must reproduce each window text exactly, or the item order assumption is wrong and the page would be too.
  let cursor = 0;
  const entries = buildItemWindows(items, measure, EXTENDED_ROW_CAP_BYTES).map(w => {
    const firstItem = cursor;
    let joined = '';
    while (joined.length < w.text.length) {
      if (cursor >= items.length) {
        throw invariant(`the window ${w.label} of ${block.version} is longer than the items left to build it.`);
      }
      const text = itemWindowText(items[cursor++]);
      joined = joined === '' ? text : `${joined}\n${text}`;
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

function invariant(message: string): AppError {
  return new AppError({ type: ErrorType.UNKNOWN, message: `Claude Code extended changelog search: internal invariant: ${message}` });
}

/**
 * Load the versions in scope, window them by items, score every window with ONE Jev pass.
 * Scope: an explicit one (latest, version, fromVersion/toVersion, allVersions) is built whole and scoreJevPool raises the cap error if
 * it is too big. The default scope takes the newest versions while their count is at most 50 and the running window and byte
 * totals stay within the pool caps; it stops before the first version that would exceed one, and throws when the newest version alone does.
 * The caller validates the request first (validateSearchRequest); the whole-call deadline of the handler wraps this call.
 */
export async function scoreExtendedChangelog(query: string, request: ChangelogSearchRequest, opts: ExtendedSearchOptions = {}): Promise<ExtendedScoredPool> {
  opts.signal?.throwIfAborted();
  if (request.source !== 'extended') {
    throw new AppError({ type: ErrorType.INVALID_INPUT, message: 'scoreExtendedChangelog scores only source "extended".', suggestions: ['Call searchClaudeCodeChangelog for the official changelog.'] });
  }
  const explicit = request.latest !== undefined || request.version !== undefined || request.fromVersion !== undefined || request.toVersion !== undefined || request.allVersions === true;
  const scope = request.allVersions === true ? {} : versionScopeOf(request);
  const maxWindows = opts.maxWindows ?? WIDE_RECALL_CONFIG.MAX_CANDIDATES;
  const payloadCap = opts.payloadCapBytes ?? PASS2_PAYLOAD_CAP_BYTES;
  const pool: PoolEntry[] = [];
  const searched: ExtendedChangelogBlock[] = [];
  let poolBytes = 0;
  let stoppedByCap = false;

  const onBlock = (block: ExtendedChangelogBlock): ExtendedBlockVerdict => {
    const entries = entriesOf(block, request);
    const blockBytes = entries.reduce((sum, e) => sum + e.rowBytes, 0);
    if (!explicit && (pool.length + entries.length > maxWindows || poolBytes + blockBytes > payloadCap)) {
      // WHY a throw and not a silent one-version search: the caller asked for the newest versions, and none of them fits.
      if (searched.length === 0) {
        throw invalidInput(
          `Claude Code extended changelog search: the newest version ${block.version} alone is ${entries.length} windows and ${blockBytes} B, above the pool cap (${maxWindows} windows, ${payloadCap} B).`,
          ['Pass a badges filter to shrink the pool, or search other versions: {"version": "X.Y.Z"} or a fromVersion/toVersion range that leaves this one out.'],
        );
      }
      stoppedByCap = true;
      return 'stop';
    }
    searched.push(block);
    pool.push(...entries);
    poolBytes += blockBytes;
    return 'continue';
  };

  const loadOptions: Omit<ExtendedChangelogOptions, 'expandVersions'> = { fetchImpl: opts.fetchImpl, signal: opts.signal, deadlineMs: opts.deadlineMs, cacheDir: opts.cacheDir };
  const { blocks, readmeEtag } = await loadPicked(
    loadOptions,
    readmeBlocks => {
      if (!explicit) {
        return readmeBlocks.slice(0, CC_CHANGELOG_SEARCH_DEFAULT_LATEST).map(b => b.version);
      }
      // WHY here: the coverage errors need the README's block list, and a second load would request the README twice.
      assertCoverage(readmeBlocks, scope);
      return selectBlocks(readmeBlocks, scope).map(b => b.version);
    },
    onBlock,
  );

  const { scored, jev, usage } = await scoreJevPool(query, pool, { ...opts, source: 'cc-changelog-block', messages: EXTENDED_POOL_MESSAGES });
  // WHY blocks[searched.length]: a default scope walks the README newest first and only appends, so `searched` is always a prefix of `blocks`.
  const nextOlder = !explicit && searched.length < blocks.length ? blocks[searched.length].version : null;
  return {
    scored,
    jev,
    usage,
    scope: { searched, allBlocks: blocks, readmeEtag, defaultScope: !explicit, stoppedBy: nextOlder === null ? null : stoppedByCap ? 'cap' : 'count', nextOlder },
  };
}
