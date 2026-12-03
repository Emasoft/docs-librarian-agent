/**
 * Wiring of the legacy cache cleanup in handleToolCall (src/tools/handlers.ts): the first tool call of any kind starts it once,
 * later calls do not, and a failing cleanup never fails the tool call. The cleanup itself is replaced by a fake through
 * setLegacyCleanupForTests, so no test here can delete a folder in the real home. The warm-up module is mocked as in
 * lazy-warmup.test.ts, so no request is sent.
 */
import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';

jest.mock('../../src/utils/cache-warmer.js', () => ({
  warmUpCaches: jest.fn().mockResolvedValue(undefined),
  schedulePeriodicCacheRefresh: jest.fn(),
  getCacheWarmUpStatus: jest.fn().mockReturnValue({
    technologiesCacheSize: 0,
    updatesCacheSize: 0,
    overviewsCacheSize: 0,
    apiCacheSize: 0,
    totalCacheEntries: 0,
  }),
  abortWarmUp: jest.fn(),
}));

// WHY mocked: the discriminating check of the last test is that the REAL cleanup is never called
// under Jest without an installed fake.
jest.mock('../../src/utils/legacy-cache-cleanup.js', () => ({
  cleanupLegacyCaches: jest.fn().mockResolvedValue([]),
}));

import { handleToolCall, resetLazyWarmUpForTests, setLegacyCleanupForTests } from '../../src/tools/handlers.js';
import { cleanupLegacyCaches } from '../../src/utils/legacy-cache-cleanup.js';

/** Lets the fire-and-forget cleanup promise settle (including its catch handler). */
const settle = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));

describe('legacy cache cleanup wiring', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    resetLazyWarmUpForTests();
  });
  afterEach(() => {
    setLegacyCleanupForTests(null);
  });

  it('runs on the first tool call, exactly once', async () => {
    const fake = jest.fn<Promise<unknown>, []>().mockResolvedValue([]);
    setLegacyCleanupForTests(fake);

    await handleToolCall('get_apple_doc_content', {}, {});
    await settle();

    expect(fake).toHaveBeenCalledTimes(1);
  });

  it('is not run again by a second tool call', async () => {
    const fake = jest.fn<Promise<unknown>, []>().mockResolvedValue([]);
    setLegacyCleanupForTests(fake);

    await handleToolCall('get_apple_doc_content', {}, {});
    await handleToolCall('get_apple_doc_content', {}, {});
    await handleToolCall('get_cache_stats', {}, {});
    await settle();

    expect(fake).toHaveBeenCalledTimes(1);
  });

  it('never fails the tool call when the cleanup rejects', async () => {
    const fake = jest.fn<Promise<unknown>, []>().mockRejectedValue(new Error('disk exploded'));
    setLegacyCleanupForTests(fake);

    const result = await handleToolCall('get_cache_stats', {}, {});
    await settle();

    expect(fake).toHaveBeenCalledTimes(1);
    expect(result.isError).not.toBe(true);
    expect(JSON.stringify(result)).not.toContain('disk exploded');
  });

  it('never fails the tool call when the cleanup throws synchronously', async () => {
    const fake = jest.fn<Promise<unknown>, []>().mockImplementation(() => {
      throw new Error('sync boom');
    });
    setLegacyCleanupForTests(fake);

    const result = await handleToolCall('get_cache_stats', {}, {});
    await settle();

    expect(fake).toHaveBeenCalledTimes(1);
    expect(result.isError).not.toBe(true);
    expect(JSON.stringify(result)).not.toContain('sync boom');
  });

  it('does not run the real cleanup under Jest when no cleanup was installed (the real one deletes folders in the real home)', async () => {
    await handleToolCall('get_cache_stats', {}, {});
    await handleToolCall('get_apple_doc_content', {}, {});
    await settle();

    expect(cleanupLegacyCaches).not.toHaveBeenCalled();
  });
});
