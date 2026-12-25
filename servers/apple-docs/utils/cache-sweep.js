import { lstat, readdir, rm, rmdir, unlink } from "node:fs/promises";
import path from "node:path";
import { REPORT_NAME } from "../tools/cc-docs/cc-docs-report.js";
import { ensureCacheRootIgnored, resolveCacheRoot } from "./cache-root.js";
import {
  CC_CHANGELOG_CACHE_DIR_NAME,
  CC_DOCS_CORPUS_CACHE_DIR_NAME,
  CC_DOCS_REPORTS_SUBDIR,
  CC_EXTENDED_CHANGELOG_CACHE_DIR_NAME,
  DESIGN_DOCS_CACHE_DIR_NAME,
  DOCS_LIBRARIAN_CACHE_MAX_AGE_DEFAULT_S,
  DOCS_LIBRARIAN_CACHE_MAX_AGE_ENV,
  REPORTS_CACHE_DIR_NAME,
  WWDC_DATA,
  WWDC_DATA_CACHE_DIR_NAME
} from "./constants.js";
import { logger } from "./logger.js";
const SWEPT_SUBFOLDERS = [
  CC_DOCS_CORPUS_CACHE_DIR_NAME,
  CC_CHANGELOG_CACHE_DIR_NAME,
  CC_EXTENDED_CHANGELOG_CACHE_DIR_NAME,
  DESIGN_DOCS_CACHE_DIR_NAME,
  REPORTS_CACHE_DIR_NAME
];
function resolveCacheMaxAgeSeconds(env = process.env) {
  const raw = env[DOCS_LIBRARIAN_CACHE_MAX_AGE_ENV]?.trim();
  if (raw !== void 0 && /^\d+$/.test(raw)) {
    const seconds = Number(raw);
    if (Number.isSafeInteger(seconds) && seconds > 0) {
      return seconds;
    }
  }
  return DOCS_LIBRARIAN_CACHE_MAX_AGE_DEFAULT_S;
}
const describeError = (error) => error instanceof Error ? error.message : String(error);
async function lstatOrNull(target) {
  try {
    return await lstat(target);
  } catch (error) {
    if (error.code !== "ENOENT") {
      logger.warn(`cache sweep: cannot inspect ${target} (${describeError(error)})`);
    }
    return null;
  }
}
async function sweepTree(dir, cutoffMs, result) {
  let names;
  try {
    names = await readdir(dir);
  } catch (error) {
    logger.warn(`cache sweep: cannot list ${dir} (${describeError(error)})`);
    return false;
  }
  let left = names.length;
  for (const name of names) {
    const target = path.join(dir, name);
    try {
      const info = await lstat(target);
      if (info.isDirectory()) {
        if (await sweepTree(target, cutoffMs, result)) {
          await rmdir(target);
          result.dirsRemoved++;
          left--;
        }
      } else if (info.isFile() && info.mtimeMs < cutoffMs) {
        await unlink(target);
        result.filesRemoved++;
        left--;
      }
    } catch (error) {
      logger.warn(`cache sweep: cannot sweep ${target} (${describeError(error)})`);
    }
  }
  return left === 0;
}
async function hasFreshEntry(dir, cutoffMs) {
  for (const name of await readdir(dir)) {
    const target = path.join(dir, name);
    const info = await lstat(target);
    if (info.mtimeMs >= cutoffMs || info.isDirectory() && await hasFreshEntry(target, cutoffMs)) {
      return true;
    }
  }
  return false;
}
async function sweepWwdc(dir, cutoffMs, result) {
  let names;
  try {
    names = await readdir(dir);
  } catch (error) {
    logger.warn(`cache sweep: cannot list ${dir} (${describeError(error)})`);
    return;
  }
  for (const name of names) {
    const target = path.join(dir, name);
    try {
      const info = await lstat(target);
      if (info.isDirectory()) {
        if (info.mtimeMs >= cutoffMs) {
          continue;
        }
        const marker = await lstatOrNull(path.join(target, WWDC_DATA.MARKER_FILE));
        if (marker !== null && marker.mtimeMs >= cutoffMs || await hasFreshEntry(target, cutoffMs)) {
          continue;
        }
        await rm(target, { recursive: true, force: true });
        result.wwdcVersionsRemoved++;
      } else if (info.isFile() && info.mtimeMs < cutoffMs) {
        await unlink(target);
        result.filesRemoved++;
      }
    } catch (error) {
      logger.warn(`cache sweep: cannot sweep ${target} (${describeError(error)})`);
    }
  }
  try {
    if ((await readdir(dir)).length === 0) {
      await rmdir(dir);
      result.dirsRemoved++;
    }
  } catch (error) {
    logger.warn(`cache sweep: cannot remove ${dir} (${describeError(error)})`);
  }
}
async function sweepProjectReports(env, cutoffMs, result) {
  const project = env.CLAUDE_PROJECT_DIR;
  if (project === void 0 || project === "" || !path.isAbsolute(project)) {
    return;
  }
  const dir = path.join(project, "reports_dev", CC_DOCS_REPORTS_SUBDIR);
  const info = await lstatOrNull(dir);
  if (info === null || !info.isDirectory()) {
    return;
  }
  for (const name of await readdir(dir)) {
    if (!REPORT_NAME.test(name)) {
      continue;
    }
    const target = path.join(dir, name);
    try {
      const file = await lstat(target);
      if (file.isFile() && file.mtimeMs < cutoffMs) {
        await unlink(target);
        result.reportsRemoved++;
      }
    } catch (error) {
      logger.warn(`cache sweep: cannot sweep ${target} (${describeError(error)})`);
    }
  }
}
async function sweepExpiredCache(options = {}) {
  const env = options.env ?? process.env;
  const maxAgeSeconds = resolveCacheMaxAgeSeconds(env);
  const result = { maxAgeSeconds, filesRemoved: 0, dirsRemoved: 0, wwdcVersionsRemoved: 0, reportsRemoved: 0 };
  const cutoffMs = (options.now ?? Date.now()) - maxAgeSeconds * 1e3;
  let root = null;
  try {
    root = resolveCacheRoot(env);
  } catch (error) {
    logger.warn(`cache sweep skipped: ${describeError(error)}`);
  }
  if (root !== null) {
    try {
      await ensureCacheRootIgnored(root);
    } catch (error) {
      logger.warn(`cache sweep: cannot prepare ${root} (${describeError(error)})`);
    }
    for (const name of SWEPT_SUBFOLDERS) {
      const dir = path.join(root, name);
      try {
        const info = await lstatOrNull(dir);
        if (info !== null && info.isDirectory() && await sweepTree(dir, cutoffMs, result)) {
          await rmdir(dir);
          result.dirsRemoved++;
        }
      } catch (error) {
        logger.warn(`cache sweep: cannot sweep ${dir} (${describeError(error)})`);
      }
    }
    const wwdcDir = path.join(root, WWDC_DATA_CACHE_DIR_NAME);
    const wwdcInfo = await lstatOrNull(wwdcDir);
    if (wwdcInfo !== null && wwdcInfo.isDirectory()) {
      await sweepWwdc(wwdcDir, cutoffMs, result);
    }
  }
  try {
    await sweepProjectReports(env, cutoffMs, result);
  } catch (error) {
    logger.warn(`cache sweep: cannot sweep the project reports (${describeError(error)})`);
  }
  return result;
}
export {
  resolveCacheMaxAgeSeconds,
  sweepExpiredCache
};
