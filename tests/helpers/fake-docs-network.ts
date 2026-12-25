/**
 * The fake network of the Claude Code docs search tests (TRDD-6DKGHQ5J): one fetch that answers the index, llms-full.txt, the pages
 * and the Jev System One endpoint, and records every call with its stage.
 *
 * WHY shared: tool-registration.test.ts used to hold a reduced copy of this, so a change of a request shape had to be made twice.
 */

import { CC_DOCS_FULL_URL } from '../../src/utils/constants.js';

export const BASE = 'https://code.claude.com/docs/en/';
const INDEX_URL = 'https://code.claude.com/docs/llms.txt';
const JEV_URL = 'https://openrouter.ai/api/v1/systemone';
export const LAST_MODIFIED = 'Sat, 28 Nov 2026 10:00:00 GMT';

export const BLOCKQUOTE = [
  '> ## Documentation Index',
  '> Fetch the complete documentation index at: https://code.claude.com/docs/llms.txt',
  '> Use this file to discover all available pages before exploring further.',
].join('\n');

export type Stage = 'index' | 'full' | 'page' | 'pageJev' | 'sectionJev';

interface Call {
  url: string;
  init: RequestInit;
  stage: Stage;
  /** The evidence of every row of a Jev request. */
  evidence: string[];
}

interface WorldConfig {
  slugs: string[];
  /** Raw page text by slug (a leading documentation-index blockquote is allowed); a slug without a text has no llms-full.txt entry and answers 404 as a page. */
  pages?: Record<string, string>;
  /** Page-pass score by slug (default 0.1). */
  pageScore?: Record<string, number>;
  /** Section-pass score of a window by its evidence (default: 0.9 when it contains HIT, else 0.1). */
  sectionScore?: (evidence: string) => number;
  /** The status llms-full.txt answers with (default 200). */
  fullStatus?: number;
  /** The stage that never answers; 'abortable' rejects with the signal's reason when aborted, like a real fetch. */
  hang?: { stage: Stage; abortable?: boolean };
  /** The stage that answers normally, but only after this many ms. */
  late?: { stage: Stage; ms: number };
}

const titleOf = (slug: string): string => `Title ${slug}`;

function indexText(slugs: string[]): string {
  return [
    '# Claude Code documentation',
    '',
    '> Test index.',
    '',
    '## Test pages',
    '',
    ...slugs.map(slug => `- [${titleOf(slug)}](${BASE}${slug}.md): Summary of ${slug}`),
    '',
  ].join('\n');
}

function makeResponse(url: string, body: string, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: status === 200 ? 'OK' : String(status),
    headers: new Headers({ 'Content-Type': 'text/plain; charset=utf-8' }),
    url,
    redirected: false,
    text: () => Promise.resolve(body),
  } as unknown as Response;
}

/** The llms-full.txt text of the pages: `# Title`, a Source line, then the page text without its title line (and without the injected blockquote). */
function fullText(slugs: string[], pages: Record<string, string>): string {
  return slugs
    .filter(slug => pages[slug] !== undefined)
    .map(slug => {
      const body = pages[slug].replace(`${BLOCKQUOTE}\n\n`, '');
      return `# ${titleOf(slug)}\nSource: ${BASE}${slug}\n${body.split('\n').slice(1).join('\n')}\n`;
    })
    .join('\n');
}

export function makeWorld(config: WorldConfig): {
  fetchImpl: typeof fetch;
  calls: Call[];
  stageCalls: (stage: Stage) => Call[];
} {
  const calls: Call[] = [];
  const delayed = new WeakSet<RequestInit>();
  const pages = config.pages ?? {};
  const sectionScore = config.sectionScore ?? ((evidence: string): number => (evidence.includes('HIT') ? 0.9 : 0.1));
  const full = fullText(config.slugs, pages);
  const fetchImpl = ((input: string, init: RequestInit = {}): Promise<Response> => {
    const url = String(input);
    const rows = url.startsWith(JEV_URL) ? (JSON.parse(init.body as string) as { state: { rows: Array<{ id: string; title: string; evidence?: string }> } }).state.rows : [];
    const stage: Stage = url.startsWith(JEV_URL)
      ? (rows[0]?.evidence ?? 'Sections: ').startsWith('Sections: ')
        ? 'pageJev'
        : 'sectionJev'
      : url === CC_DOCS_FULL_URL
        ? 'full'
        : url.startsWith(INDEX_URL)
          ? 'index'
          : 'page';
    if (!delayed.has(init)) {
      calls.push({ url, init, stage, evidence: rows.map(r => r.evidence ?? '') });
    }
    // Assumes a fresh init object per request (true for every caller today); a reused init would skip both the delay and the recording.
    if (config.late?.stage === stage && !delayed.has(init)) {
      delayed.add(init);
      return new Promise<Response>(resolve => {
        setTimeout(() => resolve(fetchImpl(input, init)), config.late?.ms);
      });
    }
    if (config.hang?.stage === stage) {
      return new Promise<Response>((_resolve, reject) => {
        if (config.hang?.abortable) {
          init.signal?.addEventListener('abort', () => reject(init.signal?.reason as Error), { once: true });
        }
      });
    }
    if (stage === 'index') {
      return Promise.resolve(makeResponse(url, indexText(config.slugs)));
    }
    if (stage === 'full') {
      return Promise.resolve(
        new Response(config.fullStatus !== undefined && config.fullStatus !== 200 ? 'boom' : full, {
          status: config.fullStatus ?? 200,
          headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Last-Modified': LAST_MODIFIED },
        }),
      );
    }
    if (stage === 'page') {
      const slug = new URL(url).pathname.replace(/^.*\/(.*)\.md$/, '$1');
      const body = pages[slug];
      return Promise.resolve(body === undefined ? makeResponse(url, '', 404) : makeResponse(url, body));
    }
    const answers: Record<string, unknown> = {};
    for (const row of rows) {
      const title = String(row.title);
      const score =
        stage === 'sectionJev'
          ? sectionScore(String(row.evidence))
          : (config.pageScore?.[title.replace(/^Title /, '').replace(/ \(window \d+\/\d+\)$/, '')] ?? 0.1);
      answers[`${String(row.id)}.match`] = { type: 'noul', noul: score };
    }
    return Promise.resolve(new Response(JSON.stringify({ answers, usage: { input_tokens: 10 }, cost: 0.0001 }), { status: 200 }));
  }) as unknown as typeof fetch;
  return { fetchImpl, calls, stageCalls: stage => calls.filter(c => c.stage === stage) };
}

/** A page with an intro and the given sections; a section text containing HIT is matched by the default section-pass fake. */
export const pageBody = (title: string, sections: Array<[string, string]>): string =>
  `# ${title}\n\nIntro of ${title}.\n\n` + sections.map(([h, t]) => `## ${h}\n\n${t}\n`).join('\n');

export const HIT_PAGE = (title: string): string => pageBody(title, [['Alpha', 'HIT alpha text.'], ['Beta', 'plain beta text.']]);
