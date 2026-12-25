var LogLevel = /* @__PURE__ */ ((LogLevel2) => {
  LogLevel2["DEBUG"] = "debug";
  LogLevel2["INFO"] = "info";
  LogLevel2["WARN"] = "warn";
  LogLevel2["ERROR"] = "error";
  return LogLevel2;
})(LogLevel || {});
class Logger {
  enabled = process.env.MCP_DEBUG === "true";
  level = "info" /* INFO */;
  /**
   * Log debug message
   */
  debug(message, ...args) {
    if (this.enabled && this.shouldLog("debug" /* DEBUG */)) {
      console.error(`[DEBUG] ${message}`, ...args);
    }
  }
  /**
   * Log info message
   */
  info(message, ...args) {
    if (this.enabled && this.shouldLog("info" /* INFO */)) {
      console.error(`[INFO] ${message}`, ...args);
    }
  }
  /**
   * Log warning message
   */
  warn(message, ...args) {
    if (this.shouldLog("warn" /* WARN */)) {
      console.warn(`[WARN] ${message}`, ...args);
    }
  }
  /**
   * Log error message
   */
  error(message, error) {
    if (this.shouldLog("error" /* ERROR */)) {
      console.error(`[ERROR] ${message}`);
      if (error) {
        console.error(error);
      }
    }
  }
  /**
   * Check if should log based on level
   */
  shouldLog(level) {
    const levels = ["debug" /* DEBUG */, "info" /* INFO */, "warn" /* WARN */, "error" /* ERROR */];
    const currentLevelIndex = levels.indexOf(this.level);
    const messageLevelIndex = levels.indexOf(level);
    return messageLevelIndex >= currentLevelIndex;
  }
  /**
   * Set log level
   */
  setLevel(level) {
    this.level = level;
  }
  /**
   * Turn debug/info output on or off
   */
  setEnabled(enabled) {
    this.enabled = enabled;
  }
}
const logger = new Logger();
export {
  LogLevel,
  logger
};
