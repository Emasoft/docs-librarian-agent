const words = (text) => new Set(text.split(" "));
const VOID_ELEMENTS = words("area base br col embed hr img input link meta param source track wbr");
const RAW_TEXT_ELEMENTS = words("iframe noembed noframes noscript script style textarea title xmp");
const DECODED_RAW_TEXT_ELEMENTS = words("textarea title");
const HIDDEN_TEXT_ELEMENTS = words("noscript script style");
const DOCUMENT_ELEMENTS = words("html body");
const CLOSES_PARAGRAPH = words(
  "address article aside blockquote details dialog div dl fieldset figcaption figure footer form h1 h2 h3 h4 h5 h6 header hr li main menu nav ol p pre search section table ul dd dt"
);
const IMPLIED_END = /* @__PURE__ */ new Map([
  ["body", { ends: words("head"), within: words("html") }],
  ["li", { ends: words("li"), within: words("ul ol menu") }],
  ["dt", { ends: words("dt dd"), within: words("dl") }],
  ["dd", { ends: words("dt dd"), within: words("dl") }],
  ["option", { ends: words("option"), within: words("select datalist") }],
  ["td", { ends: words("td th"), within: words("tr table") }],
  ["th", { ends: words("td th"), within: words("tr table") }],
  ["tr", { ends: words("tr"), within: words("table") }],
  ["tbody", { ends: words("thead tbody tfoot"), within: words("table") }],
  ["tfoot", { ends: words("thead tbody tfoot"), within: words("table") }]
]);
const PARAGRAPH_LIMITS = words("button td th caption table html object");
const NAMED_CHARACTERS = new Map(Object.entries({
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: "\xA0",
  ensp: "\u2002",
  emsp: "\u2003",
  thinsp: "\u2009",
  shy: "",
  zwnj: "",
  zwj: "",
  // invisible: they would only break a search for the word around them
  ndash: "\u2013",
  mdash: "\u2014",
  lsquo: "\u2018",
  rsquo: "\u2019",
  sbquo: "\u201A",
  ldquo: "\u201C",
  rdquo: "\u201D",
  bdquo: "\u201E",
  laquo: "\xAB",
  raquo: "\xBB",
  lsaquo: "\u2039",
  rsaquo: "\u203A",
  hellip: "\u2026",
  bull: "\u2022",
  middot: "\xB7",
  dagger: "\u2020",
  Dagger: "\u2021",
  copy: "\xA9",
  reg: "\xAE",
  trade: "\u2122",
  sect: "\xA7",
  para: "\xB6",
  deg: "\xB0",
  micro: "\xB5",
  ordf: "\xAA",
  ordm: "\xBA",
  iexcl: "\xA1",
  iquest: "\xBF",
  cent: "\xA2",
  pound: "\xA3",
  euro: "\u20AC",
  yen: "\xA5",
  curren: "\xA4",
  plusmn: "\xB1",
  times: "\xD7",
  divide: "\xF7",
  minus: "\u2212",
  frac14: "\xBC",
  frac12: "\xBD",
  frac34: "\xBE",
  sup1: "\xB9",
  sup2: "\xB2",
  sup3: "\xB3",
  ne: "\u2260",
  le: "\u2264",
  ge: "\u2265",
  asymp: "\u2248",
  infin: "\u221E",
  larr: "\u2190",
  uarr: "\u2191",
  rarr: "\u2192",
  darr: "\u2193",
  harr: "\u2194",
  Agrave: "\xC0",
  Aacute: "\xC1",
  Acirc: "\xC2",
  Atilde: "\xC3",
  Auml: "\xC4",
  Aring: "\xC5",
  AElig: "\xC6",
  Ccedil: "\xC7",
  Egrave: "\xC8",
  Eacute: "\xC9",
  Ecirc: "\xCA",
  Euml: "\xCB",
  Igrave: "\xCC",
  Iacute: "\xCD",
  Icirc: "\xCE",
  Iuml: "\xCF",
  ETH: "\xD0",
  Ntilde: "\xD1",
  Ograve: "\xD2",
  Oacute: "\xD3",
  Ocirc: "\xD4",
  Otilde: "\xD5",
  Ouml: "\xD6",
  Oslash: "\xD8",
  Ugrave: "\xD9",
  Uacute: "\xDA",
  Ucirc: "\xDB",
  Uuml: "\xDC",
  Yacute: "\xDD",
  THORN: "\xDE",
  szlig: "\xDF",
  agrave: "\xE0",
  aacute: "\xE1",
  acirc: "\xE2",
  atilde: "\xE3",
  auml: "\xE4",
  aring: "\xE5",
  aelig: "\xE6",
  ccedil: "\xE7",
  egrave: "\xE8",
  eacute: "\xE9",
  ecirc: "\xEA",
  euml: "\xEB",
  igrave: "\xEC",
  iacute: "\xED",
  icirc: "\xEE",
  iuml: "\xEF",
  eth: "\xF0",
  ntilde: "\xF1",
  ograve: "\xF2",
  oacute: "\xF3",
  ocirc: "\xF4",
  otilde: "\xF5",
  ouml: "\xF6",
  oslash: "\xF8",
  ugrave: "\xF9",
  uacute: "\xFA",
  ucirc: "\xFB",
  uuml: "\xFC",
  yacute: "\xFD",
  thorn: "\xFE",
  yuml: "\xFF",
  OElig: "\u0152",
  oelig: "\u0153"
}));
const numericCharacter = (code) => {
  if (code >= 128 && code <= 159) {
    return new TextDecoder("windows-1252").decode(Uint8Array.of(code));
  }
  const isCharacter = code > 0 && code <= 1114111 && !(code >= 55296 && code <= 57343);
  return isCharacter ? String.fromCodePoint(code) : "\uFFFD";
};
function decodeCharacterReferences(text) {
  return text.replace(/&(?:#x([0-9a-f]+)|#([0-9]+)|([a-z][a-z0-9]*));/gi, (written, hex, decimal, name) => {
    if (name) {
      return NAMED_CHARACTERS.get(name) ?? written;
    }
    return numericCharacter(hex ? Number.parseInt(hex, 16) : Number.parseInt(decimal ?? "", 10));
  });
}
function parseHtml(html) {
  const root = { name: "", attributes: /* @__PURE__ */ new Map(), parent: null, children: [] };
  let current = root;
  let position = 0;
  const openCounts = /* @__PURE__ */ new Map();
  const isOpen = (name) => (openCounts.get(name) ?? 0) > 0;
  const addText = (text) => {
    if (text) {
      current.children.push(text);
    }
  };
  const end = (names, limits) => {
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
    const tagStart = html.indexOf("<", position);
    if (tagStart < 0) {
      break;
    }
    const next = html[tagStart + 1] ?? "";
    if (!/[a-z/!?]/i.test(next)) {
      addText(decodeCharacterReferences(html.slice(position, tagStart + 1)));
      position = tagStart + 1;
      continue;
    }
    addText(decodeCharacterReferences(html.slice(position, tagStart)));
    if (!/[a-z]/i.test(next)) {
      const isComment = html.startsWith("<!--", tagStart);
      const close = isComment ? html.indexOf("-->", tagStart + 2) : html.indexOf(">", tagStart);
      if (close < 0) {
        return root;
      }
      const endTag = /^<\/([a-z][^\s/>]*)/i.exec(html.slice(tagStart, close));
      if (endTag && !DOCUMENT_ELEMENTS.has(endTag[1].toLowerCase())) {
        end(/* @__PURE__ */ new Set([endTag[1].toLowerCase()]));
      }
      position = close + (isComment ? 3 : 1);
      continue;
    }
    const tag = readStartTag(html, tagStart);
    if (!tag) {
      return root;
    }
    position = tag.end;
    const isForeign = tag.name === "svg" || tag.name === "math" || isOpen("svg") || isOpen("math");
    if (!isForeign) {
      if (CLOSES_PARAGRAPH.has(tag.name)) {
        end(/* @__PURE__ */ new Set(["p"]), PARAGRAPH_LIMITS);
      }
      const implied = IMPLIED_END.get(tag.name);
      if (implied) {
        end(implied.ends, implied.within);
      }
    }
    const element = { name: tag.name, attributes: tag.attributes, parent: current, children: [] };
    current.children.push(element);
    if (isForeign ? tag.selfClosing : VOID_ELEMENTS.has(tag.name)) {
      continue;
    }
    if (!isForeign && RAW_TEXT_ELEMENTS.has(tag.name)) {
      const endTag = new RegExp(`</${tag.name}(?=[\\s/>])`, "gi");
      endTag.lastIndex = position;
      const close = endTag.exec(html)?.index ?? html.length;
      const content = html.slice(position, close);
      if (content) {
        element.children.push(DECODED_RAW_TEXT_ELEMENTS.has(tag.name) ? decodeCharacterReferences(content) : content);
      }
      const after = html.indexOf(">", close);
      position = after < 0 ? html.length : after + 1;
      continue;
    }
    current = element;
    openCounts.set(tag.name, (openCounts.get(tag.name) ?? 0) + 1);
  }
  addText(decodeCharacterReferences(html.slice(position)));
  return root;
}
function readStartTag(html, start) {
  const namePattern = /<([a-z][^\s/>]*)/iy;
  namePattern.lastIndex = start;
  const name = (namePattern.exec(html)?.[1] ?? "").toLowerCase();
  const attributes = /* @__PURE__ */ new Map();
  const attributePattern = /[\s/]*([^\s/>][^\s/>=]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>][^\s>]*)))?/y;
  let end = namePattern.lastIndex;
  for (; ; ) {
    attributePattern.lastIndex = end;
    const attribute = attributePattern.exec(html);
    if (!attribute) {
      break;
    }
    end = attributePattern.lastIndex;
    const key = attribute[1].toLowerCase();
    if (!attributes.has(key)) {
      attributes.set(key, decodeCharacterReferences(attribute[2] ?? attribute[3] ?? attribute[4] ?? ""));
    }
  }
  const close = html.indexOf(">", end);
  return close < 0 ? void 0 : { name, attributes, selfClosing: html[close - 1] === "/", end: close + 1 };
}
function* contents(element, closed) {
  const waiting = [];
  const enter = (parent) => {
    for (let index = parent.children.length - 1; index >= 0; index--) {
      waiting.push(parent.children[index]);
    }
  };
  enter(element);
  for (let node = waiting.pop(); node !== void 0; node = waiting.pop()) {
    yield node;
    if (typeof node !== "string" && !closed?.has(node.name)) {
      enter(node);
    }
  }
}
function findAll(element, ...names) {
  const found = [];
  for (const node of contents(element)) {
    if (typeof node !== "string" && (names.length === 0 || names.includes(node.name))) {
      found.push(node);
    }
  }
  return found;
}
function findFirst(element, ...names) {
  for (const node of contents(element)) {
    if (typeof node !== "string" && names.includes(node.name)) {
      return node;
    }
  }
  return void 0;
}
function closest(element, ...names) {
  for (let node = element; node; node = node.parent) {
    if (names.includes(node.name)) {
      return node;
    }
  }
  return void 0;
}
function childElements(element) {
  return element.children.filter((child) => typeof child !== "string");
}
function previousSibling(element, ...names) {
  const siblings = element.parent ? childElements(element.parent) : [];
  return siblings.slice(0, siblings.indexOf(element)).reverse().find((sibling) => names.includes(sibling.name));
}
function hasClass(element, name) {
  return (element.attributes.get("class") ?? "").split(/\s+/).includes(name);
}
function textOf(element) {
  if (!element) {
    return "";
  }
  let text = "";
  for (const node of contents(element, HIDDEN_TEXT_ELEMENTS)) {
    if (typeof node === "string") {
      text += node;
    }
  }
  return text;
}
export {
  childElements,
  closest,
  decodeCharacterReferences,
  findAll,
  findFirst,
  hasClass,
  parseHtml,
  previousSibling,
  textOf
};
