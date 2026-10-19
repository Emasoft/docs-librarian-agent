/**
 * TRDD-WXJTXCAY increment 1 — live-index fetch safety.
 *
 * Contract under test (card Requirements, "Freshness and safety"):
 * - every fetch goes to https://code.claude.com/docs/llms.txt with
 *   Cache-Control: no-cache plus a unique cache-buster;
 * - response byte and text-MIME limits are enforced;
 * - HTTPS, exact host (code.claude.com), allowed paths
 *   (/docs/en/ Markdown paths for pages), redirects and the final URL are validated;
 * - fetch/parse failure fails without stale fallback;
 * - no index/page cache across calls, but duplicate canonical requests
 *   within one call are coalesced into a single fetch.
 *
 * Automated tests make no public-network calls: fetch is injected.
 */

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { AppError, ErrorType } from '../../../src/types/error.js';
import {
  fetchLiveIndex,
  fetchClaudeCodeDocPage,
  INDEX_URL,
  CC_DOCS_HOST,
} from '../../../src/tools/cc-docs/live-index.js';

const FIXTURE = readFileSync(
  path.join(__dirname, '../../fixtures/cc-docs-index-llms-20261019.txt'),
  'utf8',
);

/** Minimal Response double satisfying the fields the module reads. */
function makeResponse(init: {
  status?: number;
  contentType?: string;
  contentLength?: string | null;
  body?: string;
  url?: string;
  redirected?: boolean;
}): Response {
  const {
    status = 200,
    contentType = 'text/plain; charset=utf-8',
    contentLength = null,
    body = FIXTURE,
    url = 'https://code.claude.com/docs/llms.txt',
    redirected = false,
  } = init;
  const headers = new Headers({ 'Content-Type': contentType });
  if (contentLength !== null) {
    headers.set('Content-Length', contentLength);
  }
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: 'OK',
    headers,
    url,
    redirected,
    text: () => Promise.resolve(body),
  } as unknown as Response;
}

describe('TRDD-WXJTXCAY increment 1 — live-index fetch safety', () => {
  let fetchMock: jest.Mock;

  beforeEach(() => {
    fetchMock = jest.fn();
  });

  describe('request shape', () => {
    it('fetches the exact llms.txt index URL with Cache-Control no-cache and a unique cache-buster', async () => {
      fetchMock.mockResolvedValueOnce(makeResponse({}));
      await fetchLiveIndex({ fetchImpl: fetchMock as unknown as typeof fetch });
      expect(fetchMock).toHaveBeenCalledTimes(1);
      const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
      expect(url.startsWith(`${INDEX_URL}?`)).toBe(true);
      const parsed = new URL(url);
      expect(parsed.origin + parsed.pathname).toBe(INDEX_URL);
      // Cache-buster: a unique query parameter is present.
      expect([...parsed.searchParams.keys()].length).toBeGreaterThan(0);
      const headers = new Headers(init.headers);
      expect(headers.get('Cache-Control')).toBe('no-cache');
    });

    it('uses a different cache-buster on each call (no cross-call reuse)', async () => {
      fetchMock.mockResolvedValue(makeResponse({}));
      await fetchLiveIndex({ fetchImpl: fetchMock as unknown as typeof fetch });
      await fetchLiveIndex({ fetchImpl: fetchMock as unknown as typeof fetch });
      expect(fetchMock).toHaveBeenCalledTimes(2);
      const [url1] = fetchMock.mock.calls[0] as [string];
      const [url2] = fetchMock.mock.calls[1] as [string];
      expect(url1).not.toBe(url2);
    });
  });

  describe('URL validation', () => {
    it('rejects a non-HTTPS URL', async () => {
      await expect(
        fetchClaudeCodeDocPage('http://code.claude.com/docs/en/overview.md', { fetchImpl: fetchMock as unknown as typeof fetch }),
      ).rejects.toBeInstanceOf(AppError);
    });

    it('rejects a non-Claude-Code host', async () => {
      await expect(
        fetchClaudeCodeDocPage('https://docs.anthropic.com/en/api/overview.md', { fetchImpl: fetchMock as unknown as typeof fetch }),
      ).rejects.toBeInstanceOf(AppError);
    });

    it('rejects a URL outside /docs/en/', async () => {
      await expect(
        fetchClaudeCodeDocPage('https://code.claude.com/docs/ja/overview.md', { fetchImpl: fetchMock as unknown as typeof fetch }),
      ).rejects.toBeInstanceOf(AppError);
    });

    it('rejects a non-Markdown path', async () => {
      await expect(
        fetchClaudeCodeDocPage('https://code.claude.com/docs/en/overview.html', { fetchImpl: fetchMock as unknown as typeof fetch }),
      ).rejects.toBeInstanceOf(AppError);
    });

    it('accepts nested /docs/en/**/*.md paths', async () => {
      fetchMock.mockResolvedValueOnce(makeResponse({
        url: 'https://code.claude.com/docs/en/guides/deep/page.md',
        body: '# Page\n\nContent',
      }));
      const page = await fetchClaudeCodeDocPage('https://code.claude.com/docs/en/guides/deep/page.md', { fetchImpl: fetchMock as unknown as typeof fetch });
      expect(page.text).toContain('Content');
    });

    it('canonicalizes by stripping query and fragment before validation', async () => {
      fetchMock.mockResolvedValueOnce(makeResponse({
        url: 'https://code.claude.com/docs/en/overview.md',
        body: '# Overview\n\nBody',
      }));
      const page = await fetchClaudeCodeDocPage('https://code.claude.com/docs/en/overview.md?ref=menu#intro', { fetchImpl: fetchMock as unknown as typeof fetch });
      expect(page.url).toBe('https://code.claude.com/docs/en/overview.md');
    });
  });

  describe('redirects and final URL', () => {
    it('follows a same-host redirect and validates the final URL', async () => {
      fetchMock
        .mockResolvedValueOnce(makeResponse({
          status: 302,
          url: 'https://code.claude.com/docs/en/renamed.md',
          redirected: true,
        }))
        .mockResolvedValueOnce(makeResponse({
          url: 'https://code.claude.com/docs/en/renamed.md',
          body: '# Renamed\n\nContent',
        }));
      const page = await fetchClaudeCodeDocPage('https://code.claude.com/docs/en/renamed.md', { fetchImpl: fetchMock as unknown as typeof fetch });
      expect(page.url).toBe('https://code.claude.com/docs/en/renamed.md');
      expect(page.text).toContain('Content');
    });

    it('rejects a redirect that escapes the allowlist', async () => {
      fetchMock
        .mockResolvedValueOnce(makeResponse({
          status: 302,
          url: 'https://evil.example.com/docs/en/overview.md',
          redirected: true,
        }))
        .mockResolvedValueOnce(makeResponse({
          url: 'https://evil.example.com/docs/en/overview.md',
          body: 'malicious',
        }));
      await expect(
        fetchClaudeCodeDocPage('https://code.claude.com/docs/en/overview.md', { fetchImpl: fetchMock as unknown as typeof fetch }),
      ).rejects.toBeInstanceOf(AppError);
      // Only the initial fetch may have happened; the disallowed destination is never fetched.
      expect(fetchMock.mock.calls.length).toBeLessThanOrEqual(1);
    });
  });

  describe('MIME and byte limits', () => {
    it('rejects a non-text response MIME type', async () => {
      fetchMock.mockResolvedValueOnce(makeResponse({ contentType: 'application/octet-stream' }));
      await expect(
        fetchLiveIndex({ fetchImpl: fetchMock as unknown as typeof fetch }),
      ).rejects.toBeInstanceOf(AppError);
    });

    it('rejects a response exceeding the byte limit declared by Content-Length', async () => {
      fetchMock.mockResolvedValueOnce(makeResponse({ contentLength: String(64 * 1024 * 1024) }));
      await expect(
        fetchLiveIndex({ fetchImpl: fetchMock as unknown as typeof fetch }),
      ).rejects.toBeInstanceOf(AppError);
    });

    it('rejects a body that exceeds the byte limit even without Content-Length', async () => {
      const oversized = 'a'.repeat(64 * 1024 * 1024);
      fetchMock.mockResolvedValueOnce(makeResponse({ body: oversized }));
      await expect(
        fetchLiveIndex({ fetchImpl: fetchMock as unknown as typeof fetch }),
      ).rejects.toBeInstanceOf(AppError);
    });
  });

  describe('failure semantics (no stale fallback)', () => {
    it('propagates a fetch failure as an AppError with no fallback data', async () => {
      fetchMock.mockRejectedValueOnce(new TypeError('fetch failed'));
      await expect(
        fetchLiveIndex({ fetchImpl: fetchMock as unknown as typeof fetch }),
      ).rejects.toMatchObject({ type: ErrorType.NETWORK_ERROR });
    });

    it('propagates a parse failure (empty index body) without fallback', async () => {
      fetchMock.mockResolvedValueOnce(makeResponse({ body: '' }));
      await expect(
        fetchLiveIndex({ fetchImpl: fetchMock as unknown as typeof fetch }),
      ).rejects.toBeInstanceOf(AppError);
    });

    it('propagates a non-2xx status without fallback', async () => {
      fetchMock.mockResolvedValueOnce(makeResponse({ status: 503 }));
      await expect(
        fetchLiveIndex({ fetchImpl: fetchMock as unknown as typeof fetch }),
      ).rejects.toBeInstanceOf(AppError);
    });
  });

  describe('no cross-call cache, coalescing within one call', () => {
    it('re-fetches the index on every call (no cache across calls)', async () => {
      fetchMock.mockResolvedValue(makeResponse({}));
      await fetchLiveIndex({ fetchImpl: fetchMock as unknown as typeof fetch });
      await fetchLiveIndex({ fetchImpl: fetchMock as unknown as typeof fetch });
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it('coalesces duplicate concurrent requests for the same canonical URL within one call', async () => {
      let resolveFirst: ((r: Response) => void) | undefined;
      fetchMock.mockImplementationOnce(() => new Promise<Response>(resolve => {
        resolveFirst = resolve;
      }));
      fetchMock.mockResolvedValueOnce(makeResponse({}));
      const first = fetchClaudeCodeDocPage('https://code.claude.com/docs/en/overview.md', { fetchImpl: fetchMock as unknown as typeof fetch });
      const second = fetchClaudeCodeDocPage('https://code.claude.com/docs/en/overview.md', { fetchImpl: fetchMock as unknown as typeof fetch });
      // Release the first (pending) request; the second must reuse it, not fetch again.
      resolveFirst?.(makeResponse({
        url: 'https://code.claude.com/docs/en/overview.md',
        body: '# Overview\n\nBody',
      }));
      const [a, b] = await Promise.all([first, second]);
      expect(a.text).toBe(b.text);
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('does not coalesce different canonical URLs', async () => {
      fetchMock.mockResolvedValue(makeResponse({
        url: 'https://code.claude.com/docs/en/x.md',
        body: '# X\n\nBody',
      }));
      await Promise.all([
        fetchClaudeCodeDocPage('https://code.claude.com/docs/en/overview.md', { fetchImpl: fetchMock as unknown as typeof fetch }),
        fetchClaudeCodeDocPage('https://code.claude.com/docs/en/quickstart.md', { fetchImpl: fetchMock as unknown as typeof fetch }),
      ]);
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });
  });

  describe('index parsing skeleton', () => {
    it('parses fixture entries, deduplicates by canonical URL preserving first order', async () => {
      fetchMock.mockResolvedValueOnce(makeResponse({}));
      const index = await fetchLiveIndex({ fetchImpl: fetchMock as unknown as typeof fetch });
      const urls = index.pages.map(p => p.url);
      expect(urls).toEqual([
        'https://code.claude.com/docs/en/overview.md',
        'https://code.claude.com/docs/en/quickstart.md',
        'https://code.claude.com/docs/en/setup.md',
        'https://code.claude.com/docs/en/common-workflows.md',
        'https://code.claude.com/docs/en/cli-reference.md',
        'https://code.claude.com/docs/en/resources.md',
      ]);
    });

    it('excludes the active What’s New H2 subtree but keeps Resources searchable', async () => {
      fetchMock.mockResolvedValueOnce(makeResponse({}));
      const index = await fetchLiveIndex({ fetchImpl: fetchMock as unknown as typeof fetch });
      const urls = index.pages.map(p => p.url);
      expect(urls).not.toContain('https://code.claude.com/docs/en/release-notes.md');
      expect(urls).toContain('https://code.claude.com/docs/en/resources.md');
    });

    it('rejects non-English and non-corpus URLs from the index', async () => {
      fetchMock.mockResolvedValueOnce(makeResponse({}));
      const index = await fetchLiveIndex({ fetchImpl: fetchMock as unknown as typeof fetch });
      const urls = index.pages.map(p => p.url);
      expect(urls).not.toContain('https://code.claude.com/docs/ja/overview.md');
      expect(urls).not.toContain('https://docs.anthropic.com/en/api/overview.md');
    });

    it('excludes /docs/en/whats-new/** pages from candidates', async () => {
      fetchMock.mockResolvedValueOnce(makeResponse({}));
      const index = await fetchLiveIndex({ fetchImpl: fetchMock as unknown as typeof fetch });
      const urls = index.pages.map(p => p.url);
      expect(urls).not.toContain('https://code.claude.com/docs/en/whats-new/changelog.md');
    });

    it('carries the deepest primary topic for each page', async () => {
      fetchMock.mockResolvedValueOnce(makeResponse({}));
      const index = await fetchLiveIndex({ fetchImpl: fetchMock as unknown as typeof fetch });
      const cli = index.pages.find(p => p.url.endsWith('cli-reference.md'));
      expect(cli?.topic).toBe('Getting started/CLI reference');
    });
  });

  describe('fetch-safety error typing', () => {
    it('rejects with AppError carrying actionable type for bad status on page fetch', async () => {
      fetchMock.mockResolvedValueOnce(makeResponse({ status: 404 }));
      const err = await fetchClaudeCodeDocPage('https://code.claude.com/docs/en/missing.md', { fetchImpl: fetchMock as unknown as typeof fetch }).catch(e => e);
      expect(err).toBeInstanceOf(AppError);
      expect(err.type).toBe(ErrorType.NOT_FOUND);
    });
  });

  it('exports the expected constants', () => {
    expect(INDEX_URL).toBe('https://code.claude.com/docs/llms.txt');
    expect(CC_DOCS_HOST).toBe('code.claude.com');
  });

  describe('page fetch safety details', () => {
    it('sends Cache-Control no-cache and a cache-buster on page fetches too', async () => {
      fetchMock.mockResolvedValueOnce(makeResponse({
        url: 'https://code.claude.com/docs/en/overview.md',
        body: '# Overview\n\nBody',
      }));
      await fetchClaudeCodeDocPage('https://code.claude.com/docs/en/overview.md', { fetchImpl: fetchMock as unknown as typeof fetch });
      const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
      expect(url.startsWith('https://code.claude.com/docs/en/overview.md?')).toBe(true);
      const headers = new Headers(init.headers);
      expect(headers.get('Cache-Control')).toBe('no-cache');
    });

    it('rejects a page response with non-text MIME', async () => {
      fetchMock.mockResolvedValueOnce(makeResponse({
        contentType: 'application/pdf',
      }));
      await expect(
        fetchClaudeCodeDocPage('https://code.claude.com/docs/en/overview.md', { fetchImpl: fetchMock as unknown as typeof fetch }),
      ).rejects.toBeInstanceOf(AppError);
    });
  });
});
