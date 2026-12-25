#!/usr/bin/env node
/**
 * Builds the JavaScript that the plugin ships and runs, in servers/apple-docs/: one file for each module of src/ that
 * index.ts loads, in the same folders. bin/docs-librarian starts index.js.
 *
 * Why it is built this way:
 * - Claude Code does not install dependencies for this plugin, so the output may import only its own files and Node
 *   builtins. The build stops at any other import. WHY no library is bundled instead: one file of 38,000 lines did not
 *   finish in the pre-commit bug scan within 58 minutes, and the libraries' own findings failed the release checks and
 *   could not be fixed here (2026-12-25, TRDD-OTFCMOYK).
 * - One file per module, not one bundle: a change shows in the diff of its own file, and the scans stay fast.
 * - No sourcemap and no minify: the output is committed, reviewable and the same on every machine.
 *   tests/bundle-freshness.test.ts fails when it is stale.
 *
 * Usage: node scripts/build-bundle.mjs [--outdir <new or empty folder>]
 * servers/apple-docs/ is replaced as a whole, so a file of a deleted module does not stay behind.
 */
import { chmodSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { isBuiltin } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const shippedDir = path.join(root, 'servers', 'apple-docs');
const args = process.argv.slice(2);
if (args.length > 0 && !(args.length === 2 && args[0] === '--outdir')) {
  throw new Error('usage: node scripts/build-bundle.mjs [--outdir <new or empty folder>]');
}
const outdir = args.length > 0 ? path.resolve(args[1]) : shippedDir;
if (outdir !== shippedDir && existsSync(outdir) && readdirSync(outdir).length > 0) {
  throw new Error(`${outdir} is not empty`);
}

const shared = {
  absWorkingDir: root,
  outdir,
  write: false,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  logLevel: 'warning',
};

// Bundling in memory lists the modules the entry point loads and what they import from outside src/.
const { metafile } = await build({ ...shared, entryPoints: ['src/index.ts'], bundle: true, packages: 'external', metafile: true });
const modules = Object.entries(metafile.inputs);
const foreign = modules.flatMap(([file, { imports }]) => [
  ...(file.startsWith('src/') && file.endsWith('.ts') ? [] : [file]),
  ...imports.filter((item) => item.external && !isBuiltin(item.path)).map((item) => `${file} imports ${item.path}`),
]);
if (foreign.length > 0) {
  throw new Error(`the shipped files may load only src/ modules and Node builtins: ${foreign.join(', ')}`);
}

const { outputFiles } = await build({ ...shared, entryPoints: modules.map(([file]) => file), outbase: 'src' });
// Everything above ran in memory, so a failed run leaves the old output in place.
rmSync(outdir, { recursive: true, force: true });
for (const file of outputFiles) {
  mkdirSync(path.dirname(file.path), { recursive: true });
  writeFileSync(file.path, file.contents);
}
// index.js is meant to be executable (tracked 100755), so the mode is set explicitly.
chmodSync(path.join(outdir, 'index.js'), 0o755);
