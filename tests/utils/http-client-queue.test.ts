/**
 * httpClient queue: a task whose caller aborted before it started never reaches fetch, and does not stall the queue.
 */
import { REQUEST_CONFIG } from '../../src/utils/constants.js';
import { httpClient } from '../../src/utils/http-client.js';

const mockFetch = global.fetch as jest.Mock;
const ok = { ok: true, status: 200, headers: new Headers(), text: () => Promise.resolve('') };

const until = async (condition: () => boolean): Promise<void> => {
  for (let i = 0; i < 200 && !condition(); i++) {
    await new Promise<void>(resolve => setImmediate(resolve));
  }
  expect(condition()).toBe(true);
};

describe('httpClient queue with an aborted signal', () => {
  it('skips an aborted queued task (no fetch) and still runs the task queued behind it', async () => {
    mockFetch.mockReset();
    const release: Array<() => void> = [];
    mockFetch.mockImplementation(() => new Promise(resolve => release.push(() => resolve(ok))));
    const slots = REQUEST_CONFIG.MAX_CONCURRENT_REQUESTS;

    const running = Array.from({ length: slots }, (_, i) => httpClient.get(`https://example.com/run${i}`));
    await until(() => release.length === slots);

    const controller = new AbortController();
    const aborted = httpClient.get('https://example.com/aborted', { signal: controller.signal });
    const later = httpClient.get('https://example.com/later');
    const abortedRejects = expect(aborted).rejects.toThrow();
    controller.abort();

    mockFetch.mockImplementation(() => Promise.resolve(ok));
    release.forEach(r => r());
    await Promise.all(running);
    await abortedRejects;
    await later;

    const urls = mockFetch.mock.calls.map(c => String(c[0]));
    expect(urls).not.toContain('https://example.com/aborted');
    expect(urls).toContain('https://example.com/later');
    expect(urls).toHaveLength(slots + 1);
  });
});
