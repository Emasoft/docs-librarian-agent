import { describe, expect, it } from '@jest/globals';
import {
  childElements,
  closest,
  decodeCharacterReferences,
  findAll,
  findFirst,
  hasClass,
  parseHtml,
  previousSibling,
  textOf,
} from '../../src/utils/html.js';

const texts = (html: string, ...names: string[]): string[] => findAll(parseHtml(html), ...names).map(textOf);

describe('parseHtml', () => {
  it('ends paragraphs, list items and table cells that have no end tag', () => {
    expect(texts('<p>one<p>two<div>three</div>', 'p')).toEqual(['one', 'two']);
    expect(texts('<ul><li>a<ul><li>b<li>c</ul><li>d</ul>', 'li')).toEqual(['abc', 'b', 'c', 'd']);
    expect(texts('<table><tr><td>1<td>2<tr><td>3</table>', 'td', 'tr')).toEqual(['12', '1', '2', '3', '3']);
  });

  it('puts nothing inside an element that cannot have content', () => {
    expect(texts('<p>a<img src=x>b<br/>c</p>', 'p')).toEqual(['abc']);
  });

  it('reads the four ways to write an attribute, keeps the first of two, and decodes the value', () => {
    const link = findFirst(parseHtml('<A HREF="/a?x=1&amp;y=2" title=\'it is > that\' data-n=5 hidden href="/b">'), 'a');
    expect([...(link?.attributes ?? [])]).toEqual([
      ['href', '/a?x=1&y=2'], ['title', 'it is > that'], ['data-n', '5'], ['hidden', ''],
    ]);
  });

  it('does not read tags inside scripts, styles and comments, nor show their text', () => {
    const html = '<div>a<script>if (a<b) "<p>no</p>"</script><style>p{}</style><!-- <p>no</p> --><noscript><p>no</p></noscript>b</div>';
    expect(texts(html, 'p')).toEqual([]);
    expect(texts(html, 'div')).toEqual(['ab']);
  });

  it('ends self-closed elements inside an SVG only', () => {
    expect(texts('<a><svg><path d=""/><title>icon</title></svg> label</a><b>x</b>', 'path', 'a', 'b')).toEqual(['icon label', '', 'x']);
    expect(texts('<div/>inside', 'div')).toEqual(['inside']);
  });

  it('ignores an end tag that ends nothing', () => {
    expect(texts('<div>a</span></p>b</div>', 'div')).toEqual(['ab']);
  });

  it('keeps a less-than sign that starts no tag', () => {
    expect(texts('<p>1 < 2 and 3 <4</p>', 'p')).toEqual(['1 < 2 and 3 <4']);
  });

  it.each(['<', '<p', '<p class="a', '<!-- a', '</p', '<script>a', ''])('reads the cut-off page %j', (html) => {
    expect(() => findAll(parseHtml(html))).not.toThrow();
  });

  it('reads 100,000 nested elements without running out of stack', () => {
    expect(textOf(parseHtml(`${'<div>'.repeat(100_000)}x`))).toBe('x');
  });
});

describe('lookups', () => {
  const page = parseHtml('<section class="a grid-item"><h3>first</h3><h4>second</h4><p>x</p><div><i>y</i></div></section>');
  const paragraph = findFirst(page, 'p');

  it('finds siblings, ancestors, children and classes', () => {
    expect(paragraph && textOf(previousSibling(paragraph, 'h3', 'h4'))).toBe('second');
    expect(paragraph && previousSibling(paragraph, 'h2')).toBeUndefined();
    const section = paragraph && closest(paragraph, 'section');
    expect(section && childElements(section).map(({ name }) => name)).toEqual(['h3', 'h4', 'p', 'div']);
    expect(section && hasClass(section, 'grid-item')).toBe(true);
    expect(section && hasClass(section, 'grid')).toBe(false);
  });

  it('gives no text for a missing element', () => {
    expect(textOf(findFirst(page, 'h1'))).toBe('');
  });
});

describe('decodeCharacterReferences', () => {
  it.each([
    ['&amp;lt; &lt;&#8209;&#x27;&rsquo;&nbsp;', '&lt; <\u2011\'’\u00a0'],
    ['&#150; &#0; &#xD800; &#x110000;', '– \ufffd \ufffd \ufffd'],
    ['?a=1&copy=2 &unknown; &', '?a=1&copy=2 &unknown; &'],
  ])('decodes %j', (written, expected) => {
    expect(decodeCharacterReferences(written)).toBe(expected);
  });
});
