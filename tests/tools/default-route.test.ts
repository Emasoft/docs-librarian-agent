/**
 * The default ranking route reaches both search handlers end to end: no ranking argument and no
 * APPLE_DOCS_MCP_RANKING, so the route comes from RANKING_CONFIG alone. Apple search uses the REAL captured jsonl
 * fixture served at global.fetch; WWDC data goes through the same data-source mock the other WWDC tests use.
 */
import { readFileSync } from 'fs';
import { join } from 'path';

jest.mock('../../src/utils/wwdc-data-source', () => ({
  loadGlobalMetadata: jest.fn(),
  loadYearIndex: jest.fn(),
  loadVideoData: jest.fn(),
  loadTopicIndex: jest.fn(),
}));

import AppleDeveloperDocsMCPServer from '../../src/index.js';
import { handleSearchWWDCContent } from '../../src/tools/wwdc/wwdc-handlers.js';
import { loadGlobalMetadata, loadYearIndex, loadVideoData } from '../../src/utils/wwdc-data-source.js';
import { apiCache, searchCache } from '../../src/utils/cache.js';

const ENV_KEYS = ['APPLE_DOCS_MCP_RANKING', 'APPLE_DOCS_MCP_JEV_RERANK', 'APPLE_DOCS_MCP_JEV_PROVIDER', 'OPENROUTER_API_KEY'];
const savedEnv: Record<string, string | undefined> = {};

beforeEach(() => {
  ENV_KEYS.forEach(k => {
    savedEnv[k] = process.env[k];
    delete process.env[k];
  });
  apiCache.clear();
  searchCache.clear();
});

afterEach(() => {
  ENV_KEYS.forEach(k => {
    if (savedEnv[k] === undefined) {
      delete process.env[k];
    } else {
      process.env[k] = savedEnv[k];
    }
  });
});

describe('default ranking route', () => {
  it('search_apple_docs prints the relevance layout (Members of X groups) with no ranking argument and no env', async () => {
    const navJsonl = readFileSync(join(__dirname, '..', 'fixtures', 'apple-search-navigationstack.jsonl'), 'utf-8');
    (global.fetch as jest.Mock).mockReset();
    (global.fetch as jest.Mock).mockResolvedValue({ ok: true, status: 200, text: () => Promise.resolve(navJsonl) });

    const res = await new AppleDeveloperDocsMCPServer().searchAppleDocs('SwiftUI NavigationStack', 'all', false);

    // The classic route groups by type ("## 📚 API Documentation") and never prints member groups.
    expect(res.content[0].text).toContain('## Members of NavigationStack (4)');
    expect(res.content[0].text).not.toContain('## 📚 API Documentation');
  });

  it('search_wwdc_content matches a query whose words sit on different lines (relevance only) with no ranking argument and no env', async () => {
    const filler = 'This session walks through the details of the new framework in depth. '.repeat(3);
    (loadGlobalMetadata as jest.Mock).mockResolvedValue({ years: ['2024'] });
    (loadYearIndex as jest.Mock).mockResolvedValue({ videos: [{ id: '1', dataFile: 'videos/2024-1.json' }] });
    (loadVideoData as jest.Mock).mockResolvedValue({
      id: '1',
      year: '2024',
      url: 'https://developer.apple.com/videos/play/wwdc2024/1/',
      title: 'Discover Observation in SwiftUI',
      duration: '10:00',
      topics: [],
      hasTranscript: true,
      hasCode: false,
      resources: {},
      transcript: {
        fullText: `${filler}\nObservation tracks reads of your properties.\nThe macro generates the plumbing.\n${filler}`,
        segments: [],
      },
    });

    const out = await handleSearchWWDCContent('Observation macro', 'both', undefined, undefined, 5, false);

    // Classic substring matching answers 'No content found containing "Observation macro".' for this corpus.
    expect(out).toContain('## [Discover Observation in SwiftUI]');
  });
});
