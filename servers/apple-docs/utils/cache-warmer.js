import { apiCache, technologiesCache, updatesCache, technologyOverviewsCache } from "./cache.js";
function getCacheWarmUpStatus() {
  const techStats = technologiesCache.getStats();
  const updatesStats = updatesCache.getStats();
  const overviewsStats = technologyOverviewsCache.getStats();
  const apiStats = apiCache.getStats();
  return {
    technologiesCacheSize: techStats.size,
    updatesCacheSize: updatesStats.size,
    overviewsCacheSize: overviewsStats.size,
    apiCacheSize: apiStats.size,
    totalCacheEntries: techStats.size + updatesStats.size + overviewsStats.size + apiStats.size
  };
}
export {
  getCacheWarmUpStatus
};
