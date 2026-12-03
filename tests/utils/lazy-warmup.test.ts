/**
 * TRDD-ENI8BEI9: cache warm-up is lazy. It starts once, on the first call of an Apple tool; it is
 * skipped for the four Claude Code docs tools and for the two stats tools (get_performance_report,
 * get_cache_stats), which together are the six NO_WARMUP_TOOLS; and it never starts from
 * server.run(). The warm-up module is mocked, so no test here sends a request. Claude Code docs
 * tools get INVALID_CC_ARGS (wrong types for query, url and latest, rejected by each zod schema
 * before any handler runs; `{}` is VALID for get_claude_code_changelog and would reach its real
 * handler). Apple tools get `{}` or a wrong type, rejected the same way, so only the trigger in
 * handleToolCall is exercised.
 */
import { describe, it, expect, beforeEach } from '@jest/globals';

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

import { handleToolCall, resetLazyWarmUpForTests } from '../../src/tools/handlers.js';
import { warmUpCaches, schedulePeriodicCacheRefresh } from '../../src/utils/cache-warmer.js';

const INVALID_CC_ARGS = { query: 123, url: 123, latest: 'not-a-number' };

const CLAUDE_CODE_DOCS_TOOLS = [
  'search_claude_code_docs',
  'get_claude_code_doc_content',
  'get_claude_code_changelog',
  'search_claude_code_changelog',
];

describe('lazy cache warm-up (TRDD-ENI8BEI9)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    resetLazyWarmUpForTests();
  });

  it('is not started by importing the handlers', () => {
    expect(warmUpCaches).not.toHaveBeenCalled();
    expect(schedulePeriodicCacheRefresh).not.toHaveBeenCalled();
  });

  it('is started once, with its refresh timer, by the first Apple tool call', async () => {
    await handleToolCall('get_apple_doc_content', {}, {});

    expect(warmUpCaches).toHaveBeenCalledTimes(1);
    expect(schedulePeriodicCacheRefresh).toHaveBeenCalledTimes(1);
  });

  it('is not started again by a second call', async () => {
    await handleToolCall('get_apple_doc_content', {}, {});
    await handleToolCall('get_apple_doc_content', {}, {});
    await handleToolCall('list_technologies', { limit: 'not-a-number' }, {});

    expect(warmUpCaches).toHaveBeenCalledTimes(1);
    expect(schedulePeriodicCacheRefresh).toHaveBeenCalledTimes(1);
  });

  it.each(CLAUDE_CODE_DOCS_TOOLS)('is not started by the Claude Code docs tool %s', async (tool) => {
    await handleToolCall(tool, INVALID_CC_ARGS, {});

    expect(warmUpCaches).not.toHaveBeenCalled();
    expect(schedulePeriodicCacheRefresh).not.toHaveBeenCalled();
  });

  it('is still started by an Apple tool after Claude Code docs tools ran', async () => {
    await handleToolCall('search_claude_code_docs', INVALID_CC_ARGS, {});
    await handleToolCall('get_apple_doc_content', {}, {});

    expect(warmUpCaches).toHaveBeenCalledTimes(1);
  });

  it('is not started by an unknown tool name', async () => {
    const result = await handleToolCall('no_such_tool', {}, {});

    expect(result.isError).toBe(true);
    expect(warmUpCaches).not.toHaveBeenCalled();
  });

  it.each(['get_cache_stats', 'get_performance_report'])('is not started by the state-reporting tool %s', async (tool) => {
    await handleToolCall(tool, {}, {});

    expect(warmUpCaches).not.toHaveBeenCalled();
    expect(schedulePeriodicCacheRefresh).not.toHaveBeenCalled();
  });

  it('get_performance_report answers without the removed Framework Preload section', async () => {
    const result = await handleToolCall('get_performance_report', {}, {});
    const text = (result.content[0] as { text: string }).text;

    expect(result.isError).not.toBe(true);
    expect(text).toContain('Cache Warm-up Status');
    expect(text).not.toContain('Framework Preload Status');
    expect(warmUpCaches).not.toHaveBeenCalled();
  });

  it('never fails the tool call when the warm-up rejects', async () => {
    (warmUpCaches as jest.Mock).mockRejectedValueOnce(new Error('network is down'));

    const result = await handleToolCall('get_apple_doc_content', {}, {});

    expect(warmUpCaches).toHaveBeenCalledTimes(1);
    // The tool still answers with its own validation error, not with the warm-up error.
    expect(JSON.stringify(result)).not.toContain('network is down');
  });
});
