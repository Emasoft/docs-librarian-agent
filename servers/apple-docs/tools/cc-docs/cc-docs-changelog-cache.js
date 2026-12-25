import { createHash, randomBytes } from "node:crypto";
import { mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { AppError, ErrorType } from "../../types/error.js";
import {
  CC_CHANGELOG_CACHE_DIR_ENV,
  CC_CHANGELOG_CACHE_DIR_NAME,
  CC_CHANGELOG_CACHE_KEEP_FRESH,
  CC_DOCS_CHANGELOG_URL
} from "../../utils/constants.js";
import { resolveCacheRoot } from "../../utils/cache-root.js";
import { logger } from "../../utils/logger.js";
import { newestVersions, select, splitChangelog, VERSION_ARG, versionScopeOf } from "./cc-docs-changelog.js";
import { fetchChangelogPage } from "./cc-docs-direct-read.js";
import { validateCcDocsUrl } from "./live-index.js";
const MANIFEST_FILE = "manifest.json";
const sha256 = (text) => createHash("sha256").update(text, "utf8").digest("hex");
function resolveChangelogCacheDir(override) {
  if (override !== void 0) {
    return override;
  }
  const fromEnv = process.env[CC_CHANGELOG_CACHE_DIR_ENV];
  if (fromEnv !== void 0 && fromEnv !== "") {
    return fromEnv;
  }
  return path.join(resolveCacheRoot(), CC_CHANGELOG_CACHE_DIR_NAME);
}
function blockFileName(version) {
  return `ver_${version.replaceAll(".", "_")}.md`;
}
function cacheError(message, error) {
  return new AppError({
    type: ErrorType.CACHE_ERROR,
    message: `${message}: ${error instanceof Error ? error.message : String(error)}`,
    originalError: error instanceof Error ? error : void 0,
    suggestions: ["The changelog cache directory holds only regenerable files; it can be deleted and is rebuilt on the next call."]
  });
}
const isEnoent = (error) => error?.code === "ENOENT";
function parseManifest(raw) {
  let value;
  try {
    value = JSON.parse(raw);
  } catch (error) {
    return `manifest does not parse (${error instanceof Error ? error.message : String(error)})`;
  }
  const m = value;
  if (typeof m !== "object" || m === null || m.lastModified !== null && typeof m.lastModified !== "string" || typeof m.bodySha256 !== "string" || !Array.isArray(m.versions) || m.versions.length === 0) {
    return "manifest has the wrong shape";
  }
  for (const e of m.versions) {
    const entry = e;
    if (typeof entry !== "object" || entry === null || typeof entry.version !== "string" || !VERSION_ARG.test(entry.version) || typeof entry.dateLine !== "string" || typeof entry.sha256 !== "string") {
      return "manifest has a malformed version entry";
    }
  }
  return m;
}
async function readManifest(dir) {
  let raw;
  try {
    raw = await readFile(path.join(dir, MANIFEST_FILE), "utf8");
  } catch (error) {
    if (isEnoent(error)) {
      return { manifest: null, badReason: null };
    }
    return { manifest: null, badReason: `manifest is unreadable (${error instanceof Error ? error.message : String(error)})` };
  }
  const parsed = parseManifest(raw);
  return typeof parsed === "string" ? { manifest: null, badReason: parsed } : { manifest: parsed, badReason: null };
}
function stubOf(entry) {
  const [major, minor, patch] = entry.version.split(".").map(Number);
  return { version: entry.version, major, minor, patch, dateLine: entry.dateLine, text: "" };
}
function coldStart(reason) {
  logger.warn(`changelog cache: ${reason}; cold start (one unconditional request, cache rewritten, nothing cached is served)`);
  return { conditional: false, trustManifest: false };
}
async function planRequest(dir, manifest, selection) {
  if (manifest.lastModified === null) {
    return coldStart("manifest has no Last-Modified");
  }
  const stubs = manifest.versions.map(stubOf);
  let planned;
  try {
    planned = select(stubs, versionScopeOf(selection));
  } catch (error) {
    if (!(error instanceof AppError)) {
      throw error;
    }
    return { conditional: false, trustManifest: true };
  }
  const fresh = newestVersions(stubs, CC_CHANGELOG_CACHE_KEEP_FRESH);
  if (planned.some((b) => fresh.has(b.version))) {
    return { conditional: false, trustManifest: true };
  }
  const texts = /* @__PURE__ */ new Map();
  for (const b of planned) {
    const file = path.join(dir, blockFileName(b.version));
    let text;
    try {
      text = await readFile(file, "utf8");
    } catch (error) {
      return coldStart(`${file} cannot be read (${error instanceof Error ? error.message : String(error)})`);
    }
    const expected = manifest.versions.find((v) => v.version === b.version)?.sha256;
    if (sha256(text) !== expected) {
      return coldStart(`${file} does not match the manifest sha256`);
    }
    texts.set(b.version, text);
  }
  return { conditional: true, stubs, texts };
}
async function atomicWrite(file, content) {
  const tmp = `${file}.tmp-${process.pid}-${randomBytes(4).toString("hex")}`;
  try {
    await writeFile(tmp, content, "utf8");
    await rename(tmp, file);
  } catch (error) {
    try {
      await unlink(tmp);
    } catch {
    }
    throw cacheError(`Cannot write changelog cache file ${file}`, error);
  }
}
async function refreshCache(dir, old, trustOld, blocks, bodyText, lastModified) {
  try {
    await mkdir(dir, { recursive: true });
  } catch (error) {
    throw cacheError(`Cannot create the changelog cache directory ${dir}`, error);
  }
  const entries = blocks.map((b) => ({ version: b.version, dateLine: b.dateLine, sha256: sha256(b.text) }));
  const fresh = newestVersions(blocks, CC_CHANGELOG_CACHE_KEEP_FRESH);
  const oldHashes = trustOld && old !== null ? new Map(old.versions.map((v) => [v.version, v.sha256])) : null;
  const oldFresh = old === null ? /* @__PURE__ */ new Set() : newestVersions(old.versions.map(stubOf), CC_CHANGELOG_CACHE_KEEP_FRESH);
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    if (fresh.has(b.version)) {
      continue;
    }
    const file = path.join(dir, blockFileName(b.version));
    if (oldHashes !== null) {
      if (oldHashes.get(b.version) !== entries[i].sha256 || oldFresh.has(b.version)) {
        await atomicWrite(file, b.text);
      }
      continue;
    }
    let existing = null;
    try {
      existing = await readFile(file, "utf8");
    } catch (error) {
      if (!isEnoent(error)) {
        throw cacheError(`Cannot read changelog cache file ${file}`, error);
      }
    }
    if (existing === null || sha256(existing) !== entries[i].sha256) {
      await atomicWrite(file, b.text);
    }
  }
  const bodySha256 = sha256(bodyText);
  let storedLastModified = lastModified;
  if (old !== null && old.lastModified !== null && old.lastModified === lastModified && old.bodySha256 !== bodySha256) {
    storedLastModified = null;
    logger.warn(
      `changelog body changed but Last-Modified did not advance (${lastModified}; body sha256 ${old.bodySha256} -> ${bodySha256}); conditional fetches disabled until the next full download. Cache directory: ${dir}`
    );
  }
  if (old !== null && old.lastModified === storedLastModified && old.bodySha256 === bodySha256 && JSON.stringify(old.versions) === JSON.stringify(entries)) {
    return;
  }
  const manifest = { lastModified: storedLastModified, bodySha256, versions: entries };
  await atomicWrite(path.join(dir, MANIFEST_FILE), `${JSON.stringify(manifest, null, 2)}
`);
}
function parseCachedBlock(file, version, text) {
  const { blocks } = splitChangelog(text);
  if (blocks.length !== 1 || blocks[0].version !== version) {
    throw new AppError({
      type: ErrorType.PARSE_ERROR,
      message: `Changelog cache file ${file} does not hold exactly the block of ${version}.`,
      suggestions: ["Delete the cc-changelog cache directory; it is rebuilt on the next call."]
    });
  }
  return blocks[0];
}
async function loadChangelogBlocks(selection, options = {}) {
  const canonical = validateCcDocsUrl(CC_DOCS_CHANGELOG_URL);
  const dir = resolveChangelogCacheDir(options.cacheDir);
  const { manifest, badReason } = await readManifest(dir);
  let plan = { conditional: false, trustManifest: true };
  if (badReason !== null) {
    plan = coldStart(badReason);
  } else if (manifest !== null) {
    plan = await planRequest(dir, manifest, selection);
  }
  const fetched = await fetchChangelogPage(canonical, {
    fetchImpl: options.fetchImpl,
    signal: options.signal,
    deadlineMs: options.deadlineMs,
    ifModifiedSince: plan.conditional && manifest !== null ? manifest.lastModified ?? void 0 : void 0
  });
  if (fetched.notModified) {
    if (!plan.conditional) {
      throw new AppError({
        type: ErrorType.NETWORK_ERROR,
        message: `The changelog page answered 304 to an unconditional request for ${canonical}.`,
        suggestions: ["Retry the request; no cached or stale fallback is used."]
      });
    }
    const blocks2 = plan.stubs.map((stub) => {
      const text = plan.texts.get(stub.version);
      return text === void 0 ? stub : parseCachedBlock(path.join(dir, blockFileName(stub.version)), stub.version, text);
    });
    return { blocks: blocks2, total: blocks2.length, newestOnPage: blocks2[0].version, warnings: [] };
  }
  if (fetched.resolved === null) {
    throw new AppError({ type: ErrorType.UNKNOWN, message: "Changelog cache: a 200 response carried no page body (internal invariant)." });
  }
  const { blocks } = splitChangelog(fetched.resolved.text);
  const warnings = [];
  try {
    await refreshCache(dir, manifest, plan.conditional || plan.trustManifest, blocks, fetched.resolved.text, fetched.lastModified);
  } catch (error) {
    if (!(error instanceof AppError)) {
      throw error;
    }
    logger.error(`changelog cache refresh failed: ${error.message}`, error);
    warnings.push(`Warning: the changelog cache could not be updated (${error.message}); this answer comes from the freshly downloaded page, but the next call downloads the page again.`);
  }
  return { blocks, total: blocks.length, newestOnPage: blocks[0].version, warnings };
}
function assertSelectedHaveText(selected) {
  const stub = selected.find((b) => b.text === "");
  if (stub !== void 0) {
    throw new AppError({
      type: ErrorType.UNKNOWN,
      message: `Changelog cache: internal invariant: the selected block ${stub.version} has no text (a manifest stub reached the output).`
    });
  }
}
export {
  assertSelectedHaveText,
  blockFileName,
  loadChangelogBlocks,
  resolveChangelogCacheDir
};
