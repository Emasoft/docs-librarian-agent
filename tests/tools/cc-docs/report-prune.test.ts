/**
 * TRDD-A7SPO2N1 (M5) — the reports folder of search_claude_code_docs is pruned to the newest CC_DOCS_REPORTS_KEEP report files
 * after each write. Only exact report names are candidates; pruning is best-effort and never fails the write.
 *
 * Every test writes under a real temp directory (removed in afterEach).
 */

import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CC_DOCS_REPORTS_KEEP, pruneReports, reportTimestamp, writeSearchReport, type ReportInput } from '../../../src/tools/cc-docs/cc-docs-report.js';
import { CC_DOCS_REPORTS_DIR_ENV } from '../../../src/utils/constants.js';
import { fakeRecalled } from './recalled-fixture.js';

const input = (): ReportInput => ({
  query: 'prune me',
  lastModified: null,
  bestMatchLine: 'Best match: strong (best score 0.900)',
  usage: 'Jev: 1 request',
  recall: { pageUrls: [], pageRows: 1, poolSections: 1, poolWindows: 1, chunks: 1 },
  sections: [fakeRecalled({ pageSlug: 'hooks', pageTitle: 'Hooks', headingPath: ['Hooks'], id: 'hooks--hooks', text: '## Hooks\n\nText.\n', score: 0.9 })],
  changelogPointer: null,
});

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), 'cc-docs-prune-test-'));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

const env = (): NodeJS.ProcessEnv => ({ [CC_DOCS_REPORTS_DIR_ENV]: dir });
const fakeName = (n: number): string => `20260101_0000${String(n).padStart(2, '0')}+0100-fake-query.md`;

describe('report pruning', () => {
  it('keeps the newest 50 report files (the new one included) and never touches unrelated files', async () => {
    for (let n = 0; n < 55; n++) {
      writeFileSync(path.join(dir, fakeName(n)), 'old');
    }
    writeFileSync(path.join(dir, 'notes.md'), 'notes');
    writeFileSync(path.join(dir, '20260101_000000+0100-Fake-Slug.md'), 'near miss (uppercase)');
    mkdirSync(path.join(dir, '20260101_000001+0100-a-folder.md'));

    const written = await writeSearchReport(input(), { env: env(), now: new Date(2026, 11, 1, 12, 0, 0) });

    expect(CC_DOCS_REPORTS_KEEP).toBe(50);
    const files = readdirSync(dir);
    const reports = files.filter(f => /^\d{8}_\d{6}[+-]\d{4}-[a-z0-9-]+\.md$/.test(f) && f !== '20260101_000001+0100-a-folder.md');
    expect(reports).toHaveLength(50);
    expect(reports).toContain(path.basename(written.path));
    // the 49 newest of the 55 fakes survive (seconds 06..54), the 6 oldest (00..05) are gone
    for (let n = 6; n < 55; n++) {
      expect(reports).toContain(fakeName(n));
    }
    for (let n = 0; n < 6; n++) {
      expect(reports).not.toContain(fakeName(n));
    }
    expect(files).toContain('notes.md');
    expect(files).toContain('20260101_000000+0100-Fake-Slug.md');
    expect(existsSync(path.join(dir, '20260101_000001+0100-a-folder.md'))).toBe(true);
  });

  it('never deletes the report it just wrote, even when its name is older than every other', async () => {
    for (let n = 0; n < 55; n++) {
      writeFileSync(path.join(dir, fakeName(n)), 'old');
    }
    const written = await writeSearchReport(input(), { env: env(), now: new Date(2020, 0, 1, 0, 0, 0) });
    expect(existsSync(written.path)).toBe(true);
    expect(path.basename(written.path)).toContain(reportTimestamp(new Date(2020, 0, 1, 0, 0, 0)));
    expect(readdirSync(dir)).toHaveLength(50);
  });

  it('does not fail the write when a prune delete fails', async () => {
    for (let n = 0; n < 55; n++) {
      writeFileSync(path.join(dir, fakeName(n)), 'old');
    }
    const removeFile = jest.fn().mockRejectedValue(new Error('EPERM simulated'));
    const written = await writeSearchReport(input(), { env: env(), now: new Date(2026, 11, 1, 12, 0, 0), removeFile });
    expect(existsSync(written.path)).toBe(true);
    expect(removeFile).toHaveBeenCalled();
    expect(readdirSync(dir)).toHaveLength(56);
  });

  it('treats a same-second <stem>-2.md as newer than <stem>.md: the plain name is pruned first', async () => {
    const stem = '20260101_000000+0100-same-second';
    writeFileSync(path.join(dir, `${stem}.md`), 'first write');
    for (let n = 2; n <= 50; n++) {
      writeFileSync(path.join(dir, `${stem}-${n}.md`), 'later write');
    }
    await writeSearchReport(input(), { env: env(), now: new Date(2026, 11, 1, 12, 0, 0) });
    const files = readdirSync(dir);
    expect(files).toHaveLength(50);
    expect(files).not.toContain(`${stem}.md`);
    expect(files).toContain(`${stem}-2.md`);
  });

  it('resolves without throwing when the folder cannot be listed', async () => {
    await expect(pruneReports(path.join(dir, 'does-not-exist'), path.join(dir, 'x.md'))).resolves.toBeUndefined();
  });
});
