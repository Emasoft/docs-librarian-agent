/**
 * TRDD-U2RD1RG6 increment 1 - the Apple release-notes fetcher, real code behind the fetchImpl seam (no public network).
 */

import { AppError, ErrorType } from '../../../src/types/error.js';
import { fetchAppleSdkJson, validateAppleSdkUrl } from '../../../src/tools/apple-sdk/apple-sdk-fetch.js';

const URL_OK = 'https://developer.apple.com/tutorials/data/documentation/ios-ipados-release-notes.json';

function fake(status: number, body: string): { impl: typeof fetch; calls: { url: string; init: RequestInit | undefined }[] } {
  const calls: { url: string; init: RequestInit | undefined }[] = [];
  const impl = (async (input: string | URL, init?: RequestInit) => {
    calls.push({ url: String(input), init });
    return new Response(body, { status });
  }) as typeof fetch;
  return { impl, calls };
}

describe('fetchAppleSdkJson', () => {
  it('sends Cache-Control: no-cache without any validator, with manual redirects, and parses a 200 body', async () => {
    const { impl, calls } = fake(200, '{"a":1}');
    await expect(fetchAppleSdkJson(URL_OK, { fetchImpl: impl })).resolves.toEqual({ a: 1 });
    expect(calls).toHaveLength(1);
    expect(calls[0].init?.headers).toEqual({ 'Cache-Control': 'no-cache' });
    expect(calls[0].init?.redirect).toBe('manual');
  });

  it.each([304, 301, 500])('fails fast on HTTP %i', async status => {
    const { impl } = fake(status, '');
    await expect(fetchAppleSdkJson(URL_OK, { fetchImpl: impl })).rejects.toMatchObject({ type: ErrorType.NETWORK_ERROR });
  });

  it('reports a 404 as NOT_FOUND', async () => {
    const { impl } = fake(404, '');
    await expect(fetchAppleSdkJson(URL_OK, { fetchImpl: impl })).rejects.toMatchObject({ type: ErrorType.NOT_FOUND });
  });

  it('rejects a body that is not JSON as PARSE_ERROR', async () => {
    const { impl } = fake(200, '<html>');
    await expect(fetchAppleSdkJson(URL_OK, { fetchImpl: impl })).rejects.toMatchObject({ type: ErrorType.PARSE_ERROR });
  });

  it('wraps a transport failure as NETWORK_ERROR', async () => {
    const impl = (async () => {
      throw new Error('boom');
    }) as typeof fetch;
    await expect(fetchAppleSdkJson(URL_OK, { fetchImpl: impl })).rejects.toMatchObject({ type: ErrorType.NETWORK_ERROR });
  });

  it('never calls fetch for a URL outside developer.apple.com data documentation', async () => {
    const { impl, calls } = fake(200, '{}');
    for (const bad of [
      'http://developer.apple.com/tutorials/data/documentation/x.json',
      'https://evil.example/tutorials/data/documentation/x.json',
      'https://developer.apple.com.evil.example/tutorials/data/documentation/x.json',
      'https://developer.apple.com/tutorials/data/other/x.json',
      'https://developer.apple.com/tutorials/data/documentation/x.json?cb=1',
      'https://developer.apple.com/tutorials/data/documentation/../secret.json',
      'https://user@developer.apple.com/tutorials/data/documentation/x.json',
      'https://developer.apple.com:8443/tutorials/data/documentation/x.json',
      'https://developer.apple.com/tutorials/data/documentation/x.html',
      'not a url',
    ]) {
      await expect(fetchAppleSdkJson(bad, { fetchImpl: impl })).rejects.toBeInstanceOf(AppError);
    }
    expect(calls).toHaveLength(0);
  });

  it('accepts the documented URL shape', () => {
    expect(validateAppleSdkUrl(URL_OK)).toBe(URL_OK);
  });
});
