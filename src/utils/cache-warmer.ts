/**
 * Cache sizes for the performance report and get_cache_stats.
 *
 * WHY no warm-up here any more (TRDD-OTFCMOYK): the plugin runs as one command per process, which exits right after its single
 * tool call, so a background warm-up or a periodic refresh would only download data that is thrown away when the process ends.
 * The warm-up, its abort and its 30-minute refresh timer were removed with the stdio server; only this status helper is live.
 */

import { apiCache, technologiesCache, updatesCache, technologyOverviewsCache } from './cache.js';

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