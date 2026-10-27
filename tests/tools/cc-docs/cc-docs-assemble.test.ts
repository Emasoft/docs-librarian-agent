/**
 * TRDD-WXJTXCAY increment 8b — assembly of the search response (work order
 * design/tasks/WXJTXCAY-inc8-work-order.md D5 to D8, slice 8b).
 *
 * Contract under test: collapse of windows to units, the user cap on UNITS, context leads attached through the
 * structural parent link only, best-first budget fill with an overflow listing (never truncation), display order,
 * counts, the two-pass output blocks, and the character-limit bound derived from the rendered output.
 *
 * No network: pass 2 results are built from markdown through the REAL resolvePageSections, with a score map.
 */

import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  assembleCcDocsSearch,
  assertCcDocsQueryFits,
  ccDocsMovedLine,
  ccDocsSearchHeader,
  type AssembleInput,
} from '../../../src/tools/cc-docs/cc-docs-assemble.js';
import { measureRow, windowToJevRow, type Pass2Result, type Pass2Unit, type Pass2Window } from '../../../src/tools/cc-docs/cc-docs-pass2.js';
import type { FetchedSelectedPage } from '../../../src/tools/cc-docs/cc-docs-fetch.js';
import { resolvePageSections } from '../../../src/tools/cc-docs/page-sections.js';
import { buildScoringWindows, DEFAULT_ROW_CAP_BYTES } from '../../../src/tools/cc-docs/scoring-windows.js';
import {
  CC_DOCS_CHANGELOG_URL,
  CC_DOCS_MAX_ENCODED_QUERY_CHARS,
  CC_DOCS_MOVED_TARGET_DISPLAY_CHARS,
  CC_DOCS_QUERY_COST_CAP_CHARS,
  CC_DOCS_QUERY_RESERVE_CHARS,
  CC_DOCS_QUERY_RESPONSE_CEILING_CHARS,
  CC_DOCS_RESPONSE_CHAR_LIMIT,
  CC_DOCS_RESPONSE_SEPARATOR,
  CC_DOCS_SEARCH_HEADER_PREFIX,
  JEV_CONFIG,
} from '../../../src/utils/constants.js';
import { AppError, ErrorType } from '../../../src/types/error.js';
import type { JevResult } from '../../../src/utils/jev-select.js';

interface PageSpec {
  slug: string;
  title: string;
  md: string;
}

/** sectionId -> score of its window, or an array: one window per entry. Units absent from the map get one unselected window. */
type ScoreMap = Record<string, number | number[] | { windows: Record<number, number> }>;

const urlOf = (slug: string): string => `https://code.claude.com/docs/en/${slug}.md`;

function fetchedPages(pages: PageSpec[]): FetchedSelectedPage[] {
  return pages.map((p, i) => ({
    index: i + 10, // deliberately not the array position: rank must come from the position, not .index
    score: 0.9,
    text: p.md,
    page: { url: urlOf(p.slug), title: p.title, topic: 'T', topicPaths: ['T'], summary: 'syn' },
  }));
}
/**
 * A Pass2Result built through the real resolvePageSections; `selected` is in score order, ties in reverse pool order.
 * A number or an array gives the unit that many synthetic windows (range = the whole unit, no prefix: fill() text has no
 * split point, so it cannot go through the real windowing). `{ windows }` gives the unit its REAL windows from
 * buildScoringWindows (cap `rowCap`), the listed ones (1-based windowIndex) selected with their score, the rest 0.01.
 */
function buildPass2(
  fetched: FetchedSelectedPage[],
  scores: ScoreMap,
  flags: { noStrongMatch?: boolean; weakMatch?: boolean; rowCap?: number } = {},
): Pass2Result {
  const windows: Pass2Window[] = [];
  const wanted: boolean[] = [];
  for (const f of fetched) {
    const { text, units, ids, parentIds } = resolvePageSections(f.page.url, f.text);
    units.forEach((u, i) => {
      const unit: Pass2Unit = {
        id: ids[i],
        parentId: parentIds[i],
        headingPath: u.headingPath,
        level: u.level,
        byteRange: u.byteRange,
        body: u.body,
        text: text.slice(u.byteRange.start, u.byteRange.end),
        page: f,
      };
      const entry = scores[ids[i]];
      if (entry !== undefined && !Array.isArray(entry) && typeof entry === 'object') {
        const real = buildScoringWindows(text, u.byteRange, {
          measureRow: (evidence, label) => measureRow(windowToJevRow(f.page, u.headingPath, evidence, label)),
          rowCapBytes: flags.rowCap ?? DEFAULT_ROW_CAP_BYTES,
        });
        for (const w of real) {
          const score = entry.windows[w.windowIndex];
          windows.push({ unit, windowIndex: w.windowIndex, windowCount: w.windowCount, label: w.label, range: w.range, prefix: w.prefix, score: score ?? 0.01 });
          wanted.push(score !== undefined);
        }
        return;
      }
      const list = entry === undefined ? [0.01] : Array.isArray(entry) ? entry : [entry];
      list.forEach((score, w) => {
        windows.push({ unit, windowIndex: w + 1, windowCount: list.length, label: `window ${w + 1}/${list.length}`, range: { ...u.byteRange }, prefix: '', score });
        wanted.push(entry !== undefined);
      });
    });
  }
  const selected = windows
    .map((w, index) => ({ index, score: w.score, wanted: wanted[index] }))
    .filter((w) => w.wanted)
    .sort((a, b) => b.score - a.score || b.index - a.index)
    .map(({ index, score }) => ({ index, score }));
  const jev: JevResult = {
    selected,
    noStrongMatch: flags.noStrongMatch ?? false,
    weakMatch: flags.weakMatch ?? false,
    scored: windows.length,
    scores: windows.map((w) => w.score),
    requests: 2,
    inputTokens: 12_345,
    costUsd: 0.0021,
    costEstimated: false,
  };
  return { windows, jev, usage: 'Jev: 2 requests, 12,345 input tokens, $0.0021' };
}

function input(pages: PageSpec[], scores: ScoreMap, over: Partial<AssembleInput> = {}, flags: { noStrongMatch?: boolean; rowCap?: number } = {}): AssembleInput {
  const fetched = fetchedPages(pages);
  return {
    query: 'how do hooks work',
    pass1: {
      candidatePages: 50,
      selectedPages: pages.length,
      fetchedPages: pages.length,
      weakMatch: false,
      noStrongMatch: false,
      usage: 'Jev: 1 request, 9,000 input tokens, $0.0010',
    },
    fetched,
    moved: [],
    pass2: buildPass2(fetched, scores, flags),
    maxResults: 20,
    diagnostics: '',
    ...over,
  };
}

const fill = (token: string, size: number): string => `${token} ${'x'.repeat(Math.max(0, size - token.length - 1))}`;
const count = (haystack: string, needle: string): number => haystack.split(needle).length - 1;
const page = (slug: string, md: string, title = `Title ${slug}`): PageSpec => ({ slug, title, md });
const ID = (slug: string, ...rest: string[]): string => [slug, ...rest].join('--');
const run = (i: AssembleInput, charLimit?: number): string => assembleCcDocsSearch(i, charLimit === undefined ? undefined : { charLimit });

describe('TRDD-WXJTXCAY increment 8b — assembleCcDocsSearch', () => {
  it('collapse: two windows of one unit yield one unit with the better score', () => {
    const p = page('c', '# C\n\nintro\n\n## A\n\nalpha-body\n\n## B\n\nbeta-body\n');
    const out = run(input([p], { [ID('c', 'a')]: [0.7, 0.9], [ID('c', 'b')]: 0.5 }));
    expect(count(out, 'alpha-body')).toBe(1);
    expect(out).toContain('score 0.900');
    expect(out).toMatch(/2 units selected/);
    expect(out).toMatch(/3 selected; 2 units selected of 2 matched/);
  });

  it('user-cap: maxResults counts UNITS, cut by score then page rank then byteRange.start', () => {
    const p1 = page('p1', '# P1\n\nintro\n\n## Y\n\ny-body\n\n## Z\n\nz-body\n');
    const p2 = page('p2', '# P2\n\nintro\n\n## X\n\nx-body\n');
    const scores = { [ID('p1', 'y')]: 0.9, [ID('p1', 'z')]: 0.9, [ID('p2', 'x')]: 0.9 };
    const two = run(input([p1, p2], scores, { maxResults: 2 }));
    expect(two).toMatch(/2 units selected of 3 matched/);
    expect(two).toContain('y-body');
    expect(two).toContain('z-body');
    expect(two).not.toContain('x-body');
    const one = run(input([p1, p2], scores, { maxResults: 1 }));
    expect(one).toContain('y-body');
    expect(one).not.toContain('z-body');
  });

  it('user-cap: the cut is by units, not by windows (a unit with many selected windows takes one slot)', () => {
    const p = page('w', '# W\n\nintro\n\n## A\n\na-body\n\n## B\n\nb-body\n\n## C\n\nc-body\n');
    const out = run(input([p], { [ID('w', 'a')]: [0.9, 0.8], [ID('w', 'b')]: 0.7, [ID('w', 'c')]: 0.6 }, { maxResults: 2 }));
    expect(out).toContain('a-body');
    expect(out).toContain('b-body');
    expect(out).toMatch(/2 units selected of 3 matched/);
    expect(out).not.toContain('c-body');
  });

  it('user-cap: a maxResults above the available units returns all of them and the counts line shows the numbers', () => {
    const p = page('v', '# V\n\nintro\n\n## A\n\na-body\n\n## B\n\nb-body\n\n## C\n\nc-body\n');
    const out = run(input([p], { [ID('v', 'a')]: 0.9, [ID('v', 'b')]: 0.8, [ID('v', 'c')]: 0.7 }, { maxResults: 50 }));
    expect(out).toMatch(/4 windows scored, 3 selected; 3 units selected of 3 matched, 3 visible/);
    expect(out).toContain('c-body');
  });

  const LEAD_PAGE = page('l', '# L\n\nintro\n\n## Parent\n\nparent-lead-text\n\n### Child\n\nchild-text\n\n### Other\n\nother-text\n');

  it('lead-attached: a selected level-3 shows its unselected nonempty lead, which consumes no maxResults slot', () => {
    const out = run(input([LEAD_PAGE], { [ID('l', 'parent', 'child')]: 0.9 }, { maxResults: 1 }));
    expect(out).toContain('child-text');
    expect(out).toContain('parent-lead-text');
    expect(out).toMatch(/1 units selected of 1 matched, 2 visible/);
  });

  it('no-sibling: unselected siblings are absent', () => {
    const out = run(input([LEAD_PAGE], { [ID('l', 'parent', 'child')]: 0.9 }));
    expect(out).not.toContain('other-text');
  });

  it('lead-selected-consumes-slot: a selected lead that beats its child takes the slot and is not free context', () => {
    const scores = { [ID('l', 'parent')]: 0.9, [ID('l', 'parent', 'child')]: 0.8 };
    const out = run(input([LEAD_PAGE], scores, { maxResults: 1 }));
    expect(out).toContain('parent-lead-text');
    expect(out).not.toContain('child-text');
    expect(out).not.toContain('[context lead');
    expect(out).toMatch(/1 units selected of 2 matched, 1 visible/);
  });

  it('lead-selected-consumes-slot (mirror): a child that beats the lead wins the slot and the lead returns as free context', () => {
    const scores = { [ID('l', 'parent')]: 0.8, [ID('l', 'parent', 'child')]: 0.9 };
    const out = run(input([LEAD_PAGE], scores, { maxResults: 1 }));
    expect(out).toContain('child-text');
    expect(out).toContain('parent-lead-text');
    expect(out).toContain('[context lead');
  });

  it('empty-lead-parent-adds-no-parent: a promoted level-3 attaches nothing, and the intro is never a parent', () => {
    const p = page('e', '# E\n\nintro-text\n\n## Empty\n\n### Kid\n\nkid-body\n');
    const out = run(input([p], { [ID('e', 'empty', 'kid')]: 0.9 }));
    expect(out).toContain('kid-body');
    expect(out).not.toContain('intro-text');
    expect(out).not.toContain('## Empty');
  });

  it('duplicate-h2-empty-lead: the promoted ### Y under the second ## Setup attaches NO parent (null link), through real resolvePageSections', () => {
    const md = '# Title\n\nIntro text here.\n\n## Setup\n\nLead of first setup.\n\n### X\n\nBody of X.\n\n## Setup\n\n### Y\n\nBody of Y.\n';
    const p = page('p', md);
    const resolved = resolvePageSections(urlOf('p'), md);
    expect(resolved.ids).toEqual(['p', 'p--setup', 'p--setup--x', 'p--setup--y']);
    const outY = run(input([p], { 'p--setup--y': 0.9 }));
    expect(outY).toContain('Body of Y.');
    expect(outY).not.toContain('Lead of first setup.');
    const outX = run(input([p], { 'p--setup--x': 0.9 }));
    expect(outX).toContain('Lead of first setup.');
  });

  it('no-duplicate: a lead whose two level-3 children are both selected appears once', () => {
    const scores = { [ID('l', 'parent', 'child')]: 0.9, [ID('l', 'parent', 'other')]: 0.8 };
    const out = run(input([LEAD_PAGE], scores));
    expect(count(out, 'parent-lead-text')).toBe(1);
    expect(out).toMatch(/2 units selected of 2 matched, 3 visible/);
  });

  it('lead of a unit with no scored window for its parent fails with the UNKNOWN invariant', () => {
    const i = input([LEAD_PAGE], { [ID('l', 'parent', 'child')]: 0.9 });
    const pass2 = i.pass2 as Pass2Result;
    pass2.windows = pass2.windows.filter((w) => w.unit.id !== ID('l', 'parent'));
    pass2.jev.selected = [];
    pass2.windows.forEach((w, index) => {
      if (w.unit.id === ID('l', 'parent', 'child')) {
        pass2.jev.selected.push({ index, score: 0.9 });
      }
    });
    expect(() => run(i)).toThrow(expect.objectContaining({ type: ErrorType.UNKNOWN }));
  });

  it('21 selected units with maxResults 21 fail the survivors <= JEV_CONFIG.MAX_RESULTS invariant with UNKNOWN', () => {
    const sections = Array.from({ length: 21 }, (_, n) => `## S${n}\n\nbody ${n}\n`).join('\n');
    const p = page('big21', `# Big\n\nintro\n\n${sections}`);
    const scores: ScoreMap = {};
    for (let n = 0; n < 21; n++) {
      scores[ID('big21', `s${n}`)] = 0.9 - n / 100;
    }
    const i = input([p], scores, { maxResults: 21 });
    expect((i.pass2 as Pass2Result).jev.selected).toHaveLength(21);
    expect(() => run(i)).toThrow(expect.objectContaining({ type: ErrorType.UNKNOWN, message: expect.stringContaining('selection cap') }));
  });

  it('ordering: pages in pass-1 order and parts by byteRange.start, not score order', () => {
    const p1 = page('o1', '# O1\n\nintro\n\n## A\n\nfirst-a\n\n## B\n\nsecond-b\n');
    const p2 = page('o2', '# O2\n\nintro\n\n## C\n\nthird-c\n');
    const out = run(input([p1, p2], { [ID('o1', 'a')]: 0.5, [ID('o1', 'b')]: 0.9, [ID('o2', 'c')]: 0.7 }));
    expect(out.indexOf('first-a')).toBeGreaterThan(-1);
    expect(out.indexOf('first-a')).toBeLessThan(out.indexOf('second-b'));
    expect(out.indexOf('second-b')).toBeLessThan(out.indexOf('third-c'));
  });

  it('counts: windows scored/selected and units selected/visible/omitted are exact, visible counting leads', () => {
    const big = fill('big-body', 30_000);
    const p = page('k', `# K\n\nintro\n\n## Parent\n\nparent-lead-text\n\n### Child\n\nchild-text\n\n## Big\n\n${big}\n`);
    const scores = { [ID('k', 'parent', 'child')]: 0.9, [ID('k', 'big')]: 0.8 };
    const out = run(input([p], scores), 20_000);
    // 4 windows scored: intro, parent lead, child, big.
    expect(out).toMatch(/4 windows scored, 2 selected; 2 units selected of 2 matched, 2 visible \(context leads included\), 1 omitted/);
    expect(out).toContain('child-text');
    expect(out).not.toContain('big-body');
  });

  it('budget-fill: best-first fill, not stop-at-first-miss; the unit that does not fit is listed with its direct-read instruction', () => {
    const p = page('b', `# B\n\nintro\n\n## One\n\n${fill('one-body', 1_000)}\n\n## Two\n\n${fill('two-body', 20_000)}\n\n## Three\n\n${fill('three-body', 1_000)}\n`);
    const scores = { [ID('b', 'one')]: 0.9, [ID('b', 'two')]: 0.8, [ID('b', 'three')]: 0.7 };
    const out = run(input([p], scores), 12_000);
    expect(out).toContain('one-body');
    expect(out).toContain(fill('one-body', 1_000));
    expect(out).toContain(fill('three-body', 1_000));
    expect(out).not.toContain('two-body');
    const line = out.split('\n').find((l) => l.startsWith('- ') && l.includes(ID('b', 'two')));
    expect(line).toBeDefined();
    expect(line).toContain('Title b > Two');
    expect(line).toContain(urlOf('b'));
    expect(line).toContain(`get_claude_code_doc_content {"url": "${urlOf('b')}", "sectionId": "${ID('b', 'two')}"}`);
  });

  it('lead-counts-and-needs-child: a lead that pushes its child over budget drops both together; the lead is never shown alone', () => {
    const p = page('n', `# N\n\nintro\n\n## Parent\n\n${fill('lead-body', 6_000)}\n\n### Child\n\n${fill('child-body', 3_000)}\n`);
    const scores = { [ID('n', 'parent', 'child')]: 0.9 };
    const tight = run(input([p], scores), 8_000);
    expect(tight).not.toContain('lead-body');
    expect(tight).not.toContain('child-body');
    expect(tight).toContain(`"sectionId": "${ID('n', 'parent', 'child')}"`);
    const roomy = run(input([p], scores));
    expect(roomy).toContain('lead-body');
    expect(roomy).toContain('child-body');
  });

  // No second pass could ever show the best child: A + lead > R implies A cannot fit after B has paid the lead, so single-pass vs two-pass is not a real choice.
  it('shared lead is charged once and shown once: the best child cannot afford the lead, a later cheaper child shows it, the best stays listed', () => {
    const p = page(
      's',
      `# S\n\nintro\n\n## Parent\n\n${fill('lead-body', 3_000)}\n\n### A\n\n${fill('a-body', 4_000)}\n\n### B\n\n${fill('b-body', 400)}\n\n### C\n\n${fill('c-body', 400)}\n`,
    );
    const scores = { [ID('s', 'parent', 'a')]: 0.9, [ID('s', 'parent', 'b')]: 0.8, [ID('s', 'parent', 'c')]: 0.7 };
    const out = run(input([p], scores), 6_600);
    expect(out).not.toContain('a-body');
    expect(out).toContain('b-body');
    expect(out).toContain('c-body');
    expect(count(out, 'lead-body')).toBe(1);
    expect(out.split('\n').some((l) => l.startsWith('- ') && l.includes(`"sectionId": "${ID('s', 'parent', 'a')}"`))).toBe(true);
  });

  it('oversize-unit: a unit larger than the whole limit is listed, never truncated', () => {
    const p = page('z', `# Z\n\nintro\n\n## Huge\n\n${fill('huge-body', 60_000)}\n`);
    const out = run(input([p], { [ID('z', 'huge')]: 0.9 }));
    expect(out).not.toContain('huge-body');
    expect(out).toContain(`"sectionId": "${ID('z', 'huge')}"`);
    expect(out.length).toBeLessThanOrEqual(CC_DOCS_RESPONSE_CHAR_LIMIT);
  });

  it('all-omitted-valid: every selected unit exceeds the budget, zero are shown and all are listed; no error', () => {
    const p = page('q', `# Q\n\nintro\n\n## A\n\n${fill('a-body', 60_000)}\n\n## B\n\n${fill('b-body', 60_000)}\n`);
    const out = run(input([p], { [ID('q', 'a')]: 0.9, [ID('q', 'b')]: 0.8 }));
    expect(out).not.toContain('a-body');
    expect(out).not.toContain('b-body');
    expect(out).toMatch(/2 units selected of 2 matched, 0 visible/);
    expect(out).toContain(`"sectionId": "${ID('q', 'a')}"`);
    expect(out).toContain(`"sectionId": "${ID('q', 'b')}"`);
  });

  describe('exact budget boundary', () => {
    const mk = (n: number): AssembleInput => {
      const p = page('x', `# X\n\nintro\n\n## Only\n\n${fill('only-body', n)}\n`);
      return input([p], { [ID('x', 'only')]: 0.9 });
    };
    it('budget-fill-exact-boundary: the exact remaining budget shows the unit, one character less lists it', () => {
      const i = mk(2_000);
      const allOmitted = run(i, 1_500); // the unit (2,000) cannot fit under 1,500: fixed parts + listing only
      // The shown output ends with the unit block, which starts at the first "\n\n## ".
      const shownOut = run(i);
      const blockLen = shownOut.length - (shownOut.indexOf('\n\n## ') + 2);
      // Widths of the counts are equal in both renderings (one unit), so bound = omitted output + one separator.
      const exact = allOmitted.length + 2 + blockLen + 2;
      expect(run(i, exact)).toContain('only-body');
      expect(run(i, exact - 1)).not.toContain('only-body');
    });
  });

  it('twenty-long-id-all-omitted: 20 selected units with long ids all omitted never throws and stays within the limit', () => {
    const { pages, scores } = twenty(41_000, false);
    const out = run(input(pages, scores));
    expect(out.length).toBeLessThanOrEqual(CC_DOCS_RESPONSE_CHAR_LIMIT);
    expect(out).toMatch(/20 units selected of 20 matched, 0 visible/);
  });

  it('twenty-long-id-omitted (MIX): one candidate lead+child sized to fit a fixed 10,000-character reserve is listed instead, within the limit', () => {
    const { pages, scores, candidateChildId, leadText, childText } = twenty(41_000, true);
    const out = run(input(pages, scores));
    // The test asserts its own discriminating preconditions from the rendered output.
    const O = out.length;
    const lineC = out.split('\n').find((l) => l.startsWith('- ') && l.includes(`"sectionId": "${candidateChildId}"`));
    expect(lineC).toBeDefined();
    const C_lo = leadText.length + childText.length;
    expect(O - (lineC as string).length + C_lo).toBeGreaterThan(CC_DOCS_RESPONSE_CHAR_LIMIT);
    // The candidate's MEASURED rendered cost, from block boundaries of an unconstrained rendering: from the lead block's
    // header line to the start of the first leaf block's header, plus one separator (2).
    const everything = run(input(pages, scores), 10_000_000);
    const leadHeaderAt = everything.lastIndexOf('\n\n## ', everything.indexOf('[context lead')) + 2;
    const nextBlockAt = everything.indexOf('\n\n## Claude Code reference documentation page number 01');
    expect(leadHeaderAt).toBeGreaterThan(1);
    expect(nextBlockAt).toBeGreaterThan(leadHeaderAt);
    const candidateCost = nextBlockAt - leadHeaderAt + 2;
    expect(candidateCost).toBeGreaterThan(C_lo);
    expect(candidateCost).toBeLessThanOrEqual(40_000);
    // Each of the 19 others renders to more than 40,000 characters (same rendering).
    const leafBlocks = everything.split('\n\n## ').filter((b) => b.includes('leaf-token-'));
    expect(leafBlocks).toHaveLength(19);
    for (const b of leafBlocks) {
      expect(b.length).toBeGreaterThan(40_000);
    }
    expect(O).toBeLessThanOrEqual(CC_DOCS_RESPONSE_CHAR_LIMIT);
    expect(out).not.toContain('lead-token');
    expect(out).not.toContain('child-token');
  });

  describe('two-pass output', () => {
    const p = page('t', '# T\n\nintro\n\n## A\n\na-body\n');
    it('prints both pass blocks with their own flags and usage, and the changelog pointer with its score and instruction', () => {
      const i = input([p], { [ID('t', 'a')]: 0.9 }, {
        changelog: { url: 'https://code.claude.com/docs/en/changelog.md', score: 0.87 },
        diagnostics: 'Diagnostics: none',
      });
      const out = run(i);
      expect(out).toContain('Pass 1 (pages): 50 candidate pages, 1 selected, 1 fetched. Weak match: no. No strong match: no.');
      expect(out).toContain('Jev: 1 request, 9,000 input tokens, $0.0010');
      expect(out).toContain('Pass 2 (sections):');
      expect(out).toContain('Jev: 2 requests, 12,345 input tokens, $0.0021');
      expect(out).toContain('score 0.870');
      // TRDD-WVPL9C17 inc 2d: the pointer names the version search first, then the version reader.
      expect(out).toContain('search_claude_code_changelog {"query": "...", "latest": N}; read with get_claude_code_changelog.');
      expect(out).toContain('Diagnostics: none');
    });
    it('pass 1 and pass 2 noStrongMatch together: one labelled unit and both flags set', () => {
      const i = input([p], { [ID('t', 'a')]: 0.2 }, { pass1: { candidatePages: 5, selectedPages: 1, fetchedPages: 1, weakMatch: false, noStrongMatch: true, usage: 'Jev: u1' } }, { noStrongMatch: true });
      const out = run(i);
      expect(count(out, 'No strong match: yes')).toBe(2);
      expect(out).toContain('[no strong match: the single best section]');
      expect(out).toMatch(/1 units selected of 1 matched, 1 visible/);
    });
    it('Pass 2 not run: names the reason and prints no pass-2 Jev line or counts', () => {
      const i: AssembleInput = {
        ...input([p], {}),
        pass2: { notRun: 'only the changelog was selected' },
        fetched: [],
        changelog: { url: 'https://code.claude.com/docs/en/changelog.md', score: 0.9 },
      };
      const out = run(i);
      expect(out).toContain('Pass 2: not run — only the changelog was selected');
      expect(count(out, 'Jev:')).toBe(1);
      expect(out).not.toContain('Pass 2 (sections)');
      expect(out).not.toContain('Sections omitted');
    });
  });

  const invalid = (queryLength: number, pages: PageSpec[], scores: ScoreMap): AppError => {
    try {
      run(input(pages, scores, { query: 'q'.repeat(queryLength) }));
    } catch (error) {
      if (error instanceof AppError) {
        return error;
      }
      throw error;
    }
    throw new Error('expected a throw');
  };

  it.each([['   '], ['\n\t'], ['']])('blank-query: %j is rejected by the preflight as INVALID_INPUT naming a blank query', query => {
    let caught: unknown;
    try {
      assertCcDocsQueryFits(query);
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(AppError);
    expect((caught as AppError).type).toBe(ErrorType.INVALID_INPUT);
    expect((caught as AppError).message).toContain('the query is blank');
    expect((caught as AppError).suggestions).toEqual(['Pass a query with non-whitespace text.']);
  });

  it('length-assertion (a): a query so long the fixed parts alone exceed the limit is INVALID_INPUT naming the query length', () => {
    const p = page('u', '# U\n\nintro\n\n## A\n\na-body\n');
    const error = invalid(60_000, [p], { [ID('u', 'a')]: 0.9 });
    expect(error.type).toBe(ErrorType.INVALID_INPUT);
    expect(error.message).toContain('60002 characters once JSON-encoded');
  });

  it('length-assertion (b): fixed parts fit but fixed parts plus the listing do not is INVALID_INPUT from the gate, not UNKNOWN', () => {
    const { pages, scores } = twenty(41_000, false);
    const error = invalid(40_000, pages, scores);
    expect(error.type).toBe(ErrorType.INVALID_INPUT);
    expect(error.message).toContain('plus the listing');
    expect(error.message).toContain('40002 characters once JSON-encoded');
    expect(error.suggestions).toEqual(['Lower maxResults.', 'Shorten the query.']);
  });

  it('length-assertion (c): the response never exceeds the limit over the big fixtures', () => {
    for (const withCandidate of [false, true]) {
      const { pages, scores } = twenty(41_000, withCandidate);
      for (const limit of [20_000, 30_000, CC_DOCS_RESPONSE_CHAR_LIMIT]) {
        expect(run(input(pages, scores), limit).length).toBeLessThanOrEqual(limit);
      }
    }
  });
});

/**
 * 19 leaf units of `size` characters plus a candidate lead+child (about 38,500 characters of text in all), all with
 * long headings so ids reach about 110 characters and breadcrumbs about 160. `withCandidate` false makes the
 * candidate a 20th leaf of `size` characters too.
 */
function twenty(size: number, withCandidate: boolean): {
  pages: PageSpec[];
  scores: ScoreMap;
  candidateChildId: string;
  leadText: string;
  childText: string;
} {
  const pages: PageSpec[] = [];
  const scores: ScoreMap = {};
  const longTitle = (n: number): string => `Claude Code reference documentation page number ${String(n).padStart(2, '0')}`;
  const h2 = (n: number): string => `Configuration of the extremely detailed section number ${String(n).padStart(2, '0')}`;
  const slug = (n: number): string => `a-rather-long-page-slug-used-for-the-budget-mix-${String(n).padStart(2, '0')}`;
  const leadText = fill('lead-token', 19_000);
  const childText = fill('child-token', 19_500);
  let candidateChildId = '';
  for (let n = 0; n < 20; n++) {
    if (n === 0 && withCandidate) {
      const md = `# C\n\nintro\n\n## ${h2(n)}\n\n${leadText}\n\n### Detailed child heading of the candidate section\n\n${childText}\n`;
      pages.push({ slug: slug(n), title: longTitle(n), md });
      candidateChildId = ID(slug(n), 'configuration-of-the-extremely-detailed-section-number-00', 'detailed-child-heading-of-the-candidate-section');
      scores[candidateChildId] = 0.99;
    } else {
      pages.push({ slug: slug(n), title: longTitle(n), md: `# L\n\nintro\n\n## ${h2(n)}\n\n${fill(`leaf-token-${n}`, size)}\n` });
      scores[ID(slug(n), `configuration-of-the-extremely-detailed-section-number-${String(n).padStart(2, '0')}`)] = 0.5 - n / 100;
    }
  }
  return { pages, scores, candidateChildId, leadText, childText };
}

describe('TRDD-WXJTXCAY increment 9b — query bound', () => {
  const MAX = CC_DOCS_MAX_ENCODED_QUERY_CHARS;
  const encodedOf = (q: string): number => JSON.stringify(q).length;

  it('query-bound-boundary: a query whose JSON-encoded length is exactly the maximum passes, one character more fails', () => {
    const atMax = 'a'.repeat(MAX - 2);
    expect(encodedOf(atMax)).toBe(MAX);
    expect(() => assertCcDocsQueryFits(atMax)).not.toThrow();
    const over = 'a'.repeat(MAX - 1);
    let error: unknown;
    try {
      assertCcDocsQueryFits(over);
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).type).toBe(ErrorType.INVALID_INPUT);
    expect((error as AppError).message).toContain(`${MAX + 1} characters once JSON-encoded`);
    expect((error as AppError).message).toContain(`above the ${MAX} limit`);
  });

  it('query-cost-cap-below-ceiling: the cost cap does not exceed the response ceiling and is the enforced maximum', () => {
    expect(CC_DOCS_QUERY_COST_CAP_CHARS).toBeLessThanOrEqual(CC_DOCS_QUERY_RESPONSE_CEILING_CHARS);
    expect(CC_DOCS_MAX_ENCODED_QUERY_CHARS).toBe(CC_DOCS_QUERY_COST_CAP_CHARS);
  });

  it('query-bound-counts-json-escapes: quotes whose raw length is under the maximum but whose JSON length is over fail', () => {
    const quotes = '"'.repeat(Math.floor(MAX / 2));
    expect(quotes.length).toBeLessThan(MAX);
    expect(encodedOf(quotes)).toBeGreaterThan(MAX);
    expect(() => assertCcDocsQueryFits(quotes)).toThrow(AppError);
  });

  it('query-bound-same-header: the preflight header helper is exactly the first line of the assembled response', () => {
    const p = page('h', '# H\n\nintro\n\n## A\n\na-body\n');
    const query = 'quote " and \\ backslash';
    expect(ccDocsSearchHeader(query)).toBe('Claude Code docs search: "quote \\" and \\\\ backslash"');
    const out = run(input([p], { [ID('h', 'a')]: 0.9 }, { query }));
    expect(out.startsWith(`${ccDocsSearchHeader(query)}\n\n`)).toBe(true);
  });

  it('query-bound-guarantees-late-gate (assemble-moved-line boundary): 20 moved lines and 20 units with listing lines near the corpus maximum, every fixed chunk at maximum width and a query at the maximum do not trip the assembler gate', () => {
    // MEASURED_WORST_NON_QUERY_CHARS is the worst non-query cost measured on the live corpus 2026-10-27 (see the
    // CC_DOCS_QUERY_RESERVE_CHARS note in src/utils/constants.ts). The fixture must cost at least that much, otherwise
    // it would not prove the reserve covers the measurement.
    // That value was measured for 20 units; the headings are sized so each listing line is at least 700 characters
    // (measured maximum 705). Raising JEV_CONFIG.MAX_RESULTS turns this test red; lowering it may not. Either way,
    // re-measure (see the CC_DOCS_QUERY_RESERVE_CHARS note in src/utils/constants.ts), never just lower the reserve.
    const MEASURED_WORST_NON_QUERY_CHARS = 22_667;
    // The 20 moved lines use the measured worst widths (title 99 characters, page URL 54) and a 5,000-character target,
    // which the line cuts to CC_DOCS_MOVED_TARGET_DISPLAY_CHARS: 457 characters each, 9,180 with separators. Margin of
    // the reserve over the measurement: 2,333; lowering CC_DOCS_QUERY_RESERVE_CHARS by 2,334 turns this test red.
    const movedFixture = Array.from({ length: JEV_CONFIG.MAX_RESULTS }, () => ({
      title: 'T'.repeat(99),
      url: `https://code.claude.com/docs/en/${'u'.repeat(19)}.md`,
      target: `https://claude.com/${'x'.repeat(5000)}`,
    }));
    expect(movedFixture[0].url.length).toBe(54);
    const heading = (n: number): string => `Sec ${String(n).padStart(2, '0')} ${'a'.repeat(147)}`;
    const UNITS = JEV_CONFIG.MAX_RESULTS;
    const names = Array.from({ length: UNITS }, (_, n) => heading(n));
    // A 3,000-character body per unit: none fits the budget left at the maximum query, so all MAX_RESULTS units
    // are listed and the output length is the fixed chunks plus the MAX_RESULTS listing lines, i.e. the non-query cost.
    const md = `# T\n\nintro\n\n${names.map((h) => `## ${h}\n\n${'x'.repeat(3000)}\n`).join('\n')}`;
    const p = page('troubleshooting', md, 'Troubleshooting');
    const resolved = resolvePageSections(urlOf('troubleshooting'), md);
    const scores: ScoreMap = {};
    for (const id of resolved.ids.slice(1)) {
      scores[id] = 0.9;
    }
    const url = urlOf('troubleshooting');
    const lineOf = (i: number, id: string): string =>
      `- Troubleshooting > ${names[i]} | ${url} | sectionId ${id} | read it with get_claude_code_doc_content {"url": ${JSON.stringify(url)}, "sectionId": ${JSON.stringify(id)}}`;
    resolved.ids.slice(1).forEach((id, i) => expect(lineOf(i, id).length).toBeGreaterThanOrEqual(700));
    const usage = 'Jev: 999 requests, 99 999 999 input tokens, $99.9999 (estimated)';
    // The query is at the response CEILING, not at the lower enforced maximum (the preflight would reject it as over the
    // cost cap), so the assembler is called directly. This keeps the reserve guarantee non-vacuous: the reserve is derived for the ceiling.
    const query = 'a'.repeat(CC_DOCS_QUERY_RESPONSE_CEILING_CHARS - 2);
    expect(encodedOf(query)).toBe(CC_DOCS_QUERY_RESPONSE_CEILING_CHARS);
    const base = input([p], scores, { query, maxResults: UNITS }, { noStrongMatch: true });
    const out = run({
      ...base,
      pass1: { candidatePages: 999, selectedPages: 21, fetchedPages: 20, weakMatch: true, noStrongMatch: true, usage },
      pass2: { ...(base.pass2 as Pass2Result), usage },
      changelog: { url: CC_DOCS_CHANGELOG_URL, score: 0.999 },
      moved: movedFixture,
      diagnostics: 'Diagnostics: totalEntries=275, retainedPages=203, placements=239, excluded=36.',
    });
    expect(out.length).toBeLessThanOrEqual(CC_DOCS_RESPONSE_CHAR_LIMIT);
    expect(out).toMatch(new RegExp(`${UNITS} units selected of ${UNITS} matched`));
    expect(out).toMatch(new RegExp(`0 visible \\(context leads included\\), ${UNITS} omitted`));
    const nonQuery = out.length - ccDocsSearchHeader(query).length - 2;
    expect(nonQuery).toBeGreaterThanOrEqual(MEASURED_WORST_NON_QUERY_CHARS);
  });

  it('query-bound-formula: the response ceiling plus the header prefix, the separator and the reserve is exactly the response limit', () => {
    expect(CC_DOCS_QUERY_RESPONSE_CEILING_CHARS + CC_DOCS_SEARCH_HEADER_PREFIX.length + CC_DOCS_RESPONSE_SEPARATOR.length + CC_DOCS_QUERY_RESERVE_CHARS).toBe(
      CC_DOCS_RESPONSE_CHAR_LIMIT,
    );
  });

  it('query-bound-counts-control-characters: a control character costs six encoded characters', () => {
    const ctl = '\u0001'.repeat(Math.floor((MAX - 2) / 6) + 1);
    expect(ctl.length).toBeLessThan(MAX);
    expect(encodedOf(ctl)).toBeGreaterThan(MAX);
    expect(() => assertCcDocsQueryFits(ctl)).toThrow(AppError);
    expect(() => assertCcDocsQueryFits('\u0001'.repeat(Math.floor((MAX - 2) / 6)))).not.toThrow();
  });
});

describe('TRDD-WXJTXCAY increment 9c — moved pages (Q8 option 2)', () => {
  const p = page('mv', '# M\n\nintro\n\n## A\n\na-body\n');
  const scores = { [ID('mv', 'a')]: 0.9 };
  const moved = { title: 'Claude Tag', url: urlOf('claude-tag'), target: 'https://claude.com/docs/claude-tag' };
  // Smallest charLimit the gate accepts: the pure assembler throws INVALID_INPUT below it.
  const minLimit = (i: AssembleInput): number => {
    let lo = 1;
    let hi = CC_DOCS_RESPONSE_CHAR_LIMIT;
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2);
      try {
        run(i, mid);
        hi = mid;
      } catch {
        lo = mid + 1;
      }
    }
    return lo;
  };

  it('assemble-moved-line: the moved line is rendered with its target and is counted in the size limit', () => {
    const out = run(input([p], scores, { moved: [moved] }));
    expect(out).toContain(
      `Moved outside the docs host (not searched): Claude Tag ${urlOf('claude-tag')} now at https://claude.com/docs/claude-tag.`,
    );
    expect(count(out, 'Moved outside the docs host')).toBe(1);
    // Counted in fixedCost: the smallest accepted limit grows by exactly the line plus its separator. A moved chunk
    // left out of fixedChunks is not rendered at all, so this difference and the line assertion above both fail.
    const line = ccDocsMovedLine(moved);
    expect(minLimit(input([p], scores, { moved: [moved] }))).toBe(minLimit(input([p], scores, { moved: [] })) + line.length + 2);
  });

  it('assemble-moved-target-truncated: a 5,000-character target renders bounded, with the cut announced', () => {
    const target = `https://claude.com/${'x'.repeat(5000)}`;
    const out = run(input([p], scores, { moved: [{ ...moved, target }] }));
    const line = ccDocsMovedLine({ ...moved, target });
    expect(out).toContain(line);
    expect(line).toContain(`now at ${target.slice(0, CC_DOCS_MOVED_TARGET_DISPLAY_CHARS)}… (target URL is ${target.length} characters, shown truncated).`);
    expect(out).not.toContain('x'.repeat(CC_DOCS_MOVED_TARGET_DISPLAY_CHARS + 1));
    expect(out.length).toBeLessThanOrEqual(CC_DOCS_RESPONSE_CHAR_LIMIT);
  });

  it('assemble-moved-target-short: a target that fits is shown in full with no truncation marker', () => {
    const out = run(input([p], scores, { moved: [moved] }));
    expect(out).not.toContain('shown truncated');
    const atBound = `https://claude.com/${'y'.repeat(CC_DOCS_MOVED_TARGET_DISPLAY_CHARS - 19)}`;
    expect(atBound.length).toBe(CC_DOCS_MOVED_TARGET_DISPLAY_CHARS);
    expect(ccDocsMovedLine({ ...moved, target: atBound })).toContain(`now at ${atBound}.`);
    expect(ccDocsMovedLine({ ...moved, target: atBound })).not.toContain('shown truncated');
    expect(ccDocsMovedLine({ ...moved, target: `${atBound}z` })).toContain('shown truncated');
  });
});

describe('TRDD-9A2NB0UF increment 2b — partly shown over-budget sections', () => {
  const COMMANDS_MD = readFileSync(path.join(__dirname, '../../fixtures/cc-docs-commands-all-commands.md'), 'utf8');
  const CMD_ID = 'commands--all-commands';
  const SEPARATOR_LEN = CC_DOCS_RESPONSE_SEPARATOR.length;
  const cmdPage = page('commands', `# Commands\n\nintro\n\n${COMMANDS_MD}`, 'Commands');
  const cmdUrl = urlOf('commands');
  // The REAL windows of the live unit, built exactly as pass 2 builds them.
  const resolved = resolvePageSections(cmdUrl, cmdPage.md);
  const unitIndex = resolved.ids.indexOf(CMD_ID);
  const unit = resolved.units[unitIndex];
  const fetched0 = fetchedPages([cmdPage])[0];
  const realWindows = buildScoringWindows(resolved.text, unit.byteRange, {
    measureRow: (evidence, label) => measureRow(windowToJevRow(fetched0.page, unit.headingPath, evidence, label)),
    rowCapBytes: DEFAULT_ROW_CAP_BYTES,
  });
  const M = realWindows.length;
  const cmdInput = (windows: Record<number, number>): AssembleInput => input([cmdPage], { [CMD_ID]: { windows } });
  // The smallest limit the gate accepts: the leftover for any window block is then zero, so nothing partial can show.
  const minLimit = (i: AssembleInput): number => {
    let lo = 1;
    let hi = CC_DOCS_RESPONSE_CHAR_LIMIT;
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2);
      try {
        run(i, mid);
        hi = mid;
      } catch {
        lo = mid + 1;
      }
    }
    return lo;
  };
  const blockOf = (w: (typeof realWindows)[number], score: string): string => `### window ${w.windowIndex}/${M} (score ${score})\n${w.prefix}${resolved.text.slice(w.range.start, w.range.end)}`;
  const headerOf = (indexes: number[], more: number): string =>
    `## Commands > All commands [partly shown: windows ${indexes.join(', ')} of ${M}${more > 0 ? `; ${more} more selected ${more === 1 ? 'window' : 'windows'} did not fit` : ''}; the whole section is ${COMMANDS_MD.length.toLocaleString('en-US')} characters, listed below]`;
  const partialText = (picks: Array<{ w: (typeof realWindows)[number]; score: string }>, more: number, best: string): string =>
    [headerOf(picks.map((p) => p.w.windowIndex), more), `sectionId: ${CMD_ID} | ${cmdUrl} | best window score ${best}`, ...picks.flatMap((p) => ['', blockOf(p.w, p.score)])].join('\n');

  it('fixture: the live unit is over the whole budget and has several real windows', () => {
    expect(resolved.units[unitIndex].byteRange.end - unit.byteRange.start).toBe(COMMANDS_MD.length);
    expect(resolved.text.slice(unit.byteRange.start, unit.byteRange.end)).toBe(COMMANDS_MD);
    expect(COMMANDS_MD.length).toBeGreaterThan(CC_DOCS_RESPONSE_CHAR_LIMIT);
    expect(M).toBeGreaterThanOrEqual(5);
  });

  it('partial: the best-scoring windows that fit are shown in window order with exact header and score lines, the rest skipped; the unit stays listed', () => {
    // A = best score, medium size; B = second score, the LARGEST window (cannot fit after A); C = third, the smallest; D = fourth.
    const bySize = [...realWindows].sort((x, y) => x.text.length - y.text.length);
    const B = bySize[bySize.length - 1];
    const C = bySize[0];
    const A = bySize[Math.floor(bySize.length / 2)];
    const D = bySize[1];
    expect(new Set([A, B, C, D]).size).toBe(4);
    const scoreOf = new Map([[A, 0.9], [B, 0.8], [C, 0.7], [D, 0.6]]);
    const windows = Object.fromEntries([...scoreOf].map(([w, s]) => [w.windowIndex, s]));
    // Scores are NOT in window order, so a score-order and a window-order rendering differ.
    const byScore = [A, B, C, D].map((w) => w.windowIndex);
    expect(byScore).not.toEqual([...byScore].sort((x, y) => x - y));
    expect(B.text.length).toBeGreaterThan(C.text.length + 500);
    const i = cmdInput(windows);
    const nothingFits = run(i, minLimit(i));
    expect(nothingFits).not.toContain('partly shown');
    const picks = [A, C].sort((x, y) => x.windowIndex - y.windowIndex).map((w) => ({ w, score: (scoreOf.get(w) as number).toFixed(3) }));
    const block = partialText(picks, 2, '0.900');
    // The budget counts every chunk WITH its separator while the join has one separator fewer, hence two separators: the block's own and that one.
    const limit = nothingFits.length + 2 * SEPARATOR_LEN + block.length;
    const out = run(i, limit);
    expect(out).toContain(`\n\n${block}\n\n`);
    expect(out.length).toBe(limit - SEPARATOR_LEN);
    expect(out.indexOf(`### window ${picks[0].w.windowIndex}/`)).toBeLessThan(out.indexOf(`### window ${picks[1].w.windowIndex}/`));
    expect(out).not.toContain(`### window ${B.windowIndex}/${M}`);
    expect(out).not.toContain(`### window ${D.windowIndex}/${M}`);
    // Listed for a full read as before, and counted both visible and omitted.
    expect(out).toContain(`"sectionId": "${CMD_ID}"`);
    expect(out).toMatch(/1 units selected of 1 matched, 1 visible \(context leads included\), 1 omitted by the size budget/);
    // One character less: the best window A alone is what fits? No: A plus C no longer fits, so fewer windows are shown.
    const less = run(i, limit - 1);
    expect(less).not.toContain(block);
    expect(less.length).toBeLessThanOrEqual(limit - 1);
  });

  it('partial: all selected windows fitting drops the "more selected windows" clause', () => {
    const a = realWindows[0];
    const b = realWindows[1];
    const i = cmdInput({ [a.windowIndex]: 0.5, [b.windowIndex]: 0.9 });
    const nothingFits = run(i, minLimit(i));
    const block = partialText([{ w: a, score: '0.500' }, { w: b, score: '0.900' }], 0, '0.900');
    const out = run(i, nothingFits.length + 2 * SEPARATOR_LEN + block.length);
    expect(out).toContain(`\n\n${block}\n\n`);
    expect(out).not.toContain('more selected windows did not fit');
  });

  it('no-window-fits: the unit stays omitted exactly as before (listing only, no window block)', () => {
    const i = cmdInput({ 3: 0.9, 5: 0.8 });
    const out = run(i, minLimit(i));
    expect(out).not.toContain('partly shown');
    expect(out).not.toContain('### window');
    expect(out).toMatch(/1 units selected of 1 matched, 0 visible \(context leads included\), 1 omitted by the size budget/);
    expect(out).toContain(`"sectionId": "${CMD_ID}"`);
  });

  it('non-ASCII: prefix + the unit slice is the scored window text for every real window of the live unit, and the response shows it', () => {
    expect(realWindows.some((w) => /[\u0080-\uFFFF]/.test(w.text))).toBe(true);
    expect(realWindows.some((w) => w.prefix !== '')).toBe(true);
    for (const w of realWindows) {
      expect(w.prefix + COMMANDS_MD.slice(w.range.start - unit.byteRange.start, w.range.end - unit.byteRange.start)).toBe(w.text);
    }
    const windows = Object.fromEntries(realWindows.map((w) => [w.windowIndex, 0.5 + w.windowIndex / 100]));
    const out = run(cmdInput(windows), 45_000);
    const shownIndexes = [...out.matchAll(/^### window (\d+)\/\d+ \(score/gm)].map((m) => Number(m[1]));
    expect(shownIndexes.length).toBeGreaterThan(1);
    for (const n of shownIndexes) {
      const w = realWindows[n - 1];
      expect(out).toContain(`### window ${n}/${M} (score ${(0.5 + n / 100).toFixed(3)})\n${w.text}`);
    }
    expect(out.length).toBeLessThanOrEqual(45_000);
  });

  it('a unit that fits alone but not with its lead stays omitted and is not partial (the lead defect is out of scope)', () => {
    const p = page('n2', `# N\n\nintro\n\n## Parent\n\n${fill('lead-body', 6_000)}\n\n### Child\n\n${fill('child-body', 3_000)}\n`);
    const out = run(input([p], { [ID('n2', 'parent', 'child')]: 0.9 }), 8_000);
    expect(out).not.toContain('partly shown');
    expect(out).not.toContain('child-body');
    expect(out).not.toContain('lead-body');
    expect(out).toContain(`"sectionId": "${ID('n2', 'parent', 'child')}"`);
  });

  it('pinned strings: the omitted header, the pass-2 counts line and the listing line are byte-for-byte what the query reserve was measured with', () => {
    const p = page('pin', `# Pin\n\nintro\n\n## A\n\na-body\n\n## B\n\n${fill('b-body', 60_000)}\n`);
    const out = run(input([p], { [ID('pin', 'a')]: 0.9, [ID('pin', 'b')]: 0.8 }));
    const lines = out.split('\n');
    expect(lines).toContain('Sections omitted by the size budget (read each one with the instruction on its line):');
    expect(lines).toContain(
      'Pass 2 (sections): 3 windows scored, 2 selected; 2 units selected of 2 matched, 1 visible (context leads included), 1 omitted by the size budget. Weak match: no. No strong match: no.',
    );
    expect(lines).toContain(
      '- Title pin > B | https://code.claude.com/docs/en/pin.md | sectionId pin--b | read it with get_claude_code_doc_content {"url": "https://code.claude.com/docs/en/pin.md", "sectionId": "pin--b"}',
    );
  });

  it('partial header literals: singular "1 more selected window", thousands separator, and the no-strong-match note', () => {
    const a = realWindows[0];
    const b = realWindows[1];
    const i = input([cmdPage], { [CMD_ID]: { windows: { [a.windowIndex]: 0.9, [b.windowIndex]: 0.5 } } }, {}, { noStrongMatch: true });
    const nothingFits = run(i, minLimit(i));
    const onlyA = partialText([{ w: a, score: '0.900' }], 1, '0.900').replace('All commands [partly', 'All commands [no strong match: the single best section] [partly');
    const out = run(i, nothingFits.length + 2 * SEPARATOR_LEN + onlyA.length);
    const header = out.split('\n').find((l) => l.startsWith('## Commands > All commands [no strong match')) as string;
    expect(header).toMatch(
      /^## Commands > All commands \[no strong match: the single best section\] \[partly shown: windows 1 of \d+; 1 more selected window did not fit; the whole section is \d{1,3}(,\d{3})+ characters, listed below\]$/,
    );
    expect(out).toContain(`\n\n${onlyA}\n\n`);
  });

  it('partial: two over-budget units compete for one leftover budget, the second gets only what is left', () => {
    const lines = (token: string, n: number): string => Array.from({ length: n }, (_, k) => `${token}-${k} ${'x'.repeat(90)}`).join('\n');
    const md = `# H\n\nintro\n\n## One\n\n${lines('one-body', 300)}\n\n## Two\n\n${lines('two-body', 300)}\n`;
    const h = page('h', md);
    const scores: ScoreMap = {
      'h--one': { windows: { 2: 0.95, 5: 0.9, 7: 0.85 } },
      'h--two': { windows: { 3: 0.8, 6: 0.75, 8: 0.7 } },
    };
    const limit = 13_000;
    const out = run(input([h], scores, {}, { rowCap: 3000 }), limit);
    const oneHeader = out.split('\n').find((l) => l.startsWith('## Title h > One [partly shown')) as string;
    expect(oneHeader).toBeDefined();
    const windowsIn = (text: string): number => [...text.matchAll(/^### window (\d+)\//gm)].length;
    expect(windowsIn(out)).toBeGreaterThan(0);
    const twoAt = out.indexOf('## Title h > Two [partly shown');
    const oneBlock = out.slice(out.indexOf(oneHeader), twoAt === -1 ? out.indexOf('\n\nSections omitted') : twoAt);
    expect(windowsIn(oneBlock)).toBe(3);
    expect(windowsIn(out)).toBe(4);
    // The second unit only ever receives what the first left: together they never exceed the budget, and the second shows strictly fewer windows than selected.
    expect(out.length).toBeLessThanOrEqual(limit);
    expect(out).toContain('## Title h > Two [partly shown: windows 3 of 12; 2 more selected windows did not fit;');
    // Both stay listed for a full read.
    expect(out).toContain('"sectionId": "h--one"');
    expect(out).toContain('"sectionId": "h--two"');
    expect(out).toContain('2 units selected of 2 matched, 2 visible (context leads included), 2 omitted by the size budget');
  });
  describe('mixed golden', () => {
    // The golden was generated by the assembler BEFORE the partial pass existed (oversized top-scored unit Big plus two small units that fit).
    const GOLDEN = readFileSync(path.join(__dirname, '../../fixtures/cc-docs-assemble-mixed-golden.txt'), 'utf8');
    const lines = (token: string, n: number): string => Array.from({ length: n }, (_, k) => `${token}-${k} ${'x'.repeat(90)}`).join('\n');
    const md = `# G\n\nintro\n\n## Big\n\n${lines('big-body', 300)}\n\n## SmallA\n\n${lines('smalla-body', 15)}\n\n## SmallB\n\n${lines('smallb-body', 15)}\n`;
    const g = page('g', md);
    const scores: ScoreMap = {
      'g--big': { windows: { 2: 0.95, 5: 0.6, 7: 0.8, 3: 0.7 } },
      'g--smalla': { windows: { 1: 0.8 } },
      'g--smallb': { windows: { 1: 0.7 } },
    };
    const out = run(input([g], scores, {}, { rowCap: 3000 }), 10_600);

    it('the small units appear exactly as in the golden; the only differences are the visible count and the added partial block', () => {
      const smallStart = '\n\n## Title g > SmallA';
      const at = out.indexOf('\n\n## Title g > Big [partly shown');
      expect(at).toBeGreaterThan(-1);
      const end = out.indexOf(smallStart);
      const block = out.slice(at + 2, end);
      const expected = GOLDEN.replace(', 2 visible', ', 3 visible').replace(smallStart, `\n\n${block}${smallStart}`);
      expect(out).toBe(expected);
    });

    it('the partial block uses only the budget the golden left over, whole windows only, and Big is still listed', () => {
      const header = out.split('\n').find((l) => l.startsWith('## Title g > Big [partly shown')) as string;
      expect(header).toMatch(/windows \d+(, \d+)* of 12(; \d+ more selected windows? did not fit)?; the whole section is \d{1,3}(,\d{3})* characters, listed below\]$/);
      const block = out.slice(out.indexOf(header), out.indexOf('\n\n## Title g > SmallA'));
      expect(out.length).toBe(GOLDEN.length + 2 + block.length);
      expect(out.length).toBeLessThanOrEqual(10_600);
      expect(out).toContain('"sectionId": "g--big"');
      // Not every selected window fitted (4 selected, the leftover is about two windows).
      expect(block).toContain('more selected windows did not fit');
    });
  });
});
