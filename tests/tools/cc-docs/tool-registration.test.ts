/**
 * TRDD-WXJTXCAY increment 2 — tool registration + schemas (test-first).
 *
 * Contract under test (card Requirements, "Public surface" + "Wiring/docs"):
 * - exactly two new read-only tools: search_claude_code_docs { query,
 *   maxPages?, maxResults? } and get_claude_code_doc_content { url, sectionId? };
 * - definitions present in toolDefinitions with correct names, descriptions,
 *   and JSON schemas;
 * - both handlers registered in the toolHandlers map and dispatching through
 *   handleToolCall;
 * - thin orchestration only: search handler calls the increment-1 live-index
 *   fetch (which parses the live index) and returns the parsed entries; content
 *   handler calls fetchClaudeCodeDocPage and returns the page text.
 *   NO Jev, NO section trees, NO scoring in this increment (later ones).
 *
 * Automated tests make no public-network calls: the increment-1 module is
 * mocked.
 */

import { describe, it, expect, beforeEach } from '@jest/globals';

// Keep the shared handler module import cheap: mock the heavy WWDC handler
// module (same pattern as tests/tools/handlers.test.ts) and stub the
// search-framework-symbols tool object that definitions.ts embeds.
jest.mock('../../../src/tools/wwdc/wwdc-handlers.js', () => ({
  handleListWWDCVideos: jest.fn<Promise<string>, any[]>().mockResolvedValue('WWDC Videos'),
  handleSearchWWDCContent: jest.fn<Promise<string>, any[]>().mockResolvedValue('WWDC Search Results'),
  handleGetWWDCVideo: jest.fn<Promise<string>, any[]>().mockResolvedValue('WWDC Video Details'),
  handleGetWWDCCodeExamples: jest.fn<Promise<string>, any[]>().mockResolvedValue('WWDC Code Examples'),
  handleBrowseWWDCTopics: jest.fn<Promise<string>, any[]>().mockResolvedValue('WWDC Topics'),
  handleFindRelatedWWDCVideos: jest.fn<Promise<string>, any[]>().mockResolvedValue('Related WWDC Videos'),
  handleListWWDCYears: jest.fn<Promise<string>, any[]>().mockResolvedValue('WWDC Years'),
}));

jest.mock('../../../src/tools/search-framework-symbols.js', () => ({
  searchFrameworkSymbolsTool: {
    name: 'search_framework_symbols',
    description: 'mock',
    inputSchema: { type: 'object', properties: {} },
    annotations: { title: 'mock', readOnlyHint: true },
  },
}));

jest.mock('../../../src/tools/cc-docs/live-index.js', () => ({
  // Everything but the network seams stays real: direct read needs the real validateCcDocsUrl and CC_DOCS_BASE_PATH.
  ...jest.requireActual('../../../src/tools/cc-docs/live-index.js'),
  fetchLiveIndex: jest.fn(),
  fetchClaudeCodeDocPage: jest.fn(),
}));

jest.mock('../../../src/tools/cc-docs/cc-docs-search.js', () => ({
  scoreIndexPagesWithJev: jest.fn(),
  liveIndexPageToJevRow: jest.fn(),
}));

jest.mock('../../../src/tools/cc-docs/cc-docs-fetch.js', () => ({
  fetchSelectedPages: jest.fn(),
}));

jest.mock('../../../src/tools/cc-docs/cc-docs-pass2.js', () => ({
  scorePass2Windows: jest.fn(),
}));

jest.mock('../../../src/tools/cc-docs/cc-docs-assemble.js', () => ({
  assembleCcDocsSearch: jest.fn(),
  // The handler calls the preflight first; it is covered by cc-docs-assemble.test.ts and search-handler.test.ts.
  assertCcDocsQueryFits: jest.fn(),
}));

import { toolDefinitions } from '../../../src/tools/definitions.js';
import { handleToolCall, toolHandlers } from '../../../src/tools/handlers.js';
import {
  fetchLiveIndex,
  fetchClaudeCodeDocPage,
} from '../../../src/tools/cc-docs/live-index.js';
import { searchClaudeCodeDocsSchema } from '../../../src/schemas/cc-docs.schema.js';
import { scoreIndexPagesWithJev } from '../../../src/tools/cc-docs/cc-docs-search.js';
import { fetchSelectedPages } from '../../../src/tools/cc-docs/cc-docs-fetch.js';
import { scorePass2Windows } from '../../../src/tools/cc-docs/cc-docs-pass2.js';
import { assembleCcDocsSearch } from '../../../src/tools/cc-docs/cc-docs-assemble.js';
import {
  CC_CHANGELOG_SEARCH_DEFAULT_LATEST,
  CC_DOCS_MAX_CONCURRENT_PAGE_FETCHES,
  CC_DOCS_MAX_ENCODED_QUERY_CHARS,
  CC_DOCS_RESPONSE_CHAR_LIMIT,
  JEV_CONFIG,
  WIDE_RECALL_CONFIG,
} from '../../../src/utils/constants.js';

const mockedFetchLiveIndex = jest.mocked(fetchLiveIndex);
const mockedFetchClaudeCodeDocPage = jest.mocked(fetchClaudeCodeDocPage);
const mockedScoreIndexPagesWithJev = jest.mocked(scoreIndexPagesWithJev);
const mockedFetchSelectedPages = jest.mocked(fetchSelectedPages);
const mockedScorePass2Windows = jest.mocked(scorePass2Windows);
const mockedAssembleCcDocsSearch = jest.mocked(assembleCcDocsSearch);

const SEARCH_TOOL = 'search_claude_code_docs';
const CONTENT_TOOL = 'get_claude_code_doc_content';
const CHANGELOG_TOOL = 'get_claude_code_changelog';
const CHANGELOG_SEARCH_TOOL = 'search_claude_code_changelog';

function findDefinition(name: string) {
  return toolDefinitions.find(t => t.name === name);
}

describe('cc-docs tool definitions (TRDD-WXJTXCAY increment 2)', () => {
  it('registers exactly the four cc-docs tools in toolDefinitions', () => {
    const names = toolDefinitions.map(t => t.name);
    expect(names).toContain(SEARCH_TOOL);
    expect(names).toContain(CONTENT_TOOL);
    // Exactly four entries reference the cc-docs surface (get_claude_code_changelog added by TRDD-WVPL9C17 increment 1, search_claude_code_changelog by increment 2b).
    expect(names.filter(n => n.startsWith('search_claude_code') || n.startsWith('get_claude_code'))).toEqual([
      SEARCH_TOOL,
      CONTENT_TOOL,
      CHANGELOG_TOOL,
      CHANGELOG_SEARCH_TOOL,
    ]);
  });

  it('defines search_claude_code_docs with a search-oriented description and readOnly annotation', () => {
    const def = findDefinition(SEARCH_TOOL);
    expect(def).toBeDefined();
    expect(def!.description).toContain('Claude Code');
    expect(def!.description).toContain('code.claude.com/docs');
    expect(def!.description).toContain("are listed with a ready get_claude_code_doc_content instruction. An over-budget section whose selected windows fit is partly shown: whole windows only, each labelled with its window number and score, and the section is still listed for a full read. That partial view is a SAMPLE of Jev's picks, not the complete list; for the full list read the listed section (Claude Code saves results over 50,000 characters to a file). The pass-2 counts line counts a partly shown section as both visible and omitted.");
    expect(def!.annotations?.readOnlyHint).toBe(true);
    expect(def!.annotations?.title).toBe('Search Claude Code Docs');
  });

  it('defines the search_claude_code_docs JSON schema (query required; maxPages/maxResults optional numbers)', () => {
    const def = findDefinition(SEARCH_TOOL)!;
    expect(def.inputSchema.type).toBe('object');
    expect(def.inputSchema.required).toEqual(['query']);
    const props = def.inputSchema.properties as Record<string, { type: string; description: string }>;
    expect(props.query).toMatchObject({ type: 'string' });
    expect(props.query.description).toBeTruthy();
    expect(props.maxPages).toMatchObject({ type: 'number' });
    expect(props.maxResults).toMatchObject({ type: 'number' });
    expect(Object.keys(props).sort()).toEqual(['maxPages', 'maxResults', 'query']);
  });

  it('def-query-states-limit: the query text states the JSON-encoded limit and is the one string the zod schema also uses', () => {
    const props = findDefinition(SEARCH_TOOL)!.inputSchema.properties as Record<string, { description: string }>;
    expect(props.query.description).toContain(`Limit: ${CC_DOCS_MAX_ENCODED_QUERY_CHARS.toLocaleString('en-US')} characters of JSON-encoded length`);
    expect(searchClaudeCodeDocsSchema.shape.query.description).toBe(props.query.description);
  });
  it('defines get_claude_code_doc_content with a fetch-oriented description and readOnly annotation', () => {
    const def = findDefinition(CONTENT_TOOL);
    expect(def).toBeDefined();
    expect(def!.description).toContain('Claude Code');
    expect(def!.description).toContain('code.claude.com/docs');
    expect(def!.annotations?.readOnlyHint).toBe(true);
    expect(def!.annotations?.title).toBe('Get Claude Code Doc Content');
  });

  it('defines the get_claude_code_doc_content JSON schema (url required; sectionId optional)', () => {
    const def = findDefinition(CONTENT_TOOL)!;
    expect(def.inputSchema.type).toBe('object');
    expect(def.inputSchema.required).toEqual(['url']);
    const props = def.inputSchema.properties as Record<string, { type: string; description: string }>;
    expect(props.url).toMatchObject({ type: 'string' });
    expect(props.url.description).toContain('https://code.claude.com/docs/en/');
    expect(props.sectionId).toMatchObject({ type: 'string' });
    expect(Object.keys(props).sort()).toEqual(['sectionId', 'url']);
  });

  it('defines get_claude_code_changelog (latest/version/fromVersion/toVersion/dates/tags/categories/source/badges/page, none required) with a readOnly annotation and a registered handler', () => {
    const def = findDefinition(CHANGELOG_TOOL)!;
    expect(def).toBeDefined();
    expect(def.annotations?.readOnlyHint).toBe(true);
    expect(def.inputSchema.required).toBeUndefined();
    const props = def.inputSchema.properties as Record<string, { type: string; description: string }>;
    expect(Object.keys(props).sort()).toEqual(['badges', 'categories', 'fromDate', 'fromVersion', 'latest', 'page', 'source', 'tags', 'toDate', 'toVersion', 'version']);
    expect(props.source).toMatchObject({ type: 'string', enum: ['official', 'extended'], default: 'official' });
    expect(props.badges).toMatchObject({ type: 'array', items: { type: 'string', enum: ['documented', 'wrong-version', 'undocumented'] }, minItems: 1, maxItems: 3 });
    expect(props.page).toMatchObject({ type: 'integer', minimum: 1 });
    expect(props.source.description).toContain('NO release dates');
    expect(def.description).toContain('source selects the changelog');
    expect(props.tags).toMatchObject({ type: 'array', items: { type: 'string', minLength: 1 }, minItems: 1, maxItems: 20 });
    expect(props.categories).toMatchObject({ type: 'array', items: { type: 'string', minLength: 1 }, minItems: 1, maxItems: 20 });
    expect(props.tags.description).toContain('VSCode, Claude Tag, Cloud sessions, Code Review, Claude Code on the web, Remote Control, SDK, IDE, Windows');
    expect(props.categories.description).toContain('Fixed also matches the page headings "N bug fixes"');
    expect(props.latest).toMatchObject({ type: 'number', minimum: 1, maximum: JEV_CONFIG.MAX_RESULTS });
    expect(def.description).toContain('No Jev and no cost');
    expect(typeof toolHandlers[CHANGELOG_TOOL]).toBe('function');
  });

  it('defines search_claude_code_changelog (query required; scope modes, maxResults counts versions) with a readOnly annotation and a registered handler', () => {
    const def = findDefinition(CHANGELOG_SEARCH_TOOL)!;
    expect(def).toBeDefined();
    expect(def.annotations?.readOnlyHint).toBe(true);
    expect(def.inputSchema.required).toEqual(['query']);
    const props = def.inputSchema.properties as Record<string, { type: string; description: string }>;
    expect(Object.keys(props).sort()).toEqual(['allVersions', 'badges', 'categories', 'fromDate', 'fromVersion', 'latest', 'maxResults', 'query', 'source', 'tags', 'toDate', 'toVersion', 'version']);
    expect(props.tags).toMatchObject({ type: 'array', items: { type: 'string', minLength: 1 }, minItems: 1, maxItems: 20 });
    expect(props.categories).toMatchObject({ type: 'array', items: { type: 'string', minLength: 1 }, minItems: 1, maxItems: 20 });
    expect(props.latest).toMatchObject({ type: 'number', minimum: 1 });
    expect(props.latest).not.toHaveProperty('maximum');
    expect(props.allVersions).toMatchObject({ type: 'boolean' });
    expect(props.maxResults).toMatchObject({ type: 'number', minimum: 1, maximum: JEV_CONFIG.MAX_RESULTS });
    expect(props.maxResults.description).toContain('VERSIONS');
    expect(def.description).toContain(`newest ${CC_CHANGELOG_SEARCH_DEFAULT_LATEST} versions`);
    expect(def.description).toContain('allVersions: true');
    expect(def.description).toContain('fewer versions can come back');
    expect(def.description).toContain('about 0.6 cents');
    expect(def.description).toContain('about 1.3 to 1.5 cents');
    expect(def.description).toContain('Requires Jev');
    expect(props.source).toMatchObject({ type: 'string', enum: ['official', 'extended'], default: 'official' });
    expect(props.badges).toMatchObject({ type: 'array', items: { type: 'string', enum: ['documented', 'wrong-version', 'undocumented'] }, minItems: 1, maxItems: 3 });
    expect(props.source.description).toContain('whole item windows (6 KB each)');
    expect(props.source.description).toContain('about $0.03 per default extended search');
    expect(props.badges.description).toContain('Extended source only');
    expect(def.description).toContain('about $0.03 per default extended search, estimated ceiling about $0.04 at the caps (not measured)');
    expect(typeof toolHandlers[CHANGELOG_SEARCH_TOOL]).toBe('function');
  });

  // Increment 9a public-contract text gates (TRDD-WXJTXCAY).
  const searchProps = () =>
    findDefinition(SEARCH_TOOL)!.inputSchema.properties as Record<string, { type: string; description: string }>;

  it('def-maxresults-says-units: maxResults describes sections/units, not the old "results returned"', () => {
    const text = searchProps().maxResults.description;
    expect(text).toMatch(/section|unit/i);
    expect(text).toContain('SECTIONS');
    expect(text).not.toContain('Maximum number of results returned');
    expect(text).toMatch(/not pages/i);
  });

  it('def-pages-vs-sections: maxPages describes pages and says it is not the section count', () => {
    const text = searchProps().maxPages.description;
    expect(text).toMatch(/pages?/i);
    expect(text).toMatch(/not sections/i);
  });

  it('def-cost-measured: the search description states the Jev requirement and the measured cost in cents', () => {
    const text = findDefinition(SEARCH_TOOL)!.description!;
    expect(text).toContain('Requires Jev');
    expect(text).not.toContain('not yet characterised');
    expect(text).toMatch(/\bcents?\b/i);
    expect(text).toContain('median 0.6 to 0.8 cents');
    expect(text).not.toContain('well under a cent');
    expect(text).toContain('on by default when OPENROUTER_API_KEY or TYPESAFE_API_KEY');
    expect(text).toContain('APPLE_DOCS_MCP_JEV_RERANK=0 turns it off');
  });

  it('def-maxima-published: maxPages and maxResults publish minimum 1, maximum JEV_CONFIG.MAX_RESULTS and say so in the text', () => {
    for (const name of ['maxPages', 'maxResults'] as const) {
      const prop = searchProps()[name] as unknown as { minimum: number; maximum: number; description: string };
      expect(prop.minimum).toBe(1);
      expect(prop.maximum).toBe(JEV_CONFIG.MAX_RESULTS);
      expect(prop.description).toContain(`1 to ${JEV_CONFIG.MAX_RESULTS}`);
    }
  });

  it('schema-maxpages-max-20: the schema accepts maxPages up to JEV_CONFIG.MAX_RESULTS and rejects above it and 0', () => {
    expect(searchClaudeCodeDocsSchema.parse({ query: 'q', maxPages: JEV_CONFIG.MAX_RESULTS }).maxPages).toBe(JEV_CONFIG.MAX_RESULTS);
    expect(() => searchClaudeCodeDocsSchema.parse({ query: 'q', maxPages: JEV_CONFIG.MAX_RESULTS + 1 })).toThrow();
    expect(() => searchClaudeCodeDocsSchema.parse({ query: 'q', maxPages: 0 })).toThrow();
  });

  it('schema-maxresults-max-20: the schema accepts maxResults up to JEV_CONFIG.MAX_RESULTS and rejects above it and 0', () => {
    expect(searchClaudeCodeDocsSchema.parse({ query: 'q', maxResults: JEV_CONFIG.MAX_RESULTS }).maxResults).toBe(JEV_CONFIG.MAX_RESULTS);
    expect(() => searchClaudeCodeDocsSchema.parse({ query: 'q', maxResults: JEV_CONFIG.MAX_RESULTS + 1 })).toThrow();
    expect(() => searchClaudeCodeDocsSchema.parse({ query: 'q', maxResults: 0 })).toThrow();
  });

  it('def-no-stale-latency: the search description derives its latency numbers from the constants', () => {
    const text = findDefinition(SEARCH_TOOL)!.description!;
    expect(text).not.toContain('one fresh index fetch per call');
    expect(text).toContain('Jev');
    expect(text).toContain(`${WIDE_RECALL_CONFIG.DEADLINE_MS / 1000} s deadline`);
    expect(text).toContain(`${CC_DOCS_RESPONSE_CHAR_LIMIT.toLocaleString('en-US')}-character response limit`);
    expect(typeof CC_DOCS_MAX_CONCURRENT_PAGE_FETCHES).toBe('number');
    expect(CC_DOCS_MAX_CONCURRENT_PAGE_FETCHES).toBeGreaterThan(0);
    expect(text).toContain(`at most ${CC_DOCS_MAX_CONCURRENT_PAGE_FETCHES} in flight`);
  });
});

describe('cc-docs handler registration and dispatch (TRDD-WXJTXCAY increment 2)', () => {
  let mockServer: any;

  beforeEach(() => {
    jest.clearAllMocks();
    mockServer = {};
    // Jev is on by default once a key is found; the handler is mocked below it, so a placeholder key is enough.
    process.env.OPENROUTER_API_KEY = 'test-key';
  });

  afterEach(() => {
    delete process.env.OPENROUTER_API_KEY;
  });

  it('registers both handlers in the toolHandlers map', () => {
    expect(typeof toolHandlers[SEARCH_TOOL]).toBe('function');
    expect(typeof toolHandlers[CONTENT_TOOL]).toBe('function');
  });

  it('dispatches search_claude_code_docs through handleToolCall: index, pass 1 (maxPages + 1), fetch, pass 2, assembly (increment 8c)', async () => {
    const pages = [
      { url: 'https://code.claude.com/docs/en/getting-started.md', title: 'Getting started', topic: 'Getting started', topicPaths: ['Getting started'] },
      { url: 'https://code.claude.com/docs/en/cli-reference.md', title: 'CLI reference', topic: 'Getting started/CLI reference', topicPaths: ['Getting started/CLI reference'] },
    ];
    mockedFetchLiveIndex.mockResolvedValue({
      pages,
      counts: { totalEntries: 2, retainedPages: 2, placements: 2, excluded: 0 },
    });
    mockedScoreIndexPagesWithJev.mockResolvedValue({
      selected: [{ index: 1, score: 0.9, page: pages[1] }],
      noStrongMatch: false,
      weakMatch: false,
      jev: {} as never,
      usage: '1 request',
    });
    const fetched = [{ index: 1, score: 0.9, page: pages[1], text: '# CLI reference\n\nFetched page body.' }];
    mockedFetchSelectedPages.mockResolvedValue({ fetched, moved: [] });
    const pass2 = { windows: [], jev: {} as never, usage: 'pass 2 usage' };
    mockedScorePass2Windows.mockResolvedValue(pass2);
    mockedAssembleCcDocsSearch.mockReturnValue('ASSEMBLED RESPONSE');

    const result = await handleToolCall(SEARCH_TOOL, { query: 'hooks' }, mockServer);
    expect(result.isError).toBeUndefined();
    expect(result.content).toHaveLength(1);
    expect(result.content[0].type).toBe('text');
    const text = result.content[0].type === 'text' ? result.content[0].text : '';
    expect(text).toBe('ASSEMBLED RESPONSE');
    // Default maxPages 5: pass 1 is asked for one spare pick (the changelog needs no slot, D4/D10).
    expect(mockedFetchLiveIndex).toHaveBeenCalledTimes(1);
    expect(mockedScoreIndexPagesWithJev).toHaveBeenCalledWith('hooks', pages, expect.objectContaining({ maxSelectedPages: 6 }));
    expect(mockedFetchSelectedPages).toHaveBeenCalledTimes(1);
    expect(mockedScorePass2Windows).toHaveBeenCalledWith('hooks', fetched, expect.any(Object));
    expect(mockedAssembleCcDocsSearch).toHaveBeenCalledWith(
      expect.objectContaining({ query: 'hooks', fetched, pass2, maxResults: 5 }),
    );
    expect(mockedFetchClaudeCodeDocPage).not.toHaveBeenCalled();
  });
  it('dispatches get_claude_code_doc_content through handleToolCall and returns the fetched page text', async () => {
    mockedFetchLiveIndex.mockResolvedValue({
      pages: [{ url: 'https://code.claude.com/docs/en/hooks.md', title: 'Hooks', topic: 'Hooks', topicPaths: ['Hooks'] }],
      counts: { totalEntries: 1, retainedPages: 1, placements: 1, excluded: 0 },
    });
    mockedFetchClaudeCodeDocPage.mockResolvedValue({
      url: 'https://code.claude.com/docs/en/hooks.md',
      text: '# Hooks\n\nPage body text.',
      lastModified: null,
      notModified: false,
    });

    const result = await handleToolCall(CONTENT_TOOL, { url: 'https://code.claude.com/docs/en/hooks.md' }, mockServer);
    expect(result.isError).toBeUndefined();
    expect(result.content).toHaveLength(1);
    expect(result.content[0]).toEqual({
      type: 'text',
      text: '# Hooks\n\nPage body text.',
    });
    expect(mockedFetchClaudeCodeDocPage).toHaveBeenCalledTimes(1);
    expect(mockedFetchClaudeCodeDocPage).toHaveBeenCalledWith('https://code.claude.com/docs/en/hooks.md', expect.anything());
    // Direct read re-fetches the live index and requires membership before the page fetch.
    expect(mockedFetchLiveIndex).toHaveBeenCalledTimes(1);
  });

  it('fails the search dispatch when the live index cannot be fetched (no stale fallback)', async () => {
    mockedFetchLiveIndex.mockRejectedValue(new Error('Claude Code docs index fetch failed'));
    const result = await handleToolCall(SEARCH_TOOL, { query: 'hooks' }, mockServer);
    expect(result.isError).toBe(true);
    expect(result.content[0].type).toBe('text');
  });

  it('fails the content dispatch when the page fetch is rejected (e.g. non-allowlisted URL)', async () => {
    mockedFetchClaudeCodeDocPage.mockRejectedValue(
      new Error('Claude Code docs URLs must be on code.claude.com, got developer.apple.com'),
    );
    const result = await handleToolCall(CONTENT_TOOL, { url: 'https://developer.apple.com/documentation/uikit' }, mockServer);
    expect(result.isError).toBe(true);
    expect(result.content[0]).toMatchObject({ type: 'text' });
  });

  it('dispatch-rejects-maxpages-above-cap: maxPages and maxResults above JEV_CONFIG.MAX_RESULTS are an error before any request', async () => {
    for (const args of [
      { query: 'hooks', maxPages: JEV_CONFIG.MAX_RESULTS + 1 },
      { query: 'hooks', maxResults: JEV_CONFIG.MAX_RESULTS + 1 },
    ]) {
      const result = await handleToolCall(SEARCH_TOOL, args, mockServer);
      expect(result.isError).toBe(true);
      expect(mockedFetchLiveIndex).not.toHaveBeenCalled();
    }
  });

  it('rejects a search call without a query via schema validation', async () => {
    const result = await handleToolCall(SEARCH_TOOL, {}, mockServer);
    expect(result.isError).toBe(true);
    expect(result.content[0].type).toBe('text');
    expect(mockedFetchLiveIndex).not.toHaveBeenCalled();
  });

  it('rejects a content call without a url via schema validation', async () => {
    const result = await handleToolCall(CONTENT_TOOL, {}, mockServer);
    expect(result.isError).toBe(true);
    expect(result.content[0].type).toBe('text');
    expect(mockedFetchClaudeCodeDocPage).not.toHaveBeenCalled();
  });
});
