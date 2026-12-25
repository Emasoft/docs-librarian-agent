import { logger } from "../utils/logger.js";
function formatDocumentHeader(jsonData) {
  let content = "";
  const title = jsonData.metadata?.title ?? jsonData.title ?? "Documentation";
  const statusInfo = [];
  const isBeta = jsonData.metadata?.platforms?.some((p) => p.beta) ?? false;
  const isDeprecated = jsonData.metadata?.platforms?.some((p) => p.deprecated) ?? false;
  if (isBeta) {
    statusInfo.push("**Beta**");
  }
  if (isDeprecated) {
    statusInfo.push("**Deprecated**");
  }
  const statusText = statusInfo.length > 0 ? ` (${statusInfo.join(", ")})` : "";
  content += `# ${title}${statusText}

`;
  if (jsonData.metadata?.roleHeading) {
    let roleInfo = `**${jsonData.metadata.roleHeading}**`;
    if (jsonData.metadata?.symbolKind) {
      roleInfo += ` (${jsonData.metadata.symbolKind})`;
    }
    content += `${roleInfo}

`;
  }
  return content;
}
function formatDocumentAbstract(jsonData) {
  if (!jsonData.abstract || !Array.isArray(jsonData.abstract)) {
    return "";
  }
  const abstractText = jsonData.abstract.map((item) => item?.text ?? "").join(" ").trim();
  return abstractText ? `${abstractText}

` : "";
}
function formatPlatformAvailability(jsonData) {
  if (!jsonData.metadata?.platforms || !Array.isArray(jsonData.metadata.platforms)) {
    return "";
  }
  let content = "## Platform Availability\n\n";
  jsonData.metadata.platforms.forEach((platform) => {
    content += formatPlatformLine(platform);
  });
  return content + "\n";
}
function formatPlatformLine(platform) {
  const platformStatus = [];
  if (platform.beta) {
    platformStatus.push("Beta");
  }
  if (platform.deprecated) {
    platformStatus.push("Deprecated");
  }
  if (platform.unavailable) {
    platformStatus.push("Unavailable");
  }
  let platformLine = `- **${platform.name}** ${platform.introducedAt ?? "Unknown"}+`;
  if (platform.deprecatedAt) {
    platformLine += ` | Deprecated in ${platform.deprecatedAt}`;
  }
  if (platform.obsoletedAt) {
    platformLine += ` | Obsoleted in ${platform.obsoletedAt}`;
  }
  if (platformStatus.length > 0) {
    platformLine += ` | Status: ${platformStatus.join(", ")}`;
  }
  return `${platformLine}
`;
}
function formatSeeAlsoSection(jsonData) {
  if (!jsonData.seeAlsoSections || !Array.isArray(jsonData.seeAlsoSections)) {
    return "";
  }
  let content = "## See Also\n\n";
  jsonData.seeAlsoSections.forEach((seeAlso) => {
    if (seeAlso.title && seeAlso.identifiers) {
      content += `### ${seeAlso.title}

`;
      content += formatSeeAlsoIdentifiers(seeAlso.identifiers);
    }
  });
  return content;
}
function formatSeeAlsoIdentifiers(identifiers) {
  let content = "";
  identifiers.forEach((identifier) => {
    const apiName = identifier.split("/").pop() ?? identifier;
    const apiPath = identifier.replace("doc://com.apple.SwiftUI/documentation/", "");
    const apiUrl = `https://developer.apple.com/documentation/${apiPath}`;
    content += `- [\`${apiName}\`](${apiUrl})
`;
  });
  return content + "\n";
}
function isSpecificAPIDocument(jsonData) {
  return jsonData.primaryContentSections?.some(
    (section) => section?.kind === "declarations"
  ) ?? false;
}
const LINKED_PAGE_KINDS = /* @__PURE__ */ new Set(["article", "collection", "collectionGroup", "overview", "technologies"]);
const APPLE_SITE = "https://developer.apple.com";
function inlineCode(code) {
  if (code === "") {
    return "";
  }
  const longest = Math.max(0, ...(code.match(/`+/g) ?? []).map((run) => run.length));
  const delimiter = "`".repeat(longest + 1);
  const pad = code.startsWith("`") || code.endsWith("`") ? " " : "";
  return `${delimiter}${pad}${code}${pad}${delimiter}`;
}
function renderReference(n, references) {
  const identifier = typeof n.identifier === "string" ? n.identifier : "";
  const entry = references?.[identifier];
  const title = (typeof n.overridingTitle === "string" ? n.overridingTitle : void 0) ?? entry?.overridingTitle ?? entry?.title;
  const fallback = title ?? (identifier.split("/").pop() ?? identifier);
  if (entry === void 0 || entry.type === void 0) {
    return inlineCode(fallback);
  }
  const raw = typeof entry.url === "string" ? entry.url : "";
  const url = raw === "" ? "" : new URL(raw, APPLE_SITE).href;
  if (entry.type === "link") {
    return url === "" || title === void 0 || title === url ? title ?? url : `${title} (${url})`;
  }
  const isSymbol = entry.role === "symbol" || entry.kind === "symbol";
  const isPage = !isSymbol && (LINKED_PAGE_KINDS.has(entry.kind ?? "") || LINKED_PAGE_KINDS.has(entry.role ?? ""));
  if (entry.type === "topic" && isPage) {
    return url === "" ? fallback : `${fallback} (${url})`;
  }
  return inlineCode(fallback);
}
function unsupportedNodeMarker(type) {
  return `[unsupported Apple node: ${typeof type === "string" ? type : "(no type)"}]`;
}
function renderInline(inlineContent, references) {
  if (!Array.isArray(inlineContent)) {
    return "";
  }
  return inlineContent.map((node) => renderInlineNode(node, references)).join("");
}
function renderInlineNode(node, references) {
  const n = node ?? {};
  const type = n.type;
  switch (type) {
    case "text":
      return typeof n.text === "string" ? n.text : "";
    case "codeVoice":
      return typeof n.code === "string" ? inlineCode(n.code) : "";
    case "reference":
      return renderReference(n, references);
    case "strong":
      return `**${renderInline(n.inlineContent, references)}**`;
    case "emphasis":
      return `*${renderInline(n.inlineContent, references)}*`;
    case "link": {
      const destination = typeof n.destination === "string" ? n.destination : "";
      const text = Array.isArray(n.inlineContent) ? renderInline(n.inlineContent, references) : typeof n.title === "string" ? n.title : destination;
      return destination === "" || text === destination ? text : `${text} (${destination})`;
    }
    default: {
      const text = typeof n.text === "string" ? n.text : typeof n.code === "string" ? n.code : Array.isArray(n.inlineContent) ? renderInline(n.inlineContent, references) : "";
      if (text !== "") {
        return text;
      }
      logger.warn(`apple-sdk: unsupported inline node type ${String(type)}; rendered as a marker`);
      return unsupportedNodeMarker(type);
    }
  }
}
export {
  formatDocumentAbstract,
  formatDocumentHeader,
  formatPlatformAvailability,
  formatSeeAlsoSection,
  isSpecificAPIDocument,
  renderInline,
  unsupportedNodeMarker
};
