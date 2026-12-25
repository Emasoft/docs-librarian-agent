class MemoryCache {
  cache = /* @__PURE__ */ new Map();
  maxSize;
  defaultTTL;
  hits = 0;
  misses = 0;
  constructor(maxSize = 1e3, defaultTTL = 30 * 60 * 1e3) {
    this.maxSize = maxSize;
    this.defaultTTL = defaultTTL;
    setInterval(() => this.cleanup(), 5 * 60 * 1e3).unref();
  }
  /**
   * Get the current size of the cache
   */
  size() {
    return this.cache.size;
  }
  /**
   * Get all entries as array of [key, value] pairs
   */
  entries() {
    const result = [];
    const now = Date.now();
    for (const [key, entry] of this.cache.entries()) {
      if (now - entry.timestamp <= entry.ttl) {
        result.push([key, entry.data]);
      }
    }
    return result;
  }
  /**
   * Get value from cache
   */
  get(key) {
    const entry = this.cache.get(key);
    if (!entry) {
      this.misses++;
      return void 0;
    }
    if (Date.now() - entry.timestamp > entry.ttl) {
      this.cache.delete(key);
      this.misses++;
      return void 0;
    }
    this.hits++;
    return entry.data;
  }
  /**
   * Set value in cache
   */
  set(key, value, ttl) {
    if (this.cache.size >= this.maxSize) {
      const firstKey = this.cache.keys().next().value;
      if (firstKey) {
        this.cache.delete(firstKey);
      }
    }
    this.cache.set(key, {
      data: value,
      timestamp: Date.now(),
      ttl: ttl ?? this.defaultTTL
    });
  }
  /**
   * Check if key exists and is not expired
   */
  has(key) {
    return this.get(key) !== void 0;
  }
  /**
   * Delete entry from cache
   */
  delete(key) {
    return this.cache.delete(key);
  }
  /**
   * Clear all cache entries
   */
  clear() {
    this.cache.clear();
  }
  /**
   * Clean up expired entries
   */
  cleanup() {
    const now = Date.now();
    for (const [key, entry] of this.cache.entries()) {
      if (now - entry.timestamp > entry.ttl) {
        this.cache.delete(key);
      }
    }
  }
  /**
   * Get cache statistics
   */
  getStats() {
    const total = this.hits + this.misses;
    const hitRate = total > 0 ? (this.hits / total * 100).toFixed(2) + "%" : "0.00%";
    return {
      size: this.cache.size,
      maxSize: this.maxSize,
      hitRate,
      hits: this.hits,
      misses: this.misses
    };
  }
  /**
   * Get or set with async function
   */
  async getOrSet(key, fetchFn, ttl) {
    const cached2 = this.get(key);
    if (cached2 !== void 0) {
      return cached2;
    }
    const data = await fetchFn();
    this.set(key, data, ttl);
    return data;
  }
}
import { CACHE_SIZE, CACHE_TTL } from "./constants.js";
const apiCache = new MemoryCache(CACHE_SIZE.API_DOCS, CACHE_TTL.API_DOCS);
const searchCache = new MemoryCache(CACHE_SIZE.SEARCH_RESULTS, CACHE_TTL.SEARCH_RESULTS);
const indexCache = new MemoryCache(CACHE_SIZE.FRAMEWORK_INDEX, CACHE_TTL.FRAMEWORK_INDEX);
const technologiesCache = new MemoryCache(CACHE_SIZE.TECHNOLOGIES, CACHE_TTL.TECHNOLOGIES);
const updatesCache = new MemoryCache(CACHE_SIZE.UPDATES, CACHE_TTL.UPDATES);
const sampleCodeCache = new MemoryCache(CACHE_SIZE.SAMPLE_CODE, CACHE_TTL.SAMPLE_CODE);
const technologyOverviewsCache = new MemoryCache(
  CACHE_SIZE.TECHNOLOGY_OVERVIEWS,
  CACHE_TTL.TECHNOLOGY_OVERVIEWS
);
const designContentCache = new MemoryCache(
  CACHE_SIZE.DESIGN_CONTENT,
  CACHE_TTL.DESIGN_CONTENT
);
const designResourcesCache = new MemoryCache(
  CACHE_SIZE.DESIGN_RESOURCES,
  CACHE_TTL.DESIGN_RESOURCES
);
const wwdcDataCache = new MemoryCache(100, 30 * 60 * 1e3);
const jevScoreCache = new MemoryCache(CACHE_SIZE.JEV_SCORES, CACHE_TTL.JEV_SCORES);
function generateUrlCacheKey(url, params) {
  let key = url;
  if (params) {
    const sortedParams = Object.keys(params).sort().map((k) => `${k}=${JSON.stringify(params[k])}`).join("&");
    key += `?${sortedParams}`;
  }
  return key;
}
function generateEnhancedCacheKey(url, options) {
  return generateUrlCacheKey(url, options);
}
function cached(cache, keyGenerator, ttl) {
  return function(_target, _propertyName, descriptor) {
    const method = descriptor.value;
    descriptor.value = async function(...args) {
      const key = keyGenerator(...args);
      return cache.getOrSet(
        key,
        () => method.apply(this, args),
        ttl
      );
    };
  };
}
function withCache(cache, keyGenerator, ttl) {
  return function(_target, _propertyName, descriptor) {
    if (!descriptor) {
      throw new Error("withCache decorator requires a method descriptor");
    }
    const method = descriptor.value;
    if (!method) {
      throw new Error("withCache decorator can only be applied to methods");
    }
    const isAsync = method.constructor.name === "AsyncFunction";
    descriptor.value = function(...args) {
      const key = keyGenerator ? keyGenerator(...args) : JSON.stringify(args);
      const cached2 = cache.get(key);
      if (cached2 !== void 0) {
        return cached2;
      }
      const result = method.apply(this, args);
      if (isAsync || result instanceof Promise) {
        return Promise.resolve(result).then((data) => {
          cache.set(key, data, ttl);
          return data;
        }).catch((error) => {
          throw error;
        });
      } else {
        cache.set(key, result, ttl);
        return result;
      }
    };
    return descriptor;
  };
}
const cacheInstances = /* @__PURE__ */ new Map();
function getCacheInstance(name, maxSize, defaultTTL) {
  if (!cacheInstances.has(name)) {
    cacheInstances.set(name, new MemoryCache(maxSize, defaultTTL));
  }
  return cacheInstances.get(name);
}
export {
  MemoryCache,
  apiCache,
  cached,
  designContentCache,
  designResourcesCache,
  generateEnhancedCacheKey,
  generateUrlCacheKey,
  getCacheInstance,
  indexCache,
  jevScoreCache,
  sampleCodeCache,
  searchCache,
  technologiesCache,
  technologyOverviewsCache,
  updatesCache,
  withCache,
  wwdcDataCache
};
