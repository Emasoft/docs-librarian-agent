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
// The first Apple tool call starts the real cache warm-up (network calls). Under load it can log after Jest finishes, and Jest
// then exits 1 although every test passed. That blocked the 6.0.0 publish. Stub only the warm-up; keep the real status helpers.
jest.mock('../../../src/utils/cache-warmer.js', () => ({
  ...jest.requireActual<object>('../../../src/utils/cache-warmer.js'),
  warmUpCaches: jest.fn(() => Promise.resolve()),
  schedulePeriodicCacheRefresh: jest.fn(),
}));
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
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

// The search pipeline (corpus, recall, report) is not mocked: search-handler.test.ts runs it against a fake network.

import { toolDefinitions } from '../../../src/tools/definitions.js';
import { handleToolCall, toolHandlers } from '../../../src/tools/handlers.js';
import {
  fetchLiveIndex,
  fetchClaudeCodeDocPage,
} from '../../../src/tools/cc-docs/live-index.js';
import { searchClaudeCodeDocsSchema } from '../../../src/schemas/cc-docs.schema.js';
import {
  CC_CHANGELOG_SEARCH_DEFAULT_LATEST,
  CC_DOCS_CORPUS_CACHE_DIR_ENV,
  CC_DOCS_FULL_URL,
  CC_DOCS_MAX_ENCODED_QUERY_CHARS,
  CC_DOCS_RECALL_CONFIG,
  CC_DOCS_REPORTS_DIR_ENV,
  JEV_CONFIG,
  WIDE_RECALL_CONFIG,
} from '../../../src/utils/constants.js';
import { jevScoreCache } from '../../../src/utils/cache.js';

const mockedFetchLiveIndex = jest.mocked(fetchLiveIndex);
const mockedFetchClaudeCodeDocPage = jest.mocked(fetchClaudeCodeDocPage);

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

  it('defines search_claude_code_docs with a search-oriented description and a non-read-only annotation', () => {
    const def = findDefinition(SEARCH_TOOL);
    expect(def).toBeDefined();
    expect(def!.description).toContain('Claude Code');
    expect(def!.description).toContain('code.claude.com/docs');
    expect(def!.description).toContain('Returns a SHORT answer and writes the full text to a Markdown report file');
    expect(def!.annotations?.readOnlyHint).toBe(false); // it writes a report file (TRDD-A7SPO2N1)
    expect(def!.annotations?.title).toBe('Search Claude Code Docs');
  });

  it('defines the search_claude_code_docs JSON schema (query required; maxPages/maxResults optional numbers; reportsDir optional string)', () => {
    const def = findDefinition(SEARCH_TOOL)!;
    expect(def.inputSchema.type).toBe('object');
    expect(def.inputSchema.required).toEqual(['query']);
    const props = def.inputSchema.properties as Record<string, { type: string; description: string }>;
    expect(props.query).toMatchObject({ type: 'string' });
    expect(props.query.description).toBeTruthy();
    expect(props.maxPages).toMatchObject({ type: 'number' });
    expect(props.maxResults).toMatchObject({ type: 'number' });
    expect(props.reportsDir).toMatchObject({ type: 'string' });
    expect(Object.keys(props).sort()).toEqual(['maxPages', 'maxResults', 'query', 'reportsDir']);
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

  it('def-cost-measured: the search description states the Jev requirement and quotes the 2026-11-29 measurement, not the old flow\'s cost', () => {
    const text = findDefinition(SEARCH_TOOL)!.description!;
    expect(text).toContain('Requires Jev');
    expect(text).not.toContain('median 0.6 to 0.8 cents');
    expect(text).toContain('measured on 2026-11-29 with 4 live queries');
    expect(text).toContain('on by default when OPENROUTER_API_KEY or TYPESAFE_API_KEY');
    expect(text).toContain('DOCS_LIBRARIAN_JEV_RERANK=0 turns it off');
  });

  it('def-band-text: the description defines the Best match bands with the JEV_CONFIG thresholds and says the band is not a claim that the docs answer', () => {
    const text = findDefinition(SEARCH_TOOL)!.description!;
    expect(text).toContain('Best match: strong | weak | none');
    expect(text).toContain(`strong is a best-section score of at least ${JEV_CONFIG.WEAK_MATCH}, weak at least ${JEV_CONFIG.NO_STRONG_MATCH}`);
    expect(text).toContain('not a claim that the docs answer the query');
  });

  it('def-maxima-published: maxPages publishes 1 to CC_DOCS_RECALL_CONFIG.MAX_PAGES, maxResults 1 to JEV_CONFIG.MAX_RESULTS, and the texts say so', () => {
    const maxima = { maxPages: CC_DOCS_RECALL_CONFIG.MAX_PAGES, maxResults: JEV_CONFIG.MAX_RESULTS };
    for (const name of ['maxPages', 'maxResults'] as const) {
      const prop = searchProps()[name] as unknown as { minimum: number; maximum: number; description: string };
      expect(prop.minimum).toBe(1);
      expect(prop.maximum).toBe(maxima[name]);
      expect(prop.description).toContain(`1 to ${maxima[name]}`);
    }
    expect(searchProps().maxPages.description).toContain(`default ${CC_DOCS_RECALL_CONFIG.PAGES}`);
  });

  it('schema-maxpages-max-10: the schema defaults maxPages to CC_DOCS_RECALL_CONFIG.PAGES, accepts up to MAX_PAGES and rejects above it and 0', () => {
    expect(searchClaudeCodeDocsSchema.parse({ query: 'q' }).maxPages).toBe(CC_DOCS_RECALL_CONFIG.PAGES);
    expect(CC_DOCS_RECALL_CONFIG.PAGES).toBe(3);
    expect(CC_DOCS_RECALL_CONFIG.MAX_PAGES).toBe(10);
    expect(searchClaudeCodeDocsSchema.parse({ query: 'q', maxPages: CC_DOCS_RECALL_CONFIG.MAX_PAGES }).maxPages).toBe(CC_DOCS_RECALL_CONFIG.MAX_PAGES);
    expect(() => searchClaudeCodeDocsSchema.parse({ query: 'q', maxPages: CC_DOCS_RECALL_CONFIG.MAX_PAGES + 1 })).toThrow();
    expect(() => searchClaudeCodeDocsSchema.parse({ query: 'q', maxPages: 0 })).toThrow();
  });

  it('schema-maxresults-max-20: the schema accepts maxResults up to JEV_CONFIG.MAX_RESULTS and rejects above it and 0', () => {
    expect(searchClaudeCodeDocsSchema.parse({ query: 'q', maxResults: JEV_CONFIG.MAX_RESULTS }).maxResults).toBe(JEV_CONFIG.MAX_RESULTS);
    expect(() => searchClaudeCodeDocsSchema.parse({ query: 'q', maxResults: JEV_CONFIG.MAX_RESULTS + 1 })).toThrow();
    expect(() => searchClaudeCodeDocsSchema.parse({ query: 'q', maxResults: 0 })).toThrow();
  });

  it('def-no-stale-latency: the search description derives its latency numbers from the constants and names the report file and the corpus fetch', () => {
    const text = findDefinition(SEARCH_TOOL)!.description!;
    expect(text).not.toContain('one fresh index fetch per call');
    expect(text).not.toContain('in flight');
    expect(text).toContain('Jev');
    expect(text).toContain('llms-full.txt');
    expect(text).toContain('Report: <absolute path>');
    expect(text).toContain('DOCS_LIBRARIAN_REPORTS_DIR');
    expect(text).toContain(`${WIDE_RECALL_CONFIG.DEADLINE_MS / 1000} s deadline`);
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

  // The success dispatch of search_claude_code_docs (index, corpus, recall, report, inline answer) runs against a fake network in search-handler.test.ts; here the handler would need the real llms-full.txt fetch.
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

  // The success dispatch through the registry, with no mocked search stage: handleToolCall -> schema defaults -> handler -> a fake network behind global.fetch.
  // WHY global.fetch and not fetchImpl: handleToolCall gives the handler no fetchImpl, and fetchLiveIndex, loadDocsCorpus and selectWithJev all resolve globalThis.fetch per call.
  it('dispatches search_claude_code_docs through handleToolCall with the schema defaults: a Best match line, an existing report, at most maxPages 3 pages kept and maxResults 5 sections listed', async () => {
    const base = 'https://code.claude.com/docs/en/';
    const slugs = ['a', 'b', 'c', 'd', 'e'];
    const pageScores: Record<string, number> = { a: 0.9, b: 0.8, c: 0.7, d: 0.6, e: 0.5 };
    const indexBody = [
      '# Claude Code documentation',
      '',
      '> Test index.',
      '',
      '## Test pages',
      '',
      ...slugs.map(slug => `- [Title ${slug}](${base}${slug}.md): Summary of ${slug}`),
      '',
    ].join('\n');
    // Two HIT sections per page: three kept pages give six passing sections, so maxResults 5 is what limits the listing.
    const fullBody = slugs
      .map(slug => `# Title ${slug}\nSource: ${base}${slug}\n\nIntro of ${slug}.\n\n## Alpha\n\nHIT alpha ${slug}.\n\n## Beta\n\nHIT beta ${slug}.\n`)
      .join('\n');
    const fakeFetch = (input: string, init: RequestInit = {}): Promise<Response> => {
      const url = String(input);
      if (url.startsWith('https://openrouter.ai/api/v1/systemone')) {
        const rows = (JSON.parse(init.body as string) as { state: { rows: Array<{ id: string; title: string; evidence?: string }> } }).state.rows;
        const sectionPass = !(rows[0]?.evidence ?? 'Sections: ').startsWith('Sections: ');
        const answers: Record<string, unknown> = {};
        for (const row of rows) {
          const score = sectionPass ? ((row.evidence ?? '').includes('HIT') ? 0.9 : 0.1) : (pageScores[row.title.replace(/^Title /, '')] ?? 0.1);
          answers[`${row.id}.match`] = { type: 'noul', noul: score };
        }
        return Promise.resolve(new Response(JSON.stringify({ answers, usage: { input_tokens: 10 }, cost: 0.0001 }), { status: 200 }));
      }
      if (url === CC_DOCS_FULL_URL) {
        return Promise.resolve(new Response(fullBody, { status: 200, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Last-Modified': 'Sat, 28 Nov 2026 10:00:00 GMT' } }));
      }
      if (url.startsWith('https://code.claude.com/docs/llms.txt')) {
        return Promise.resolve({
          ok: true,
          status: 200,
          statusText: 'OK',
          headers: new Headers({ 'Content-Type': 'text/plain; charset=utf-8' }),
          url,
          redirected: false,
          text: () => Promise.resolve(indexBody),
        } as unknown as Response);
      }
      return Promise.reject(new Error(`unexpected request to ${url}`));
    };

    const cacheDir = mkdtempSync(path.join(os.tmpdir(), 'cc-docs-dispatch-cache-'));
    const reportsDir = mkdtempSync(path.join(os.tmpdir(), 'cc-docs-dispatch-reports-'));
    const envKeys = [CC_DOCS_CORPUS_CACHE_DIR_ENV, CC_DOCS_REPORTS_DIR_ENV, 'DOCS_LIBRARIAN_JEV_PROVIDER'];
    const savedEnv = envKeys.map(key => process.env[key]);
    const realFetch = global.fetch;
    try {
      process.env[CC_DOCS_CORPUS_CACHE_DIR_ENV] = cacheDir;
      process.env[CC_DOCS_REPORTS_DIR_ENV] = reportsDir;
      process.env.DOCS_LIBRARIAN_JEV_PROVIDER = 'openrouter';
      global.fetch = fakeFetch as unknown as typeof fetch;
      jevScoreCache.clear();
      mockedFetchLiveIndex.mockImplementation(
        jest.requireActual<{ fetchLiveIndex: typeof fetchLiveIndex }>('../../../src/tools/cc-docs/live-index.js').fetchLiveIndex,
      );

      const result = await handleToolCall(SEARCH_TOOL, { query: 'hooks' }, mockServer);
      expect(result.isError).toBeUndefined();
      const text = (result.content[0] as { type: 'text'; text: string }).text;
      expect(text).toMatch(/^Best match: strong /m);
      const reportLine = /^Report: (\S+) /m.exec(text);
      expect(reportLine).not.toBeNull();
      const reportFile = reportLine![1];
      expect(path.dirname(reportFile)).toBe(reportsDir);
      expect(existsSync(reportFile)).toBe(true);
      // maxPages default 3: the page pass keeps 3 of the 5 pages; maxResults default 5: 5 of the 6 passing sections are listed.
      const kept = /^- Pages kept by the page pass: (.+)$/m.exec(readFileSync(reportFile, 'utf8'));
      expect(kept).not.toBeNull();
      expect(kept![1].split(', ')).toHaveLength(3);
      expect(text.split('\n').filter(l => /^\d+\. /.test(l))).toHaveLength(5);
    } finally {
      global.fetch = realFetch;
      mockedFetchLiveIndex.mockReset();
      envKeys.forEach((key, i) => {
        if (savedEnv[i] === undefined) {
          delete process.env[key];
        } else {
          process.env[key] = savedEnv[i];
        }
      });
      rmSync(cacheDir, { recursive: true, force: true });
      rmSync(reportsDir, { recursive: true, force: true });
    }
  });

  it('fails the content dispatch when the page fetch is rejected (e.g. non-allowlisted URL)', async () => {
    mockedFetchClaudeCodeDocPage.mockRejectedValue(
      new Error('Claude Code docs URLs must be on code.claude.com, got developer.apple.com'),
    );
    const result = await handleToolCall(CONTENT_TOOL, { url: 'https://developer.apple.com/documentation/uikit' }, mockServer);
    expect(result.isError).toBe(true);
    expect(result.content[0]).toMatchObject({ type: 'text' });
  });

  it('dispatch-rejects-maxpages-above-cap: maxPages above CC_DOCS_RECALL_CONFIG.MAX_PAGES and maxResults above JEV_CONFIG.MAX_RESULTS are an error before any request', async () => {
    for (const args of [
      { query: 'hooks', maxPages: CC_DOCS_RECALL_CONFIG.MAX_PAGES + 1 },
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
