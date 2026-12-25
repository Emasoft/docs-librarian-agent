/**
 * Tool definitions for Apple Developer Documentation MCP Server
 */

import type { Tool } from '../types/tool-types.js';
import { searchFrameworkSymbolsTool } from './search-framework-symbols.js';
import {
  CC_DOCS_CHANGELOG_FROM_DATE_TEXT,
  CC_DOCS_CHANGELOG_FROM_TEXT,
  CC_DOCS_CHANGELOG_LATEST_TEXT,
  CC_DOCS_CHANGELOG_SEARCH_ALL_TEXT,
  CC_DOCS_CHANGELOG_SEARCH_LATEST_TEXT,
  CC_DOCS_CHANGELOG_SEARCH_FROM_DATE_TEXT,
  CC_DOCS_CHANGELOG_SEARCH_FROM_TEXT,
  CC_DOCS_CHANGELOG_SEARCH_CATEGORIES_TEXT,
  CC_DOCS_CHANGELOG_SEARCH_TAGS_TEXT,
  CC_DOCS_CHANGELOG_SEARCH_TO_DATE_TEXT,
  CC_DOCS_CHANGELOG_SEARCH_TO_TEXT,
  CC_DOCS_CHANGELOG_SEARCH_VERSION_TEXT,
  CC_DOCS_CHANGELOG_SEARCH_MAX_RESULTS_TEXT,
  CC_DOCS_CHANGELOG_SEARCH_SOURCE_TEXT,
  CC_DOCS_CHANGELOG_SEARCH_BADGES_TEXT,
  CC_DOCS_CHANGELOG_SEARCH_QUERY_TEXT,
  CC_DOCS_CHANGELOG_BADGES_TEXT,
  CC_DOCS_CHANGELOG_CATEGORIES_TEXT,
  CC_DOCS_CHANGELOG_PAGE_TEXT,
  CC_DOCS_CHANGELOG_SOURCE_TEXT,
  CC_DOCS_CHANGELOG_TAGS_TEXT,
  CC_DOCS_CHANGELOG_TO_DATE_TEXT,
  CC_DOCS_CHANGELOG_TO_TEXT,
  CC_DOCS_CHANGELOG_VERSION_TEXT,
  CC_DOCS_MAX_PAGES_TEXT,
  CC_DOCS_MAX_RESULTS_TEXT,
  CC_DOCS_QUERY_TEXT,
  CC_DOCS_REPORTS_DIR_TEXT,
  CC_DOCS_SECTION_ID_TEXT,
} from '../schemas/cc-docs.schema.js';
import { CC_DOCS_REPORTS_KEEP } from './cc-docs/cc-docs-report.js';
import {
  APPLE_SDK_FRAMEWORK_TEXT,
  APPLE_SDK_FROM_TEXT,
  APPLE_SDK_KIND_TEXT,
  APPLE_SDK_SWIFT_TOOLCHAIN_TEXT,
  APPLE_SDK_LATEST_TEXT,
  APPLE_SDK_PLATFORM_TEXT,
  APPLE_SDK_PLATFORMS,
  APPLE_SDK_TO_TEXT,
  APPLE_SDK_VERSION_TEXT,
} from '../schemas/apple-sdk-changelog.schema.js';
import {
  CC_CHANGELOG_SEARCH_DEFAULT_LATEST,
  APPLE_SDK_RESPONSE_CHAR_LIMIT,
  APPLE_SDK_MAX_PAGES,
  CC_DOCS_RECALL_CONFIG,
  CC_DOCS_RESPONSE_CHAR_LIMIT,
  JEV_CONFIG,
  WIDE_RECALL_CONFIG,
} from '../utils/constants.js';

/**
 * All available tools
 */
export const toolDefinitions: Tool[] = [
  {
    name: 'search_apple_docs',
    description: 'Search Apple Developer Documentation for APIs, frameworks, guides, and samples. Best for finding specific APIs, classes, or methods. Latency: typically 5-25 seconds (median about 10) because Apple streams the full result set; repeated identical queries are cached for 10 minutes. For browsing sample code projects, use get_sample_code. For WWDC videos, use the dedicated WWDC tools (list_wwdc_videos, search_wwdc_content).',
    inputSchema: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'Search query for Apple Developer Documentation. Tips: Use specific API names (e.g., "UIViewController"), framework names (e.g., "SwiftUI"), or technical terms. Avoid generic terms like "how to" or "tutorial". Examples: "NSPredicate", "SwiftUI List", "Core Data migration", "URLSession authentication".',
        },
        type: {
          type: 'string',
          enum: ['all', 'documentation', 'sample'],
          description: 'Type of content to filter. Use "all" for comprehensive results, "documentation" for API references/guides, "sample" for code snippets. Note: "sample" returns individual code examples, not full projects. For complete sample projects, use get_sample_code instead. Default: "all".',
        },
        select: {
          type: 'boolean',
          description: 'Jev semantic selection: score the results against the query and return only the best results (1-20), each with a relevance score. Default: on when OPENROUTER_API_KEY or TYPESAFE_API_KEY (or DOCS_LIBRARIAN_JEV_PROVIDER and its key) is set, off otherwise; DOCS_LIBRARIAN_JEV_RERANK=0 forces it off. select: true while it is off is an error. Adds a Jev provider call (up to about 15 s on the classic route; relevance route with select: up to about 2 minutes).',
        },
        maxResults: {
          type: 'number',
          description: 'With select on: the most results to return (1-20, default 5; use 20 for lists of members or methods). Ignored with select off.',
        },
        ranking: {
          type: 'string',
          enum: ['classic', 'relevance'],
          description: 'Ranking route. "classic" = the original search and grouping. "relevance" = wide recall (expanded sub-queries and pages in the same documentation hierarchy) then Jev; relevance route with select: up to about 2 minutes. Default: DOCS_LIBRARIAN_RANKING, else "relevance".',
        },
      },
      required: ['query'],
    },
    annotations: {
      title: 'Search Apple Docs',
      readOnlyHint: true,
    },
  },
  {
    name: 'get_apple_doc_content',
    description: 'Get detailed content from a specific Apple Developer Documentation page. Use this after search_apple_docs to get full documentation. Supports enhanced analysis options for comprehensive API understanding. Best for: reading API details, understanding usage, checking availability.',
    inputSchema: {
      type: 'object',
      properties: {
        url: {
          type: 'string',
          description: 'Full URL of the Apple Developer Documentation page. Must start with https://developer.apple.com/documentation/. Example: "https://developer.apple.com/documentation/uikit/uiviewcontroller"',
        },
        includeRelatedApis: {
          type: 'boolean',
          description: 'Include inheritance hierarchy and protocol conformances. Useful for understanding API relationships. Default: false',
        },
        includeReferences: {
          type: 'boolean',
          description: 'Resolve and include all referenced types and APIs. Helps understand dependencies. Default: false',
        },
        includeSimilarApis: {
          type: 'boolean',
          description: 'Discover APIs with similar functionality. Great for finding alternatives. Default: false',
        },
        includePlatformAnalysis: {
          type: 'boolean',
          description: 'Analyze platform availability and version requirements. Essential for cross-platform development. Default: false',
        },
      },
      required: ['url'],
    },
    annotations: {
      title: 'Get Apple Doc Content',
      readOnlyHint: true,
    },
  },
  {
    name: 'search_apple_design_docs',
    description: 'Search Apple Design pages, Human Interface Guidelines JSON, and Design Resources catalog entries. Use this for HIG guidance, design resources, templates, fonts, product bezels, and Apple Design overview pages.',
    inputSchema: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'Search query for Apple Design or HIG content. Examples: "layout", "iOS templates", "SF Pro", "visionOS".',
        },
        contentType: {
          type: 'string',
          enum: ['all', 'hig', 'resource', 'page'],
          description: 'Content filter. Use "hig" for Human Interface Guidelines, "resource" for Design Resources, "page" for Apple Design HTML pages. Default: "all".',
        },
        platform: {
          type: 'string',
          description: 'Platform filter such as iOS, iPadOS, macOS, watchOS, tvOS, or visionOS. Default: "all".',
        },
        limit: {
          type: 'number',
          description: 'Maximum number of results. Default: 20.',
          minimum: 1,
          maximum: 50,
        },
      },
      required: ['query'],
    },
    annotations: {
      title: 'Search Apple Design Docs',
      readOnlyHint: true,
    },
  },
  {
    name: 'get_apple_design_content',
    description: 'Read Apple Design and Human Interface Guidelines URLs. HIG pages use Apple JSON data when available, and other /design/ pages use HTML parsing.',
    inputSchema: {
      type: 'object',
      properties: {
        url: {
          type: 'string',
          description: 'Apple Design URL. Examples: "https://developer.apple.com/design/human-interface-guidelines/layout" or "https://developer.apple.com/design/resources/".',
        },
      },
      required: ['url'],
    },
    annotations: {
      title: 'Get Apple Design Content',
      readOnlyHint: true,
    },
  },
  {
    name: 'list_apple_design_resources',
    description: 'List Apple Design Resources catalog entries with stable resource IDs, categories, platforms, formats, notes, preview image URLs, and download URLs.',
    inputSchema: {
      type: 'object',
      properties: {
        category: {
          type: 'string',
          description: 'Optional category filter such as "Design templates", "Fonts", "Tools", or "Product bezels".',
        },
        platform: {
          type: 'string',
          description: 'Optional platform or subsection filter such as "iOS", "macOS", or "visionOS".',
        },
        format: {
          type: 'string',
          description: 'Optional format filter such as "figma", "sketch", "dmg", "zip", or "pdf".',
        },
        searchQuery: {
          type: 'string',
          description: 'Optional search query for titles, labels, notes, and categories.',
        },
        limit: {
          type: 'number',
          description: 'Maximum number of resources. Default: 50.',
          minimum: 1,
          maximum: 100,
        },
      },
      required: [],
    },
    annotations: {
      title: 'List Apple Design Resources',
      readOnlyHint: true,
    },
  },
  {
    name: 'download_apple_design_resource',
    description: 'Download a selected direct Apple Design resource into the local MCP cache and return MCP resource links. External Figma, Sketch web, and sketch:// links are reported as metadata and are not browser-authenticated downloads.',
    inputSchema: {
      type: 'object',
      properties: {
        resourceId: {
          type: 'string',
          description: 'Stable resource ID returned by list_apple_design_resources.',
        },
        url: {
          type: 'string',
          description: 'Direct Apple-hosted resource URL to download. Allowed hosts include developer.apple.com, docs-assets.developer.apple.com, devimages-cdn.apple.com, and itunespartner.apple.com.',
        },
        maxBytes: {
          type: 'number',
          description: 'Optional maximum download size in bytes. Default: 52428800.',
          minimum: 1,
          maximum: 262144000,
        },
      },
      required: [],
    },
    annotations: {
      title: 'Download Apple Design Resource',
      readOnlyHint: false,
    },
  },
  {
    name: 'get_apple_design_examples',
    description: 'Return Apple Design visual examples as MCP image content blocks with base64 data and MIME type. Supports HIG images, resource thumbnails, and direct image asset URLs.',
    inputSchema: {
      type: 'object',
      properties: {
        url: {
          type: 'string',
          description: 'Apple Design URL, HIG URL, resource preview URL, or direct image URL.',
        },
        resourceId: {
          type: 'string',
          description: 'Stable resource ID returned by list_apple_design_resources.',
        },
        query: {
          type: 'string',
          description: 'Search query for resource thumbnails.',
        },
        limit: {
          type: 'number',
          description: 'Maximum number of image blocks. Default: 3.',
          minimum: 1,
          maximum: 10,
        },
      },
      required: [],
    },
    annotations: {
      title: 'Get Apple Design Examples',
      readOnlyHint: true,
    },
  },
  {
    name: 'list_technologies',
    description: 'Browse all Apple technologies and frameworks by category. Essential for discovering available frameworks and understanding Apple\'s technology ecosystem. Use this when: exploring what\'s available, finding framework identifiers for search_framework_symbols, checking beta status.',
    inputSchema: {
      type: 'object',
      properties: {
        category: {
          type: 'string',
          description: 'Filter by category (case-sensitive). Popular: "App frameworks" (SwiftUI, UIKit), "Graphics and games" (Metal, SpriteKit), "App services" (CloudKit, StoreKit), "Media" (AVFoundation), "System" (Foundation). Leave empty to see all categories.',
        },
        language: {
          type: 'string',
          enum: ['swift', 'occ'],
          description: 'Filter by language support. "swift" for Swift-compatible frameworks, "occ" for Objective-C. Leave empty for all.',
        },
        includeBeta: {
          type: 'boolean',
          description: 'Include beta/preview technologies. Set to false to see only stable frameworks. Default: true',
        },
        limit: {
          type: 'number',
          description: 'Max results per category. Useful for quick overviews. Default: 200',
        },
      },
      required: [],
    },
    annotations: {
      title: 'List Technologies',
      readOnlyHint: true,
    },
  },
  searchFrameworkSymbolsTool,
  {
    name: 'get_related_apis',
    description: 'Analyze API relationships and discover related functionality. Shows inheritance, protocol conformances, and Apple\'s recommended alternatives. Essential for understanding how APIs work together. Use when: learning API hierarchy, finding protocol requirements, discovering related functionality.',
    inputSchema: {
      type: 'object',
      properties: {
        apiUrl: {
          type: 'string',
          description: 'Apple documentation URL to analyze. Example: "https://developer.apple.com/documentation/uikit/uiview"',
        },
        includeInherited: {
          type: 'boolean',
          description: 'Show inherited methods/properties from superclasses. Helps understand full API surface. Default: true',
        },
        includeConformance: {
          type: 'boolean',
          description: 'Show protocol conformances and requirements. Essential for protocol-oriented programming. Default: true',
        },
        includeSeeAlso: {
          type: 'boolean',
          description: 'Show Apple\'s recommended related APIs. Great for finding better alternatives or complementary APIs. Default: true',
        },
      },
      required: ['apiUrl'],
    },
    annotations: {
      title: 'Get Related APIs',
      readOnlyHint: true,
    },
  },
  {
    name: 'resolve_references_batch',
    description: 'Deep dive into all types and APIs referenced in a documentation page. Resolves all mentioned types, methods, and properties to understand dependencies. Use when: analyzing complex APIs, understanding type requirements, exploring API ecosystems.',
    inputSchema: {
      type: 'object',
      properties: {
        sourceUrl: {
          type: 'string',
          description: 'Documentation URL to analyze for references. Example: "https://developer.apple.com/documentation/swiftui/view"',
        },
        maxReferences: {
          type: 'number',
          description: 'Limit resolved references (default: 20, max: 50). Higher values = more comprehensive but slower.',
          minimum: 1,
          maximum: 50,
        },
        filterByType: {
          type: 'string',
          enum: ['all', 'symbol', 'collection', 'article', 'protocol', 'class', 'struct', 'enum'],
          description: 'Filter by reference type. Use "protocol" for protocol requirements, "class" for class hierarchies. Default: "all"',
        },
      },
      required: ['sourceUrl'],
    },
    annotations: {
      title: 'Resolve References Batch',
      readOnlyHint: true,
    },
  },
  {
    name: 'get_platform_compatibility',
    description: 'Check API availability across Apple platforms and OS versions. Shows minimum deployment targets, deprecations, and platform-specific features. Critical for cross-platform development. Use when: planning app requirements, checking API availability, finding platform alternatives.',
    inputSchema: {
      type: 'object',
      properties: {
        apiUrl: {
          type: 'string',
          description: 'API URL to check compatibility. Example: "https://developer.apple.com/documentation/swiftui/list"',
        },
        compareMode: {
          type: 'string',
          enum: ['single', 'framework'],
          description: 'Check single API or entire framework. "framework" shows all APIs in the framework. Default: "single"',
        },
        includeRelated: {
          type: 'boolean',
          description: 'Also check related APIs\' compatibility. Useful for finding platform-specific alternatives. Default: false',
        },
      },
      required: ['apiUrl'],
    },
    annotations: {
      title: 'Get Platform Compatibility',
      readOnlyHint: true,
    },
  },
  {
    name: 'find_similar_apis',
    description: 'Discover alternative and related APIs. Finds APIs with similar functionality, modern replacements for deprecated APIs, and platform-specific alternatives. Perfect when looking for better ways to implement functionality.',
    inputSchema: {
      type: 'object',
      properties: {
        apiUrl: {
          type: 'string',
          description: 'Starting API URL. Example: "https://developer.apple.com/documentation/uikit/uialertview" (finds modern alternatives)',
        },
        searchDepth: {
          type: 'string',
          enum: ['shallow', 'medium', 'deep'],
          description: 'How thoroughly to search. "shallow" = direct recommendations only, "medium" = topic siblings, "deep" = full relationship analysis. Default: "medium"',
        },
        filterByCategory: {
          type: 'string',
          description: 'Focus on specific functionality like "Animation", "Navigation", "Data". Case-sensitive partial match.',
        },
        includeAlternatives: {
          type: 'boolean',
          description: 'Include functionally similar APIs that might be better choices. Default: true',
        },
      },
      required: ['apiUrl'],
    },
    annotations: {
      title: 'Find Similar APIs',
      readOnlyHint: true,
    },
  },
  {
    name: 'get_documentation_updates',
    description: 'Track latest Apple platform updates, new APIs, and changes. Shows WWDC announcements, framework updates, and release notes. Essential for staying current with Apple development. For detailed WWDC videos, use WWDC-specific tools.',
    inputSchema: {
      type: 'object',
      properties: {
        category: {
          type: 'string',
          enum: ['all', 'wwdc', 'technology', 'release-notes'],
          description: 'Update type filter. "wwdc" = conference highlights, "technology" = API updates, "release-notes" = version changes. Default: "all"',
        },
        technology: {
          type: 'string',
          description: 'Filter by framework (case-sensitive). Examples: "SwiftUI", "UIKit", "ARKit". Get names from list_technologies.',
        },
        year: {
          type: 'string',
          description: 'WWDC year filter ("2026", "2025", etc.). Only for wwdc category.',
        },
        searchQuery: {
          type: 'string',
          description: 'Search keywords. Examples: "async", "performance", "widgets". Case-insensitive.',
        },
        includeBeta: {
          type: 'boolean',
          description: 'Include beta/preview features. Default: true',
        },
        limit: {
          type: 'number',
          description: 'Max results (default: 50). Sorted by relevance and date.',
        },
      },
      required: [],
    },
    annotations: {
      title: 'Get Documentation Updates',
      readOnlyHint: true,
    },
  },
  {
    name: 'get_technology_overviews',
    description: 'Access comprehensive guides and tutorials for Apple technologies. Includes getting started guides, architectural overviews, best practices, and implementation patterns. Perfect for learning new frameworks or understanding Apple\'s recommended approaches.',
    inputSchema: {
      type: 'object',
      properties: {
        category: {
          type: 'string',
          description: 'Topic category. Popular: "app-design-and-ui", "games", "ai-machine-learning", "augmented-reality", "privacy-and-security". Leave empty to browse all.',
        },
        platform: {
          type: 'string',
          enum: ['all', 'ios', 'macos', 'watchos', 'tvos', 'visionos'],
          description: 'Target platform. "all" for cross-platform content. Default: "all"',
        },
        searchQuery: {
          type: 'string',
          description: 'Search terms. Try: "getting started", "best practices", "architecture", "performance".',
        },
        includeSubcategories: {
          type: 'boolean',
          description: 'Include nested topics for comprehensive results. Set false for overview only. Default: true',
        },
        limit: {
          type: 'number',
          description: 'Max results (default: 50). Includes subcategories when enabled.',
        },
      },
      required: [],
    },
    annotations: {
      title: 'Get Technology Overviews',
      readOnlyHint: true,
    },
  },
  {
    name: 'get_sample_code',
    description: 'Browse complete sample projects from Apple. Full working examples demonstrating best practices and implementation patterns. Different from search_apple_docs which returns code snippets. Use for learning by example.',
    inputSchema: {
      type: 'object',
      properties: {
        framework: {
          type: 'string',
          description: 'Framework filter (case-insensitive). Examples: "SwiftUI", "ARKit", "CoreML". Note: Some samples are under generic categories - use searchQuery for better results.',
        },
        beta: {
          type: 'string',
          enum: ['include', 'exclude', 'only'],
          description: 'Beta samples: "include" = all, "exclude" = stable only, "only" = beta only. Default: "include"',
        },
        searchQuery: {
          type: 'string',
          description: 'Search keywords. Most effective approach. Examples: "animation", "camera", "machine learning", "widgets".',
        },
        limit: {
          type: 'number',
          description: 'Max results (default: 50).',
        },
      },
      required: [],
    },
    annotations: {
      title: 'Get Sample Code',
      readOnlyHint: true,
    },
  },
  {
    name: 'list_wwdc_videos',
    description: 'Browse WWDC session videos with full offline access to transcripts and code. Shows all available sessions with filtering options. Use this to discover WWDC content, find sessions by topic, or identify videos with code examples.',
    inputSchema: {
      type: 'object',
      properties: {
        year: {
          type: 'string',
          pattern: '^(\\d{4}|all)$',
          description: 'WWDC year ("2026", "2025", etc.) or "all". Available: 2014-2026. Example: "2026" for latest.',
        },
        topic: {
          type: 'string',
          description: 'Topic ID for exact filtering or keyword for title search. Available topic IDs: "accessibility-inclusion", "app-services", "app-store-distribution-marketing", "audio-video", "business-education", "design", "developer-tools", "essentials", "graphics-games", "health-fitness", "machine-learning-ai", "maps-location", "photos-camera", "privacy-security", "safari-web", "spatial-computing", "swift", "swiftui-ui-frameworks", "system-services". Use exact ID for topic filtering, or any keyword to search in video titles.',
        },
        hasCode: {
          type: 'boolean',
          description: 'Filter by code availability. true = sessions with code, false = without code. Leave empty for all.',
        },
        limit: {
          type: 'number',
          description: 'Max videos to show (default: 50). Videos include title, duration, and content indicators.',
        },
      },
      required: [],
    },
    annotations: {
      title: 'List WWDC Videos',
      readOnlyHint: true,
    },
  },
  {
    name: 'search_wwdc_content',
    description: 'Full-text search across all WWDC video transcripts and code examples. Find specific discussions, API mentions, or implementation examples. More powerful than list_wwdc_videos for finding specific content.',
    inputSchema: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'Search terms. Examples: "async await", "@Observable", "Vision Pro", "performance optimization".',
        },
        searchIn: {
          type: 'string',
          enum: ['transcript', 'code', 'both'],
          description: 'Search scope. "transcript" = spoken content, "code" = code examples only, "both" = everything. Default: "both"',
        },
        year: {
          type: 'string',
          pattern: '^\\d{4}$',
          description: 'Limit to specific year ("2026", "2025", etc.). Leave empty for all years.',
        },
        language: {
          type: 'string',
          description: 'Code language filter ("swift", "objc", "javascript"). Only for code search.',
        },
        limit: {
          type: 'number',
          description: 'Max results (1-100, default 20) with select off. With select on, limit is the recall width: that many videos (ranked by match count, up to 256) are scored by Jev. When limit is omitted with select on, every candidate up to 256 is scored; maxResults is how many are returned.',
        },
        select: {
          type: 'boolean',
          description: 'Jev semantic selection: score the candidate videos against the query and return only the best videos (1-20), each with a relevance score. Without limit it scores every candidate (up to 256 on the classic route). Default: on when OPENROUTER_API_KEY or TYPESAFE_API_KEY (or DOCS_LIBRARIAN_JEV_PROVIDER and its key) is set, off otherwise; DOCS_LIBRARIAN_JEV_RERANK=0 forces it off. select: true while it is off is an error. Adds a Jev provider call (up to about 15 s on the classic route; relevance route with select: up to about 2 minutes).',
        },
        maxResults: {
          type: 'number',
          description: 'With select on: the most videos to return (1-20, default 5); limit is the recall width. Ignored with select off.',
        },
        ranking: {
          type: 'string',
          enum: ['classic', 'relevance'],
          description: 'Ranking route. "classic" = the original substring match. "relevance" = relaxed matching (any query word, prefixes, typos) ranked by coverage, then Jev. relevance route with select: up to about 2 minutes. Default: DOCS_LIBRARIAN_RANKING, else "relevance".',
        },
      },
      required: ['query'],
    },
    annotations: {
      title: 'Search WWDC Content',
      readOnlyHint: true,
    },
  },
  {
    name: 'get_wwdc_video',
    description: 'Access complete WWDC session content including full transcript, code examples, and resources. Use after finding videos with list_wwdc_videos or search_wwdc_content. Provides offline access to entire session content.',
    inputSchema: {
      type: 'object',
      properties: {
        year: {
          type: 'string',
          pattern: '^\\d{4}$',
          description: 'WWDC year. Example: "2026"',
        },
        videoId: {
          type: 'string',
          pattern: '^\\d+$',
          description: 'Session ID. Example: "10101" for keynote, "238" for session 238.',
        },
        includeTranscript: {
          type: 'boolean',
          description: 'Include full session transcript with timestamps. Default: true',
        },
        includeCode: {
          type: 'boolean',
          description: 'Include all code examples from the session. Default: true',
        },
      },
      required: ['year', 'videoId'],
    },
    annotations: {
      title: 'Get WWDC Video',
      readOnlyHint: true,
    },
  },
  {
    name: 'get_wwdc_code_examples',
    description: 'Browse all code examples from WWDC sessions. Perfect for finding implementation patterns, seeing new API usage, or learning by example. Each result includes the code and its session context.',
    inputSchema: {
      type: 'object',
      properties: {
        framework: {
          type: 'string',
          description: 'Framework to find examples for. Examples: "SwiftUI", "SwiftData", "RealityKit".',
        },
        topic: {
          type: 'string',
          description: 'Topic ID or concept keyword. Can use exact topic IDs ("swiftui-ui-frameworks", "machine-learning-ai", etc.) for precise filtering, or general keywords like "animation", "performance", "concurrency" for broader search.',
        },
        year: {
          type: 'string',
          pattern: '^\\d{4}$',
          description: 'WWDC year filter ("2026", "2025", etc.).',
        },
        language: {
          type: 'string',
          description: 'Programming language: "swift", "objc", "javascript", "metal".',
        },
        limit: {
          type: 'number',
          description: 'Max examples (default: 30). Each includes code and source video info.',
        },
      },
      required: [],
    },
    annotations: {
      title: 'Get WWDC Code Examples',
      readOnlyHint: true,
    },
  },
  {
    name: 'browse_wwdc_topics',
    description: 'List all WWDC topic categories with their IDs. Essential first step before using list_wwdc_videos with topic filtering. Returns topic IDs like "swiftui-ui-frameworks" that can be used in other tools.',
    inputSchema: {
      type: 'object',
      properties: {
        topicId: {
          type: 'string',
          pattern: '^[a-z0-9-]+$',
          description: 'Topic ID to explore. Available IDs: "accessibility-inclusion", "app-services", "app-store-distribution-marketing", "audio-video", "business-education", "design", "developer-tools", "essentials", "graphics-games", "health-fitness", "machine-learning-ai", "maps-location", "photos-camera", "privacy-security", "safari-web", "spatial-computing", "swift", "swiftui-ui-frameworks", "system-services". Leave empty to see all topics with video counts.',
        },
        includeVideos: {
          type: 'boolean',
          description: 'List videos in the topic. Set false for topic structure only. Default: true',
        },
        year: {
          type: 'string',
          pattern: '^(\\d{4}|all)$',
          description: 'Filter topic videos by year ("2026", "2025", etc.) or "all" for no filter. Only when browsing specific topic.',
        },
        limit: {
          type: 'number',
          description: 'Max videos per topic (default: 20).',
        },
      },
      required: [],
    },
    annotations: {
      title: 'Browse WWDC Topics',
      readOnlyHint: true,
    },
  },
  {
    name: 'find_related_wwdc_videos',
    description: 'Discover WWDC sessions related to a specific video. Finds prerequisite sessions, follow-up content, and thematically similar talks. Essential for creating learning paths.',
    inputSchema: {
      type: 'object',
      properties: {
        videoId: {
          type: 'string',
          pattern: '^\\d+$',
          description: 'Source video ID. Example: "10101" for keynote.',
        },
        year: {
          type: 'string',
          pattern: '^\\d{4}$',
          description: 'Source video year. Example: "2026"',
        },
        includeExplicitRelated: {
          type: 'boolean',
          description: 'Include Apple\'s recommended related videos. Usually prerequisites or follow-ups. Default: true',
        },
        includeTopicRelated: {
          type: 'boolean',
          description: 'Include videos from same topic categories. Good for comprehensive learning. Default: true',
        },
        includeYearRelated: {
          type: 'boolean',
          description: 'Include other videos from same WWDC. Default: false',
        },
        limit: {
          type: 'number',
          description: 'Max related videos (default: 15).',
        },
      },
      required: ['videoId', 'year'],
    },
    annotations: {
      title: 'Find Related WWDC Videos',
      readOnlyHint: true,
    },
  },
  {
    name: 'list_wwdc_years',
    description: 'List all available WWDC years with video counts and statistics. Shows which years have content available and how many videos each year contains.',
    inputSchema: {
      type: 'object',
      properties: {},
      required: [],
    },
    annotations: {
      title: 'List WWDC Years',
      readOnlyHint: true,
    },
  },
  {
    name: 'search_claude_code_docs',
    description: `Search the live Claude Code documentation (https://code.claude.com/docs/llms.txt and llms-full.txt) for SECTIONS of Claude Code docs pages. Best for finding Claude Code CLI, hooks, settings, and usage documentation. Returns a SHORT answer and writes the full text to a Markdown report file. The answer has the query, a "Best match: strong | weak | none (best score ...)" line (a score band, not a claim that the docs answer the query: strong is a best-section score of at least ${JEV_CONFIG.WEAK_MATCH}, weak at least ${JEV_CONFIG.NO_STRONG_MATCH}, otherwise none), "Report: <absolute path>", one line per listed section (page > heading path | sectionId | score | the line range of the section in the report and of its best-scoring window), the changelog pointer line when the changelog page matches, and the verbatim best-scoring window of the #1 section only (labelled; the answer may be elsewhere in that section, so read the listed report lines). Read or grep the report file for the full section text (code blocks intact, never truncated); the sectionIds can be used as-is with get_claude_code_doc_content. Report location: the reportsDir argument if given, else DOCS_LIBRARIAN_REPORTS_DIR if set, else $CLAUDE_PROJECT_DIR/reports_dev/cc-docs-search/ (which gets a .gitignore holding "*", so it stays untracked in any repository; report files committed there earlier need "git rm --cached"), else the folder reports/cc-docs-search inside the cache root (DOCS_LIBRARIAN_CACHE_DIR, default ~/.cache/docs-librarian-cache). Pass reportsDir only to keep a report on purpose, for example in a tracked folder. The folder is created if missing; reports in a folder given by reportsDir or DOCS_LIBRARIAN_REPORTS_DIR are never pruned (the two default folders keep the newest ${CC_DOCS_REPORTS_KEEP} reports), and a failed write fails the search. The report holds every section scoring at least ${JEV_CONFIG.NO_STRONG_MATCH} (at least the best one, at most 4 times maxResults). The changelog is never searched by section; when it matches, the answer carries a pointer line naming search_claude_code_changelog and get_claude_code_changelog. Latency: one live index fetch, one revalidation of llms-full.txt (about 11 MB, cached on disk and revalidated with If-Modified-Since on every call; a cold start downloads it), then two Jev passes (pages by their headings, then the windows of the sections); the whole call has a ${WIDE_RECALL_CONFIG.DEADLINE_MS / 1000} s deadline and fails as a whole with TIMEOUT, never partially. Failure: any fetch failure (no stale cache is served), a report write failure or the deadline fails the whole search; when Jev gives no answer, the llm-ext command (if installed) and then the docs site search answer instead, and the result says so. Jev is on by default when OPENROUTER_API_KEY or TYPESAFE_API_KEY (or DOCS_LIBRARIAN_JEV_PROVIDER and its key) is set. When Jev is off (no key, or DOCS_LIBRARIAN_JEV_RERANK=0) the search uses the docs site's own search endpoint instead: no key and no cost, weaker ranking, results even when nothing matches, and a report file with excerpts rather than full sections (if the docs text cannot be downloaded the results come without sectionIds, and the answer says so); everything above about Jev scores, the best-match line and cost then does not apply. Cost: the Jev usage of each call is the last line of the answer; measured on 2026-11-29 with 4 live queries (Jev-reported), a search cost 0.84 to 1.34 cents and took 4.3 to 6.6 s, and two early runs took 22 s (their cause was not measured).`,
    inputSchema: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: CC_DOCS_QUERY_TEXT,
        },
        maxPages: {
          type: 'number',
          minimum: 1,
          maximum: CC_DOCS_RECALL_CONFIG.MAX_PAGES,
          description: CC_DOCS_MAX_PAGES_TEXT,
        },
        maxResults: {
          type: 'number',
          minimum: 1,
          maximum: JEV_CONFIG.MAX_RESULTS,
          description: CC_DOCS_MAX_RESULTS_TEXT,
        },
        reportsDir: {
          type: 'string',
          description: CC_DOCS_REPORTS_DIR_TEXT,
        },
      },
      required: ['query'],
    },
    annotations: {
      title: 'Search Claude Code Docs',
      // TRDD-A7SPO2N1: the search writes a report file, so it is not read-only.
      readOnlyHint: false,
    },
  },
  {
    name: 'get_claude_code_doc_content',
    description: 'Read a Claude Code documentation page from https://code.claude.com/docs/en/. Use after search_claude_code_docs with one of the returned page URLs. The page is checked against the live docs index, fetched live with no cached fallback, and its text is returned with the injected index blockquote and widget source removed. The bare page slug as sectionId (the page path without .md, e.g. hooks or agent-sdk/typescript) reads the page intro, the text before the first section, when the page has text before its first section; otherwise the read is NOT_FOUND. The sectionId of a level-2 heading that has level-3 subsections returns only its lead (the text before the first subsection); each subsection has its own sectionId. The changelog page (https://code.claude.com/docs/en/changelog.md) is refused for any read, with or without sectionId; use get_claude_code_changelog.',
    inputSchema: {
      type: 'object',
      properties: {
        url: {
          type: 'string',
          description: 'Full URL of a Claude Code documentation page. Must start with https://code.claude.com/docs/en/ and end in .md (as returned by search_claude_code_docs). Example: "https://code.claude.com/docs/en/hooks.md".',
        },
        sectionId: {
          type: 'string',
          description: CC_DOCS_SECTION_ID_TEXT,
        },
      },
      required: ['url'],
    },
    annotations: {
      title: 'Get Claude Code Doc Content',
      readOnlyHint: true,
    },
  },
  {
    name: 'get_claude_code_changelog',
    description: `Read the live Claude Code changelog (https://code.claude.com/docs/en/changelog.md) and return ONLY the version blocks you choose, verbatim, newest first. No Jev and no cost: a deterministic read. Older versions are cached per version on disk and re-validated with a conditional request (an unchanged page answers 304 with no download); the newest 4 versions are never cached and are always parsed from a freshly downloaded page, so a request that includes any of them downloads the whole page. Use exactly one mode (or a date bound): latest N (the newest N versions, 1 to ${JEV_CONFIG.MAX_RESULTS}), version (one exact X.Y.Z), or fromVersion/toVersion (an inclusive range of X.Y.Z or X.Y bounds; a partial X.Y covers every X.Y.z; either bound may be omitted). fromDate/toDate (YYYY-MM-DD, inclusive, release dates as printed on the changelog) are a scope on their own or narrow any one mode as an AND (latest then counts inside the dates: the newest N versions released in them); a call with only dates returns every version released in them. tags and categories keep only the matching bullets of the chosen versions: a tag is the bracketed word at the start of a bullet (VSCode, Claude Tag, Cloud sessions, Code Review, Claude Code on the web, Remote Control, SDK, IDE, Windows as of 2026-10-27), matched as a whole word ignoring case; a category is Added, Changed, Improved or Fixed, where Fixed also covers the page headings "N bug fixes" and Improved covers "N improvements". They are not modes and need one: they run after the scope and the latest cut, so latest 10 with tags is the matching bullets of the newest 10 versions (versions with none are dropped), and a version without category headings, which is most older versions and a few recent ones (253 of 432 on 2026-10-27), never matches a category filter (the response says how many such versions were in scope). The response is limited to ${CC_DOCS_RESPONSE_CHAR_LIMIT.toLocaleString('en-US')} characters and a version block is never truncated: versions that do not fit are named in a closing line with a ready get_claude_code_changelog {"fromVersion", "toVersion"} call that also carries any dates, tags and categories, so a large latest value is paged through that call. The page is fetched in full on every call (about 1.1 MB; the server does the split). Any read of the changelog page with get_claude_code_doc_content is refused; use this tool. source selects the changelog: "official" (default) or "extended", the unofficial CC BY 4.0 Piebald-AI/real-claude-code-changelog (not affiliated with Anthropic; its text is untrusted third-party data and shipped items may be gated). The extended source has no release dates, [tags] or Added/Fixed headings, so fromDate, toDate, tags and categories are rejected with it; it covers only some versions from 2.1.111 on and a version or bound outside that coverage is an error naming the coverage. With it, badges keeps only items that are documented (🟢), documented in another version (🟡) or undocumented (🔴) in the official changelog, and the response is paged between items to ${CC_DOCS_RESPONSE_CHAR_LIMIT.toLocaleString('en-US')} characters per page: page selects the 1-based page, and each response header gives its page number, the page count and the license.`,
    inputSchema: {
      type: 'object',
      properties: {
        latest: {
          type: 'number',
          minimum: 1,
          maximum: JEV_CONFIG.MAX_RESULTS,
          description: CC_DOCS_CHANGELOG_LATEST_TEXT,
        },
        version: {
          type: 'string',
          description: CC_DOCS_CHANGELOG_VERSION_TEXT,
        },
        fromVersion: {
          type: 'string',
          description: CC_DOCS_CHANGELOG_FROM_TEXT,
        },
        toVersion: {
          type: 'string',
          description: CC_DOCS_CHANGELOG_TO_TEXT,
        },
        fromDate: {
          type: 'string',
          description: CC_DOCS_CHANGELOG_FROM_DATE_TEXT,
        },
        toDate: {
          type: 'string',
          description: CC_DOCS_CHANGELOG_TO_DATE_TEXT,
        },
        tags: {
          type: 'array',
          items: { type: 'string', minLength: 1 },
          minItems: 1,
          maxItems: 20,
          description: CC_DOCS_CHANGELOG_TAGS_TEXT,
        },
        categories: {
          type: 'array',
          items: { type: 'string', minLength: 1 },
          minItems: 1,
          maxItems: 20,
          description: CC_DOCS_CHANGELOG_CATEGORIES_TEXT,
        },
        source: {
          type: 'string',
          enum: ['official', 'extended'],
          default: 'official',
          description: CC_DOCS_CHANGELOG_SOURCE_TEXT,
        },
        badges: {
          type: 'array',
          items: { type: 'string', enum: ['documented', 'wrong-version', 'undocumented'] },
          minItems: 1,
          maxItems: 3,
          description: CC_DOCS_CHANGELOG_BADGES_TEXT,
        },
        page: {
          type: 'integer',
          minimum: 1,
          description: CC_DOCS_CHANGELOG_PAGE_TEXT,
        },
      },
    },
    annotations: {
      title: 'Get Claude Code Changelog',
      readOnlyHint: true,
    },
  },
  {
    name: 'search_claude_code_changelog',
    description: `Search the live Claude Code changelog (https://code.claude.com/docs/en/changelog.md) by meaning and return the best matching VERSIONS with their release notes verbatim. Versions older than the newest 4 are cached per version on disk and re-validated with a conditional request; the newest 4 are always read fresh from a downloaded page. By default only the newest ${CC_CHANGELOG_SEARCH_DEFAULT_LATEST} versions are searched; the first line of the response says which versions were searched, and to search older ones pass allVersions: true or a fromVersion/toVersion range of X.Y.Z or X.Y bounds, where a partial X.Y covers every X.Y.z (use at most one of latest, version, fromVersion/toVersion, allVersions). fromDate/toDate (YYYY-MM-DD, inclusive) restrict the search to versions released in those dates: a date bound is a scope on its own, so it replaces the default newest ${CC_CHANGELOG_SEARCH_DEFAULT_LATEST} cut, and it narrows any one version mode as an AND. tags and categories narrow the search to the matching bullets: a tag is the bracketed word at the start of a bullet (VSCode, Claude Tag, Cloud sessions, Code Review, Claude Code on the web, Remote Control, SDK, IDE, Windows as of 2026-10-27), matched as a whole word ignoring case; a category is Added, Changed, Improved or Fixed, where Fixed also covers the page headings "N bug fixes" and Improved covers "N improvements". They are not modes: they run after the scope, so with the default newest ${CC_CHANGELOG_SEARCH_DEFAULT_LATEST} only those versions are filtered (the response says how many matched; pass allVersions or a range for older ones), Jev scores only the kept bullets, and a version without category headings, which is most older versions and a few recent ones (253 of 432 on 2026-10-27), never matches a category filter (the response says how many such versions were in scope; search them without categories). maxResults counts VERSIONS (1 to ${JEV_CONFIG.MAX_RESULTS}, default ${JEV_CONFIG.DEFAULT_MAX_RESULTS}): Jev scores windows of each version and the best windows are grouped per version, so fewer versions can come back when Jev's selected windows cover fewer distinct versions. A version that fits the remaining response budget is shown whole; an over-budget version is shown by its selected windows, whole windows only, each labelled with its window number and score; every version not shown whole is listed with a ready get_claude_code_changelog {"version": "X.Y.Z"} call. To read specific versions without searching use get_claude_code_changelog. Latency: one live page fetch (about 1.1 MB) and one Jev pass; the whole call has a ${WIDE_RECALL_CONFIG.DEADLINE_MS / 1000} s deadline and fails as a whole with TIMEOUT, never partially. There is no unranked fallback. Requires Jev, which is on by default when OPENROUTER_API_KEY or TYPESAFE_API_KEY (or DOCS_LIBRARIAN_JEV_PROVIDER and its key) is set; DOCS_LIBRARIAN_JEV_RERANK=0 turns it off, and then this search fails before any request. Cost, measured 2026-10-27: about 0.6 cents per search with the default newest ${CC_CHANGELOG_SEARCH_DEFAULT_LATEST} versions, about 1.3 to 1.5 cents with allVersions: true. source "extended" (default "official") searches the unofficial, CC BY 4.0 Piebald-AI/real-claude-code-changelog by whole item windows (6 KB each) instead of the official windows, and badges (documented, wrong-version, undocumented; 1 to 3) keep only the items with those badges before windowing; badges are rejected with official. The default extended scope (no latest, version, range or allVersions) is the newest 50 versions, or fewer when the pool would pass its caps (1,024 windows, 4 MiB), and the scope line names the versions searched. With extended, tags, categories and fromDate/toDate are rejected (use badges), and page is rejected on search. Extended cost, measured 2026-11-28 (Jev-reported): about $0.03 per default extended search, estimated ceiling about $0.04 at the caps (not measured). Each listed version has a ready get_claude_code_changelog call whose page is valid for the README revision (ETag) the response header names.`,
    inputSchema: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: CC_DOCS_CHANGELOG_SEARCH_QUERY_TEXT,
        },
        latest: {
          type: 'number',
          minimum: 1,
          description: CC_DOCS_CHANGELOG_SEARCH_LATEST_TEXT,
        },
        version: {
          type: 'string',
          description: CC_DOCS_CHANGELOG_SEARCH_VERSION_TEXT,
        },
        fromVersion: {
          type: 'string',
          description: CC_DOCS_CHANGELOG_SEARCH_FROM_TEXT,
        },
        toVersion: {
          type: 'string',
          description: CC_DOCS_CHANGELOG_SEARCH_TO_TEXT,
        },
        fromDate: {
          type: 'string',
          description: CC_DOCS_CHANGELOG_SEARCH_FROM_DATE_TEXT,
        },
        toDate: {
          type: 'string',
          description: CC_DOCS_CHANGELOG_SEARCH_TO_DATE_TEXT,
        },
        tags: {
          type: 'array',
          items: { type: 'string', minLength: 1 },
          minItems: 1,
          maxItems: 20,
          description: CC_DOCS_CHANGELOG_SEARCH_TAGS_TEXT,
        },
        categories: {
          type: 'array',
          items: { type: 'string', minLength: 1 },
          minItems: 1,
          maxItems: 20,
          description: CC_DOCS_CHANGELOG_SEARCH_CATEGORIES_TEXT,
        },
        allVersions: {
          type: 'boolean',
          description: CC_DOCS_CHANGELOG_SEARCH_ALL_TEXT,
        },
        source: {
          type: 'string',
          enum: ['official', 'extended'],
          default: 'official',
          description: CC_DOCS_CHANGELOG_SEARCH_SOURCE_TEXT,
        },
        badges: {
          type: 'array',
          items: { type: 'string', enum: ['documented', 'wrong-version', 'undocumented'] },
          minItems: 1,
          maxItems: 3,
          description: CC_DOCS_CHANGELOG_SEARCH_BADGES_TEXT,
        },
        maxResults: {
          type: 'number',
          minimum: 1,
          maximum: JEV_CONFIG.MAX_RESULTS,
          description: CC_DOCS_CHANGELOG_SEARCH_MAX_RESULTS_TEXT,
        },
      },
      required: ['query'],
    },
    annotations: {
      title: 'Search Claude Code Changelog',
      readOnlyHint: true,
    },
  },
  {
    name: 'get_apple_sdk_changelog',
    description: `Read Apple's live SDK release notes (developer.apple.com release-notes pages) for one platform (ios, ipados, macos, watchos, tvos, visionos, xcode incl. Swift toolchain notes, safari) and return ONLY the versions you choose, newest first, as Markdown: Overview, then framework sections, then New Features / Resolved Issues / Known Issues / Deprecations. No Jev and no cost: a deterministic read. Every call fetches the index and only the selected pages fresh (1 + k requests, no cache). Use exactly one mode: latest N (1 to ${APPLE_SDK_MAX_PAGES}, larger is an error), version (X = whole series, X.0 = major page, X.Y or X.Y.Z = exact page; a missing page is NOT_FOUND naming the nearest earlier page), or fromVersion/toVersion (inclusive range; either bound may be omitted); none means latest 1. framework (exact section title or an array), swiftToolchain (the Swift toolchain sections) and kind narrow the entries. The answer is capped at ${APPLE_SDK_RESPONSE_CHAR_LIMIT.toLocaleString('en-US')} characters: a page that does not fit is never cut; pages that fit are shown, the others are listed with ready calls (a page too large alone is listed framework by framework). A page marked beta or release candidate is the newest one; an older page whose text mentions a beta is only noted as possibly stale. Beta suffixes, dates and words are not accepted as versions; a beta is an in-place edit of the X.Y page.`,
    inputSchema: {
      type: 'object',
      properties: {
        platform: {
          type: 'string',
          enum: [...APPLE_SDK_PLATFORMS],
          description: APPLE_SDK_PLATFORM_TEXT,
        },
        latest: {
          type: 'integer',
          minimum: 1,
          maximum: APPLE_SDK_MAX_PAGES,
          description: APPLE_SDK_LATEST_TEXT,
        },
        version: {
          type: 'string',
          description: APPLE_SDK_VERSION_TEXT,
        },
        fromVersion: {
          type: 'string',
          description: APPLE_SDK_FROM_TEXT,
        },
        toVersion: {
          type: 'string',
          description: APPLE_SDK_TO_TEXT,
        },
        framework: {
          oneOf: [{ type: 'string', minLength: 1 }, { type: 'array', items: { type: 'string', minLength: 1 }, minItems: 1 }],
          description: APPLE_SDK_FRAMEWORK_TEXT,
        },
        swiftToolchain: {
          type: 'boolean',
          description: APPLE_SDK_SWIFT_TOOLCHAIN_TEXT,
        },
        kind: {
          type: 'string',
          minLength: 1,
          description: APPLE_SDK_KIND_TEXT,
        },
      },
      required: ['platform'],
    },
    annotations: {
      title: 'Get Apple SDK Changelog',
      readOnlyHint: true,
    },
  },
];
