import {
  BROWSER_HEADERS,
  SIMPLE_BROWSER_HEADERS,
  LANGUAGE_PREFERENCES,
  PLATFORM_VALUES,
  BROWSER_VERSIONS,
  DNT_VALUES,
  CACHE_CONTROL_VALUES
} from "../constants/browser-headers.js";
const DEFAULT_CONFIG = {
  enableSecFetch: true,
  enableDNT: true,
  languageRotation: true,
  customTemplates: {},
  defaultAcceptLanguage: "en-US,en;q=0.9",
  simpleMode: false
};
class HttpHeadersGenerator {
  static instance;
  config;
  languageRotationIndex = 0;
  constructor(config = {}) {
    this.config = { ...DEFAULT_CONFIG, ...config };
  }
  /**
   * Get singleton instance of HttpHeadersGenerator
   *
   * @param config - Optional configuration to override defaults
   * @returns Singleton instance of HttpHeadersGenerator
   */
  static getInstance(config = {}) {
    if (!HttpHeadersGenerator.instance) {
      HttpHeadersGenerator.instance = new HttpHeadersGenerator(config);
    } else if (Object.keys(config).length > 0) {
      HttpHeadersGenerator.instance.config = {
        ...HttpHeadersGenerator.instance.config,
        ...config
      };
    }
    return HttpHeadersGenerator.instance;
  }
  /**
   * Generate complete HTTP headers for a given User-Agent
   *
   * Creates a complete set of HTTP headers that match the browser type
   * and configuration. Headers are generated to appear authentic and
   * reduce detection risk.
   *
   * @param userAgent - UserAgent object containing browser information
   * @param customHeaders - Optional custom headers to override generated ones
   * @returns Complete set of HTTP headers
   */
  generateHeaders(userAgent, customHeaders = {}) {
    const baseTemplate = this.getBrowserBaseHeaders(userAgent.browserType);
    const generatedHeaders = {
      "User-Agent": userAgent.userAgent
    };
    Object.entries(baseTemplate).forEach(([key, value]) => {
      if (!this.config.enableSecFetch && key.startsWith("Sec-Fetch-")) {
        return;
      }
      if (!this.config.enableDNT && key === "DNT") {
        return;
      }
      generatedHeaders[key] = value;
    });
    if (this.config.languageRotation) {
      generatedHeaders["Accept-Language"] = this.generateLanguageHeader();
    } else if (this.config.defaultAcceptLanguage && this.config.defaultAcceptLanguage !== "en-US,en;q=0.9") {
      generatedHeaders["Accept-Language"] = this.config.defaultAcceptLanguage;
    }
    if (this.config.enableSecFetch && !this.config.simpleMode && this.supportsBrowserSecFetch(userAgent.browserType)) {
      const secFetchHeaders = this.generateSecFetchHeaders(userAgent.browserType);
      Object.assign(generatedHeaders, secFetchHeaders);
    }
    if (this.config.enableDNT) {
      generatedHeaders["DNT"] = this.generateDNTHeader();
    }
    if (!this.config.simpleMode) {
      const dynamicHeaders = this.generateDynamicHeaders(userAgent);
      Object.assign(generatedHeaders, dynamicHeaders);
    }
    const customTemplateHeaders = this.getCustomTemplateHeaders(userAgent.browserType);
    Object.assign(generatedHeaders, customTemplateHeaders);
    Object.assign(generatedHeaders, customHeaders);
    return generatedHeaders;
  }
  /**
   * Get header template for browser type
   *
   * @param browserType - Type of browser
   * @returns Header template for the browser
   */
  getBrowserBaseHeaders(browserType) {
    const templates = this.config.simpleMode ? SIMPLE_BROWSER_HEADERS : BROWSER_HEADERS;
    return { ...templates[browserType] };
  }
  /**
   * Generate Accept-Language header with rotation
   *
   * @returns Accept-Language header value
   */
  generateLanguageHeader() {
    if (LANGUAGE_PREFERENCES.length === 0) {
      return this.config.defaultAcceptLanguage;
    }
    const preferences = LANGUAGE_PREFERENCES[this.languageRotationIndex];
    this.languageRotationIndex = (this.languageRotationIndex + 1) % LANGUAGE_PREFERENCES.length;
    return preferences.map((pref) => pref.quality && pref.quality < 1 ? `${pref.language};q=${pref.quality.toFixed(1)}` : pref.language).join(",");
  }
  /**
   * Generate Sec-Fetch-* headers for modern browsers
   *
   * @param browserType - Type of browser
   * @param config - Optional Sec-Fetch configuration
   * @returns Sec-Fetch headers object
   */
  generateSecFetchHeaders(_browserType, config = {}) {
    const defaultConfig = {
      dest: "document",
      mode: "navigate",
      site: "none",
      user: true,
      ...config
    };
    const headers = {
      "Sec-Fetch-Dest": defaultConfig.dest,
      "Sec-Fetch-Mode": defaultConfig.mode,
      "Sec-Fetch-Site": defaultConfig.site
    };
    if (defaultConfig.user) {
      headers["Sec-Fetch-User"] = "?1";
    }
    return headers;
  }
  /**
   * Generate Do Not Track header
   *
   * @returns DNT header value
   */
  generateDNTHeader() {
    return DNT_VALUES[Math.floor(Math.random() * DNT_VALUES.length)];
  }
  /**
   * Generate dynamic headers based on User-Agent details
   *
   * @param userAgent - UserAgent object
   * @returns Dynamic headers object
   */
  generateDynamicHeaders(userAgent) {
    const headers = {};
    if (userAgent.browserType === "chrome" || userAgent.browserType === "edge") {
      const versions = BROWSER_VERSIONS[userAgent.browserType];
      if (versions && versions.length > 0) {
        headers["Sec-CH-UA"] = versions[Math.floor(Math.random() * versions.length)];
      }
      headers["Sec-CH-UA-Mobile"] = "?0";
      if (userAgent.os.toLowerCase().includes("mac")) {
        const platforms = PLATFORM_VALUES.macOS;
        headers["Sec-CH-UA-Platform"] = platforms[Math.floor(Math.random() * platforms.length)];
      } else if (userAgent.os.toLowerCase().includes("windows")) {
        headers["Sec-CH-UA-Platform"] = PLATFORM_VALUES.windows[0];
      } else if (userAgent.os.toLowerCase().includes("linux")) {
        headers["Sec-CH-UA-Platform"] = PLATFORM_VALUES.linux[0];
      }
    }
    if (Math.random() < 0.1) {
      headers["Cache-Control"] = CACHE_CONTROL_VALUES[Math.floor(Math.random() * CACHE_CONTROL_VALUES.length)];
    }
    return headers;
  }
  /**
   * Get custom template headers for browser type
   *
   * @param browserType - Type of browser
   * @returns Custom headers from configuration
   */
  getCustomTemplateHeaders(browserType) {
    const customTemplate = this.config.customTemplates[browserType];
    if (!customTemplate) {
      return {};
    }
    const filtered = {};
    Object.entries(customTemplate).forEach(([key, value]) => {
      if (value !== void 0) {
        filtered[key] = value;
      }
    });
    return filtered;
  }
  /**
   * Check if browser supports Sec-Fetch headers
   *
   * @param browserType - Type of browser
   * @returns Whether browser supports Sec-Fetch headers
   */
  supportsBrowserSecFetch(browserType) {
    return browserType === "chrome" || browserType === "edge";
  }
  /**
   * Update configuration
   *
   * @param config - New configuration to merge
   */
  updateConfig(config) {
    this.config = { ...this.config, ...config };
  }
  /**
   * Get current configuration
   *
   * @returns Current configuration (read-only)
   */
  getConfig() {
    return { ...this.config };
  }
  /**
   * Reset language rotation index
   */
  resetLanguageRotation() {
    this.languageRotationIndex = 0;
  }
  /**
   * Get current language rotation index
   *
   * @returns Current rotation index
   */
  getLanguageRotationIndex() {
    return this.languageRotationIndex;
  }
}
function parseUserAgent(userAgentString) {
  let browserType = "chrome";
  let version = "unknown";
  let os = "unknown";
  let osVersion = "unknown";
  let architecture;
  if (userAgentString.includes("Safari/") && userAgentString.includes("Version/")) {
    browserType = "safari";
    const versionMatch = userAgentString.match(/Version\/([\d.]+)/);
    if (versionMatch) {
      version = versionMatch[1];
    }
    if (userAgentString.includes("Intel Mac OS X")) {
      architecture = "Intel";
    } else if (userAgentString.includes("arm64 Mac OS X")) {
      architecture = "Apple Silicon";
    }
    const macOSMatch = userAgentString.match(/Mac OS X (\d+)_(\d+)(?:_(\d+))?/);
    if (macOSMatch) {
      os = "macOS";
      osVersion = macOSMatch[3] ? `${macOSMatch[1]}.${macOSMatch[2]}.${macOSMatch[3]}` : `${macOSMatch[1]}.${macOSMatch[2]}`;
    }
  } else if (userAgentString.includes("Chrome/") && !userAgentString.includes("Edg/")) {
    browserType = "chrome";
    const chromeMatch = userAgentString.match(/Chrome\/([\d.]+)/);
    if (chromeMatch) {
      version = chromeMatch[1];
    }
  } else if (userAgentString.includes("Edg/")) {
    browserType = "edge";
    const edgeMatch = userAgentString.match(/Edg\/([\d.]+)/);
    if (edgeMatch) {
      version = edgeMatch[1];
    }
  } else if (userAgentString.includes("Firefox/")) {
    browserType = "firefox";
    const firefoxMatch = userAgentString.match(/Firefox\/([\d.]+)/);
    if (firefoxMatch) {
      version = firefoxMatch[1];
    }
  }
  if (browserType !== "safari") {
    if (userAgentString.includes("Windows NT")) {
      os = "Windows";
      const winMatch = userAgentString.match(/Windows NT ([\d.]+)/);
      if (winMatch) {
        osVersion = winMatch[1];
      }
    } else if (userAgentString.includes("Mac OS X")) {
      os = "macOS";
      const macMatch = userAgentString.match(/Mac OS X ([\d_.]+)/);
      if (macMatch) {
        osVersion = macMatch[1].replace(/_/g, ".");
      }
    } else if (userAgentString.includes("Intel Mac OS X")) {
      os = "macOS";
      const macMatch = userAgentString.match(/Intel Mac OS X ([\d.]+)/);
      if (macMatch) {
        osVersion = macMatch[1];
      }
    } else if (userAgentString.includes("Linux")) {
      os = "Linux";
    }
  }
  return {
    userAgent: userAgentString,
    browserType,
    version,
    os,
    osVersion,
    architecture
  };
}
export {
  HttpHeadersGenerator,
  parseUserAgent
};
