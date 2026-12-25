import { convertToJsonApiUrl } from "../utils/url-converter.js";
import { httpClient } from "../utils/http-client.js";
import { logger } from "../utils/logger.js";
import { ASSET_REFERENCE_TYPES } from "../utils/constants.js";
function orderReferences(references, topicSections) {
  const kept = new Map(
    Object.entries(references).filter(([, ref]) => ref.url || !ASSET_REFERENCE_TYPES.has(ref.type ?? ""))
  );
  const ordered = /* @__PURE__ */ new Set();
  for (const section of topicSections ?? []) {
    for (const id of section.identifiers ?? []) {
      if (kept.has(id)) {
        ordered.add(id);
      }
    }
  }
  for (const id of kept.keys()) {
    ordered.add(id);
  }
  return [...ordered].map((id) => [id, kept.get(id)]);
}
async function handleResolveReferencesBatch(sourceUrl, maxReferences = 20, filterByType = "all") {
  try {
    logger.info(`Resolving references from: ${sourceUrl}`);
    const jsonApiUrl = convertToJsonApiUrl(sourceUrl);
    if (!jsonApiUrl) {
      throw new Error("Invalid Apple Developer Documentation URL");
    }
    const data = await httpClient.getJson(jsonApiUrl);
    if (!data.references || Object.keys(data.references).length === 0) {
      return `No references found in: ${sourceUrl}`;
    }
    const filteredReferences = filterReferences(data.references, filterByType);
    const limitedReferences = orderReferences(filteredReferences, data.topicSections).slice(0, maxReferences);
    const resolvedReferences = [];
    for (const [identifier, refData] of limitedReferences) {
      const resolved = await resolveReference(identifier, refData);
      if (resolved) {
        resolvedReferences.push(resolved);
      }
    }
    return formatResolvedReferences(sourceUrl, resolvedReferences, data.metadata?.title);
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    return `Error: Failed to resolve references: ${errorMessage}`;
  }
}
function filterReferences(references, filterByType) {
  if (filterByType === "all") {
    return references;
  }
  const filtered = {};
  for (const [identifier, refData] of Object.entries(references)) {
    const matchesFilter = refData.role === filterByType || refData.kind === filterByType || refData.type === filterByType || refData.symbolKind === filterByType;
    if (matchesFilter) {
      filtered[identifier] = refData;
    }
  }
  return filtered;
}
async function resolveReference(identifier, refData) {
  try {
    const resolved = {
      identifier,
      // WHY: a download reference can carry no title; its archive file name (last url segment) is the only label there is.
      title: refData.title || refData.type === "download" && refData.url?.split("/").pop() || "Unknown",
      url: refData.url ? `https://developer.apple.com${refData.url}` : "#",
      type: refData.type || "unknown",
      role: refData.role || "unknown",
      kind: refData.kind,
      symbolKind: refData.symbolKind
    };
    if (refData.abstract && Array.isArray(refData.abstract)) {
      resolved.abstract = refData.abstract.map((item) => item.text || "").join(" ").trim();
    }
    if (refData.fragments && Array.isArray(refData.fragments)) {
      resolved.fragments = refData.fragments.map((fragment) => ({
        kind: fragment.kind || "text",
        text: fragment.text || ""
      }));
    }
    if (refData.platforms && Array.isArray(refData.platforms)) {
      resolved.platforms = refData.platforms.map((platform) => ({
        name: platform.name || "Unknown",
        introducedAt: platform.introducedAt,
        beta: platform.beta || false,
        deprecated: platform.deprecated || false
      }));
    }
    return resolved;
  } catch (error) {
    logger.error(`Failed to resolve reference ${identifier}:`, error);
    return null;
  }
}
function formatResolvedReferences(sourceUrl, references, sourceTitle) {
  if (references.length === 0) {
    return `No references could be resolved from: ${sourceUrl}`;
  }
  const title = sourceTitle || new URL(sourceUrl).pathname.split("/").pop() || "Document";
  let content = `# References from ${title}

`;
  content += `**Source:** [${sourceUrl}](${sourceUrl})

`;
  content += `**Resolved ${references.length} references:**

`;
  const groupedReferences = groupReferencesByRole(references);
  for (const [role, refs] of Object.entries(groupedReferences)) {
    content += `## ${formatRoleTitle(role)} (${refs.length})

`;
    for (const ref of refs) {
      content += formatSingleReference(ref);
    }
  }
  content += `---

*Total: ${references.length} references resolved*`;
  return content;
}
function groupReferencesByRole(references) {
  const groups = {};
  for (const ref of references) {
    const role = ref.role || "unknown";
    if (!groups[role]) {
      groups[role] = [];
    }
    groups[role].push(ref);
  }
  return groups;
}
function formatRoleTitle(role) {
  const roleTitles = {
    "symbol": "API Symbols",
    "collection": "Collections",
    "article": "Articles",
    "sampleCode": "Sample Code",
    "overview": "Overviews",
    "collectionGroup": "Collection Groups",
    "unknown": "Other References"
  };
  return roleTitles[role] || role.charAt(0).toUpperCase() + role.slice(1);
}
function formatSingleReference(ref) {
  let content = `### [${ref.title}](${ref.url})
`;
  if (ref.fragments && ref.fragments.length > 0) {
    const codeSignature = ref.fragments.map((f) => f.text).join("");
    if (codeSignature.trim()) {
      content += `\`\`\`swift
${codeSignature}\`\`\`

`;
    }
  }
  if (ref.abstract) {
    content += `${ref.abstract}

`;
  }
  const metadata = [];
  if (ref.kind) {
    metadata.push(`Kind: ${ref.kind}`);
  }
  if (ref.symbolKind) {
    metadata.push(`Symbol: ${ref.symbolKind}`);
  }
  if (metadata.length > 0) {
    content += `*${metadata.join(" | ")}*

`;
  }
  if (ref.platforms && ref.platforms.length > 0) {
    const platformInfo = ref.platforms.map((p) => {
      let info = p.name;
      if (p.introducedAt) {
        info += ` ${p.introducedAt}+`;
      }
      if (p.beta) {
        info += " (Beta)";
      }
      if (p.deprecated) {
        info += " (Deprecated)";
      }
      return info;
    }).join(", ");
    content += `**Platforms:** ${platformInfo}

`;
  }
  return content;
}
export {
  handleResolveReferencesBatch
};
