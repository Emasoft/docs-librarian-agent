/**
 * Fuzzy page prefilter for the Claude Code docs (TRDD-FG8GXGEF, pipeline step 2). Pure: no I/O.
 *
 * A field-weighted BM25 (BM25F) ranker over the docs pages: title 6, file name 5, headings 3, index summary 2, topic
 * path 1. Matching is OR over the tokenised query with prefix and typo tolerance, like the WWDC ranker it generalises
 * (src/tools/wwdc/wwdc-rank.ts): a page is a candidate when ANY term matches any field, so a long natural-language
 * query still reaches the page whose heading holds one rare word ("dependencies").
 *
 * WHY a separate module and not a shared core extracted from wwdc-rank.ts: the WWDC scorer is built around videos (a
 * transcript body, code examples, a scope switch, a phrase bonus, evidence snippets, a year tie-break) and its
 * constants are tuned for it; a shared core would need those seams parameterised without changing WWDC results, which
 * cannot be proven without touching its tests. The reusable pieces (`tokens`, `fold`, the vocabulary typo
 * expansion `expandTerm`) are already exported there and are imported as they are, so tokenisation, folding and typo
 * tolerance stay identical in both rankers.
 */

import { CC_DOCS_FUZZY_RANK_CONFIG, WWDC_RANK_CONFIG } from '../../utils/constants.js';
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

const { WEIGHTS, K1, B } = CC_DOCS_FUZZY_RANK_CONFIG;
type FieldName = keyof typeof WEIGHTS;
const FIELD_NAMES = Object.keys(WEIGHTS) as FieldName[];
// Same word characters as tokens() splits on, so the vocabulary holds exactly the words a query term can match.
const WORD_SPLIT = /[^a-z0-9@#+]+/;

const esc = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** One page's searchable text, folded once. The file name needs no splitting on '-': the matcher treats '-' as a word boundary. */
function foldedFields(p: RankablePage): Record<FieldName, string> {
  return {
    title: fold(p.title),
    slug: fold(p.slug),
    headings: fold(p.headings.map(h => h.text).join('\n')),
    summary: fold(p.summary ?? ''),
    topics: fold(p.topicPaths.join(' ')),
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
 * The k best pages for `query`, best first; ties keep the input order. Pages matching no term are never returned, so the
 * result can be shorter than k. An empty result means the query has no usable Latin term.
 */
export function rankDocsPages<T extends RankablePage>(query: string, pages: readonly T[], k: number): RankedDocsPage<T>[] {
  const terms = tokens(query);
  if (!terms.length || !pages.length || k <= 0) {
    return [];
  }
  const docs = pages.map(foldedFields);
  const vocab = new Set<string>();
  const avgLen = {} as Record<FieldName, number>;
  for (const f of FIELD_NAMES) {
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
      for (const f of FIELD_NAMES) {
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

  const ranked: RankedDocsPage<T>[] = [];
  pages.forEach((page, di) => {
    let covered = 0;
    let score = 0;
    wtf.forEach((col, i) => {
      if (col[di] > 0) {
        covered++;
        score += (idf[i] * col[di] * (K1 + 1)) / (col[di] + K1);
      }
    });
    if (covered) {
      // WHY (covered/total)^2: a page that matches most of the query terms beats one that matches a single rare term
      // many times; the same coverage factor as the WWDC ranker.
      ranked.push({ page, score: score * (covered / terms.length) ** 2, covered, total: terms.length });
    }
  });
  // Array.prototype.sort is stable: equal scores keep the input (index) order.
  return ranked.sort((a, b) => b.score - a.score).slice(0, k);
}
