/**
 * TRDD-3TQ6K93M: model-supplied year / videoId / topic ids must never make a WWDC tool read a
 * file outside the WWDC data folder. Real files in a temp dir, no mocks of the module.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  clearDataCache,
  loadTopicIndex,
  loadVideoData,
  loadYearIndex,
  resolveWithinDir,
} from '../../src/utils/wwdc-data-source';
import { AppError, ErrorType } from '../../src/types/error';
import { WWDC_DATA } from '../../src/utils/constants';
import {
  browseWWDCTopicsSchema,
  findRelatedWWDCVideosSchema,
  getWWDCCodeExamplesSchema,
  getWWDCVideoSchema,
  listWWDCVideosSchema,
  searchWWDCContentSchema,
} from '../../src/schemas/wwdc.schemas';
import { handleToolCall } from '../../src/tools/handlers';

const BAD = ['..', '../x', '/etc', '2024/../..'];


// handleToolCall starts the Apple cache warm-up and a refresh timer on the first Apple tool call
// (TRDD-ENI8BEI9); keep the dispatch cases off the network and free of open timers.
jest.mock('../../src/utils/cache-warmer', () => ({
  warmUpCaches: jest.fn().mockResolvedValue(undefined),
  schedulePeriodicCacheRefresh: jest.fn(),
}));

describe('WWDC id traversal (TRDD-3TQ6K93M)', () => {
  let root: string;
  let dataDir: string;
  const savedEnv = { ...process.env };

  beforeAll(() => {
    root = mkdtempSync(path.join(tmpdir(), 'wwdc-traversal-'));
    dataDir = path.join(root, 'data');
    mkdirSync(path.join(dataDir, 'videos'), { recursive: true });
    mkdirSync(path.join(dataDir, 'by-year', '2024'), { recursive: true });
    mkdirSync(path.join(dataDir, 'by-topic', 'swiftui-ui-frameworks'), { recursive: true });
    writeFileSync(path.join(dataDir, 'index.json'), JSON.stringify({ topics: [], years: ['2024'] }));
    writeFileSync(path.join(dataDir, 'videos', '2024-10101.json'), JSON.stringify({ id: '10101', year: '2024', title: 'Inside' }));
    writeFileSync(path.join(dataDir, 'by-year', '2024', 'index.json'), JSON.stringify({ year: '2024', videos: [] }));
    writeFileSync(
      path.join(dataDir, 'by-topic', 'swiftui-ui-frameworks', 'index.json'),
      JSON.stringify({ id: 'swiftui-ui-frameworks', videos: [] }),
    );
    // Files OUTSIDE the data folder: reachable only by a traversal.
    writeFileSync(path.join(root, 'secret.json'), JSON.stringify({ secret: true }));
    writeFileSync(path.join(root, 'index.json'), JSON.stringify({ secret: true }));
    mkdirSync(path.join(root, 'by-year', 'x'), { recursive: true });
    writeFileSync(path.join(root, 'by-year', 'x', 'index.json'), JSON.stringify({ secret: true }));
  });

  afterAll(() => {
    process.env = savedEnv;
    rmSync(root, { recursive: true, force: true });
  });

  beforeEach(() => {
    clearDataCache();
    process.env = { ...savedEnv };
    process.env[WWDC_DATA.DIR_ENV] = dataDir;
  });

  describe('loaders', () => {
    const expectInvalid = async (promise: Promise<unknown>) => {
      const error = await promise.then(() => undefined, (e: unknown) => e);
      expect(error).toBeInstanceOf(AppError);
      expect((error as AppError).type).toBe(ErrorType.INVALID_INPUT);
      return error as AppError;
    };

    it.each(BAD)('loadTopicIndex rejects %j', async (bad) => {
      const error = await expectInvalid(loadTopicIndex(bad));
      expect(error.message).toContain('topicId');
      expect(error.message).toContain(JSON.stringify(bad));
    });

    it.each(BAD)('loadYearIndex rejects %j', async (bad) => {
      const error = await expectInvalid(loadYearIndex(bad));
      expect(error.message).toContain('year');
    });

    it.each(BAD)('loadVideoData rejects %j as year and as videoId', async (bad) => {
      await expectInvalid(loadVideoData(bad, '10101'));
      await expectInvalid(loadVideoData('2024', bad));
    });

    it('loadYearIndex does not read the sibling file a ../x traversal would reach', async () => {
      await expectInvalid(loadYearIndex('../x'));
    });

    it('still loads valid ids from the data folder', async () => {
      expect((await loadVideoData('2024', '10101')).title).toBe('Inside');
      expect((await loadYearIndex('2024')).year).toBe('2024');
      expect((await loadTopicIndex('swiftui-ui-frameworks')).id).toBe('swiftui-ui-frameworks');
    });
  });

  describe('resolveWithinDir (containment check used by readBundledFile)', () => {
    it.each(['../secret.json', '../../etc/passwd', 'a/../../x', '..'])('refuses %j', (bad) => {
      expect(() => resolveWithinDir(dataDir, bad)).toThrow(AppError);
    });

    it('refuses with INVALID_INPUT', () => {
      try {
        resolveWithinDir(dataDir, '../secret.json');
        throw new Error('expected a throw');
      } catch (error) {
        expect((error as AppError).type).toBe(ErrorType.INVALID_INPUT);
      }
    });

    it('accepts paths that stay inside, including a nested ../ that returns inside', () => {
      expect(resolveWithinDir(dataDir, 'index.json')).toBe(path.join(dataDir, 'index.json'));
      expect(resolveWithinDir(dataDir, 'by-year/2024/../2024/index.json')).toBe(path.join(dataDir, 'by-year', '2024', 'index.json'));
    });
  });

  describe('schemas', () => {
    const cases: Array<[string, { safeParse: (v: unknown) => { success: boolean } }, Record<string, unknown>, string, string[], string[]]> = [
      ['get_wwdc_video year', getWWDCVideoSchema, { videoId: '10101' }, 'year', ['2024'], ['../x', '24', '2024/..']],
      ['get_wwdc_video videoId', getWWDCVideoSchema, { year: '2024' }, 'videoId', ['10101', '238'], ['../x', 'abc', '1/../2']],
      ['find_related year', findRelatedWWDCVideosSchema, { videoId: '10101' }, 'year', ['2024'], ['../x', 'all']],
      ['find_related videoId', findRelatedWWDCVideosSchema, { year: '2024' }, 'videoId', ['10101'], ['../x']],
      ['list_wwdc_videos year', listWWDCVideosSchema, {}, 'year', ['2024', 'all'], ['../x', 'ALL', '2024/..']],
      ['browse_wwdc_topics year', browseWWDCTopicsSchema, {}, 'year', ['2024', 'all'], ['../x']],
      ['search_wwdc_content year', searchWWDCContentSchema, { query: 'q' }, 'year', ['2024'], ['../x', 'all']],
      ['get_wwdc_code_examples year', getWWDCCodeExamplesSchema, {}, 'year', ['2024'], ['../x', 'all']],
      ['browse_wwdc_topics topicId', browseWWDCTopicsSchema, {}, 'topicId', ['swiftui-ui-frameworks', 'swift'], ['../x', 'Swift', 'a/b']],
    ];

    it.each(cases)('%s', (_name, schema, base, field, good, bad) => {
      for (const value of good) {
        expect(schema.safeParse({ ...base, [field]: value }).success).toBe(true);
      }
      for (const value of bad) {
        expect(schema.safeParse({ ...base, [field]: value }).success).toBe(false);
      }
    });

    it('keeps the topic field of list_wwdc_videos and get_wwdc_code_examples a free keyword', () => {
      expect(listWWDCVideosSchema.safeParse({ topic: 'foo-../../x' }).success).toBe(true);
      expect(getWWDCCodeExamplesSchema.safeParse({ topic: 'animation' }).success).toBe(true);
    });
  });

  describe('dispatch (handleToolCall)', () => {
    const calls: Array<[string, Record<string, unknown>]> = [
      ['list_wwdc_videos', { year: '../x' }],
      ['search_wwdc_content', { query: 'q', year: '../x' }],
      ['get_wwdc_video', { year: '2024', videoId: '../x' }],
      ['get_wwdc_code_examples', { year: '../x' }],
      ['browse_wwdc_topics', { topicId: '../x' }],
      ['find_related_wwdc_videos', { year: '2024', videoId: '../x' }],
    ];

    it.each(calls)('%s refuses a traversal value with a validation error', async (tool, args) => {
      const result = await handleToolCall(tool, args, {});
      expect(result.isError).toBe(true);
      expect(JSON.stringify(result.content)).toMatch(/must match|digits|lowercase|four digits/i);
    });

    it('list_wwdc_videos with a keyword topic that looks like a traversal does not throw', async () => {
      const result = await handleToolCall('list_wwdc_videos', { topic: 'foo-../../x' }, {});
      expect(result).toBeDefined();
      expect(JSON.stringify(result.content)).not.toContain('"secret"');
      expect(JSON.stringify(result.content)).not.toMatch(/Invalid topicId/);
    });
  });
});
