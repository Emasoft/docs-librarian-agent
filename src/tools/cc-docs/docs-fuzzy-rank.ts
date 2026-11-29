/**
 * Fuzzy pre-filter for the Claude Code docs (TRDD-FG8GXGEF, pipeline step 2). Pure: no I/O.
 *
 * A field-weighted BM25 (BM25F) ranker, in two forms over ONE core (`bm25f`):
 * - `rankDocsPages`: pages scored on title 6, file name 5, headings 3, index summary 2, topic path 1;
 * - `rankDocsSections`: sections scored on the section's own heading path, page title, file name, body, index summary and
 *   topic path (weights: CC_DOCS_SECTION_RANK_CONFIG).
 * Matching is OR over the tokenised query with prefix and typo tolerance, like the WWDC ranker it generalizes
 * (src/tools/wwdc/wwdc-rank.ts): an item is a candidate when ANY term matches any field, so a long natural-language
 * query still reaches the page whose heading holds one rare word ("dependencies").
 *
 * WHY a core shared by the two docs rankers and not one shared with wwdc-rank.ts: the WWDC scorer is built around videos (a
 * transcript body, code examples, a scope switch, a phrase bonus, evidence snippets, a year tie-break) and its
 * constants are tuned for it; a shared core would need those seams parameterized without changing WWDC results, which
 * cannot be proven without touching its tests. The reusable pieces (`tokens`, `fold`, the vocabulary typo
 * expansion `expandTerm`) are already exported there and are imported as they are, so tokenization, folding and typo
 * tolerance stay identical in all rankers.
 */

import { CC_DOCS_FUZZY_RANK_CONFIG, CC_DOCS_SECTION_RANK_CONFIG, WWDC_RANK_CONFIG } from '../../utils/constants.js';
import { expandTerm, fold, tokens } from '../wwdc/wwdc-rank.js';
import type { PageHeadings } from './docs-corpus.js';

/** What the ranker reads of a page; DocsCorpusPage satisfies it. */
export interface RankablePage {
  slug: string;
  title: string;
  summary?: string | undefined;
  topicPaths: string[];
  headings: PageHeadings;
}

export interface RankedDocsPage<T extends RankablePage> {
  page: T;
  score: number;
  /** Query terms found in at least one field of the page. */
  covered: number;
  /** Query terms searched. */
  total: number;
}

/** What the section ranker reads of a section; DocsCorpusSection satisfies it. */
export interface RankableSection {
  pageTitle: string;
  slug: string;
  summary?: string | undefined;
  topicPaths: string[];
  /** The section's own heading path (its parents included), empty for a page intro. */
  headingPath: string[];
  body: string;
}

export interface RankedDocsSection<T extends RankableSection> {
  section: T;
  score: number;
  /** Query terms found in at least one field of the section. */
  covered: number;
  /** Query terms searched. */
  total: number;
}

interface Bm25Config<F extends string> {
  WEIGHTS: Readonly<Record<F, number>>;
  K1: number;
  B: number;
}

interface Bm25Hit<T> {
  item: T;
  score: number;
  covered: number;
  total: number;
}

// Same word characters as tokens() splits on, so the vocabulary holds exactly the words a query term can match.
const WORD_SPLIT = /[^a-z0-9@#+]+/;

const esc = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** One page's searchable text, folded once. The file name needs no splitting on '-': the matcher treats '-' as a word boundary. */
function foldedPageFields(p: RankablePage) {
  return {
    title: fold(p.title),
    slug: fold(p.slug),
    headings: fold(p.headings.map(h => h.text).join('\n')),
    summary: fold(p.summary ?? ''),
    topics: fold(p.topicPaths.join(' ')),
  };
}

/** One section's searchable text, folded once. The heading field is the section's own path, so a parent heading counts too. */
function foldedSectionFields(s: RankableSection) {
  return {
    heading: fold(s.headingPath.join('\n')),
    pageTitle: fold(s.pageTitle),
    slug: fold(s.slug),
    body: fold(s.body),
    summary: fold(s.summary ?? ''),
    topics: fold(s.topicPaths.join(' ')),
  };
}

function countMatches(text: string, re: RegExp): number {
  let n = 0;
  re.lastIndex = 0;
  while (re.exec(text)) {
    n++;
  }
  return n;
}

/**
 * The k best items for `query`, best first; ties keep the input order. Items matching no term are never returned, so the
 * result can be shorter than k. An empty result means the query has no usable Latin term.
 * `fields` gives the folded text of each weighted field of an item; `config.WEIGHTS` names the fields and their weights.
 * WHY the field order comes from the weight table: float sums are order-sensitive, and rankDocsPages must keep
 * the exact scores it had before this core was extracted.
 */
function bm25f<T, F extends string>(
  query: string,
  items: readonly T[],
  k: number,
  fields: (item: T) => Record<F, string>,
  config: Bm25Config<F>,
): Bm25Hit<T>[] {
  const terms = tokens(query);
  if (!terms.length || !items.length || k <= 0) {
    return [];
  }
  const { WEIGHTS, K1, B } = config;
  const fieldNames = Object.keys(WEIGHTS) as F[];
  const docs = items.map(fields);
  const vocab = new Set<string>();
  const avgLen = {} as Record<F, number>;
  for (const f of fieldNames) {
    let total = 0;
    for (const d of docs) {
      total += d[f].length;
      for (const w of d[f].split(WORD_SPLIT)) {
        if (w.length >= WWDC_RANK_CONFIG.VOCAB_MIN_LEN) {
          vocab.add(w);
        }
      }
    }
    avgLen[f] = total / docs.length;
  }
  const matchers = terms.map(t =>
    new RegExp(
      `(?<![a-z0-9])(${expandTerm(t, vocab).map(esc).join('|')})${t.length >= WWDC_RANK_CONFIG.PREFIX_MIN_LEN ? `[a-z0-9]{0,${WWDC_RANK_CONFIG.PREFIX_SUFFIX_MAX}}` : ''}(?![a-z0-9])`,
      'g',
    ));

  // BM25F: per term, the field term frequencies are length-normalised and weighted into ONE pseudo-frequency, saturated once.
  // WHY not a sum of per-field BM25 scores: a term repeated across title, file name and headings must saturate, not add up.
  const wtf = matchers.map(re =>
    docs.map(d => {
      let sum = 0;
      for (const f of fieldNames) {
        const tf = countMatches(d[f], re);
        if (tf) {
          sum += (WEIGHTS[f] * tf) / (1 - B + (B * d[f].length) / (avgLen[f] || 1));
        }
      }
      return sum;
    }));
  const n = docs.length;
  const idf = wtf.map(col => {
    const df = col.filter(x => x > 0).length;
    return Math.log(1 + (n - df + 0.5) / (df + 0.5));
  });

  const ranked: Bm25Hit<T>[] = [];
  items.forEach((item, di) => {
    let covered = 0;
    let score = 0;
    wtf.forEach((col, i) => {
      if (col[di] > 0) {
        covered++;
        score += (idf[i] * col[di] * (K1 + 1)) / (col[di] + K1);
      }
    });
    if (covered) {
      // WHY (covered/total)^2: an item that matches most of the query terms beats one that matches a single rare term
      // many times; the same coverage factor as the WWDC ranker.
      ranked.push({ item, score: score * (covered / terms.length) ** 2, covered, total: terms.length });
    }
  });
  // Array.prototype.sort is stable: equal scores keep the input (index) order.
  return ranked.sort((a, b) => b.score - a.score).slice(0, k);
}

/** The k best pages for `query`, best first; ties keep the input order (see bm25f). */
export function rankDocsPages<T extends RankablePage>(query: string, pages: readonly T[], k: number): RankedDocsPage<T>[] {
  return bm25f(query, pages, k, foldedPageFields, CC_DOCS_FUZZY_RANK_CONFIG)
    .map(h => ({ page: h.item, score: h.score, covered: h.covered, total: h.total }));
}

/** The k best sections for `query`, best first; ties keep the input order (see bm25f). */
export function rankDocsSections<T extends RankableSection>(query: string, sections: readonly T[], k: number): RankedDocsSection<T>[] {
  return bm25f(query, sections, k, foldedSectionFields, CC_DOCS_SECTION_RANK_CONFIG)
    .map(h => ({ section: h.item, score: h.score, covered: h.covered, total: h.total }));
}
