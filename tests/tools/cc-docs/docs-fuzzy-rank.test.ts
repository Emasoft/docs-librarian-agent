/**
 * TRDD-FG8GXGEF — docs fuzzy ranker: field-weighted BM25 with prefix and typo tolerance.
 *
 * The corpus is a small hand-made copy of the real shape (title, file name, index summary, topic path, headings); the
 * plugin loading page keeps its real property that matters: its summary has NO dependency word, only its H3 headings do.
 * Pure function, no I/O.
 */

import { rankDocsPages, rankDocsSections, type RankablePage, type RankableSection } from '../../../src/tools/cc-docs/docs-fuzzy-rank.js';

const page = (slug: string, title: string, summary: string, topic: string, headings: [2 | 3 | 4, string][]): RankablePage & { url: string } => ({
  url: `https://code.claude.com/docs/en/${slug}.md`,
  slug: slug.split('/').pop() ?? slug,
  title,
  summary,
  topicPaths: [topic],
  headings: headings.map(([level, text]) => ({ level, text })),
});

const PAGES = [
  page('errors', 'Error reference', 'Look up Claude Code runtime error messages with what each one means and how to fix it.', 'Reference', [[2, 'Authentication errors'], [2, 'Network errors']]),
  page('plugins/install', 'Install and manage plugins', 'Install Claude Code plugins from a marketplace on any surface you use, choose an install scope, and update or remove them later.', 'Plugins', [[2, 'Install a plugin'], [2, 'Update a plugin']]),
  page('plugins/components', 'Add components to a plugin', 'Add skills, hooks, MCP servers, and other component types to a Claude Code plugin, with an example that validates for each.', 'Plugins', [[2, 'Add a hook'], [3, 'Install dependencies into the data directory']]),
  page('plugins/dependencies', 'Plugin dependencies', 'Declare the plugins your plugin depends on, with version ranges such as ^1.2, and see how Claude Code installs, resolves, and prunes them.', 'Plugins', [[2, 'Declare a dependency'], [2, 'Version ranges']]),
  page('plugins/loading', 'Plugin loading reference', 'Trace where Claude Code loads each plugin from, which settings file decides whether it loads, and why an update changed nothing.', 'Plugins', [[2, 'Where plugins load from'], [3, 'Node.js package dependencies'], [3, 'Persistent data directory']]),
  page('hooks', 'Hooks reference', 'Reference for Claude Code hook events, configuration schema, JSON input/output formats, exit codes, and async hooks.', 'Reference', [[2, 'Hook events'], [2, 'Exit codes']]),
  page('memory', 'How Claude remembers your project', 'Give Claude persistent instructions with CLAUDE.md files and let it save learnings across sessions.', 'Configuration', [[2, 'CLAUDE.md files'], [2, 'Auto memory']]),
  page('quickstart', 'Quickstart', 'Learn how to set up and use Claude Code.', 'Getting started', [[2, 'Step 1: Install Claude Code'], [2, 'Step 2: Log in']]),
];

const LONG_QUERY = 'a way to configure the dependencies of a claude code plugin, including node modules or rust libs, to be automatically installed in the CLAUDE_PLUGIN_DATA folder';

const urls = (query: string, k: number): string[] => rankDocsPages(query, PAGES, k).map(r => r.page.url);

describe('TRDD-FG8GXGEF — rankDocsPages', () => {
  it('puts plugins/loading in the top 3 for the long natural-language query although its summary has no dependency word', () => {
    expect(PAGES[4].summary).not.toMatch(/depend/i);
    expect(urls(LONG_QUERY, 3)).toContain('https://code.claude.com/docs/en/plugins/loading.md');
  });

  it('finds a page by a word that only its heading holds', () => {
    expect(urls('Node.js package dependencies', 1)).toEqual(['https://code.claude.com/docs/en/plugins/loading.md']);
  });

  it('tolerates a typo of one edit (dependancies)', () => {
    const ranked = urls('dependancies', 8);
    expect(ranked.slice(0, 3).sort()).toEqual([
      'https://code.claude.com/docs/en/plugins/components.md',
      'https://code.claude.com/docs/en/plugins/dependencies.md',
      'https://code.claude.com/docs/en/plugins/loading.md',
    ]);
  });

  it('matches a prefix (hook finds hooks and the hooks page)', () => {
    expect(urls('hook', 1)).toEqual(['https://code.claude.com/docs/en/hooks.md']);
  });

  it('matches the file name, which the title does not repeat', () => {
    expect(urls('quickstart', 1)).toEqual(['https://code.claude.com/docs/en/quickstart.md']);
    const withSlug = [{ ...PAGES[0], slug: 'troubleshoot-installation', title: 'Fixing problems' }, PAGES[7]];
    expect(rankDocsPages('troubleshoot installation', withSlug, 2)[0].page.slug).toBe('troubleshoot-installation');
  });

  it('returns only the pages that match the term (the memory page, by title and heading)', () => {
    const ranked = rankDocsPages('memory', PAGES, 8);
    expect(ranked[0].page.slug).toBe('memory');
    expect(ranked).toHaveLength(1);
  });

  it('reports covered and total query terms', () => {
    const [top] = rankDocsPages('plugin dependencies node', PAGES, 1);
    expect(top.total).toBe(3);
    expect(top.covered).toBe(3);
    expect(top.page.slug).toBe('loading');
  });

  it('never returns a page that matches no term, and returns at most k', () => {
    expect(rankDocsPages('zzzzqqqq', PAGES, 5)).toEqual([]);
    expect(rankDocsPages('plugin', PAGES, 2)).toHaveLength(2);
  });

  it('returns [] for a query with no usable term, an empty corpus, or k <= 0', () => {
    expect(rankDocsPages('the and of', PAGES, 5)).toEqual([]);
    expect(rankDocsPages('plugin', [], 5)).toEqual([]);
    expect(rankDocsPages('plugin', PAGES, 0)).toEqual([]);
  });

  it('breaks score ties by input order', () => {
    const twin = (slug: string): RankablePage => ({ slug, title: 'Same title', summary: undefined, topicPaths: [], headings: [] });
    const ranked = rankDocsPages('same title', [twin('a'), twin('b'), twin('c')], 3);
    expect(ranked.map(r => r.page.slug)).toEqual(['a', 'b', 'c']);
  });

  it('is deterministic', () => {
    expect(rankDocsPages(LONG_QUERY, PAGES, 8)).toEqual(rankDocsPages(LONG_QUERY, PAGES, 8));
  });
});

const section = (id: string, headingPath: string[], body: string): RankableSection & { id: string } => ({
  id,
  pageTitle: 'Some page',
  slug: 'some-page',
  summary: undefined,
  topicPaths: [],
  headingPath,
  body,
});

describe('TRDD-FG8GXGEF Part 1b — rankDocsSections', () => {
  it('finds a section by a word that only its body holds', () => {
    const sections = [
      section('a', ['Install'], 'Run the installer and wait for the prompt.'),
      section('b', ['Configure'], 'Set the environment variable persistdir to a folder.'),
      section('c', ['Update'], 'Update the tool.'),
    ];
    const ranked = rankDocsSections('persistdir', sections, 5);
    expect(ranked.map(r => r.section.id)).toEqual(['b']);
    expect(ranked[0].covered).toBe(1);
    expect(ranked[0].total).toBe(1);
  });


  it('splits an identifier like CLAUDE_PLUGIN_DATA into three terms and counts a section covering all of them', () => {
    const sections = [
      section('all', ['Data'], 'Set CLAUDE_PLUGIN_DATA to a folder.'),
      section('one', ['Data'], 'The plugin keeps nothing there.'),
    ];
    const [top, second] = rankDocsSections('CLAUDE_PLUGIN_DATA', sections, 5);
    expect(top.section.id).toBe('all');
    expect(top.total).toBe(3);
    expect(top.covered).toBe(3);
    expect(second.section.id).toBe('one');
    expect(second.covered).toBeLessThan(3);
  });
  it('ranks a heading hit above a body hit when the bodies have the same length', () => {
    const inHeading = section('heading', ['Widgets'], 'xxxxxxx bbbb cccc dddd');
    const inBody = section('body', ['General'], 'widgets bbbb cccc dddd');
    expect(inHeading.body.length).toBe(inBody.body.length);
    expect(rankDocsSections('widgets', [inBody, inHeading], 2).map(r => r.section.id)).toEqual(['heading', 'body']);
  });

  it('counts a parent heading in the heading path as a heading hit', () => {
    const child = section('child', ['Parent topic', 'Child'], 'text one two');
    const other = section('other', ['Elsewhere'], 'text one two');
    expect(rankDocsSections('parent', [other, child], 2).map(r => r.section.id)).toEqual(['child']);
  });

  it('returns [] for an empty query, a query with no usable term, an empty corpus, or k <= 0', () => {
    const sections = [section('a', ['Install'], 'text')];
    expect(rankDocsSections('', sections, 5)).toEqual([]);
    expect(rankDocsSections('the and of', sections, 5)).toEqual([]);
    expect(rankDocsSections('install', [], 5)).toEqual([]);
    expect(rankDocsSections('install', sections, 0)).toEqual([]);
  });

  it('never returns a section that matches no term, and returns at most k', () => {
    const sections = [section('a', ['Install'], 'one'), section('b', ['Install more'], 'two'), section('c', ['Other'], 'three')];
    expect(rankDocsSections('zzzzqqqq', sections, 5)).toEqual([]);
    expect(rankDocsSections('install', sections, 1)).toHaveLength(1);
  });
});
