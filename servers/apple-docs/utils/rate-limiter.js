import { RATE_LIMIT } from "./constants.js";
class RateLimiter {
  requests = [];
  maxRequests;
  windowMs;
  constructor(maxRequests = RATE_LIMIT.MAX_REQUESTS_PER_MINUTE, windowMs = RATE_LIMIT.WINDOW_MS) {
    this.maxRequests = maxRequests;
    this.windowMs = windowMs;
  }
  /**
   * Check if a request can be made
   */
  canMakeRequest() {
    const now = Date.now();
    this.requests = this.requests.filter((time) => now - time < this.windowMs);
    if (this.requests.length >= this.maxRequests) {
      return false;
    }
    this.requests.push(now);
    return true;
  }
  /**
   * Get current usage statistics
   */
  getStats() {
    const now = Date.now();
    this.requests = this.requests.filter((time) => now - time < this.windowMs);
    return {
      currentRequests: this.requests.length,
      maxRequests: this.maxRequests,
      windowMs: this.windowMs,
      utilizationRate: (this.requests.length / this.maxRequests * 100).toFixed(2) + "%"
    };
  }
  /**
   * Reset the rate limiter
   */
  reset() {
    this.requests = [];
  }
}
const globalRateLimiter = new RateLimiter(RATE_LIMIT.MAX_REQUESTS_PER_MINUTE, RATE_LIMIT.WINDOW_MS);
export {
  RateLimiter,
  globalRateLimiter
};
