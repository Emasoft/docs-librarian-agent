import { createHash, randomBytes } from "node:crypto";
import { mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { AppError, ErrorType } from "../../types/error.js";
import {
  CC_DOCS_CORPUS_CACHE_DIR_ENV,
  CC_DOCS_CORPUS_CACHE_DIR_NAME,
  CC_DOCS_FULL_MAX_BYTES,
  CC_DOCS_FULL_URL
} from "../../utils/constants.js";
import { resolveCacheRoot } from "../../utils/cache-root.js";
import { logger } from "../../utils/logger.js";
import { closesFence, opensFence } from "./markdown-blocks.js";
import { CC_DOCS_HOST, fetchLiveIndex, fetchTextWithLimits } from "./live-index.js";
import { resolvePageSections } from "./page-sections.js";
const TEXT_FILE = "llms-full.txt";
const META_FILE = "meta.json";
const HEADING_PATTERN = /^ {0,3}(#{2,4})[ \t]+(.*\S)[ \t]*$/;
const PAGE_SOURCE_PATTERN = /^Source:[ \t]+(\S+)[ \t]*$/;
const ROOT_RELATIVE_DOCS_LINK = /\]\(\/docs\//g;
const ABSOLUTE_DOCS_LINK = `](https://${CC_DOCS_HOST}/docs/`;
const NEWLINE_ENTITY = "&#xA;";
function parseFullDocs(text) {
  const lines = text.split(/\r?\n/);
  const starts = [];
  const fenced = new Array(lines.length).fill(false);
  let fence = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (fence !== null) {
      fenced[i] = true;
      if (closesFence(line, fence)) {
        fence = null;
      }
      continue;
    }
    const opened = opensFence(line);
    if (opened !== null) {
      fenced[i] = true;
      fence = opened;
      continue;
    }
    if (line.startsWith("# ")) {
      const source = PAGE_SOURCE_PATTERN.exec(lines[i + 1] ?? "");
      if (source !== null) {
        starts.push({ line: i, url: source[1].endsWith(".md") ? source[1] : `${source[1]}.md`, headings: [] });
        continue;
      }
    }
    const heading = HEADING_PATTERN.exec(line);
    if (heading !== null && starts.length > 0) {
      starts[starts.length - 1].headings.push({ level: heading[1].length, text: heading[2] });
    }
  }
  if (starts.length === 0) {
    throw new AppError({
      type: ErrorType.PARSE_ERROR,
      message: 'llms-full.txt holds no page (no "# Title" line followed by a "Source: <url>" line).',
      suggestions: ["Retry later; if the failure persists the llms-full.txt format has changed and needs a source update."]
    });
  }
  const decodedLine = (i) => fenced[i] ? lines[i] : lines[i].replaceAll(NEWLINE_ENTITY, "\n");
  const pages = /* @__PURE__ */ new Map();
  starts.forEach((start, k) => {
    const end = k + 1 < starts.length ? starts[k + 1].line : lines.length;
    const bodyLines = [decodedLine(start.line)];
    for (let i = start.line + 2; i < end; i++) {
      bodyLines.push(decodedLine(i));
    }
    const body = bodyLines.join("\n").replace(ROOT_RELATIVE_DOCS_LINK, ABSOLUTE_DOCS_LINK);
    const earlier = pages.get(start.url);
    if (earlier === void 0) {
      pages.set(start.url, { body, headings: start.headings });
    } else if (earlier.body !== body) {
      throw new AppError({
        type: ErrorType.PARSE_ERROR,
        message: `llms-full.txt holds the page ${start.url} twice with different bodies; which copy is current cannot be known.`,
        suggestions: ["Retry later; if the failure persists the llms-full.txt format has changed and needs a source update."]
      });
    }
  });
  return pages;
}
function resolveDocsCorpusCacheDir(override) {
  if (override !== void 0) {
    return override;
  }
  const fromEnv = process.env[CC_DOCS_CORPUS_CACHE_DIR_ENV];
  if (fromEnv !== void 0 && fromEnv !== "") {
    return fromEnv;
  }
  return path.join(resolveCacheRoot(), CC_DOCS_CORPUS_CACHE_DIR_NAME);
}
const isEnoent = (error) => error?.code === "ENOENT";
const sha256Of = (text) => createHash("sha256").update(text, "utf8").digest("hex");
const SHA256_HEX = /^[0-9a-f]{64}$/;
function parseMeta(raw) {
  let value;
  try {
    value = JSON.parse(raw);
  } catch (error) {
    return `cache meta does not parse (${error instanceof Error ? error.message : String(error)})`;
  }
  const m = value;
  if (typeof m !== "object" || m === null || m.lastModified !== null && typeof m.lastModified !== "string" || typeof m.sha256 !== "string" || !SHA256_HEX.test(m.sha256) || typeof m.bytes !== "number" || !Number.isInteger(m.bytes) || m.bytes < 0) {
    return "cache meta has the wrong shape";
  }
  return m;
}
async function readCache(dir) {
  let rawMeta;
  try {
    rawMeta = await readFile(path.join(dir, META_FILE), "utf8");
  } catch (error) {
    if (isEnoent(error)) {
      return null;
    }
    logger.warn(`docs corpus cache: unreadable (${error instanceof Error ? error.message : String(error)}); cold start`);
    return null;
  }
  const meta = parseMeta(rawMeta);
  if (typeof meta === "string") {
    logger.warn(`docs corpus cache: ${meta}; cold start (one unconditional request, cache rewritten)`);
    return null;
  }
  let text;
  try {
    text = await readFile(path.join(dir, TEXT_FILE), "utf8");
  } catch (error) {
    logger.warn(`docs corpus cache: text unreadable (${error instanceof Error ? error.message : String(error)}); cold start`);
    return null;
  }
  if (sha256Of(text) !== meta.sha256) {
    logger.warn("docs corpus cache: text does not match its recorded sha256; cold start (one unconditional request, cache rewritten)");
    return null;
  }
  return { meta, text };
}
function cacheError(message, error) {
  return new AppError({
    type: ErrorType.CACHE_ERROR,
    message: `${message}: ${error instanceof Error ? error.message : String(error)}`,
    originalError: error instanceof Error ? error : void 0,
    suggestions: ["The docs corpus cache directory holds only regenerable files; it can be deleted and is rebuilt on the next call."]
  });
}
async function writeFileAtomic(file, content) {
  const tmp = `${file}.tmp-${process.pid}-${randomBytes(4).toString("hex")}`;
  try {
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(tmp, content, "utf8");
    await rename(tmp, file);
  } catch (error) {
    try {
      await unlink(tmp);
    } catch {
    }
    throw cacheError(`Cannot write the docs corpus cache ${file}`, error);
  }
}
async function writeCache(dir, text, meta) {
  await writeFileAtomic(path.join(dir, TEXT_FILE), text);
  await writeFileAtomic(path.join(dir, META_FILE), JSON.stringify(meta));
}
async function fetchFullDocs(options, ifModifiedSince) {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const headers = { "Cache-Control": "no-cache" };
  if (ifModifiedSince !== void 0) {
    headers["If-Modified-Since"] = ifModifiedSince;
  }
  try {
    options.signal?.throwIfAborted();
    const response = await fetchImpl(CC_DOCS_FULL_URL, { headers, redirect: "follow", signal: options.signal });
    if (response.status === 304) {
      if (ifModifiedSince === void 0) {
        throw new AppError({
          type: ErrorType.NETWORK_ERROR,
          message: `${CC_DOCS_FULL_URL} answered 304 to an unconditional request.`,
          suggestions: ["Retry the request; no cached or stale fallback is used."]
        });
      }
      return { notModified: true };
    }
    const { text, finalUrl, lastModified } = await fetchTextWithLimits(CC_DOCS_FULL_URL, { headers, redirect: "follow" }, CC_DOCS_FULL_MAX_BYTES, () => Promise.resolve(response));
    if (new URL(finalUrl).hostname !== CC_DOCS_HOST) {
      throw new AppError({
        type: ErrorType.NETWORK_ERROR,
        message: `${CC_DOCS_FULL_URL} redirected to another host (${finalUrl}).`,
        suggestions: ["Retry later; the docs host should serve llms-full.txt itself."]
      });
    }
    return { notModified: false, text, lastModified };
  } catch (error) {
    if (options.signal?.aborted) {
      throw options.signal.reason;
    }
    if (error instanceof AppError) {
      throw error;
    }
    throw new AppError({
      type: ErrorType.NETWORK_ERROR,
      message: `Claude Code docs corpus fetch failed for ${CC_DOCS_FULL_URL}: ${error instanceof Error ? error.message : String(error)}`,
      suggestions: ["Check network connectivity; the corpus is revalidated live on every call with no stale fallback."]
    });
  }
}
const slugOf = (url) => (url.split("/").pop() ?? "").replace(/\.md$/, "");
function sectionsOf(url, body) {
  const resolved = resolvePageSections(url, body);
  return resolved.units.map((unit, i) => ({
    id: resolved.ids[i],
    parentId: resolved.parentIds[i],
    headingPath: [...unit.headingPath],
    level: unit.level,
    body: unit.body
  }));
}
function joinCorpus(index, fullPages) {
  let missingHeadings = 0;
  const pages = index.pages.map((p) => {
    const full = fullPages.get(p.url);
    if (full === void 0) {
      missingHeadings++;
    }
    return {
      url: p.url,
      slug: slugOf(p.url),
      title: p.title,
      summary: p.summary,
      topicPaths: p.topicPaths,
      headings: full?.headings ?? [],
      // WHY the body is kept: the section pass (cc-docs-recall.ts) windows the exact stripped unit text production pass 2 windows, and a section's own body is the text AFTER its heading line, which is not that text.
      body: full?.body ?? "",
      sections: full === void 0 ? [] : sectionsOf(p.url, full.body)
    };
  });
  return { pages, missingHeadings };
}
function flattenSections(pages) {
  return pages.flatMap((page) => page.sections.map((section) => ({
    pageUrl: page.url,
    pageTitle: page.title,
    slug: page.slug,
    summary: page.summary,
    topicPaths: page.topicPaths,
    ...section
  })));
}
let lastParse = null;
function parseMemoized(text, sha256) {
  if (lastParse?.sha256 !== sha256) {
    lastParse = { sha256, pages: parseFullDocs(text) };
  }
  return lastParse.pages;
}
async function loadDocsCorpus(options = {}) {
  const dir = resolveDocsCorpusCacheDir(options.cacheDir);
  const cache = await readCache(dir);
  const [index, full] = await Promise.all([
    options.index ?? fetchLiveIndex({ fetchImpl: options.fetchImpl, signal: options.signal }),
    fetchFullDocs(options, cache?.meta.lastModified ?? void 0)
  ]);
  if (full.notModified) {
    const { meta, text } = cache;
    const fullPages2 = parseMemoized(text, meta.sha256);
    return { ...joinCorpus(index, fullPages2), lastModified: meta.lastModified };
  }
  const sha256 = sha256Of(full.text);
  const fullPages = parseMemoized(full.text, sha256);
  const joined = joinCorpus(index, fullPages);
  await writeCache(dir, full.text, { lastModified: full.lastModified, sha256, bytes: Buffer.byteLength(full.text, "utf8") });
  return { ...joined, lastModified: full.lastModified };
}
export {
  flattenSections,
  joinCorpus,
  loadDocsCorpus,
  parseFullDocs,
  resolveDocsCorpusCacheDir
};
