/**
 * TRDD-WXJTXCAY increment 6 — direct read (readClaudeCodeDoc).
 *
 * Contract under test: re-fetch the live index, require current-index
 * membership BEFORE fetching the page, strip the page text, accept only an
 * exact sectionId, return a whole page or one whole unit (a whole page above
 * the response limit is cut after its last leading whole unit that fits, with
 * a trailer, TRDD-6HV5WTBP), and fail the whole
 * call at one deadline. The only seam is a Response-level fetchImpl routed by
 * URL; nothing is mocked above it.
 */

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { AppError, ErrorType } from '../../../src/types/error.js';
import { readClaudeCodeDoc } from '../../../src/tools/cc-docs/cc-docs-direct-read.js';
import { resolvePageSections } from '../../../src/tools/cc-docs/page-sections.js';
import { CC_DOCS_RESPONSE_CHAR_LIMIT } from '../../../src/utils/constants.js';

const INDEX_FIXTURE = readFileSync(
  path.join(__dirname, '../../fixtures/cc-docs-index-llms-20261019.txt'),
  'utf8',
);
const HOOKS_PAGE = readFileSync(path.join(__dirname, '../../fixtures/cc-docs-page-hooks-sample.md'), 'utf8');
const BASE = 'https://code.claude.com/docs/en/';
const INDEX_URL = 'https://code.claude.com/docs/llms.txt';

const MEMBER_PAGES = ['hooks', 'unicode', 'anchor', 'other', 'empty', 'moved', 'blankintro', 'agent-sdk/typescript', 'big', 'bigone', 'bigsolo', 'bigmany'];
const INDEX_TEXT =
  INDEX_FIXTURE +
  '\n## Direct read test pages\n\n' +
  MEMBER_PAGES.map(name => `- [${name}](${BASE}${name}.md): test page`).join('\n') +
  '\n';

const BLOCKQUOTE = [
  '> ## Documentation Index',
  '> Fetch the complete documentation index at: https://code.claude.com/docs/llms.txt',
  '> Use this file to discover all available pages before exploring further.',
].join('\n');

const PAGE_BODIES: Record<string, string> = {
  hooks: HOOKS_PAGE,
  unicode: '# U\n\n## Intro é 😀\n\nCafé 😀 lead.\n\n## Target\n\nTarget body.\n',
  anchor: '# A\n\n<a id="foo"></a>\n\n## Foo\n\nFoo body.\n',
  other: '# Other\n\n## Alpha\n\nAlpha body.\n',
  empty: BLOCKQUOTE,
  // Whitespace-only text before the first section: no intro unit, so the bare page slug names no section.
  blankintro: '\n  \n\n## First\n\nFirst body.\n',
  // makeFetch keys a nested page by its last path segment.
  typescript: '\n\n## Setup\n\nSetup body.\n',
  // Not in the index, but its fetch WOULD succeed.
  notmember: '# Not member\n\n## Secret\n\nShould never be fetched.\n',
  // TRDD-6HV5WTBP: about 90,000 characters in 30 sections of about 3,000 each: over the response limit, no unit over it.
  big: '# Big\n\nIntro.\n\n' + Array.from({ length: 30 }, (_, i) => `## Section ${i}\n\n${'x'.repeat(2990)}\n\n`).join(''),
  // TRDD-6HV5WTBP: an intro of 60,000 characters (over the limit on its own), then one small section.
  bigone: '# Big one\n\n' + 'y'.repeat(60000) + '\n\n## After\n\nAfter body.\n',
  // TRDD-6HV5WTBP: no heading at all, so the intro is the only unit, and it is over the limit.
  bigsolo: '# Big solo\n\n' + 'z'.repeat(60000) + '\n',
  // TRDD-6HV5WTBP: about 100,000 characters in 120 sections of about 830 each: about 60 sections are left after the cut.
  bigmany: '# Big many\n\nIntro.\n\n' + Array.from({ length: 120 }, (_, i) => `## Part ${i}\n\n${'w'.repeat(810)}\n\n`).join(''),
};

function makeResponse(url: string, body: string): Response {
  return {
    ok: true,
    status: 200,
    statusText: 'OK',
    headers: new Headers({ 'Content-Type': 'text/plain; charset=utf-8' }),
    url,
    redirected: false,
    text: () => Promise.resolve(body),
  } as unknown as Response;
}

/** A Response-level fetch routed by URL; records every requested URL and init. */
function makeFetch(): { fetchImpl: typeof fetch; calls: Array<{ url: string; init: RequestInit }> } {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const fetchImpl = ((input: string, init: RequestInit = {}) => {
    const url = String(input);
    calls.push({ url, init });
    if (url.startsWith(INDEX_URL)) {
      return Promise.resolve(makeResponse(url, INDEX_TEXT));
    }
    const name = new URL(url).pathname.replace(/^.*\/(.*)\.md$/, '$1');
    if (name === 'moved') {
      return Promise.resolve(new Response('', { status: 307, headers: { Location: 'https://claude.com/docs/claude-tag' } }));
    }
    const body = PAGE_BODIES[name];
    if (body === undefined) {
      return Promise.resolve({ ...makeResponse(url, ''), ok: false, status: 404 } as unknown as Response);
    }
    return Promise.resolve(makeResponse(url, body));
  }) as unknown as typeof fetch;
  return { fetchImpl, calls };
}

async function failure(promise: Promise<unknown>): Promise<AppError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof AppError) {
      return error;
    }
    throw error;
  }
  throw new Error('expected the call to fail');
}

describe('TRDD-WXJTXCAY increment 6 — direct read', () => {
  it('[NEW] test 1: the whole page is returned stripped of the injected blockquote and widget source', async () => {
    const { fetchImpl } = makeFetch();
    const text = await readClaudeCodeDoc(`${BASE}hooks.md`, undefined, { fetchImpl });
    expect(text).not.toContain('Documentation Index');
    expect(text).not.toContain('HookWidget');
    expect(text).toContain('# Hooks sample');
    expect(text).toContain('Setup body two.');
  });

  it('[NEW] test 2: a page outside the current index is NOT_FOUND and its page URL is never requested', async () => {
    const { fetchImpl, calls } = makeFetch();
    const error = await failure(readClaudeCodeDoc(`${BASE}notmember.md`, undefined, { fetchImpl }));
    expect(error.type).toBe(ErrorType.NOT_FOUND);
    expect(error.message).toContain('not in the current Claude Code docs index');
    expect(calls.some(c => c.url.includes('notmember'))).toBe(false);
    expect(calls.some(c => c.url.startsWith(INDEX_URL))).toBe(true);
  });

  it('[NEW] test 3: a non-allowlisted URL is INVALID_INPUT', async () => {
    const { fetchImpl, calls } = makeFetch();
    const error = await failure(
      readClaudeCodeDoc('https://developer.apple.com/documentation/uikit.md', undefined, { fetchImpl }),
    );
    expect(error.type).toBe(ErrorType.INVALID_INPUT);
    expect(calls).toHaveLength(0);
  });

  it('[NEW] test 4: an exact id returns exactly its unit', async () => {
    const { fetchImpl } = makeFetch();
    const text = await readClaudeCodeDoc(`${BASE}hooks.md`, 'hooks--reference', { fetchImpl });
    expect(text).toBe('## Reference\n\nReference lead text.\n\n');
  });

  it('[NEW] test 5: duplicate headings with distinct bodies resolve by ordinal', async () => {
    const { fetchImpl } = makeFetch();
    const first = await readClaudeCodeDoc(`${BASE}hooks.md`, 'hooks--overview--setup', { fetchImpl });
    const second = await readClaudeCodeDoc(`${BASE}hooks.md`, 'hooks--overview--setup~2', { fetchImpl });
    expect(first).toBe('### Setup\n\nSetup body one.\n\n');
    expect(second).toBe('### Setup\n\nSetup body two.\n\n');
  });

  it.each([['HOOKS--OVERVIEW'], ['hooks--overview '], ['Hooks--overview']])(
    '[NEW] test 6: the near-miss id %j is NOT_FOUND',
    async id => {
      const { fetchImpl } = makeFetch();
      const error = await failure(readClaudeCodeDoc(`${BASE}hooks.md`, id, { fetchImpl }));
      expect(error.type).toBe(ErrorType.NOT_FOUND);
    },
  );

  it('[NEW] test 7: an H2 with H3 children returns the lead only', async () => {
    const { fetchImpl } = makeFetch();
    const text = await readClaudeCodeDoc(`${BASE}hooks.md`, 'hooks--overview', { fetchImpl });
    expect(text).toBe('## Overview\n\nOverview lead text.\n\n');
    expect(text).not.toContain('Setup body');
  });

  it('[NEW] test 8: an H2 with an empty lead has no id of its own, but its child id resolves', async () => {
    const { fetchImpl } = makeFetch();
    const error = await failure(readClaudeCodeDoc(`${BASE}hooks.md`, 'hooks--empty-lead', { fetchImpl }));
    expect(error.type).toBe(ErrorType.NOT_FOUND);
    const child = await readClaudeCodeDoc(`${BASE}hooks.md`, 'hooks--empty-lead--child', { fetchImpl });
    expect(child).toBe('### Child\n\nChild body.\n');
  });

  it('[NEW] test 9: a range that starts at an anchor line returns text beginning with the anchor', async () => {
    const { fetchImpl } = makeFetch();
    const text = await readClaudeCodeDoc(`${BASE}anchor.md`, 'anchor--foo', { fetchImpl });
    expect(text.startsWith('<a id=')).toBe(true);
    expect(text).toContain('Foo body.');
  });

  it('[NEW] test 10: non-ASCII text before the target does not shift the slice', async () => {
    const { fetchImpl } = makeFetch();
    const text = await readClaudeCodeDoc(`${BASE}unicode.md`, 'unicode--target', { fetchImpl });
    // Prove the premise: multi-unit UTF-16 characters (é is 1 unit, 😀 is 2) sit BEFORE the target,
    // so a byte-offset slice would land in the wrong place and fail the equality below.
    // Premise on the STRIPPED text the slice actually uses, not the raw fixture.
    const stripped = resolvePageSections(`${BASE}unicode.md`, PAGE_BODIES.unicode).text;
    const before = stripped.slice(0, stripped.indexOf('## Target'));
    expect(before).toContain('é');
    expect(before).toContain('😀');
    expect(text).toBe('## Target\n\nTarget body.\n');
  });

  it('[NEW] test 11: a valid-format id from another page is NOT_FOUND on this page', async () => {
    const { fetchImpl } = makeFetch();
    const alpha = await readClaudeCodeDoc(`${BASE}other.md`, 'other--alpha', { fetchImpl });
    expect(alpha).toContain('Alpha body.');
    const error = await failure(readClaudeCodeDoc(`${BASE}hooks.md`, 'other--alpha', { fetchImpl }));
    expect(error.type).toBe(ErrorType.NOT_FOUND);
  });

  it('[NEW] test 12: every call re-fetches the index with no-cache and a fresh cache-buster', async () => {
    const { fetchImpl, calls } = makeFetch();
    await readClaudeCodeDoc(`${BASE}hooks.md`, undefined, { fetchImpl });
    await readClaudeCodeDoc(`${BASE}hooks.md`, undefined, { fetchImpl });
    const indexCalls = calls.filter(c => c.url.startsWith(INDEX_URL));
    expect(indexCalls).toHaveLength(2);
    for (const call of indexCalls) {
      expect(new Headers(call.init.headers).get('Cache-Control')).toBe('no-cache');
      expect(new URL(call.url).searchParams.get('cb')).toBeTruthy();
    }
    expect(indexCalls[0].url).not.toBe(indexCalls[1].url);
  });

  it('[NEW] test 13: past the deadline the call is TIMEOUT, not NOT_FOUND, and the in-flight requests are aborted', async () => {
    // Both the index and the page request hang until aborted, and every signal is recorded:
    // the deadline must abort the shared signal, not merely reject the outer promise.
    const signals: AbortSignal[] = [];
    const fetchImpl = ((_input: string, init: RequestInit = {}) => {
      const signal = init.signal as AbortSignal;
      signals.push(signal);
      return new Promise<Response>((_, reject) => {
        signal.addEventListener('abort', () => reject(new Error('aborted')));
      });
    }) as unknown as typeof fetch;
    const error = await failure(readClaudeCodeDoc(`${BASE}hooks.md`, 'hooks--reference', { fetchImpl, deadlineMs: 50 }));
    expect(error.type).toBe(ErrorType.TIMEOUT);
    expect(error.message).toContain(`${BASE}hooks.md`);
    // Exactly one signal: the index fetch hangs, so the page must never be requested (order: index, membership, page).
    expect(signals).toHaveLength(1);
    for (const signal of signals) {
      expect(signal.aborted).toBe(true);
    }
  });

  it('[NEW] test 13b: a hanging page fetch (index answered) is TIMEOUT and its signal is aborted', async () => {
    const { fetchImpl: routed } = makeFetch();
    const pageSignals: AbortSignal[] = [];
    const fetchImpl = ((input: string, init: RequestInit = {}) => {
      if (String(input).startsWith(INDEX_URL)) {
        return routed(input, init);
      }
      const signal = init.signal as AbortSignal;
      pageSignals.push(signal);
      return new Promise<Response>((_, reject) => {
        signal.addEventListener('abort', () => reject(new Error('aborted')));
      });
    }) as unknown as typeof fetch;
    const error = await failure(readClaudeCodeDoc(`${BASE}hooks.md`, 'hooks--reference', { fetchImpl, deadlineMs: 50 }));
    expect(error.type).toBe(ErrorType.TIMEOUT);
    expect(pageSignals).toHaveLength(1);
    expect(pageSignals[0].aborted).toBe(true);
  });

  it('[NEW] test 14: a page whose stripped text is empty is PARSE_ERROR', async () => {
    const { fetchImpl } = makeFetch();
    const error = await failure(readClaudeCodeDoc(`${BASE}empty.md`, undefined, { fetchImpl }));
    expect(error.type).toBe(ErrorType.PARSE_ERROR);
  });

  it('[NEW] test 15: the bare page-slug id reads the page intro (work order section 7)', async () => {
    const { fetchImpl } = makeFetch();
    const text = await readClaudeCodeDoc(`${BASE}hooks.md`, 'hooks', { fetchImpl });
    expect(text.startsWith('# Hooks sample')).toBe(true);
    expect(text).toContain('Intro paragraph before the first H2.');
    expect(text).not.toContain('## Overview');
  });

  it.each([
    ['a top-level page', 'blankintro', 'blankintro'],
    ['a nested page', 'agent-sdk/typescript', 'agent-sdk/typescript'],
  ])('bare-slug-blank-intro: %s with a whitespace-only intro answers NOT_FOUND for its bare slug, with the explaining suggestion', async (_label, page, slug) => {
    const { fetchImpl } = makeFetch();
    const error = await failure(readClaudeCodeDoc(`${BASE}${page}.md`, slug, { fetchImpl }));
    expect(error.type).toBe(ErrorType.NOT_FOUND);
    expect(error.suggestions).toContain(
      'This page has no text before its first section, so its bare page slug names no section; read a section by its sectionId, or omit sectionId to read the whole page.',
    );
  });

  it('direct-read-offhost-redirect-still-fails: a member page that redirects off the docs host fails the read (only the search tolerates it)', async () => {
    const { fetchImpl, calls } = makeFetch();
    const error = await failure(readClaudeCodeDoc(`${BASE}moved.md`, undefined, { fetchImpl }));
    expect(error.type).toBe(ErrorType.INVALID_INPUT);
    expect(error.message).toContain('must be on code.claude.com, got claude.com');
    // The target is never requested.
    expect(calls.some(c => c.url.startsWith('https://claude.com/'))).toBe(false);
  });
});

describe('TRDD-6HV5WTBP — a whole-page read is capped at CC_DOCS_RESPONSE_CHAR_LIMIT on a unit boundary', () => {
  it('a page under the limit is returned byte-identical to its stripped text', async () => {
    const { fetchImpl } = makeFetch();
    const text = await readClaudeCodeDoc(`${BASE}hooks.md`, undefined, { fetchImpl });
    const stripped = resolvePageSections(`${BASE}hooks.md`, HOOKS_PAGE).text;
    expect(stripped.length).toBeLessThanOrEqual(CC_DOCS_RESPONSE_CHAR_LIMIT);
    expect(text).toBe(stripped);
  });

  it('a page over the limit returns the leading whole units that fit, then lists the rest and the command for the next one', async () => {
    const { fetchImpl } = makeFetch();
    const out = await readClaudeCodeDoc(`${BASE}big.md`, undefined, { fetchImpl });
    const { text, units, ids } = resolvePageSections(`${BASE}big.md`, PAGE_BODIES.big);
    // Premise: the page is over the limit and no single unit is.
    expect(text.length).toBeGreaterThan(CC_DOCS_RESPONSE_CHAR_LIMIT);
    expect(units.every(u => u.byteRange.end - u.byteRange.start <= CC_DOCS_RESPONSE_CHAR_LIMIT)).toBe(true);
    const kept = units.filter(u => u.byteRange.end <= CC_DOCS_RESPONSE_CHAR_LIMIT).length;
    expect(kept).toBeGreaterThan(0);
    expect(kept).toBeLessThan(units.length);
    const body = text.slice(0, units[kept - 1].byteRange.end);
    expect(out.startsWith(body)).toBe(true);
    expect(body.length).toBeLessThanOrEqual(CC_DOCS_RESPONSE_CHAR_LIMIT);
    // The body ends at a unit boundary: the next unit is not in it.
    expect(text.startsWith(body + text.slice(units[kept].byteRange.start, units[kept].byteRange.end))).toBe(true);
    const trailer = out.slice(body.length);
    expect(trailer.length).toBeLessThan(2000);
    expect(trailer).not.toContain('x'.repeat(10));
    for (const id of ids.slice(kept)) {
      expect(trailer).toContain(`- ${id}\n`);
    }
    for (const id of ids.slice(0, kept)) {
      expect(trailer).not.toContain(`- ${id}\n`);
    }
    expect(trailer).toContain(`docs-librarian get_claude_code_doc_content --url ${BASE}big.md --sectionId ${ids[kept]}`);
  });

  it('a first unit alone over the limit is returned whole with a one-line note, never empty, and the rest is listed', async () => {
    const { fetchImpl } = makeFetch();
    const out = await readClaudeCodeDoc(`${BASE}bigone.md`, undefined, { fetchImpl });
    const { text, units, ids } = resolvePageSections(`${BASE}bigone.md`, PAGE_BODIES.bigone);
    expect(units[0].byteRange.end).toBeGreaterThan(CC_DOCS_RESPONSE_CHAR_LIMIT);
    expect(out.startsWith(text.slice(0, units[0].byteRange.end))).toBe(true);
    expect(out).toContain(`Note: the first section (${ids[0]}) alone is`);
    expect(out).toContain(`- ${ids[1]}\n`);
    expect(out).toContain(`docs-librarian get_claude_code_doc_content --url ${BASE}bigone.md --sectionId ${ids[1]}`);
    expect(out).not.toContain('After body.');
  });

  it('a page that is one single unit over the limit is returned whole with the note and no list', async () => {
    const { fetchImpl } = makeFetch();
    const out = await readClaudeCodeDoc(`${BASE}bigsolo.md`, undefined, { fetchImpl });
    const { text, units, ids } = resolvePageSections(`${BASE}bigsolo.md`, PAGE_BODIES.bigsolo);
    expect(units).toHaveLength(1);
    expect(text.length).toBeGreaterThan(CC_DOCS_RESPONSE_CHAR_LIMIT);
    expect(out.startsWith(text)).toBe(true);
    expect(out.slice(text.length)).toBe(`\nNote: the first section (${ids[0]}) alone is ${units[0].byteRange.end} characters, above the ${CC_DOCS_RESPONSE_CHAR_LIMIT}-character response limit; it is returned whole, never cut.\n`);
  });

  it('a page with many remaining sections lists only the first 40 remaining ids, then how many more and where to get them', async () => {
    const { fetchImpl } = makeFetch();
    const out = await readClaudeCodeDoc(`${BASE}bigmany.md`, undefined, { fetchImpl });
    const { text, units, ids } = resolvePageSections(`${BASE}bigmany.md`, PAGE_BODIES.bigmany);
    const kept = units.filter(u => u.byteRange.end <= CC_DOCS_RESPONSE_CHAR_LIMIT).length;
    const remaining = ids.slice(kept);
    // Premise: more than 40 sections are left after the cut.
    expect(remaining.length).toBeGreaterThan(40);
    const body = text.slice(0, units[kept - 1].byteRange.end);
    expect(out.startsWith(body)).toBe(true);
    const trailer = out.slice(body.length);
    expect(trailer.length).toBeLessThan(4000);
    for (const id of remaining.slice(0, 40)) {
      expect(trailer).toContain(`- ${id}\n`);
    }
    for (const id of remaining.slice(40)) {
      expect(trailer).not.toContain(`- ${id}\n`);
    }
    expect(trailer).toContain(`- ... and ${remaining.length - 40} more; search_claude_code_docs returns their sectionIds.\n`);
    expect(trailer).toContain(`docs-librarian get_claude_code_doc_content --url ${BASE}bigmany.md --sectionId ${remaining[0]}`);
  });
});
