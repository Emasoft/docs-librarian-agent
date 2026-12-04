/**
 * Integration tests for WWDC tools
 */

// Mock dependencies BEFORE any imports
jest.mock('../../../src/utils/http-client');
jest.mock('../../../src/utils/wwdc-data-source');

import { handleToolCall } from '../../../src/tools/handlers';
// The first Apple tool call starts the real cache warm-up (network calls). Under load it can log after Jest finishes, and Jest
// then exits 1 although every test passed. That is the cause observed on the first 6.0.0 publish run (seen once); the next full-suite
// run with this stub had no such line, so treat it as the likely cause, not a settled one. Stub only the warm-up; keep the real status helpers.
jest.mock('../../../src/utils/cache-warmer.js', () => ({
  ...jest.requireActual<object>('../../../src/utils/cache-warmer.js'),
  warmUpCaches: jest.fn(() => Promise.resolve()),
  schedulePeriodicCacheRefresh: jest.fn(),
}));
import { contentText } from '../../helpers/test-helpers.js';


// Import mocked functions
import {
  loadGlobalMetadata,
  loadTopicIndex,
  loadYearIndex,
  loadVideoData,
  loadAllVideos,
} from '../../../src/utils/wwdc-data-source.js';

const mockLoadGlobalMetadata = loadGlobalMetadata as jest.MockedFunction<typeof loadGlobalMetadata>;
const mockLoadTopicIndex = loadTopicIndex as jest.MockedFunction<typeof loadTopicIndex>;
const mockLoadYearIndex = loadYearIndex as jest.MockedFunction<typeof loadYearIndex>;
const mockLoadVideoData = loadVideoData as jest.MockedFunction<typeof loadVideoData>;
const mockLoadAllVideos = loadAllVideos as jest.MockedFunction<typeof loadAllVideos>;

// Mock server instance
const mockServer = {
  searchAppleDocs: jest.fn(),
  getAppleDocContent: jest.fn(),
  listTechnologies: jest.fn(),
  searchFrameworkSymbols: jest.fn(),
  getRelatedApis: jest.fn(),
  resolveReferencesBatch: jest.fn(),
  getPlatformCompatibility: jest.fn(),
  findSimilarApis: jest.fn(),
  getDocumentationUpdates: jest.fn(),
  getTechnologyOverviews: jest.fn(),
  getSampleCode: jest.fn(),
};

describe('WWDC Tools Integration', () => {
  beforeEach(() => {
    jest.clearAllMocks();

    // Setup default mocks
    mockLoadGlobalMetadata.mockResolvedValue({
      version: '1.0',
      lastUpdated: '2025-01-01',
      totalVideos: 100,
      topics: [
        { id: 'swiftui', name: 'SwiftUI', url: 'https://example.com' },
      ],
      years: ['2025', '2024'],
      statistics: {
        byTopic: { swiftui: 10 },
        byYear: { '2025': 50, '2024': 50 },
        videosWithCode: 80,
        videosWithTranscript: 90,
        videosWithResources: 70,
      },
    });

    mockLoadYearIndex.mockResolvedValue({
      year: '2025',
      videoCount: 50,
      topics: ['SwiftUI', 'UIKit'],
      videos: [
        {
          id: '10001',
          year: '2025',
          title: 'Test Video',
          topics: ['SwiftUI'],
          duration: '20 min',
          hasCode: true,
          hasTranscript: true,
          dataFile: 'videos/2025-10001.json',
          url: 'https://example.com/10001',
        },
      ],
    });

    mockLoadVideoData.mockResolvedValue({
      id: '10001',
      title: 'Test Video',
      year: '2025',
      duration: '20 min',
      topics: ['SwiftUI'],
      hasTranscript: true,
      hasCode: true,
      transcript: {
        fullText: 'Test transcript content',
        segments: [],
      },
      codeExamples: [
        {
          language: 'swift',
          context: 'iOS',
          title: 'Example',
          code: 'print("Hello")',
        },
      ],
      resources: {
        sampleProject: 'https://example.com/download',
      },
      relatedVideos: [],
      url: 'https://example.com/10001',
      speakers: [],
    });

    mockLoadTopicIndex.mockResolvedValue({
      id: 'swiftui-ui-frameworks',
      name: 'SwiftUI & UI Frameworks',
      videoCount: 1,
      years: ['2025'],
      videos: [{
        id: '10001',
        year: '2025',
        title: 'Test Video',
        topics: ['SwiftUI'],
        duration: '20 min',
        hasCode: true,
        hasTranscript: true,
        url: 'https://example.com/10001',
        dataFile: 'videos/2025-10001.json',
      }],
    });

    mockLoadAllVideos.mockResolvedValue([
      {
        id: '10001',
        title: 'Test Video',
        year: '2025',
        topics: ['SwiftUI'],
      },
    ] as any);
  });

  describe('list_wwdc_videos', () => {
    it('should list WWDC videos', async () => {
      const result = await handleToolCall('list_wwdc_videos', {}, mockServer);

      expect(result).toHaveProperty('content');
      expect(contentText(result.content[0])).toContain('WWDC Video List');
      expect(mockLoadGlobalMetadata).toHaveBeenCalled();
    });

    it('should filter videos by year', async () => {
      const result = await handleToolCall(
        'list_wwdc_videos',
        { year: '2025' },
        mockServer,
      );

      expect(contentText(result.content[0])).toContain('2025');
      expect(mockLoadYearIndex).toHaveBeenCalledWith('2025');
    });

    it('should filter videos by topic', async () => {
      await handleToolCall(
        'list_wwdc_videos',
        { topic: 'swiftui-ui-frameworks' },
        mockServer,
      );

      expect(mockLoadTopicIndex).toHaveBeenCalledWith('swiftui-ui-frameworks');
    });
  });

  describe('search_wwdc_content', () => {
    it('should search WWDC content', async () => {
      const result = await handleToolCall(
        'search_wwdc_content',
        { query: 'SwiftUI' },
        mockServer,
      );

      expect(result).toHaveProperty('content');
      expect(mockLoadGlobalMetadata).toHaveBeenCalled();
    });

    it('should search with filters', async () => {
      await handleToolCall(
        'search_wwdc_content',
        {
          query: 'animation',
          year: '2025',
          searchInTranscript: true,
          searchInCode: true,
        },
        mockServer,
      );

      expect(mockLoadYearIndex).toHaveBeenCalledWith('2025');
    });
  });

  describe('get_wwdc_video', () => {
    it('should get video details', async () => {
      const result = await handleToolCall(
        'get_wwdc_video',
        { videoId: '10001', year: '2025' },
        mockServer,
      );

      expect(contentText(result.content[0])).toContain('Test Video');
      expect(mockLoadVideoData).toHaveBeenCalledWith('2025', '10001');
    });

    it('should include transcript when requested', async () => {
      const result = await handleToolCall(
        'get_wwdc_video',
        {
          videoId: '10001',
          year: '2025',
          includeTranscript: true,
        },
        mockServer,
      );

      expect(contentText(result.content[0])).toContain('transcript');
    });
  });

  describe('get_wwdc_code_examples', () => {
    it('should get code examples', async () => {
      const result = await handleToolCall(
        'get_wwdc_code_examples',
        {},
        mockServer,
      );

      expect(result).toHaveProperty('content');
      expect(mockLoadGlobalMetadata).toHaveBeenCalled();
    });

    it('should filter by framework', async () => {
      const result = await handleToolCall(
        'get_wwdc_code_examples',
        { framework: 'SwiftUI' },
        mockServer,
      );

      expect(result).toHaveProperty('content');
    });
  });

  describe('browse_wwdc_topics', () => {
    it('should list all topics', async () => {
      const result = await handleToolCall(
        'browse_wwdc_topics',
        {},
        mockServer,
      );

      expect(contentText(result.content[0])).toContain('WWDC Topics');
      expect(mockLoadGlobalMetadata).toHaveBeenCalled();
    });

    it('should show specific topic', async () => {
      await handleToolCall(
        'browse_wwdc_topics',
        { topicId: 'swiftui' },
        mockServer,
      );

      expect(mockLoadTopicIndex).toHaveBeenCalledWith('swiftui');
    });
  });

  describe('find_related_wwdc_videos', () => {
    it('should find related videos', async () => {
      const result = await handleToolCall(
        'find_related_wwdc_videos',
        { videoId: '10001', year: '2025' },
        mockServer,
      );

      expect(result).toHaveProperty('content');
      expect(mockLoadVideoData).toHaveBeenCalledWith('2025', '10001');
    });
  });

  describe('list_wwdc_years', () => {
    it('should list available years', async () => {
      const result = await handleToolCall(
        'list_wwdc_years',
        {},
        mockServer,
      );

      expect(contentText(result.content[0])).toContain('2025');
      expect(contentText(result.content[0])).toContain('2024');
      expect(mockLoadGlobalMetadata).toHaveBeenCalled();
    });
  });

  describe('error handling', () => {
    it('should handle data loading errors gracefully', async () => {
      mockLoadGlobalMetadata.mockRejectedValue(new Error('Network error'));

      const result = await handleToolCall(
        'list_wwdc_videos',
        {},
        mockServer,
      );

      expect(contentText(result.content[0])).toContain('Error');
    });

    it('should handle invalid video ID', async () => {
      mockLoadVideoData.mockRejectedValue(new Error('Video not found'));

      const result = await handleToolCall(
        'get_wwdc_video',
        { videoId: 'invalid', year: '2025' },
        mockServer,
      );

      expect(contentText(result.content[0])).toContain('Error');
    });
  });
});