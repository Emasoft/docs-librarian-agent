/**
 * Cache warming strategies for improved performance
 */

import { handleListTechnologies } from '../tools/list-technologies.js';
import { handleGetDocumentationUpdates } from '../tools/get-documentation-updates.js';
import { handleGetTechnologyOverviews } from '../tools/get-technology-overviews.js';
import { apiCache, technologiesCache, updatesCache, technologyOverviewsCache } from './cache.js';
import { logger } from './logger.js';

// Tracks the AbortController for whichever warmUpCaches() run is currently in flight, so
// abortWarmUp() can cancel it. A fresh controller per run (not a single module-level one)
// because AbortController is single-use: reusing one across the periodic 30-minute refresh
// (schedulePeriodicCacheRefresh) would leave every later run pre-aborted after the first cancel.
let currentWarmUpController: AbortController | null = null;

/**
 * Cancel whichever warmUpCaches() run is currently in flight. Called on client disconnect
 * (stdin 'end' in src/index.ts) so background cache warming — and, critically, the retry
 * backoff sleeps inside httpClient — stop holding the event loop open waiting on a network
 * that may be unreachable (offline/sandboxed), instead of running to completion or hitting
 * the stdin-EOF forced-exit backstop. A no-op if no run is in flight.
 */
export function abortWarmUp(): void {
  currentWarmUpController?.abort();
}

/**
 * True when `error` is the result of an aborted fetch/AbortController (the DOMException/Error
 * thrown by fetch, AbortSignal.throwIfAborted, etc.), regardless of the message text.
 */
/**
 * Warm up frequently accessed caches
 */
export async function warmUpCaches(): Promise<void> {
  logger.info('Starting cache warm-up...');

  const controller = new AbortController();
  currentWarmUpController = controller;
  const { signal } = controller;

  const warmUpTasks = [
    warmUpTechnologiesCache(signal),
    warmUpUpdatesCache(signal),
    warmUpOverviewsCache(signal),
  ];

  await Promise.allSettled(warmUpTasks);
  logger.info('Cache warm-up completed');
}

/**
 * Warm up technologies list cache
 */
async function warmUpTechnologiesCache(signal: AbortSignal): Promise<void> {
  try {
    logger.info('Warming up technologies cache...');

    // TRDD-ENI8BEI9: ONE call. The technologies list is a single URL (APPLE_URLS.TECHNOLOGIES_JSON)
    // and the handler re-downloads it on every cache-key miss; the old extra calls for four
    // categories each fetched the same URL again (5 downloads of one file per warm-up).
    await handleListTechnologies(undefined, undefined, true, undefined, signal);

    const stats = technologiesCache.getStats();
    logger.info(`Technologies cache warmed up: ${stats.size} entries`);
  } catch (error) {
    // Classify by OUR OWN controller's signal.aborted, not by error name: a per-request
    // AbortSignal.timeout() inside httpClient also throws an abort-shaped TimeoutError, and
    // that is a real failure that must still be logged. signal.aborted is only true when
    // abortWarmUp() ran (client disconnect via stdin 'end') — expected shutdown, not a failure.
    if (signal.aborted) {
      logger.debug('Technologies cache warm-up aborted: client disconnected');
      return;
    }
    logger.error('Failed to warm up technologies cache:', error);
  }
}

/**
 * Warm up documentation updates cache
 */
async function warmUpUpdatesCache(signal: AbortSignal): Promise<void> {
  try {
    logger.info('Warming up updates cache...');

    // TRDD-ENI8BEI9: ONE call. The updates data is two URLs (UPDATES_JSON + UPDATES_INDEX_JSON)
    // that the handler downloads on every cache-key miss; the old extra WWDC 2026 and 2025 calls
    // re-downloaded both files each (6 downloads of 2 files per warm-up).
    await handleGetDocumentationUpdates('all', undefined, undefined, undefined, true, 50, signal);

    const stats = updatesCache.getStats();
    logger.info(`Updates cache warmed up: ${stats.size} entries`);
  } catch (error) {
    // See warmUpTechnologiesCache: classify by signal.aborted, not error name.
    if (signal.aborted) {
      logger.debug('Updates cache warm-up aborted: client disconnected');
      return;
    }
    logger.error('Failed to warm up updates cache:', error);
  }
}

/**
 * Warm up technology overviews cache
 */
async function warmUpOverviewsCache(signal: AbortSignal): Promise<void> {
  try {
    logger.info('Warming up technology overviews cache...');

    // TRDD-ENI8BEI9: ONE call. The overviews data is two URLs (TECHNOLOGY_OVERVIEWS_JSON +
    // TECHNOLOGY_OVERVIEWS_INDEX_JSON) that the handler downloads on every cache-key miss; the
    // old loop over five categories re-downloaded both files for each (10 downloads of 2 files).
    await handleGetTechnologyOverviews(undefined, 'all', undefined, true, undefined, signal);

    const stats = technologyOverviewsCache.getStats();
    logger.info(`Technology overviews cache warmed up: ${stats.size} entries`);
  } catch (error) {
    // See warmUpTechnologiesCache: classify by signal.aborted, not error name.
    if (signal.aborted) {
      logger.debug('Technology overviews cache warm-up aborted: client disconnected');
      return;
    }
    logger.error('Failed to warm up overviews cache:', error);
  }
}

/**
 * Get cache warm-up status
 */
export function getCacheWarmUpStatus(): {
  technologiesCacheSize: number;
  updatesCacheSize: number;
  overviewsCacheSize: number;
  apiCacheSize: number;
  totalCacheEntries: number;
  } {
  const techStats = technologiesCache.getStats();
  const updatesStats = updatesCache.getStats();
  const overviewsStats = technologyOverviewsCache.getStats();
  const apiStats = apiCache.getStats();

  return {
    technologiesCacheSize: techStats.size,
    updatesCacheSize: updatesStats.size,
    overviewsCacheSize: overviewsStats.size,
    apiCacheSize: apiStats.size,
    totalCacheEntries: techStats.size + updatesStats.size + overviewsStats.size + apiStats.size,
  };
}

/**
 * Schedule periodic cache refresh
 */
export function schedulePeriodicCacheRefresh(intervalMs: number = 30 * 60 * 1000): void {
  logger.info(`Scheduling cache refresh every ${intervalMs / 1000 / 60} minutes`);

  // unref() so this timer never keeps the stdio server alive after the client closes stdin.
  setInterval(() => {
    logger.info('Running periodic cache refresh...');
    void warmUpCaches();
  }, intervalMs).unref();
}