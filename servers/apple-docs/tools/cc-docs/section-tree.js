import {
  closesFence,
  findBlockEnd,
  H2_PATTERN,
  H3_PATTERN,
  isHeadingShaped,
  opensFence,
  RAW_HEADING_PATTERN,
  scanLines
} from "./markdown-blocks.js";
function hasNonWhitespaceText(bodyStart, bodyEnd, text) {
  return text.slice(bodyStart, bodyEnd).trim().length > 0;
}
function closeUnit(text, open, bodyEnd) {
  return {
    headingPath: [open.headingText],
    body: text.slice(open.bodyStart, bodyEnd),
    byteRange: { start: open.start, end: bodyEnd },
    level: 2,
    parentStart: null,
    ...open.anchor === void 0 ? {} : { anchor: open.anchor }
  };
}
function closeChildUnit(text, open, bodyEnd) {
  return {
    headingPath: [open.parentHeadingText, open.headingText],
    body: text.slice(open.bodyStart, bodyEnd),
    byteRange: { start: open.start, end: bodyEnd },
    level: 3,
    parentStart: open.parentStart,
    ...open.anchor === void 0 ? {} : { anchor: open.anchor }
  };
}
const ANCHOR_PATTERN = /^ {0,3}<a\s(?:[^>]*\s)?(?:id|name)\s*=\s*(?:"([^"]*)"|'([^']*)')[^>]*>(?:\s*<\/a\s*>)?\s*$/i;
const ANCHOR_CLOSER_PATTERN = /^ {0,3}<\/a\s*>\s*$/i;
function detectRawHeading(text, lines, i) {
  const match = RAW_HEADING_PATTERN.exec(lines[i].content);
  if (match === null) {
    return null;
  }
  const level = match[1] === "2" ? 2 : 3;
  const closer = new RegExp(`</h${level}\\s*>`, "i");
  const tagStart = lines[i].start + match[0].length - 3;
  for (let k = i; k < lines.length; k++) {
    if (k > i && (lines[k].content.trim() === "" || isHeadingShaped(lines[k].content) || opensFence(lines[k].content) !== null)) {
      return "unclosed";
    }
    const from = k === i ? match[0].length : 0;
    const found = closer.exec(lines[k].content.slice(from));
    if (found === null) {
      continue;
    }
    const raw = text.slice(tagStart, lines[k].start + from + found.index);
    const openEnd = raw.indexOf(">");
    if (openEnd === -1) {
      return "unclosed";
    }
    const headingText = raw.slice(openEnd + 1).replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();
    return {
      // WHY not lines[k].nextStart: text after the closing tag on the same
      // line (`<h2>T</h2> trailing`) is inside the byte range and must belong
      // to the body, not vanish from body-based scoring.
      heading: {
        level,
        text: headingText,
        lineStart: lines[i].start,
        bodyStart: lines[k].start + from + found.index + found[0].length
      },
      end: k
    };
  }
  return "unclosed";
}
function countHeadingLinesInside(lines, i, end) {
  let count = 0;
  let fence = null;
  for (let k = i + 1; k <= end; k++) {
    const content = lines[k].content;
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
    if (isHeadingShaped(content)) {
      count++;
    }
  }
  return count;
}
function buildSectionTree(text, diagnostics) {
  const lines = scanLines(text);
  const units = [];
  let open = null;
  let openChild = null;
  let fence = null;
  let pendingAnchor = null;
  const counters = {
    rawHeadings: 0,
    anchors: 0,
    unclosedHtmlBlocks: 0,
    unclosedRawHeadings: 0,
    headingLinesInsideBlocks: 0,
    skippedNestedOpeners: 0,
    fencesOpenedAtIndent4Plus: 0,
    unclosedFences: 0
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (fence !== null) {
      if (closesFence(line.content, fence)) {
        fence = null;
      }
      continue;
    }
    const opened = opensFence(line.content);
    if (opened !== null) {
      if (line.content.length - line.content.trimStart().length >= 4) {
        counters.fencesOpenedAtIndent4Plus++;
      }
      fence = opened;
      pendingAnchor = null;
      continue;
    }
    if (line.content.trim() === "") {
      continue;
    }
    const anchor = ANCHOR_PATTERN.exec(line.content);
    if (anchor !== null) {
      pendingAnchor = { value: anchor[1] ?? anchor[2], start: line.start };
      continue;
    }
    if (pendingAnchor !== null && ANCHOR_CLOSER_PATTERN.test(line.content)) {
      continue;
    }
    let heading;
    const raw = detectRawHeading(text, lines, i);
    if (raw === "unclosed") {
      counters.unclosedRawHeadings++;
      pendingAnchor = null;
      continue;
    }
    if (raw !== null) {
      counters.rawHeadings++;
      heading = raw.heading;
      i = raw.end;
    } else {
      const skips = { count: 0 };
      const blockEnd = findBlockEnd(lines, i, skips);
      if (blockEnd !== null) {
        pendingAnchor = null;
        if (blockEnd === "unclosed") {
          counters.unclosedHtmlBlocks++;
        } else {
          counters.headingLinesInsideBlocks += countHeadingLinesInside(lines, i, blockEnd);
          counters.skippedNestedOpeners += skips.count;
          i = blockEnd;
        }
        continue;
      }
      const h3 = H3_PATTERN.exec(line.content);
      const h2 = h3 === null ? H2_PATTERN.exec(line.content) : null;
      if (h3 !== null) {
        heading = { level: 3, text: h3[1].trim(), lineStart: line.start, bodyStart: line.nextStart };
      } else if (h2 !== null) {
        heading = { level: 2, text: h2[1].trim(), lineStart: line.start, bodyStart: line.nextStart };
      } else {
        pendingAnchor = null;
        continue;
      }
    }
    const captured = pendingAnchor;
    pendingAnchor = null;
    if (heading.level === 3) {
      if (open === null) {
        continue;
      }
      const boundary2 = captured === null ? heading.lineStart : captured.start;
      if (openChild === null) {
        const leadPushed = hasNonWhitespaceText(open.bodyStart, boundary2, text);
        if (leadPushed) {
          units.push(closeUnit(text, open, boundary2));
        }
        open.leadParentStart = leadPushed ? open.start : null;
        open.hasH3Child = true;
      } else {
        units.push(closeChildUnit(text, openChild, boundary2));
      }
      if (captured !== null) {
        counters.anchors++;
      }
      openChild = {
        start: boundary2,
        headingText: heading.text,
        bodyStart: heading.bodyStart,
        parentHeadingText: open.headingText,
        parentStart: open.leadParentStart,
        anchor: captured?.value
      };
      continue;
    }
    const boundary = captured === null ? heading.lineStart : captured.start;
    if (captured !== null) {
      counters.anchors++;
    }
    if (openChild !== null) {
      units.push(closeChildUnit(text, openChild, boundary));
      openChild = null;
    }
    if (open !== null && !open.hasH3Child) {
      units.push(closeUnit(text, open, boundary));
    }
    open = {
      start: boundary,
      headingText: heading.text,
      bodyStart: heading.bodyStart,
      hasH3Child: false,
      leadParentStart: null,
      anchor: captured?.value
    };
  }
  if (fence !== null) {
    counters.unclosedFences = 1;
  }
  if (openChild !== null) {
    units.push(closeChildUnit(text, openChild, text.length));
  }
  if (open !== null && !open.hasH3Child) {
    units.push(closeUnit(text, open, text.length));
  }
  if (diagnostics !== void 0) {
    Object.assign(diagnostics, counters);
  }
  return units;
}
export {
  buildSectionTree
};
