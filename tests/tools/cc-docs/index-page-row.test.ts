/**
 * TRDD-WXJTXCAY increment 3 (pass 1 removed by TRDD-FG8GXGEF Part 3c) — the Jev row of an index page.
 *
 * Contract under test:
 * - a page is one row: title, summary, canonical URL and ALL topic paths joined with " | " (explicit fields only, empty optional fields omitted);
 * - the index parser captures the entry description as the page summary.
 *
 * The pass-1 scorer that used to be exercised here is gone: the page pass is covered by cc-docs-recall.test.ts, and the shared Jev seam
 * (batching, retries, caps, statements) by tests/utils/jev-select.test.ts.
 */

import { parseLiveIndex } from '../../../src/tools/cc-docs/live-index.js';
import { liveIndexPageToJevRow } from '../../../src/tools/cc-docs/cc-docs-search.js';

describe('liveIndexPageToJevRow conversion (TRDD-WXJTXCAY increment 3)', () => {
  it('maps title, summary, canonical URL and the full topic path', () => {
    const row = liveIndexPageToJevRow({
      url: 'https://code.claude.com/docs/en/cli-reference.md',
      title: 'CLI reference',
      topicPaths: ['Getting started/CLI reference'],
      summary: 'Complete reference for Claude Code commands',
    });
    expect(row).toEqual({
      title: 'CLI reference',
      summary: 'Complete reference for Claude Code commands',
      url: 'https://code.claude.com/docs/en/cli-reference.md',
      topics: 'Getting started/CLI reference',
    });
  });

  it('omits a missing or empty summary and an empty topic path instead of sending empty fields', () => {
    const base = { url: 'https://code.claude.com/docs/en/x.md', title: 'T' };
    expect(liveIndexPageToJevRow({ ...base, topicPaths: ['T/Sub'], summary: undefined }).summary).toBeUndefined();
    expect(liveIndexPageToJevRow({ ...base, topicPaths: ['T/Sub'], summary: '' }).summary).toBeUndefined();
    expect(liveIndexPageToJevRow({ ...base, topicPaths: [''], summary: 's' }).topics).toBeUndefined();
  });

  it('sends explicit fields only, so a page field can never leak over the Jev row shape', () => {
    // A live-index page also carries the compatibility field `topic`; it must not reach the row.
    const row = liveIndexPageToJevRow({
      url: 'https://code.claude.com/docs/en/x.md',
      title: 'T',
      topic: 'T',
      topicPaths: ['T'],
      summary: 's',
    } as Parameters<typeof liveIndexPageToJevRow>[0]);
    expect(Object.keys(row).sort()).toEqual(['summary', 'title', 'topics', 'url']);
  });

  it('sends a multi-placement page as ONE row whose topics join every path with " | "', () => {
    const row = liveIndexPageToJevRow({
      url: 'https://code.claude.com/docs/en/cli-reference.md',
      title: 'CLI reference',
      topicPaths: ['Reference/Exhaustive', 'Getting started/CLI reference', 'Appendix/Index'],
      summary: 'Complete reference for Claude Code commands',
    });
    expect(row.topics).toBe('Reference/Exhaustive | Getting started/CLI reference | Appendix/Index');
    expect(Object.keys(row).sort()).toEqual(['summary', 'title', 'topics', 'url']);
  });
});

describe('index entry summaries feed the page rows (parser)', () => {
  it('captures the entry description as the page summary and tolerates entries without one', () => {
    const index = parseLiveIndex(
      '- [Overview](https://code.claude.com/docs/en/overview.md): Build with Claude Code\n' +
        '- [Bare](https://code.claude.com/docs/en/bare.md)\n',
    );
    expect(index.pages[0]?.summary).toBe('Build with Claude Code');
    expect(index.pages[1]?.summary).toBeUndefined();
  });
});
