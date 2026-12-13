// The misspelling below sits inside the user's verbatim quote; quotes are never corrected.
// cspell:ignore comfusing
/**
 * Configuration constants for Apple Docs MCP
 */

// API Limits
export const API_LIMITS = {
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
  MAX_REFERENCES_LIMIT: 50,
} as const;

// Search Depth Configuration
export const SEARCH_DEPTH_LIMITS = {
  shallow: 5,
  medium: 10,
  deep: 15,
} as const;

// Cache TTL Configuration (in milliseconds)
export const CACHE_TTL = {
  API_DOCS: 30 * 60 * 1000,      // 30 minutes
  SEARCH_RESULTS: 10 * 60 * 1000, // 10 minutes
  FRAMEWORK_INDEX: 60 * 60 * 1000, // 1 hour
  TECHNOLOGIES: 2 * 60 * 60 * 1000, // 2 hours
  UPDATES: 30 * 60 * 1000, // 30 minutes
  SAMPLE_CODE: 2 * 60 * 60 * 1000, // 2 hours
  TECHNOLOGY_OVERVIEWS: 2 * 60 * 60 * 1000, // 2 hours
  DESIGN_CONTENT: 2 * 60 * 60 * 1000, // 2 hours
  DESIGN_RESOURCES: 2 * 60 * 60 * 1000, // 2 hours
  JEV_SCORES: 60 * 60 * 1000, // 1 hour
} as const;

// Cache Size Configuration
export const CACHE_SIZE = {
  API_DOCS: 500,
  SEARCH_RESULTS: 200,
  FRAMEWORK_INDEX: 100,
  TECHNOLOGIES: 50,
  UPDATES: 100,
  SAMPLE_CODE: 100,
  TECHNOLOGY_OVERVIEWS: 100,
  DESIGN_CONTENT: 100,
  DESIGN_RESOURCES: 20,
  JEV_SCORES: 5000,

  // Default cache configuration
  DEFAULT_CACHE_SIZE: 1000,
  DEFAULT_CACHE_TTL: 30 * 60 * 1000, // 30 minutes
} as const;

// Jev semantic selection (src/utils/jev-select.ts). Env vars are read at CALL time, not import time.
export const JEV_CONFIG = {
  ENABLE_ENV: 'DOCS_LIBRARIAN_JEV_RERANK',
  PROVIDER_ENV: 'DOCS_LIBRARIAN_JEV_PROVIDER',
  GATEWAY_URL_ENV: 'JEV_GATEWAY_URL',
  // OpenRouter URL is the jevgrep 0.6.0 one (the local jgrep fork 0.4.0 still has /api/alpha/decisions).
  PROVIDERS: {
    typesafe: { url: 'https://api.typesafe.ai/v1/systemone', model: 'jev-latest', keyEnv: 'TYPESAFE_API_KEY' },
    openrouter: { url: 'https://openrouter.ai/api/v1/systemone', model: '~typesafe/jev-latest', keyEnv: 'OPENROUTER_API_KEY' },
    gateway: { url: '', model: 'jev-latest', keyEnv: 'JEV_GATEWAY_API_KEY' }, // url comes from GATEWAY_URL_ENV
  },
  APP_TITLE: 'apple-docs-mcp', // X-Title header (OpenRouter attribution)
  BATCH_SIZE: 16, // rows per request (one question each: 16 pairs, under the 64-pair request limit)
  MAX_CONCURRENT_BATCHES: 16, // in-flight Jev requests; larger candidate sets run in waves behind this semaphore
  MAX_CANDIDATES: 256, // classic recall width (WWDC limit cap); the relevance route scores up to WIDE_RECALL_CONFIG.MAX_CANDIDATES
  BATCH_DEADLINE_MS: 15000, // per batch, INCLUDING retries
  ATTEMPT_TIMEOUT_MS: 10000,
  MAX_RETRIES: 4,
  RETRY_BASE_MS: 500,
  RETRY_CAP_MS: 30000,
  DEFAULT_MAX_RESULTS: 5, // maxResults when the caller omits it
  MAX_RESULTS: 20, // upper bound of maxResults (list-style queries: members, methods)
  RELATIVE_CUTOFF: 0.5, // drop rows scoring below this fraction of the top score
  MAX_GAP: 0.25, // stop at a gap this large between consecutive sorted scores
  NO_STRONG_MATCH: 0.3, // top score below this: return only the best row, labelled
  WEAK_MATCH: 0.5, // best score below this (but not NO_STRONG_MATCH): results are labelled weak (eval: Apple noise 0.28-0.41, lowest kept target 0.55)
  DEFAULT_PRICE_PER_MTOK: 0.042, // USD per million input tokens (jgrep default); used only when the provider reports no cost
} as const;

// Ranking route of the search tools: 'classic' = the original behaviour (byte-identical), 'relevance' = wide recall + Jev.
// Precedence: tool argument, then ENV, then the per-tool default (flipped only on the comparison-harness verdict).
export const RANKING_CONFIG = {
  // relevance is the default: it never ranked the expected result worse than classic (41 examples; docs 3 better/0 worse/19 same, WWDC 14/0/5), see reports/eval/20261002_012902+0200-routes-ABCD-full.md
  DEFAULT_DOCS: 'relevance',
  DEFAULT_WWDC: 'relevance',
  ENV: 'DOCS_LIBRARIAN_RANKING',
} as const;

// Wide-recall (relevance route with select) budgets. One deadline bounds the whole tool call.
export const WIDE_RECALL_CONFIG = {
  DEADLINE_MS: 120000,
  MAX_SUBQUERIES: 6,
  EXPAND_TOP_K: 5,
  MAX_CANDIDATES: 1024, // = 64 Jev batches; the caller's own ranking decides which survive the cut
  MAX_IDENTIFIERS: 3, // identifier-like query tokens searched alone; more would crowd out the content-word sub-queries
  POOL_BREAKDOWN_SHOWN: 4, // origins named in the pool line before the rest collapse into "N more origins"
  // conformsTo is left out on purpose: its targets (Equatable, Hashable) are noise, not related types.
  RELATED_SECTIONS: ['inheritedBy', 'conformingTypes', 'inheritsFrom'],
  // Words that carry no API meaning in a natural-language request; "ios"/"macos" are filters Apple cannot apply.
  FILLER:
    'a an the and or of to in on for with how what is are be my your using use into from at by about all apple docs ' +
    'documentation show me find get do automatically ios macos app apps api apis',
} as const;

// Claude Code docs search, pass 2: cap on the summed serialised row bytes of one pass-2 pool, checked before any
// request so an unexpectedly huge selection is an explicit error, never a silent slice. A picked round number, not
// a provider limit: 4 MiB is 2.02x the worst measured 5-page selection (2,072,555 B, 8a re-measurement with the final row); see
// design/tasks/WXJTXCAY-inc8-work-order.md D3. Tunable.
export const PASS2_PAYLOAD_CAP_BYTES = 4 * 1024 * 1024;

// Claude Code docs search: cap on the CHARACTERS (JS string .length, UTF-16 code units, an assumption about how
// Claude Code counts) of one assembled response. Claude Code saves a tool result above 50,000 characters to a file
// (and warns at 10,000 tokens, limit 25,000); at <= 0.5 tokens per character the character threshold is reached first
// (work order design/tasks/WXJTXCAY-inc8-work-order.md D7, measurement M6). The assembler derives the unit budget from
// this limit minus the rendered fixed parts and the listing of all units; CC_DOCS_QUERY_RESERVE_CHARS below is used only by the query preflight.
export const CC_DOCS_RESPONSE_CHAR_LIMIT = 50_000;

// Claude Code docs query ceiling (TRDD-WXJTXCAY inc 9b/9c; kept by TRDD-FG8GXGEF Part 3c): characters of the response assumed NOT to
// be the query line. Part 3c replaced the assembled 50,000-character response with a short inline answer (at most 20 listing
// lines of about 700 characters, the changelog pointer and one best window of at most 12 KB), so the reserve is generous and the
// limit actually enforced is the cost cap CC_DOCS_QUERY_COST_CAP_CHARS below; the changelog search tools share the same limit.
export const CC_DOCS_QUERY_RESERVE_CHARS = 25_000;

/** First line of a Claude Code docs search response is this prefix followed by the JSON-encoded query. */
export const CC_DOCS_SEARCH_HEADER_PREFIX = 'Claude Code docs search: ';

/** Joins the chunks of a Claude Code docs search response. */
export const CC_DOCS_RESPONSE_SEPARATOR = '\n\n';

// Longest JSON-encoded query (JSON.stringify(query).length) the response can hold: the response limit minus the reserve
// for everything that is not the query line, minus the header prefix and the separator that follows the header. This is
// the CEILING derived from the response size; the limit actually enforced and printed is CC_DOCS_MAX_ENCODED_QUERY_CHARS below.
export const CC_DOCS_QUERY_RESPONSE_CEILING_CHARS =
  CC_DOCS_RESPONSE_CHAR_LIMIT - CC_DOCS_QUERY_RESERVE_CHARS - CC_DOCS_RESPONSE_SEPARATOR.length - CC_DOCS_SEARCH_HEADER_PREFIX.length;

// User decision Q9 of TRDD-WXJTXCAY (card "User decisions" item 4): "cap the query at about 2,000 characters". WHY: the query
// is embedded in every Jev request statement (about 21 requests for a search at the default maxPages 5, about 74 in the worst
// case at that default; maxPages up to 20 raises the worst case), so a long
// query multiplies the size and cost of every request. Counted as JSON-encoded length, the same unit as the preflight.
export const CC_DOCS_QUERY_COST_CAP_CHARS = 2_000;

// The one number the preflight enforces and the query description prints: the smaller of the cost cap and the response
// ceiling. WHY here and not in the assembler: the zod schema and the tool definition print it into the query description
// and must not import the assembler.
export const CC_DOCS_MAX_ENCODED_QUERY_CHARS = Math.min(CC_DOCS_QUERY_COST_CAP_CHARS, CC_DOCS_QUERY_RESPONSE_CEILING_CHARS);

// Apple SDK release-notes tool (TRDD-U2RD1RG6 increment 3). WHY 20: every selected page is one request (a call costs 1 + k
// requests) and one response carries 50,000 characters, so more pages could never be shown; a larger `latest` or a
// selection of more pages is an error, never clamped.
export const APPLE_SDK_MAX_PAGES = 20;
/** How many selected Apple release-notes pages may be in flight at once. */
export const APPLE_SDK_MAX_CONCURRENT_PAGE_FETCHES = 4;
/** Character limit of one get_apple_sdk_changelog response; a page section is never cut, pages that do not fit are listed with a ready call. */
export const APPLE_SDK_RESPONSE_CHAR_LIMIT = 50_000;

// Claude Code changelog page (work order design/tasks/WXJTXCAY-inc8-work-order.md D4). WHY a constant: the search
// handler never fetches or scores it in pass 2 (it is huge and has its own planned tool, TRDD-WVPL9C17); when pass 1
// selects it, the response carries only a pointer line with its pass-1 score.
export const CC_DOCS_CHANGELOG_URL = 'https://code.claude.com/docs/en/changelog.md';

// Extended changelog (TRDD-JCCVRHSP): Piebald-AI/real-claude-code-changelog, CC BY 4.0, not affiliated with Anthropic. Quoting it requires a link back to the repository.
export const CC_EXTENDED_CHANGELOG_README_URL = 'https://raw.githubusercontent.com/Piebald-AI/real-claude-code-changelog/refs/heads/main/README.md';
/** Base of the per-release files (releases/X.Y.Z.md); the version is appended and always comes from the strict X.Y.Z grammar, never from the README's link text. */
export const CC_EXTENDED_CHANGELOG_RELEASES_BASE_URL = 'https://raw.githubusercontent.com/Piebald-AI/real-claude-code-changelog/refs/heads/main/releases/';
export const CC_EXTENDED_CHANGELOG_REPO_URL = 'https://github.com/Piebald-AI/real-claude-code-changelog';

// WHY one cache root (user orders 2026-12-03, verbatim): "make also sure that not even the plugin data folder is used, since that
// would bloat the ~/.claude folder needlessly, instead use an external folder that can be easily clean up, like
// `~/.docs-librarian-cache` or similar. do not include the apple word, since it must work for all documents (apple, claude code,
// and more in the future)", "existing setups must be migrated or cleaned up automatically by some script. do not keep useless
// legacy env vars around, it is comfusing." and "i said it wrong: the folder with the docs-librarian-cache must be under the .cache/
// folder of the home, not directly in the home of the user." Every cache of every document source lives under this one folder
// (deleting it clears them all); nothing reads CLAUDE_PLUGIN_DATA, XDG_CACHE_HOME or a platform cache folder any more.
/** Env override of the cache root; must be an absolute path. */
export const DOCS_LIBRARIAN_CACHE_DIR_ENV = 'DOCS_LIBRARIAN_CACHE_DIR';
/** Default cache root: <home>/.cache/docs-librarian-cache on every platform; this is the last folder name. */
export const DOCS_LIBRARIAN_CACHE_DIR_NAME = 'docs-librarian-cache';
/**
 * The env var names of the old APPLE_DOCS_MCP_ prefix. They are NOT read any more; the server only warns once at startup when
 * one of them is set (src/utils/legacy-env.ts). WHY: USER decision 2026-12-03, option "Rename all, no aliases (Recommended)":
 * every APPLE_DOCS_MCP_* variable became DOCS_LIBRARIAN_* with the same suffix and the old names are not read at all
 * (earlier order: "do not keep useless legacy env vars around, it is comfusing"). The warning exists because a silent
 * ignore would leave a user with a stale export wondering why their setting stopped working.
 */
export const LEGACY_ENV_PREFIX = 'APPLE_DOCS_MCP_';
/** The new prefix of the same variables (the suffix is unchanged). */
export const CURRENT_ENV_PREFIX = 'DOCS_LIBRARIAN_';
export const LEGACY_ENV_NAMES = [
  'APPLE_DOCS_MCP_JEV_RERANK',
  'APPLE_DOCS_MCP_JEV_PROVIDER',
  'APPLE_DOCS_MCP_RANKING',
  'APPLE_DOCS_MCP_WWDC_DATA_DIR',
  'APPLE_DOCS_MCP_REPORTS_DIR',
  'APPLE_DOCS_MCP_CACHE_MAX_BYTES',
  'APPLE_DOCS_MCP_JEV_LIVE',
  'APPLE_DOCS_MCP_CC_EXTENDED_CHANGELOG_CACHE_DIR',
  'APPLE_DOCS_MCP_CC_DOCS_CORPUS_CACHE_DIR',
  'APPLE_DOCS_MCP_CC_CHANGELOG_CACHE_DIR',
  'APPLE_DOCS_MCP_CACHE_DIR',
] as const;
/** Subfolder of the cache root for the Apple Design downloads. */
export const DESIGN_DOCS_CACHE_DIR_NAME = 'design-docs';
/** Subfolder of the cache root for the WWDC data (<root>/wwdc-data/<version>). */
export const WWDC_DATA_CACHE_DIR_NAME = 'wwdc-data';
/** Subfolder of the cache root for the default-location search reports. */
export const REPORTS_CACHE_DIR_NAME = 'reports';
/** Marker file in the cache root: the legacy-cache cleanup has run (legacy-cache-cleanup.ts). */
export const LEGACY_CLEANUP_MARKER_FILE = '.legacy-cleanup-done';
/**
 * How long downloaded data may stay on disk (TRDD-3RYA5WEJ). Owner rule 2026-12-12 (verbatim): "verify that everything that is data
 * and docs that is downloadable for the web at runtime is not stored on disk for more than 1 hour and that it is not tracked or
 * scanned." The sweep (src/utils/cache-sweep.ts) runs at the start of every command and deletes what is older. The env var takes
 * whole seconds; a larger number keeps the data longer. 0, a negative, a fraction or any other text is ignored (default used).
 */
export const DOCS_LIBRARIAN_CACHE_MAX_AGE_ENV = 'DOCS_LIBRARIAN_CACHE_MAX_AGE_S';
export const DOCS_LIBRARIAN_CACHE_MAX_AGE_DEFAULT_S = 3600;
/** The file in the cache root that makes it ignore itself in git (and in scanners that honour .gitignore). */
export const CACHE_ROOT_GITIGNORE_FILE = '.gitignore';

// WHY 4 (user directive 3, TRDD-WVPL9C17): the newest 4 changelog versions are often edited in the days after a release, so
// they are never written to the cache and are always parsed from a page downloaded in the same call.
export const CC_CHANGELOG_CACHE_KEEP_FRESH = 4;
/** Directory name of the per-version changelog cache under the cache root. */
export const CC_CHANGELOG_CACHE_DIR_NAME = 'cc-changelog';
/** Env override of the whole changelog cache directory (tests/setup.ts points it at a temp dir; the cacheDir option wins). */
export const CC_CHANGELOG_CACHE_DIR_ENV = 'DOCS_LIBRARIAN_CC_CHANGELOG_CACHE_DIR';

/** Directory name of the extended changelog cache; never the official cache directory (TRDD-JCCVRHSP). */
export const CC_EXTENDED_CHANGELOG_CACHE_DIR_NAME = 'cc-changelog-extended';
/** Env override of the whole extended changelog cache directory (the cacheDir option wins). */
export const CC_EXTENDED_CHANGELOG_CACHE_DIR_ENV = 'DOCS_LIBRARIAN_CC_EXTENDED_CHANGELOG_CACHE_DIR';

// WHY 50: search_claude_code_changelog searches the newest 50 version blocks unless the caller widens the scope. Measured
// 2026-10-27: 50 versions are 74 scoring windows, about USD 0.0056 per search; all 432 versions are 458 windows, about USD
// 0.0128. User directive 4 asks not to check every block every time. The user may change this number.
export const CC_CHANGELOG_SEARCH_DEFAULT_LATEST = 50;

// Claude Code docs corpus for the fuzzy page pre-filter (src/tools/cc-docs/docs-corpus.ts, TRDD-FG8GXGEF). llms-full.txt is the
// whole documentation in one file (11.1 MB on 2026-11-29); the whole file (llms-full.txt) and its meta.json are cached on disk.
export const CC_DOCS_FULL_URL = 'https://code.claude.com/docs/llms-full.txt';
// WHY 32 MiB: about 3x the size on 2026-11-29, so growth never trips the cap, while a runaway response still stops.
export const CC_DOCS_FULL_MAX_BYTES = 32 * 1024 * 1024;
/** Directory name of the docs corpus (heading map) cache under the cache root. */
export const CC_DOCS_CORPUS_CACHE_DIR_NAME = 'cc-docs-corpus';
/** Env override of the whole docs corpus cache directory (tests/setup.ts points it at a temp dir; the cacheDir option wins). */
export const CC_DOCS_CORPUS_CACHE_DIR_ENV = 'DOCS_LIBRARIAN_CC_DOCS_CORPUS_CACHE_DIR';

// Field-weighted BM25 ranker over the docs pages (src/tools/cc-docs/docs-fuzzy-rank.ts). WHY these weights (user spec,
// TRDD-FG8GXGEF): the page title and its file name say what the page is about, headings say what it contains, the index
// summary and topic path are looser. Typo and prefix tolerance reuse WWDC_RANK_CONFIG (same measured values).
export const CC_DOCS_FUZZY_RANK_CONFIG = {
  WEIGHTS: { title: 6, slug: 5, headings: 3, summary: 2, topics: 1 },
  K1: 1.2, // BM25 term-frequency saturation
  B: 0.75, // BM25 field-length normalisation
} as const;

// Field-weighted BM25 ranker over the docs SECTIONS (rankDocsSections in docs-fuzzy-rank.ts, TRDD-FG8GXGEF Part 1b). These are
// INITIAL values, taken from the page weights and the card's decisions; the Part 2 measurement on the labelled queries sets
// the final ones. A section's own heading outweighs everything else because the section is what the reader lands on; the
// page title and file name are shared by every section of a page, so they only break ties between pages.
export const CC_DOCS_SECTION_RANK_CONFIG = {
  WEIGHTS: { heading: 6, pageTitle: 2, slug: 2, body: 1, summary: 1, topics: 0.5 },
  K1: 1.2, // BM25 term-frequency saturation
  B: 0.75, // BM25 field-length normalisation
} as const;

// Claude Code docs recall (cc-docs-recall.ts, TRDD-FG8GXGEF Part 3a): the union of the Jev heading-page pass and the BM25
// section ranker. Values from the Part 2 measurement (run 2, arm U: found 20 of 20 labelled sections, hit@1 16 of 20, median
// 3410 characters read). PAGES: pages kept by plain top-N of the page scores (no precision cut: that was the root bug of the
// card). BM25_SECTIONS: sections the BM25 side adds to the pool; 0 turns the BM25 side off. MAX_PAGES: the upper bound of the tool
// parameter maxPages until a larger page count is measured (Part 3c; the measured best is PAGES).
export const CC_DOCS_RECALL_CONFIG = {
  PAGES: 3,
  BM25_SECTIONS: 20,
  MAX_PAGES: 10,
} as const;

// Claude Code docs search report files (cc-docs-report.ts, TRDD-FG8GXGEF Part 3c). Directory order: the reportsDir call argument, this env var,
// $CLAUDE_PROJECT_DIR/reports_dev/<subdir>, then <cache root>/reports/<subdir> (never process.cwd(): an MCP server's cwd can be
// a plugin cache that an update wipes; never the plugin data folder, see DOCS_LIBRARIAN_CACHE_DIR_NAME). The slug is cut to the max length.
// Reports are deleted in two ways: pruneReports keeps the newest CC_DOCS_REPORTS_KEEP of the two default folders, and the age sweep
// (src/utils/cache-sweep.ts) deletes the report files of both default folders older than DOCS_LIBRARIAN_CACHE_MAX_AGE_S. A folder
// given by the reportsDir argument or this env var is never pruned or swept.
export const CC_DOCS_REPORTS_DIR_ENV = 'DOCS_LIBRARIAN_REPORTS_DIR';
export const CC_DOCS_REPORTS_SUBDIR = 'cc-docs-search';
export const CC_DOCS_REPORT_SLUG_MAX_CHARS = 60;

// WWDC relevance ranking (src/tools/wwdc/wwdc-rank.ts); values come from the measured prototype v4 in
// reports/advisor/20261002_001347+0200-search-quality-advice.md (Appendix A).
export const WWDC_RANK_CONFIG = {
  WEIGHTS: { title: 6, topics: 2, code: 1.5, transcript: 1 }, // field weights: a title hit outranks a transcript hit
  K1: 1.2, // BM25 term-frequency saturation
  B: 0.75, // BM25 length normalisation
  MAX_EVIDENCE: 3, // evidence snippets per video
  FIELD_SATURATION: 0.5, // title/topic hits saturate fast: a repeated title word adds little
  PHRASE_BONUS_TITLE: 1.5, // whole query as one phrase in the title
  PHRASE_BONUS_BODY: 1.2, // whole query as one phrase in transcript or code
  VOCAB_MIN_LEN: 4, // shorter words are not typo-tolerance candidates
  TYPO_MIN_LEN: 5, // terms shorter than this must match exactly (one edit on a short word is a different word)
  PREFIX_MIN_LEN: 4, // terms of this length or more also match as a prefix of a longer word
  PREFIX_SUFFIX_MAX: 3, // ... with at most this many extra characters (plural, -ing, -ed)
} as const;

// Safari User-Agent Constants
// Comprehensive collection of real Safari User-Agent strings covering different macOS versions and architectures
export const SAFARI_USER_AGENTS = [
  // macOS Monterey (12.x) + Safari 15.x - 3 versions
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 12_7_6) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.6.1 Safari/605.1.15', // Intel Mac, macOS 12.7.6, Safari 15.6.1
  'Mozilla/5.0 (Macintosh; arm64 Mac OS X 12_7_5) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.6.1 Safari/605.1.15', // Apple Silicon Mac, macOS 12.7.5, Safari 15.6.1
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 12_7_4) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.6.1 Safari/605.1.15', // Intel Mac, macOS 12.7.4, Safari 15.6.1

  // macOS Ventura (13.x) + Safari 16.x - 5 versions
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 13_7_1) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6.1 Safari/605.1.15', // Intel Mac, macOS 13.7.1, Safari 16.6.1
  'Mozilla/5.0 (Macintosh; arm64 Mac OS X 13_7_0) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6.1 Safari/605.1.15', // Apple Silicon Mac, macOS 13.7.0, Safari 16.6.1
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 13_6_9) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6.1 Safari/605.1.15', // Intel Mac, macOS 13.6.9, Safari 16.6.1
  'Mozilla/5.0 (Macintosh; arm64 Mac OS X 13_6_8) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6.1 Safari/605.1.15', // Apple Silicon Mac, macOS 13.6.8, Safari 16.6.1
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 13_6_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6.1 Safari/605.1.15', // Intel Mac, macOS 13.6.7, Safari 16.6.1

  // macOS Sonoma (14.x) + Safari 17.x - 8 versions
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_7_1) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6.1 Safari/605.1.15', // Intel Mac, macOS 14.7.1, Safari 17.6.1
  'Mozilla/5.0 (Macintosh; arm64 Mac OS X 14_7_1) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6.1 Safari/605.1.15', // Apple Silicon Mac, macOS 14.7.1, Safari 17.6.1
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_6_1) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6.1 Safari/605.1.15', // Intel Mac, macOS 14.6.1, Safari 17.6.1
  'Mozilla/5.0 (Macintosh; arm64 Mac OS X 14_6_1) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6.1 Safari/605.1.15', // Apple Silicon Mac, macOS 14.6.1, Safari 17.6.1
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15', // Intel Mac, macOS 14.5, Safari 17.5
  'Mozilla/5.0 (Macintosh; arm64 Mac OS X 14_5) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15', // Apple Silicon Mac, macOS 14.5, Safari 17.5
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_4_1) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4.1 Safari/605.1.15', // Intel Mac, macOS 14.4.1, Safari 17.4.1
  'Mozilla/5.0 (Macintosh; arm64 Mac OS X 14_4_1) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4.1 Safari/605.1.15', // Apple Silicon Mac, macOS 14.4.1, Safari 17.4.1

  // macOS Sequoia (15.x) + Safari 18.x - 6 versions
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 15_1) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15', // Intel Mac, macOS 15.1, Safari 18.1
  'Mozilla/5.0 (Macintosh; arm64 Mac OS X 15_1) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15', // Apple Silicon Mac, macOS 15.1, Safari 18.1
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 15_0_1) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0.1 Safari/605.1.15', // Intel Mac, macOS 15.0.1, Safari 18.0.1
  'Mozilla/5.0 (Macintosh; arm64 Mac OS X 15_0_1) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0.1 Safari/605.1.15', // Apple Silicon Mac, macOS 15.0.1, Safari 18.0.1
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 15_0) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15', // Intel Mac, macOS 15.0, Safari 18.0
  'Mozilla/5.0 (Macintosh; arm64 Mac OS X 15_0) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15', // Apple Silicon Mac, macOS 15.0, Safari 18.0

  // macOS 26 Beta + Safari 19.x Beta - 3 versions
  'Mozilla/5.0 (Macintosh; arm64 Mac OS X 26_0) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Safari/605.1.15', // Apple Silicon Mac, macOS 26.0 Beta, Safari 19.0 Beta
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 26_0) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Safari/605.1.15', // Intel Mac, macOS 26.0 Beta, Safari 19.0 Beta
  'Mozilla/5.0 (Macintosh; arm64 Mac OS X 26_1) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.1 Safari/605.1.15', // Apple Silicon Mac, macOS 26.1 Beta, Safari 19.1 Beta
] as const;

// Categorized Safari User-Agent groups for easy selection
export const SAFARI_USER_AGENT_CATEGORIES = {
  monterey: SAFARI_USER_AGENTS.slice(0, 3),    // macOS 12.x + Safari 15.x
  ventura: SAFARI_USER_AGENTS.slice(3, 8),     // macOS 13.x + Safari 16.x
  sonoma: SAFARI_USER_AGENTS.slice(8, 16),     // macOS 14.x + Safari 17.x
  sequoia: SAFARI_USER_AGENTS.slice(16, 22),   // macOS 15.x + Safari 18.x
  beta: SAFARI_USER_AGENTS.slice(22, 25),      // macOS 26.x + Safari 19.x Beta
} as const;

// User-Agent validation and utility functions
export const SAFARI_USER_AGENT_UTILS = {
  // Regular expression to validate Safari User-Agent format
  SAFARI_UA_REGEX: /^Mozilla\/5\.0 \(Macintosh; (Intel|arm64) Mac OS X (\d+)_(\d+)(?:_(\d+))?\) AppleWebKit\/([\d.]+) \(KHTML, like Gecko\) Version\/([\d.]+) Safari\/([\d.]+)$/,

  /**
   * Validates if a User-Agent string is a valid Safari format
   * @param userAgent - The User-Agent string to validate
   * @returns boolean indicating if the format is valid
   */
  isValidSafariUserAgent: (userAgent: string): boolean => {
    return SAFARI_USER_AGENT_UTILS.SAFARI_UA_REGEX.test(userAgent);
  },

  /**
   * Extracts architecture from User-Agent string
   * @param userAgent - The User-Agent string
   * @returns 'Intel' | 'Apple Silicon' | null
   */
  getArchitecture: (userAgent: string): 'Intel' | 'Apple Silicon' | null => {
    const match = userAgent.match(SAFARI_USER_AGENT_UTILS.SAFARI_UA_REGEX);
    if (!match) {
      return null;
    }
    return match[1] === 'Intel' ? 'Intel' : 'Apple Silicon';
  },

  /**
   * Extracts macOS version from User-Agent string
   * @param userAgent - The User-Agent string
   * @returns string representation of macOS version (e.g., "14.7.1")
   */
  getMacOSVersion: (userAgent: string): string | null => {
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
  getSafariVersion: (userAgent: string): string | null => {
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
  getRandomUserAgent: (): string => {
    const randomIndex = Math.floor(Math.random() * SAFARI_USER_AGENTS.length);
    return SAFARI_USER_AGENTS[randomIndex];
  },

  /**
   * Gets a random Safari User-Agent from a specific category
   * @param category - The category to select from
   * @returns A random Safari User-Agent string from the specified category
   */
  getRandomUserAgentFromCategory: (category: keyof typeof SAFARI_USER_AGENT_CATEGORIES): string => {
    const userAgents = SAFARI_USER_AGENT_CATEGORIES[category];
    const randomIndex = Math.floor(Math.random() * userAgents.length);
    return userAgents[randomIndex];
  },
} as const;

// Request Configuration
export const REQUEST_CONFIG = {
  // WHY 60s (was 30s): the per-request deadline covers the whole retry sequence, and real
  // search latency is 5-25s; a CPU peak stalling the event loop for several seconds must not
  // abort a legitimate in-flight client request.
  TIMEOUT: 60000, // 60 seconds
  MAX_RETRIES: 3,
  RETRY_DELAY: 1000, // 1 second
  MAX_CONCURRENT_REQUESTS: 5,
  USER_AGENT: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36',

  // Default Safari User-Agent (latest stable)
  DEFAULT_SAFARI_USER_AGENT: SAFARI_USER_AGENTS[19], // macOS 15.1, Safari 18.1, Apple Silicon
} as const;

// stdin-EOF forced-exit backstop (src/index.ts). WHY derived from the wide-recall deadline + TIMEOUT: the longest
// legitimate tool call is the relevance route with select (WIDE_RECALL_CONFIG.DEADLINE_MS, many sequential
// requests); the backstop must stay strictly longer than it plus one in-flight per-request deadline, so it cannot
// cut a call that is still within budget. It only arms after the client disconnects.
export const STDIN_EOF_BACKSTOP_MS = WIDE_RECALL_CONFIG.DEADLINE_MS + REQUEST_CONFIG.TIMEOUT;


// WHY a byte cap on every HTTP body read (TRDD-7L1FXKQU): response.text()/json() buffer the whole body, and the request
// timeout used to be cleared once headers arrived, so a stalled or oversized body could hang a tool call or grow memory
// without bound. 32 MiB is far above any Apple JSON/HTML page the client reads and still bounded.
export const HTTP_BODY_MAX_BYTES = 32 * 1024 * 1024;

// Rate Limiting Configuration
export const RATE_LIMIT = {
  MAX_REQUESTS_PER_MINUTE: 100,
  WINDOW_MS: 60000, // 1 minute
} as const;

// Processing Limits Configuration
export const PROCESSING_LIMITS = {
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
  RESPONSE_TIME_GOOD_THRESHOLD: 1000,
  RESPONSE_TIME_MODERATE_THRESHOLD: 3000,
} as const;

// Reference types that are binary assets. Apple gives image, video and file assets no url and no title; a download
// asset (sample-code project archive) does carry a url, so callers drop an asset only when it also lacks a url.
export const ASSET_REFERENCE_TYPES: ReadonlySet<string> = new Set(['image', 'video', 'file', 'download']);

// Apple Developer URLs
export const APPLE_URLS = {
  BASE: 'https://developer.apple.com',
  SEARCH: 'https://developer.apple.com/search/',
  DOCUMENTATION: 'https://developer.apple.com/documentation/',
  TUTORIALS_DATA: 'https://developer.apple.com/tutorials/data/',
  TECHNOLOGIES_JSON: 'https://developer.apple.com/tutorials/data/documentation/technologies.json',
  UPDATES_JSON: 'https://developer.apple.com/tutorials/data/documentation/Updates.json',
  UPDATES_INDEX_JSON: 'https://developer.apple.com/tutorials/data/index/updates',
  TECHNOLOGY_OVERVIEWS_JSON: 'https://developer.apple.com/tutorials/data/documentation/TechnologyOverviews.json',
  TECHNOLOGY_OVERVIEWS_INDEX_JSON: 'https://developer.apple.com/tutorials/data/index/technologyoverviews',
  SAMPLE_CODE_JSON: 'https://developer.apple.com/tutorials/data/documentation/SampleCode.json',
  SAMPLE_CODE_INDEX_JSON: 'https://developer.apple.com/tutorials/data/index/samplecode',
  DESIGN: 'https://developer.apple.com/design/',
  DESIGN_RESOURCES: 'https://developer.apple.com/design/resources/',
  DESIGN_HIG_JSON: 'https://developer.apple.com/tutorials/data/design/human-interface-guidelines.json',
} as const;

// WWDC URLs
export const WWDC_URLS = {
  BASE: 'https://developer.apple.com/videos',
  TOPICS: 'https://developer.apple.com/videos/topics/',
  YEAR_BASE: 'https://developer.apple.com/videos/wwdc',
  PLAY_BASE: 'https://developer.apple.com/videos/play/wwdc',

  // URL builders
  getYearUrl: (year: string) => `https://developer.apple.com/videos/wwdc${year}/`,
  getVideoUrl: (year: string, videoId: string) => `https://developer.apple.com/videos/play/wwdc${year}/${videoId}/`,
  getCodeUrl: (year: string, videoId: string) => `https://developer.apple.com/videos/play/wwdc${year}/${videoId}/code`,
  getTranscriptUrl: (year: string, videoId: string) => `https://developer.apple.com/videos/play/wwdc${year}/${videoId}/transcript`,
  getResourcesUrl: (year: string, videoId: string) => `https://developer.apple.com/videos/play/wwdc${year}/${videoId}/resources`,
  getTopicUrl: (topicId: string) => `https://developer.apple.com/videos/${topicId}/`,
} as const;

// WWDC Configuration
export const WWDC_CONFIG = {
  // Year ranges
  EARLIEST_YEAR: 2014,
  CODE_TAB_INTRODUCED_YEAR: 2022, // WWDC22 introduced separate code tabs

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
  MIN_CODE_LENGTH: 10, // Minimum code length to consider valid
  MAX_CONTEXT_MATCHES: 3, // Maximum matches per video in search results
  MAX_TOPIC_VIDEOS_FOR_SCORING: 10, // Maximum videos to load for similarity scoring

  // Cache TTL for WWDC data (in milliseconds)
  CACHE_TTL: 60 * 60 * 1000, // 1 hour - the data is read from disk; this only saves re-reading and re-parsing it
} as const;

// WWDC data is optional: downloaded once, on first use of a WWDC tool, from a release asset of
// the data repo (a tar.gz whose top level holds index.json, by-year/, by-topic/, videos/ ...).
// SHA256 pins the exact asset.
export const WWDC_DATA = {
  VERSION: 'v2',
  URL: 'https://github.com/Emasoft/apple-docs-wwdc-data/releases/download/v2/wwdc-data.tar.gz',
  SHA256: '9e436884c29acb8ccef0b1077bc0713e1d380be513ba174cbf865fa7f17bc3bb',
  DIR_ENV: 'DOCS_LIBRARIAN_WWDC_DATA_DIR',
  MARKER_FILE: '.complete',
  // WHY 5 min: a one-off ~11 MB download on a possibly slow link, not an API call.
  DOWNLOAD_TIMEOUT_MS: 5 * 60 * 1000,
} as const;

// Error Messages
export const ERROR_MESSAGES = {
  INVALID_URL: 'URL must be from developer.apple.com',
  FETCH_FAILED: 'Failed to fetch data from Apple Developer Documentation',
  PARSE_FAILED: 'Failed to parse response data',
  NOT_FOUND: 'Documentation not found (404). This URL may have been moved or removed.',
  TIMEOUT: 'Request timed out. Please try again later.',
  NETWORK_ERROR: 'Network error occurred. Please check your connection.',
  RATE_LIMITED: 'Request rate limit exceeded. Please wait before trying again.',
  API_ERROR: 'API error occurred while processing the request.',
  CACHE_ERROR: 'Cache operation failed, but the request will continue.',
  VALIDATION_ERROR: 'Input validation failed. Please check your parameters.',
  SERVICE_UNAVAILABLE: 'Apple Developer Documentation service is temporarily unavailable.',
} as const;
