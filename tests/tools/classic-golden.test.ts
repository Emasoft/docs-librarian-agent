/**
 * Golden files for the CLASSIC search route (TRDD search-quality step 1): the classic output must stay
 * byte-identical when the relevance route is added. Goldens live in tests/fixtures/golden/.
 *
 * Produced from HEAD 560fe5b src with UPDATE_GOLDEN=1 (this test writes instead of comparing):
 *   - apple-docs-navigationstack-select-off.classic.golden.txt: searchAppleDocs('SwiftUI NavigationStack'),
 *     global.fetch answering with tests/fixtures/apple-search-navigationstack.jsonl, select off.
 *   - wwdc-*.classic.golden.txt: handleSearchWWDCContent on the mock corpus of
 *     tests/tools/wwdc/wwdc-handlers.test.ts (one video), three queries.
 * The pre-560fe5b Jev select-on golden (unpinned, grouped) is apple-docs-navigationstack-jev-select.classic.golden.txt,
 * produced by running b7005cf's src (git archive into scripts_dev/golden-b7005cf) with scripts_dev/gen-golden-b7005cf.mjs.
 */
import { readFileSync, writeFileSync } from 'fs';
import { join } from 'path';

jest.mock('../../src/utils/wwdc-data-source', () => ({
  loadGlobalMetadata: jest.fn(),
  loadYearIndex: jest.fn(),
  loadVideoData: jest.fn(),
}));

import AppleDeveloperDocsMCPServer from '../../src/index';
import { handleSearchWWDCContent } from '../../src/tools/wwdc/wwdc-handlers';
import { loadGlobalMetadata, loadYearIndex, loadVideoData } from '../../src/utils/wwdc-data-source';

const GOLDEN = join(__dirname, '..', 'fixtures', 'golden');
const check = (name: string, actual: string): void => {
  const file = join(GOLDEN, name);
  if (process.env.UPDATE_GOLDEN === '1') {
    writeFileSync(file, actual);
  }
  expect(actual).toBe(readFileSync(file, 'utf-8'));
};


// The default route is relevance; the goldens pin the classic route, selected through the env.
beforeEach(() => {
  process.env.APPLE_DOCS_MCP_RANKING = 'classic';
});
afterEach(() => {
  delete process.env.APPLE_DOCS_MCP_RANKING;
});

describe('classic route golden output', () => {
  it('search_apple_docs, select off, NavigationStack fixture', async () => {
    const jsonl = readFileSync(join(__dirname, '..', 'fixtures', 'apple-search-navigationstack.jsonl'), 'utf-8');
    (global.fetch as jest.Mock).mockImplementation(() =>
      Promise.resolve({ ok: true, status: 200, text: () => Promise.resolve(jsonl) }));
    const res = await new AppleDeveloperDocsMCPServer().searchAppleDocs('SwiftUI NavigationStack', 'all');
    check('apple-docs-navigationstack-select-off.classic.golden.txt', res.content[0].text);
  });

  describe('search_wwdc_content on the wwdc-handlers mock corpus', () => {
    const video = {
      id: '10188',
      url: 'https://developer.apple.com/videos/play/wwdc2025/10188/',
      title: 'Meet the Translation API',
      description: 'Discover how you can translate text across different languages',
      duration: '15 min',
      topics: ['Machine Learning & AI'],
      hasTranscript: true,
      hasCode: true,
      hasResources: true,
      transcript: {
        fullText: 'Welcome to Meet the Translation API\nToday we will explore async await patterns',
        segments: [
          { timestamp: '00:00', text: 'Welcome to Meet the Translation API' },
          { timestamp: '00:30', text: 'Today we will explore async await patterns' },
        ],
      },
      codeExamples: [
        { language: 'swift', platform: 'iOS', title: 'Basic Translation', code: 'let translation = await translator.translate("Hello")' },
      ],
      year: '2025',
      relatedVideos: [],
      resources: {},
    };
    beforeEach(() => {
      (loadGlobalMetadata as jest.Mock).mockResolvedValue({ years: ['2025', '2024'] });
      (loadYearIndex as jest.Mock).mockResolvedValue({
        year: '2025',
        videoCount: 1,
        topics: ['Machine Learning & AI'],
        videos: [{
          id: '10188', year: '2025', title: 'Meet the Translation API', topics: ['Machine Learning & AI'],
          duration: '15 min', hasCode: true, hasTranscript: true, dataFile: 'videos/2025-10188.json',
        }],
      });
      (loadVideoData as jest.Mock).mockResolvedValue(video);
    });

    it.each([
      ['async await', 'transcript', 'wwdc-async-await-transcript.classic.golden.txt'],
      ['translator', 'code', 'wwdc-translator-code.classic.golden.txt'],
      ['translate', 'both', 'wwdc-translate-both.classic.golden.txt'],
    ] as const)('%s / %s', async (query, scope, name) => {
      check(name, await handleSearchWWDCContent(query, scope));
    });
  });
});
