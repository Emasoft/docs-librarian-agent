/**
 * Wide-recall expansion for the relevance route of search_apple_docs (docs/advisor search-quality advice, section 4):
 * deterministic sub-queries from the query text, and hierarchy rows (children, siblings, relationship types) read
 * from the documentation JSON of the top hits. No model is involved; everything goes through the shared httpClient
 * (queue, 100 requests/minute limiter) and apiCache.
 */
import { apiCache } from '../utils/cache.js';
import { WIDE_RECALL_CONFIG } from '../utils/constants.js';
import { httpClient } from '../utils/http-client.js';
import { convertToJsonApiUrl } from '../utils/url-converter.js';
import { KIND_TO_TYPE, type SearchResult } from './search-result-parser.js';

const SITE = 'https://developer.apple.com';

const FILLER = new Set(WIDE_RECALL_CONFIG.FILLER.split(' '));
const MAX_IDENTIFIERS = WIDE_RECALL_CONFIG.MAX_IDENTIFIERS;
const RELATED_SECTIONS = new Set<string>(WIDE_RECALL_CONFIG.RELATED_SECTIONS);

const trimToken = (token: string): string => token.replace(/^["'`]+|[,.;?!"'`]+$/g, '');
const isFiller = (token: string): boolean => FILLER.has(token.toLowerCase());
// An inner capital, a digit, or one of ( : . @ marks a token that is already an API name.
const isIdentifier = (token: string): boolean => !isFiller(token) && /.[A-Z]|\d|[(:.@]/.test(token);

/**
 * Up to WIDE_RECALL_CONFIG.MAX_SUBQUERIES queries, in order: each identifier-like token alone (max 3), the content
 * words joined, then adjacent content-word pairs. Deduplicated, never equal to the original query.
 */
export function deriveSubQueries(query: string): string[] {
  const tokens = query.split(/\s+/).map(trimToken).filter(Boolean);
  const identifiers = tokens.filter(isIdentifier).slice(0, MAX_IDENTIFIERS);
  const words = tokens.filter(t => !isIdentifier(t) && !isFiller(t));
  const bigrams = words.slice(1).map((w, i) => `${words[i]} ${w}`);
  const seen = new Set([query.trim().toLowerCase()]);
  const out: string[] = [];
  for (const candidate of [...identifiers, words.join(' '), ...bigrams]) {
    if (candidate && !seen.has(candidate.toLowerCase())) {
      seen.add(candidate.toLowerCase());
      out.push(candidate);
    }
  }
  return out.slice(0, WIDE_RECALL_CONFIG.MAX_SUBQUERIES);
}

/** Case-insensitive URL identity: query string, fragment and trailing slashes do not make a different page. */
export const urlKey = (url: string): string => url.toLowerCase().replace(/[?#].*$/, '').replace(/\/+$/, '');

/** Number of path segments below /documentation/ (framework = 1, type = 2, member = 3). */
export function docDepth(url: string): number {
  try {
    const segments = new URL(url).pathname.split('/').filter(Boolean);
    return segments[0] === 'documentation' ? segments.length - 1 : 0;
  } catch {
    return 0;
  }
}

/** The page one level up (".../wkwebview/load(_:)" -> ".../wkwebview"); undefined at framework level or outside /documentation/. */
export function parentUrl(url: string): string | undefined {
  if (docDepth(url) < 2) {
    return undefined;
  }
  return url.replace(/[?#].*$/, '').replace(/\/+$/, '').replace(/\/[^/]*$/, '');
}

/**
 * Appends lists in priority order and drops every later duplicate URL (the first origin wins), then cuts at the
 * cap so the least related rows are the ones removed.
 */
export function mergeByUrl(lists: SearchResult[][], cap: number = WIDE_RECALL_CONFIG.MAX_CANDIDATES): SearchResult[] {
  const seen = new Set<string>();
  const out: SearchResult[] = [];
  for (const row of lists.flat()) {
    const key = urlKey(row.url);
    if (!seen.has(key)) {
      seen.add(key);
      out.push(row);
    }
  }
  return out.slice(0, cap);
}

interface DocRef {
  title?: string;
  url?: string;
  kind?: string;
  role?: string;
  abstract?: Array<{ text?: string; code?: string }>;
}

/** The part of a documentation page JSON this module reads. */
export interface DocJson {
  metadata?: { title?: string; modules?: Array<{ name?: string }> };
  topicSections?: Array<{ title?: string; identifiers?: string[] }>;
  relationshipsSections?: Array<{ type?: string; identifiers?: string[] }>;
  references?: Record<string, DocRef>;
}

export interface PageInfo {
  title: string;
  framework?: string;
}

const pageInfo = (json: DocJson, fallbackTitle: string, fallbackFramework: string | undefined): PageInfo => ({
  title: json.metadata?.title ?? fallbackTitle,
  framework: json.metadata?.modules?.[0]?.name ?? fallbackFramework,
});

function refToResult(ref: DocRef | undefined, page: PageInfo, origin: string, section: string | undefined): SearchResult | undefined {
  if (!ref?.title || !ref.url?.startsWith('/documentation/')) {
    return undefined;
  }
  const trail = [page.framework, page.title];
  return {
    title: ref.title,
    url: SITE + ref.url,
    type: KIND_TO_TYPE[ref.role ?? ''] ?? KIND_TO_TYPE[ref.kind ?? ''] ?? 'documentation',
    description: (ref.abstract ?? []).map(a => a.text ?? a.code ?? '').join('').trim(),
    framework: page.framework,
    hierarchy: [...trail, ref.title].filter((p): p is string => !!p),
    origin,
    // Apple's own grouping of the row ("Executing JavaScript") is a relevance signal Jev gets for free.
    path: [...trail, section].filter(Boolean).join(' > '),
  };
}

/** Every identifier in topicSections, resolved through references (no fetch per child). */
export function childRows(json: DocJson, page: PageInfo, origin: string, onlySectionWith?: string): SearchResult[] {
  const rows: SearchResult[] = [];
  const refs = json.references ?? {};
  for (const section of json.topicSections ?? []) {
    const ids = section.identifiers ?? [];
    if (onlySectionWith && !ids.some(id => refs[id]?.url && urlKey(SITE + refs[id].url) === urlKey(onlySectionWith))) {
      continue;
    }
    for (const id of ids) {
      const row = refToResult(refs[id], page, origin, section.title);
      if (row) {
        rows.push(row);
      }
    }
  }
  return rows;
}

/** Subclasses, protocol adopters and superclasses (inheritedBy, conformingTypes, inheritsFrom). */
export function relatedRows(json: DocJson, page: PageInfo): SearchResult[] {
  const rows: SearchResult[] = [];
  for (const rel of json.relationshipsSections ?? []) {
    if (!rel.type || !RELATED_SECTIONS.has(rel.type)) {
      continue;
    }
    for (const id of rel.identifiers ?? []) {
      const row = refToResult(json.references?.[id], page, `${rel.type} of ${page.title}`, rel.type);
      if (row) {
        rows.push(row);
      }
    }
  }
  return rows;
}

async function fetchPage(url: string, signal: AbortSignal | undefined): Promise<DocJson | undefined> {
  const apiUrl = convertToJsonApiUrl(url);
  if (!apiUrl) {
    return undefined;
  }
  const hit = apiCache.get<DocJson>(apiUrl);
  if (hit) {
    return hit;
  }
  const json = await httpClient.getJson<DocJson>(apiUrl, { signal });
  apiCache.set(apiUrl, json);
  return json;
}

export interface ExpandOptions {
  /** The direct #1 of the original query: always expanded, first. */
  pinned?: SearchResult;
  topK?: number;
  /** The search type filter; 'documentation' excludes sample projects, exactly as the search results do. */
  filterType?: string;
  signal?: AbortSignal;
  /** Wraps each Apple request so the caller can count them (for the deadline message). */
  track?: <T>(p: Promise<T>) => Promise<T>;
}

export interface Expansion {
  rows: SearchResult[];
  /** Pages that could not be fetched, each `"<title>" failed (<reason>)`; never fatal, always disclosed. */
  failures: string[];
}

/** Pinned #1 first, then symbols/collections with types before members; articles, tutorials and samples have no children. */
function pickTargets(hits: SearchResult[], opts: ExpandOptions): SearchResult[] {
  const expandable = (h: SearchResult): boolean => (h.type === 'documentation' || h.type === 'guide') && docDepth(h.url) >= 1;
  const rest = hits.filter(h => h !== opts.pinned && expandable(h));
  const types = rest.filter(h => docDepth(h.url) <= 2);
  const members = rest.filter(h => docDepth(h.url) > 2);
  const first = opts.pinned && docDepth(opts.pinned.url) >= 1 ? [opts.pinned] : [];
  return [...first, ...types, ...members].slice(0, opts.topK ?? WIDE_RECALL_CONFIG.EXPAND_TOP_K);
}

/**
 * Hierarchy rows for the top hits, in pool priority order: children of the pinned #1, children of the other hits,
 * siblings (children of the URL parent; at framework level only the section that lists the hit), relationship types.
 */
export async function expandHierarchy(hits: SearchResult[], opts: ExpandOptions = {}): Promise<Expansion> {
  const targets = pickTargets(hits, opts);
  // opts.signal reaches the page fetches (and the httpClient queue skips aborted tasks), so past the deadline no new request goes out.
  const track = opts.track ?? (<T>(p: Promise<T>): Promise<T> => p);
  const failures: string[] = [];
  const pages = new Map<string, Promise<DocJson | undefined>>();
  const load = (url: string, title: string): Promise<DocJson | undefined> => {
    const key = urlKey(url);
    let page = pages.get(key);
    if (!page) {
      page = track(fetchPage(url, opts.signal)).catch((err: unknown) => {
        // After the call deadline the whole call fails with the deadline error; do not also name the abort here.
        if (!opts.signal?.aborted) {
          failures.push(`"${title}" failed (${err instanceof Error ? err.message : String(err)})`);
        }
        return undefined;
      });
      pages.set(key, page);
    }
    return page;
  };

  const loaded = await Promise.all(targets.map(async hit => {
    const parent = parentUrl(hit.url);
    const [json, parentJson] = await Promise.all([load(hit.url, hit.title), parent ? load(parent, hit.title) : undefined]);
    return { hit, parent, json, parentJson };
  }));

  const children: SearchResult[] = [];
  const siblings: SearchResult[] = [];
  const related: SearchResult[] = [];
  for (const { hit, parent, json, parentJson } of loaded) {
    if (json) {
      const page = pageInfo(json, hit.title, hit.framework);
      children.push(...childRows(json, page, `member of ${page.title}`));
      related.push(...relatedRows(json, page));
    }
    if (parent && parentJson) {
      const page = pageInfo(parentJson, parent.split('/').pop() ?? hit.title, hit.framework);
      const atFramework = docDepth(parent) < 2;
      const rows = childRows(parentJson, page, `sibling of ${hit.title}`, atFramework ? hit.url : undefined);
      siblings.push(...rows.filter(r => urlKey(r.url) !== urlKey(hit.url)));
    }
  }
  // WHY: parseSearchResult drops sample code under type: documentation, but topic sections list sample projects
  // (role sampleCode); without this filter they would leak into a documentation-only search.
  const keep = (r: SearchResult): boolean => !(opts.filterType === 'documentation' && r.type === 'sample-code');
  return { rows: [...children, ...siblings, ...related].filter(keep), failures };
}
