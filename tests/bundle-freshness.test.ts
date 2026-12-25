/**
 * The files under servers/apple-docs/ (index.js, the chunks it loads and the license text) are what users run, and
 * they are committed. This test rebuilds them into a temp dir and compares the whole file set byte for byte, so a src
 * change whose bundle was not rebuilt fails here instead of shipping stale code. It never writes to servers/ itself.
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '..');

/** Every file under dir, as sorted relative paths. */
const filesUnder = (dir: string): string[] =>
  readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name !== '.DS_Store')
    .map((entry) => path.relative(dir, path.join(entry.parentPath, entry.name)))
    .sort();

describe('committed plugin bundle', () => {
  it('is byte-identical to a fresh build of src/', () => {
    const tmp = mkdtempSync(path.join(tmpdir(), 'apple-docs-bundle-'));
    try {
      const build = spawnSync(
        process.execPath,
        [path.join(repoRoot, 'scripts', 'build-bundle.mjs'), '--outfile', path.join(tmp, 'index.js')],
        { cwd: repoRoot, encoding: 'utf8' },
      );
      if (build.status !== 0) {
        throw new Error(`bundle build failed (exit ${build.status}): ${build.stderr}`);
      }

      const committedDir = path.join(repoRoot, 'servers', 'apple-docs');
      const fresh = filesUnder(tmp);
      const committed = filesUnder(committedDir);
      // Both directions: a changed or missing file, and a leftover chunk of an older build.
      const stale = [...new Set([...fresh, ...committed])].filter(
        (name) =>
          !fresh.includes(name) ||
          !committed.includes(name) ||
          !readFileSync(path.join(tmp, name)).equals(readFileSync(path.join(committedDir, name))),
      );
      if (stale.length > 0) {
        throw new Error(
          `servers/apple-docs/${stale.join(', ')} differ from a fresh build: run \`pnpm build\` and commit the bundle`,
        );
      }
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  }, 240_000); // WHY 240s (was 60s): a full esbuild bundle build is CPU-bound and slows under load
});
