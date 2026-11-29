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

import { mkdir, open, unlink } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { AppError, ErrorType } from '../../types/error.js';
import { CC_DOCS_REPORT_SLUG_MAX_CHARS, CC_DOCS_REPORTS_DIR_ENV, CC_DOCS_REPORTS_SUBDIR } from '../../utils/constants.js';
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

/** The reports directory: the env var, else $CLAUDE_PROJECT_DIR/reports_dev/cc-docs-search, else <os tmpdir>/apple-docs-mcp/cc-docs-search. */
export function resolveReportsDir(env: NodeJS.ProcessEnv = process.env): string {
  const override = env[CC_DOCS_REPORTS_DIR_ENV];
  if (override !== undefined && override !== '') {
    if (!path.isAbsolute(override)) {
      throw new AppError({
        type: ErrorType.INVALID_INPUT,
        message: `${CC_DOCS_REPORTS_DIR_ENV} must be an absolute path, got ${JSON.stringify(override)}.`,
        suggestions: [`Set ${CC_DOCS_REPORTS_DIR_ENV} to an absolute directory.`],
      });
    }
    return override;
  }
  const project = env.CLAUDE_PROJECT_DIR;
  if (project !== undefined && project !== '') {
    // WHY reports_dev, not reports: a search report is raw tool output, and reports/ is git-tracked and holds final reports
    // only (user decision 2026-11-29, TRDD-H3VP70MY).
    return path.join(project, 'reports_dev', CC_DOCS_REPORTS_SUBDIR);
  }
  // WHY not process.cwd(): an MCP server's working directory may be a plugin cache that an update wipes.
  return path.join(os.tmpdir(), 'apple-docs-mcp', CC_DOCS_REPORTS_SUBDIR);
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
  now?: Date;
}

/** Render and write the report; returns its absolute path and the section line ranges. Any failure throws (no inline answer without a readable report). */
export async function writeSearchReport(input: ReportInput, opts: WriteReportOptions = {}): Promise<{ path: string; ranges: Map<string, SectionRanges> }> {
  const rendered = renderReport(input);
  const dir = resolveReportsDir(opts.env);
  const stem = `${reportTimestamp(opts.now ?? new Date())}-${reportSlug(input.query)}`;
  try {
    await mkdir(dir, { recursive: true });
    const file = await writeNewFile(dir, stem, rendered.text);
    return { path: file, ranges: rendered.ranges };
  } catch (error) {
    throw new AppError({
      type: ErrorType.CACHE_ERROR,
      message: `Cannot write the search report in ${dir}: ${error instanceof Error ? error.message : String(error)}`,
      originalError: error instanceof Error ? error : undefined,
      suggestions: [`Set ${CC_DOCS_REPORTS_DIR_ENV} to an absolute directory the server can write to.`],
    });
  }
}
