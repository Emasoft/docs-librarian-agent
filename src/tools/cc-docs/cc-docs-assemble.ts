/**
 * TRDD-WXJTXCAY increment 8b — assembly of the Claude Code docs search response (work order
 * design/tasks/WXJTXCAY-inc8-work-order.md D5 to D8).
 *
 * Pure: no network, no clock. Input is the already-scored pass 2 result; output is ONE string that never exceeds
 * the character limit. Order of operations, each step the work order's own:
 *   1. selected windows collapse to units keyed (page url, sectionId), keeping the best score;
 *   2. units sort by score desc, pass-1 page rank asc, byteRange.start asc, and are cut to maxResults (UNITS);
 *   3. only THEN context leads attach (a lead consumes no slot; a lead that is itself a surviving unit is not context);
 *   4. units fill the budget best first in ONE pass; a unit that does not fit is LISTED with its direct-read
 *      instruction, never truncated, and the pass does not stop at the first miss;
 *   5. shown parts display in (page rank, byteRange.start) order.
 *
 * BUDGET: the output is built from explicit chunks joined by SEPARATOR, and a chunk costs its length plus the
 * separator. budget = limit - fixed parts - listing of ALL selected units (an upper bound: a shown unit replaces its
 * listing line). Fixed parts are rendered with worst-case count widths and always include the omitted-section header,
 * so final length <= fixed + shown cost + listing of the omitted <= limit. A cost is EVERYTHING rendered for the
 * unit (header, id/URL/score line, text, and a not-yet-shown lead's own block), never unit.text alone.
 */

import { AppError, ErrorType } from '../../types/error.js';
import {
  CC_DOCS_MAX_ENCODED_QUERY_CHARS,
  CC_DOCS_MOVED_TARGET_DISPLAY_CHARS,
  CC_DOCS_RESPONSE_CHAR_LIMIT,
  CC_DOCS_RESPONSE_SEPARATOR,
  CC_DOCS_SEARCH_HEADER_PREFIX,
  JEV_CONFIG,
} from '../../utils/constants.js';
import type { FetchedSelectedPage } from './cc-docs-fetch.js';
import type { Pass2Result, Pass2Unit } from './cc-docs-pass2.js';

const SEPARATOR = CC_DOCS_RESPONSE_SEPARATOR;

/** The first line of the response. Shared by the assembler and the query preflight so the two cannot drift. */
export function ccDocsSearchHeader(query: string): string {
  return `${CC_DOCS_SEARCH_HEADER_PREFIX}${JSON.stringify(query)}`;
}

/**
 * Preflight for the query, run before any network work. The query is rendered once, in the header, as its JSON
 * encoding (escaped characters cost 2, other control characters 6), so the encoded length is what is bounded, never
 * query.length. The rest of the response (every other fixed chunk and the listing of up to JEV_CONFIG.MAX_RESULTS
 * units) is covered by CC_DOCS_QUERY_RESERVE_CHARS; the gate in assembleCcDocsSearch stays as the backstop for page
 * data longer than the measurement saw.
 */
export function assertCcDocsQueryFits(query: string): void {
  // TRDD-WXJTXCAY Q9 (answered: cap about 2,000): CC_DOCS_MAX_ENCODED_QUERY_CHARS is min(cost cap, response ceiling), always
  // the cost cap today; it is the one number enforced here and printed by CC_DOCS_QUERY_TEXT, so the description never
  // advertises a limit that is not enforced. Only this preflight and that text use it: the assembler's late gate keeps the
  // response-ceiling semantics, because a late failure is caused by page data, not by the cap.
  const encoded = JSON.stringify(query).length;
  if (encoded > CC_DOCS_MAX_ENCODED_QUERY_CHARS) {
    throw new AppError({
      type: ErrorType.INVALID_INPUT,
      message: `Claude Code docs search: the query is ${encoded} characters once JSON-encoded (escaped characters count twice, other control characters six times), above the ${CC_DOCS_MAX_ENCODED_QUERY_CHARS} limit.`,
      suggestions: ['Shorten the query.'],
    });
  }
}

export interface AssemblePass1 {
  candidatePages: number;
  /** Pages pass 1 selected, the changelog included. */
  selectedPages: number;
  /** Pages actually fetched and sent to pass 2. */
  fetchedPages: number;
  weakMatch: boolean;
  noStrongMatch: boolean;
  usage: string;
}

export interface AssembleInput {
  query: string;
  pass1: AssemblePass1;
  /** The fetched pages in pass-1 order: a page's rank is its position here (not its pass-1 `.index`). */
  fetched: FetchedSelectedPage[];
  pass2: Pass2Result | { notRun: string };
  /** The unit cap (D5). */
  maxResults: number;
  changelog?: { url: string; score: number };
  /**
   * Selected pages whose fetch redirected off the docs host (TRDD-WXJTXCAY Q8 option 2), in selection order; an empty
   * array when none moved. REQUIRED so a call site that forgets it fails tsc. Reported, never searched; the target is
   * display text only and is never fetched.
   */
  moved: Array<{ title: string; url: string; target: string }>;
  /** Already-formatted diagnostics text; empty for none. */
  diagnostics: string;
}

export interface AssembleOptions {
  /** Defaults to CC_DOCS_RESPONSE_CHAR_LIMIT; injectable so boundary tests need no 50,000-character fixture. */
  charLimit?: number;
}

interface Candidate {
  unit: Pass2Unit;
  score: number;
  rank: number;
  /** The context lead to attach, or null. */
  lead: Pass2Unit | null;
}

const pageUrl = (u: Pass2Unit): string => u.page.page.url;
const unitKey = (url: string, id: string): string => `${url}\u0000${id}`;
const breadcrumb = (u: Pass2Unit): string => [u.page.page.title, ...u.headingPath].join(' > ');

function internal(message: string): AppError {
  return new AppError({ type: ErrorType.UNKNOWN, message: `Claude Code docs assembly: internal invariant: ${message}` });
}

/** Steps 1 to 3: collapse, rank, cut to maxResults, then attach leads. */
function selectCandidates(input: AssembleInput, pass2: Pass2Result): { survivors: Candidate[]; matched: number } {
  const rankByUrl = new Map(input.fetched.map((f, i) => [f.page.url, i]));
  const best = new Map<string, { unit: Pass2Unit; score: number }>();
  for (const sel of pass2.jev.selected) {
    const w = pass2.windows[sel.index];
    if (w === undefined) {
      throw internal(`selected window index ${sel.index} is outside the ${pass2.windows.length} scored windows.`);
    }
    const key = unitKey(pageUrl(w.unit), w.unit.id);
    const prev = best.get(key);
    if (prev === undefined || w.score > prev.score) {
      best.set(key, { unit: w.unit, score: w.score });
    }
  }
  const ranked = [...best.values()].map((b) => {
    const rank = rankByUrl.get(pageUrl(b.unit));
    if (rank === undefined) {
      throw internal(`the selected unit ${b.unit.id} belongs to ${pageUrl(b.unit)}, which is not among the fetched pages.`);
    }
    return { unit: b.unit, score: b.score, rank, lead: null as Pass2Unit | null };
  });
  ranked.sort((a, b) => b.score - a.score || a.rank - b.rank || a.unit.byteRange.start - b.unit.byteRange.start);
  const survivors = ranked.slice(0, input.maxResults);
  // The INVALID_INPUT gate in assembleCcDocsSearch assumes at most JEV_CONFIG.MAX_RESULTS selected units (selection is capped there); check it, do not assume it.
  if (survivors.length > JEV_CONFIG.MAX_RESULTS) {
    throw internal(`${survivors.length} units survived the cut, above the selection cap ${JEV_CONFIG.MAX_RESULTS}.`);
  }
  // WHY the leads attach AFTER the cut and "selected" is judged on the survivors: a lead is free context and must
  // never consume a maxResults slot, while a lead that WON a slot is a selected unit, not context (D6).
  const survivorKeys = new Set(survivors.map((s) => unitKey(pageUrl(s.unit), s.unit.id)));
  const unitsByKey = new Map(pass2.windows.map((w) => [unitKey(pageUrl(w.unit), w.unit.id), w.unit]));
  for (const s of survivors) {
    // WHY the structural parentId and nothing else: two level-2 headings can share a title, so headingPath or
    // "nearest preceding level-2" can attach the wrong lead; parentId is null for a promoted level-3.
    if (s.unit.parentId === null) {
      continue;
    }
    const leadKey = unitKey(pageUrl(s.unit), s.unit.parentId);
    if (survivorKeys.has(leadKey)) {
      continue;
    }
    const lead = unitsByKey.get(leadKey);
    if (lead === undefined) {
      throw internal(`the unit ${s.unit.id} of ${pageUrl(s.unit)} names the lead ${s.unit.parentId}, which has no scored window.`);
    }
    s.lead = lead;
  }
  return { survivors, matched: ranked.length };
}

function unitBlock(u: Pass2Unit, note: string, scoreText: string): string {
  return [`## ${breadcrumb(u)}${note}`, `sectionId: ${u.id} | ${pageUrl(u)} | ${scoreText}`, '', u.text].join('\n');
}

function listingLine(u: Pass2Unit): string {
  const url = pageUrl(u);
  return `- ${breadcrumb(u)} | ${url} | sectionId ${u.id} | read it with get_claude_code_doc_content {"url": ${JSON.stringify(url)}, "sectionId": ${JSON.stringify(u.id)}}`;
}

/**
 * The line reporting a moved page. WHY the target is cut to CC_DOCS_MOVED_TARGET_DISPLAY_CHARS: it is display-only and
 * never fetched, so cutting it loses nothing, while an unbounded target could trip the late size gate and fail the whole
 * search, contradicting "report the moved page and continue". The cut is announced, never silent.
 */
export function ccDocsMovedLine(m: { title: string; url: string; target: string }): string {
  const shown =
    m.target.length <= CC_DOCS_MOVED_TARGET_DISPLAY_CHARS
      ? m.target
      : `${m.target.slice(0, CC_DOCS_MOVED_TARGET_DISPLAY_CHARS)}… (target URL is ${m.target.length} characters, shown truncated)`;
  return `Moved outside the docs host (not searched): ${m.title} ${m.url} now at ${shown}.`;
}

/**
 * The changelog pointer line. WHY it names get_claude_code_changelog and not a whole-page read: the direct read refuses the
 * 1.1 MB changelog without a sectionId. WHY it must stay no longer than the previous wording (217 characters at score width
 * 5, URL 44): this line is part of the worst-case fixed cost behind CC_DOCS_QUERY_RESERVE_CHARS, which was measured with
 * that wording and must not be re-measured by a text change.
 */
export function ccDocsChangelogPointer(url: string, score: number): string {
  return `Changelog: ${url} matched in pass 1 (score ${score.toFixed(3)}). Read versions with get_claude_code_changelog {"latest": N}, {"version": "X.Y.Z"} or {"fromVersion": ..., "toVersion": ...}.`;
}

const yesNo = (flag: boolean): string => (flag ? 'yes' : 'no');

function pass1Chunk(p: AssemblePass1): string {
  return [
    `Pass 1 (pages): ${p.candidatePages} candidate pages, ${p.selectedPages} selected, ${p.fetchedPages} fetched. Weak match: ${yesNo(p.weakMatch)}. No strong match: ${yesNo(p.noStrongMatch)}.`,
    p.usage,
  ].join('\n');
}

interface Pass2Counts {
  windowsScored: number;
  windowsSelected: number;
  unitsMatched: number;
  unitsSelected: number;
  unitsVisible: number;
  unitsOmitted: number;
}

function pass2Chunk(pass2: Pass2Result, c: Pass2Counts): string {
  return [
    `Pass 2 (sections): ${c.windowsScored} windows scored, ${c.windowsSelected} selected; ${c.unitsSelected} units selected of ${c.unitsMatched} matched, ${c.unitsVisible} visible (context leads included), ${c.unitsOmitted} omitted by the size budget. Weak match: ${yesNo(pass2.jev.weakMatch)}. No strong match: ${yesNo(pass2.jev.noStrongMatch)}.`,
    pass2.usage,
  ].join('\n');
}

export function assembleCcDocsSearch(input: AssembleInput, opts: AssembleOptions = {}): string {
  const charLimit = opts.charLimit ?? CC_DOCS_RESPONSE_CHAR_LIMIT;
  if (!Number.isInteger(input.maxResults) || input.maxResults < 1) {
    throw new AppError({
      type: ErrorType.INVALID_INPUT,
      message: `Claude Code docs assembly: maxResults must be a positive integer, got ${input.maxResults}.`,
    });
  }
  const pass2 = 'notRun' in input.pass2 ? null : input.pass2;
  const { survivors, matched } = pass2 === null ? { survivors: [], matched: 0 } : selectCandidates(input, pass2);
  const cost = (chunk: string): number => chunk.length + SEPARATOR.length;

  const noStrongNote = pass2?.jev.noStrongMatch === true ? ' [no strong match: the single best section]' : '';
  const blockOf = (s: Candidate): string => unitBlock(s.unit, noStrongNote, `score ${s.score.toFixed(3)}`);
  const leadBlockOf = (s: Candidate): string => {
    if (s.lead === null) {
      throw internal('leadBlockOf called for a unit without a lead.');
    }
    return unitBlock(s.lead, ' [context lead of the section below]', 'context lead, not scored on its own');
  };

  const fixedChunks = (counts: Pass2Counts | null): string[] => {
    const chunks = [ccDocsSearchHeader(input.query), pass1Chunk(input.pass1)];
    if (pass2 === null) {
      chunks.push(`Pass 2: not run — ${(input.pass2 as { notRun: string }).notRun}`);
    } else if (counts !== null) {
      chunks.push(pass2Chunk(pass2, counts));
    }
    // WHY inside fixedChunks: fixedCost sums these chunks, so the moved lines are charged before any unit budget.
    for (const m of input.moved) {
      chunks.push(ccDocsMovedLine(m));
    }
    if (input.changelog !== undefined) {
      chunks.push(
        ccDocsChangelogPointer(input.changelog.url, input.changelog.score),
      );
    }
    if (input.diagnostics !== '') {
      chunks.push(input.diagnostics);
    }
    return chunks;
  };
  const omittedHeader = 'Sections omitted by the size budget (read each one with the instruction on its line):';

  const counts = (visible: number, omitted: number): Pass2Counts => ({
    windowsScored: pass2?.windows.length ?? 0,
    windowsSelected: pass2?.jev.selected.length ?? 0,
    unitsMatched: matched,
    unitsSelected: survivors.length,
    unitsVisible: visible,
    unitsOmitted: omitted,
  });

  // Worst-case count widths: every selected unit visible with its own lead (2 x selected) and every unit omitted.
  // The matched count is at most the number of selected windows, so it is rendered at that width.
  const worstCase = { ...counts(2 * survivors.length, survivors.length), unitsMatched: pass2?.jev.selected.length ?? 0 };
  const fixedCost = [...fixedChunks(worstCase), ...(pass2 === null ? [] : [omittedHeader])].reduce((sum, c) => sum + cost(c), 0);
  const listAllCost = survivors.reduce((sum, s) => sum + cost(listingLine(s.unit)), 0);
  // WHY this gate and not the final length check: the query is the only unbounded part of the fixed text, and at most
  // JEV_CONFIG.MAX_RESULTS units are selected (checked in selectCandidates), so fixed parts + the listing of all
  // selected units can exceed the limit only through a long query (or, at the extreme, long section listings). That is
  // user input (INVALID_INPUT), never an internal invariant failure.
  if (fixedCost + listAllCost > charLimit) {
    throw new AppError({
      type: ErrorType.INVALID_INPUT,
      message: `Claude Code docs search: the fixed parts (${fixedCost} characters) plus the listing of the selected sections (${listAllCost} characters) exceed the ${charLimit} limit; the cause is the section listing (page data longer than the measured reserve allows) or the query (${JSON.stringify(input.query).length} characters once JSON-encoded), so lower maxResults or shorten the query.`,
      suggestions: ['Lower maxResults.', 'Shorten the query.'],
    });
  }
  let remaining = charLimit - fixedCost - listAllCost;

  // Step 4: ONE best-first pass. A lead is charged to the first shown child only; it is shown only with a shown child.
  const shown = new Set<Candidate>();
  const shownLeadKeys = new Set<string>();
  for (const s of survivors) {
    const leadKey = s.lead === null ? null : unitKey(pageUrl(s.lead), s.lead.id);
    const leadCost = s.lead !== null && leadKey !== null && !shownLeadKeys.has(leadKey) ? cost(leadBlockOf(s)) : 0;
    const total = cost(blockOf(s)) + leadCost;
    if (total <= remaining) {
      remaining -= total;
      shown.add(s);
      if (leadKey !== null) {
        shownLeadKeys.add(leadKey);
      }
    }
  }

  // Step 5: display parts by (rank, byteRange.start); leads sit before their children by construction.
  const parts: Array<{ rank: number; start: number; block: string }> = [];
  const emittedLeads = new Set<string>();
  for (const s of shown) {
    parts.push({ rank: s.rank, start: s.unit.byteRange.start, block: blockOf(s) });
    if (s.lead !== null) {
      const leadKey = unitKey(pageUrl(s.lead), s.lead.id);
      if (!emittedLeads.has(leadKey)) {
        emittedLeads.add(leadKey);
        parts.push({ rank: s.rank, start: s.lead.byteRange.start, block: leadBlockOf(s) });
      }
    }
  }
  parts.sort((a, b) => a.rank - b.rank || a.start - b.start);
  const omitted = survivors.filter((s) => !shown.has(s)).sort((a, b) => a.rank - b.rank || a.unit.byteRange.start - b.unit.byteRange.start);

  const chunks = [
    ...fixedChunks(pass2 === null ? null : counts(shown.size + emittedLeads.size, omitted.length)),
    ...parts.map((p) => p.block),
    ...(omitted.length > 0 ? [omittedHeader, ...omitted.map((s) => listingLine(s.unit))] : []),
  ];
  const output = chunks.join(SEPARATOR);
  // Unreachable backstop for valid input (the gate above bounds fixed + listing, the fill bounds the rest): it fires only if cost accounting is wrong.
  if (output.length > charLimit) {
    throw internal(`the assembled response is ${output.length} characters, above the ${charLimit} limit.`);
  }
  return output;
}
