import { createHash, randomUUID } from "node:crypto";
import { mkdir, open, readFile, readdir, rm, stat } from "node:fs/promises";
import path from "node:path";
import { designContentCache, designResourcesCache } from "../utils/cache.js";
import { resolveCacheRoot } from "../utils/cache-root.js";
import { APPLE_URLS, DESIGN_DOCS_CACHE_DIR_NAME, REQUEST_CONFIG } from "../utils/constants.js";
import {
  childElements,
  closest,
  findAll,
  findFirst,
  hasClass,
  parseHtml,
  previousSibling,
  textOf
} from "../utils/html.js";
import { httpClient } from "../utils/http-client.js";
import { convertToDesignJsonApiUrl } from "../utils/url-converter.js";
const APPLE_DESIGN_DOWNLOAD_HOSTS = /* @__PURE__ */ new Set([
  "developer.apple.com",
  "docs-assets.developer.apple.com",
  "devimages-cdn.apple.com",
  "itunespartner.apple.com"
]);
const DEFAULT_DOWNLOAD_MAX_BYTES = 50 * 1024 * 1024;
const DEFAULT_DOWNLOAD_CACHE_MAX_BYTES = 1024 * 1024 * 1024;
const DEFAULT_PREVIEW_IMAGE_MAX_BYTES = 10 * 1024 * 1024;
const DEFAULT_INLINE_DOWNLOAD_IMAGE_MAX_BYTES = DEFAULT_PREVIEW_IMAGE_MAX_BYTES;
const DEFAULT_DESIGN_CONTENT_MAX_BYTES = 20 * 1024 * 1024;
const MAX_APPLE_DESIGN_REDIRECTS = 5;
const DIRECT_RESOURCE_EXTENSIONS = /* @__PURE__ */ new Set([
  ".dmg",
  ".fig",
  ".gif",
  ".jpeg",
  ".jpg",
  ".pdf",
  ".png",
  ".sketch",
  ".svg",
  ".webp",
  ".zip"
]);
const IMAGE_MIME_PREFIX = "image/";
const RESOURCE_URI_PREFIX = "apple-design://cache/";
const cachedResourcesByUri = /* @__PURE__ */ new Map();
const cachedResourcesBySourceUrl = /* @__PURE__ */ new Map();
const inFlightDownloadsBySourceUrl = /* @__PURE__ */ new Map();
const resourceCatalogById = /* @__PURE__ */ new Map();
let designCacheWriteQueue = Promise.resolve();
function formatAppleDesignDocument(jsonData, originalUrl) {
  const documentRecord = asRecord(jsonData);
  if (!documentRecord) {
    return `# Apple Design

Unable to parse Apple Design content.

---

[View on Apple Developer](${originalUrl})`;
  }
  const references = getRecordMap(documentRecord.references);
  const metadata = asRecord(documentRecord.metadata);
  const title = getString(metadata, "title") ?? getString(documentRecord, "title") ?? "Apple Design";
  let content = `# ${title}

`;
  const abstractText = renderInlineCollection(
    getArray(documentRecord.abstract).length > 0 ? getArray(documentRecord.abstract) : getArray(metadata?.abstract),
    references,
    originalUrl
  );
  if (abstractText) {
    content += `${abstractText}

`;
  }
  const supportedPlatforms = getSupportedPlatforms(documentRecord);
  if (supportedPlatforms.length > 0) {
    content += "## Supported Platforms\n\n";
    content += `${supportedPlatforms.map((platform) => `- ${platform}`).join("\n")}

`;
  }
  const alertText = getCustomMetadataString(documentRecord, "alert-text");
  const alertDate = getCustomMetadataString(documentRecord, "alert-date");
  if (alertText) {
    content += "## Alert\n\n";
    if (alertDate) {
      content += `**${alertDate}**: `;
    }
    content += `${alertText}

`;
  }
  const primarySections = getRecordArray(documentRecord.primaryContentSections);
  for (const section of primarySections) {
    content += formatDesignContentSection(section, references, originalUrl, 2);
  }
  const topicSections = getRecordArray(documentRecord.topicSections);
  if (topicSections.length > 0) {
    content += formatTopicSections(topicSections, references, originalUrl);
  }
  const secondarySections = getRecordArray(documentRecord.sections);
  for (const section of secondarySections) {
    content += formatSecondarySection(section, references, originalUrl);
  }
  content += `---

[View on Apple Developer](${originalUrl})`;
  return content;
}
function parseAppleDesignHtmlPage(html, sourceUrl) {
  const page = parseHtml(html);
  const rootElement = findFirst(page, "main") ?? findFirst(page, "body") ?? page;
  const title = normalizeWhitespace(textOf(findFirst(rootElement, "h1"))) || normalizeWhitespace(textOf(findFirst(page, "title"))) || "Apple Design";
  let content = `# ${title}

`;
  for (const element of findAll(rootElement, "p")) {
    const paragraph = normalizeWhitespace(textOf(element));
    if (paragraph) {
      content += `${paragraph}

`;
    }
  }
  const links = /* @__PURE__ */ new Map();
  for (const linkElement of findAll(rootElement, "a")) {
    const normalizedUrl = normalizeUrl(linkElement.attributes.get("href"), sourceUrl);
    if (!normalizedUrl) {
      continue;
    }
    const parsedUrl = safeUrl(normalizedUrl);
    if (!parsedUrl || parsedUrl.hostname !== "developer.apple.com" || !parsedUrl.pathname.startsWith("/design/")) {
      continue;
    }
    const linkTitle = normalizeWhitespace(textOf(findFirst(linkElement, "h2", "h3", "h4", "h5"))) || normalizeWhitespace(textOf(linkElement));
    if (!linkTitle) {
      continue;
    }
    const description = normalizeWhitespace(textOf(findFirst(linkElement, "p")));
    links.set(normalizedUrl, {
      title: linkTitle,
      description: description || void 0
    });
  }
  if (links.size > 0) {
    content += "## Links\n\n";
    for (const [url, link] of links.entries()) {
      content += `- [${link.title}](${url})`;
      if (link.description) {
        content += `: ${link.description}`;
      }
      content += "\n";
    }
    content += "\n";
  }
  content += `---

[View on Apple Developer](${sourceUrl})`;
  return content;
}
function parseDesignResourcesHtml(html, sourceUrl) {
  const entries = [];
  const seenResourceIds = /* @__PURE__ */ new Map();
  const allSections = findAll(parseHtml(html), "section");
  const downloadSections = allSections.filter((section) => hasClass(section, "section-download"));
  for (const section of downloadSections.length > 0 ? downloadSections : allSections) {
    const category = normalizeWhitespace(textOf(findFirst(section, "h2"))) || "Design Resources";
    let currentPlatform = "";
    for (const child of childElements(section)) {
      if (child.name === "h3" || child.name === "h4") {
        currentPlatform = normalizeWhitespace(textOf(child));
      }
      const items = hasClass(child, "grid-item") ? [child] : findAll(child).filter((element) => hasClass(element, "grid-item"));
      for (const item of items) {
        const platform = currentPlatform || findNearestHeadingText(item);
        entries.push(...parseDesignResourceItem(item, category, platform, sourceUrl, seenResourceIds));
      }
    }
  }
  return entries;
}
async function handleSearchAppleDesignDocs(args) {
  const query = args.query.trim();
  const contentType = args.contentType ?? "all";
  const platform = args.platform ?? "all";
  const limit = args.limit ?? 20;
  const results = await collectDesignSearchResults(query, contentType, platform, limit);
  return {
    content: [
      createTextContent(formatDesignSearchResults(results, query))
    ]
  };
}
async function handleGetAppleDesignContent(args) {
  const url = typeof args === "string" ? args : args.url;
  validateAppleDesignContentUrl(url);
  const content = await fetchAppleDesignContent(url);
  return {
    content: [
      createTextContent(content)
    ]
  };
}
async function handleListAppleDesignResources(args = {}) {
  const resources = await getDesignResourcesCatalog();
  const filteredResources = filterDesignResources(resources, args);
  const limitedResources = filteredResources.slice(0, args.limit ?? 50);
  return {
    content: [
      createTextContent(formatDesignResources(limitedResources))
    ]
  };
}
async function handleDownloadAppleDesignResource(args) {
  const resource = await resolveDownloadResource(args);
  if (!resource.downloadUrl) {
    throw new Error("A resourceId or direct URL is required.");
  }
  if (!isDirectAppleDownloadUrl(resource.downloadUrl)) {
    if (!args.resourceId) {
      validateDownloadUrl(resource.downloadUrl);
    }
    return {
      content: [
        createTextContent(formatNonDownloadableResource(resource))
      ]
    };
  }
  validateDownloadUrl(resource.downloadUrl);
  const cachedResource = await downloadDesignResource(resource, args.maxBytes);
  return {
    content: await createDownloadedResourceContent(cachedResource)
  };
}
async function handleGetAppleDesignExamples(args = {}) {
  const limit = args.limit ?? 3;
  const candidates = await collectImageCandidates(args);
  const uniqueCandidates = dedupeImageCandidates(candidates);
  const imageContentBlocks = [];
  for (const candidate of uniqueCandidates) {
    if (imageContentBlocks.length >= limit) {
      break;
    }
    let imageContent;
    try {
      imageContent = await fetchImageContent(candidate.url);
    } catch (error) {
      if (candidate.strict) {
        throw error;
      }
      continue;
    }
    if (imageContent) {
      imageContentBlocks.push(imageContent);
    }
  }
  if (imageContentBlocks.length === 0) {
    return {
      content: [
        createTextContent("Apple Design Examples\n\nNo directly fetchable image examples were found.")
      ]
    };
  }
  return {
    content: [
      createTextContent(`Apple Design Examples

Found ${imageContentBlocks.length} image example${imageContentBlocks.length === 1 ? "" : "s"}.`),
      ...imageContentBlocks
    ]
  };
}
async function getCachedResourceForRead(uri) {
  const cachedResource = cachedResourcesByUri.get(uri);
  if (cachedResource) {
    return cachedResource;
  }
  const persistedResource = await resolvePersistedCachedResource(uri);
  if (persistedResource) {
    cachedResourcesByUri.set(uri, persistedResource);
    return persistedResource;
  }
  throw new Error(`Unknown Apple Design resource URI: ${uri}`);
}
async function getCachedDesignResourcePath(uri) {
  return (await getCachedResourceForRead(uri)).filePath;
}
async function resolvePersistedCachedResource(uri) {
  const parsedUri = parseCachedResourceUri(uri);
  if (!parsedUri) {
    return void 0;
  }
  const cacheDirectory = path.resolve(getDesignCacheDirectory());
  const filePath = path.resolve(cacheDirectory, parsedUri.cacheFilename);
  const relativePath = path.relative(cacheDirectory, filePath);
  if (relativePath.startsWith("..") || path.isAbsolute(relativePath)) {
    return void 0;
  }
  let fileStats;
  try {
    fileStats = await stat(filePath);
  } catch (error) {
    if (hasErrorCode(error, "ENOENT")) {
      return void 0;
    }
    throw error;
  }
  if (!fileStats.isFile()) {
    return void 0;
  }
  const name = getNameFromCacheFilename(parsedUri.hash, parsedUri.cacheFilename);
  return {
    uri,
    name,
    title: name,
    description: "Persisted Apple Design resource",
    mimeType: detectMimeType(void 0, parsedUri.cacheFilename),
    filePath,
    sourceUrl: "",
    size: fileStats.size
  };
}
function parseCachedResourceUri(uri) {
  if (!uri.startsWith(RESOURCE_URI_PREFIX)) {
    return void 0;
  }
  const suffix = uri.slice(RESOURCE_URI_PREFIX.length);
  const parts = suffix.split("/");
  if (parts.length !== 2) {
    return void 0;
  }
  const [hash, cacheFilename] = parts;
  if (!hash || !/^[a-f0-9]{64}$/.test(hash)) {
    return void 0;
  }
  if (!cacheFilename || cacheFilename.includes("\\") || cacheFilename.includes("\0") || cacheFilename === "." || cacheFilename === ".." || cacheFilename !== path.basename(cacheFilename) || !cacheFilename.startsWith(`${hash}-`)) {
    return void 0;
  }
  return {
    hash,
    cacheFilename
  };
}
function getNameFromCacheFilename(hash, cacheFilename) {
  const filenameWithUuid = cacheFilename.slice(`${hash}-`.length);
  if (filenameWithUuid.length > 37 && filenameWithUuid[36] === "-") {
    return filenameWithUuid.slice(37);
  }
  return cacheFilename;
}
async function cancelResponseBody(response) {
  if (!response.body) {
    return;
  }
  await response.body.cancel().catch(() => void 0);
}
function clearDesignResourceCacheForTesting() {
  designContentCache.clear();
  designResourcesCache.clear();
  cachedResourcesByUri.clear();
  cachedResourcesBySourceUrl.clear();
  inFlightDownloadsBySourceUrl.clear();
  resourceCatalogById.clear();
  designCacheWriteQueue = Promise.resolve();
}
async function fetchAppleDesignContent(url) {
  const cacheKey = `design-content:${url}`;
  const cachedContent = designContentCache.get(cacheKey);
  if (cachedContent) {
    return cachedContent;
  }
  const jsonUrl = convertToDesignJsonApiUrl(url);
  let content;
  if (jsonUrl) {
    const jsonData = await fetchAppleDesignJson(jsonUrl);
    content = formatAppleDesignDocument(jsonData, url);
  } else {
    const { html, finalUrl } = await fetchAppleDesignHtml(url);
    if (isDesignResourcesUrl(finalUrl)) {
      const resources = parseDesignResourcesHtml(html, finalUrl);
      updateResourceCatalogIndex(resources);
      content = `${parseAppleDesignHtmlPage(html, finalUrl)}

${formatDesignResources(resources)}`;
    } else {
      content = parseAppleDesignHtmlPage(html, finalUrl);
    }
  }
  designContentCache.set(cacheKey, content);
  return content;
}
async function getDesignResourcesCatalog() {
  const cachedResources = designResourcesCache.get("design-resources");
  if (cachedResources) {
    updateResourceCatalogIndex(cachedResources);
    return cachedResources;
  }
  const { html, finalUrl } = await fetchAppleDesignHtml(APPLE_URLS.DESIGN_RESOURCES);
  const resources = parseDesignResourcesHtml(html, finalUrl);
  updateResourceCatalogIndex(resources);
  designResourcesCache.set("design-resources", resources);
  return resources;
}
async function collectDesignSearchResults(query, contentType, platform, limit) {
  const normalizedQuery = query.toLowerCase();
  const results = [];
  if (contentType === "all" || contentType === "hig") {
    const higResults = await collectHigSearchResults(normalizedQuery, platform);
    results.push(...higResults);
  }
  if (contentType === "all" || contentType === "resource") {
    const resources = await getDesignResourcesCatalog();
    for (const resource of resources) {
      if (!resourceMatchesPlatform(resource, platform)) {
        continue;
      }
      const searchableText = [
        resource.title,
        resource.category,
        resource.platform,
        resource.downloadLabel,
        resource.format,
        resource.note
      ].filter(Boolean).join(" ").toLowerCase();
      if (!searchableText.includes(normalizedQuery)) {
        continue;
      }
      results.push({
        title: resource.title,
        type: "resource",
        url: resource.downloadUrl,
        description: resource.note,
        resourceId: resource.resourceId,
        platform: resource.platform,
        format: resource.format,
        previewImageUrl: resource.previewImageUrl
      });
    }
  }
  if (contentType === "all" || contentType === "page") {
    const pageResults = getStaticDesignPageResults(normalizedQuery);
    results.push(...pageResults);
  }
  return results.slice(0, limit);
}
async function collectHigSearchResults(query, platform) {
  try {
    const rootJson = await fetchAppleDesignJson(APPLE_URLS.DESIGN_HIG_JSON);
    const documentRecord = asRecord(rootJson);
    if (!documentRecord) {
      return [];
    }
    const references = getRecordMap(documentRecord.references);
    const results = [];
    const metadata = asRecord(documentRecord.metadata);
    const rootTitle = getString(metadata, "title") ?? "Human Interface Guidelines";
    const rootAbstract = renderInlineCollection(getArray(documentRecord.abstract), references, APPLE_URLS.DESIGN);
    if (`${rootTitle} ${rootAbstract}`.toLowerCase().includes(query) && designRecordMatchesPlatform(documentRecord, platform, `${rootTitle} ${rootAbstract}`)) {
      results.push({
        title: rootTitle,
        type: "hig",
        url: "https://developer.apple.com/design/human-interface-guidelines",
        description: rootAbstract
      });
    }
    for (const reference of references.values()) {
      const title = getString(reference, "title");
      const url = normalizeReferenceUrl(reference, APPLE_URLS.DESIGN);
      if (!title || !url?.includes("/design/human-interface-guidelines")) {
        continue;
      }
      const description = renderInlineCollection(getArray(reference.abstract), references, APPLE_URLS.DESIGN);
      if (`${title} ${description}`.toLowerCase().includes(query) && designRecordMatchesPlatform(reference, platform, `${title} ${description}`)) {
        results.push({
          title,
          type: "hig",
          url,
          description
        });
      }
    }
    return results;
  } catch {
    return [];
  }
}
function getStaticDesignPageResults(query) {
  const pages = [
    {
      title: "Apple Design",
      type: "page",
      url: APPLE_URLS.DESIGN,
      description: "Apple Design guidance, videos, resources, and Human Interface Guidelines."
    },
    {
      title: "Design Resources",
      type: "page",
      url: APPLE_URLS.DESIGN_RESOURCES,
      description: "Templates, product bezels, fonts, tools, and downloadable resources."
    },
    {
      title: "What is new in Apple Design",
      type: "page",
      url: "https://developer.apple.com/design/whats-new/",
      description: "Recent Apple Design updates and platform guidance."
    },
    {
      title: "Get started with Apple Design",
      type: "page",
      url: "https://developer.apple.com/design/get-started/",
      description: "Introductory Apple Design guidance."
    }
  ];
  return pages.filter((page) => {
    const searchableText = `${page.title} ${page.description ?? ""}`.toLowerCase();
    return searchableText.includes(query);
  });
}
function formatDesignSearchResults(results, query) {
  let content = `# Apple Design Search Results

Query: "${query}"

`;
  if (results.length === 0) {
    return `${content}No Apple Design results found.`;
  }
  results.forEach((result, index) => {
    content += `## ${index + 1}. ${result.title}

`;
    content += `- Type: ${result.type}
`;
    content += `- URL: ${result.url}
`;
    if (result.resourceId) {
      content += `- Resource ID: ${result.resourceId}
`;
    }
    if (result.platform) {
      content += `- Platform: ${result.platform}
`;
    }
    if (result.format) {
      content += `- Format: ${result.format}
`;
    }
    if (result.previewImageUrl) {
      content += `- Preview: ${result.previewImageUrl}
`;
    }
    if (result.description) {
      content += `
${result.description}
`;
    }
    content += "\n";
  });
  return content.trimEnd();
}
function filterDesignResources(resources, args) {
  return resources.filter((resource) => {
    if (args.category && !containsText(resource.category, args.category)) {
      return false;
    }
    if (args.platform && !containsText(resource.platform, args.platform)) {
      return false;
    }
    if (args.format && !containsText(resource.format, args.format)) {
      return false;
    }
    if (args.searchQuery) {
      const searchableText = [
        resource.title,
        resource.category,
        resource.platform,
        resource.downloadLabel,
        resource.format,
        resource.note
      ].filter(Boolean).join(" ");
      if (!containsText(searchableText, args.searchQuery)) {
        return false;
      }
    }
    return true;
  });
}
function formatDesignResources(resources) {
  let content = "# Apple Design Resources\n\n";
  if (resources.length === 0) {
    return `${content}No matching Design Resources found.`;
  }
  for (const resource of resources) {
    content += `## ${resource.title}

`;
    content += `- Resource ID: ${resource.resourceId}
`;
    content += `- Category: ${resource.category}
`;
    if (resource.platform) {
      content += `- Platform: ${resource.platform}
`;
    }
    content += `- Format: ${resource.format}
`;
    content += `- Download Label: ${resource.downloadLabel}
`;
    content += `- Download URL: ${resource.downloadUrl}
`;
    if (resource.previewImageUrl) {
      content += `- Preview Image URL: ${resource.previewImageUrl}
`;
    }
    if (resource.note) {
      content += `- Notes: ${resource.note}
`;
    }
    if (resource.relatedGuidelineLinks.length > 0) {
      content += `- Related HIG Links: ${resource.relatedGuidelineLinks.join(", ")}
`;
    }
    content += "\n";
  }
  return content.trimEnd();
}
async function resolveDownloadResource(args) {
  if (args.resourceId) {
    if (!resourceCatalogById.has(args.resourceId)) {
      await getDesignResourcesCatalog();
    }
    const resource = resourceCatalogById.get(args.resourceId);
    if (!resource) {
      throw new Error(`Unknown Apple Design resourceId: ${args.resourceId}`);
    }
    return resource;
  }
  if (!args.url) {
    throw new Error("A resourceId or direct URL is required.");
  }
  return {
    resourceId: `direct:${hashString(args.url).slice(0, 12)}`,
    category: "Direct URL",
    title: getFilenameFromUrl(args.url),
    downloadLabel: "Download",
    downloadUrl: args.url,
    format: inferFormat(args.url, "Download"),
    relatedGuidelineLinks: []
  };
}
async function downloadDesignResource(resource, maxBytes) {
  const normalizedSourceUrl = resource.downloadUrl;
  const byteLimit = maxBytes ?? DEFAULT_DOWNLOAD_MAX_BYTES;
  const cachedResource = cachedResourcesBySourceUrl.get(normalizedSourceUrl);
  if (cachedResource) {
    if (cachedResource.size > byteLimit) {
      throw new Error(`Apple Design resource exceeds the ${byteLimit} byte download limit.`);
    }
    return cachedResource;
  }
  const inFlightDownload = inFlightDownloadsBySourceUrl.get(normalizedSourceUrl);
  if (inFlightDownload && inFlightDownload.byteLimit >= byteLimit) {
    const downloadedResource = await inFlightDownload.promise;
    if (downloadedResource.size > byteLimit) {
      throw new Error(`Apple Design resource exceeds the ${byteLimit} byte download limit.`);
    }
    return downloadedResource;
  }
  const downloadPromise = downloadDesignResourceToCache(resource, byteLimit, normalizedSourceUrl);
  inFlightDownloadsBySourceUrl.set(normalizedSourceUrl, {
    byteLimit,
    promise: downloadPromise
  });
  try {
    return await downloadPromise;
  } finally {
    if (inFlightDownloadsBySourceUrl.get(normalizedSourceUrl)?.promise === downloadPromise) {
      inFlightDownloadsBySourceUrl.delete(normalizedSourceUrl);
    }
  }
}
async function downloadDesignResourceToCache(resource, byteLimit, normalizedSourceUrl) {
  const {
    response,
    finalUrl
  } = await fetchAppleDesignAssetResponse(normalizedSourceUrl, "Apple Design resource", {
    headers: {
      Accept: "*/*"
    }
  });
  const data = await readLimitedResponseBytes(
    response,
    byteLimit,
    "Apple Design resource"
  );
  const mimeType = detectMimeType(response.headers.get("content-type"), finalUrl);
  const hash = hashBuffer(data);
  const filename = withSafeCacheExtension(sanitizeFilename(getFilenameFromUrl(finalUrl)));
  const cacheDirectory = getDesignCacheDirectory();
  const {
    cacheFilename,
    filePath
  } = await withDesignCacheWriteLock(async () => {
    await mkdir(cacheDirectory, { recursive: true, mode: 448 });
    await assertDesignCacheCapacity(cacheDirectory, data.length);
    return await writeExclusiveDesignCacheFile(cacheDirectory, hash, filename, data);
  });
  const uri = `${RESOURCE_URI_PREFIX}${hash}/${cacheFilename}`;
  const newCachedResource = {
    uri,
    name: filename,
    title: resource.title,
    description: `${resource.category}${resource.platform ? `, ${resource.platform}` : ""}`,
    mimeType,
    filePath,
    sourceUrl: normalizedSourceUrl,
    size: data.length
  };
  cachedResourcesByUri.set(uri, newCachedResource);
  cachedResourcesBySourceUrl.set(normalizedSourceUrl, newCachedResource);
  return newCachedResource;
}
async function createDownloadedResourceContent(cachedResource) {
  const content = [
    createTextContent(
      `Downloaded Apple Design resource: ${cachedResource.name}

- URI: ${cachedResource.uri}
- MIME Type: ${cachedResource.mimeType}
- Size: ${cachedResource.size} bytes`
    )
  ];
  if (isImageMimeType(cachedResource.mimeType) && cachedResource.size <= DEFAULT_INLINE_DOWNLOAD_IMAGE_MAX_BYTES) {
    const data = await readFile(cachedResource.filePath);
    content.push({
      type: "image",
      data: data.toString("base64"),
      mimeType: cachedResource.mimeType
    });
  }
  content.push(createResourceLink(cachedResource));
  return content;
}
function formatNonDownloadableResource(resource) {
  return `# Apple Design Resource

${resource.title} is catalog metadata or an external design-tool link, so it was not downloaded.

- Resource ID: ${resource.resourceId}
- Format: ${resource.format}
- URL: ${resource.downloadUrl}`;
}
async function collectImageCandidates(args) {
  const candidates = [];
  if (args.resourceId) {
    if (!resourceCatalogById.has(args.resourceId)) {
      await getDesignResourcesCatalog();
    }
    const resource = resourceCatalogById.get(args.resourceId);
    if (!resource) {
      throw new Error(`Unknown Apple Design resourceId: ${args.resourceId}`);
    }
    if (resource.previewImageUrl) {
      candidates.push({
        url: resource.previewImageUrl,
        alt: resource.title
      });
    }
  }
  if (args.query) {
    const resources = filterDesignResources(await getDesignResourcesCatalog(), {
      searchQuery: args.query,
      limit: args.limit
    });
    const queryPreviewLimit = args.limit ?? 3;
    let queryPreviewCount = 0;
    for (const resource of resources) {
      if (resource.previewImageUrl) {
        candidates.push({
          url: resource.previewImageUrl,
          alt: resource.title
        });
        queryPreviewCount++;
        if (queryPreviewCount >= queryPreviewLimit) {
          break;
        }
      }
    }
  }
  if (args.url) {
    const url = args.url;
    validateAppleDesignExampleUrl(url);
    if (isDirectAppleImageCandidateUrl(url)) {
      candidates.push({ url, strict: true });
    } else {
      const jsonUrl = convertToDesignJsonApiUrl(url);
      if (jsonUrl) {
        const jsonData = await fetchAppleDesignJson(jsonUrl);
        candidates.push(...extractImageCandidatesFromDesignDocument(jsonData, url));
      } else {
        const { html, finalUrl } = await fetchAppleDesignHtml(url);
        candidates.push(...extractImageCandidatesFromHtml(html, finalUrl));
      }
    }
  }
  return candidates;
}
async function fetchImageContent(url) {
  const parsedUrl = safeUrl(url);
  if (!parsedUrl || parsedUrl.protocol !== "https:" || !APPLE_DESIGN_DOWNLOAD_HOSTS.has(parsedUrl.hostname)) {
    return null;
  }
  const {
    response,
    finalUrl
  } = await fetchAppleDesignAssetResponse(url, "Apple Design image preview", {
    headers: {
      Accept: "image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8"
    }
  });
  const mimeType = detectMimeType(response.headers.get("content-type"), finalUrl);
  if (!isImageMimeType(mimeType)) {
    return null;
  }
  const data = await readLimitedResponseBytes(
    response,
    DEFAULT_PREVIEW_IMAGE_MAX_BYTES,
    "Apple Design image preview"
  );
  return {
    type: "image",
    data: data.toString("base64"),
    mimeType
  };
}
function extractImageCandidatesFromDesignDocument(jsonData, sourceUrl) {
  const documentRecord = asRecord(jsonData);
  if (!documentRecord) {
    return [];
  }
  const references = getRecordMap(documentRecord.references);
  const candidates = [];
  for (const reference of references.values()) {
    if (getString(reference, "type") !== "image") {
      continue;
    }
    const imageUrl = getImageUrlFromReference(reference, sourceUrl);
    if (imageUrl) {
      candidates.push({
        url: imageUrl,
        alt: getString(reference, "alt") ?? getString(reference, "title")
      });
    }
  }
  collectImageCandidatesFromContent(getArray(documentRecord.primaryContentSections), references, sourceUrl, candidates);
  collectImageCandidatesFromContent(getArray(documentRecord.sections), references, sourceUrl, candidates);
  return candidates;
}
function collectImageCandidatesFromContent(nodes, references, sourceUrl, candidates) {
  for (const node of nodes) {
    const record = asRecord(node);
    if (!record) {
      continue;
    }
    const type = getString(record, "type");
    if (type === "image" || type === "icon") {
      const imageUrl = resolveImageBlockUrl(record, references, sourceUrl);
      if (imageUrl) {
        candidates.push({
          url: imageUrl,
          alt: getString(record, "alt") ?? getString(record, "title")
        });
      }
    }
    for (const nestedKey of ["content", "items", "rows", "cells", "inlineContent", "tabs"]) {
      collectImageCandidatesFromContent(getArray(record[nestedKey]), references, sourceUrl, candidates);
    }
  }
}
function extractImageCandidatesFromHtml(html, sourceUrl) {
  const candidates = [];
  for (const { attributes } of findAll(parseHtml(html), "img")) {
    const imageUrl = normalizeUrl(attributes.get("src") ?? attributes.get("data-src"), sourceUrl);
    if (imageUrl) {
      candidates.push({ url: imageUrl, alt: attributes.get("alt") });
    }
  }
  return candidates;
}
function dedupeImageCandidates(candidates) {
  const seenUrls = /* @__PURE__ */ new Set();
  const dedupedCandidates = [];
  for (const candidate of candidates) {
    if (seenUrls.has(candidate.url)) {
      continue;
    }
    seenUrls.add(candidate.url);
    dedupedCandidates.push(candidate);
  }
  return dedupedCandidates;
}
function parseDesignResourceItem(item, category, platform, sourceUrl, seenResourceIds) {
  const title = normalizeWhitespace(textOf(findFirst(item, "h5", "h4", "h3"))) || category;
  const previewImageUrl = normalizeUrl(
    findFirst(item, "img")?.attributes.get("src"),
    sourceUrl
  );
  const noteParts = findAll(item).filter((element) => hasClass(element, "download-text-description")).map((element) => normalizeWhitespace(textOf(element))).filter(Boolean);
  const note = noteParts.join(" ") || void 0;
  const links = findAll(item, "a").filter((link) => link.attributes.has("href"));
  const relatedGuidelineLinks = links.map((link) => link.attributes.get("href") ?? "").filter((href) => href.includes("/design/human-interface-guidelines")).map((href) => normalizeUrl(href, sourceUrl)).filter((link) => Boolean(link));
  const entries = [];
  const seenLinks = /* @__PURE__ */ new Set();
  for (const link of links) {
    const href = link.attributes.get("href");
    const label = normalizeWhitespace(textOf(link)) || "Download";
    if (!href || !isResourceCatalogLink(link, href, label)) {
      continue;
    }
    const downloadUrl = normalizeUrl(href, sourceUrl);
    if (!downloadUrl) {
      continue;
    }
    const linkKey = `${label}:${downloadUrl}`;
    if (seenLinks.has(linkKey)) {
      continue;
    }
    seenLinks.add(linkKey);
    const format = inferFormat(downloadUrl, label);
    const resourceId = createResourceId(category, platform, title, label, downloadUrl, seenResourceIds);
    entries.push({
      resourceId,
      category,
      platform: platform || void 0,
      title,
      downloadLabel: label,
      downloadUrl,
      format,
      note,
      previewImageUrl,
      relatedGuidelineLinks: [...new Set(relatedGuidelineLinks)]
    });
  }
  return entries;
}
function formatDesignContentSection(section, references, sourceUrl, defaultHeadingLevel) {
  let content = "";
  const title = getString(section, "title");
  if (title) {
    content += `${"#".repeat(defaultHeadingLevel)} ${title}

`;
  }
  const blocks = getArray(section.content);
  for (const block of blocks) {
    content += formatDesignBlock(block, references, sourceUrl, defaultHeadingLevel);
  }
  return content;
}
function formatSecondarySection(section, references, sourceUrl) {
  const title = getString(section, "title") ?? "";
  const kind = getString(section, "kind") ?? "";
  const isChangeLog = `${title} ${kind}`.toLowerCase().includes("change");
  if (isChangeLog) {
    return formatChangeLogSection(section, references, sourceUrl);
  }
  return formatDesignContentSection(section, references, sourceUrl, 2);
}
function formatChangeLogSection(section, references, sourceUrl) {
  let content = "## Change Log\n\n";
  const items = getRecordArray(section.items);
  for (const item of items) {
    const date = getString(item, "date") ?? getString(item, "title");
    if (date) {
      content += `### ${date}

`;
    }
    for (const block of getArray(item.content)) {
      content += formatDesignBlock(block, references, sourceUrl, 4);
    }
  }
  return content;
}
function formatTopicSections(topicSections, references, sourceUrl) {
  let content = "## Topics\n\n";
  for (const section of topicSections) {
    const title = getString(section, "title");
    if (title) {
      content += `### ${title}

`;
    }
    for (const identifier of getStringArray(section.identifiers)) {
      const reference = references.get(identifier);
      if (!reference) {
        continue;
      }
      const referenceTitle = getString(reference, "title") ?? getIdentifierTitle(identifier);
      const referenceUrl = normalizeReferenceUrl(reference, sourceUrl);
      const abstractText = renderInlineCollection(getArray(reference.abstract), references, sourceUrl);
      if (referenceUrl) {
        content += `- [${referenceTitle}](${referenceUrl})`;
      } else {
        content += `- ${referenceTitle}`;
      }
      if (abstractText) {
        content += `: ${abstractText}`;
      }
      content += "\n";
    }
    content += "\n";
  }
  return content;
}
function formatDesignBlock(block, references, sourceUrl, headingLevel) {
  const record = asRecord(block);
  if (!record) {
    return "";
  }
  const type = getString(record, "type") ?? getString(record, "kind");
  if (type === "heading") {
    const rawLevel = getNumber(record, "level") ?? headingLevel;
    const level = Math.min(Math.max(Math.trunc(rawLevel), 1), 6);
    const text = getString(record, "text") ?? renderInlineCollection(getArray(record.inlineContent), references, sourceUrl);
    return text ? `${"#".repeat(level)} ${text}

` : "";
  }
  if (type === "paragraph") {
    const text = renderInlineCollection(getArray(record.inlineContent), references, sourceUrl);
    return text ? `${text}

` : "";
  }
  if (type === "image" || type === "icon") {
    const imageUrl = resolveImageBlockUrl(record, references, sourceUrl);
    if (!imageUrl) {
      return "";
    }
    const altText = resolveImageAltText(record, references) ?? "Apple Design image";
    return `![${altText}](${imageUrl})

`;
  }
  if (type === "unorderedList" || type === "orderedList") {
    return formatListBlock(record, references, sourceUrl, type === "orderedList");
  }
  if (type === "table") {
    return formatTableBlock(record, references, sourceUrl);
  }
  if (type === "aside" || type === "alert") {
    const blocks = getArray(record.content);
    const asideText = blocks.map((item) => formatDesignBlock(item, references, sourceUrl, headingLevel + 1).trim()).filter(Boolean).join("\n\n");
    return asideText ? `> ${asideText.replaceAll("\n", "\n> ")}

` : "";
  }
  if (type === "links" || type === "linkGrid") {
    return formatLinksBlock(record, references, sourceUrl);
  }
  if (type === "tabNavigator" || type === "tabs") {
    return formatTabsBlock(record, references, sourceUrl, headingLevel);
  }
  if (type === "reference") {
    const identifier = getString(record, "identifier");
    if (!identifier) {
      return "";
    }
    const reference = references.get(identifier);
    const referenceTitle = reference ? getString(reference, "title") : void 0;
    const referenceUrl = reference ? normalizeReferenceUrl(reference, sourceUrl) : void 0;
    if (referenceTitle && referenceUrl) {
      return `- [${referenceTitle}](${referenceUrl})

`;
    }
  }
  const nestedContent = getArray(record.content);
  if (nestedContent.length > 0) {
    return nestedContent.map((item) => formatDesignBlock(item, references, sourceUrl, headingLevel)).join("");
  }
  return renderInlineCollection(getArray(record.inlineContent), references, sourceUrl);
}
function formatListBlock(block, references, sourceUrl, ordered) {
  let content = "";
  const items = getArray(block.items);
  items.forEach((item, index) => {
    const itemRecord = asRecord(item);
    if (!itemRecord) {
      return;
    }
    const itemContent = getArray(itemRecord.content).map((contentBlock) => formatDesignBlock(contentBlock, references, sourceUrl, 4).trim()).filter(Boolean).join(" ");
    if (itemContent) {
      content += `${ordered ? `${index + 1}.` : "-"} ${itemContent}
`;
    }
  });
  return content ? `${content}
` : "";
}
function formatTableBlock(block, references, sourceUrl) {
  const headerCells = getArray(block.header).map((cell) => renderTableCell(cell, references, sourceUrl));
  const rows = getRecordArray(block.rows);
  if (headerCells.length === 0 || rows.length === 0) {
    return "";
  }
  let content = `| ${headerCells.join(" | ")} |
`;
  content += `| ${headerCells.map(() => "---").join(" | ")} |
`;
  for (const row of rows) {
    const cells = getArray(row.cells).map((cell) => renderTableCell(cell, references, sourceUrl));
    content += `| ${cells.join(" | ")} |
`;
  }
  return `${content}
`;
}
function formatLinksBlock(block, references, sourceUrl) {
  let content = "";
  for (const identifier of getStringArray(block.identifiers)) {
    const reference = references.get(identifier);
    if (!reference) {
      continue;
    }
    const title = getString(reference, "title") ?? getIdentifierTitle(identifier);
    const url = normalizeReferenceUrl(reference, sourceUrl);
    if (url) {
      content += `- [${title}](${url})
`;
    }
  }
  const links = getRecordArray(block.links);
  for (const link of links) {
    const title = getString(link, "title") ?? renderInlineCollection(getArray(link.inlineContent), references, sourceUrl);
    const url = normalizeUrl(getString(link, "url"), sourceUrl);
    if (title && url) {
      content += `- [${title}](${url})
`;
    }
  }
  return content ? `${content}
` : "";
}
function formatTabsBlock(block, references, sourceUrl, headingLevel) {
  let content = "";
  const tabs = getRecordArray(block.tabs);
  for (const tab of tabs) {
    const title = getString(tab, "title");
    if (title) {
      content += `${"#".repeat(Math.min(headingLevel + 1, 6))} ${title}

`;
    }
    for (const tabBlock of getArray(tab.content)) {
      content += formatDesignBlock(tabBlock, references, sourceUrl, headingLevel + 2);
    }
  }
  return content;
}
function renderTableCell(cell, references, sourceUrl) {
  const cellRecord = asRecord(cell);
  if (!cellRecord) {
    return "";
  }
  const inlineText = renderInlineCollection(getArray(cellRecord.inlineContent), references, sourceUrl);
  if (inlineText) {
    return inlineText.replaceAll("|", "\\|");
  }
  const blockText = getArray(cellRecord.content).map((block) => formatDesignBlock(block, references, sourceUrl, 4).trim()).join(" ");
  return blockText.replaceAll("|", "\\|");
}
function renderInlineCollection(inlineContent, references, sourceUrl) {
  return inlineContent.map((item) => renderInlineContent(item, references, sourceUrl)).join("");
}
function renderInlineContent(inline, references, sourceUrl) {
  const record = asRecord(inline);
  if (!record) {
    return "";
  }
  const type = getString(record, "type");
  if (type === "text") {
    return getString(record, "text") ?? "";
  }
  if (type === "strong") {
    return `**${renderInlineCollection(getArray(record.inlineContent), references, sourceUrl)}**`;
  }
  if (type === "emphasis") {
    return `*${renderInlineCollection(getArray(record.inlineContent), references, sourceUrl)}*`;
  }
  if (type === "codeVoice" || type === "code") {
    return `\`${getString(record, "code") ?? getString(record, "text") ?? ""}\``;
  }
  if (type === "reference") {
    const identifier = getString(record, "identifier");
    if (!identifier) {
      return "";
    }
    const reference = references.get(identifier);
    const title = getString(record, "title") ?? getString(reference, "title") ?? getIdentifierTitle(identifier);
    const url = reference ? normalizeReferenceUrl(reference, sourceUrl) : void 0;
    if (url) {
      return `[${title}](${url})`;
    }
    return title;
  }
  if (type === "link") {
    const title = getString(record, "title") ?? getString(record, "text") ?? renderInlineCollection(getArray(record.inlineContent), references, sourceUrl);
    const url = normalizeUrl(getString(record, "url"), sourceUrl);
    if (title && url) {
      return `[${title}](${url})`;
    }
    return title;
  }
  const nestedInlineContent = getArray(record.inlineContent);
  if (nestedInlineContent.length > 0) {
    return renderInlineCollection(nestedInlineContent, references, sourceUrl);
  }
  return getString(record, "text") ?? "";
}
function getSupportedPlatforms(documentRecord) {
  const customMetadata = getDesignCustomMetadata(documentRecord);
  const supportedPlatforms = customMetadata?.["supported-platforms"] ?? customMetadata?.supportedPlatforms ?? documentRecord["supported-platforms"] ?? documentRecord.supportedPlatforms ?? documentRecord.platforms;
  return getStringArray(supportedPlatforms);
}
function designRecordMatchesPlatform(record, platform, fallbackText) {
  if (platform === "all") {
    return true;
  }
  const supportedPlatforms = getSupportedPlatforms(record);
  if (supportedPlatforms.length === 0) {
    return containsText(fallbackText, platform);
  }
  return supportedPlatforms.some((supportedPlatform) => containsText(supportedPlatform, platform));
}
function getCustomMetadataString(documentRecord, key) {
  const customMetadata = getDesignCustomMetadata(documentRecord);
  return getString(customMetadata, key);
}
function getDesignCustomMetadata(documentRecord) {
  const rootCustomMetadata = asRecord(documentRecord.customMetadata);
  if (rootCustomMetadata) {
    return rootCustomMetadata;
  }
  const metadata = asRecord(documentRecord.metadata);
  return asRecord(metadata?.customMetadata);
}
function resolveImageBlockUrl(block, references, sourceUrl) {
  const directUrl = normalizeUrl(getString(block, "url") ?? getString(block, "source"), sourceUrl);
  if (directUrl) {
    return directUrl;
  }
  const identifier = getString(block, "identifier");
  if (!identifier) {
    return void 0;
  }
  const reference = references.get(identifier);
  if (!reference) {
    return void 0;
  }
  return getImageUrlFromReference(reference, sourceUrl);
}
function resolveImageAltText(block, references) {
  const directAlt = getString(block, "alt") ?? getString(block, "title");
  if (directAlt) {
    return directAlt;
  }
  const identifier = getString(block, "identifier");
  if (!identifier) {
    return void 0;
  }
  const reference = references.get(identifier);
  return getString(reference, "alt") ?? getString(reference, "title");
}
function getImageUrlFromReference(reference, sourceUrl) {
  const directUrl = normalizeUrl(getString(reference, "url"), sourceUrl);
  if (directUrl && isDirectImageUrl(directUrl)) {
    return directUrl;
  }
  const variants = getRecordArray(reference.variants);
  for (const variant of variants) {
    const variantUrl = normalizeUrl(getString(variant, "url"), sourceUrl);
    if (variantUrl) {
      return variantUrl;
    }
  }
  const images = getRecordArray(reference.images);
  for (const image of images) {
    const imageUrl = normalizeUrl(getString(image, "url"), sourceUrl);
    if (imageUrl) {
      return imageUrl;
    }
  }
  return void 0;
}
function normalizeReferenceUrl(reference, sourceUrl) {
  if (!reference) {
    return void 0;
  }
  const referenceUrl = getString(reference, "url");
  return normalizeUrl(referenceUrl, sourceUrl);
}
function updateResourceCatalogIndex(resources) {
  for (const resource of resources) {
    resourceCatalogById.set(resource.resourceId, resource);
  }
}
function isResourceCatalogLink(link, href, label) {
  if (hasClass(link, "download-text-link")) {
    return true;
  }
  if (href.startsWith("sketch://") || href.includes("figma.com")) {
    return true;
  }
  const parsedUrl = safeUrl(href);
  const pathname = parsedUrl?.pathname ?? href;
  const extension = path.extname(pathname).toLowerCase();
  if (DIRECT_RESOURCE_EXTENSIONS.has(extension)) {
    return true;
  }
  const normalizedLabel = label.toLowerCase();
  return normalizedLabel.includes("download") || normalizedLabel.includes("figma") || normalizedLabel.includes("sketch");
}
function createResourceId(category, platform, title, label, downloadUrl, seenResourceIds) {
  const baseId = [
    "design-resource",
    slugify(category),
    slugify(platform || "all"),
    slugify(title),
    slugify(label),
    hashString(downloadUrl).slice(0, 12)
  ].join(":");
  const seenCount = seenResourceIds.get(baseId) ?? 0;
  seenResourceIds.set(baseId, seenCount + 1);
  if (seenCount === 0) {
    return baseId;
  }
  return `${baseId}:${seenCount + 1}`;
}
function findNearestHeadingText(item) {
  const previousHeading = previousSibling(item, "h4", "h3") ?? (item.parent ? previousSibling(item.parent, "h4", "h3") : void 0);
  if (previousHeading) {
    return normalizeWhitespace(textOf(previousHeading));
  }
  const section = closest(item, "section");
  const sectionHeading = section && findFirst(section, "h4", "h3");
  return normalizeWhitespace(textOf(sectionHeading)) || void 0;
}
function normalizeUrl(url, sourceUrl) {
  if (!url) {
    return void 0;
  }
  try {
    return new URL(url, sourceUrl).toString();
  } catch {
    return void 0;
  }
}
function safeUrl(url) {
  try {
    return new URL(url);
  } catch {
    return void 0;
  }
}
function isDesignResourcesUrl(url) {
  const parsedUrl = safeUrl(url);
  return parsedUrl?.hostname === "developer.apple.com" && parsedUrl.pathname.startsWith("/design/resources");
}
function validateAppleDesignContentUrl(url) {
  if (!isAppleDesignContentUrl(url)) {
    throw new Error("Apple Design content URLs must use https://developer.apple.com/design/.");
  }
}
function validateAppleDesignExampleUrl(url) {
  if (isDirectImageUrl(url) || isDirectAppleImageCandidateUrl(url)) {
    validateAppleDesignImageUrl(url);
    return;
  }
  validateAppleDesignContentUrl(url);
}
function validateAppleDesignImageUrl(url) {
  const parsedUrl = safeUrl(url);
  if (!parsedUrl || parsedUrl.protocol !== "https:" || !APPLE_DESIGN_DOWNLOAD_HOSTS.has(parsedUrl.hostname)) {
    throw new Error("Apple Design image URLs must use HTTPS and an allowed Apple host.");
  }
}
function isAppleDesignContentUrl(url) {
  const parsedUrl = safeUrl(url);
  return Boolean(
    parsedUrl && parsedUrl.protocol === "https:" && parsedUrl.hostname === "developer.apple.com" && (parsedUrl.pathname === "/design" || parsedUrl.pathname.startsWith("/design/"))
  );
}
function isAppleDesignJsonUrl(url) {
  const parsedUrl = safeUrl(url);
  return Boolean(
    parsedUrl && parsedUrl.protocol === "https:" && parsedUrl.hostname === "developer.apple.com" && parsedUrl.pathname.startsWith("/tutorials/data/design/")
  );
}
function isDirectAppleDownloadUrl(url) {
  const parsedUrl = safeUrl(url);
  return Boolean(parsedUrl && parsedUrl.protocol === "https:" && APPLE_DESIGN_DOWNLOAD_HOSTS.has(parsedUrl.hostname));
}
function validateDownloadUrl(url) {
  const parsedUrl = safeUrl(url);
  if (!parsedUrl || parsedUrl.protocol !== "https:") {
    throw new Error("Apple Design downloads must use HTTPS URLs.");
  }
  if (!APPLE_DESIGN_DOWNLOAD_HOSTS.has(parsedUrl.hostname)) {
    throw new Error(`Download domain is not allowed: ${parsedUrl.hostname}`);
  }
}
async function fetchAppleDesignHtml(url) {
  const { response, finalUrl } = await fetchAppleDesignManualRedirectResponse(
    url,
    "Apple Design content page",
    {
      headers: {
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8"
      },
      validateUrl: validateAppleDesignContentRedirectUrl
    }
  );
  const data = await readLimitedResponseBytes(
    response,
    DEFAULT_DESIGN_CONTENT_MAX_BYTES,
    "Apple Design content page"
  );
  return {
    html: data.toString("utf8"),
    finalUrl
  };
}
async function fetchAppleDesignJson(url) {
  const { response } = await fetchAppleDesignManualRedirectResponse(
    url,
    "Apple Design JSON",
    {
      headers: {
        Accept: "application/json,*/*;q=0.8"
      },
      validateUrl: validateAppleDesignJsonRedirectUrl
    }
  );
  const data = await readLimitedResponseBytes(
    response,
    DEFAULT_DESIGN_CONTENT_MAX_BYTES,
    "Apple Design JSON"
  );
  return JSON.parse(data.toString("utf8"));
}
async function fetchAppleDesignAssetResponse(url, description, options) {
  return fetchAppleDesignManualRedirectResponse(url, description, {
    headers: options.headers,
    validateUrl: validateAppleDesignRedirectUrl
  });
}
async function fetchAppleDesignManualRedirectResponse(url, description, options) {
  let currentUrl = url;
  options.validateUrl(currentUrl, description);
  for (let redirectCount = 0; redirectCount <= MAX_APPLE_DESIGN_REDIRECTS; redirectCount++) {
    const response = await httpClient.get(currentUrl, {
      timeout: REQUEST_CONFIG.TIMEOUT,
      redirect: "manual",
      allowManualRedirect: true,
      headers: options.headers
    });
    validateAppleDesignFinalResponseUrl(response, description, options.validateUrl);
    if (!isRedirectResponse(response)) {
      return {
        response,
        finalUrl: response.url || currentUrl
      };
    }
    if (redirectCount === MAX_APPLE_DESIGN_REDIRECTS) {
      await cancelResponseBody(response);
      throw new Error(`${description} exceeded the ${MAX_APPLE_DESIGN_REDIRECTS} redirect limit.`);
    }
    let redirectUrl;
    try {
      redirectUrl = getAppleDesignRedirectUrl(response, currentUrl, description);
      options.validateUrl(redirectUrl, description);
    } catch (error) {
      await cancelResponseBody(response);
      throw error;
    }
    await cancelResponseBody(response);
    currentUrl = redirectUrl;
  }
  throw new Error(`${description} exceeded the ${MAX_APPLE_DESIGN_REDIRECTS} redirect limit.`);
}
function getAppleDesignRedirectUrl(response, currentUrl, description) {
  const location = response.headers.get("location");
  if (!location) {
    throw new Error(`${description} returned a redirect without a Location header.`);
  }
  const redirectUrl = normalizeUrl(location, currentUrl);
  if (!redirectUrl) {
    throw new Error(`${description} returned an invalid redirect URL.`);
  }
  return redirectUrl;
}
function isRedirectResponse(response) {
  return response.status >= 300 && response.status < 400;
}
function validateAppleDesignRedirectUrl(url, description) {
  const parsedUrl = safeUrl(url);
  if (!parsedUrl || parsedUrl.protocol !== "https:" || !APPLE_DESIGN_DOWNLOAD_HOSTS.has(parsedUrl.hostname)) {
    throw new Error(`${description} redirected to a URL outside the Apple Design allowlist.`);
  }
}
function validateAppleDesignContentRedirectUrl(url, description) {
  if (!isAppleDesignContentUrl(url)) {
    throw new Error(`${description} redirected to a URL outside the Apple Design content allowlist.`);
  }
}
function validateAppleDesignJsonRedirectUrl(url, description) {
  if (!isAppleDesignJsonUrl(url)) {
    throw new Error(`${description} redirected to a URL outside the Apple Design JSON allowlist.`);
  }
}
function validateAppleDesignFinalResponseUrl(response, description, validateUrl) {
  if (!response.url) {
    return;
  }
  validateUrl(response.url, description);
}
function isDirectAppleImageCandidateUrl(url) {
  const parsedUrl = safeUrl(url);
  if (!parsedUrl || parsedUrl.protocol !== "https:" || !APPLE_DESIGN_DOWNLOAD_HOSTS.has(parsedUrl.hostname)) {
    return false;
  }
  if (parsedUrl.hostname !== "developer.apple.com") {
    return true;
  }
  return isDirectImageUrl(url);
}
function isDirectImageUrl(url) {
  const mimeType = detectMimeType(void 0, url);
  return isImageMimeType(mimeType);
}
function inferFormat(url, label) {
  const normalizedLabel = label.toLowerCase();
  if (normalizedLabel.includes("figma") || url.includes("figma.com")) {
    return "figma";
  }
  if (normalizedLabel.includes("sketch") || url.startsWith("sketch://")) {
    return "sketch";
  }
  const parsedUrl = safeUrl(url);
  const extension = path.extname(parsedUrl?.pathname ?? url).replace(".", "").toLowerCase();
  if (extension) {
    return extension;
  }
  return "external";
}
function detectMimeType(contentType, url) {
  if (contentType) {
    return contentType.split(";")[0].trim().toLowerCase();
  }
  const parsedUrl = safeUrl(url);
  const extension = path.extname(parsedUrl?.pathname ?? url).toLowerCase();
  switch (extension) {
    case ".dmg":
      return "application/x-apple-diskimage";
    case ".gif":
      return "image/gif";
    case ".jpeg":
    case ".jpg":
      return "image/jpeg";
    case ".pdf":
      return "application/pdf";
    case ".png":
      return "image/png";
    case ".svg":
      return "image/svg+xml";
    case ".webp":
      return "image/webp";
    case ".zip":
      return "application/zip";
    default:
      return "application/octet-stream";
  }
}
function isImageMimeType(mimeType) {
  return mimeType.startsWith(IMAGE_MIME_PREFIX);
}
function getContentLength(response) {
  const contentLengthHeader = response.headers.get("content-length");
  if (!contentLengthHeader) {
    return void 0;
  }
  const contentLength = Number.parseInt(contentLengthHeader, 10);
  if (Number.isNaN(contentLength)) {
    return void 0;
  }
  return contentLength;
}
async function readLimitedResponseBytes(response, byteLimit, description) {
  const contentLength = getContentLength(response);
  if (contentLength !== void 0 && contentLength > byteLimit) {
    await cancelResponseBody(response);
    throw new Error(`${description} exceeds the ${byteLimit} byte download limit.`);
  }
  if (!response.body) {
    const data = Buffer.from(await response.arrayBuffer());
    if (data.length > byteLimit) {
      throw new Error(`${description} exceeds the ${byteLimit} byte download limit.`);
    }
    return data;
  }
  const reader = response.body.getReader();
  const chunks = [];
  let totalBytes = 0;
  try {
    let result = await reader.read();
    while (!result.done) {
      totalBytes += result.value.byteLength;
      if (totalBytes > byteLimit) {
        await reader.cancel().catch(() => void 0);
        throw new Error(`${description} exceeds the ${byteLimit} byte download limit.`);
      }
      chunks.push(Buffer.from(result.value));
      result = await reader.read();
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks, totalBytes);
}
async function assertDesignCacheCapacity(cacheDirectory, incomingBytes) {
  const cacheMaxBytes = getDesignCacheMaxBytes();
  const currentBytes = await getDirectoryFileBytes(cacheDirectory);
  const projectedBytes = currentBytes + incomingBytes;
  if (projectedBytes > cacheMaxBytes) {
    throw new Error(
      `Apple Design download cache exceeds the ${cacheMaxBytes} byte cache limit. Delete the folder ${cacheDirectory} to clear it.`
    );
  }
}
async function writeExclusiveDesignCacheFile(cacheDirectory, hash, filename, data) {
  for (let attemptCount = 0; attemptCount < 3; attemptCount++) {
    const cacheFilename = createCacheFilename(hash, filename);
    const filePath = path.join(cacheDirectory, cacheFilename);
    try {
      const fileHandle = await open(filePath, "wx", 384);
      let writeError;
      try {
        await fileHandle.writeFile(data);
      } catch (error) {
        writeError = error instanceof Error ? error : new Error(String(error));
      } finally {
        await fileHandle.close();
      }
      if (writeError) {
        await rm(filePath, { force: true }).catch(() => void 0);
        throw writeError;
      }
      return {
        cacheFilename,
        filePath
      };
    } catch (error) {
      if (hasErrorCode(error, "EEXIST")) {
        continue;
      }
      throw error;
    }
  }
  throw new Error("Apple Design cache could not create a unique resource file.");
}
async function withDesignCacheWriteLock(operation) {
  const previousWrite = designCacheWriteQueue;
  let releaseLock;
  designCacheWriteQueue = new Promise((resolve) => {
    releaseLock = resolve;
  });
  await previousWrite.catch(() => void 0);
  try {
    return await operation();
  } finally {
    if (releaseLock) {
      releaseLock();
    }
  }
}
function createCacheFilename(hash, filename) {
  return `${hash}-${randomUUID()}-${filename}`;
}
function getDesignCacheMaxBytes() {
  const configuredLimit = process.env.DOCS_LIBRARIAN_CACHE_MAX_BYTES;
  if (!configuredLimit) {
    return DEFAULT_DOWNLOAD_CACHE_MAX_BYTES;
  }
  const parsedLimit = Number.parseInt(configuredLimit, 10);
  if (Number.isNaN(parsedLimit) || parsedLimit <= 0) {
    return DEFAULT_DOWNLOAD_CACHE_MAX_BYTES;
  }
  return parsedLimit;
}
async function getDirectoryFileBytes(directory) {
  let entries;
  try {
    entries = await readdir(directory, { withFileTypes: true });
  } catch (error) {
    if (hasErrorCode(error, "ENOENT")) {
      return 0;
    }
    throw error;
  }
  let totalBytes = 0;
  for (const entry of entries) {
    if (entry.isFile()) {
      totalBytes += await getFileSize(path.join(directory, entry.name));
    }
  }
  return totalBytes;
}
async function getFileSize(filePath) {
  try {
    const fileStats = await stat(filePath);
    if (!fileStats.isFile()) {
      return 0;
    }
    return fileStats.size;
  } catch (error) {
    if (hasErrorCode(error, "ENOENT")) {
      return 0;
    }
    throw error;
  }
}
function hasErrorCode(error, code) {
  if (typeof error !== "object" || error === null) {
    return false;
  }
  const errorWithCode = error;
  return errorWithCode.code === code;
}
function getDesignCacheDirectory() {
  return path.join(resolveCacheRoot(), DESIGN_DOCS_CACHE_DIR_NAME);
}
function createTextContent(text) {
  return {
    type: "text",
    text
  };
}
function createResourceLink(cachedResource) {
  return {
    type: "resource_link",
    uri: cachedResource.uri,
    name: cachedResource.name,
    title: cachedResource.title,
    description: cachedResource.description,
    mimeType: cachedResource.mimeType
  };
}
function containsText(source, query) {
  if (!source) {
    return false;
  }
  return source.toLowerCase().includes(query.toLowerCase());
}
function resourceMatchesPlatform(resource, platform) {
  if (platform === "all") {
    return true;
  }
  return containsText(resource.platform, platform) || containsText(resource.title, platform);
}
function getFilenameFromUrl(url) {
  const parsedUrl = safeUrl(url);
  const basename = path.basename(parsedUrl?.pathname ?? url);
  return basename || "apple-design-resource";
}
function sanitizeFilename(filename) {
  const sanitizedFilename = filename.replace(/[^a-zA-Z0-9._-]/g, "-");
  return sanitizedFilename || "apple-design-resource";
}
const SAFE_CACHE_EXTENSIONS = /* @__PURE__ */ new Set(["pdf", "zip", "dmg", "png", "jpg", "jpeg", "gif", "webp", "svg", "json", "txt", "md", "fig", "sketch", "html"]);
function withSafeCacheExtension(filename) {
  const extension = path.extname(filename);
  if (SAFE_CACHE_EXTENSIONS.has(extension.slice(1).toLowerCase())) {
    return filename;
  }
  return `${extension === "" ? filename : filename.slice(0, -extension.length)}.bin`;
}
function slugify(value) {
  const slug = value.toLowerCase().replaceAll("&", "and").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return slug || "resource";
}
function normalizeWhitespace(value) {
  return value.replace(/\s+/g, " ").trim();
}
function hashString(value) {
  return createHash("sha256").update(value).digest("hex");
}
function hashBuffer(value) {
  return createHash("sha256").update(value).digest("hex");
}
function getIdentifierTitle(identifier) {
  return identifier.split("/").pop() ?? identifier;
}
function asRecord(value) {
  if (typeof value === "object" && value !== null && !Array.isArray(value)) {
    return value;
  }
  return void 0;
}
function getRecordMap(value) {
  const valueRecord = asRecord(value);
  const map = /* @__PURE__ */ new Map();
  if (!valueRecord) {
    return map;
  }
  for (const [key, entryValue] of Object.entries(valueRecord)) {
    const entryRecord = asRecord(entryValue);
    if (entryRecord) {
      map.set(key, entryRecord);
    }
  }
  return map;
}
function getRecordArray(value) {
  return getArray(value).flatMap((item) => {
    const record = asRecord(item);
    if (!record) {
      return [];
    }
    return [record];
  });
}
function getArray(value) {
  if (Array.isArray(value)) {
    return value;
  }
  return [];
}
function getString(value, key) {
  const record = asRecord(value);
  if (!record) {
    return void 0;
  }
  const propertyValue = record[key];
  if (typeof propertyValue === "string") {
    return propertyValue;
  }
  return void 0;
}
function getNumber(value, key) {
  const record = asRecord(value);
  if (!record) {
    return void 0;
  }
  const propertyValue = record[key];
  if (typeof propertyValue === "number") {
    return propertyValue;
  }
  return void 0;
}
function getStringArray(value) {
  if (Array.isArray(value)) {
    return value.filter((item) => typeof item === "string");
  }
  if (typeof value === "string") {
    return [value];
  }
  return [];
}
async function removeCachedDesignResourcesForTesting() {
  const cacheDirectory = getDesignCacheDirectory();
  await rm(cacheDirectory, {
    force: true,
    recursive: true
  });
}
export {
  clearDesignResourceCacheForTesting,
  formatAppleDesignDocument,
  getCachedDesignResourcePath,
  getDesignCacheDirectory,
  handleDownloadAppleDesignResource,
  handleGetAppleDesignContent,
  handleGetAppleDesignExamples,
  handleListAppleDesignResources,
  handleSearchAppleDesignDocs,
  parseAppleDesignHtmlPage,
  parseDesignResourcesHtml,
  removeCachedDesignResourcesForTesting
};
