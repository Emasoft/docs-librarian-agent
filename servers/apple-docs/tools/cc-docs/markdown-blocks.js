const H2_PATTERN = /^ {0,3}## (.*)$/;
const H3_PATTERN = /^ {0,3}### (.*)$/;
function scanLines(text) {
  const lines = [];
  let start = 0;
  while (start <= text.length) {
    let contentEnd = start;
    while (contentEnd < text.length && text[contentEnd] !== "\n" && text[contentEnd] !== "\r") {
      contentEnd++;
    }
    let nextStart = contentEnd;
    if (nextStart < text.length && text[nextStart] === "\r") {
      nextStart++;
    }
    if (nextStart < text.length && text[nextStart] === "\n") {
      nextStart++;
    }
    lines.push({ start, contentEnd, nextStart, content: text.slice(start, contentEnd) });
    if (nextStart === start) {
      break;
    }
    start = nextStart;
  }
  return lines;
}
const FENCE_PATTERN = /^[ \t]*(`{3,}|~{3,})(.*)$/;
function closesFence(line, fence) {
  const match = FENCE_PATTERN.exec(line);
  if (match === null) {
    return false;
  }
  const marker = match[1];
  const rest = match[2];
  if (rest.trim().length > 0) {
    return false;
  }
  if (marker.length < fence.marker.length) {
    return false;
  }
  if (fence.tilde) {
    return marker.startsWith("~~~");
  }
  return marker.startsWith("```");
}
function opensFence(line) {
  const match = FENCE_PATTERN.exec(line);
  if (match === null) {
    return null;
  }
  const marker = match[1];
  const info = match[2];
  const tilde = marker.startsWith("~~~");
  if (!tilde && info.includes("`")) {
    return null;
  }
  return { marker, tilde };
}
const RAW_HEADING_PATTERN = /^ {0,3}<h([23])(?=[\s>]|$)/i;
const TYPE1_PATTERN = /^ {0,3}<(script|pre|style|textarea)(?=[\s>]|$)/i;
const GENERIC_OPENER_PATTERN = /^ {0,3}<([A-Za-z][A-Za-z0-9-]*)(?=[\s>/]|$)/;
const VOID_ELEMENTS = /* @__PURE__ */ new Set([
  "area",
  "base",
  "br",
  "col",
  "embed",
  "hr",
  "img",
  "input",
  "link",
  "meta",
  "source",
  "track",
  "wbr"
]);
function isHeadingShaped(content) {
  return H2_PATTERN.test(content) || H3_PATTERN.test(content) || RAW_HEADING_PATTERN.test(content);
}
function findTagExtent(lines, startLine, startCol) {
  let quote = null;
  let braces = 0;
  for (let j = startLine; j < lines.length; j++) {
    const content = lines[j].content;
    if (j > startLine && (content.trim() === "" || opensFence(content) !== null || isHeadingShaped(content))) {
      return null;
    }
    for (let c = j === startLine ? startCol + 1 : 0; c < content.length; c++) {
      const ch = content[c];
      if (quote !== null) {
        if (ch === quote) {
          quote = null;
        }
        continue;
      }
      if (braces > 0) {
        if (ch === "{") {
          braces++;
        } else if (ch === "}") {
          braces--;
        }
        continue;
      }
      if (ch === '"' || ch === "'") {
        quote = ch;
      } else if (ch === "{") {
        braces = 1;
      } else if (ch === ">") {
        return { line: j, col: c + 1, selfClosing: content[c - 1] === "/" };
      }
    }
  }
  return null;
}
function maskInlineCode(content) {
  const runs = [...content.matchAll(/`+/g)];
  let masked = content;
  for (let a = 0; a < runs.length; a++) {
    const open = runs[a];
    const close = runs.slice(a + 1).find((run) => run[0].length === open[0].length);
    if (close === void 0) {
      continue;
    }
    const from = open.index;
    const to = close.index + close[0].length;
    masked = masked.slice(0, from) + " ".repeat(to - from) + masked.slice(to);
    a = runs.indexOf(close);
  }
  return masked;
}
function findTerminator(lines, i, from, isTerminated) {
  let fence = null;
  for (let j = i; j < lines.length; j++) {
    const content = lines[j].content;
    if (j > i) {
      if (fence !== null) {
        if (closesFence(content, fence)) {
          fence = null;
        }
        continue;
      }
      const opened = opensFence(content);
      if (opened !== null) {
        fence = opened;
        continue;
      }
    }
    if (isTerminated(j === i ? content.slice(from) : content)) {
      return j;
    }
  }
  return null;
}
function findBalancedEnd(lines, i, name, skips) {
  let skipped = 0;
  const tagPattern = new RegExp(`<(/?)${name}(?=[\\s>/]|$)`, "gi");
  let depth = 0;
  let started = false;
  let fence = null;
  let j = i;
  let col = 0;
  while (j < lines.length) {
    const rawContent = lines[j].content;
    if (col === 0 && j > i) {
      if (fence !== null) {
        if (closesFence(rawContent, fence)) {
          fence = null;
        }
        j++;
        continue;
      }
      const opened = opensFence(rawContent);
      if (opened !== null) {
        fence = opened;
        j++;
        continue;
      }
    }
    const content = maskInlineCode(rawContent);
    tagPattern.lastIndex = col;
    const match = tagPattern.exec(content);
    if (match === null) {
      j++;
      col = 0;
      continue;
    }
    const nameEnd = match.index + match[0].length;
    if (match[1] === "/") {
      if (/^\s*>/.test(content.slice(nameEnd))) {
        depth--;
        if (depth <= 0) {
          skips.count = skipped;
          return j;
        }
      }
      col = nameEnd;
      continue;
    }
    const extent = findTagExtent(lines, j, match.index);
    if (extent === null) {
      if (started) {
        skipped++;
        col = nameEnd;
        continue;
      }
      return null;
    }
    if (!extent.selfClosing) {
      depth++;
    } else if (!started) {
      skips.count = skipped;
      return extent.line;
    }
    started = true;
    j = extent.line;
    col = extent.col;
  }
  return null;
}
function findBlockEnd(lines, i, skips) {
  const content = lines[i].content;
  const orUnclosed = (end) => end === null ? "unclosed" : end;
  const type1 = TYPE1_PATTERN.exec(content);
  if (type1 !== null) {
    const closer = new RegExp(`</${type1[1]}\\s*>`, "i");
    return orUnclosed(findTerminator(lines, i, type1[0].length, (s) => closer.test(s)));
  }
  const lt = content.indexOf("<");
  if (lt < 0 || lt > 3 || content.slice(0, lt).trim() !== "") {
    return null;
  }
  const rest = content.slice(lt);
  if (rest.startsWith("<!--")) {
    return orUnclosed(findTerminator(lines, i, lt + 4, (s) => s.includes("-->")));
  }
  if (rest.startsWith("<![CDATA[")) {
    return orUnclosed(findTerminator(lines, i, lt + 9, (s) => s.includes("]]>")));
  }
  if (rest.startsWith("<?")) {
    return orUnclosed(findTerminator(lines, i, lt + 2, (s) => s.includes("?>")));
  }
  if (/^<![A-Za-z]/.test(rest)) {
    return orUnclosed(findTerminator(lines, i, lt + 2, (s) => s.includes(">")));
  }
  const generic = GENERIC_OPENER_PATTERN.exec(content);
  if (generic === null) {
    return null;
  }
  if (VOID_ELEMENTS.has(generic[1].toLowerCase())) {
    return i;
  }
  return orUnclosed(findBalancedEnd(lines, i, generic[1], skips));
}
const LIST_MARKER_PATTERN = /^([ \t]*)([-*+]|\d{1,9}[.)])(?:([ \t]+)(.*))?$/;
function listItemMarker(content) {
  const match = LIST_MARKER_PATTERN.exec(content);
  if (match === null) {
    return null;
  }
  const indent = match[1].length;
  const markerEnd = indent + match[2].length;
  const spaces = match[3]?.length ?? 0;
  const rest = match[4] ?? "";
  const gap = spaces === 0 || spaces >= 5 || rest === "" ? 1 : spaces;
  return { indent, contentIndent: markerEnd + gap };
}
const THEMATIC_BREAK_PATTERN = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/;
function isThematicBreak(content) {
  return THEMATIC_BREAK_PATTERN.test(content);
}
function splitTableCells(content) {
  let line = content.trim();
  let sawPipe = false;
  if (line.startsWith("|")) {
    line = line.slice(1);
    sawPipe = true;
  }
  const cells = [];
  let cell = "";
  let endsWithPipe = false;
  for (let c = 0; c < line.length; c++) {
    const ch = line[c];
    endsWithPipe = false;
    if (ch === "\\" && c + 1 < line.length) {
      cell += ch + line[c + 1];
      c++;
    } else if (ch === "|") {
      sawPipe = true;
      endsWithPipe = true;
      cells.push(cell);
      cell = "";
    } else {
      cell += ch;
    }
  }
  if (!endsWithPipe) {
    cells.push(cell);
  }
  return sawPipe ? cells : null;
}
const DELIMITER_CELL_PATTERN = /^\s*:?-+:?\s*$/;
function tableDelimiterCellCount(content) {
  const cells = splitTableCells(content);
  if (cells === null || cells.length === 0 || !cells.every((cell) => DELIMITER_CELL_PATTERN.test(cell))) {
    return null;
  }
  return cells.length;
}
function findTableEnd(lines, i) {
  if (i + 1 >= lines.length) {
    return null;
  }
  const header = lines[i].content;
  if (header.trim() === "" || isHeadingShaped(header)) {
    return null;
  }
  const headerCells = splitTableCells(header);
  const delimiterCells = tableDelimiterCellCount(lines[i + 1].content);
  if (headerCells === null || delimiterCells === null || headerCells.length !== delimiterCells) {
    return null;
  }
  const headerIndent = header.length - header.trimStart().length;
  let last = i + 1;
  for (let j = i + 2; j < lines.length; j++) {
    const content = lines[j].content;
    if (content.trim() === "" || content.length - content.trimStart().length < headerIndent || opensFence(content) !== null || isHeadingShaped(content) || isThematicBreak(content) || listItemMarker(content) !== null || /^ {0,3}>/.test(content) || findBlockEnd(lines, j, { count: 0 }) !== null) {
      break;
    }
    last = j;
  }
  return last;
}
const INLINE_TAG_PATTERN = /^<(\/?)([A-Za-z][A-Za-z0-9.-]*)(?=[\s>/]|$)/;
function findAcrossLines(lines, j, c, last, needle) {
  for (let k = j; k <= last; k++) {
    const at = lines[k].content.indexOf(needle, k === j ? c : 0);
    if (at >= 0) {
      return { line: k, col: at + needle.length };
    }
  }
  return null;
}
function findClosingBackticks(lines, j, c, last, n) {
  for (let k = j; k <= last; k++) {
    const runs = /`+/g;
    runs.lastIndex = k === j ? c : 0;
    for (let run = runs.exec(lines[k].content); run !== null; run = runs.exec(lines[k].content)) {
      if (run[0].length === n) {
        return { line: k, col: run.index + n };
      }
    }
  }
  return null;
}
function findClosingBrace(lines, j, c, last) {
  let depth = 0;
  for (let k = j; k <= last; k++) {
    const content = lines[k].content;
    for (let col = k === j ? c : 0; col < content.length; col++) {
      if (content[col] === "{") {
        depth++;
      } else if (content[col] === "}") {
        depth--;
        if (depth === 0) {
          return { line: k, col: col + 1 };
        }
      }
    }
  }
  return null;
}
function findInlineSpans(lines, first, last) {
  const spans = [];
  const openElements = [];
  const at = (line, col) => lines[line].start + col;
  let j = first;
  let c = 0;
  while (j <= last) {
    const content = lines[j].content;
    if (c >= content.length) {
      j++;
      c = 0;
      continue;
    }
    const ch = content[c];
    let end = null;
    let kind = "code span";
    if (ch === "\\") {
      c += 2;
      continue;
    } else if (ch === "`") {
      const n = /^`+/.exec(content.slice(c))?.[0].length ?? 1;
      end = findClosingBackticks(lines, j, c + n, last, n);
      if (end === null) {
        c += n;
        continue;
      }
    } else if (content.startsWith("<!--", c)) {
      kind = "comment";
      end = findAcrossLines(lines, j, c + 4, last, "-->");
    } else if (ch === "<") {
      const tag = INLINE_TAG_PATTERN.exec(content.slice(c));
      const extent = tag === null ? null : findTagExtent(lines, j, c);
      if (tag !== null && extent !== null && extent.line <= last) {
        kind = "tag";
        end = { line: extent.line, col: extent.col };
        const start = at(j, c);
        const name = tag[2];
        if (tag[1] === "/") {
          const index = openElements.map((open) => open.name).lastIndexOf(name);
          if (index >= 0) {
            spans.push({ kind: "element", start: openElements[index].start, end: at(end.line, end.col) });
            openElements.length = index;
          }
        } else if (!extent.selfClosing && !VOID_ELEMENTS.has(name.toLowerCase())) {
          openElements.push({ name, start });
        }
      }
    } else if (ch === "{") {
      kind = "expression";
      end = findClosingBrace(lines, j, c, last);
    }
    if (end === null) {
      c++;
      continue;
    }
    spans.push({ kind, start: at(j, c), end: at(end.line, end.col) });
    j = end.line;
    c = end.col;
  }
  return spans;
}
export {
  H2_PATTERN,
  H3_PATTERN,
  RAW_HEADING_PATTERN,
  closesFence,
  findBlockEnd,
  findInlineSpans,
  findTableEnd,
  findTagExtent,
  isHeadingShaped,
  isThematicBreak,
  listItemMarker,
  maskInlineCode,
  opensFence,
  scanLines,
  tableDelimiterCellCount
};
