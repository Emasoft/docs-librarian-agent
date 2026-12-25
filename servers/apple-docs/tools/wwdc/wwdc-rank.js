import { WWDC_RANK_CONFIG } from "../../utils/constants.js";
const STOP = new Set(
  "a an the and or of to in on for with how what is are be my your using use into from at by about i do make".split(" ")
);
const WORD_SPLIT = /[^a-z0-9@#+]+/;
const { WEIGHTS: W, K1, B, MAX_EVIDENCE: MAX_TRANSCRIPT_EVIDENCE, PHRASE_BONUS_TITLE, PHRASE_BONUS_BODY, FIELD_SATURATION } = WWDC_RANK_CONFIG;
const fold = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const CONTRACTION = /['’](?:s|t|re|ve|ll|d|m)\b/g;
const tokens = (s) => [...new Set(fold(s).replace(CONTRACTION, "").split(WORD_SPLIT).filter((t) => t && !STOP.has(t)))];
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const count = (text, re) => {
  let n = 0;
  re.lastIndex = 0;
  while (re.exec(text)) {
    n++;
  }
  return n;
};
const has = (text, re) => {
  re.lastIndex = 0;
  return re.test(text);
};
const sat = (x, k = K1) => x ? x * (k + 1) / (x + k) : 0;
function withinOneEdit(a, b) {
  if (a === b) {
    return true;
  }
  const la = a.length;
  const lb = b.length;
  if (Math.abs(la - lb) > 1) {
    return false;
  }
  let i = 0;
  while (i < la && i < lb && a[i] === b[i]) {
    i++;
  }
  if (la === lb) {
    return a.slice(i + 1) === b.slice(i + 1) || a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2);
  }
  return la > lb ? a.slice(i + 1) === b.slice(i) : b.slice(i + 1) === a.slice(i);
}
function expandTerm(term, vocab) {
  const alts = [term];
  if (term.length >= WWDC_RANK_CONFIG.TYPO_MIN_LEN) {
    for (const w of vocab) {
      if (w[0] === term[0] && w !== term && withinOneEdit(term, w)) {
        alts.push(w);
      }
    }
  }
  return alts;
}
function buildCorpus(videos, language) {
  const wanted = language?.toLowerCase();
  const docs = videos.filter((v) => !/\(ASL\)$/.test(v.title)).map((v) => ({
    video: v,
    title: fold(v.title),
    topics: fold((v.topics ?? []).join(" ")),
    code: fold(codeExamplesOf(v, wanted).map((e) => e.code).join("\n")),
    tr: fold(v.transcript?.fullText ?? "")
  }));
  const vocab = /* @__PURE__ */ new Set();
  for (const d of docs) {
    for (const t of `${d.title} ${d.tr} ${d.code}`.split(WORD_SPLIT)) {
      if (t.length >= WWDC_RANK_CONFIG.VOCAB_MIN_LEN) {
        vocab.add(t);
      }
    }
  }
  const avgLen = docs.length ? docs.reduce((a, d) => a + d.tr.length, 0) / docs.length : 0;
  return { docs, vocab, avgLen };
}
function codeExamplesOf(v, wantedLanguage) {
  return (v.codeExamples ?? []).filter((e) => !wantedLanguage || e.language.toLowerCase() === wantedLanguage);
}
function rankVideos(corpus, query, scope = "both") {
  const phrase = fold(query).trim();
  const queryTerms = tokens(query);
  const terms = queryTerms.length ? queryTerms : phrase ? [phrase] : [];
  if (!terms.length) {
    return { ranked: [], terms: [], matchers: [], allTerms: 0 };
  }
  const matchers = terms.map((t) => new RegExp(
    `(?<![a-z0-9])(${expandTerm(t, corpus.vocab).map(esc).join("|")})${t.length >= WWDC_RANK_CONFIG.PREFIX_MIN_LEN ? `[a-z0-9]{0,${WWDC_RANK_CONFIG.PREFIX_SUFFIX_MAX}}` : ""}(?![a-z0-9])`,
    "g"
  ));
  const phraseRe = new RegExp(`(?<![a-z0-9])${esc(phrase)}(?![a-z0-9])`);
  const useTitle = scope === "both";
  const useCode = scope !== "transcript";
  const useTranscript = scope !== "code";
  const n = terms.length;
  const df = matchers.map(() => 0);
  const tfs = corpus.docs.map((d) => matchers.map((re, i) => {
    const tf = {
      title: useTitle ? count(d.title, re) : 0,
      topics: useTitle ? count(d.topics, re) : 0,
      code: useCode ? count(d.code, re) : 0,
      transcript: useTranscript ? count(d.tr, re) : 0
    };
    if (tf.title || tf.topics || tf.code || tf.transcript) {
      df[i]++;
    }
    return tf;
  }));
  const N = corpus.docs.length;
  const idf = df.map((f) => Math.log(1 + (N - f + 0.5) / (f + 0.5)));
  const ranked = [];
  let allTerms = 0;
  corpus.docs.forEach((d, di) => {
    let covered = 0;
    let titleCov = 0;
    let topicCov = 0;
    let title = 0;
    let topics = 0;
    let body = 0;
    const lenNorm = K1 * (1 - B + B * d.tr.length / corpus.avgLen);
    tfs[di].forEach((tf, i) => {
      if (!(tf.title + tf.topics + tf.code + tf.transcript)) {
        return;
      }
      covered++;
      if (tf.title) {
        titleCov++;
      }
      if (tf.topics) {
        topicCov++;
      }
      title += idf[i] * sat(tf.title, FIELD_SATURATION);
      topics += idf[i] * sat(tf.topics, FIELD_SATURATION);
      body += idf[i] * (W.code * sat(tf.code) + W.transcript * (tf.transcript * (K1 + 1) / (tf.transcript + lenNorm)));
    });
    if (!covered) {
      return;
    }
    if (covered === n) {
      allTerms++;
    }
    let score = W.title * title * (titleCov / n) + W.topics * topics * (topicCov / n) + body;
    if (phrase) {
      if (useTitle && has(d.title, phraseRe)) {
        score *= PHRASE_BONUS_TITLE;
      } else if (useTranscript && has(d.tr, phraseRe) || useCode && has(d.code, phraseRe)) {
        score *= PHRASE_BONUS_BODY;
      }
    }
    ranked.push({ video: d.video, score: score * (covered / n) ** 2, covered, total: n });
  });
  ranked.sort((a, b) => b.score - a.score || Number(b.video.year) - Number(a.video.year) || a.video.id.localeCompare(b.video.id));
  return { ranked, terms, matchers, allTerms };
}
function findEvidence(video, matchers, scope = "both", language) {
  const found = [];
  const distinctIn = (foldedLine) => matchers.reduce((a, re) => a + (has(foldedLine, re) ? 1 : 0), 0);
  if (scope !== "code" && video.transcript?.fullText) {
    const lines = video.transcript.fullText.split("\n");
    const foldedLines = fold(video.transcript.fullText).split("\n");
    const lineHits = [];
    foldedLines.forEach((line, i) => {
      const distinct = distinctIn(line);
      if (distinct) {
        lineHits.push({ i, distinct });
      }
    });
    lineHits.sort((a, b) => b.distinct - a.distinct || a.i - b.i);
    for (const { i, distinct } of lineHits.slice(0, MAX_TRANSCRIPT_EVIDENCE)) {
      found.push({
        type: "transcript",
        // Same context shape as the classic route: the line with its neighbours.
        context: [lines[i - 1] || "", lines[i], lines[i + 1] || ""].filter((l) => l.trim()).join(" ... "),
        distinct
      });
    }
  }
  if (scope !== "transcript") {
    for (const example of codeExamplesOf(video, language?.toLowerCase())) {
      const codeLines = example.code.split("\n");
      const foldedCode = fold(example.code).split("\n");
      let best;
      foldedCode.forEach((folded, i) => {
        const distinct = distinctIn(folded);
        if (distinct && (!best || distinct > best.distinct)) {
          best = { line: codeLines[i], distinct };
        }
      });
      if (best) {
        found.push({
          type: "code",
          context: `[${example.language}] ${example.title || ""}: ${best.line}`,
          timestamp: example.timestamp,
          distinct: best.distinct
        });
      }
    }
  }
  return found.sort((a, b) => b.distinct - a.distinct).slice(0, MAX_TRANSCRIPT_EVIDENCE).map(({ type, context, timestamp }) => ({ type, context, timestamp }));
}
export {
  buildCorpus,
  expandTerm,
  findEvidence,
  fold,
  rankVideos,
  tokens,
  withinOneEdit
};
