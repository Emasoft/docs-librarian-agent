/**
 * Response format validation tests
 *
 * These tests ensure that all MCP tool responses follow the correct format
 * and prevent nested response structure issues.
 */


// Mock wwdc-data-source before importing anything that uses it
jest.mock('../src/utils/wwdc-data-source.js', () => ({
  loadGlobalMetadata: jest.fn(),
  loadTopicIndex: jest.fn(),
  loadYearIndex: jest.fn(),
  loadVideoData: jest.fn(),
  loadAllVideos: jest.fn(),
  clearDataCache: jest.fn(),
  isDataAvailable: jest.fn().mockResolvedValue(true),
}));

import AppleDeveloperDocsMCPServer from '../src/index.js';
import { handleDownloadAppleDesignResource } from '../src/tools/design-docs.js';
import { contentText, toolIsError } from './helpers/test-helpers.js';
import type { fetchAppleDocsSearch } from '../src/tools/apple-search-api.js';
import type { handleGetAppleDesignContent, handleGetAppleDesignExamples, handleListAppleDesignResources, handleSearchAppleDesignDocs } from '../src/tools/design-docs.js';
import type { fetchAppleDocJson } from '../src/tools/doc-fetcher.js';
import type { handleFindSimilarApis } from '../src/tools/find-similar-apis.js';
import type { handleGetDocumentationUpdates } from '../src/tools/get-documentation-updates.js';
import type { handleGetPlatformCompatibility } from '../src/tools/get-platform-compatibility.js';
import type { handleGetRelatedApis } from '../src/tools/get-related-apis.js';
import type { handleGetSampleCode } from '../src/tools/get-sample-code.js';
import type { handleGetTechnologyOverviews } from '../src/tools/get-technology-overviews.js';
import type { handleListTechnologies } from '../src/tools/list-technologies.js';
import type { handleResolveReferencesBatch } from '../src/tools/resolve-references-batch.js';
import type { searchFrameworkSymbols } from '../src/tools/search-framework-symbols.js';
import type { generateUrlCacheKey } from '../src/utils/cache.js';

// Mock external dependencies
// The search backend is Apple's internal JSON API (src/tools/apple-search-api.ts),
// fetched via a raw POST -- not httpClient.getText -- since commit e424410 (issue #51, #43).
jest.mock('../src/tools/apple-search-api.js', () => ({
  fetchAppleDocsSearch: jest.fn<ReturnType<typeof fetchAppleDocsSearch>, Parameters<typeof fetchAppleDocsSearch>>().mockResolvedValue([
    {
      title: 'NavigationStack',
      url: 'https://developer.apple.com/documentation/swiftui/navigationstack',
      type: 'documentation',
      description: 'A view that displays a root view and enables you to present additional views over the root view.',
      framework: 'swiftui',
    },
  ]),
}));

jest.mock('../src/utils/logger.js', () => ({
  logger: {
    info: jest.fn(),
    error: jest.fn(),
    warn: jest.fn(),
    debug: jest.fn(),
  },
}));

jest.mock('../src/utils/cache.js', () => ({
  apiCache: {
    get: jest.fn().mockReturnValue(null),
    set: jest.fn(),
    has: jest.fn<boolean, [string]>().mockReturnValue(false),
  },
  generateUrlCacheKey: jest.fn<ReturnType<typeof generateUrlCacheKey>, Parameters<typeof generateUrlCacheKey>>().mockReturnValue('test-cache-key'),
}));

// Mock all handler functions to return proper string responses
jest.mock('../src/tools/list-technologies.js', () => ({
  handleListTechnologies: jest.fn<ReturnType<typeof handleListTechnologies>, Parameters<typeof handleListTechnologies>>().mockResolvedValue('Mock technologies list'),
}));

jest.mock('../src/tools/search-framework-symbols.js', () => ({
  searchFrameworkSymbols: jest.fn<ReturnType<typeof searchFrameworkSymbols>, Parameters<typeof searchFrameworkSymbols>>().mockResolvedValue('Mock framework symbols'),
}));

jest.mock('../src/tools/get-related-apis.js', () => ({
  handleGetRelatedApis: jest.fn<ReturnType<typeof handleGetRelatedApis>, Parameters<typeof handleGetRelatedApis>>().mockResolvedValue('Mock related APIs'),
}));

jest.mock('../src/tools/resolve-references-batch.js', () => ({
  handleResolveReferencesBatch: jest.fn<ReturnType<typeof handleResolveReferencesBatch>, Parameters<typeof handleResolveReferencesBatch>>().mockResolvedValue('Mock references'),
}));

jest.mock('../src/tools/get-platform-compatibility.js', () => ({
  handleGetPlatformCompatibility: jest.fn<ReturnType<typeof handleGetPlatformCompatibility>, Parameters<typeof handleGetPlatformCompatibility>>().mockResolvedValue('Mock platform compatibility'),
}));

jest.mock('../src/tools/find-similar-apis.js', () => ({
  handleFindSimilarApis: jest.fn<ReturnType<typeof handleFindSimilarApis>, Parameters<typeof handleFindSimilarApis>>().mockResolvedValue('Mock similar APIs'),
}));

jest.mock('../src/tools/get-documentation-updates.js', () => ({
  handleGetDocumentationUpdates: jest.fn<ReturnType<typeof handleGetDocumentationUpdates>, Parameters<typeof handleGetDocumentationUpdates>>().mockResolvedValue('Mock documentation updates'),
}));

jest.mock('../src/tools/get-technology-overviews.js', () => ({
  handleGetTechnologyOverviews: jest.fn<ReturnType<typeof handleGetTechnologyOverviews>, Parameters<typeof handleGetTechnologyOverviews>>().mockResolvedValue('Mock technology overviews'),
}));

jest.mock('../src/tools/get-sample-code.js', () => ({
  handleGetSampleCode: jest.fn<ReturnType<typeof handleGetSampleCode>, Parameters<typeof handleGetSampleCode>>().mockResolvedValue('Mock sample code'),
}));

jest.mock('../src/tools/doc-fetcher.js', () => ({
  fetchAppleDocJson: jest.fn<ReturnType<typeof fetchAppleDocJson>, Parameters<typeof fetchAppleDocJson>>().mockResolvedValue({
    content: [{
      type: 'text',
      text: 'Mock doc content',
    }],
  }),
}));

jest.mock('../src/tools/design-docs.js', () => ({
  handleSearchAppleDesignDocs: jest.fn<ReturnType<typeof handleSearchAppleDesignDocs>, Parameters<typeof handleSearchAppleDesignDocs>>().mockResolvedValue({
    content: [{
      type: 'text',
      text: 'Mock Apple Design search results',
    }],
  }),
  handleGetAppleDesignContent: jest.fn<ReturnType<typeof handleGetAppleDesignContent>, Parameters<typeof handleGetAppleDesignContent>>().mockResolvedValue({
    content: [{
      type: 'text',
      text: 'Mock Apple Design content',
    }],
  }),
  handleListAppleDesignResources: jest.fn<ReturnType<typeof handleListAppleDesignResources>, Parameters<typeof handleListAppleDesignResources>>().mockResolvedValue({
    content: [{
      type: 'text',
      text: 'Mock Apple Design resources',
    }],
  }),
  handleDownloadAppleDesignResource: jest.fn<ReturnType<typeof handleDownloadAppleDesignResource>, Parameters<typeof handleDownloadAppleDesignResource>>().mockResolvedValue({
    content: [
      {
        type: 'text',
        text: 'Mock downloaded Apple Design resource',
      },
      {
        type: 'resource_link',
        uri: 'apple-design://cache/test/example.zip',
        name: 'example.zip',
        mimeType: 'application/zip',
      },
    ],
  }),
  handleGetAppleDesignExamples: jest.fn<ReturnType<typeof handleGetAppleDesignExamples>, Parameters<typeof handleGetAppleDesignExamples>>().mockResolvedValue({
    content: [
      {
        type: 'text',
        text: 'Mock Apple Design examples',
      },
      {
        type: 'image',
        data: Buffer.from('image').toString('base64'),
        mimeType: 'image/png',
      },
    ],
  }),
}));

describe('Response Format Validation', () => {
  let server: AppleDeveloperDocsMCPServer;

  beforeEach(() => {
    server = new AppleDeveloperDocsMCPServer();
    jest.clearAllMocks();
  });

  /**
   * Valid MCP response format should be:
   * {
   *   content: [
   *     {
   *       type: 'text' | 'image' | 'resource_link' | 'resource',
   *       text?: string,
   *       data?: string,
   *       uri?: string
   *     }
   *   ],
   *   isError?: boolean
   * }
   */
  const validateResponseFormat = (response: any) => {
    expect(response).toHaveProperty('content');
    expect(Array.isArray(response.content)).toBe(true);
    expect(response.content.length).toBeGreaterThan(0);

    response.content.forEach((item: any) => {
      expect(item).toHaveProperty('type');
      expect(['text', 'image', 'resource_link', 'resource']).toContain(item.type);

      if (item.type === 'text') {
        expect(item).toHaveProperty('text');
        expect(typeof item.text).toBe('string');

        // Ensure text is not a nested object (the main issue we're preventing)
        expect(typeof item.text).not.toBe('object');
        expect(item.text).not.toHaveProperty('content');
      }

      if (item.type === 'image') {
        expect(item).toHaveProperty('data');
        expect(item).toHaveProperty('mimeType');
        expect(typeof item.data).toBe('string');
        expect(typeof item.mimeType).toBe('string');
      }

      if (item.type === 'resource_link') {
        expect(item).toHaveProperty('uri');
        expect(item).toHaveProperty('name');
        expect(typeof item.uri).toBe('string');
        expect(typeof item.name).toBe('string');
      }
    });
  };

  describe('searchAppleDocs response format', () => {
    it('should return properly formatted response for valid query', async () => {
      const response = await server.searchAppleDocs('SwiftUI', 'all');

      validateResponseFormat(response);
      expect(typeof response.content[0].text).toBe('string');
      expect(response.content[0].text).toContain('Apple Documentation Search Results');
    });

    it('should return properly formatted error response for invalid input', async () => {
      const response = await server.searchAppleDocs('', 'all');

      validateResponseFormat(response);
      expect(toolIsError(response)).toBe(true);
      expect(response.content[0].text).toContain('Error:');
    });
  });

  describe('All MCP tools response format consistency', () => {
    const toolTests = [
      {
        name: 'listTechnologies',
        method: () => server.listTechnologies(),
      },
      {
        name: 'searchFrameworkSymbols',
        method: () => server.searchFrameworkSymbols('SwiftUI'),
      },
      {
        name: 'getAppleDocContent',
        method: () => server.getAppleDocContent('https://developer.apple.com/documentation/swiftui'),
      },
      {
        name: 'getRelatedApis',
        method: () => server.getRelatedApis('https://developer.apple.com/documentation/swiftui/view'),
      },
      {
        name: 'resolveReferencesBatch',
        method: () => server.resolveReferencesBatch('https://developer.apple.com/documentation/swiftui'),
      },
      {
        name: 'getPlatformCompatibility',
        method: () => server.getPlatformCompatibility('https://developer.apple.com/documentation/swiftui/view'),
      },
      {
        name: 'findSimilarApis',
        method: () => server.findSimilarApis('https://developer.apple.com/documentation/swiftui/view'),
      },
      {
        name: 'getDocumentationUpdates',
        method: () => server.getDocumentationUpdates(),
      },
      {
        name: 'getTechnologyOverviews',
        method: () => server.getTechnologyOverviews(),
      },
      {
        name: 'getSampleCode',
        method: () => server.getSampleCode(),
      },
      {
        name: 'searchAppleDesignDocs',
        method: () => server.searchAppleDesignDocs('layout'),
      },
      {
        name: 'getAppleDesignContent',
        method: () => server.getAppleDesignContent('https://developer.apple.com/design/human-interface-guidelines/layout'),
      },
      {
        name: 'listAppleDesignResources',
        method: () => server.listAppleDesignResources(),
      },
      {
        name: 'downloadAppleDesignResource',
        method: () => server.downloadAppleDesignResource(undefined, 'https://developer.apple.com/design/downloads/templates.zip'),
      },
      {
        name: 'getAppleDesignExamples',
        method: () => server.getAppleDesignExamples('https://developer.apple.com/design/human-interface-guidelines/layout'),
      },
    ];

    toolTests.forEach(({ name, method }) => {
      it(`${name} should return properly formatted response`, async () => {
        const response = await method();

        validateResponseFormat(response);
        expect(typeof response.content[0].text).toBe('string');
      });
    });

    it('should delegate Apple Design URLs from getAppleDocContent without nesting', async () => {
      const response = await server.getAppleDocContent(
        'https://developer.apple.com/design/human-interface-guidelines/layout',
      );

      validateResponseFormat(response);
      expect(response.content[0].text).toContain('Mock Apple Design content');
    });
  });

  describe('Error response format consistency', () => {
    it('should maintain consistent error format across all tools', async () => {
      // Test with invalid URL to trigger error in getAppleDocContent
      const response = await server.getAppleDocContent('invalid-url');

      validateResponseFormat(response);
      expect(toolIsError(response)).toBe(true);
      expect(response.content[0].text).toContain('Error:');
    });

    it('should handle network errors with proper format', async () => {
      // Mock network failure
      const { fetchAppleDocsSearch } = await import('../src/tools/apple-search-api.js');
      (fetchAppleDocsSearch as jest.Mock).mockRejectedValueOnce(new Error('Network error'));

      const response = await server.searchAppleDocs('SwiftUI', 'all');

      validateResponseFormat(response);
      expect(toolIsError(response)).toBe(true);
    });

    it('should format Apple Design handler errors without nesting', async () => {
      (handleDownloadAppleDesignResource as jest.Mock).mockRejectedValueOnce(
        new Error('A resourceId or direct URL is required.'),
      );

      const response = await server.downloadAppleDesignResource();

      validateResponseFormat(response);
      expect(toolIsError(response)).toBe(true);
      expect(contentText(response.content[0])).toContain('A resourceId or direct URL is required.');
    });
  });

  describe('Regression tests for nested response issue', () => {
    it('should not return nested content objects in searchAppleDocs', async () => {
      const response = await server.searchAppleDocs('SwiftUI', 'all');

      // Specifically check that text is not an object with content property
      const textContent = response.content[0].text;
      expect(typeof textContent).toBe('string');
      expect(textContent).not.toHaveProperty('content');

      // The typeof assertion above already rejects the nested structure { content: [{ type: 'text', text: { content: [...] } }] }.
    });

    it('should prevent double-wrapping of response content', async () => {
      const response = await server.searchAppleDocs('SwiftUI', 'all');

      // Check that the response is not double-wrapped
      expect(response.content).toBeDefined();
      expect(Array.isArray(response.content)).toBe(true);

      const firstItem = response.content[0];
      expect(firstItem.type).toBe('text');
      expect(typeof firstItem.text).toBe('string');

      // Parse the text to ensure it's not stringified JSON with a nested content structure (WHY a variable and not
      // try/fail: TRDD-LLK9H3EW, fail() does not exist in jest-circus and an empty catch swallowed the assertion).
      let parsed: unknown;
      try {
        parsed = JSON.parse(firstItem.text);
      } catch {
        parsed = undefined;
      }
      expect(parsed).not.toEqual(expect.objectContaining({ content: expect.anything() }));
    });

    it('should not return nested content objects in getAppleDocContent', async () => {
      const response = await server.getAppleDocContent('https://developer.apple.com/documentation/uikit/uiviewcontroller');

      // Specifically check that text is not an object with content property
      const textContent = response.content[0].text;
      expect(typeof textContent).toBe('string');
      expect(textContent).not.toHaveProperty('content');

      // The typeof assertion above already rejects the nested structure { content: [{ type: 'text', text: { content: [...] } }] }.
    });

    it('should prevent double-wrapping in getAppleDocContent when fetchAppleDocJson returns MCP format', async () => {
      const response = await server.getAppleDocContent('https://developer.apple.com/documentation/swiftui/view');

      // Verify the response structure is correct
      validateResponseFormat(response);

      // Check that the response is not double-wrapped
      expect(response.content).toBeDefined();
      expect(Array.isArray(response.content)).toBe(true);

      const firstItem = response.content[0];
      expect(firstItem.type).toBe('text');
      expect(typeof firstItem.text).toBe('string');

      // Ensure the text content is not a stringified MCP response. WHY a variable and not try/fail (TRDD-LLK9H3EW):
      // fail() does not exist in jest-circus, and an empty catch swallowed the assertion; plain text is not JSON,
      // which is the expected case and leaves parsed undefined.
      let parsed: unknown;
      try {
        parsed = JSON.parse(firstItem.text);
      } catch {
        parsed = undefined;
      }
      expect(parsed).not.toEqual(expect.objectContaining({ content: expect.any(Array) }));
    });

    it('should handle getAppleDocContent with enhanced options without nesting', async () => {
      // Test with all enhanced options enabled
      const response = await server.getAppleDocContent(
        'https://developer.apple.com/documentation/swiftui/view',
        true,  // includeRelatedApis
        true,  // includeReferences
        true,  // includeSimilarApis
        true,   // includePlatformAnalysis
      );

      validateResponseFormat(response);

      const textContent = response.content[0].text;
      expect(typeof textContent).toBe('string');
      expect(textContent).not.toHaveProperty('content');

      // Verify that enhanced content was requested (mock should still return simple content)
      expect(textContent).toContain('Mock doc content');
    });
  });

  describe('Response size and performance validation', () => {
    it('should return reasonable response sizes', async () => {
      const response = await server.searchAppleDocs('SwiftUI', 'all');

      validateResponseFormat(response);

      const responseText = response.content[0].text;
      expect(responseText.length).toBeLessThan(50000); // 50KB limit
      expect(responseText.length).toBeGreaterThan(10); // Not empty
    });

    it('should handle large responses gracefully', async () => {
      // Mock a large set of search results
      const largeResults = Array.from({ length: 100 }, (_, i) => ({
        title: `Test Result ${i}`,
        url: `https://developer.apple.com/documentation/swiftui/testresult${i}`,
        type: 'documentation',
        description: 'Description'.repeat(20),
      }));

      const { fetchAppleDocsSearch } = await import('../src/tools/apple-search-api.js');
      jest.mocked(fetchAppleDocsSearch).mockResolvedValueOnce(largeResults);

      const response = await server.searchAppleDocs('SwiftUI', 'all');

      validateResponseFormat(response);
      // Should handle large responses without breaking format
      expect(response.content[0].text).toBeDefined();
    });
  });
});
