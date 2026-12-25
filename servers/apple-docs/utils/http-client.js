import { REQUEST_CONFIG, ERROR_MESSAGES, PROCESSING_LIMITS, SAFARI_USER_AGENTS, HTTP_BODY_MAX_BYTES } from "./constants.js";
import { AppError } from "../types/error.js";
import { readBoundedText } from "./bounded-body.js";
import { handleFetchError } from "./error-handler.js";
import { globalRateLimiter } from "./rate-limiter.js";
import { UserAgentPool } from "./user-agent-pool.js";
import { HttpHeadersGenerator } from "./http-headers-generator.js";
let userAgentPool = null;
let headersGenerator = null;
function initializeUserAgentPool() {
  if (userAgentPool) {
    return userAgentPool;
  }
  try {
    userAgentPool = new UserAgentPool([...SAFARI_USER_AGENTS], {
      strategy: "random",
      disableDuration: 5 * 60 * 1e3,
      // 5 minutes
      failureThreshold: 3,
      minSuccessRate: 0.5
    });
    return userAgentPool;
  } catch (error) {
    console.warn("UserAgentPool initialization failed, falling back to static User-Agent:", error);
    return null;
  }
}
function initializeHeadersGenerator() {
  if (headersGenerator) {
    return headersGenerator;
  }
  try {
    const config = {
      enableSecFetch: process.env.DISABLE_SEC_FETCH !== "true",
      enableDNT: process.env.DISABLE_DNT !== "true",
      languageRotation: process.env.DISABLE_LANGUAGE_ROTATION !== "true",
      simpleMode: process.env.SIMPLE_HEADERS_MODE === "true",
      defaultAcceptLanguage: process.env.DEFAULT_ACCEPT_LANGUAGE || "en-US,en;q=0.9"
    };
    headersGenerator = HttpHeadersGenerator.getInstance(config);
    return headersGenerator;
  } catch (error) {
    console.warn("HttpHeadersGenerator initialization failed, falling back to basic headers:", error);
    return null;
  }
}
function createFetchSignal(timeout, createAbortError, signal) {
  const controller = new AbortController();
  const timer = setTimeout(() => {
    const error = new Error(`Request timed out after ${timeout}ms`);
    error.name = "TimeoutError";
    controller.abort(error);
  }, timeout);
  const onAbort = () => controller.abort(signal?.reason ?? createAbortError());
  if (signal?.aborted) {
    onAbort();
  } else {
    signal?.addEventListener("abort", onAbort, { once: true });
  }
  const cleanup = () => {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onAbort);
  };
  return { signal: controller.signal, cleanup };
}
class HttpClient {
  requestQueue = [];
  activeRequests = 0;
  maxConcurrentRequests = REQUEST_CONFIG.MAX_CONCURRENT_REQUESTS;
  // Performance monitoring
  stats = {
    totalRequests: 0,
    successfulRequests: 0,
    failedRequests: 0,
    totalResponseTime: 0,
    averageResponseTime: 0,
    successRate: 0,
    requestsByStatus: {},
    requestsByDomain: {}
  };
  /**
   * Execute request with concurrency control
   */
  async executeWithQueue(requestFn, signal) {
    return new Promise((resolve, reject) => {
      const execute = async () => {
        if (signal?.aborted) {
          reject(this.createAbortError());
          const next = this.activeRequests < this.maxConcurrentRequests ? this.requestQueue.shift() : void 0;
          if (next) {
            void next();
          }
          return;
        }
        if (this.activeRequests >= this.maxConcurrentRequests) {
          this.requestQueue.push(execute);
          return;
        }
        this.activeRequests++;
        try {
          const result = await requestFn();
          resolve(result);
        } catch (error) {
          reject(error instanceof Error ? error : new Error(String(error)));
        } finally {
          this.activeRequests--;
          const nextRequest = this.requestQueue.shift();
          if (nextRequest) {
            void nextRequest();
          }
        }
      };
      void execute();
    });
  }
  /**
   * Make a GET request with timeout, retry logic, and browser-compatible headers
   * Uses rotating User-Agent and matching headers for better request distribution
   */
  async get(url, options = {}) {
    const {
      timeout = REQUEST_CONFIG.TIMEOUT,
      retries = REQUEST_CONFIG.MAX_RETRIES,
      retryDelay = REQUEST_CONFIG.RETRY_DELAY,
      redirect,
      allowManualRedirect = false,
      headers = {},
      signal
    } = options;
    return this.executeWithQueue(async () => {
      if (!globalRateLimiter.canMakeRequest()) {
        throw new Error("Rate limit exceeded. Please try again later.");
      }
      const requestHeaders = await this.generateRequestHeaders(headers, "application/json");
      const fetchSignalHolder = createFetchSignal(timeout, () => this.createAbortError(), signal);
      return this.fetchWithRetry(url, {
        method: "GET",
        headers: requestHeaders,
        redirect,
        signal: fetchSignalHolder.signal
      }, retries, retryDelay, allowManualRedirect, signal).finally(() => fetchSignalHolder.cleanup());
    }, signal);
  }
  /**
   * Get text response with error handling
   */
  async getText(url, options = {}) {
    try {
      return this.getBoundedBody(
        url,
        options,
        "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        (text) => text,
        (response) => response.text()
      );
    } catch (error) {
      const appError = handleFetchError(error, url);
      throw appError;
    }
  }
  /**
   * Shared GET + body read for getText() and getJson(): queue, rate limit, headers, retry, then the body
   * read through readBoundedText with HTTP_BODY_MAX_BYTES.
   * WHY (TRDD-7L1FXKQU): the request timeout used to be cleared as soon as headers arrived (get()'s .finally), and
   * response.text()/json() then buffered the body with no timer and no size cap, so a stalled or oversized body hung
   * the call or grew memory unbounded. Here the fetch signal/timer is cleaned up only AFTER the body is consumed, so
   * a timeout (or the caller's signal) aborts the in-flight body read, and the cap refuses an oversized body.
   * `decodeUnstreamed` handles a Response with no body stream (empty body, or a test double); it keeps the old
   * response.text()/json() behaviour for that case only.
   */
  async getBoundedBody(url, options, accept, decode, decodeUnstreamed) {
    const {
      timeout = REQUEST_CONFIG.TIMEOUT,
      retries = REQUEST_CONFIG.MAX_RETRIES,
      retryDelay = REQUEST_CONFIG.RETRY_DELAY,
      redirect,
      allowManualRedirect = false,
      headers = {},
      signal
    } = options;
    return this.executeWithQueue(async () => {
      if (!globalRateLimiter.canMakeRequest()) {
        throw new Error("Rate limit exceeded. Please try again later.");
      }
      const requestHeaders = await this.generateRequestHeaders(headers, accept);
      const fetchSignalHolder = createFetchSignal(timeout, () => this.createAbortError(), signal);
      try {
        const response = await this.fetchWithRetry(url, {
          method: "GET",
          headers: requestHeaders,
          redirect,
          signal: fetchSignalHolder.signal
        }, retries, retryDelay, allowManualRedirect, signal);
        if (!response.body) {
          return await decodeUnstreamed(response);
        }
        const text = await readBoundedText(
          response.body,
          HTTP_BODY_MAX_BYTES,
          `Response body from ${url} exceeds the ${HTTP_BODY_MAX_BYTES} byte limit.`
        );
        return decode(text);
      } finally {
        fetchSignalHolder.cleanup();
      }
    }, signal);
  }
  /**
   * Make a POST request (string body) with the same queue, rate limit, timeout,
   * retry/backoff and User-Agent rotation as get(). Returns the raw Response so the
   * caller can stream the body. The timeout covers the whole retry sequence but its timer
   * is cleared once headers arrive, so a caller that streams the body must pass its own
   * `signal` to bound the body read too. Retrying is only safe for idempotent POSTs
   * (e.g. read-only search queries).
   */
  async post(url, body, options = {}) {
    const {
      timeout = REQUEST_CONFIG.TIMEOUT,
      retries = REQUEST_CONFIG.MAX_RETRIES,
      retryDelay = REQUEST_CONFIG.RETRY_DELAY,
      headers = {},
      signal
    } = options;
    return this.executeWithQueue(async () => {
      if (!globalRateLimiter.canMakeRequest()) {
        throw new Error("Rate limit exceeded. Please try again later.");
      }
      const requestHeaders = await this.generateRequestHeaders(headers, "application/json");
      const fetchSignalHolder = createFetchSignal(timeout, () => this.createAbortError(), signal);
      return this.fetchWithRetry(url, {
        method: "POST",
        headers: requestHeaders,
        body,
        signal: fetchSignalHolder.signal
      }, retries, retryDelay, false, signal).finally(() => fetchSignalHolder.cleanup());
    }, signal);
  }
  /**
   * Fetch with retry logic, performance monitoring, and User-Agent rotation
   * Each retry attempt uses a fresh User-Agent from the pool
   */
  async fetchWithRetry(url, options, retries, retryDelay, allowManualRedirect, cancelSignal) {
    const startTime = Date.now();
    const domain = new URL(url).hostname;
    let lastError = null;
    let currentUserAgent = null;
    this.stats.requestsByDomain[domain] = (this.stats.requestsByDomain[domain] || 0) + 1;
    this.stats.totalRequests++;
    const pool = initializeUserAgentPool();
    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        currentUserAgent = options.headers?.["User-Agent"] || null;
        const response = await fetch(url, options);
        const responseTime2 = Date.now() - startTime;
        if (response) {
          this.updateStats(response.status, responseTime2, true);
        }
        const isAllowedManualRedirect = allowManualRedirect && response.status >= 300 && response.status < 400;
        if (pool && currentUserAgent) {
          if (response?.ok || isAllowedManualRedirect) {
            await pool.markSuccess(currentUserAgent);
          } else {
            await pool.markFailure(currentUserAgent, response?.status);
          }
        }
        if (isAllowedManualRedirect) {
          return response;
        }
        if (!response?.ok) {
          if (response && response.status === 404) {
            throw new Error(`${ERROR_MESSAGES.NOT_FOUND} (${response.status})`);
          }
          if (response && response.status >= 500 && attempt < retries) {
            throw new Error(`Server error: ${response.status}`);
          }
          const status = response ? response.status : "unknown";
          const statusText = response ? response.statusText : "No response";
          throw new Error(`HTTP ${status}: ${statusText}`);
        }
        return response;
      } catch (error) {
        lastError = error instanceof Error ? error : new Error(String(error));
        if (pool && currentUserAgent) {
          const statusMatch = lastError.message.match(/HTTP (\d+):/);
          const statusCode = statusMatch ? parseInt(statusMatch[1], 10) : void 0;
          await pool.markFailure(currentUserAgent, statusCode);
        }
        if (error instanceof Error) {
          if (error.name === "AbortError") {
            throw new Error(ERROR_MESSAGES.TIMEOUT, { cause: error });
          }
          if (error.message.includes("404")) {
            throw error;
          }
        }
        if (attempt < retries) {
          await this.delay(retryDelay * Math.pow(2, attempt), cancelSignal);
        }
      }
    }
    const responseTime = Date.now() - startTime;
    this.updateStats(0, responseTime, false);
    throw lastError ?? new Error("Request failed after retries");
  }
  /**
   * Update performance statistics
   */
  updateStats(statusCode, responseTime, success) {
    if (success) {
      this.stats.successfulRequests++;
    } else {
      this.stats.failedRequests++;
    }
    this.stats.totalResponseTime += responseTime;
    this.stats.averageResponseTime = this.stats.totalResponseTime / this.stats.totalRequests;
    this.stats.successRate = this.stats.successfulRequests / this.stats.totalRequests * 100;
    if (statusCode > 0) {
      this.stats.requestsByStatus[statusCode] = (this.stats.requestsByStatus[statusCode] || 0) + 1;
    }
  }
  /**
   * Generate request headers with User-Agent rotation and browser compatibility
   */
  async generateRequestHeaders(customHeaders = {}, acceptOverride) {
    let requestHeaders;
    try {
      const pool = initializeUserAgentPool();
      const generator = initializeHeadersGenerator();
      if (pool && generator) {
        const userAgent = await pool.getNextUserAgent();
        const generatedHeaders = generator.generateHeaders(userAgent);
        requestHeaders = { ...generatedHeaders };
      } else {
        requestHeaders = {
          "User-Agent": REQUEST_CONFIG.DEFAULT_SAFARI_USER_AGENT || REQUEST_CONFIG.USER_AGENT,
          "Accept": acceptOverride || "application/json",
          "Accept-Encoding": "gzip, deflate, br",
          "Accept-Language": "en-US,en;q=0.9",
          "DNT": "1"
        };
      }
    } catch (error) {
      console.warn("Failed to generate enhanced headers, falling back to basic:", error);
      requestHeaders = {
        "User-Agent": REQUEST_CONFIG.DEFAULT_SAFARI_USER_AGENT || REQUEST_CONFIG.USER_AGENT,
        "Accept": acceptOverride || "application/json",
        "Accept-Encoding": "gzip, deflate",
        "Accept-Language": "en-US,en;q=0.9"
      };
    }
    if (acceptOverride) {
      requestHeaders["Accept"] = acceptOverride;
    }
    return { ...requestHeaders, ...customHeaders };
  }
  /**
   * Delay utility. When `signal` aborts (background warm-up cancelled on client
   * disconnect), the pending timer is cleared and the promise rejects immediately
   * instead of holding the event loop open until `ms` elapses — this is the half of
   * the abort plumbing that actually shortens the retry backoff sleep, not just the
   * in-flight fetch.
   */
  delay(ms, signal) {
    if (signal?.aborted) {
      return Promise.reject(this.createAbortError());
    }
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        resolve();
      }, ms);
      signal?.addEventListener("abort", () => {
        clearTimeout(timer);
        reject(this.createAbortError());
      }, { once: true });
    });
  }
  createAbortError() {
    const error = new Error("Request aborted");
    error.name = "AbortError";
    return error;
  }
  /**
   * Get JSON response with error handling
   */
  async getJson(url, options = {}) {
    try {
      return await this.getBoundedBody(
        url,
        options,
        "application/json",
        (text) => JSON.parse(text),
        async (response) => await response.json()
      );
    } catch (error) {
      if (error instanceof AppError) {
        throw error;
      }
      const appError = handleFetchError(error, url);
      throw appError;
    }
  }
  /**
   * Get current queue status
   */
  getStatus() {
    return {
      activeRequests: this.activeRequests,
      queuedRequests: this.requestQueue.length,
      maxConcurrent: this.maxConcurrentRequests
    };
  }
  /**
   * Get performance statistics
   */
  getPerformanceStats() {
    return { ...this.stats };
  }
  /**
   * Get User-Agent pool statistics
   */
  getUserAgentPoolStats() {
    const pool = initializeUserAgentPool();
    if (!pool) {
      return {
        enabled: false,
        reason: "User-Agent pool initialization failed",
        fallbackAgent: REQUEST_CONFIG.USER_AGENT
      };
    }
    return {
      enabled: true,
      poolStats: pool.getStats(),
      agentStats: pool.getAgentStats()
    };
  }
  /**
   * Reset performance statistics
   */
  resetStats() {
    this.stats = {
      totalRequests: 0,
      successfulRequests: 0,
      failedRequests: 0,
      totalResponseTime: 0,
      averageResponseTime: 0,
      successRate: 0,
      requestsByStatus: {},
      requestsByDomain: {}
    };
  }
  /**
   * Get formatted performance report
   */
  getPerformanceReport() {
    const stats = this.getPerformanceStats();
    let report = "# HTTP Client Performance Report\n\n";
    report += "## Overall Statistics\n\n";
    report += `- **Total Requests:** ${stats.totalRequests}
`;
    report += `- **Successful Requests:** ${stats.successfulRequests}
`;
    report += `- **Failed Requests:** ${stats.failedRequests}
`;
    report += `- **Success Rate:** ${stats.successRate.toFixed(2)}%
`;
    report += `- **Average Response Time:** ${stats.averageResponseTime.toFixed(0)}ms

`;
    if (Object.keys(stats.requestsByStatus).length > 0) {
      report += "## Response Status Codes\n\n";
      Object.entries(stats.requestsByStatus).sort(([a], [b]) => parseInt(a) - parseInt(b)).forEach(([status, count]) => {
        const percentage = (count / stats.totalRequests * 100).toFixed(1);
        report += `- **${status}:** ${count} requests (${percentage}%)
`;
      });
      report += "\n";
    }
    if (Object.keys(stats.requestsByDomain).length > 0) {
      report += "## Requests by Domain\n\n";
      Object.entries(stats.requestsByDomain).sort(([, a], [, b]) => b - a).forEach(([domain, count]) => {
        const percentage = (count / stats.totalRequests * 100).toFixed(1);
        report += `- **${domain}:** ${count} requests (${percentage}%)
`;
      });
      report += "\n";
    }
    const uaPoolStats = this.getUserAgentPoolStats();
    report += "## User-Agent Pool Status\n\n";
    if (uaPoolStats.enabled) {
      const poolStats = uaPoolStats.poolStats;
      const agentStats = uaPoolStats.agentStats;
      report += `\u2705 **Pool Active** - ${poolStats.enabled}/${poolStats.total} agents enabled
`;
      report += `- **Total Requests:** ${poolStats.totalRequests}
`;
      report += `- **Success Rate:** ${poolStats.successRate.toFixed(2)}%
`;
      report += `- **Health Score:** ${poolStats.healthScore}/100
`;
      report += `- **Strategy:** ${poolStats.strategy}

`;
      const topAgents = agentStats.filter((agent) => agent.totalRequests > 0).sort((a, b) => b.successRate - a.successRate).slice(0, 3);
      if (topAgents.length > 0) {
        report += "### Top Performing User-Agents\n\n";
        topAgents.forEach((agent, index) => {
          const shortAgent = agent.value.split(" ").slice(0, 4).join(" ") + "...";
          report += `${index + 1}. ${shortAgent} - ${agent.successRate.toFixed(1)}% (${agent.totalRequests} requests)
`;
        });
        report += "\n";
      }
    } else {
      report += `\u274C **Pool Disabled** - ${uaPoolStats.reason}
`;
      report += `- **Fallback Agent:** ${uaPoolStats.fallbackAgent}

`;
    }
    report += "## Performance Insights\n\n";
    if (stats.successRate >= 95) {
      report += "\u2705 **Excellent reliability** - Success rate above 95%\n";
    } else if (stats.successRate >= 90) {
      report += "\u26A0\uFE0F **Good reliability** - Success rate above 90%\n";
    } else {
      report += "\u274C **Poor reliability** - Success rate below 90%\n";
    }
    if (stats.averageResponseTime < PROCESSING_LIMITS.RESPONSE_TIME_GOOD_THRESHOLD) {
      report += "\u2705 **Fast response times** - Average under 1 second\n";
    } else if (stats.averageResponseTime < PROCESSING_LIMITS.RESPONSE_TIME_MODERATE_THRESHOLD) {
      report += "\u26A0\uFE0F **Moderate response times** - Average under 3 seconds\n";
    } else {
      report += "\u274C **Slow response times** - Average over 3 seconds\n";
    }
    report += `
*Report generated at ${(/* @__PURE__ */ new Date()).toISOString()}*`;
    return report;
  }
}
const httpClient = new HttpClient();
export {
  httpClient
};
