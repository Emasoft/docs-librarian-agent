import { AppError, ErrorType } from "../../types/error.js";
import { JEV_CONFIG, PASS2_PAYLOAD_CAP_BYTES, WIDE_RECALL_CONFIG } from "../../utils/constants.js";
import { formatJevUsage, selectWithJev } from "../../utils/jev-select.js";
import { resolvePageSections } from "./page-sections.js";
import { buildScoringWindows, DEFAULT_ROW_CAP_BYTES } from "./scoring-windows.js";
function windowToJevRow(page, headingPath, evidence, label) {
  const breadcrumb = [page.title, ...headingPath].join(" > ");
  const row = { title: `${breadcrumb} (${label})` };
  if (page.summary) {
    row.summary = page.summary;
  }
  row.url = page.url;
  const topics = page.topicPaths.join(" | ");
  if (topics) {
    row.topics = topics;
  }
  row.evidence = evidence;
  return row;
}
function measureRow(row) {
  return Buffer.byteLength(JSON.stringify({ ...row, id: `r${JEV_CONFIG.BATCH_SIZE - 1}` }), "utf8");
}
function overCap(opts, what, observed, cap) {
  const { messages } = opts;
  return new AppError({
    type: ErrorType.INVALID_INPUT,
    message: `${messages.messagePrefix}: ${what} is ${observed}, above the cap (${cap}). ${messages.dropSentence}`,
    suggestions: [messages.suggestion]
  });
}
async function scoreJevPool(query, entries, opts) {
  opts.signal?.throwIfAborted();
  const { messages } = opts;
  const payloadCap = opts.payloadCapBytes ?? PASS2_PAYLOAD_CAP_BYTES;
  if (entries.length === 0) {
    throw new AppError({
      type: ErrorType.INVALID_INPUT,
      message: messages.emptyMessage
    });
  }
  if (entries.length > WIDE_RECALL_CONFIG.MAX_CANDIDATES) {
    throw overCap(
      opts,
      messages.poolWhat,
      `${entries.length} ${messages.entryNoun}`,
      `${WIDE_RECALL_CONFIG.MAX_CANDIDATES} ${messages.entryNoun}`
    );
  }
  const payloadBytes = entries.reduce((sum, entry) => sum + entry.rowBytes, 0);
  if (payloadBytes > payloadCap) {
    throw overCap(opts, messages.payloadWhat, `${payloadBytes} B`, `${payloadCap} B`);
  }
  const jev = await selectWithJev(query, entries.map((entry) => entry.row), {
    maxResults: JEV_CONFIG.MAX_RESULTS,
    source: opts.source,
    env: opts.env,
    fetchImpl: opts.fetchImpl,
    signal: opts.signal,
    sleep: opts.sleep
  });
  if (jev.scores.length !== entries.length || !jev.scores.every(Number.isFinite)) {
    throw new AppError({
      type: ErrorType.UNKNOWN,
      message: `${messages.messagePrefix}: internal invariant: Jev returned ${jev.scores.length} scores for ${entries.length} ${messages.entryNoun}, or a non-finite score; scores must align one-to-one with the pool.`
    });
  }
  const scored = entries.map((entry, i) => ({ payload: entry.payload, score: jev.scores[i] }));
  return { scored, jev, usage: formatJevUsage(jev) };
}
function buildPageUnitWindows(page, pageText, keepIds) {
  const { text, units, ids, parentIds } = resolvePageSections(page.url, pageText);
  const out = [];
  units.forEach((u, i) => {
    if (keepIds !== void 0 && !keepIds.has(ids[i])) {
      return;
    }
    const measure = (evidence, label) => measureRow(windowToJevRow(page, u.headingPath, evidence, label));
    const windows = buildScoringWindows(text, u.byteRange, { measureRow: measure, rowCapBytes: DEFAULT_ROW_CAP_BYTES });
    const unit = {
      id: ids[i],
      parentId: parentIds[i],
      headingPath: u.headingPath,
      level: u.level,
      byteRange: u.byteRange,
      body: u.body,
      text: text.slice(u.byteRange.start, u.byteRange.end)
    };
    out.push({
      unit,
      windows: windows.map((w) => {
        const row = windowToJevRow(page, u.headingPath, w.text, w.label);
        const rowBytes = measureRow(row);
        if (rowBytes > DEFAULT_ROW_CAP_BYTES) {
          throw new AppError({
            type: ErrorType.UNKNOWN,
            message: `Claude Code docs: internal invariant: the scoring row of ${page.url} > ${u.headingPath.join(" > ")} (${w.label}) is ${rowBytes} B, above the row cap (${DEFAULT_ROW_CAP_BYTES} B).`
          });
        }
        return { windowIndex: w.windowIndex, windowCount: w.windowCount, label: w.label, range: w.range, prefix: w.prefix, row, rowBytes };
      })
    });
  });
  return out;
}
export {
  buildPageUnitWindows,
  measureRow,
  scoreJevPool,
  windowToJevRow
};
