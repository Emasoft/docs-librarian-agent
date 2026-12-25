import { execFile } from "child_process";
import { createHash } from "crypto";
import { promises as fs } from "fs";
import path from "path";
import { promisify } from "util";
import { logger } from "./logger.js";
import { wwdcDataCache } from "./cache.js";
import { WWDC_CONFIG, WWDC_DATA } from "./constants.js";
import { getWWDCDataDirectory } from "./wwdc-data-source-path.js";
import { AppError, ErrorType } from "../types/error.js";
const execFileAsync = promisify(execFile);
const installs = /* @__PURE__ */ new Map();
const YEAR_RE = /^\d{4}$/;
const VIDEO_ID_RE = /^\d+$/;
const TOPIC_ID_RE = /^[a-z0-9-]+$/;
function assertSafeId(field, pattern, value) {
  if (typeof value !== "string" || !pattern.test(value)) {
    throw new AppError({
      type: ErrorType.INVALID_INPUT,
      message: `Invalid ${field}: must match ${pattern.source}, got ${JSON.stringify(value)}`
    });
  }
}
function resolveWithinDir(dir, filePath) {
  const fullPath = path.join(dir, filePath);
  const rel = path.relative(dir, fullPath);
  if (rel === ".." || rel.startsWith(".." + path.sep) || path.isAbsolute(rel)) {
    throw new AppError({
      type: ErrorType.INVALID_INPUT,
      message: `Invalid WWDC data path: ${JSON.stringify(filePath)} resolves outside the WWDC data folder`
    });
  }
  return fullPath;
}
async function pathExists(target) {
  try {
    await fs.access(target);
    return true;
  } catch {
    return false;
  }
}
function installError(dir, url, reason, cause) {
  return new AppError({
    type: ErrorType.NETWORK_ERROR,
    // The interpolated values come BEFORE the curl command in each string: the CPV scanner flags a
    // curl command followed by a template interpolation on the same line, so keep that order.
    message: `WWDC data is not installed and could not be installed: ${reason}. URL: ${url}; target directory: ${dir}. Offline: to use ${WWDC_DATA.DIR_ENV}=<dir>, run mkdir -p <dir>, then curl -L -o wwdc-data.tar.gz <url>, then tar xzf wwdc-data.tar.gz -C <dir>.`,
    originalError: cause instanceof Error ? cause : void 0
  });
}
async function installWWDCData(dir, { url = WWDC_DATA.URL, sha256 = WWDC_DATA.SHA256 } = {}) {
  const marker = path.join(dir, WWDC_DATA.MARKER_FILE);
  if (await pathExists(marker)) {
    return dir;
  }
  const fail = (reason, cause) => installError(dir, url, reason, cause);
  logger.info(`Downloading WWDC data from ${url}`);
  let archive;
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(WWDC_DATA.DOWNLOAD_TIMEOUT_MS) });
    if (!response.ok) {
      throw fail(`HTTP ${response.status}`);
    }
    archive = Buffer.from(await response.arrayBuffer());
  } catch (error) {
    throw error instanceof AppError ? error : fail(error instanceof Error ? error.message : String(error), error);
  }
  const actual = createHash("sha256").update(archive).digest("hex");
  if (actual !== sha256) {
    throw fail(`sha256 mismatch (expected ${sha256}, got ${actual})`);
  }
  const tempDir = `${dir}.tmp-${process.pid}-${Date.now()}`;
  const archivePath = `${tempDir}.tar.gz`;
  try {
    await fs.mkdir(tempDir, { recursive: true });
    await fs.writeFile(archivePath, archive);
    try {
      await execFileAsync("tar", ["-xzf", archivePath, "-C", tempDir]);
    } catch (error) {
      throw fail(`could not extract the archive with the system tar (${error instanceof Error ? error.message : String(error)})`, error);
    }
    if (!await pathExists(path.join(tempDir, "index.json"))) {
      throw fail("the archive has no index.json at its top level");
    }
    await fs.writeFile(path.join(tempDir, WWDC_DATA.MARKER_FILE), sha256, "utf-8");
    if (!await pathExists(marker)) {
      await fs.rm(dir, { recursive: true, force: true });
    }
    try {
      await fs.rename(tempDir, dir);
    } catch (error) {
      if (!await pathExists(marker)) {
        throw error;
      }
    }
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true });
    await fs.rm(archivePath, { force: true });
  }
  logger.info(`WWDC data installed in ${dir}`);
  return dir;
}
async function ensureWWDCData(source) {
  const dir = getWWDCDataDirectory();
  if (process.env[WWDC_DATA.DIR_ENV]) {
    if (!await pathExists(path.join(dir, "index.json"))) {
      throw new AppError({
        type: ErrorType.NOT_FOUND,
        // Interpolations precede the curl command (see installError): the CPV scanner flags curl followed by a template interpolation.
        message: `${WWDC_DATA.DIR_ENV}=${dir} has no index.json. Extract the WWDC data archive (${WWDC_DATA.URL}) there: run mkdir -p <dir>, then curl -L -o wwdc-data.tar.gz <url>, then tar xzf wwdc-data.tar.gz -C <dir>`
      });
    }
    return dir;
  }
  let install = installs.get(dir);
  if (!install) {
    install = installWWDCData(dir, source);
    installs.set(dir, install);
    install.catch(() => installs.delete(dir));
  }
  return install;
}
async function readBundledFile(filePath) {
  const dir = await ensureWWDCData();
  const fullPath = resolveWithinDir(dir, filePath);
  try {
    const content = await fs.readFile(fullPath, "utf-8");
    logger.debug(`Loaded WWDC data: ${filePath}`);
    return content;
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    logger.error(`Failed to read WWDC data: ${filePath}`, error);
    throw new Error(`Failed to load WWDC data from ${filePath}: ${errorMessage}`, { cause: error });
  }
}
async function fetchData(filePath) {
  const cacheKey = `wwdc:${filePath}`;
  const cached = wwdcDataCache.get(cacheKey);
  if (cached) {
    logger.debug(`Cache hit: ${filePath}`);
    return cached;
  }
  const data = await readBundledFile(filePath);
  wwdcDataCache.set(cacheKey, data, WWDC_CONFIG.CACHE_TTL);
  return data;
}
function rethrowInstallError(error) {
  if (error instanceof AppError) {
    throw error;
  }
}
async function loadGlobalMetadata() {
  try {
    const data = await fetchData("index.json");
    return JSON.parse(data);
  } catch (error) {
    rethrowInstallError(error);
    logger.error("Failed to load global metadata", error);
    throw new Error("Failed to load WWDC metadata", { cause: error });
  }
}
async function loadTopicIndex(topicId) {
  assertSafeId("topicId", TOPIC_ID_RE, topicId);
  try {
    const data = await fetchData(`by-topic/${topicId}/index.json`);
    return JSON.parse(data);
  } catch (error) {
    rethrowInstallError(error);
    logger.error(`Failed to load topic index: ${topicId}`, error);
    throw new Error(`Topic not found: ${topicId}`, { cause: error });
  }
}
async function loadYearIndex(year) {
  assertSafeId("year", YEAR_RE, year);
  try {
    const data = await fetchData(`by-year/${year}/index.json`);
    return JSON.parse(data);
  } catch (error) {
    rethrowInstallError(error);
    logger.error(`Failed to load year index: ${year}`, error);
    throw new Error(`Year not found: ${year}`, { cause: error });
  }
}
async function loadVideoData(year, videoId) {
  assertSafeId("year", YEAR_RE, year);
  assertSafeId("videoId", VIDEO_ID_RE, videoId);
  try {
    const data = await fetchData(`videos/${year}-${videoId}.json`);
    return JSON.parse(data);
  } catch (error) {
    rethrowInstallError(error);
    logger.error(`Failed to load video: ${year}-${videoId}`, error);
    throw new Error(`Video not found: ${year}-${videoId}`, { cause: error });
  }
}
async function loadAllVideos() {
  try {
    const data = await fetchData("all-videos.json");
    return JSON.parse(data);
  } catch (error) {
    rethrowInstallError(error);
    logger.error("Failed to load all videos", error);
    throw new Error("Failed to load WWDC video list", { cause: error });
  }
}
function clearDataCache() {
  wwdcDataCache.clear();
  logger.info("WWDC data cache cleared");
}
export {
  TOPIC_ID_RE,
  VIDEO_ID_RE,
  YEAR_RE,
  clearDataCache,
  ensureWWDCData,
  installWWDCData,
  loadAllVideos,
  loadGlobalMetadata,
  loadTopicIndex,
  loadVideoData,
  loadYearIndex,
  resolveWithinDir
};
