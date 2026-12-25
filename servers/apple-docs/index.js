#!/usr/bin/env node
import { formatSearchResultsResponse } from "./tools/search-parser.js";
import { fetchAppleDocsSearch } from "./tools/apple-search-api.js";
import { searchRelevanceSelected, searchRelevanceUnselected } from "./tools/search-relevance.js";
import { selectWithJev, resolveSelect } from "./utils/jev-select.js";
import { resolveRanking } from "./utils/ranking.js";
import { fetchAppleDocJson } from "./tools/doc-fetcher.js";
import { handleListTechnologies } from "./tools/list-technologies.js";
import { searchFrameworkSymbols } from "./tools/search-framework-symbols.js";
import { handleGetRelatedApis } from "./tools/get-related-apis.js";
import { runCli } from "./cli.js";
import { handleResolveReferencesBatch } from "./tools/resolve-references-batch.js";
import { handleGetPlatformCompatibility } from "./tools/get-platform-compatibility.js";
import { handleFindSimilarApis } from "./tools/find-similar-apis.js";
import { handleGetDocumentationUpdates } from "./tools/get-documentation-updates.js";
import { handleGetTechnologyOverviews } from "./tools/get-technology-overviews.js";
import { handleGetSampleCode } from "./tools/get-sample-code.js";
import {
  handleDownloadAppleDesignResource,
  handleGetAppleDesignContent,
  handleGetAppleDesignExamples,
  handleListAppleDesignResources,
  handleSearchAppleDesignDocs
} from "./tools/design-docs.js";
import { APPLE_URLS } from "./utils/constants.js";
import { AppError } from "./types/error.js";
import { isAppleDesignUrl, isValidAppleDeveloperUrl } from "./utils/url-converter.js";
import { validateInput, ErrorType, createStandardErrorResponse, createToolErrorResponse } from "./utils/error-handler.js";
import { logger } from "./utils/logger.js";
import { API_LIMITS } from "./utils/constants.js";
function isAppError(error) {
  return typeof error === "object" && error !== null && "type" in error && "message" in error;
}
class DocsLibrarian {
  /**
   * Helper method to handle async operations with consistent error handling
   */
  async handleAsyncOperation(operation, operationName) {
    try {
      const result = await operation();
      return {
        content: [
          {
            type: "text",
            text: result
          }
        ]
      };
    } catch (error) {
      if (isAppError(error)) {
        return createToolErrorResponse(error, operationName);
      }
      return createStandardErrorResponse(error, operationName);
    }
  }
  async handleToolResultOperation(operation, operationName) {
    try {
      return await operation();
    } catch (error) {
      if (isAppError(error)) {
        return createToolErrorResponse(error, operationName);
      }
      return createStandardErrorResponse(error, operationName);
    }
  }
  async searchAppleDocs(query, type = "all", select, maxResults, ranking) {
    try {
      const queryValidation = validateInput(query, "Search query");
      if (queryValidation) {
        return createToolErrorResponse(queryValidation, "search_apple_docs");
      }
      const route = resolveRanking(ranking, "docs");
      const useJev = resolveSelect(select);
      const searchUrl = `${APPLE_URLS.SEARCH}?q=${encodeURIComponent(query)}`;
      logger.info(`Searching Apple docs for: ${query} (ranking: ${route})`);
      if (route === "relevance") {
        return useJev ? await searchRelevanceSelected(query, type, searchUrl, maxResults) : await searchRelevanceUnselected(query, type, searchUrl);
      }
      let results = await fetchAppleDocsSearch(query, type, searchUrl);
      let noStrongMatch = false;
      let scored;
      if (useJev && results.length > 0) {
        const rows = results.map((r) => ({
          title: r.title,
          // An empty description is omitted, not sent as an empty field.
          summary: r.description || void 0,
          url: r.url,
          topics: r.framework
        }));
        const jev = await selectWithJev(query, rows, { maxResults, source: "docs" });
        results = jev.selected.map((s) => ({ ...results[s.index], score: s.score }));
        noStrongMatch = jev.noStrongMatch;
        scored = jev.scored;
      }
      return formatSearchResultsResponse(results, query, searchUrl, type, { ranking: "classic", noStrongMatch, scored });
    } catch (error) {
      if (error && typeof error === "object" && "type" in error) {
        return createToolErrorResponse(error, "search_apple_docs");
      }
      return createStandardErrorResponse(error, "search_apple_docs");
    }
  }
  async getAppleDocContent(url, includeRelatedApis = false, includeReferences = false, includeSimilarApis = false, includePlatformAnalysis = false) {
    try {
      const urlValidation = validateInput(url, "URL");
      if (urlValidation) {
        return createToolErrorResponse(urlValidation, "get_apple_doc_content");
      }
      if (!isValidAppleDeveloperUrl(url)) {
        return createToolErrorResponse(new AppError({
          type: ErrorType.INVALID_INPUT,
          message: "URL must be from developer.apple.com"
        }), "get_apple_doc_content");
      }
      if (isAppleDesignUrl(url)) {
        return await this.getAppleDesignContent(url);
      }
      return await fetchAppleDocJson(url, {
        includeRelatedApis,
        includeReferences,
        includeSimilarApis,
        includePlatformAnalysis
      });
    } catch (error) {
      if (error && typeof error === "object" && "type" in error) {
        return createToolErrorResponse(error, "get_apple_doc_content");
      }
      return createStandardErrorResponse(error, "get_apple_doc_content");
    }
  }
  async listTechnologies(category, language, includeBeta = true, limit = API_LIMITS.DEFAULT_TECHNOLOGIES_LIMIT) {
    return this.handleAsyncOperation(
      () => handleListTechnologies(category, language, includeBeta, limit),
      "listTechnologies"
    );
  }
  async searchAppleDesignDocs(query, contentType = "all", platform = "all", limit = 20) {
    return this.handleToolResultOperation(
      () => handleSearchAppleDesignDocs({
        query,
        contentType,
        platform,
        limit
      }),
      "search_apple_design_docs"
    );
  }
  async getAppleDesignContent(url) {
    return this.handleToolResultOperation(
      () => handleGetAppleDesignContent({ url }),
      "get_apple_design_content"
    );
  }
  async listAppleDesignResources(category, platform, format, searchQuery, limit = 50) {
    return this.handleToolResultOperation(
      () => handleListAppleDesignResources({
        category,
        platform,
        format,
        searchQuery,
        limit
      }),
      "list_apple_design_resources"
    );
  }
  async downloadAppleDesignResource(resourceId, url, maxBytes) {
    return this.handleToolResultOperation(
      () => handleDownloadAppleDesignResource({
        resourceId,
        url,
        maxBytes
      }),
      "download_apple_design_resource"
    );
  }
  async getAppleDesignExamples(url, resourceId, query, limit = 3) {
    return this.handleToolResultOperation(
      () => handleGetAppleDesignExamples({
        url,
        resourceId,
        query,
        limit
      }),
      "get_apple_design_examples"
    );
  }
  async searchFrameworkSymbols(framework, symbolType = "all", namePattern, language = "swift", limit = API_LIMITS.DEFAULT_FRAMEWORK_SYMBOLS_LIMIT) {
    return this.handleAsyncOperation(
      () => searchFrameworkSymbols(framework, symbolType, namePattern, language, limit),
      "searchFrameworkSymbols"
    );
  }
  async getRelatedApis(apiUrl, includeInherited = true, includeConformance = true, includeSeeAlso = true) {
    return this.handleAsyncOperation(
      () => handleGetRelatedApis(apiUrl, includeInherited, includeConformance, includeSeeAlso),
      "getRelatedApis"
    );
  }
  async resolveReferencesBatch(sourceUrl, maxReferences = API_LIMITS.DEFAULT_REFERENCES_LIMIT, filterByType = "all") {
    return this.handleAsyncOperation(
      () => handleResolveReferencesBatch(sourceUrl, maxReferences, filterByType),
      "resolveReferencesBatch"
    );
  }
  async getPlatformCompatibility(apiUrl, compareMode = "single", includeRelated = false) {
    return this.handleAsyncOperation(
      () => handleGetPlatformCompatibility(apiUrl, compareMode, includeRelated),
      "getPlatformCompatibility"
    );
  }
  async findSimilarApis(apiUrl, searchDepth = "medium", filterByCategory, includeAlternatives = true) {
    return this.handleAsyncOperation(
      () => handleFindSimilarApis(apiUrl, searchDepth, filterByCategory, includeAlternatives),
      "findSimilarApis"
    );
  }
  async getDocumentationUpdates(category = "all", technology, year, searchQuery, includeBeta = true, limit = API_LIMITS.DEFAULT_DOCUMENTATION_UPDATES_LIMIT) {
    return this.handleAsyncOperation(
      () => handleGetDocumentationUpdates(category, technology, year, searchQuery, includeBeta, limit),
      "getDocumentationUpdates"
    );
  }
  async getTechnologyOverviews(category, platform = "all", searchQuery, includeSubcategories = true, limit = API_LIMITS.DEFAULT_TECHNOLOGY_OVERVIEWS_LIMIT) {
    return this.handleAsyncOperation(
      () => handleGetTechnologyOverviews(category, platform, searchQuery, includeSubcategories, limit),
      "getTechnologyOverviews"
    );
  }
  async getSampleCode(framework, beta = "include", searchQuery, limit = API_LIMITS.DEFAULT_SAMPLE_CODE_LIMIT) {
    return this.handleAsyncOperation(
      () => handleGetSampleCode(framework, beta, searchQuery, limit),
      "getSampleCode"
    );
  }
}
function fatal(error) {
  logger.error("Fatal error in main():", error);
  process.exit(1);
}
if (process.argv[2] === "cli") {
  const server = new DocsLibrarian();
  process.on("SIGINT", () => process.exit(130));
  process.on("SIGTERM", () => process.exit(143));
  process.on("unhandledRejection", (reason) => {
    logger.error("Unhandled Rejection, reason:", reason);
    process.exit(1);
  });
  process.on("uncaughtException", (error) => {
    logger.error("Uncaught Exception:", error);
    process.exit(1);
  });
  process.stdout.on("error", (error) => process.exit(error.code === "EPIPE" ? 0 : 1));
  const write = (stream) => (text) => new Promise((resolve) => {
    stream.write(text, () => resolve());
  });
  void runCli(process.argv.slice(3), server, { stdout: write(process.stdout), stderr: write(process.stderr) }).then((code) => process.exit(code)).catch(fatal);
} else if (process.env.JEST_WORKER_ID === void 0) {
  process.stderr.write("docs-librarian is a command-line tool: run docs-librarian help\n");
  process.exit(2);
}
export {
  DocsLibrarian as default
};
