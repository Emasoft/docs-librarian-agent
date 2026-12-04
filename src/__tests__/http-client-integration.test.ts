/**
 * HTTP Client User-Agent Integration Test
 *
 * Tests the integration of User-Agent rotation with HTTP client functionality.
 * This ensures that the User-Agent pool works correctly with real HTTP requests.
 */

import { httpClient } from '../utils/http-client.js';

describe('HTTP Client User-Agent Integration', () => {
  describe('User-Agent Pool Integration', () => {
    it('should initialize User-Agent pool successfully', () => {
      const stats = httpClient.getUserAgentPoolStats();

      // Pool should be enabled with Safari User-Agents
      expect(stats.enabled).toBe(true);

      if (stats.enabled) {
        expect(stats.poolStats.total).toBeGreaterThan(0);
        expect(stats.poolStats.enabled).toBeGreaterThan(0);
        expect(stats.poolStats.strategy).toBe('random');
        expect(stats.agentStats).toBeDefined();
        expect(Array.isArray(stats.agentStats)).toBe(true);
      }
    });

    it('should handle fallback when pool fails', () => {
      // This test would require mocking pool initialization failure
      // For now, we verify that the method exists and returns proper structure
      const stats = httpClient.getUserAgentPoolStats();

      expect(stats).toHaveProperty('enabled');
      if (!stats.enabled) {
        expect(stats).toHaveProperty('reason');
        expect(stats).toHaveProperty('fallbackAgent');
      } else {
        expect(stats).toHaveProperty('poolStats');
        expect(stats).toHaveProperty('agentStats');
      }
    });

    it('should include User-Agent pool info in performance report', () => {
      const report = httpClient.getPerformanceReport();

      expect(report).toContain('User-Agent Pool Status');
      expect(report).toContain('Pool Active');
      expect(typeof report).toBe('string');
      expect(report.length).toBeGreaterThan(0);
    });

    it('should maintain API compatibility', () => {
      // Verify that all existing methods still exist
      expect(typeof httpClient.get).toBe('function');
      expect(typeof httpClient.getJson).toBe('function');
      expect(typeof httpClient.getText).toBe('function');
      expect(typeof httpClient.getStatus).toBe('function');
      expect(typeof httpClient.getPerformanceStats).toBe('function');
      expect(typeof httpClient.resetStats).toBe('function');
      expect(typeof httpClient.getPerformanceReport).toBe('function');

      // New method should also exist
      expect(typeof httpClient.getUserAgentPoolStats).toBe('function');
    });

    it('should handle custom headers override', async () => {
      // WHY mocked fetch (TRDD-LLK9H3EW): the old test called httpbin.org and passed whether or not the header was
      // applied; this one asserts the header that actually reaches fetch.
      const customUserAgent = 'Custom-Test-Agent/1.0';
      const mockFetch = global.fetch as jest.Mock;
      mockFetch.mockReset();
      mockFetch.mockResolvedValue(new Response('{}', { status: 200 }));

      await httpClient.get('https://example.com/user-agent', {
        headers: {
          'User-Agent': customUserAgent,
        },
      });

      expect(mockFetch).toHaveBeenCalledTimes(1);
      const init = mockFetch.mock.calls[0][1] as { headers: Record<string, string> };
      expect(init.headers['User-Agent']).toBe(customUserAgent);
    });

    it('should maintain statistics tracking', async () => {
      // WHY a real request and not just property checks (TRDD-LLK9H3EW): the previous version asserted only that the
      // counters EXIST and are numbers, so a client that reported frozen zeroes passed it. This one drives a request
      // through the mocked fetch and asserts the counters actually moved.
      const mockFetch = global.fetch as jest.Mock;
      httpClient.resetStats();
      mockFetch.mockReset();
      mockFetch.mockResolvedValue(new Response('{}', { status: 200 }));

      await httpClient.get('https://example.com/stats', { retries: 0 });

      const stats = httpClient.getPerformanceStats();
      expect(stats.totalRequests).toBeGreaterThan(0);
      expect(stats.successfulRequests).toBeGreaterThan(0);
      expect(stats.requestsByDomain['example.com']).toBeGreaterThan(0);
      expect(stats.requestsByStatus[200]).toBeGreaterThan(0);
    });

    it('should reset statistics correctly', () => {
      httpClient.resetStats();
      const stats = httpClient.getPerformanceStats();

      expect(stats.totalRequests).toBe(0);
      expect(stats.successfulRequests).toBe(0);
      expect(stats.failedRequests).toBe(0);
      expect(stats.totalResponseTime).toBe(0);
      expect(stats.averageResponseTime).toBe(0);
      expect(stats.successRate).toBe(0);
      expect(Object.keys(stats.requestsByStatus)).toHaveLength(0);
      expect(Object.keys(stats.requestsByDomain)).toHaveLength(0);
    });
  });

  describe('Error Handling', () => {
    // WHY mocked fetch (TRDD-LLK9H3EW): the default suite must not touch the network, and the old try/fail() form
    // passed for any outcome (jest-circus has no fail global, and the catch accepted any Error).
    const mockFetch = global.fetch as jest.Mock;

    beforeEach(() => {
      mockFetch.mockReset();
    });

    it('should reject with the underlying message on a network error', async () => {
      mockFetch.mockRejectedValue(new TypeError('fetch failed'));

      await expect(httpClient.get('https://example.com/', { timeout: 1000, retries: 0 })).rejects.toThrow('fetch failed');
    });

    it('should reject with the HTTP status on a server error', async () => {
      mockFetch.mockResolvedValue(new Response('boom', { status: 500 }));

      await expect(httpClient.get('https://example.com/status/500', { retries: 0 })).rejects.toThrow('HTTP 500');
    });
  });
});