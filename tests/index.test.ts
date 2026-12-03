import { describe, it, expect, beforeEach } from '@jest/globals';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListResourcesRequestSchema,
  ListToolsRequestSchema,
  ReadResourceRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';
import { readFileSync } from 'node:fs';
import path from 'node:path';

// Mock all dependencies
jest.mock('@modelcontextprotocol/sdk/server/index.js');
jest.mock('@modelcontextprotocol/sdk/server/stdio.js');
jest.mock('../src/tools/definitions.js', () => ({
  toolDefinitions: [
    {
      name: 'test_tool',
      description: 'Test tool',
      inputSchema: {
        type: 'object',
        properties: {
          input: { type: 'string' },
        },
        required: ['input'],
      },
    },
  ],
}));
jest.mock('../src/tools/handlers.js', () => ({
  handleToolCall: jest.fn().mockResolvedValue({
    content: [{ type: 'text', text: 'Test result' }],
  }),
}));
jest.mock('../src/tools/design-docs.js', () => ({
  handleSearchAppleDesignDocs: jest.fn().mockResolvedValue({
    content: [{ type: 'text', text: 'Design search results' }],
  }),
  handleGetAppleDesignContent: jest.fn().mockResolvedValue({
    content: [{ type: 'text', text: 'Design content' }],
  }),
  handleListAppleDesignResources: jest.fn().mockResolvedValue({
    content: [{ type: 'text', text: 'Design resources' }],
  }),
  handleDownloadAppleDesignResource: jest.fn().mockResolvedValue({
    content: [{ type: 'text', text: 'Downloaded design resource' }],
  }),
  handleGetAppleDesignExamples: jest.fn().mockResolvedValue({
    content: [{ type: 'image', data: 'aW1hZ2U=', mimeType: 'image/png' }],
  }),
  listCachedDesignResources: jest.fn().mockResolvedValue({
    resources: [
      {
        uri: 'apple-design://cache/test/example.zip',
        name: 'example.zip',
        mimeType: 'application/zip',
      },
    ],
  }),
  readCachedDesignResource: jest.fn().mockResolvedValue({
    contents: [
      {
        uri: 'apple-design://cache/test/example.zip',
        mimeType: 'application/zip',
        blob: 'emlw',
      },
    ],
  }),
}));

// TRDD-ENI8BEI9: cache warm-up is lazy (first Apple tool call, src/tools/handlers.ts), so run() must start
// none of it; mocking the module keeps this suite off the network and lets the run() test assert that.
jest.mock('../src/utils/cache-warmer.js', () => ({
  warmUpCaches: jest.fn().mockResolvedValue(undefined),
  schedulePeriodicCacheRefresh: jest.fn(),
  abortWarmUp: jest.fn(),
}));

// Import after mocks
import { handleToolCall } from '../src/tools/handlers.js';
import { warmUpCaches, schedulePeriodicCacheRefresh } from '../src/utils/cache-warmer.js';
import {
  listCachedDesignResources,
  readCachedDesignResource,
} from '../src/tools/design-docs.js';

describe('AppleDeveloperDocsMCPServer', () => {
  let mockServer: any;
  let mockTransport: any;
  let AppleDeveloperDocsMCPServer: any;

  beforeEach(async () => {
    jest.clearAllMocks();

    // Setup mock server
    mockServer = {
      setRequestHandler: jest.fn(),
      connect: jest.fn(),
    };
    (Server as jest.MockedClass<typeof Server>).mockImplementation(() => mockServer);

    // Setup mock transport
    mockTransport = {};
    (StdioServerTransport as jest.MockedClass<typeof StdioServerTransport>).mockImplementation(() => mockTransport);

    // Import the class after mocks are set up
    const module = await import('../src/index.js');
    AppleDeveloperDocsMCPServer = module.default;
  });

  describe('constructor', () => {
    it('should create server with correct configuration', () => {
      new AppleDeveloperDocsMCPServer();

      expect(Server).toHaveBeenCalledWith(
        {
          name: 'apple-docs-mcp',
          // The server must report package.json's version: the single source that
          // tests/plugin-manifest-consistency.test.ts also pins plugin.json to.
          version: (JSON.parse(readFileSync(path.resolve(__dirname, '../package.json'), 'utf8')) as { version: string }).version,
        },
        {
          capabilities: {
            tools: {},
            resources: {},
          },
        },
      );
    });

    it('should setup tools and error handling', () => {
      new AppleDeveloperDocsMCPServer();

      // Should register tools and resources request handlers
      expect(mockServer.setRequestHandler).toHaveBeenCalledTimes(4);

      // First call should be for ListToolsRequestSchema
      expect(mockServer.setRequestHandler).toHaveBeenNthCalledWith(
        1,
        ListToolsRequestSchema,
        expect.any(Function),
      );

      // Second call should be for CallToolRequestSchema
      expect(mockServer.setRequestHandler).toHaveBeenNthCalledWith(
        2,
        CallToolRequestSchema,
        expect.any(Function),
      );

      expect(mockServer.setRequestHandler).toHaveBeenNthCalledWith(
        3,
        ListResourcesRequestSchema,
        expect.any(Function),
      );

      expect(mockServer.setRequestHandler).toHaveBeenNthCalledWith(
        4,
        ReadResourceRequestSchema,
        expect.any(Function),
      );
    });
  });

  describe('tool listing', () => {
    it('should return tool definitions when listing tools', async () => {
      new AppleDeveloperDocsMCPServer();

      // Get the handler function
      const listToolsHandler = mockServer.setRequestHandler.mock.calls[0][1];
      const result = await listToolsHandler({});

      expect(result).toEqual({
        tools: [
          {
            name: 'test_tool',
            description: 'Test tool',
            inputSchema: {
              type: 'object',
              properties: {
                input: { type: 'string' },
              },
              required: ['input'],
            },
          },
        ],
      });
    });
  });

  describe('tool calling', () => {
    it('should handle tool calls successfully', async () => {
      const server = new AppleDeveloperDocsMCPServer();

      // Get the handler function
      const callToolHandler = mockServer.setRequestHandler.mock.calls[1][1];
      const result = await callToolHandler({
        params: {
          name: 'test_tool',
          arguments: { input: 'test' },
        },
      });

      expect(handleToolCall).toHaveBeenCalledWith('test_tool', { input: 'test' }, server);
      expect(result).toEqual({
        content: [{ type: 'text', text: 'Test result' }],
      });
    });

    it('should handle tool call errors', async () => {
      new AppleDeveloperDocsMCPServer();
      (handleToolCall as jest.Mock).mockRejectedValueOnce(new Error('Tool error'));

      // Get the handler function
      const callToolHandler = mockServer.setRequestHandler.mock.calls[1][1];
      const result = await callToolHandler({
        params: {
          name: 'test_tool',
          arguments: { input: 'test' },
        },
      });

      expect(result).toEqual({
        content: [
          {
            type: 'text',
            text: 'Error: Tool error',
          },
        ],
        isError: true,
      });
    });

    it('should handle non-Error exceptions', async () => {
      new AppleDeveloperDocsMCPServer();
      (handleToolCall as jest.Mock).mockRejectedValueOnce('String error');

      // Get the handler function
      const callToolHandler = mockServer.setRequestHandler.mock.calls[1][1];
      const result = await callToolHandler({
        params: {
          name: 'test_tool',
          arguments: { input: 'test' },
        },
      });

      expect(result).toEqual({
        content: [
          {
            type: 'text',
            text: 'Error: An unknown error occurred',
          },
        ],
        isError: true,
      });
    });
  });

  describe('resource listing and reading', () => {
    it('should list cached Apple Design resources', async () => {
      new AppleDeveloperDocsMCPServer();

      const listResourcesHandler = mockServer.setRequestHandler.mock.calls[2][1];
      const result = await listResourcesHandler({});

      expect(listCachedDesignResources).toHaveBeenCalledWith();
      expect(result).toEqual({
        resources: [
          {
            uri: 'apple-design://cache/test/example.zip',
            name: 'example.zip',
            mimeType: 'application/zip',
          },
        ],
      });
    });

    it('should read cached Apple Design resources as blob contents', async () => {
      new AppleDeveloperDocsMCPServer();

      const readResourcesHandler = mockServer.setRequestHandler.mock.calls[3][1];
      const result = await readResourcesHandler({
        params: {
          uri: 'apple-design://cache/test/example.zip',
        },
      });

      expect(readCachedDesignResource).toHaveBeenCalledWith(
        'apple-design://cache/test/example.zip',
      );
      expect(result).toEqual({
        contents: [
          {
            uri: 'apple-design://cache/test/example.zip',
            mimeType: 'application/zip',
            blob: 'emlw',
          },
        ],
      });
    });
  });

  describe('run method', () => {
    it('should create transport and start server', async () => {
      const server = new AppleDeveloperDocsMCPServer();
      await server.run();

      expect(StdioServerTransport).toHaveBeenCalled();
      expect(mockServer.connect).toHaveBeenCalledWith(mockTransport);
    });

    it('should not start any cache warm-up (TRDD-ENI8BEI9: warm-up is lazy)', async () => {
      const server = new AppleDeveloperDocsMCPServer();
      await server.run();

      expect(warmUpCaches).not.toHaveBeenCalled();
      expect(schedulePeriodicCacheRefresh).not.toHaveBeenCalled();
    });
  });

  describe('public methods', () => {
    let server: any;

    beforeEach(() => {
      server = new AppleDeveloperDocsMCPServer();
    });

    it('should have searchAppleDocs method', () => {
      expect(server.searchAppleDocs).toBeDefined();
      expect(typeof server.searchAppleDocs).toBe('function');
    });

    it('should have getAppleDocContent method', () => {
      expect(server.getAppleDocContent).toBeDefined();
      expect(typeof server.getAppleDocContent).toBe('function');
    });

    it('should have listTechnologies method', () => {
      expect(server.listTechnologies).toBeDefined();
      expect(typeof server.listTechnologies).toBe('function');
    });

    it('should have searchFrameworkSymbols method', () => {
      expect(server.searchFrameworkSymbols).toBeDefined();
      expect(typeof server.searchFrameworkSymbols).toBe('function');
    });

    it('should have getRelatedApis method', () => {
      expect(server.getRelatedApis).toBeDefined();
      expect(typeof server.getRelatedApis).toBe('function');
    });

    it('should have resolveReferencesBatch method', () => {
      expect(server.resolveReferencesBatch).toBeDefined();
      expect(typeof server.resolveReferencesBatch).toBe('function');
    });

    it('should have getPlatformCompatibility method', () => {
      expect(server.getPlatformCompatibility).toBeDefined();
      expect(typeof server.getPlatformCompatibility).toBe('function');
    });

    it('should have findSimilarApis method', () => {
      expect(server.findSimilarApis).toBeDefined();
      expect(typeof server.findSimilarApis).toBe('function');
    });

    it('should have getDocumentationUpdates method', () => {
      expect(server.getDocumentationUpdates).toBeDefined();
      expect(typeof server.getDocumentationUpdates).toBe('function');
    });

    it('should have getTechnologyOverviews method', () => {
      expect(server.getTechnologyOverviews).toBeDefined();
      expect(typeof server.getTechnologyOverviews).toBe('function');
    });

    it('should have getSampleCode method', () => {
      expect(server.getSampleCode).toBeDefined();
      expect(typeof server.getSampleCode).toBe('function');
    });

    it('should have Apple Design public methods', () => {
      expect(server.searchAppleDesignDocs).toBeDefined();
      expect(typeof server.searchAppleDesignDocs).toBe('function');
      expect(server.getAppleDesignContent).toBeDefined();
      expect(typeof server.getAppleDesignContent).toBe('function');
      expect(server.listAppleDesignResources).toBeDefined();
      expect(typeof server.listAppleDesignResources).toBe('function');
      expect(server.downloadAppleDesignResource).toBeDefined();
      expect(typeof server.downloadAppleDesignResource).toBe('function');
      expect(server.getAppleDesignExamples).toBeDefined();
      expect(typeof server.getAppleDesignExamples).toBe('function');
    });
  });
});
