/**
 * TRDD-FG8GXGEF Part 3c — the report file of search_claude_code_docs.
 *
 * Contract under test (design/specs/TRDD-FG8GXGEF-part3c-wire-search.md, with the coordinator corrections):
 * - directory order: APPLE_DOCS_MCP_REPORTS_DIR, then $CLAUDE_PROJECT_DIR/reports_dev/cc-docs-search, then <os tmpdir>/apple-docs-mcp/cc-docs-search;
 * - file name <local time with offset, no colon>-<slug>.md, an existing name gets -2, -3 (exclusive create, no overwrite, also under parallel writes);
 * - the report holds the FULL unit text of every reported section, code fence intact; pages ordered by their best section;
 * - the line ranges returned point at the section block and at its best window inside the file;
 * - a write failure fails the call and names APPLE_DOCS_MCP_REPORTS_DIR.
 *
 * Every test writes under a real temp directory (removed in afterEach); the repo reports/ folder is never touched.
 */

import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AppError, ErrorType } from '../../../src/types/error.js';
import {
  renderReport,
  reportSlug,
  reportTimestamp,
  resolveReportsDir,
  writeSearchReport,
  type ReportInput,
} from '../../../src/tools/cc-docs/cc-docs-report.js';
import { windowText } from '../../../src/tools/cc-docs/cc-docs-recall.js';
import { CC_DOCS_REPORTS_DIR_ENV } from '../../../src/utils/constants.js';
import { fakeRecalled } from './recalled-fixture.js';

const CODE_TEXT = '## Hooks\n\nIntro line.\n\n```json\n# not a heading, inside a fence\n{\n  "a": 1\n}\n```\n\nAfter fence.\nLast line.\n';
const FENCE_START = CODE_TEXT.indexOf('```json');
const FENCE_END = CODE_TEXT.indexOf('After fence.');

const s1 = fakeRecalled({ pageSlug: 'hooks', pageTitle: 'Hooks guide', headingPath: ['Hooks'], id: 'hooks--hooks', text: CODE_TEXT, score: 0.9, window: { start: FENCE_START, end: FENCE_END }, label: 'window 2/3' });
const s2 = fakeRecalled({ pageSlug: 'settings', pageTitle: 'Settings', headingPath: ['Scopes', 'User'], id: 'settings--scopes--user', text: '### User\n\nUser scope text.\n', score: 0.8 });
const s3 = fakeRecalled({ pageSlug: 'hooks', pageTitle: 'Hooks guide', headingPath: ['Events'], id: 'hooks--events', text: '## Events\n\nEvent text.', score: 0.7 });

const input = (over: Partial<ReportInput> = {}): ReportInput => ({
  query: 'how do hooks work',
  lastModified: 'Sat, 28 Nov 2026 10:00:00 GMT',
  bestMatchLine: 'Best match: strong (best score 0.900)',
  usage: 'Jev: 2 requests, 20 input tokens, $0.0002',
  recall: { pageUrls: ['https://code.claude.com/docs/en/hooks.md'], pageRows: 4, poolSections: 3, poolWindows: 3, chunks: 1 },
  sections: [s1, s2, s3],
  changelogPointer: null,
  ...over,
});

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), 'cc-docs-report-test-'));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe('renderReport', () => {
  it('writes the title, the header facts and the sections with the FULL unit text, a fenced code block intact', () => {
    const { text } = renderReport(input());
    const lines = text.split('\n');
    expect(lines[0]).toBe('# Claude Code docs search: "how do hooks work"');
    expect(text).toContain('- llms-full.txt Last-Modified: Sat, 28 Nov 2026 10:00:00 GMT');
    expect(text).toContain('- Best match: strong (best score 0.900)');
    expect(text).toContain('- Jev: 2 requests, 20 input tokens, $0.0002');
    expect(text).toContain('- Pool: 3 sections, 3 windows scored in 1 chunk(s); page pass rows: 4');
    expect(text).toContain(CODE_TEXT.replace(/\n$/, ''));
    expect(text.endsWith('\n')).toBe(true);
  });

  it('orders pages by their best section and sections by score inside a page', () => {
    const { text } = renderReport(input());
    const lines = text.split('\n');
    // A page heading is followed by a blank line and a section heading, a section heading by its sectionId line; the unit text has headings of its own, which must not count.
    const headings = lines.filter((l, i) => lines[i + 1]?.startsWith('sectionId: ') || (l.startsWith('## ') && lines[i + 2]?.startsWith('### ') && lines[i + 3]?.startsWith('sectionId: ')));
    expect(headings).toEqual(['## Hooks guide', '### Hooks guide > Hooks', '### Hooks guide > Events', '## Settings', '### Settings > Scopes > User']);
  });

  it('prints the sectionId, score and best window label line and the page URL under every section heading', () => {
    const { text } = renderReport(input());
    expect(text).toContain('### Hooks guide > Hooks\nsectionId: hooks--hooks | score: 0.900 | best window: window 2/3\nhttps://code.claude.com/docs/en/hooks.md\n');
  });

  it('carries the changelog pointer line only when given', () => {
    const pointer = 'Changelog: https://code.claude.com/docs/en/changelog.md matched in pass 1 (score 0.900).';
    expect(renderReport(input({ changelogPointer: pointer })).text).toContain(pointer);
    expect(renderReport(input()).text).not.toContain('Changelog:');
  });

  it('returns line ranges that point at the section block and at the lines of its best window', () => {
    const { text, ranges } = renderReport(input());
    const lines = text.split('\n');
    for (const s of [s1, s2, s3]) {
      const r = ranges.get(s.section.id)!;
      expect(r).toBeDefined();
      expect(lines[r.block.start - 1]).toBe(`### ${[s.section.pageTitle, ...s.section.headingPath].join(' > ')}`);
      expect(lines[r.block.start]).toContain(`sectionId: ${s.section.id} |`);
      // The block is the header (3 lines and a blank) then the unit text, to its last line.
      expect(lines.slice(r.block.start + 3, r.block.end).join('\n')).toBe(s.unit.text.replace(/\n$/, ''));
      const window = windowText(s, s.bestWindow).replace(/\n+$/, '');
      expect(lines.slice(r.bestWindow.start - 1, r.bestWindow.end).join('\n')).toBe(window);
    }
    // The fenced window of s1 starts at the fence line and ends at its closing fence.
    const r1 = ranges.get('hooks--hooks')!;
    expect(lines[r1.bestWindow.start - 1]).toBe('```json');
    expect(lines[r1.bestWindow.end - 1]).toBe('```');
  });
});

describe('resolveReportsDir', () => {
  const tmpDefault = path.join(os.homedir(), '.cache', 'docs-librarian-cache', 'reports', 'cc-docs-search');

  it('prefers the per-call dir, then APPLE_DOCS_MCP_REPORTS_DIR, then CLAUDE_PROJECT_DIR/reports_dev/cc-docs-search, then <cache root>/reports/cc-docs-search, and says which one chose', () => {
    expect(resolveReportsDir({ [CC_DOCS_REPORTS_DIR_ENV]: '/abs/override', CLAUDE_PROJECT_DIR: '/abs/project' }, '/abs/call')).toEqual({ dir: '/abs/call', source: 'call' });
    expect(resolveReportsDir({ [CC_DOCS_REPORTS_DIR_ENV]: '/abs/override', CLAUDE_PROJECT_DIR: '/abs/project' })).toEqual({ dir: '/abs/override', source: 'env' });
    expect(resolveReportsDir({ CLAUDE_PROJECT_DIR: '/abs/project' })).toEqual({ dir: path.join('/abs/project', 'reports_dev', 'cc-docs-search'), source: 'project-default' });
    expect(resolveReportsDir({})).toEqual({ dir: tmpDefault, source: 'tmp-default' });
    // Empty values count as unset.
    expect(resolveReportsDir({ [CC_DOCS_REPORTS_DIR_ENV]: '', CLAUDE_PROJECT_DIR: '' }, '')).toEqual({ dir: tmpDefault, source: 'tmp-default' });
  });

  it('never falls back to the working directory', () => {
    expect(resolveReportsDir({}).dir.startsWith(process.cwd())).toBe(false);
  });

  it('rejects a relative APPLE_DOCS_MCP_REPORTS_DIR and a relative per-call dir', () => {
    expect(() => resolveReportsDir({ [CC_DOCS_REPORTS_DIR_ENV]: 'relative/dir' })).toThrow(/absolute path/);
    expect(() => resolveReportsDir({}, 'relative/dir')).toThrow(/reportsDir must be an absolute path/);
  });
});

describe('reportSlug and reportTimestamp', () => {
  it('lowercases, turns runs of other characters into one dash, trims, caps at 60 characters and never returns an empty slug', () => {
    expect(reportSlug('How do Hooks work?!')).toBe('how-do-hooks-work');
    expect(reportSlug('  --a__b--  ')).toBe('a-b');
    expect(reportSlug('x'.repeat(100))).toBe('x'.repeat(60));
    // The cut must not leave a trailing dash.
    expect(reportSlug(`${'a'.repeat(59)} b`)).toBe('a'.repeat(59));
    expect(reportSlug('???')).toBe('query');
    expect(reportSlug('')).toBe('query');
  });

  it('formats local time as YYYYMMDD_HHMMSS followed by the signed offset without a colon', () => {
    const now = new Date(2026, 10, 29, 7, 5, 9);
    const stamp = reportTimestamp(now);
    expect(stamp).toMatch(/^20261129_070509[+-]\d{4}$/);
    const offset = -now.getTimezoneOffset();
    const expected = `${offset >= 0 ? '+' : '-'}${String(Math.floor(Math.abs(offset) / 60)).padStart(2, '0')}${String(Math.abs(offset) % 60).padStart(2, '0')}`;
    expect(stamp.slice(-5)).toBe(expected);
  });
});

describe('writeSearchReport', () => {
  const env = (): NodeJS.ProcessEnv => ({ [CC_DOCS_REPORTS_DIR_ENV]: dir });
  const now = new Date(2026, 10, 29, 7, 5, 9);

  it('creates the directory, names the file <stamp>-<slug>.md and writes exactly the rendered text', async () => {
    const nested = path.join(dir, 'a', 'b');
    const written = await writeSearchReport(input(), { env: { [CC_DOCS_REPORTS_DIR_ENV]: nested }, now });
    expect(path.dirname(written.path)).toBe(nested);
    expect(path.basename(written.path)).toBe(`${reportTimestamp(now)}-how-do-hooks-work.md`);
    expect(readFileSync(written.path, 'utf8')).toBe(renderReport(input()).text);
    expect(written.ranges.get('hooks--hooks')).toEqual(renderReport(input()).ranges.get('hooks--hooks'));
  });

  it('gives a name that exists the suffix -2, then -3, and keeps every earlier file untouched', async () => {
    const a = await writeSearchReport(input({ usage: 'first' }), { env: env(), now });
    const b = await writeSearchReport(input({ usage: 'second' }), { env: env(), now });
    const c = await writeSearchReport(input({ usage: 'third' }), { env: env(), now });
    const stem = `${reportTimestamp(now)}-how-do-hooks-work`;
    expect([a, b, c].map(w => path.basename(w.path))).toEqual([`${stem}.md`, `${stem}-2.md`, `${stem}-3.md`]);
    expect(readFileSync(a.path, 'utf8')).toContain('- first');
    expect(readFileSync(b.path, 'utf8')).toContain('- second');
    expect(readFileSync(c.path, 'utf8')).toContain('- third');
  });

  it('never overwrites under parallel writes of the same name: every write gets its own file with its own content', async () => {
    const written = await Promise.all([1, 2, 3, 4, 5].map(n => writeSearchReport(input({ usage: `writer ${n}` }), { env: env(), now })));
    expect(new Set(written.map(w => w.path)).size).toBe(5);
    expect(readdirSync(dir)).toHaveLength(5);
    written.forEach((w, i) => expect(readFileSync(w.path, 'utf8')).toContain(`- writer ${i + 1}`));
  });

  it('fails the call with a CACHE_ERROR that names APPLE_DOCS_MCP_REPORTS_DIR when the directory cannot be created', async () => {
    const blocker = path.join(dir, 'a-file');
    writeFileSync(blocker, 'x');
    const target = path.join(blocker, 'reports');
    const error = await writeSearchReport(input(), { env: { [CC_DOCS_REPORTS_DIR_ENV]: target }, now }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).type).toBe(ErrorType.CACHE_ERROR);
    expect((error as AppError).message).toContain(target);
    expect((error as AppError).suggestions?.join(' ')).toContain(CC_DOCS_REPORTS_DIR_ENV);
    expect(readdirSync(dir)).toEqual(['a-file']);
  });

  describe('the untracked default (user order 2026-12-03)', () => {
    const projectOf = (): string => mkdtempSync(path.join(os.tmpdir(), 'cc-docs-report-project-'));

    it('the project default creates a .gitignore holding exactly one asterisk line', async () => {
      const project = projectOf();
      try {
        const written = await writeSearchReport(input(), { env: { CLAUDE_PROJECT_DIR: project }, now });
        const folder = path.join(project, 'reports_dev', 'cc-docs-search');
        expect(path.dirname(written.path)).toBe(folder);
        expect(readFileSync(path.join(folder, '.gitignore'), 'utf8')).toBe('*\n');
      } finally {
        rmSync(project, { recursive: true, force: true });
      }
    });

    it('the env override and the per-call dir create no .gitignore', async () => {
      await writeSearchReport(input(), { env: env(), now });
      expect(existsSync(path.join(dir, '.gitignore'))).toBe(false);
      const callDir = path.join(dir, 'call');
      await writeSearchReport(input(), { env: {}, dir: callDir, now });
      expect(existsSync(path.join(callDir, '.gitignore'))).toBe(false);
    });

    it('an existing .gitignore in the project-default folder stays byte-identical', async () => {
      const project = projectOf();
      try {
        const folder = path.join(project, 'reports_dev', 'cc-docs-search');
        mkdirSync(folder, { recursive: true });
        const mine = 'keep-this\n!and-this';
        writeFileSync(path.join(folder, '.gitignore'), mine);
        await writeSearchReport(input(), { env: { CLAUDE_PROJECT_DIR: project }, now });
        expect(readFileSync(path.join(folder, '.gitignore'), 'utf8')).toBe(mine);
      } finally {
        rmSync(project, { recursive: true, force: true });
      }
    });

    it('goal: in a git repository the default report leaves git status empty', async () => {
      const project = projectOf();
      try {
        expect(spawnSync('git', ['init', '--quiet'], { cwd: project }).status).toBe(0);
        const written = await writeSearchReport(input(), { env: { CLAUDE_PROJECT_DIR: project }, now });
        expect(existsSync(written.path)).toBe(true);
        const status = spawnSync('git', ['status', '--porcelain', '--untracked-files=all'], { cwd: project, encoding: 'utf8' });
        expect(status.status).toBe(0);
        expect(status.stdout).toBe('');
      } finally {
        rmSync(project, { recursive: true, force: true });
      }
    });

    it('the per-call dir beats the env var; a relative per-call dir is an INVALID_INPUT error and writes nothing', async () => {
      const callDir = path.join(dir, 'call');
      const envDir = path.join(dir, 'env');
      const written = await writeSearchReport(input(), { env: { [CC_DOCS_REPORTS_DIR_ENV]: envDir }, dir: callDir, now });
      expect(path.dirname(written.path)).toBe(callDir);
      expect(existsSync(envDir)).toBe(false);
      const error = await writeSearchReport(input(), { env: env(), dir: 'relative/dir', now }).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(AppError);
      expect((error as AppError).type).toBe(ErrorType.INVALID_INPUT);
      expect((error as AppError).message).toMatch(/absolute path/);
      expect(readdirSync(dir)).toEqual(['call']);
    });
  });
});
