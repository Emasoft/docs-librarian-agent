import { CC_DOCS_FUZZY_RANK_CONFIG, CC_DOCS_SECTION_RANK_CONFIG, WWDC_RANK_CONFIG } from "../../utils/constants.js";
import { expandTerm, fold, tokens } from "../wwdc/wwdc-rank.js";
const WORD_SPLIT = /[^a-z0-9@#+]+/;
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
function foldedPageFields(p) {
  return {
    title: fold(p.title),
    slug: fold(p.slug),
    headings: fold(p.headings.map((h) => h.text).join("\n")),
    summary: fold(p.summary ?? ""),
    topics: fold(p.topicPaths.join(" "))
  };
}
function foldedSectionFields(s) {
  return {
    heading: fold(s.headingPath.join("\n")),
    pageTitle: fold(s.pageTitle),
    slug: fold(s.slug),
    body: fold(s.body),
    summary: fold(s.summary ?? ""),
    topics: fold(s.topicPaths.join(" "))
  };
}
function countMatches(text, re) {
  let n = 0;
  re.lastIndex = 0;
  while (re.exec(text)) {
    n++;
  }
  return n;
}
function bm25f(query, items, k, fields, config) {
  const terms = tokens(query);
  if (!terms.length || !items.length || k <= 0) {
    return [];
  }
  const { WEIGHTS, K1, B } = config;
  const fieldNames = Object.keys(WEIGHTS);
  const docs = items.map(fields);
  const vocab = /* @__PURE__ */ new Set();
  const avgLen = {};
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
  const matchers = terms.map((t) => new RegExp(
    `(?<![a-z0-9])(${expandTerm(t, vocab).map(esc).join("|")})${t.length >= WWDC_RANK_CONFIG.PREFIX_MIN_LEN ? `[a-z0-9]{0,${WWDC_RANK_CONFIG.PREFIX_SUFFIX_MAX}}` : ""}(?![a-z0-9])`,
    "g"
  ));
  const wtf = matchers.map((re) => docs.map((d) => {
    let sum = 0;
    for (const f of fieldNames) {
      const tf = countMatches(d[f], re);
      if (tf) {
        sum += WEIGHTS[f] * tf / (1 - B + B * d[f].length / (avgLen[f] || 1));
      }
    }
    return sum;
  }));
  const n = docs.length;
  const idf = wtf.map((col) => {
    const df = col.filter((x) => x > 0).length;
    return Math.log(1 + (n - df + 0.5) / (df + 0.5));
  });
  const ranked = [];
  items.forEach((item, di) => {
    let covered = 0;
    let score = 0;
    wtf.forEach((col, i) => {
      if (col[di] > 0) {
        covered++;
        score += idf[i] * col[di] * (K1 + 1) / (col[di] + K1);
      }
    });
    if (covered) {
      ranked.push({ item, score: score * (covered / terms.length) ** 2, covered, total: terms.length });
    }
  });
  return ranked.sort((a, b) => b.score - a.score).slice(0, k);
}
function rankDocsPages(query, pages, k) {
  return bm25f(query, pages, k, foldedPageFields, CC_DOCS_FUZZY_RANK_CONFIG).map((h) => ({ page: h.item, score: h.score, covered: h.covered, total: h.total }));
}
function rankDocsSections(query, sections, k) {
  return bm25f(query, sections, k, foldedSectionFields, CC_DOCS_SECTION_RANK_CONFIG).map((h) => ({ section: h.item, score: h.score, covered: h.covered, total: h.total }));
}
export {
  rankDocsPages,
  rankDocsSections
};
