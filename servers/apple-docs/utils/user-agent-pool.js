import { parseUserAgent } from "./http-headers-generator.js";
const DEFAULT_CONFIG = {
  strategy: "random",
  disableDuration: 5 * 60 * 1e3,
  // 5 minutes
  failureThreshold: 3,
  minSuccessRate: 0.5
  // 50%
};
class UserAgentPool {
  agents = [];
  currentIndex = 0;
  config;
  mutex = new AsyncMutex();
  /**
   * Create a new User-Agent pool
   *
   * @param agents - Array of User-Agent strings to manage
   * @param config - Configuration options
   * @throws {Error} When agents array is empty or contains invalid values
   */
  constructor(agents, config = {}) {
    if (!agents || agents.length === 0) {
      throw new Error("User-Agent pool cannot be empty");
    }
    const validAgents = agents.filter(
      (agent) => typeof agent === "string" && agent.trim().length > 0
    );
    if (validAgents.length === 0) {
      throw new Error("No valid User-Agent strings provided");
    }
    this.config = { ...DEFAULT_CONFIG, ...config };
    this.agents = validAgents.map((value) => ({
      value: value.trim(),
      isEnabled: true,
      successCount: 0,
      failureCount: 0,
      consecutiveFailures: 0
    }));
    this.removeDuplicates();
    if (this.agents.length === 0) {
      throw new Error("No unique User-Agent strings after deduplication");
    }
    if (this.config.strategy === "random") {
      this.shuffleAgents();
    }
  }
  /**
   * Get the next User-Agent string using the configured strategy
   *
   * This method is thread-safe and handles automatic recovery of disabled agents.
   *
   * @returns The next User-Agent string to use
   * @throws {Error} When no User-Agents are available
   */
  async getNext() {
    return this.mutex.runExclusive(async () => {
      this.recoverDisabledAgents();
      const enabledAgents = this.agents.filter((agent) => agent.isEnabled);
      if (enabledAgents.length === 0) {
        const fallbackAgent = this.selectFallbackAgent();
        if (fallbackAgent) {
          fallbackAgent.isEnabled = true;
          fallbackAgent.disabledUntil = void 0;
          fallbackAgent.consecutiveFailures = 0;
          return this.selectAndUseAgent(fallbackAgent);
        }
        throw new Error("No User-Agents available in pool");
      }
      const selectedAgent = this.selectByStrategy(enabledAgents);
      return this.selectAndUseAgent(selectedAgent);
    });
  }
  /**
   * Mark a User-Agent as having failed a request
   *
   * @param userAgent - The User-Agent string that failed
   * @param statusCode - HTTP status code of the failure (optional)
   */
  async markFailure(userAgent, statusCode) {
    return this.mutex.runExclusive(async () => {
      const agent = this.findAgent(userAgent);
      if (!agent) {
        return;
      }
      agent.failureCount++;
      agent.consecutiveFailures++;
      const shouldDisable = this.shouldDisableAgent(agent, statusCode);
      if (shouldDisable) {
        agent.isEnabled = false;
        agent.disabledUntil = new Date(Date.now() + this.config.disableDuration);
      }
    });
  }
  /**
   * Mark a User-Agent as having succeeded a request
   *
   * @param userAgent - The User-Agent string that succeeded
   */
  async markSuccess(userAgent) {
    return this.mutex.runExclusive(async () => {
      const agent = this.findAgent(userAgent);
      if (!agent) {
        return;
      }
      agent.successCount++;
      agent.consecutiveFailures = 0;
      if (!agent.isEnabled && this.getAgentSuccessRate(agent) >= this.config.minSuccessRate) {
        agent.isEnabled = true;
        agent.disabledUntil = void 0;
      }
    });
  }
  /**
   * Add a new User-Agent to the pool
   *
   * @param userAgent - The User-Agent string to add
   * @throws {Error} When User-Agent is invalid or already exists
   */
  async addAgent(userAgent) {
    return this.mutex.runExclusive(async () => {
      if (!userAgent || typeof userAgent !== "string" || userAgent.trim().length === 0) {
        throw new Error("Invalid User-Agent string");
      }
      const normalizedAgent = userAgent.trim();
      if (this.agents.some((agent) => agent.value === normalizedAgent)) {
        throw new Error("User-Agent already exists in pool");
      }
      this.agents.push({
        value: normalizedAgent,
        isEnabled: true,
        successCount: 0,
        failureCount: 0,
        consecutiveFailures: 0
      });
    });
  }
  /**
   * Remove a User-Agent from the pool
   *
   * @param userAgent - The User-Agent string to remove
   * @throws {Error} When trying to remove the last User-Agent
   */
  async removeAgent(userAgent) {
    return this.mutex.runExclusive(async () => {
      if (this.agents.length <= 1) {
        throw new Error("Cannot remove the last User-Agent from pool");
      }
      const index = this.agents.findIndex((agent) => agent.value === userAgent);
      if (index === -1) {
        throw new Error("User-Agent not found in pool");
      }
      this.agents.splice(index, 1);
      if (this.currentIndex >= this.agents.length) {
        this.currentIndex = 0;
      }
    });
  }
  /**
   * Get statistics for all User-Agents in the pool
   *
   * @returns Array of statistics for each User-Agent
   */
  getAgentStats() {
    return this.agents.map((agent) => ({
      value: agent.value,
      successCount: agent.successCount,
      failureCount: agent.failureCount,
      successRate: this.getAgentSuccessRate(agent),
      totalRequests: agent.successCount + agent.failureCount,
      isEnabled: agent.isEnabled,
      lastUsed: agent.lastUsed,
      consecutiveFailures: agent.consecutiveFailures
    }));
  }
  /**
   * Get overall pool statistics
   *
   * @returns Pool-wide statistics
   */
  getStats() {
    const enabledCount = this.agents.filter((agent) => agent.isEnabled).length;
    const totalRequests = this.agents.reduce((sum, agent) => sum + agent.successCount + agent.failureCount, 0);
    const totalSuccesses = this.agents.reduce((sum, agent) => sum + agent.successCount, 0);
    const successRate = totalRequests > 0 ? totalSuccesses / totalRequests * 100 : 0;
    const healthScore = this.calculateHealthScore();
    return {
      total: this.agents.length,
      enabled: enabledCount,
      disabled: this.agents.length - enabledCount,
      totalRequests,
      successRate,
      strategy: this.config.strategy,
      healthScore
    };
  }
  /**
   * Reset all statistics while keeping the User-Agents
   */
  async resetStats() {
    return this.mutex.runExclusive(async () => {
      for (const agent of this.agents) {
        agent.successCount = 0;
        agent.failureCount = 0;
        agent.consecutiveFailures = 0;
        agent.lastUsed = void 0;
        agent.isEnabled = true;
        agent.disabledUntil = void 0;
      }
    });
  }
  /**
   * Get the current configuration
   *
   * @returns Current pool configuration
   */
  getConfig() {
    return { ...this.config };
  }
  /**
   * Get the next User-Agent as a structured UserAgent object
   *
   * This method provides enhanced information about the User-Agent including
   * browser type, version, OS details, and architecture information.
   *
   * @returns Promise resolving to a UserAgent object with parsed information
   * @throws {Error} When no User-Agents are available
   */
  async getNextUserAgent() {
    const userAgentString = await this.getNext();
    return parseUserAgent(userAgentString);
  }
  /**
   * Get a random User-Agent string filtered by browser type
   *
   * @param browserType - Desired browser type
   * @returns Promise resolving to a User-Agent string of the specified type
   * @throws {Error} When no User-Agents of the specified type are available
   */
  async getByBrowserType(browserType) {
    return this.mutex.runExclusive(async () => {
      this.recoverDisabledAgents();
      const matchingAgents = this.agents.filter((agent) => {
        if (!agent.isEnabled) {
          return false;
        }
        const parsed = parseUserAgent(agent.value);
        return parsed.browserType === browserType;
      });
      if (matchingAgents.length === 0) {
        throw new Error(`No enabled User-Agents available for browser type: ${browserType}`);
      }
      const selectedAgent = this.selectByStrategy(matchingAgents);
      return this.selectAndUseAgent(selectedAgent);
    });
  }
  /**
   * Get a random User-Agent object filtered by browser type
   *
   * @param browserType - Desired browser type
   * @returns Promise resolving to a UserAgent object of the specified type
   * @throws {Error} When no User-Agents of the specified type are available
   */
  async getUserAgentByBrowserType(browserType) {
    const userAgentString = await this.getByBrowserType(browserType);
    return parseUserAgent(userAgentString);
  }
  /**
   * Get statistics grouped by browser type
   *
   * @returns Statistics organized by browser type
   */
  getStatsByBrowserType() {
    const stats = {};
    const browserTypes = ["chrome", "firefox", "safari", "edge"];
    browserTypes.forEach((type) => {
      stats[type] = { count: 0, enabled: 0, totalRequests: 0, successCount: 0 };
    });
    this.agents.forEach((agent) => {
      const parsed = parseUserAgent(agent.value);
      const browserType = parsed.browserType;
      stats[browserType].count++;
      if (agent.isEnabled) {
        stats[browserType].enabled++;
      }
      stats[browserType].totalRequests += agent.successCount + agent.failureCount;
      stats[browserType].successCount += agent.successCount;
    });
    const result = {};
    browserTypes.forEach((type) => {
      const browserStats = stats[type];
      result[type] = {
        count: browserStats.count,
        enabled: browserStats.enabled,
        successRate: browserStats.totalRequests > 0 ? browserStats.successCount / browserStats.totalRequests * 100 : 0
      };
    });
    return result;
  }
  /**
   * Get all available browser types in the pool
   *
   * @returns Array of browser types present in the pool
   */
  getAvailableBrowserTypes() {
    const browserTypes = /* @__PURE__ */ new Set();
    this.agents.forEach((agent) => {
      const parsed = parseUserAgent(agent.value);
      browserTypes.add(parsed.browserType);
    });
    return Array.from(browserTypes);
  }
  // Private helper methods
  selectByStrategy(enabledAgents) {
    switch (this.config.strategy) {
      case "sequential":
        return this.selectSequential(enabledAgents);
      case "smart":
        return this.selectSmart(enabledAgents);
      case "random":
      default:
        return this.selectRandom(enabledAgents);
    }
  }
  selectRandom(agents) {
    const randomIndex = Math.floor(Math.random() * agents.length);
    return agents[randomIndex];
  }
  selectSequential(agents) {
    const enabledIndices = agents.map((agent) => this.agents.indexOf(agent));
    enabledIndices.sort((a, b) => a - b);
    let nextIndex = enabledIndices.find((index) => index > this.currentIndex);
    if (nextIndex === void 0) {
      nextIndex = enabledIndices[0];
    }
    this.currentIndex = nextIndex;
    return this.agents[nextIndex];
  }
  selectSmart(agents) {
    const now = Date.now();
    const scores = agents.map((agent) => {
      const successRate = this.getAgentSuccessRate(agent);
      const totalRequests = agent.successCount + agent.failureCount;
      const timeSinceLastUse = agent.lastUsed ? Math.min(now - agent.lastUsed.getTime(), 36e5) : 36e5;
      const successScore = successRate * 0.4;
      const recencyScore = timeSinceLastUse / 36e5 * 0.3;
      const balanceScore = totalRequests > 0 ? 1 / Math.log(totalRequests + 1) * 0.3 : 0.3;
      return successScore + recencyScore + balanceScore;
    });
    const maxScore = Math.max(...scores);
    const bestAgentIndex = scores.indexOf(maxScore);
    return agents[bestAgentIndex];
  }
  selectAndUseAgent(agent) {
    agent.lastUsed = /* @__PURE__ */ new Date();
    return agent.value;
  }
  findAgent(userAgent) {
    return this.agents.find((agent) => agent.value === userAgent);
  }
  shouldDisableAgent(agent, statusCode) {
    if (agent.consecutiveFailures >= this.config.failureThreshold) {
      return true;
    }
    if (statusCode) {
      if (statusCode === 403 || statusCode === 429) {
        return true;
      }
    }
    const totalRequests = agent.successCount + agent.failureCount;
    if (totalRequests >= 10 && this.getAgentSuccessRate(agent) < this.config.minSuccessRate) {
      return true;
    }
    return false;
  }
  getAgentSuccessRate(agent) {
    const total = agent.successCount + agent.failureCount;
    return total > 0 ? agent.successCount / total : 1;
  }
  recoverDisabledAgents() {
    const now = /* @__PURE__ */ new Date();
    for (const agent of this.agents) {
      if (!agent.isEnabled && agent.disabledUntil && now >= agent.disabledUntil) {
        agent.isEnabled = true;
        agent.disabledUntil = void 0;
        agent.consecutiveFailures = 0;
      }
    }
  }
  selectFallbackAgent() {
    if (this.agents.length === 0) {
      return null;
    }
    return this.agents.reduce((best, current) => {
      if (!best) {
        return current;
      }
      const bestRate = this.getAgentSuccessRate(best);
      const currentRate = this.getAgentSuccessRate(current);
      if (currentRate > bestRate) {
        return current;
      }
      if (currentRate === bestRate) {
        if (!current.disabledUntil) {
          return current;
        }
        if (!best.disabledUntil) {
          return best;
        }
        return current.disabledUntil > best.disabledUntil ? current : best;
      }
      return best;
    });
  }
  calculateHealthScore() {
    if (this.agents.length === 0) {
      return 0;
    }
    const enabledRatio = this.agents.filter((agent) => agent.isEnabled).length / this.agents.length;
    const avgSuccessRate = this.agents.reduce((sum, agent) => sum + this.getAgentSuccessRate(agent), 0) / this.agents.length;
    return Math.round((enabledRatio * 0.4 + avgSuccessRate * 0.6) * 100);
  }
  removeDuplicates() {
    const seen = /* @__PURE__ */ new Set();
    this.agents = this.agents.filter((agent) => {
      if (seen.has(agent.value)) {
        return false;
      }
      seen.add(agent.value);
      return true;
    });
  }
  shuffleAgents() {
    for (let i = this.agents.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [this.agents[i], this.agents[j]] = [this.agents[j], this.agents[i]];
    }
  }
}
class AsyncMutex {
  mutex = Promise.resolve();
  runExclusive(fn) {
    const result = this.mutex.then(fn);
    this.mutex = result.then(() => {
    }, () => {
    });
    return result;
  }
}
const COMMON_USER_AGENTS = {
  // Chrome User-Agents
  CHROME_MAC_INTEL: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36",
  CHROME_MAC_APPLE: "Mozilla/5.0 (Macintosh; arm64 Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36",
  CHROME_WINDOWS: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36",
  CHROME_LINUX: "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36",
  // Firefox User-Agents
  FIREFOX_MAC_INTEL: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:122.0) Gecko/20100101 Firefox/122.0",
  FIREFOX_MAC_APPLE: "Mozilla/5.0 (Macintosh; arm64 Mac OS X 10.15; rv:122.0) Gecko/20100101 Firefox/122.0",
  FIREFOX_WINDOWS: "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:122.0) Gecko/20100101 Firefox/122.0",
  FIREFOX_LINUX: "Mozilla/5.0 (X11; Linux x86_64; rv:122.0) Gecko/20100101 Firefox/122.0",
  // Safari User-Agents (using constants from constants.ts)
  SAFARI_MAC_INTEL_15_1: "Mozilla/5.0 (Macintosh; Intel Mac OS X 15_1) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15",
  SAFARI_MAC_APPLE_15_1: "Mozilla/5.0 (Macintosh; arm64 Mac OS X 15_1) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15",
  SAFARI_MAC_INTEL_14_7: "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_7_1) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6.1 Safari/605.1.15",
  SAFARI_MAC_APPLE_14_7: "Mozilla/5.0 (Macintosh; arm64 Mac OS X 14_7_1) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6.1 Safari/605.1.15",
  // Edge User-Agents
  EDGE_WINDOWS: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36 Edg/121.0.0.0",
  EDGE_MAC_INTEL: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36 Edg/121.0.0.0",
  EDGE_MAC_APPLE: "Mozilla/5.0 (Macintosh; arm64 Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36 Edg/121.0.0.0"
};
function createDefaultPool(config = {}) {
  return new UserAgentPool(Object.values(COMMON_USER_AGENTS), config);
}
export {
  COMMON_USER_AGENTS,
  UserAgentPool,
  createDefaultPool
};
