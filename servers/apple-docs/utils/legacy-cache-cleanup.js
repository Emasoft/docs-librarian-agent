import { lstat, mkdir, readdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { resolveCacheRoot } from "./cache-root.js";
import { LEGACY_CLEANUP_MARKER_FILE } from "./constants.js";
import { logger } from "./logger.js";
const LEGACY_DIR_NAME = "apple-docs-mcp";
const LEGACY_DESIGN_PREFIX = "apple-docs-mcp-design-";
const LEGACY_PLUGIN_DATA_PREFIX = "emasoft-apple-documentation-plugin-";
const LEGACY_WWDC_DIR_NAME = "wwdc-data";
const nonEmpty = (value) => value !== void 0 && value !== "";
async function lstatOrNull(target) {
  try {
    return await lstat(target);
  } catch (error) {
    if (error.code === "ENOENT" || error.code === "ENOTDIR") {
      return null;
    }
    throw error;
  }
}
async function entriesWithPrefix(dir, prefix) {
  try {
    return (await readdir(dir)).filter((name) => name.startsWith(prefix));
  } catch {
    return [];
  }
}
async function legacyCandidates(env, home) {
  const tmp = nonEmpty(env.TMPDIR) ? env.TMPDIR : os.tmpdir();
  const candidates = [path.join(home, "Library", "Caches", LEGACY_DIR_NAME), path.join(home, ".cache", LEGACY_DIR_NAME)];
  if (nonEmpty(env.XDG_CACHE_HOME)) {
    candidates.push(path.join(env.XDG_CACHE_HOME, LEGACY_DIR_NAME));
  }
  candidates.push(path.join(tmp, LEGACY_DIR_NAME));
  for (const name of await entriesWithPrefix(tmp, LEGACY_DESIGN_PREFIX)) {
    candidates.push(path.join(tmp, name));
  }
  if (nonEmpty(env.CLAUDE_PLUGIN_DATA)) {
    candidates.push(path.join(env.CLAUDE_PLUGIN_DATA, LEGACY_WWDC_DIR_NAME));
  }
  const pluginDataParent = path.join(home, ".claude", "plugins", "data");
  for (const name of await entriesWithPrefix(pluginDataParent, LEGACY_PLUGIN_DATA_PREFIX)) {
    candidates.push(path.join(pluginDataParent, name, LEGACY_WWDC_DIR_NAME));
  }
  return candidates;
}
function isInside(outer, inner) {
  const relative = path.relative(outer, inner);
  return relative === "" || !relative.startsWith("..") && !path.isAbsolute(relative);
}
async function cleanupLegacyCaches(env = process.env, home = os.homedir()) {
  const removed = [];
  try {
    const root = resolveCacheRoot(env);
    const marker = path.join(root, LEGACY_CLEANUP_MARKER_FILE);
    if (await lstatOrNull(marker) !== null) {
      return [];
    }
    let failed = false;
    for (const candidate of await legacyCandidates(env, home)) {
      try {
        if (isInside(candidate, root)) {
          continue;
        }
        const info = await lstatOrNull(candidate);
        if (info === null || info.isSymbolicLink()) {
          continue;
        }
        await rm(candidate, { recursive: true, force: true });
        removed.push(candidate);
      } catch (error) {
        failed = true;
        logger.warn(`Legacy cache cleanup could not remove ${candidate}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    if (failed) {
      logger.warn("Legacy cache cleanup did not finish: at least one legacy folder could not be removed, so it will retry on the next start.");
      return removed;
    }
    await mkdir(root, { recursive: true });
    await writeFile(marker, `${(/* @__PURE__ */ new Date()).toISOString()}
${removed.join("\n")}
`, "utf8");
  } catch (error) {
    logger.warn(`Legacy cache cleanup failed: ${error instanceof Error ? error.message : String(error)}`);
  }
  return removed;
}
export {
  cleanupLegacyCaches
};
