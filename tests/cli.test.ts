import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { runCli } from '../src/cli.js';
import { toolDefinitions } from '../src/tools/definitions.js';
import { getDesignCacheDirectory } from '../src/tools/design-docs.js';
import { handleToolCall } from '../src/tools/handlers.js';

jest.mock('../src/tools/handlers.js', () => ({ handleToolCall: jest.fn() }));

const call = jest.mocked(handleToolCall);
const server = {};
// Images are saved under the project folder, so each test gets its own and never writes into this repository.
let projectDir: string;

async function run(...argv: string[]) {
  let stdout = '';
  let stderr = '';
  const code = await runCli(argv, server, {
    env: { CLAUDE_PROJECT_DIR: projectDir },
    stdout: (text) => {
      stdout += text;
    },
    stderr: (text) => {
      stderr += text;
    },
  });
  return { code, stdout, stderr };
}

describe('command line', () => {
  beforeEach(() => {
    projectDir = mkdtempSync(path.join(tmpdir(), 'docs-librarian-cli-'));
    call.mockReset();
    call.mockResolvedValue({ content: [{ type: 'text', text: 'done' }] });
  });

  afterEach(() => {
    rmSync(projectDir, { recursive: true, force: true });
  });

  it('lists every tool on one line each', async () => {
    const { code, stdout } = await run('list');

    expect(code).toBe(0);
    const lines = stdout.trimEnd().split('\n');
    expect(lines.map((line) => line.split(' ')[0])).toEqual(toolDefinitions.map((tool) => tool.name));
    // The period of "incl." inside parentheses must not cut the sentence there.
    expect(lines.find((line) => line.startsWith('get_apple_sdk_changelog'))).not.toMatch(/incl\.$/);
  });

  it('names an old APPLE_DOCS_MCP_ variable on stderr, never its value, and still runs', async () => {
    let stderr = '';
    const code = await runCli(['list'], server, {
      env: { CLAUDE_PROJECT_DIR: projectDir, APPLE_DOCS_MCP_RANKING: 'private-value' },
      stdout: () => undefined,
      stderr: (text) => {
        stderr += text;
      },
    });

    expect(code).toBe(0);
    expect(stderr).toBe('APPLE_DOCS_MCP_RANKING is no longer read; use DOCS_LIBRARIAN_RANKING.\n');
    expect((await run('list')).stderr).toBe('');
  });

  it('prints the parameters of a tool', async () => {
    const { code, stdout } = await run('help', 'search_apple_docs');

    expect(code).toBe(0);
    expect(stdout).toContain('--query <string> (required)');
    expect(stdout).toContain('--select <boolean>');
    expect(call).not.toHaveBeenCalled();
  });

  it('runs the two searches through the apple and claude shortcuts', async () => {
    await run('apple', 'NavigationStack');
    await run('claude', 'hooks', '--maxResults', '3');

    expect(call.mock.calls.map(([name, args]) => [name, args])).toEqual([
      ['search_apple_docs', { query: 'NavigationStack' }],
      ['search_claude_code_docs', { query: 'hooks', maxResults: 3 }],
    ]);
  });

  it('says on an Apple search, even an empty one, that Claude Code is not covered, and only there', async () => {
    call.mockResolvedValue({ content: [{ type: 'text', text: 'No results.' }] });
    const apple = await run('apple', 'PreToolUse hook');
    expect(apple.stdout).toMatch(/^This searched Apple developer documentation only\..*docs-librarian claude/);
    expect(apple.stdout).toContain('No results.');
    expect((await run('claude', 'PreToolUse hook')).stdout).toBe('No results.\n');
  });

  // Every tool is named here or carries the notice, so a new tool fails this test until somebody decides which it is.
  it('carries the notice on every tool except the Claude Code ones and those that read or list one named thing', async () => {
    const withoutNotice = [
      'get_apple_doc_content', 'get_apple_design_content', 'download_apple_design_resource', 'list_technologies', 'get_related_apis',
      'resolve_references_batch', 'get_platform_compatibility', 'find_similar_apis', 'get_wwdc_video', 'browse_wwdc_topics',
      'find_related_wwdc_videos', 'list_wwdc_years', 'get_apple_sdk_changelog', 'search_claude_code_docs',
      'get_claude_code_doc_content', 'get_claude_code_changelog', 'search_claude_code_changelog',
    ];
    const found: string[] = [];
    for (const { name, inputSchema } of toolDefinitions) {
      const properties = inputSchema.properties as Record<string, { type?: string; enum?: string[] }>;
      const required = (inputSchema.required ?? []).flatMap((param) => [
        `--${param}`, properties[param].enum?.[0] ?? (properties[param].type === 'string' ? 'x' : '1'),
      ]);
      const { stdout } = await run(name, ...required);
      if (!stdout.startsWith('This searched Apple')) {
        found.push(name);
      }
    }
    expect(found.sort()).toEqual(withoutNotice.sort());
  });

  it('does not search when a shortcut gets no text or asks for help', async () => {
    expect((await run('claude')).code).toBe(2);
    expect((await run('claude', '--maxResults=3')).code).toBe(2);
    expect((await run('apple', '--query', 'x')).code).toBe(2);
    expect((await run('apple', '--help')).code).toBe(0);
    expect(call).not.toHaveBeenCalled();
  });
  it('converts flag values by the schema type', async () => {
    await run('search_apple_docs', '--query', 'List', '--maxResults=3', '--select', '--ranking', 'classic');
    await run('get_claude_code_changelog', '--tags', 'a,b', '--tags', 'c', '--page', '2');
    await run('get_apple_sdk_changelog', '--platform', 'ios', '--framework', 'SwiftUI');
    await run('get_apple_sdk_changelog', '--platform', 'ios', '--framework', 'SwiftUI', '--framework', 'UIKit');
    await run('search_apple_docs', '--json', '{"query":"List","select":false}');

    expect(call.mock.calls.map(([, args]) => args)).toEqual([
      { query: 'List', maxResults: 3, select: true, ranking: 'classic' },
      { tags: ['a', 'b', 'c'], page: 2 },
      { platform: 'ios', framework: 'SwiftUI' },
      { platform: 'ios', framework: ['SwiftUI', 'UIKit'] },
      { query: 'List', select: false },
    ]);
  });

  it.each([
    [['no_such_tool'], 'unknown tool: no_such_tool'],
    [['search_apple_docs', '--nope', '1'], 'unknown flag for search_apple_docs: --nope'],
    [['search_apple_docs', '--json', '{"nope":1}'], 'unknown flag for search_apple_docs: --nope'],
    [['search_apple_docs', '--maxResults', 'many'], '--maxResults needs a value of type number'],
    [['search_apple_docs', '--select', 'yes'], '--select needs true or false'],
    [['search_apple_docs', '--query'], '--query needs a value'],
    [['search_apple_docs', '--json', '[1]'], '--json needs a JSON object'],
  ])('exits 2 without calling a tool for %j', async (argv, message) => {
    const { code, stdout, stderr } = await run(...argv);

    expect(code).toBe(2);
    expect(stderr).toContain(message);
    expect(stdout).toBe('');
    expect(call).not.toHaveBeenCalled();
  });

  it('exits 1 on a tool error', async () => {
    call.mockResolvedValue({ content: [{ type: 'text', text: 'Error: boom' }], isError: true });

    const { code, stdout } = await run('list_wwdc_years');

    expect(code).toBe(1);
    expect(stdout).toBe('Error: boom\n');
  });

  it('saves images to files and prints their paths, never their data', async () => {
    call.mockResolvedValue({
      content: [
        { type: 'text', text: 'Found 1 image example.' },
        { type: 'image', data: 'aW1hZ2U=', mimeType: 'image/png' },
      ],
    });

    const { code, stdout } = await run('get_apple_design_examples');

    expect(code).toBe(0);
    expect(stdout).not.toContain('aW1hZ2U=');
    const file = /^\[image saved: (.+)\]$/m.exec(stdout)?.[1] ?? '';
    expect(path.dirname(file)).toBe(path.join(projectDir, 'reports_dev', 'design-images'));
    expect(path.basename(file)).toMatch(/^[a-f0-9]{16}\.png$/);
    expect(readFileSync(file, 'utf8')).toBe('image');
    expect(readFileSync(path.join(path.dirname(file), '.gitignore'), 'utf8')).toBe('*\n');
  });

  it.each(['constructor', 'image/../../evil'])('never builds a file name from the MIME type %s', async (mimeType) => {
    call.mockResolvedValue({ content: [{ type: 'image', data: 'aW1hZ2U=', mimeType }] });

    const { stdout } = await run('get_apple_design_examples');

    expect(stdout).toMatch(/design-images[/\\][a-f0-9]{16}\.bin\]\n$/);
  });

  it('prints the cached file next to a design resource link and does not save the inline copy', async () => {
    const hash = 'a'.repeat(64);
    const filename = `${hash}-icon.png`;
    const cacheDir = path.resolve(getDesignCacheDirectory());
    mkdirSync(cacheDir, { recursive: true });
    writeFileSync(path.join(cacheDir, filename), 'cached');
    const uri = `apple-design://cache/${hash}/${filename}`;
    call.mockResolvedValue({
      content: [
        { type: 'image', data: 'aW1hZ2U=', mimeType: 'image/png' },
        { type: 'resource_link', uri, name: 'icon.png' },
      ],
    });

    const { stdout } = await run('download_apple_design_resource');

    expect(stdout).toBe(`[resource_link: ${uri}] file: ${path.join(cacheDir, filename)}\n`);
    expect(existsSync(path.join(projectDir, 'reports_dev'))).toBe(false);
  });

  it('prints a link it cannot resolve as it is, and then still saves the inline image', async () => {
    call.mockResolvedValue({
      content: [
        { type: 'image', data: 'aW1hZ2U=', mimeType: 'image/png' },
        { type: 'resource_link', uri: 'apple-design://cache/gone', name: 'gone' },
      ],
    });

    const { code, stdout } = await run('download_apple_design_resource');

    expect(code).toBe(0);
    expect(stdout).toMatch(/^\[image saved: .+\.png\]\n\[resource_link: apple-design:\/\/cache\/gone\]\n$/);
  });

  it('keeps the rest of the result and exits 1 when an image cannot be saved', async () => {
    // A file where the folder should go makes the mkdir fail.
    writeFileSync(path.join(projectDir, 'reports_dev'), '');
    call.mockResolvedValue({
      content: [
        { type: 'text', text: 'Found 1 image example.' },
        { type: 'image', data: 'aW1hZ2U=', mimeType: 'image/png' },
      ],
    });

    const { code, stdout } = await run('get_apple_design_examples');

    expect(code).toBe(1);
    expect(stdout).toMatch(/\n\nFound 1 image example\.\n\[image not saved: .+\]\n$/);
  });

  it('takes a value that starts with "--" unless it is a flag of the tool', async () => {
    await run('search_apple_docs', '--query', '--resume', '--select');
    await run('search_apple_docs', '--query=--select');

    expect(call.mock.calls.map(([, args]) => args)).toEqual([{ query: '--resume', select: true }, { query: '--select' }]);
    expect((await run('search_apple_docs', '--query', '--ranking=classic')).stderr).toContain('--query needs a value');
  });

  it('runs from the shipped bundle even when NODE_ENV is test', () => {
    const bundle = path.resolve(__dirname, '..', 'servers', 'apple-docs', 'index.js');
    const result = spawnSync(process.execPath, [bundle, 'cli', 'list'], {
      env: { ...process.env, NODE_ENV: 'test' },
      encoding: 'utf8',
      timeout: 90_000,
    });

    expect(result.status).toBe(0);
    expect(result.stdout.trimEnd().split('\n')).toHaveLength(toolDefinitions.length);
  });
});
