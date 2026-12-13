/**
 * TRDD-FG8GXGEF Part 3c — the report file of search_claude_code_docs.
 *
 * The search tool returns a SHORT inline answer and writes everything else here: one Markdown file with the FULL text of
 * every reported section (code fences intact, never truncated), so the caller reads or greps the file instead of receiving
 * 50,000 characters inline. The writer returns, per section, the 1-based line range of its block and of its best window
 * inside the file, which the inline output prints so the caller can read exactly those lines.
 *
 * A write failure fails the call: a result whose report cannot be read would be a silent loss.
 */

import { mkdir, open, readdir, unlink } from 'node:fs/promises';
import path from 'node:path';
import { AppError, ErrorType } from '../../types/error.js';
import { resolveCacheRoot } from '../../utils/cache-root.js';
import { CC_DOCS_REPORT_SLUG_MAX_CHARS, CC_DOCS_REPORTS_DIR_ENV, CC_DOCS_REPORTS_SUBDIR, REPORTS_CACHE_DIR_NAME } from '../../utils/constants.js';
import { logger } from '../../utils/logger.js';
import type { RecallResult, RecalledSection } from './cc-docs-recall.js';

/** A 1-based inclusive line range inside the report file. */
export interface LineRange {
  start: number;
  end: number;
}

export interface SectionRanges {
  /** From the section's `###` heading line to the last line of its text. */
  block: LineRange;
  /** The lines of the section text its best-scoring window covers. */
  bestWindow: LineRange;
}

export interface ReportInput {
  query: string;
  /** Last-Modified of llms-full.txt, null when the server sent none. */
  lastModified: string | null;
  /** The `Best match: ...` line (shared with the inline output). */
  bestMatchLine: string;
  /** The one-line Jev cost of both passes. */
  usage: string;
  recall: Pick<RecallResult, 'pageUrls' | 'pageRows' | 'poolSections' | 'poolWindows' | 'chunks'>;
  /** The reported sections in global score order. */
  sections: RecalledSection[];
  /** The changelog pointer line, or null when the changelog did not match. */
  changelogPointer: string | null;
}

export interface RenderedReport {
  text: string;
  /** Keyed by sectionId (unique across pages: it starts with the page slug). */
  ranges: Map<string, SectionRanges>;
}

const breadcrumbOf = (r: RecalledSection): string => [r.section.pageTitle, ...r.section.headingPath].join(' > ');
const newlinesIn = (text: string): number => text.split('\n').length - 1;

/** The Markdown of the report and the line ranges of every section in it. Pure: no clock, no disk. */
export function renderReport(input: ReportInput): RenderedReport {
  const lines: string[] = [
    `# Claude Code docs search: ${JSON.stringify(input.query)}`,
    '',
    `- llms-full.txt Last-Modified: ${input.lastModified ?? 'not sent by the server'}`,
    `- ${input.bestMatchLine}`,
    `- ${input.usage}`,
    `- Pages kept by the page pass: ${input.recall.pageUrls.join(', ')}`,
    `- Pool: ${input.recall.poolSections} sections, ${input.recall.poolWindows} windows scored in ${input.recall.chunks} chunk(s); page pass rows: ${input.recall.pageRows}`,
    `- Reported sections: ${input.sections.length}`,
  ];
  if (input.changelogPointer !== null) {
    lines.push('', input.changelogPointer);
  }
  // Pages in the order of their best section (the sections arrive in score order, so the first one of a page is its best).
  const byPage = new Map<string, RecalledSection[]>();
  for (const recalled of input.sections) {
    const group = byPage.get(recalled.section.pageUrl);
    if (group === undefined) {
      byPage.set(recalled.section.pageUrl, [recalled]);
    } else {
      group.push(recalled);
    }
  }
  const ranges = new Map<string, SectionRanges>();
  for (const group of byPage.values()) {
    lines.push('', `## ${group[0].section.pageTitle}`);
    for (const recalled of group) {
      const { section, unit, bestWindow } = recalled;
      const blockStart = lines.length + 2;
      lines.push(
        '',
        `### ${breadcrumbOf(recalled)}`,
        `sectionId: ${section.id} | score: ${recalled.score.toFixed(3)} | best window: ${bestWindow.label}`,
        section.pageUrl,
        '',
      );
      // WHY only one trailing newline is dropped: it is the line terminator of the unit's last line, and keeping it would render a spurious empty line; every other character of the unit text, code fences included, is written as it is.
      const textStart = lines.length + 1;
      for (const line of unit.text.replace(/\n$/, '').split('\n')) {
        lines.push(line);
      }
      const offsetStart = bestWindow.range.start - unit.byteRange.start;
      const offsetEnd = bestWindow.range.end - unit.byteRange.start;
      const windowStartLine = textStart + newlinesIn(unit.text.slice(0, offsetStart));
      // WHY the trailing newlines are trimmed before counting: a window that ends with a line break does not cover the next line.
      const windowEndLine = windowStartLine + newlinesIn(unit.text.slice(offsetStart, offsetEnd).replace(/\n+$/, ''));
      ranges.set(section.id, { block: { start: blockStart, end: lines.length }, bestWindow: { start: windowStartLine, end: windowEndLine } });
    }
  }
  return { text: lines.join('\n') + '\n', ranges };
}

/** Which rule chose the reports directory (the precedence order of resolveReportsDir). */
export type ReportsDirSource = 'call' | 'env' | 'project-default' | 'tmp-default';

/**
 * The reports directory and which rule chose it: the per-call `dir` (the reportsDir argument), else the env var, else
 * $CLAUDE_PROJECT_DIR/reports_dev/cc-docs-search, else <cache root>/reports/cc-docs-search (cache root: DOCS_LIBRARIAN_CACHE_DIR, else ~/.cache/docs-librarian-cache). An empty value counts as unset.
 * WHY the source is returned: only the project default sits inside the user's repository, so only it gets the self-ignoring .gitignore.
 */
export function resolveReportsDir(
  env: NodeJS.ProcessEnv = process.env,
  dir?: string,
  // The two default folders end in this name; the command line saves images under its own.
  subdir: string = CC_DOCS_REPORTS_SUBDIR,
): { dir: string; source: ReportsDirSource } {
  if (dir !== undefined && dir !== '') {
    if (!path.isAbsolute(dir)) {
      throw new AppError({
        type: ErrorType.INVALID_INPUT,
        message: `reportsDir must be an absolute path, got ${JSON.stringify(dir)}.`,
        suggestions: ['Pass reportsDir as an absolute directory, or leave it out to use the default untracked folder.'],
      });
    }
    return { dir, source: 'call' };
  }
  const override = env[CC_DOCS_REPORTS_DIR_ENV];
  if (override !== undefined && override !== '') {
    if (!path.isAbsolute(override)) {
      throw new AppError({
        type: ErrorType.INVALID_INPUT,
        message: `${CC_DOCS_REPORTS_DIR_ENV} must be an absolute path, got ${JSON.stringify(override)}.`,
        suggestions: [`Set ${CC_DOCS_REPORTS_DIR_ENV} to an absolute directory.`],
      });
    }
    return { dir: override, source: 'env' };
  }
  const project = env.CLAUDE_PROJECT_DIR;
  if (project !== undefined && project !== '') {
    // WHY reports_dev, not reports: a search report is raw tool output, and reports/ is git-tracked and holds final reports
    // only (user decision 2026-11-29, TRDD-H3VP70MY).
    return { dir: path.join(project, 'reports_dev', subdir), source: 'project-default' };
  }
  // WHY not process.cwd(): an MCP server's working directory may be a plugin cache that an update wipes.
  return { dir: path.join(resolveCacheRoot(env), REPORTS_CACHE_DIR_NAME, subdir), source: 'tmp-default' };
}

/** The query lowercased, every run of characters outside [a-z0-9] one `-`, trimmed, at most CC_DOCS_REPORT_SLUG_MAX_CHARS; empty becomes `query`. */
export function reportSlug(query: string): string {
  const slug = query
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+/, '')
    .slice(0, CC_DOCS_REPORT_SLUG_MAX_CHARS)
    .replace(/-+$/, '');
  return slug === '' ? 'query' : slug;
}

/** Local time with the offset and no colon: YYYYMMDD_HHMMSS±HHMM (a colon breaks Windows filenames). */
export function reportTimestamp(now: Date): string {
  const pad = (n: number): string => String(n).padStart(2, '0');
  const offsetMinutes = -now.getTimezoneOffset();
  const sign = offsetMinutes >= 0 ? '+' : '-';
  const abs = Math.abs(offsetMinutes);
  return `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}${sign}${pad(Math.floor(abs / 60))}${pad(abs % 60)}`;
}

const MAX_NAME_ATTEMPTS = 1000;

/**
 * Write `text` to a NEW file named <stem>.md, <stem>-2.md, ... in `dir`. WHY exclusive create (flag wx) and not check-then-rename:
 * two searches of the same query in the same second would otherwise both pass the existence check and one would overwrite the
 * other; with wx the operating system picks exactly one winner and the loser moves to the next suffix.
 */
async function writeNewFile(dir: string, stem: string, text: string): Promise<string> {
  for (let attempt = 1; attempt <= MAX_NAME_ATTEMPTS; attempt++) {
    const file = path.join(dir, attempt === 1 ? `${stem}.md` : `${stem}-${attempt}.md`);
    let handle;
    try {
      handle = await open(file, 'wx');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'EEXIST') {
        continue;
      }
      throw error;
    }
    try {
      await handle.writeFile(text, 'utf8');
    } catch (error) {
      // A partial report would look complete to a reader: remove it, then fail.
      await handle.close();
      await unlink(file);
      throw error;
    }
    await handle.close();
    return file;
  }
  throw new Error(`no free file name for ${stem}.md after ${MAX_NAME_ATTEMPTS} attempts`);
}

export interface WriteReportOptions {
  env?: NodeJS.ProcessEnv;
  /** The per-call reportsDir argument: an absolute folder, wins over the env var and both defaults. */
  dir?: string;
  now?: Date;
  /** Test seam: removes one pruned report file; defaults to fs unlink. */
  removeFile?: (file: string) => Promise<void>;
}

/**
 * How many report files the reports folder keeps. WHY (TRDD-A7SPO2N1): every search writes one new file of up to
 * 4 x maxResults full sections, so the folder grew without bound.
 */
export const CC_DOCS_REPORTS_KEEP = 50;

/** The exact name this tool writes: <YYYYMMDD_HHMMSS±HHMM>-<slug>[-<n>].md (slug from reportSlug: [a-z0-9-], never empty). Exported for the age sweep (src/utils/cache-sweep.ts), which deletes only files with this name in the project default folder. */
export const REPORT_NAME = /^(\d{4})(\d{2})(\d{2})_(\d{2})(\d{2})(\d{2})([+-])(\d{2})(\d{2})-[a-z0-9][a-z0-9-]*\.md$/;

/** The instant (UTC ms) the name's local timestamp + offset denotes, or null when the name is not a report name. */
function reportNameInstant(name: string): number | null {
  const m = REPORT_NAME.exec(name);
  if (m === null) {
    return null;
  }
  const [y, mo, d, h, mi, s] = m.slice(1, 7).map(Number);
  const offsetMinutes = (m[7] === '-' ? -1 : 1) * (Number(m[8]) * 60 + Number(m[9]));
  return Date.UTC(y, mo - 1, d, h, mi, s) - offsetMinutes * 60_000;
}

/** The same-second collision suffix of a report name (<stem>-2.md is 2); a name without one is the first write, 1. */
const writeSeq = (name: string): number => Number(/-(\d+)\.md$/.exec(name)?.[1] ?? 1);

/**
 * Delete the oldest report files of the folder beyond the newest CC_DOCS_REPORTS_KEEP. Only regular files whose name matches the
 * exact report name pattern are candidates; order is the timestamp in the name (every candidate has one, so no mtime fallback is
 * needed), ties broken by collision suffix then name. keepFile (the report just written) is never deleted and counts toward the kept total.
 * Best-effort: every failure is logged, never thrown.
 */
export async function pruneReports(dir: string, keepFile: string, removeFile: (file: string) => Promise<void> = unlink): Promise<void> {
  try {
    const entries = await readdir(dir, { withFileTypes: true });
    const others = entries
      .filter(e => e.isFile() && path.join(dir, e.name) !== keepFile)
      .map(e => ({ name: e.name, instant: reportNameInstant(e.name) }))
      .filter((e): e is { name: string; instant: number } => e.instant !== null)
      // WHY the suffix tie-break: within one second <stem>.md is the first write and <stem>-2.md a later one, but a plain name sort puts '.md' above '-2.md'.
      .sort((a, b) => b.instant - a.instant || writeSeq(b.name) - writeSeq(a.name) || (a.name < b.name ? 1 : a.name > b.name ? -1 : 0));
    for (const old of others.slice(CC_DOCS_REPORTS_KEEP - 1)) {
      try {
        await removeFile(path.join(dir, old.name));
      } catch (error) {
        logger.warn(`cc-docs report prune: cannot delete ${old.name} (${error instanceof Error ? error.message : String(error)})`);
      }
    }
  } catch (error) {
    logger.warn(`cc-docs report prune: cannot list ${dir} (${error instanceof Error ? error.message : String(error)})`);
  }
}

/**
 * Make the project-default folder ignore itself: create <dir>/.gitignore holding `*` unless one already exists (never modified).
 * WHY: that folder sits inside the user's project, whose .gitignore may not cover reports_dev/, so the folder ignores itself
 * (user order 2026-12-03: by default a search report must land in an untracked folder). An explicit dir (reportsDir argument or
 * the env var) is left trackable on purpose, and the tmp default is outside any project. Exclusive create (wx), so a concurrent
 * search or an existing file is never overwritten. pruneReports cannot delete it: REPORT_NAME needs a timestamp and the .md suffix.
 */
export async function ensureSelfIgnoring(dir: string): Promise<void> {
  let handle;
  try {
    handle = await open(path.join(dir, '.gitignore'), 'wx');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') {
      return;
    }
    throw error;
  }
  try {
    await handle.writeFile('*\n', 'utf8');
  } finally {
    await handle.close();
  }
}

/** Render and write the report; returns its absolute path and the section line ranges. Any failure throws (no inline answer without a readable report). */
export async function writeSearchReport(input: ReportInput, opts: WriteReportOptions = {}): Promise<{ path: string; ranges: Map<string, SectionRanges> }> {
  const rendered = renderReport(input);
  return { path: await writeReportText(input.query, rendered.text, opts), ranges: rendered.ranges };
}

/** Write one report of a search to its folder (see resolveReportsDir) and return its absolute path. */
export async function writeReportText(query: string, text: string, opts: WriteReportOptions = {}): Promise<string> {
  const { dir, source } = resolveReportsDir(opts.env, opts.dir);
  const stem = `${reportTimestamp(opts.now ?? new Date())}-${reportSlug(query)}`;
  try {
    await mkdir(dir, { recursive: true });
    if (source === 'project-default') {
      await ensureSelfIgnoring(dir);
    }
    const file = await writeNewFile(dir, stem, text);
    // WHY only the two default folders are pruned: an explicit folder (the reportsDir argument or the env var, for example a tracked
    // reports/ folder) can hold development reports whose names match REPORT_NAME, and pruning would delete them. Never prune it.
    if (source === 'project-default' || source === 'tmp-default') {
      await pruneReports(dir, file, opts.removeFile);
    }
    return file;
  } catch (error) {
    throw new AppError({
      type: ErrorType.CACHE_ERROR,
      message: `Cannot write the search report in ${dir}: ${error instanceof Error ? error.message : String(error)}`,
      originalError: error instanceof Error ? error : undefined,
      suggestions: [`Set ${CC_DOCS_REPORTS_DIR_ENV} to an absolute directory the server can write to.`],
    });
  }
}
