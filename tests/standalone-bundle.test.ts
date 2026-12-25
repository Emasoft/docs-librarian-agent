/**
 * Proves the committed plugin bundle (servers/apple-docs/: index.js and the
 * modules it loads) is self-contained: the files git ships are copied into a
 * temp dir laid out like an installed plugin, with NO node_modules
 * anywhere up the tree, and run as the command line (`index.js cli ...`),
 * including a data-backed tool call that needs no network.
 *
 * The WWDC data is not shipped with the plugin (it is downloaded on first
 * use), so the child reads the small fixture corpus through
 * DOCS_LIBRARIAN_WWDC_DATA_DIR and the call stays offline. The child is
 * spawned with an explicit minimal env, never one inherited from jest.
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { isBuiltin } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const repoRoot = path.resolve(__dirname, '..');
const bundleDir = path.join(repoRoot, 'servers', 'apple-docs');
const fixtureDataDir = path.join(repoRoot, 'tests', 'fixtures', 'wwdc-data');

interface CommandResult {
  code: number | null;
  stdout: string;
  stderr: string;
}

/**
 * The files of servers/apple-docs/ that git holds or would add, relative to it. WHY git and not the folder listing: a
 * file that .gitignore matches sits in the working tree but never reaches a user.
 */
function shippedFiles(): string[] {
  const listed = spawnSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z', '--', '.'], { cwd: bundleDir, encoding: 'utf8' });
  if (listed.status !== 0) {
    throw new Error(`git ls-files failed: ${listed.stderr}`);
  }
  return [...new Set(listed.stdout.split('\0'))].filter((name) => name !== '' && existsSync(path.join(bundleDir, name)));
}

describe('standalone plugin bundle', () => {
  let pluginDir: string;
  let sandbox: string;
  let bundle: string;
  let cwd: string;

  // WHY 90s (was 20s in the server days): a CPU peak can stall the child for many seconds; still fails on a hung command.
  const runCommand = (args: string[]): Promise<CommandResult> => runNode([bundle, ...args]);

  function runNode(args: string[]): Promise<CommandResult> {
    return new Promise((resolve, reject) => {
      const child = spawn(process.execPath, args, {
        cwd,
        env: {
          PATH: process.env.PATH,
          HOME: path.join(sandbox, 'home'),
          TMPDIR: path.join(sandbox, 'tmp'),
          DOCS_LIBRARIAN_CACHE_DIR: path.join(sandbox, 'cache'),
          DOCS_LIBRARIAN_WWDC_DATA_DIR: fixtureDataDir,
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      let stdout = '';
      let stderr = '';
      const timer = setTimeout(() => {
        child.kill('SIGKILL');
        reject(new Error(`no exit within 90s. stdout: ${stdout} stderr: ${stderr}`));
      }, 90_000);
      child.stdout.on('data', (chunk: Buffer) => {
        stdout += chunk.toString();
      });
      child.stderr.on('data', (chunk: Buffer) => {
        stderr += chunk.toString();
      });
      child.on('error', (error) => {
        clearTimeout(timer);
        reject(error);
      });
      child.on('close', (code) => {
        clearTimeout(timer);
        resolve({ code, stdout, stderr });
      });
    });
  }

  beforeAll(() => {
    expect(shippedFiles()).toContain('index.js');

    pluginDir = mkdtempSync(path.join(tmpdir(), 'apple-docs-plugin-'));
    // A node_modules anywhere above the plugin dir would let the bundle lean
    // on installed packages and hide an import of one.
    for (let dir = pluginDir; ; dir = path.dirname(dir)) {
      expect(existsSync(path.join(dir, 'node_modules'))).toBe(false);
      if (dir === path.dirname(dir)) {
        break;
      }
    }

    const targetDir = path.join(pluginDir, 'servers', 'apple-docs');
    bundle = path.join(targetDir, 'index.js');
    for (const name of shippedFiles()) {
      mkdirSync(path.dirname(path.join(targetDir, name)), { recursive: true });
      copyFileSync(path.join(bundleDir, name), path.join(targetDir, name));
    }
    copyFileSync(path.join(repoRoot, 'package.json'), path.join(pluginDir, 'package.json'));
    cwd = path.join(pluginDir, 'cwd');
    mkdirSync(cwd);

    // WHY: the legacy cache cleanup deletes folders under HOME and TMPDIR (and the cache root), so a spawned
    // command must never see the real ones: every location it can touch points into a throwaway folder.
    sandbox = mkdtempSync(path.join(tmpdir(), 'dla-spawn-'));
    mkdirSync(path.join(sandbox, 'home'));
    mkdirSync(path.join(sandbox, 'tmp'));
  });

  afterAll(() => {
    if (sandbox) {
      rmSync(sandbox, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    }
    if (pluginDir) {
      rmSync(pluginDir, { recursive: true, force: true });
    }
  });

  it('lists the tools and runs a data-backed tool with no node_modules', async () => {
    const list = await runCommand(['cli', 'list']);
    expect(list.code).toBe(0);
    expect(list.stdout).toContain('list_wwdc_videos');

    const call = await runCommand(['cli', 'list_wwdc_videos', '--year', '2024', '--limit', '3']);
    expect(call.code).toBe(0);
    expect(call.stdout).toMatch(/\*\*Found 3 videos\*\*/);
    expect(call.stdout).toContain('https://developer.apple.com/videos/play/wwdc2024/');
  }, 240_000); // WHY 240s: two sequential commands each allowed up to 90s

  it('is a command-line tool only: any other invocation prints the usage and exits 2', async () => {
    const result = await runCommand([]);
    expect(result.code).toBe(2);
    expect(result.stderr).toContain('docs-librarian is a command-line tool');
  }, 120_000);

  it('ships every file it can load: every import points at a shipped file, and each file imports with no node_modules', async () => {
    const files = shippedFiles().filter((name) => name.endsWith('.js'));
    // A missing file behind a dynamic import() would otherwise fail only when a user reaches that tool.
    const missing = files.flatMap((name) =>
      [...readFileSync(path.join(bundleDir, name), 'utf8').matchAll(/(?:from|import)\s*\(?\s*"(\.{1,2}\/[^"]+)"/g)]
        .map((match) => path.join(path.dirname(name), match[1]))
        .filter((target) => !files.includes(target)),
    );
    expect(missing).toEqual([]);
    const loadable = files.filter((name) => name !== 'index.js');
    expect(loadable.length).toBeGreaterThan(0);
    const urls = loadable.map((name) => pathToFileURL(path.join(path.dirname(bundle), name)).href);
    const script = path.join(cwd, 'load-all.mjs');
    writeFileSync(script, `for (const url of ${JSON.stringify(urls)}) { await import(url); }\nconsole.log('loaded');\n`);
    const result = await runNode([script]);
    expect(result.stderr).toBe('');
    expect(result.stdout).toBe('loaded\n');
  }, 120_000);

  it('imports nothing but its own files and Node builtins', () => {
    const foreign = shippedFiles().flatMap((name) =>
      [...readFileSync(path.join(bundleDir, name), 'utf8').matchAll(/^(?:import|export)\b[^"]*"([^"]+)"|\bimport\("([^"]+)"\)|\brequire\(/gm)]
        .map((match) => match[1] ?? match[2] ?? 'require()')
        .filter((target) => !target.startsWith('.') && !isBuiltin(target))
        .map((target) => `${name}: ${target}`));
    expect(foreign).toEqual([]);
  });

  it('does not resolve WWDC data relative to the plugin tree (the data is downloaded, never shipped)', () => {
    expect(shippedFiles().filter((name) => readFileSync(path.join(bundleDir, name), 'utf8').includes('data/wwdc'))).toEqual([]);
  });
});
