import { AppError, ErrorType } from "../../types/error.js";
import { closesFence, opensFence } from "./markdown-blocks.js";
const INJECTED_BLOCKQUOTE = [
  "> ## Documentation Index",
  "> Fetch the complete documentation index at: https://code.claude.com/docs/llms.txt",
  "> Use this file to discover all available pages before exploring further."
].join("\n");
function stripDocumentationIndexBlockquote(body) {
  if (!body.startsWith(INJECTED_BLOCKQUOTE)) {
    return body;
  }
  const rest = body.slice(INJECTED_BLOCKQUOTE.length);
  return rest.startsWith("\n\n") ? rest.slice(2) : rest;
}
function findBalancedWidgetSource(body, openLineStart) {
  const openLineEnd = body.indexOf("\n", openLineStart);
  if (openLineEnd === -1) {
    return null;
  }
  let depth = 0;
  for (let i = openLineStart; i < body.length; i++) {
    const ch = body[i];
    if (ch === "{") {
      depth++;
    } else if (ch === "}") {
      depth--;
      if (depth < 0) {
        return null;
      }
      if (depth === 0) {
        const lineStart = body.lastIndexOf("\n", i - 1) + 1;
        if (body.slice(lineStart, i + 2).startsWith("};") && (i + 2 >= body.length || body[i + 2] === "\n")) {
          return { start: openLineStart, end: i + 2 };
        }
      }
    }
  }
  return null;
}
function stripTopLevelWidgetSources(body) {
  let result = body;
  let searchFrom = 0;
  for (; ; ) {
    let openerStart = -1;
    let fence = null;
    for (let lineStart = 0; lineStart < result.length; ) {
      const lineEnd = result.indexOf("\n", lineStart);
      const line = (lineEnd === -1 ? result : result.slice(lineStart, lineEnd)).trimEnd();
      if (fence !== null) {
        if (closesFence(line, fence)) {
          fence = null;
        }
      } else {
        const opened = opensFence(line);
        if (opened !== null) {
          fence = opened;
        } else if (lineStart >= searchFrom && /^export const [A-Za-z_$][\w$]* = /.test(line)) {
          openerStart = lineStart;
          break;
        }
      }
      lineStart = lineEnd === -1 ? result.length : lineEnd + 1;
    }
    if (openerStart === -1) {
      break;
    }
    const widget = findBalancedWidgetSource(result, openerStart);
    if (!widget) {
      const lineEnd = result.indexOf("\n", openerStart);
      if (lineEnd === -1) {
        break;
      }
      searchFrom = lineEnd + 1;
      continue;
    }
    result = result.slice(0, widget.start) + result.slice(widget.end);
    if (widget.start > 0 && result[widget.start - 1] === "\n" && result[widget.start - 2] === "\n" && result[widget.start] === "\n") {
      result = result.slice(0, widget.start - 1) + result.slice(widget.start);
    }
    searchFrom = 0;
  }
  return result;
}
function stripCcDocsPageText(body) {
  return stripTopLevelWidgetSources(stripDocumentationIndexBlockquote(body));
}
function assertNonEmptyPageText(url, text) {
  if (text.length === 0) {
    throw new AppError({
      type: ErrorType.PARSE_ERROR,
      message: `Claude Code docs page returned an empty body for ${url}`,
      suggestions: ["Retry the request; no cached or stale fallback is used."]
    });
  }
}
export {
  assertNonEmptyPageText,
  stripCcDocsPageText,
  stripDocumentationIndexBlockquote,
  stripTopLevelWidgetSources
};
