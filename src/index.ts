#!/usr/bin/env node

import type { CallToolResult } from './types/tool-types.js';
import { formatSearchResultsResponse } from './tools/search-parser.js';
import { fetchAppleDocsSearch } from './tools/apple-search-api.js';
import { searchRelevanceSelected, searchRelevanceUnselected } from './tools/search-relevance.js';
import { selectWithJev, resolveSelect, type JevRow } from './utils/jev-select.js';
import { resolveRanking, type Ranking } from './utils/ranking.js';
import { fetchAppleDocJson } from './tools/doc-fetcher.js';
import { handleListTechnologies } from './tools/list-technologies.js';
import { searchFrameworkSymbols } from './tools/search-framework-symbols.js';
import { handleGetRelatedApis } from './tools/get-related-apis.js';
import { disableLazyWarmUp } from './tools/handlers.js';
import { runCli } from './cli.js';
import { handleResolveReferencesBatch } from './tools/resolve-references-batch.js';
import { handleGetPlatformCompatibility } from './tools/get-platform-compatibility.js';
import { handleFindSimilarApis } from './tools/find-similar-apis.js';
import { handleGetDocumentationUpdates } from './tools/get-documentation-updates.js';
import { handleGetTechnologyOverviews } from './tools/get-technology-overviews.js';
import { handleGetSampleCode } from './tools/get-sample-code.js';
import {
  handleDownloadAppleDesignResource,
  handleGetAppleDesignContent,
  handleGetAppleDesignExamples,
  handleListAppleDesignResources,
  handleSearchAppleDesignDocs,
} from './tools/design-docs.js';
import { APPLE_URLS } from './utils/constants.js';
import { AppError } from './types/error.js';
import { isAppleDesignUrl, isValidAppleDeveloperUrl } from './utils/url-converter.js';
import { validateInput, ErrorType, createStandardErrorResponse, createToolErrorResponse } from './utils/error-handler.js';
import { logger } from './utils/logger.js';
import { API_LIMITS } from './utils/constants.js';

function isAppError(error: unknown): error is AppError {
  return (
    typeof error === 'object'
    && error !== null
    && 'type' in error
    && 'message' in error
  );
}

/**
 * The handler layer behind the command line (src/cli.ts drives these methods through handleToolCall). No protocol
 * server: the plugin is command-line only.
 */
export default class DocsLibrarian {
  /**
   * Helper method to handle async operations with consistent error handling
   */
  private async handleAsyncOperation<T>(
    operation: () => Promise<T>,
    operationName: string,
  ): Promise<CallToolResult> {
    try {
      const result = await operation();
      return {
        content: [
          {
            type: 'text' as const,
            text: result as string,
          },
        ],
      };
    } catch (error) {
      // If error is already an AppError, use tool-specific suggestions
      if (isAppError(error)) {
        return createToolErrorResponse(error, operationName) as CallToolResult;
      }
      return createStandardErrorResponse(error, operationName) as CallToolResult;
    }
  }

  private async handleToolResultOperation(
    operation: () => Promise<CallToolResult>,
    operationName: string,
  ): Promise<CallToolResult> {
    try {
      return await operation();
    } catch (error) {
      if (isAppError(error)) {
        return createToolErrorResponse(error, operationName) as CallToolResult;
      }
      return createStandardErrorResponse(error, operationName) as CallToolResult;
    }
  }

  public async searchAppleDocs(query: string, type: string = 'all', select?: boolean, maxResults?: number, ranking?: Ranking) {
    try {
      // 输入验证
      const queryValidation = validateInput(query, 'Search query');
      if (queryValidation) {
        return createToolErrorResponse(queryValidation, 'search_apple_docs');
      }
      // Fail before the slow Apple fetch when the ranking route or select: true cannot be honoured.
      const route = resolveRanking(ranking, 'docs');
      const useJev = resolveSelect(select);

      // 创建 Apple Developer Documentation 搜索 URL（仅用于展示/回退链接，实际请求走 JSON API）
      const searchUrl = `${APPLE_URLS.SEARCH}?q=${encodeURIComponent(query)}`;

      logger.info(`Searching Apple docs for: ${query} (ranking: ${route})`);

      if (route === 'relevance') {
        return useJev
          ? await searchRelevanceSelected(query, type, searchUrl, maxResults)
          : await searchRelevanceUnselected(query, type, searchUrl);
      }

      // Classic route: the pre-relevance behaviour, kept byte-identical (golden files in tests/fixtures/golden).
      // 获取搜索结果：developer.apple.com/search 现在是客户端渲染的，HTML 里不再包含结果
      // (issue #51, #43)，改为直接调用该页面自己使用的内部 JSON 搜索接口。
      let results = await fetchAppleDocsSearch(query, type, searchUrl);

      // Jev selection: a failure propagates to the catch below as a tool error, never an unranked fallback.
      let noStrongMatch = false;
      let scored: number | undefined;
      if (useJev && results.length > 0) {
        const rows: JevRow[] = results.map(r => ({
          title: r.title,
          // An empty description is omitted, not sent as an empty field.
          summary: r.description || undefined,
          url: r.url,
          topics: r.framework,
        }));
        const jev = await selectWithJev(query, rows, { maxResults, source: 'docs' });
        results = jev.selected.map(s => ({ ...results[s.index], score: s.score }));
        noStrongMatch = jev.noStrongMatch;
        scored = jev.scored;
      }

      // 格式化并返回搜索结果
      return formatSearchResultsResponse(results, query, searchUrl, type, { ranking: 'classic', noStrongMatch, scored });
    } catch (error) {
      if (error && typeof error === 'object' && 'type' in error) {
        return createToolErrorResponse(error as any, 'search_apple_docs');
      }
      return createStandardErrorResponse(error, 'search_apple_docs');
    }
  }

  public async getAppleDocContent(
    url: string,
    includeRelatedApis: boolean = false,
    includeReferences: boolean = false,
    includeSimilarApis: boolean = false,
    includePlatformAnalysis: boolean = false,
  ) {
    try {
      // 输入验证
      const urlValidation = validateInput(url, 'URL');
      if (urlValidation) {
        return createToolErrorResponse(urlValidation, 'get_apple_doc_content');
      }

      // 验证是否为有效的Apple Developer URL
      if (!isValidAppleDeveloperUrl(url)) {
        return createToolErrorResponse(new AppError({
          type: ErrorType.INVALID_INPUT,
          message: 'URL must be from developer.apple.com',
        }), 'get_apple_doc_content');
      }

      if (isAppleDesignUrl(url)) {
        return await this.getAppleDesignContent(url);
      }

      // fetchAppleDocJson 已经返回正确的MCP响应格式，直接返回
      return await fetchAppleDocJson(url, {
        includeRelatedApis,
        includeReferences,
        includeSimilarApis,
        includePlatformAnalysis,
      });
    } catch (error) {
      if (error && typeof error === 'object' && 'type' in error) {
        return createToolErrorResponse(error as any, 'get_apple_doc_content');
      }
      return createStandardErrorResponse(error, 'get_apple_doc_content');
    }
  }

  public async listTechnologies(
    category?: string,
    language?: string,
    includeBeta: boolean = true,
    limit: number = API_LIMITS.DEFAULT_TECHNOLOGIES_LIMIT,
  ) {
    return this.handleAsyncOperation(
      () => handleListTechnologies(category, language, includeBeta, limit),
      'listTechnologies',
    );
  }

  public async searchAppleDesignDocs(
    query: string,
    contentType: 'all' | 'hig' | 'resource' | 'page' = 'all',
    platform: string = 'all',
    limit: number = 20,
  ) {
    return this.handleToolResultOperation(
      () => handleSearchAppleDesignDocs({
        query,
        contentType,
        platform,
        limit,
      }),
      'search_apple_design_docs',
    );
  }

  public async getAppleDesignContent(url: string) {
    return this.handleToolResultOperation(
      () => handleGetAppleDesignContent({ url }),
      'get_apple_design_content',
    );
  }

  public async listAppleDesignResources(
    category?: string,
    platform?: string,
    format?: string,
    searchQuery?: string,
    limit: number = 50,
  ) {
    return this.handleToolResultOperation(
      () => handleListAppleDesignResources({
        category,
        platform,
        format,
        searchQuery,
        limit,
      }),
      'list_apple_design_resources',
    );
  }

  public async downloadAppleDesignResource(
    resourceId?: string,
    url?: string,
    maxBytes?: number,
  ) {
    return this.handleToolResultOperation(
      () => handleDownloadAppleDesignResource({
        resourceId,
        url,
        maxBytes,
      }),
      'download_apple_design_resource',
    );
  }

  public async getAppleDesignExamples(
    url?: string,
    resourceId?: string,
    query?: string,
    limit: number = 3,
  ) {
    return this.handleToolResultOperation(
      () => handleGetAppleDesignExamples({
        url,
        resourceId,
        query,
        limit,
      }),
      'get_apple_design_examples',
    );
  }

  public async searchFrameworkSymbols(framework: string, symbolType: string = 'all', namePattern?: string, language: string = 'swift', limit: number = API_LIMITS.DEFAULT_FRAMEWORK_SYMBOLS_LIMIT) {
    return this.handleAsyncOperation(
      () => searchFrameworkSymbols(framework, symbolType, namePattern, language, limit),
      'searchFrameworkSymbols',
    );
  }

  public async getRelatedApis(
    apiUrl: string,
    includeInherited: boolean = true,
    includeConformance: boolean = true,
    includeSeeAlso: boolean = true,
  ) {
    return this.handleAsyncOperation(
      () => handleGetRelatedApis(apiUrl, includeInherited, includeConformance, includeSeeAlso),
      'getRelatedApis',
    );
  }

  public async resolveReferencesBatch(sourceUrl: string, maxReferences: number = API_LIMITS.DEFAULT_REFERENCES_LIMIT, filterByType: string = 'all') {
    return this.handleAsyncOperation(
      () => handleResolveReferencesBatch(sourceUrl, maxReferences, filterByType),
      'resolveReferencesBatch',
    );
  }

  public async getPlatformCompatibility(apiUrl: string, compareMode: string = 'single', includeRelated: boolean = false) {
    return this.handleAsyncOperation(
      () => handleGetPlatformCompatibility(apiUrl, compareMode, includeRelated),
      'getPlatformCompatibility',
    );
  }

  public async findSimilarApis(
    apiUrl: string,
    searchDepth: string = 'medium',
    filterByCategory?: string,
    includeAlternatives: boolean = true,
  ) {
    return this.handleAsyncOperation(
      () => handleFindSimilarApis(apiUrl, searchDepth, filterByCategory, includeAlternatives),
      'findSimilarApis',
    );
  }

  public async getDocumentationUpdates(
    category: string = 'all',
    technology?: string,
    year?: string,
    searchQuery?: string,
    includeBeta: boolean = true,
    limit: number = API_LIMITS.DEFAULT_DOCUMENTATION_UPDATES_LIMIT,
  ) {
    return this.handleAsyncOperation(
      () => handleGetDocumentationUpdates(category, technology, year, searchQuery, includeBeta, limit),
      'getDocumentationUpdates',
    );
  }

  public async getTechnologyOverviews(
    category?: string,
    platform: string = 'all',
    searchQuery?: string,
    includeSubcategories: boolean = true,
    limit: number = API_LIMITS.DEFAULT_TECHNOLOGY_OVERVIEWS_LIMIT,
  ) {
    return this.handleAsyncOperation(
      () => handleGetTechnologyOverviews(category, platform, searchQuery, includeSubcategories, limit),
      'getTechnologyOverviews',
    );
  }

  public async getSampleCode(
    framework?: string,
    beta: 'include' | 'exclude' | 'only' = 'include',
    searchQuery?: string,
    limit: number = API_LIMITS.DEFAULT_SAMPLE_CODE_LIMIT,
  ) {
    return this.handleAsyncOperation(
      () => handleGetSampleCode(framework, beta, searchQuery, limit),
      'getSampleCode',
    );
  }
}

function fatal(error: unknown): void {
  logger.error('Fatal error in main():', error);
  process.exit(1);
}

if (process.argv[2] === 'cli') {
  // The command line (bin/docs-librarian), the only way to run the plugin. Not gated on NODE_ENV: a user's shell may
  // export NODE_ENV=test, and the command must not then exit silently without doing anything.
  const server = new DocsLibrarian();
  disableLazyWarmUp();
  // An interrupted command must not look successful (128 + signal number).
  process.on('SIGINT', () => process.exit(130));
  process.on('SIGTERM', () => process.exit(143));
  process.on('unhandledRejection', (reason) => {
    logger.error('Unhandled Rejection, reason:', reason);
    process.exit(1);
  });
  process.on('uncaughtException', (error) => {
    logger.error('Uncaught Exception:', error);
    process.exit(1);
  });
  // A reader that closes the pipe early (`| head`) is not a failure.
  process.stdout.on('error', (error: NodeJS.ErrnoException) => process.exit(error.code === 'EPIPE' ? 0 : 1));
  // Resolves once the chunk is flushed, so the explicit exit below cannot truncate piped output.
  const write = (stream: NodeJS.WriteStream) => (text: string) =>
    new Promise<void>((resolve) => {
      stream.write(text, () => resolve());
    });
  void runCli(process.argv.slice(3), server, { stdout: write(process.stdout), stderr: write(process.stderr) })
    // Explicit exit: a handle left over by a tool must not keep a finished command running.
    .then((code) => process.exit(code))
    .catch(fatal);
} else if (process.env.JEST_WORKER_ID === undefined) {
  // There is no server mode: any other invocation gets the usage line. Jest imports this module with no command, and
  // must not exit; NODE_ENV is not used for that, because a user's shell may export NODE_ENV=test.
  process.stderr.write('docs-librarian is a command-line tool: run docs-librarian help\n');
  process.exit(2);
}
