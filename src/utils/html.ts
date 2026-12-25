/**
 * A small HTML reader for the Apple Design pages: a tree of elements, and the few lookups design-docs.ts makes in it.
 *
 * WHY not an HTML library: every shipped file is scanned before a commit and before a release, and the library this replaced
 * brought known vulnerabilities and findings that cannot be fixed here (TRDD-OTFCMOYK, 2026-12-25). It follows the HTML
 * standard for what those pages contain: void and raw-text elements, optional end tags, character references, embedded SVG.
 * It does not repair misnested formatting tags or tables.
 */

export interface HtmlElement {
  readonly name: string;
  readonly attributes: ReadonlyMap<string, string>;
  readonly parent: HtmlElement | null;
  readonly children: Array<HtmlElement | string>;
}

const words = (text: string): Set<string> => new Set(text.split(' '));

const VOID_ELEMENTS = words('area base br col embed hr img input link meta param source track wbr');
/** Their content is text up to the end tag. Only title and textarea have character references in it. */
const RAW_TEXT_ELEMENTS = words('iframe noembed noframes noscript script style textarea title xmp');
const DECODED_RAW_TEXT_ELEMENTS = words('textarea title');
/** Not part of the text a reader sees. */
const HIDDEN_TEXT_ELEMENTS = words('noscript script style');
/** Elements that exist once; their end tags are ignored, so what follows them still belongs to the page. */
const DOCUMENT_ELEMENTS = words('html body');

const CLOSES_PARAGRAPH = words(
  'address article aside blockquote details dialog div dl fieldset figcaption figure footer form h1 h2 h3 h4 h5 h6 header hr '
  + 'li main menu nav ol p pre search section table ul dd dt',
);

/** Start tag -> the open elements it ends, and the ancestors behind which it does not look. */
const IMPLIED_END = new Map<string, { ends: Set<string>; within: Set<string> }>([
  ['body', { ends: words('head'), within: words('html') }],
  ['li', { ends: words('li'), within: words('ul ol menu') }],
  ['dt', { ends: words('dt dd'), within: words('dl') }],
  ['dd', { ends: words('dt dd'), within: words('dl') }],
  ['option', { ends: words('option'), within: words('select datalist') }],
  ['td', { ends: words('td th'), within: words('tr table') }],
  ['th', { ends: words('td th'), within: words('tr table') }],
  ['tr', { ends: words('tr'), within: words('table') }],
  ['tbody', { ends: words('thead tbody tfoot'), within: words('table') }],
  ['tfoot', { ends: words('thead tbody tfoot'), within: words('table') }],
]);
const PARAGRAPH_LIMITS = words('button td th caption table html object');

const NAMED_CHARACTERS = new Map<string, string>(Object.entries({
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'",
  nbsp: '\u00a0', ensp: '\u2002', emsp: '\u2003', thinsp: '\u2009', shy: '', zwnj: '', zwj: '', // invisible: they would only break a search for the word around them
  ndash: '–', mdash: '—', lsquo: '‘', rsquo: '’', sbquo: '‚', ldquo: '“', rdquo: '”', bdquo: '„',
  laquo: '«', raquo: '»', lsaquo: '‹', rsaquo: '›', hellip: '…', bull: '•', middot: '·', dagger: '†', Dagger: '‡',
  copy: '©', reg: '®', trade: '™', sect: '§', para: '¶', deg: '°', micro: 'µ', ordf: 'ª', ordm: 'º',
  iexcl: '¡', iquest: '¿', cent: '¢', pound: '£', euro: '€', yen: '¥', curren: '¤',
  plusmn: '±', times: '×', divide: '÷', minus: '−', frac14: '¼', frac12: '½', frac34: '¾', sup1: '¹', sup2: '²', sup3: '³',
  ne: '≠', le: '≤', ge: '≥', asymp: '≈', infin: '∞', larr: '←', uarr: '↑', rarr: '→', darr: '↓', harr: '↔',
  Agrave: 'À', Aacute: 'Á', Acirc: 'Â', Atilde: 'Ã', Auml: 'Ä', Aring: 'Å', AElig: 'Æ', Ccedil: 'Ç',
  Egrave: 'È', Eacute: 'É', Ecirc: 'Ê', Euml: 'Ë', Igrave: 'Ì', Iacute: 'Í', Icirc: 'Î', Iuml: 'Ï',
  ETH: 'Ð', Ntilde: 'Ñ', Ograve: 'Ò', Oacute: 'Ó', Ocirc: 'Ô', Otilde: 'Õ', Ouml: 'Ö', Oslash: 'Ø',
  Ugrave: 'Ù', Uacute: 'Ú', Ucirc: 'Û', Uuml: 'Ü', Yacute: 'Ý', THORN: 'Þ', szlig: 'ß',
  agrave: 'à', aacute: 'á', acirc: 'â', atilde: 'ã', auml: 'ä', aring: 'å', aelig: 'æ', ccedil: 'ç',
  egrave: 'è', eacute: 'é', ecirc: 'ê', euml: 'ë', igrave: 'ì', iacute: 'í', icirc: 'î', iuml: 'ï',
  eth: 'ð', ntilde: 'ñ', ograve: 'ò', oacute: 'ó', ocirc: 'ô', otilde: 'õ', ouml: 'ö', oslash: 'ø',
  ugrave: 'ù', uacute: 'ú', ucirc: 'û', uuml: 'ü', yacute: 'ý', thorn: 'þ', yuml: 'ÿ', OElig: 'Œ', oelig: 'œ',
}));

const numericCharacter = (code: number): string => {
  if (code >= 0x80 && code <= 0x9f) {
    return new TextDecoder('windows-1252').decode(Uint8Array.of(code));
  }
  const isCharacter = code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff);
  return isCharacter ? String.fromCodePoint(code) : '\ufffd';
};

/** Replaces character references; a name that is not in the table stays as written. */
export function decodeCharacterReferences(text: string): string {
  return text.replace(/&(?:#x([0-9a-f]+)|#([0-9]+)|([a-z][a-z0-9]*));/gi, (written, hex?: string, decimal?: string, name?: string) => {
    if (name) {
      return NAMED_CHARACTERS.get(name) ?? written;
    }
    return numericCharacter(hex ? Number.parseInt(hex, 16) : Number.parseInt(decimal ?? '', 10));
  });
}

/** Reads a page. The returned element is a nameless root above everything in it. */
export function parseHtml(html: string): HtmlElement {
  const root: HtmlElement = { name: '', attributes: new Map(), parent: null, children: [] };
  let current = root;
  let position = 0;
  /** How many elements of each name are open, so that a search for a name that is not open costs nothing on a deep page. */
  const openCounts = new Map<string, number>();
  const isOpen = (name: string): boolean => (openCounts.get(name) ?? 0) > 0;

  const addText = (text: string): void => {
    if (text) {
      current.children.push(text);
    }
  };

  /** Ends the nearest open element that is in `names`, with everything inside it, unless one of `limits` comes first. */
  const end = (names: ReadonlySet<string>, limits?: ReadonlySet<string>): void => {
    if (![...names].some(isOpen)) {
      return;
    }
    let target = current;
    while (target.parent && !names.has(target.name)) {
      if (limits?.has(target.name)) {
        return;
      }
      target = target.parent;
    }
    for (let ended = current; target.parent && current !== target.parent; ended = current) {
      openCounts.set(ended.name, (openCounts.get(ended.name) ?? 0) - 1);
      current = ended.parent ?? root;
    }
  };

  while (position < html.length) {
    const tagStart = html.indexOf('<', position);
    if (tagStart < 0) {
      break;
    }
    const next = html[tagStart + 1] ?? '';
    if (!/[a-z/!?]/i.test(next)) {
      addText(decodeCharacterReferences(html.slice(position, tagStart + 1)));
      position = tagStart + 1;
      continue;
    }
    addText(decodeCharacterReferences(html.slice(position, tagStart)));

    if (!/[a-z]/i.test(next)) {
      const isComment = html.startsWith('<!--', tagStart);
      const close = isComment ? html.indexOf('-->', tagStart + 2) : html.indexOf('>', tagStart);
      if (close < 0) {
        return root;
      }
      const endTag = /^<\/([a-z][^\s/>]*)/i.exec(html.slice(tagStart, close));
      if (endTag && !DOCUMENT_ELEMENTS.has(endTag[1].toLowerCase())) {
        end(new Set([endTag[1].toLowerCase()]));
      }
      position = close + (isComment ? 3 : 1);
      continue;
    }

    const tag = readStartTag(html, tagStart);
    if (!tag) {
      return root;
    }
    position = tag.end;
    const isForeign = tag.name === 'svg' || tag.name === 'math' || isOpen('svg') || isOpen('math');
    if (!isForeign) {
      if (CLOSES_PARAGRAPH.has(tag.name)) {
        end(new Set(['p']), PARAGRAPH_LIMITS);
      }
      const implied = IMPLIED_END.get(tag.name);
      if (implied) {
        end(implied.ends, implied.within);
      }
    }
    const element: HtmlElement = { name: tag.name, attributes: tag.attributes, parent: current, children: [] };
    current.children.push(element);
    if (isForeign ? tag.selfClosing : VOID_ELEMENTS.has(tag.name)) {
      continue;
    }
    if (!isForeign && RAW_TEXT_ELEMENTS.has(tag.name)) {
      const endTag = new RegExp(`</${tag.name}(?=[\\s/>])`, 'gi');
      endTag.lastIndex = position;
      const close = endTag.exec(html)?.index ?? html.length;
      const content = html.slice(position, close);
      if (content) {
        element.children.push(DECODED_RAW_TEXT_ELEMENTS.has(tag.name) ? decodeCharacterReferences(content) : content);
      }
      const after = html.indexOf('>', close);
      position = after < 0 ? html.length : after + 1;
      continue;
    }
    current = element;
    openCounts.set(tag.name, (openCounts.get(tag.name) ?? 0) + 1);
  }
  addText(decodeCharacterReferences(html.slice(position)));
  return root;
}

interface StartTag { name: string; attributes: Map<string, string>; selfClosing: boolean; end: number }

/** Reads the start tag at `start`; undefined when the page ends inside it. */
function readStartTag(html: string, start: number): StartTag | undefined {
  const namePattern = /<([a-z][^\s/>]*)/iy;
  namePattern.lastIndex = start;
  const name = (namePattern.exec(html)?.[1] ?? '').toLowerCase();
  const attributes = new Map<string, string>();
  const attributePattern = /[\s/]*([^\s/>][^\s/>=]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>][^\s>]*)))?/y;
  let end = namePattern.lastIndex;
  for (;;) {
    attributePattern.lastIndex = end;
    const attribute = attributePattern.exec(html);
    if (!attribute) {
      break;
    }
    end = attributePattern.lastIndex;
    const key = attribute[1].toLowerCase();
    if (!attributes.has(key)) {
      attributes.set(key, decodeCharacterReferences(attribute[2] ?? attribute[3] ?? attribute[4] ?? ''));
    }
  }
  const close = html.indexOf('>', end);
  return close < 0 ? undefined : { name, attributes, selfClosing: html[close - 1] === '/', end: close + 1 };
}

/** Everything inside an element, in page order. No recursion: a page may nest deeper than the call stack. */
function* contents(element: HtmlElement, closed?: ReadonlySet<string>): Generator<HtmlElement | string> {
  const waiting: Array<HtmlElement | string> = [];
  const enter = (parent: HtmlElement): void => {
    for (let index = parent.children.length - 1; index >= 0; index--) {
      waiting.push(parent.children[index]);
    }
  };
  enter(element);
  for (let node = waiting.pop(); node !== undefined; node = waiting.pop()) {
    yield node;
    if (typeof node !== 'string' && !closed?.has(node.name)) {
      enter(node);
    }
  }
}

/** The elements inside an element that have one of these names (every element without names), in page order. */
export function findAll(element: HtmlElement, ...names: string[]): HtmlElement[] {
  const found: HtmlElement[] = [];
  for (const node of contents(element)) {
    if (typeof node !== 'string' && (names.length === 0 || names.includes(node.name))) {
      found.push(node);
    }
  }
  return found;
}

export function findFirst(element: HtmlElement, ...names: string[]): HtmlElement | undefined {
  for (const node of contents(element)) {
    if (typeof node !== 'string' && names.includes(node.name)) {
      return node;
    }
  }
  return undefined;
}

/** The element itself or its nearest ancestor with one of these names. */
export function closest(element: HtmlElement, ...names: string[]): HtmlElement | undefined {
  for (let node: HtmlElement | null = element; node; node = node.parent) {
    if (names.includes(node.name)) {
      return node;
    }
  }
  return undefined;
}

export function childElements(element: HtmlElement): HtmlElement[] {
  return element.children.filter((child): child is HtmlElement => typeof child !== 'string');
}

/** The nearest earlier sibling with one of these names. */
export function previousSibling(element: HtmlElement, ...names: string[]): HtmlElement | undefined {
  const siblings = element.parent ? childElements(element.parent) : [];
  return siblings.slice(0, siblings.indexOf(element)).reverse().find((sibling) => names.includes(sibling.name));
}

export function hasClass(element: HtmlElement, name: string): boolean {
  return (element.attributes.get('class') ?? '').split(/\s+/).includes(name);
}

/** The text inside an element as written, white space included. */
export function textOf(element: HtmlElement | undefined): string {
  if (!element) {
    return '';
  }
  let text = '';
  for (const node of contents(element, HIDDEN_TEXT_ELEMENTS)) {
    if (typeof node === 'string') {
      text += node;
    }
  }
  return text;
}
