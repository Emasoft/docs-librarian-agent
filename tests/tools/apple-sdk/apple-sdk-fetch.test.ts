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

  it.each([304, 500])('fails fast on HTTP %i', async status => {
    const { impl } = fake(status, '');
    await expect(fetchAppleSdkJson(URL_OK, { fetchImpl: impl })).rejects.toMatchObject({ type: ErrorType.NETWORK_ERROR });
  });

  it('reports a 404 as NOT_FOUND', async () => {
    const { impl } = fake(404, '');
    await expect(fetchAppleSdkJson(URL_OK, { fetchImpl: impl })).rejects.toMatchObject({ type: ErrorType.NOT_FOUND });
  });


  it('names the Location of a 3xx and does not follow it', async () => {
    const calls: string[] = [];
    const impl = (async (input: string | URL) => {
      calls.push(String(input));
      return new Response('', { status: 301, headers: { Location: 'https://evil.example/x.json' } });
    }) as typeof fetch;
    await expect(fetchAppleSdkJson(URL_OK, { fetchImpl: impl })).rejects.toThrow(`Apple redirected ${URL_OK} to https://evil.example/x.json; not followed.`);
    expect(calls).toHaveLength(1);
  });

  it('rejects a declared Content-Length above the limit without reading the body', async () => {
    let pulled = false;
    // WHY highWaterMark 0: the default of 1 makes the stream pull once at construction, which would hide a missing early reject.
    const body = new ReadableStream<Uint8Array>(
      {
        pull() {
          pulled = true;
        },
      },
      { highWaterMark: 0 },
    );
    const impl = (async () => new Response(body, { status: 200, headers: { 'Content-Length': String(5 * 1024 * 1024) } })) as typeof fetch;
    await expect(fetchAppleSdkJson(URL_OK, { fetchImpl: impl })).rejects.toThrow(/declares 5242880 bytes/);
    expect(pulled).toBe(false);
  });

  it('stops reading a stream that exceeds the limit with no Content-Length', async () => {
    const chunk = new Uint8Array(1024 * 1024);
    let sent = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        sent++;
        controller.enqueue(chunk);
      },
    });
    const impl = (async () => new Response(body, { status: 200 })) as typeof fetch;
    await expect(fetchAppleSdkJson(URL_OK, { fetchImpl: impl })).rejects.toThrow(/exceeds the 4194304 byte limit/);
    expect(sent).toBeLessThan(10);
  });

  it('fails with TIMEOUT when the deadline passes before the server answers', async () => {
    const impl = ((_input: string | URL, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
      })) as typeof fetch;
    await expect(fetchAppleSdkJson(URL_OK, { fetchImpl: impl, timeoutMs: 20 })).rejects.toMatchObject({ type: ErrorType.TIMEOUT });
  });

  it('a caller abort is a NETWORK_ERROR, not a TIMEOUT, and an already-aborted signal never calls fetch', async () => {
    const controller = new AbortController();
    const impl = ((_input: string | URL, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
        controller.abort();
      })) as typeof fetch;
    await expect(fetchAppleSdkJson(URL_OK, { fetchImpl: impl, signal: controller.signal })).rejects.toMatchObject({ type: ErrorType.NETWORK_ERROR });
    const { impl: unused, calls } = fake(200, '{}');
    await expect(fetchAppleSdkJson(URL_OK, { fetchImpl: unused, signal: controller.signal })).rejects.toBeDefined();
    expect(calls).toHaveLength(0);
  });

  it('rejects a body that is not JSON as PARSE_ERROR', async () => {
    const { impl } = fake(200, '<html>');
    await expect(fetchAppleSdkJson(URL_OK, { fetchImpl: impl })).rejects.toMatchObject({ type: ErrorType.PARSE_ERROR });
  });

  it('fails fast on a 200 response without a body stream (no response.text() fallback)', async () => {
    const impl = (async () => new Response(null, { status: 200 })) as typeof fetch;
    await expect(fetchAppleSdkJson(URL_OK, { fetchImpl: impl })).rejects.toMatchObject({ type: ErrorType.NETWORK_ERROR, message: expect.stringContaining('has no body') });
  });
  it('wraps a transport failure as NETWORK_ERROR', async () => {
    const impl = (async () => {
      throw new Error('boom');
    }) as typeof fetch;
    await expect(fetchAppleSdkJson(URL_OK, { fetchImpl: impl })).rejects.toMatchObject({ type: ErrorType.NETWORK_ERROR });
  });

  it('never calls fetch for a URL outside developer.apple.com data documentation', async () => {
    const { impl, calls } = fake(200, '{}');
    const withPassword = new URL(URL_OK);
    withPassword.password = 'x';
    for (const bad of [
      'http://developer.apple.com/tutorials/data/documentation/x.json',
      'https://evil.example/tutorials/data/documentation/x.json',
      'https://developer.apple.com.evil.example/tutorials/data/documentation/x.json',
      'https://developer.apple.com/tutorials/data/other/x.json',
      'https://developer.apple.com/tutorials/data/documentation/x.json?cb=1',
      'https://developer.apple.com/tutorials/data/documentation/../secret.json',
      'https://user@developer.apple.com/tutorials/data/documentation/x.json',
      withPassword.toString(),
      'https://developer.apple.com/tutorials/data/documentation/x.json#part',
      'https://developer.apple.com/tutorials/data/documentation/x.json?',
      'https://developer.apple.com/tutorials/data/documentation/x.json#',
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
