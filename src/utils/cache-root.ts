/**
 * The one folder every cache of this server lives under (WWDC data, Claude Code docs caches, Apple Design downloads,
 * default-location search reports).
 *
 * WHY a single root outside ~/.claude (user order 2026-12-03): the plugin data folder would bloat ~/.claude, and one external
 * folder is easy to clean up (delete it). The name carries no "apple" because the caches serve every document source.
 * WHY under ~/.cache (user correction 2026-12-03): the folder belongs under the .cache folder of the home, not directly in the home.
 * It never reads CLAUDE_PLUGIN_DATA, XDG_CACHE_HOME or a platform cache folder: the default is the same on every platform.
 */

import os from 'node:os';
import path from 'node:path';
import { AppError, ErrorType } from '../types/error.js';
import { DOCS_LIBRARIAN_CACHE_DIR_ENV, DOCS_LIBRARIAN_CACHE_DIR_NAME } from './constants.js';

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
