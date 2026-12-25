import { mkdir, open } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { AppError, ErrorType } from "../types/error.js";
import { CACHE_ROOT_GITIGNORE_FILE, DOCS_LIBRARIAN_CACHE_DIR_ENV, DOCS_LIBRARIAN_CACHE_DIR_NAME } from "./constants.js";
function resolveCacheRoot(env = process.env) {
  const configured = env[DOCS_LIBRARIAN_CACHE_DIR_ENV];
  if (configured !== void 0 && configured !== "") {
    if (!path.isAbsolute(configured)) {
      throw new AppError({
        type: ErrorType.INVALID_INPUT,
        message: `${DOCS_LIBRARIAN_CACHE_DIR_ENV} must be an absolute path, got ${JSON.stringify(configured)}.`,
        suggestions: [`Set ${DOCS_LIBRARIAN_CACHE_DIR_ENV} to an absolute directory, or unset it to use ~/.cache/${DOCS_LIBRARIAN_CACHE_DIR_NAME}.`]
      });
    }
    return configured;
  }
  return path.join(os.homedir(), ".cache", DOCS_LIBRARIAN_CACHE_DIR_NAME);
}
async function ensureCacheRootIgnored(root) {
  await mkdir(root, { recursive: true });
  let handle;
  try {
    handle = await open(path.join(root, CACHE_ROOT_GITIGNORE_FILE), "wx");
  } catch (error) {
    if (error.code === "EEXIST") {
      return;
    }
    throw error;
  }
  try {
    await handle.writeFile("*\n", "utf8");
  } finally {
    await handle.close();
  }
}
export {
  ensureCacheRootIgnored,
  resolveCacheRoot
};
