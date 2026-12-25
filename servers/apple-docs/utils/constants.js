const API_LIMITS = {
  MAX_SEARCH_RESULTS: 50,
  MAX_RELATED_APIS: 10,
  MAX_REFERENCES: 50,
  MAX_SIMILAR_APIS: 15,
  MAX_FRAMEWORK_DEPTH: 10,
  DEFAULT_FRAMEWORK_DEPTH: 3,
  // search_wwdc_content: default result count, and the maximum when Jev selection is off
  WWDC_SEARCH_DEFAULT_LIMIT: 20,
  WWDC_SEARCH_MAX_LIMIT: 100,
  // Default values for various operations
  DEFAULT_FRAMEWORK_SYMBOLS_LIMIT: 50,
  DEFAULT_DOCUMENTATION_UPDATES_LIMIT: 50,
  DEFAULT_TECHNOLOGY_OVERVIEWS_LIMIT: 50,
  DEFAULT_SAMPLE_CODE_LIMIT: 50,
  DEFAULT_TECHNOLOGIES_LIMIT: 200,
  DEFAULT_REFERENCES_LIMIT: 20,
  // Maximum values for schema validation
  MAX_FRAMEWORK_SYMBOLS_LIMIT: 200,
  MAX_DOCUMENTATION_UPDATES_LIMIT: 200,
  MAX_TECHNOLOGY_OVERVIEWS_LIMIT: 200,
  MAX_SAMPLE_CODE_LIMIT: 200,
  MAX_TECHNOLOGIES_LIMIT: 500,
  MAX_REFERENCES_LIMIT: 50
};
const SEARCH_DEPTH_LIMITS = {
  shallow: 5,
  medium: 10,
  deep: 15
};
const CACHE_TTL = {
  API_DOCS: 30 * 60 * 1e3,
  // 30 minutes
  SEARCH_RESULTS: 10 * 60 * 1e3,
  // 10 minutes
  FRAMEWORK_INDEX: 60 * 60 * 1e3,
  // 1 hour
  TECHNOLOGIES: 2 * 60 * 60 * 1e3,
  // 2 hours
  UPDATES: 30 * 60 * 1e3,
  // 30 minutes
  SAMPLE_CODE: 2 * 60 * 60 * 1e3,
  // 2 hours
  TECHNOLOGY_OVERVIEWS: 2 * 60 * 60 * 1e3,
  // 2 hours
  DESIGN_CONTENT: 2 * 60 * 60 * 1e3,
  // 2 hours
  DESIGN_RESOURCES: 2 * 60 * 60 * 1e3,
  // 2 hours
  JEV_SCORES: 60 * 60 * 1e3
  // 1 hour
};
const CACHE_SIZE = {
  API_DOCS: 500,
  SEARCH_RESULTS: 200,
  FRAMEWORK_INDEX: 100,
  TECHNOLOGIES: 50,
  UPDATES: 100,
  SAMPLE_CODE: 100,
  TECHNOLOGY_OVERVIEWS: 100,
  DESIGN_CONTENT: 100,
  DESIGN_RESOURCES: 20,
  JEV_SCORES: 5e3,
  // Default cache configuration
  DEFAULT_CACHE_SIZE: 1e3,
  DEFAULT_CACHE_TTL: 30 * 60 * 1e3
  // 30 minutes
};
const JEV_CONFIG = {
  ENABLE_ENV: "DOCS_LIBRARIAN_JEV_RERANK",
  PROVIDER_ENV: "DOCS_LIBRARIAN_JEV_PROVIDER",
  GATEWAY_URL_ENV: "JEV_GATEWAY_URL",
  // OpenRouter URL is the jevgrep 0.6.0 one (the local jgrep fork 0.4.0 still has /api/alpha/decisions).
  PROVIDERS: {
    typesafe: { url: "https://api.typesafe.ai/v1/systemone", model: "jev-latest", keyEnv: "TYPESAFE_API_KEY" },
    openrouter: { url: "https://openrouter.ai/api/v1/systemone", model: "~typesafe/jev-latest", keyEnv: "OPENROUTER_API_KEY" },
    gateway: { url: "", model: "jev-latest", keyEnv: "JEV_GATEWAY_API_KEY" }
    // url comes from GATEWAY_URL_ENV
  },
  APP_TITLE: "apple-docs-mcp",
  // X-Title header (OpenRouter attribution)
  BATCH_SIZE: 16,
  // rows per request (one question each: 16 pairs, under the 64-pair request limit)
  MAX_CONCURRENT_BATCHES: 16,
  // in-flight Jev requests; larger candidate sets run in waves behind this semaphore
  MAX_CANDIDATES: 256,
  // classic recall width (WWDC limit cap); the relevance route scores up to WIDE_RECALL_CONFIG.MAX_CANDIDATES
  BATCH_DEADLINE_MS: 15e3,
  // per batch, INCLUDING retries
  ATTEMPT_TIMEOUT_MS: 1e4,
  MAX_RETRIES: 4,
  RETRY_BASE_MS: 500,
  RETRY_CAP_MS: 3e4,
  DEFAULT_MAX_RESULTS: 5,
  // maxResults when the caller omits it
  MAX_RESULTS: 20,
  // upper bound of maxResults (list-style queries: members, methods)
  RELATIVE_CUTOFF: 0.5,
  // drop rows scoring below this fraction of the top score
  MAX_GAP: 0.25,
  // stop at a gap this large between consecutive sorted scores
  NO_STRONG_MATCH: 0.3,
  // top score below this: return only the best row, labelled; no other row below it is ever returned
  WEAK_MATCH: 0.5,
  // best score below this (but not NO_STRONG_MATCH): results are labelled weak (eval: Apple noise 0.28-0.41, lowest kept target 0.55)
  DEFAULT_PRICE_PER_MTOK: 0.042
  // USD per million input tokens (jgrep default); used only when the provider reports no cost
};
const LLM_EXT_CONFIG = {
  ENABLE_ENV: "DOCS_LIBRARIAN_LLM_EXT_FALLBACK",
  // 0 = never run llm-ext
  COMMAND: "llm-ext",
  // 8 = the default request limit of an llm-ext profile (one request a row), and about 20-30 s on the local model.
  MAX_ROWS: 8,
  MAX_ROW_CHARS: 1500,
  // Two passes of a Claude Code docs search must fit WIDE_RECALL_CONFIG.DEADLINE_MS. Measured 2026-12-25 on a host at eight times
  // its CPU capacity: the local model gave no answer in 70 s, so a longer wait would only delay the error.
  TIMEOUT_S: 45,
  EXIT_GRACE_S: 5,
  TIMEOUT_EXIT_CODE: 124
};
const RANKING_CONFIG = {
  // relevance is the default: it never ranked the expected result worse than classic (41 examples; docs 3 better/0 worse/19 same, WWDC 14/0/5), see reports/eval/20261002_012902+0200-routes-ABCD-full.md
  DEFAULT_DOCS: "relevance",
  DEFAULT_WWDC: "relevance",
  ENV: "DOCS_LIBRARIAN_RANKING"
};
const WIDE_RECALL_CONFIG = {
  DEADLINE_MS: 12e4,
  MAX_SUBQUERIES: 6,
  EXPAND_TOP_K: 5,
  MAX_CANDIDATES: 1024,
  // = 64 Jev batches; the caller's own ranking decides which survive the cut
  MAX_IDENTIFIERS: 3,
  // identifier-like query tokens searched alone; more would crowd out the content-word sub-queries
  POOL_BREAKDOWN_SHOWN: 4,
  // origins named in the pool line before the rest collapse into "N more origins"
  // conformsTo is left out on purpose: its targets (Equatable, Hashable) are noise, not related types.
  RELATED_SECTIONS: ["inheritedBy", "conformingTypes", "inheritsFrom"],
  // Words that carry no API meaning in a natural-language request; "ios"/"macos" are filters Apple cannot apply.
  FILLER: "a an the and or of to in on for with how what is are be my your using use into from at by about all apple docs documentation show me find get do automatically ios macos app apps api apis"
};
const PASS2_PAYLOAD_CAP_BYTES = 4 * 1024 * 1024;
const CC_DOCS_RESPONSE_CHAR_LIMIT = 5e4;
const CC_DOCS_QUERY_RESERVE_CHARS = 25e3;
const CC_DOCS_SEARCH_HEADER_PREFIX = "Claude Code docs search: ";
const CC_DOCS_RESPONSE_SEPARATOR = "\n\n";
const CC_DOCS_QUERY_RESPONSE_CEILING_CHARS = CC_DOCS_RESPONSE_CHAR_LIMIT - CC_DOCS_QUERY_RESERVE_CHARS - CC_DOCS_RESPONSE_SEPARATOR.length - CC_DOCS_SEARCH_HEADER_PREFIX.length;
const CC_DOCS_QUERY_COST_CAP_CHARS = 2e3;
const CC_DOCS_MAX_ENCODED_QUERY_CHARS = Math.min(CC_DOCS_QUERY_COST_CAP_CHARS, CC_DOCS_QUERY_RESPONSE_CEILING_CHARS);
const APPLE_SDK_MAX_PAGES = 20;
const APPLE_SDK_MAX_CONCURRENT_PAGE_FETCHES = 4;
const APPLE_SDK_RESPONSE_CHAR_LIMIT = 5e4;
const CC_DOCS_CHANGELOG_URL = "https://code.claude.com/docs/en/changelog.md";
const CC_EXTENDED_CHANGELOG_README_URL = "https://raw.githubusercontent.com/Piebald-AI/real-claude-code-changelog/refs/heads/main/README.md";
const CC_EXTENDED_CHANGELOG_RELEASES_BASE_URL = "https://raw.githubusercontent.com/Piebald-AI/real-claude-code-changelog/refs/heads/main/releases/";
const CC_EXTENDED_CHANGELOG_REPO_URL = "https://github.com/Piebald-AI/real-claude-code-changelog";
const DOCS_LIBRARIAN_CACHE_DIR_ENV = "DOCS_LIBRARIAN_CACHE_DIR";
const DOCS_LIBRARIAN_CACHE_DIR_NAME = "docs-librarian-cache";
const DESIGN_DOCS_CACHE_DIR_NAME = "design-docs";
const WWDC_DATA_CACHE_DIR_NAME = "wwdc-data";
const REPORTS_CACHE_DIR_NAME = "reports";
const LEGACY_CLEANUP_MARKER_FILE = ".legacy-cleanup-done";
const DOCS_LIBRARIAN_CACHE_MAX_AGE_ENV = "DOCS_LIBRARIAN_CACHE_MAX_AGE_S";
const DOCS_LIBRARIAN_CACHE_MAX_AGE_DEFAULT_S = 3600;
const CACHE_ROOT_GITIGNORE_FILE = ".gitignore";
const CC_CHANGELOG_CACHE_KEEP_FRESH = 4;
const CC_CHANGELOG_CACHE_DIR_NAME = "cc-changelog";
const CC_CHANGELOG_CACHE_DIR_ENV = "DOCS_LIBRARIAN_CC_CHANGELOG_CACHE_DIR";
const CC_EXTENDED_CHANGELOG_CACHE_DIR_NAME = "cc-changelog-extended";
const CC_EXTENDED_CHANGELOG_CACHE_DIR_ENV = "DOCS_LIBRARIAN_CC_EXTENDED_CHANGELOG_CACHE_DIR";
const CC_CHANGELOG_SEARCH_DEFAULT_LATEST = 50;
const CC_DOCS_FULL_URL = "https://code.claude.com/docs/llms-full.txt";
const CC_DOCS_FULL_MAX_BYTES = 32 * 1024 * 1024;
const CC_DOCS_CORPUS_CACHE_DIR_NAME = "cc-docs-corpus";
const CC_DOCS_CORPUS_CACHE_DIR_ENV = "DOCS_LIBRARIAN_CC_DOCS_CORPUS_CACHE_DIR";
const CC_DOCS_FUZZY_RANK_CONFIG = {
  WEIGHTS: { title: 6, slug: 5, headings: 3, summary: 2, topics: 1 },
  K1: 1.2,
  // BM25 term-frequency saturation
  B: 0.75
  // BM25 field-length normalisation
};
const CC_DOCS_SECTION_RANK_CONFIG = {
  WEIGHTS: { heading: 6, pageTitle: 2, slug: 2, body: 1, summary: 1, topics: 0.5 },
  K1: 1.2,
  // BM25 term-frequency saturation
  B: 0.75
  // BM25 field-length normalisation
};
const CC_DOCS_RECALL_CONFIG = {
  PAGES: 3,
  BM25_SECTIONS: 20,
  MAX_PAGES: 10
};
const CC_DOCS_REPORTS_DIR_ENV = "DOCS_LIBRARIAN_REPORTS_DIR";
const CC_DOCS_REPORTS_SUBDIR = "cc-docs-search";
const CC_DOCS_REPORT_SLUG_MAX_CHARS = 60;
const WWDC_RANK_CONFIG = {
  WEIGHTS: { title: 6, topics: 2, code: 1.5, transcript: 1 },
  // field weights: a title hit outranks a transcript hit
  K1: 1.2,
  // BM25 term-frequency saturation
  B: 0.75,
  // BM25 length normalisation
  MAX_EVIDENCE: 3,
  // evidence snippets per video
  FIELD_SATURATION: 0.5,
  // title/topic hits saturate fast: a repeated title word adds little
  PHRASE_BONUS_TITLE: 1.5,
  // whole query as one phrase in the title
  PHRASE_BONUS_BODY: 1.2,
  // whole query as one phrase in transcript or code
  VOCAB_MIN_LEN: 4,
  // shorter words are not typo-tolerance candidates
  TYPO_MIN_LEN: 5,
  // terms shorter than this must match exactly (one edit on a short word is a different word)
  PREFIX_MIN_LEN: 4,
  // terms of this length or more also match as a prefix of a longer word
  PREFIX_SUFFIX_MAX: 3
  // ... with at most this many extra characters (plural, -ing, -ed)
};
const SAFARI_USER_AGENTS = [
  // macOS Monterey (12.x) + Safari 15.x - 3 versions
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 12_7_6) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.6.1 Safari/605.1.15",
  // Intel Mac, macOS 12.7.6, Safari 15.6.1
  "Mozilla/5.0 (Macintosh; arm64 Mac OS X 12_7_5) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.6.1 Safari/605.1.15",
  // Apple Silicon Mac, macOS 12.7.5, Safari 15.6.1
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 12_7_4) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.6.1 Safari/605.1.15",
  // Intel Mac, macOS 12.7.4, Safari 15.6.1
  // macOS Ventura (13.x) + Safari 16.x - 5 versions
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 13_7_1) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6.1 Safari/605.1.15",
  // Intel Mac, macOS 13.7.1, Safari 16.6.1
  "Mozilla/5.0 (Macintosh; arm64 Mac OS X 13_7_0) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6.1 Safari/605.1.15",
  // Apple Silicon Mac, macOS 13.7.0, Safari 16.6.1
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 13_6_9) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6.1 Safari/605.1.15",
  // Intel Mac, macOS 13.6.9, Safari 16.6.1
  "Mozilla/5.0 (Macintosh; arm64 Mac OS X 13_6_8) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6.1 Safari/605.1.15",
  // Apple Silicon Mac, macOS 13.6.8, Safari 16.6.1
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 13_6_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6.1 Safari/605.1.15",
  // Intel Mac, macOS 13.6.7, Safari 16.6.1
  // macOS Sonoma (14.x) + Safari 17.x - 8 versions
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_7_1) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6.1 Safari/605.1.15",
  // Intel Mac, macOS 14.7.1, Safari 17.6.1
  "Mozilla/5.0 (Macintosh; arm64 Mac OS X 14_7_1) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6.1 Safari/605.1.15",
  // Apple Silicon Mac, macOS 14.7.1, Safari 17.6.1
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_6_1) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6.1 Safari/605.1.15",
  // Intel Mac, macOS 14.6.1, Safari 17.6.1
  "Mozilla/5.0 (Macintosh; arm64 Mac OS X 14_6_1) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6.1 Safari/605.1.15",
  // Apple Silicon Mac, macOS 14.6.1, Safari 17.6.1
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15",
  // Intel Mac, macOS 14.5, Safari 17.5
  "Mozilla/5.0 (Macintosh; arm64 Mac OS X 14_5) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15",
  // Apple Silicon Mac, macOS 14.5, Safari 17.5
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_4_1) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4.1 Safari/605.1.15",
  // Intel Mac, macOS 14.4.1, Safari 17.4.1
  "Mozilla/5.0 (Macintosh; arm64 Mac OS X 14_4_1) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4.1 Safari/605.1.15",
  // Apple Silicon Mac, macOS 14.4.1, Safari 17.4.1
  // macOS Sequoia (15.x) + Safari 18.x - 6 versions
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 15_1) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15",
  // Intel Mac, macOS 15.1, Safari 18.1
  "Mozilla/5.0 (Macintosh; arm64 Mac OS X 15_1) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15",
  // Apple Silicon Mac, macOS 15.1, Safari 18.1
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 15_0_1) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0.1 Safari/605.1.15",
  // Intel Mac, macOS 15.0.1, Safari 18.0.1
  "Mozilla/5.0 (Macintosh; arm64 Mac OS X 15_0_1) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0.1 Safari/605.1.15",
  // Apple Silicon Mac, macOS 15.0.1, Safari 18.0.1
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 15_0) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15",
  // Intel Mac, macOS 15.0, Safari 18.0
  "Mozilla/5.0 (Macintosh; arm64 Mac OS X 15_0) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15",
  // Apple Silicon Mac, macOS 15.0, Safari 18.0
  // macOS 26 Beta + Safari 19.x Beta - 3 versions
  "Mozilla/5.0 (Macintosh; arm64 Mac OS X 26_0) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Safari/605.1.15",
  // Apple Silicon Mac, macOS 26.0 Beta, Safari 19.0 Beta
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 26_0) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Safari/605.1.15",
  // Intel Mac, macOS 26.0 Beta, Safari 19.0 Beta
  "Mozilla/5.0 (Macintosh; arm64 Mac OS X 26_1) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.1 Safari/605.1.15"
  // Apple Silicon Mac, macOS 26.1 Beta, Safari 19.1 Beta
];
const SAFARI_USER_AGENT_CATEGORIES = {
  monterey: SAFARI_USER_AGENTS.slice(0, 3),
  // macOS 12.x + Safari 15.x
  ventura: SAFARI_USER_AGENTS.slice(3, 8),
  // macOS 13.x + Safari 16.x
  sonoma: SAFARI_USER_AGENTS.slice(8, 16),
  // macOS 14.x + Safari 17.x
  sequoia: SAFARI_USER_AGENTS.slice(16, 22),
  // macOS 15.x + Safari 18.x
  beta: SAFARI_USER_AGENTS.slice(22, 25)
  // macOS 26.x + Safari 19.x Beta
};
const SAFARI_USER_AGENT_UTILS = {
  // Regular expression to validate Safari User-Agent format
  SAFARI_UA_REGEX: /^Mozilla\/5\.0 \(Macintosh; (Intel|arm64) Mac OS X (\d+)_(\d+)(?:_(\d+))?\) AppleWebKit\/([\d.]+) \(KHTML, like Gecko\) Version\/([\d.]+) Safari\/([\d.]+)$/,
  /**
   * Validates if a User-Agent string is a valid Safari format
   * @param userAgent - The User-Agent string to validate
   * @returns boolean indicating if the format is valid
   */
  isValidSafariUserAgent: (userAgent) => {
    return SAFARI_USER_AGENT_UTILS.SAFARI_UA_REGEX.test(userAgent);
  },
  /**
   * Extracts architecture from User-Agent string
   * @param userAgent - The User-Agent string
   * @returns 'Intel' | 'Apple Silicon' | null
   */
  getArchitecture: (userAgent) => {
    const match = userAgent.match(SAFARI_USER_AGENT_UTILS.SAFARI_UA_REGEX);
    if (!match) {
      return null;
    }
    return match[1] === "Intel" ? "Intel" : "Apple Silicon";
  },
  /**
   * Extracts macOS version from User-Agent string
   * @param userAgent - The User-Agent string
   * @returns string representation of macOS version (e.g., "14.7.1")
   */
  getMacOSVersion: (userAgent) => {
    const match = userAgent.match(SAFARI_USER_AGENT_UTILS.SAFARI_UA_REGEX);
    if (!match) {
      return null;
    }
    const [, , major, minor, patch] = match;
    return patch ? `${major}.${minor}.${patch}` : `${major}.${minor}`;
  },
  /**
   * Extracts Safari version from User-Agent string
   * @param userAgent - The User-Agent string
   * @returns string representation of Safari version (e.g., "17.6.1")
   */
  getSafariVersion: (userAgent) => {
    const match = userAgent.match(SAFARI_USER_AGENT_UTILS.SAFARI_UA_REGEX);
    if (!match) {
      return null;
    }
    return match[6];
  },
  /**
   * Gets a random Safari User-Agent from all available options
   * @returns A random Safari User-Agent string
   */
  getRandomUserAgent: () => {
    const randomIndex = Math.floor(Math.random() * SAFARI_USER_AGENTS.length);
    return SAFARI_USER_AGENTS[randomIndex];
  },
  /**
   * Gets a random Safari User-Agent from a specific category
   * @param category - The category to select from
   * @returns A random Safari User-Agent string from the specified category
   */
  getRandomUserAgentFromCategory: (category) => {
    const userAgents = SAFARI_USER_AGENT_CATEGORIES[category];
    const randomIndex = Math.floor(Math.random() * userAgents.length);
    return userAgents[randomIndex];
  }
};
const REQUEST_CONFIG = {
  // WHY 60s (was 30s): the per-request deadline covers the whole retry sequence, and real
  // search latency is 5-25s; a CPU peak stalling the event loop for several seconds must not
  // abort a legitimate in-flight client request.
  TIMEOUT: 6e4,
  // 60 seconds
  MAX_RETRIES: 3,
  RETRY_DELAY: 1e3,
  // 1 second
  MAX_CONCURRENT_REQUESTS: 5,
  USER_AGENT: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36",
  // Default Safari User-Agent (latest stable)
  DEFAULT_SAFARI_USER_AGENT: SAFARI_USER_AGENTS[19]
  // macOS 15.1, Safari 18.1, Apple Silicon
};
const STDIN_EOF_BACKSTOP_MS = WIDE_RECALL_CONFIG.DEADLINE_MS + REQUEST_CONFIG.TIMEOUT;
const HTTP_BODY_MAX_BYTES = 32 * 1024 * 1024;
const RATE_LIMIT = {
  MAX_REQUESTS_PER_MINUTE: 100,
  WINDOW_MS: 6e4
  // 1 minute
};
const PROCESSING_LIMITS = {
  // Limits for slice operations in various tools
  MAX_COLLECTIONS_TO_SHOW: 5,
  MAX_RELATED_APIS_PER_SECTION: 3,
  MAX_PLATFORM_COMPATIBILITY_ITEMS: 2,
  // Symbol children sampled when a framework page lists no platforms itself
  MAX_FRAMEWORK_SYMBOLS_SAMPLED: 3,
  // WHY: a page whose symbols list no platforms never advances the sampled count, so fetches need their own
  // cap (3 x MAX_FRAMEWORK_SYMBOLS_SAMPLED; a literal because an `as const` object cannot reference itself).
  MAX_FRAMEWORK_SYMBOL_FETCHES: 9,
  MAX_SIMILAR_APIS_FOR_DEEP_SEARCH: 3,
  MAX_TOPIC_IDENTIFIERS: 4,
  MAX_DOC_FETCHER_RELATED_APIS: 10,
  MAX_DOC_FETCHER_REFERENCES: 15,
  MAX_DOC_FETCHER_SIMILAR_APIS: 8,
  MAX_DOC_FETCHER_REFS_PER_TYPE: 5,
  // Response time thresholds (milliseconds)
  RESPONSE_TIME_GOOD_THRESHOLD: 1e3,
  RESPONSE_TIME_MODERATE_THRESHOLD: 3e3
};
const ASSET_REFERENCE_TYPES = /* @__PURE__ */ new Set(["image", "video", "file", "download"]);
const APPLE_URLS = {
  BASE: "https://developer.apple.com",
  SEARCH: "https://developer.apple.com/search/",
  DOCUMENTATION: "https://developer.apple.com/documentation/",
  TUTORIALS_DATA: "https://developer.apple.com/tutorials/data/",
  TECHNOLOGIES_JSON: "https://developer.apple.com/tutorials/data/documentation/technologies.json",
  UPDATES_JSON: "https://developer.apple.com/tutorials/data/documentation/Updates.json",
  UPDATES_INDEX_JSON: "https://developer.apple.com/tutorials/data/index/updates",
  TECHNOLOGY_OVERVIEWS_JSON: "https://developer.apple.com/tutorials/data/documentation/TechnologyOverviews.json",
  TECHNOLOGY_OVERVIEWS_INDEX_JSON: "https://developer.apple.com/tutorials/data/index/technologyoverviews",
  SAMPLE_CODE_JSON: "https://developer.apple.com/tutorials/data/documentation/SampleCode.json",
  SAMPLE_CODE_INDEX_JSON: "https://developer.apple.com/tutorials/data/index/samplecode",
  DESIGN: "https://developer.apple.com/design/",
  DESIGN_RESOURCES: "https://developer.apple.com/design/resources/",
  DESIGN_HIG_JSON: "https://developer.apple.com/tutorials/data/design/human-interface-guidelines.json"
};
const WWDC_URLS = {
  BASE: "https://developer.apple.com/videos",
  TOPICS: "https://developer.apple.com/videos/topics/",
  YEAR_BASE: "https://developer.apple.com/videos/wwdc",
  PLAY_BASE: "https://developer.apple.com/videos/play/wwdc",
  // URL builders
  getYearUrl: (year) => `https://developer.apple.com/videos/wwdc${year}/`,
  getVideoUrl: (year, videoId) => `https://developer.apple.com/videos/play/wwdc${year}/${videoId}/`,
  getCodeUrl: (year, videoId) => `https://developer.apple.com/videos/play/wwdc${year}/${videoId}/code`,
  getTranscriptUrl: (year, videoId) => `https://developer.apple.com/videos/play/wwdc${year}/${videoId}/transcript`,
  getResourcesUrl: (year, videoId) => `https://developer.apple.com/videos/play/wwdc${year}/${videoId}/resources`,
  getTopicUrl: (topicId) => `https://developer.apple.com/videos/${topicId}/`
};
const WWDC_CONFIG = {
  // Year ranges
  EARLIEST_YEAR: 2014,
  CODE_TAB_INTRODUCED_YEAR: 2022,
  // WWDC22 introduced separate code tabs
  // Default limits
  DEFAULT_VIDEO_LIMIT: 50,
  DEFAULT_CODE_EXAMPLES_LIMIT: 30,
  DEFAULT_SEARCH_LIMIT: 20,
  DEFAULT_RELATED_VIDEOS_LIMIT: 15,
  DEFAULT_TOPIC_VIDEOS_LIMIT: 20,
  // Maximum limits
  MAX_VIDEO_LIMIT: 200,
  MAX_CODE_EXAMPLES_LIMIT: 100,
  MAX_SEARCH_LIMIT: 100,
  MAX_RELATED_VIDEOS_LIMIT: 50,
  MAX_TOPIC_VIDEOS_LIMIT: 100,
  // Processing limits
  MIN_CODE_LENGTH: 10,
  // Minimum code length to consider valid
  MAX_CONTEXT_MATCHES: 3,
  // Maximum matches per video in search results
  MAX_TOPIC_VIDEOS_FOR_SCORING: 10,
  // Maximum videos to load for similarity scoring
  // Cache TTL for WWDC data (in milliseconds)
  CACHE_TTL: 60 * 60 * 1e3
  // 1 hour - the data is read from disk; this only saves re-reading and re-parsing it
};
const WWDC_DATA = {
  VERSION: "v2",
  URL: "https://github.com/Emasoft/apple-docs-wwdc-data/releases/download/v2/wwdc-data.tar.gz",
  SHA256: "9e436884c29acb8ccef0b1077bc0713e1d380be513ba174cbf865fa7f17bc3bb",
  DIR_ENV: "DOCS_LIBRARIAN_WWDC_DATA_DIR",
  MARKER_FILE: ".complete",
  // WHY 5 min: a one-off ~11 MB download on a possibly slow link, not an API call.
  DOWNLOAD_TIMEOUT_MS: 5 * 60 * 1e3
};
const ERROR_MESSAGES = {
  INVALID_URL: "URL must be from developer.apple.com",
  FETCH_FAILED: "Failed to fetch data from Apple Developer Documentation",
  PARSE_FAILED: "Failed to parse response data",
  NOT_FOUND: "Documentation not found (404). This URL may have been moved or removed.",
  TIMEOUT: "Request timed out. Please try again later.",
  NETWORK_ERROR: "Network error occurred. Please check your connection.",
  RATE_LIMITED: "Request rate limit exceeded. Please wait before trying again.",
  API_ERROR: "API error occurred while processing the request.",
  CACHE_ERROR: "Cache operation failed, but the request will continue.",
  VALIDATION_ERROR: "Input validation failed. Please check your parameters.",
  SERVICE_UNAVAILABLE: "Apple Developer Documentation service is temporarily unavailable."
};
export {
  API_LIMITS,
  APPLE_SDK_MAX_CONCURRENT_PAGE_FETCHES,
  APPLE_SDK_MAX_PAGES,
  APPLE_SDK_RESPONSE_CHAR_LIMIT,
  APPLE_URLS,
  ASSET_REFERENCE_TYPES,
  CACHE_ROOT_GITIGNORE_FILE,
  CACHE_SIZE,
  CACHE_TTL,
  CC_CHANGELOG_CACHE_DIR_ENV,
  CC_CHANGELOG_CACHE_DIR_NAME,
  CC_CHANGELOG_CACHE_KEEP_FRESH,
  CC_CHANGELOG_SEARCH_DEFAULT_LATEST,
  CC_DOCS_CHANGELOG_URL,
  CC_DOCS_CORPUS_CACHE_DIR_ENV,
  CC_DOCS_CORPUS_CACHE_DIR_NAME,
  CC_DOCS_FULL_MAX_BYTES,
  CC_DOCS_FULL_URL,
  CC_DOCS_FUZZY_RANK_CONFIG,
  CC_DOCS_MAX_ENCODED_QUERY_CHARS,
  CC_DOCS_QUERY_COST_CAP_CHARS,
  CC_DOCS_QUERY_RESERVE_CHARS,
  CC_DOCS_QUERY_RESPONSE_CEILING_CHARS,
  CC_DOCS_RECALL_CONFIG,
  CC_DOCS_REPORTS_DIR_ENV,
  CC_DOCS_REPORTS_SUBDIR,
  CC_DOCS_REPORT_SLUG_MAX_CHARS,
  CC_DOCS_RESPONSE_CHAR_LIMIT,
  CC_DOCS_RESPONSE_SEPARATOR,
  CC_DOCS_SEARCH_HEADER_PREFIX,
  CC_DOCS_SECTION_RANK_CONFIG,
  CC_EXTENDED_CHANGELOG_CACHE_DIR_ENV,
  CC_EXTENDED_CHANGELOG_CACHE_DIR_NAME,
  CC_EXTENDED_CHANGELOG_README_URL,
  CC_EXTENDED_CHANGELOG_RELEASES_BASE_URL,
  CC_EXTENDED_CHANGELOG_REPO_URL,
  DESIGN_DOCS_CACHE_DIR_NAME,
  DOCS_LIBRARIAN_CACHE_DIR_ENV,
  DOCS_LIBRARIAN_CACHE_DIR_NAME,
  DOCS_LIBRARIAN_CACHE_MAX_AGE_DEFAULT_S,
  DOCS_LIBRARIAN_CACHE_MAX_AGE_ENV,
  ERROR_MESSAGES,
  HTTP_BODY_MAX_BYTES,
  JEV_CONFIG,
  LEGACY_CLEANUP_MARKER_FILE,
  LLM_EXT_CONFIG,
  PASS2_PAYLOAD_CAP_BYTES,
  PROCESSING_LIMITS,
  RANKING_CONFIG,
  RATE_LIMIT,
  REPORTS_CACHE_DIR_NAME,
  REQUEST_CONFIG,
  SAFARI_USER_AGENTS,
  SAFARI_USER_AGENT_CATEGORIES,
  SAFARI_USER_AGENT_UTILS,
  SEARCH_DEPTH_LIMITS,
  STDIN_EOF_BACKSTOP_MS,
  WIDE_RECALL_CONFIG,
  WWDC_CONFIG,
  WWDC_DATA,
  WWDC_DATA_CACHE_DIR_NAME,
  WWDC_RANK_CONFIG,
  WWDC_URLS
};
