import { AppError, ErrorType } from "../../types/error.js";
import { renderInline, unsupportedNodeMarker } from "../doc-formatter.js";
import { logger } from "../../utils/logger.js";
const NO_KIND_HEADING = "(no kind heading)";
const NO_FRAMEWORK_HEADING = "(no framework heading)";
const BETA_ANNOUNCEMENT = /\b\d+(?:\.\d+)*\s+beta\b|\bthis beta\b/i;
const RELEASE_CANDIDATE_ANNOUNCEMENT = /\b\d+(\.\d+)*\s+(?:release\s+candidate|rc)\b/i;
function detectPrerelease(text) {
  if (BETA_ANNOUNCEMENT.test(text)) {
    return "beta";
  }
  return RELEASE_CANDIDATE_ANNOUNCEMENT.test(text) ? "release-candidate" : null;
}
const asNode = (value) => value !== null && typeof value === "object" ? value : {};
const asArray = (value) => Array.isArray(value) ? value : [];
function fenceFor(code) {
  const longest = Math.max(0, ...(code.match(/`+/g) ?? []).map((run) => run.length));
  return "`".repeat(Math.max(3, longest + 1));
}
function renderBlocks(blocks, references) {
  return asArray(blocks).map((block) => renderBlock(block, references)).join("\n\n");
}
function renderList(node, references, ordered) {
  const start = typeof node.start === "number" && Number.isInteger(node.start) ? node.start : 1;
  return asArray(node.items).map((item, index) => {
    const marker = ordered ? `${start + index}. ` : "- ";
    const text = renderBlocks(asNode(item).content, references);
    return marker + text.split("\n").join("\n" + " ".repeat(marker.length));
  }).join("\n");
}
function renderBlock(block, references) {
  const node = asNode(block);
  switch (node.type) {
    case "paragraph":
      return renderInline(node.inlineContent, references);
    case "codeListing": {
      const code = asArray(node.code).join("\n");
      const fence = fenceFor(code);
      const syntax = typeof node.syntax === "string" ? node.syntax : "";
      return `${fence}${syntax}
${code}
${fence}`;
    }
    case "aside": {
      const style = typeof node.style === "string" ? node.style : "";
      const label = typeof node.name === "string" && node.name !== "" ? node.name : style !== "" ? style.charAt(0).toUpperCase() + style.slice(1) : "Note";
      return `${label}: ${renderBlocks(node.content, references)}`.split("\n").map((line) => line === "" ? ">" : `> ${line}`).join("\n");
    }
    case "unorderedList":
      return renderList(node, references, false);
    case "orderedList":
      return renderList(node, references, true);
    case "thematicBreak":
      return "---";
    default: {
      const text = Array.isArray(node.inlineContent) ? renderInline(node.inlineContent, references) : typeof node.text === "string" ? node.text : "";
      if (text !== "") {
        return text;
      }
      logger.warn(`apple-sdk: unsupported block node type ${String(node.type)}; rendered as a marker`);
      return unsupportedNodeMarker(node.type);
    }
  }
}
function h4FollowsBeforeNextH2OrH3(blocks, from) {
  for (let index = from + 1; index < blocks.length; index += 1) {
    const node = asNode(blocks[index]);
    if (node.type !== "heading") {
      continue;
    }
    if (node.level === 4) {
      return true;
    }
    if (node.level === 2 || node.level === 3) {
      return false;
    }
  }
  return false;
}
function parseReleaseNotesPage(json, slug) {
  const root = asNode(json);
  if (!Array.isArray(root.primaryContentSections)) {
    throw new AppError({
      type: ErrorType.PARSE_ERROR,
      message: `Apple release notes page ${slug} has no primaryContentSections; the page format changed.`,
      suggestions: ["Open the page on developer.apple.com and report the format change."]
    });
  }
  const references = asNode(root.references);
  const title = typeof asNode(root.metadata).title === "string" ? asNode(root.metadata).title : slug;
  const overview = [];
  let firstOverviewParagraph;
  const sections = [];
  const open = {};
  let inOverview = true;
  const openSection = (framework, level, area) => {
    if (level === 3 && open.section?.level === 2 && open.section.kinds.length === 0) {
      sections.splice(sections.indexOf(open.section), 1);
    }
    const section = area === void 0 ? { framework, level, kinds: [] } : { framework, level, area, kinds: [] };
    sections.push(section);
    open.section = section;
    open.kind = void 0;
    return section;
  };
  const openKind = (section, kind) => {
    const opened = { kind, entries: [] };
    section.kinds.push(opened);
    open.kind = opened;
    return opened;
  };
  const currentKind = () => open.kind ?? openKind(open.section ?? openSection(NO_FRAMEWORK_HEADING, 3), NO_KIND_HEADING);
  for (const part of root.primaryContentSections) {
    const partNode = asNode(part);
    if (partNode.kind !== "content") {
      logger.warn(`apple-sdk: primary content section of kind ${String(partNode.kind)} in ${slug} is not parsed`);
      overview.push(unsupportedNodeMarker(`section:${String(partNode.kind)}`));
      continue;
    }
    const blocks = asArray(partNode.content);
    for (let index = 0; index < blocks.length; index += 1) {
      const block = blocks[index];
      const node = asNode(block);
      if (node.type === "heading" && typeof node.text === "string" && typeof node.level === "number" && node.level >= 2 && node.level <= 6) {
        const text = node.text.trim();
        if (node.level === 2 && text === "Overview") {
          inOverview = true;
          open.section = void 0;
          open.kind = void 0;
          open.area = void 0;
        } else if (node.level === 2) {
          inOverview = false;
          open.area = text;
          openSection(text, 2);
        } else if (node.level === 3 && open.area !== void 0) {
          inOverview = false;
          if (open.section?.level === 2 && !h4FollowsBeforeNextH2OrH3(blocks, index)) {
            openKind(open.section, text);
          } else {
            openSection(text, 3, open.area);
          }
        } else if (node.level === 3) {
          inOverview = false;
          openSection(text, 3);
        } else if (node.level === 4) {
          inOverview = false;
          openKind(open.section ?? openSection(NO_FRAMEWORK_HEADING, 3), text);
        } else if (inOverview) {
          overview.push(`**${text}**`);
        } else {
          currentKind().entries.push({ type: "note", text: `**${text}**` });
        }
        continue;
      }
      if (inOverview) {
        const rendered = renderBlock(block, references);
        overview.push(rendered);
        if (node.type === "paragraph" && firstOverviewParagraph === void 0) {
          firstOverviewParagraph = rendered;
        }
        continue;
      }
      if (node.type === "thematicBreak") {
        continue;
      }
      const kind = currentKind();
      if (node.type === "unorderedList" || node.type === "orderedList") {
        for (const item of asArray(node.items)) {
          kind.entries.push({ type: "bullet", text: renderBlocks(asNode(item).content, references) });
        }
      } else {
        kind.entries.push({ type: "note", text: renderBlock(block, references) });
      }
    }
  }
  const prerelease = detectPrerelease(title) ?? detectPrerelease(firstOverviewParagraph ?? "");
  const released = renderInline(root.abstract, references).trimStart().startsWith("Released ");
  return { title, overview: overview.join("\n\n"), prerelease, released, sections };
}
export {
  NO_FRAMEWORK_HEADING,
  NO_KIND_HEADING,
  parseReleaseNotesPage
};
