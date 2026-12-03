/**
 * Resolves where the WWDC data lives. The data is NOT shipped with the plugin:
 * it is downloaded once, on first use of a WWDC tool (see wwdc-data-source.ts).
 */

import path from 'path';
import { resolveCacheRoot } from './cache-root.js';
import { WWDC_DATA, WWDC_DATA_CACHE_DIR_NAME } from './constants.js';

/**
 * Get the WWDC data directory path.
 * Order: APPLE_DOCS_MCP_WWDC_DATA_DIR (a local extracted copy, never downloaded into),
 * else <cache root>/wwdc-data/<version> (cache root: DOCS_LIBRARIAN_CACHE_DIR, else ~/.cache/docs-librarian-cache).
 */
export function getWWDCDataDirectory(): string {
  const override = process.env[WWDC_DATA.DIR_ENV];
  if (override) {
    return path.resolve(override);
  }
  return path.resolve(resolveCacheRoot(), WWDC_DATA_CACHE_DIR_NAME, WWDC_DATA.VERSION);
}
