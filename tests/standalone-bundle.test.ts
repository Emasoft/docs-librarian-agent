/**
 * Proves the committed plugin bundle (servers/apple-docs/index.js) is
 * self-contained: it is copied into a temp dir laid out like an installed
 * plugin (servers/apple-docs/index.js + package.json), with NO node_modules
 * anywhere up the tree, and run as the command line (`index.js cli ...`),
 * including a data-backed tool call that needs no network.
 *
 * The WWDC data is not shipped with the plugin (it is downloaded on first
 * use), so the child reads the small fixture corpus through
 * DOCS_LIBRARIAN_WWDC_DATA_DIR and the call stays offline. The child is
 * spawned with an explicit minimal env, never one inherited from jest.
 */
import { spawn } from 'node:child_process';
import { existsSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '..');
const committedBundle = path.join(repoRoot, 'servers', 'apple-docs', 'index.js');
const fixtureDataDir = path.join(repoRoot, 'tests', 'fixtures', 'wwdc-data');

interface CommandResult {
  code: number | null;
  stdout: string;
  stderr: string;
}

describe('standalone plugin bundle', () => {
  let pluginDir: string;
  let sandbox: string;
  let bundle: string;
  let cwd: string;

  // WHY 90s (was 20s in the server days): a CPU peak can stall the child for many seconds; still fails on a hung command.
  function runCommand(args: string[]): Promise<CommandResult> {
    return new Promise((resolve, reject) => {
      const child = spawn(process.execPath, [bundle, ...args], {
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
    expect(existsSync(committedBundle)).toBe(true);

    pluginDir = mkdtempSync(path.join(tmpdir(), 'apple-docs-plugin-'));
    // A node_modules anywhere above the plugin dir would let the bundle lean
    // on installed packages and hide a missing inlined dependency.
    for (let dir = pluginDir; ; dir = path.dirname(dir)) {
      expect(existsSync(path.join(dir, 'node_modules'))).toBe(false);
      if (dir === path.dirname(dir)) {
        break;
      }
    }

    mkdirSync(path.join(pluginDir, 'servers', 'apple-docs'), { recursive: true });
    bundle = path.join(pluginDir, 'servers', 'apple-docs', 'index.js');
    copyFileSync(committedBundle, bundle);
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

  it('does not bundle jsdom (removed from the project; guards against it creeping back into the shipped bundle)', () => {
    expect(readFileSync(committedBundle, 'utf8')).not.toContain('jsdom');
  });

  it('does not resolve WWDC data relative to the plugin tree (the data is downloaded, never shipped)', () => {
    expect(readFileSync(committedBundle, 'utf8')).not.toContain('data/wwdc');
  });
});
