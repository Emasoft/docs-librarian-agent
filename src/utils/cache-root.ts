/**
 * The one folder every cache of this server lives under (WWDC data, Claude Code docs caches, Apple Design downloads,
 * default-location search reports).
 *
 * WHY a single root outside ~/.claude (user order 2026-12-03): the plugin data folder would bloat ~/.claude, and one external
 * folder is easy to clean up (delete it). The name carries no "apple" because the caches serve every document source.
 * WHY under ~/.cache (user correction 2026-12-03): the folder belongs under the .cache folder of the home, not directly in the home.
 * It never reads CLAUDE_PLUGIN_DATA, XDG_CACHE_HOME or a platform cache folder: the default is the same on every platform.
 */

import { mkdir, open } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { AppError, ErrorType } from '../types/error.js';
import { CACHE_ROOT_GITIGNORE_FILE, DOCS_LIBRARIAN_CACHE_DIR_ENV, DOCS_LIBRARIAN_CACHE_DIR_NAME } from './constants.js';

/** DOCS_LIBRARIAN_CACHE_DIR when set (absolute, an empty value counts as unset), else ~/.cache/docs-librarian-cache. Creates nothing. */
export function resolveCacheRoot(env: NodeJS.ProcessEnv = process.env): string {
  const configured = env[DOCS_LIBRARIAN_CACHE_DIR_ENV];
  if (configured !== undefined && configured !== '') {
    if (!path.isAbsolute(configured)) {
      throw new AppError({
        type: ErrorType.INVALID_INPUT,
        message: `${DOCS_LIBRARIAN_CACHE_DIR_ENV} must be an absolute path, got ${JSON.stringify(configured)}.`,
        suggestions: [`Set ${DOCS_LIBRARIAN_CACHE_DIR_ENV} to an absolute directory, or unset it to use ~/.cache/${DOCS_LIBRARIAN_CACHE_DIR_NAME}.`],
      });
    }
    return configured;
  }
  return path.join(os.homedir(), '.cache', DOCS_LIBRARIAN_CACHE_DIR_NAME);
}

/**
 * Create the cache root if missing and make it ignore itself: <root>/.gitignore holding `*` unless one already exists (never
 * modified). WHY (TRDD-3RYA5WEJ, owner rule 2026-12-12: downloaded data must "not be tracked or scanned"): DOCS_LIBRARIAN_CACHE_DIR
 * may point inside a repository, and git and most scanners skip what a .gitignore covers. Exclusive create (wx), so a concurrent
 * command or a user-edited file is never overwritten. Called by the age sweep at the start of every command, so the root exists
 * with its .gitignore before any command writes into it. Throws on a file-system failure; the caller decides.
 */
export async function ensureCacheRootIgnored(root: string): Promise<void> {
  await mkdir(root, { recursive: true });
  let handle;
  try {
    handle = await open(path.join(root, CACHE_ROOT_GITIGNORE_FILE), 'wx');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') {
      return;
    }
    throw error;
  }
  try {
    await handle.writeFile('*\n', 'utf8');
  } finally {
    await handle.close();
  }
}
