
/**
 * Mock data for tests
 */
export const mockData = {
  // Framework index data
  frameworkIndex: {
    interfaceLanguages: {
      swift: [
        {
          path: '/documentation/uikit/uiview',
          title: 'UIView',
          type: 'class',
          beta: false,
          deprecated: false,
          children: [],
        },
        {
          path: '/documentation/uikit/uiviewcontroller',
          title: 'UIViewController',
          type: 'class',
          beta: false,
          deprecated: false,
          children: [],
        },
        {
          path: '/documentation/uikit/uitableview',
          title: 'UITableView',
          type: 'class',
          beta: false,
          deprecated: false,
          children: [],
        },
        {
          path: '/documentation/uikit/uistackview',
          title: 'UIStackView',
          type: 'class',
          beta: false,
          deprecated: false,
          children: [],
        },
        {
          path: '/documentation/uikit/list',
          title: 'List',
          type: 'struct',
          beta: false,
          deprecated: false,
          children: [],
        },
      ],
      occ: [
        {
          path: '/documentation/uikit/uiview',
          title: 'UIView',
          type: 'class',
          beta: false,
          deprecated: false,
          children: [],
        },
      ],
    },
  },

  // Search results HTML
  searchResultsHtml: `
    <html>
      <body>
        <script>
          window.searchData = {
            results: [
              {
                title: "UIView",
                url: "https://developer.apple.com/documentation/uikit/uiview",
                description: "An object that manages the content for a rectangular area on the screen.",
                type: "Documentation"
              },
              {
                title: "UIViewController",
                url: "https://developer.apple.com/documentation/uikit/uiviewcontroller",
                description: "An object that manages a view hierarchy for your UIKit app.",
                type: "Documentation"
              }
            ]
          };
        </script>
      </body>
    </html>
  `,

  // Doc JSON data
  docJsonData: {
    primaryContentSections: [
      {
        kind: 'declarations',
        declarations: [
          {
            tokens: [
              { text: 'class', kind: 'keyword' },
              { text: ' ' },
              { text: 'UIView', kind: 'typeIdentifier' },
            ],
          },
        ],
      },
    ],
    metadata: {
      roleHeading: 'Class',
      title: 'UIView',
      modules: [{ name: 'UIKit' }],
    },
  },

  // Technologies data
  technologiesData: {
    technologies: [
      {
        name: 'UIKit',
        path: '/documentation/uikit',
        beta: false,
        deprecated: false,
        languages: ['swift', 'occ'],
      },
      {
        name: 'SwiftUI',
        path: '/documentation/swiftui',
        beta: false,
        deprecated: false,
        languages: ['swift'],
      },
    ],
  },
};

/**
 * View a jest.mock()-ed object's methods as jest.Mock properties, so assertions like
 * `expect(mockedObject(httpClient).get)` are not unbound-method references.
 * Test-only cast: the caller must have replaced the object with jest.fn() members.
 */
export function mockedObject<T extends object>(
  target: T,
): { [K in keyof T]: T[K] extends (...args: infer A) => infer R ? jest.MockInstance<R, A> : T[K] } {
  return target as never;
}

/**
 * The text of an MCP content block, asserting the block really is a text block.
 * MCP content is a discriminated union (text | image | audio | resource_link |
 * resource), so a test that reads the text must first establish that the block
 * is text. This helper fails loudly when it is not, instead of letting the test
 * assert against undefined.
 */
export function contentText(block: { type: string; text?: string }): string {
  if (block.type !== 'text' || typeof block.text !== 'string') {
    throw new Error('expected a text content block, got type: ' + block.type);
  }
  return block.text;
}

/**
 * Whether an MCP tool result is an error result.
 *
 * A tool result is a union: the error arm carries `isError: boolean`, the
 * success arm carries only `content`. Reading `.isError` off the union
 * directly is a type error, so narrow on the property's presence — the same
 * way the SDK's own `CallToolResult` models it (isError is optional there).
 */
export function toolIsError(result: { isError?: boolean } | { content: unknown }): boolean {
  return 'isError' in result && result.isError === true;
}

/**
 * Create a mock HTTP client
 */
export const createMockHttpClient = () => ({
  getJson: jest.fn(),
  getText: jest.fn(),
  get: jest.fn(),
});

/**
 * Create a mock cache
 */
export const createMockCache = () => ({
  get: jest.fn(),
  set: jest.fn(),
  has: jest.fn(),
  delete: jest.fn(),
  clear: jest.fn(),
  size: jest.fn(() => 0),
  getStats: jest.fn(() => ({ hits: 0, misses: 0, sets: 0, deletes: 0 })),
});

/**
 * Wait for all promises to resolve
 */
export const flushPromises = () => new Promise(resolve => setImmediate(resolve));

/**
 * Mock MCP server response
 */
export const createMockMCPResponse = (content: string, isError = false) => ({
  content: [
    {
      type: 'text' as const,
      text: content,
    },
  ],
  isError,
});

/**
 * Create a test framework index with specific items
 */
export const createTestFrameworkIndex = (items: any[]) => ({
  interfaceLanguages: {
    swift: items,
  },
});

/**
 * Create a test search result
 */
export const createTestSearchResult = (title: string, url: string, description: string) => ({
  title,
  url,
  description,
  type: 'Documentation',
});