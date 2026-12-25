import { mkdir, open, readdir, unlink } from "node:fs/promises";
import path from "node:path";
import { AppError, ErrorType } from "../../types/error.js";
import { resolveCacheRoot } from "../../utils/cache-root.js";
import { CC_DOCS_REPORT_SLUG_MAX_CHARS, CC_DOCS_REPORTS_DIR_ENV, CC_DOCS_REPORTS_SUBDIR, REPORTS_CACHE_DIR_NAME } from "../../utils/constants.js";
import { logger } from "../../utils/logger.js";
const breadcrumbOf = (r) => [r.section.pageTitle, ...r.section.headingPath].join(" > ");
const newlinesIn = (text) => text.split("\n").length - 1;
function renderReport(input) {
  const lines = [
    `# Claude Code docs search: ${JSON.stringify(input.query)}`,
    "",
    `- llms-full.txt Last-Modified: ${input.lastModified ?? "not sent by the server"}`,
    `- ${input.bestMatchLine}`,
    `- ${input.usage}`,
    `- Pages kept by the page pass: ${input.recall.pageUrls.join(", ")}`,
    `- Pool: ${input.recall.poolSections} sections, ${input.recall.poolWindows} windows scored in ${input.recall.chunks} chunk(s); page pass rows: ${input.recall.pageRows}`,
    `- Reported sections: ${input.sections.length}`
  ];
  if (input.changelogPointer !== null) {
    lines.push("", input.changelogPointer);
  }
  const byPage = /* @__PURE__ */ new Map();
  for (const recalled of input.sections) {
    const group = byPage.get(recalled.section.pageUrl);
    if (group === void 0) {
      byPage.set(recalled.section.pageUrl, [recalled]);
    } else {
      group.push(recalled);
    }
  }
  const ranges = /* @__PURE__ */ new Map();
  for (const group of byPage.values()) {
    lines.push("", `## ${group[0].section.pageTitle}`);
    for (const recalled of group) {
      const { section, unit, bestWindow } = recalled;
      const blockStart = lines.length + 2;
      lines.push(
        "",
        `### ${breadcrumbOf(recalled)}`,
        `sectionId: ${section.id} | score: ${recalled.score.toFixed(3)} | best window: ${bestWindow.label}`,
        section.pageUrl,
        ""
      );
      const textStart = lines.length + 1;
      for (const line of unit.text.replace(/\n$/, "").split("\n")) {
        lines.push(line);
      }
      const offsetStart = bestWindow.range.start - unit.byteRange.start;
      const offsetEnd = bestWindow.range.end - unit.byteRange.start;
      const windowStartLine = textStart + newlinesIn(unit.text.slice(0, offsetStart));
      const windowEndLine = windowStartLine + newlinesIn(unit.text.slice(offsetStart, offsetEnd).replace(/\n+$/, ""));
      ranges.set(section.id, { block: { start: blockStart, end: lines.length }, bestWindow: { start: windowStartLine, end: windowEndLine } });
    }
  }
  return { text: lines.join("\n") + "\n", ranges };
}
function resolveReportsDir(env = process.env, dir, subdir = CC_DOCS_REPORTS_SUBDIR) {
  if (dir !== void 0 && dir !== "") {
    if (!path.isAbsolute(dir)) {
      throw new AppError({
        type: ErrorType.INVALID_INPUT,
        message: `reportsDir must be an absolute path, got ${JSON.stringify(dir)}.`,
        suggestions: ["Pass reportsDir as an absolute directory, or leave it out to use the default untracked folder."]
      });
    }
    return { dir, source: "call" };
  }
  const override = env[CC_DOCS_REPORTS_DIR_ENV];
  if (override !== void 0 && override !== "") {
    if (!path.isAbsolute(override)) {
      throw new AppError({
        type: ErrorType.INVALID_INPUT,
        message: `${CC_DOCS_REPORTS_DIR_ENV} must be an absolute path, got ${JSON.stringify(override)}.`,
        suggestions: [`Set ${CC_DOCS_REPORTS_DIR_ENV} to an absolute directory.`]
      });
    }
    return { dir: override, source: "env" };
  }
  const project = env.CLAUDE_PROJECT_DIR;
  if (project !== void 0 && project !== "") {
    return { dir: path.join(project, "reports_dev", subdir), source: "project-default" };
  }
  return { dir: path.join(resolveCacheRoot(env), REPORTS_CACHE_DIR_NAME, subdir), source: "tmp-default" };
}
function reportSlug(query) {
  const slug = query.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+/, "").slice(0, CC_DOCS_REPORT_SLUG_MAX_CHARS).replace(/-+$/, "");
  return slug === "" ? "query" : slug;
}
function reportTimestamp(now) {
  const pad = (n) => String(n).padStart(2, "0");
  const offsetMinutes = -now.getTimezoneOffset();
  const sign = offsetMinutes >= 0 ? "+" : "-";
  const abs = Math.abs(offsetMinutes);
  return `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}${sign}${pad(Math.floor(abs / 60))}${pad(abs % 60)}`;
}
const MAX_NAME_ATTEMPTS = 1e3;
async function writeNewFile(dir, stem, text) {
  for (let attempt = 1; attempt <= MAX_NAME_ATTEMPTS; attempt++) {
    const file = path.join(dir, attempt === 1 ? `${stem}.md` : `${stem}-${attempt}.md`);
    let handle;
    try {
      handle = await open(file, "wx");
    } catch (error) {
      if (error.code === "EEXIST") {
        continue;
      }
      throw error;
    }
    try {
      await handle.writeFile(text, "utf8");
    } catch (error) {
      await handle.close();
      await unlink(file);
      throw error;
    }
    await handle.close();
    return file;
  }
  throw new Error(`no free file name for ${stem}.md after ${MAX_NAME_ATTEMPTS} attempts`);
}
const CC_DOCS_REPORTS_KEEP = 50;
const REPORT_NAME = /^(\d{4})(\d{2})(\d{2})_(\d{2})(\d{2})(\d{2})([+-])(\d{2})(\d{2})-[a-z0-9][a-z0-9-]*\.md$/;
function reportNameInstant(name) {
  const m = REPORT_NAME.exec(name);
  if (m === null) {
    return null;
  }
  const [y, mo, d, h, mi, s] = m.slice(1, 7).map(Number);
  const offsetMinutes = (m[7] === "-" ? -1 : 1) * (Number(m[8]) * 60 + Number(m[9]));
  return Date.UTC(y, mo - 1, d, h, mi, s) - offsetMinutes * 6e4;
}
const writeSeq = (name) => Number(/-(\d+)\.md$/.exec(name)?.[1] ?? 1);
async function pruneReports(dir, keepFile, removeFile = unlink) {
  try {
    const entries = await readdir(dir, { withFileTypes: true });
    const others = entries.filter((e) => e.isFile() && path.join(dir, e.name) !== keepFile).map((e) => ({ name: e.name, instant: reportNameInstant(e.name) })).filter((e) => e.instant !== null).sort((a, b) => b.instant - a.instant || writeSeq(b.name) - writeSeq(a.name) || (a.name < b.name ? 1 : a.name > b.name ? -1 : 0));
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
async function ensureSelfIgnoring(dir) {
  let handle;
  try {
    handle = await open(path.join(dir, ".gitignore"), "wx");
  } catch (error) {
    if (error.code === "EEXIST") {
      return;
    }
    throw error;
  }
  try {
    await handle.writeFile("*\n", "utf8");
  } finally {
    await handle.close();
  }
}
async function writeSearchReport(input, opts = {}) {
  const rendered = renderReport(input);
  return { path: await writeReportText(input.query, rendered.text, opts), ranges: rendered.ranges };
}
async function writeReportText(query, text, opts = {}) {
  const { dir, source } = resolveReportsDir(opts.env, opts.dir);
  const stem = `${reportTimestamp(opts.now ?? /* @__PURE__ */ new Date())}-${reportSlug(query)}`;
  try {
    await mkdir(dir, { recursive: true });
    if (source === "project-default") {
      await ensureSelfIgnoring(dir);
    }
    const file = await writeNewFile(dir, stem, text);
    if (source === "project-default" || source === "tmp-default") {
      await pruneReports(dir, file, opts.removeFile);
    }
    return file;
  } catch (error) {
    throw new AppError({
      type: ErrorType.CACHE_ERROR,
      message: `Cannot write the search report in ${dir}: ${error instanceof Error ? error.message : String(error)}`,
      originalError: error instanceof Error ? error : void 0,
      suggestions: [`Set ${CC_DOCS_REPORTS_DIR_ENV} to an absolute directory the server can write to.`]
    });
  }
}
export {
  CC_DOCS_REPORTS_KEEP,
  REPORT_NAME,
  ensureSelfIgnoring,
  pruneReports,
  renderReport,
  reportSlug,
  reportTimestamp,
  resolveReportsDir,
  writeReportText,
  writeSearchReport
};
