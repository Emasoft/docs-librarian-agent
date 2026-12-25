const KIND_TO_TYPE = {
  symbol: "documentation",
  article: "documentation-article",
  tutorial: "documentation-tutorial",
  collectionGroup: "guide",
  collection: "guide",
  sampleCode: "sample-code"
};
function parseSearchResult(item, filterType) {
  const metadata = item.value?.metadata;
  if (!metadata?.permalink || !metadata.title) {
    return null;
  }
  const kind = metadata.kind ?? "symbol";
  if (filterType === "documentation" && kind === "sampleCode") {
    return null;
  }
  const type = KIND_TO_TYPE[kind] ?? "documentation";
  const hierarchy = metadata.hierarchy?.split(">").map((part) => part.trim()).filter(Boolean);
  const framework = hierarchy?.[0] || void 0;
  const description = metadata.description ?? item.excerpt ?? "";
  const beta = /\bBeta\b/.test(metadata.title) || /\bBeta\b/.test(description);
  return {
    title: metadata.title,
    url: metadata.permalink,
    type,
    description,
    framework,
    beta,
    hierarchy
  };
}
export {
  KIND_TO_TYPE,
  parseSearchResult
};
