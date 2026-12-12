/**
 * TRDD-LW4HKTS8: parsing the docs site search endpoint and mapping its results to sectionIds.
 */

import { ErrorType } from '../../../src/types/error.js';
import { parseSearchResults, sectionIdOf, type EndpointHit } from '../../../src/tools/cc-docs/cc-docs-endpoint.js';
import type { DocsCorpus } from '../../../src/tools/cc-docs/docs-corpus.js';

const PAGE = 'https://code.claude.com/docs/en/plugins/loading.md';

const block = (title: string, source: string, score: string, excerpt: string): string =>
  `## ${title}\n\nSource: ${source}\nPath: /en/x\nScore: ${score}\n\n${excerpt}\n\n`;

describe('parseSearchResults', () => {
  it('splits on the result head only, so a heading inside an excerpt stays in that excerpt', () => {
    const hits = parseSearchResults(
      '# Search results for "x"\n\n' +
        block('One', 'https://code.claude.com/docs/en/plugins/loading#node-js', '0.98', '## Inner heading\n\ntext') +
        block('Two', 'https://code.claude.com/docs/en/hooks', '0.5', 'plain'),
    );
    expect(hits).toEqual([
      { title: 'One', pageUrl: PAGE, anchor: 'node-js', score: 0.98, excerpt: '## Inner heading\n\ntext' },
      { title: 'Two', pageUrl: 'https://code.claude.com/docs/en/hooks.md', anchor: null, score: 0.5, excerpt: 'plain' },
    ]);
  });

  it('returns no result for a header with no result block', () => {
    expect(parseSearchResults('# Search results for "x"\n')).toEqual([]);
  });

  it.each(['<html>blocked</html>', '# Search results for "x"\n\nSource: elsewhere\nScore: 1\n', '# Search results for "x"\n\n## T\n\nSource: elsewhere\nRank: 1\n'])(
    'throws PARSE_ERROR on an unknown format: %s',
    text => {
      expect(() => parseSearchResults(text)).toThrow(expect.objectContaining({ type: ErrorType.PARSE_ERROR }));
    },
  );
});

describe('sectionIdOf', () => {
  const corpus = {
    pages: [
      {
        url: PAGE,
        sections: [
          { id: 'loading--packages', headingPath: ['Find', 'Packages'], body: "#### What's not shown\n\ntext" },
          { id: 'loading--limits', headingPath: ['Limits'], body: '<h4 id="custom_id">\n  Custom heading\n</h4>' },
        ],
      },
    ],
  } as unknown as DocsCorpus;
  const hit = (anchor: string | null, excerpt = ''): EndpointHit => ({ title: 't', pageUrl: PAGE, anchor, score: 1, excerpt });

  it.each([
    ['its own heading', hit('packages'), 'loading--packages'],
    ['a heading inside its body, apostrophe dropped', hit('whats-not-shown'), 'loading--packages'],
    ['a hand-written HTML id', hit('custom_id'), 'loading--limits'],
    ['the excerpt heading when there is no anchor', hit(null, "#### What's not shown"), 'loading--packages'],
    ['nothing for a numbered duplicate anchor', hit('packages-2', '## Packages'), undefined],
    ['nothing for an unknown anchor', hit('absent'), undefined],
  ])('finds %s', (_name, input, expected) => {
    expect(sectionIdOf(input, corpus)).toBe(expected);
  });
});
