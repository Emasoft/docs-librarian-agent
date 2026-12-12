/**
 * The skills tell Claude which tools to run with the docs-librarian command (bin/docs-librarian <tool>). If a tool is
 * renamed or removed in src/tools/definitions.ts and the skill files are not updated, the skill sends Claude to tools
 * that do not exist. This test fails CI when a snake_case tool name used in a skill, or in a docs-librarian command of
 * a skill, is not a defined tool.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { toolDefinitions } from '../src/tools/definitions.js';
import { APPLE_SDK_PLATFORM_SOURCE } from '../src/tools/apple-sdk/apple-sdk-index.js';
import { APPLE_SDK_MAX_PAGES, APPLE_SDK_RESPONSE_CHAR_LIMIT, CC_DOCS_RECALL_CONFIG, JEV_CONFIG } from '../src/utils/constants.js';
import { CC_DOCS_MAX_PAGES_TEXT } from '../src/schemas/cc-docs.schema.js';

const skillDir = path.resolve(__dirname, '..', 'skills', 'dla-apple-docs-search');
const files = [
  'SKILL.md',
  ...readdirSync(path.join(skillDir, 'references')).map((f) => path.join('references', f)),
];
const toolNames = new Set(toolDefinitions.map((t) => t.name));
// Tool names follow the verb_noun pattern; only code-formatted identifiers that start with a tool verb are checked.
const toolLike = /`((?:search|get|list|find|browse|resolve|download)_[a-z_]+)`/g;

describe('dla-apple-docs-search skill', () => {
  it.each(files)('%s mentions only existing tools', (file) => {
    const text = readFileSync(path.join(skillDir, file), 'utf8');
    const mentioned = [...text.matchAll(toolLike)].map((m) => m[1]);
    expect(mentioned.length).toBeGreaterThan(0);
    expect(mentioned.filter((n) => !toolNames.has(n))).toEqual([]);
  });

  it('SKILL.md mentions every defined tool', () => {
    const text = readFileSync(path.join(skillDir, 'SKILL.md'), 'utf8');
    expect([...toolNames].filter((n) => !text.includes(n))).toEqual([]);
  });
});

// TRDD-OTFCMOYK: the plugin ships no MCP server; the skills run every tool as a shell command, `docs-librarian <tool> ...`
// (bin/docs-librarian). A command naming a renamed or removed tool fails only at run time, so every name in such a command
// must be a defined tool or one of the CLI's own commands (src/cli.ts: list, help, and the apple and claude search shortcuts).
// Only commands in code are checked (after a backtick, or at the start of a code-block line), so prose such as
// 'the docs-librarian tools' is not read as a command.
const cliCommands = new Set(['list', 'help', 'apple', 'claude']);
const cliCommand = /(?:`|^[ \t]*(?:\$ )?)docs-librarian (?:help )?([a-z][a-z_]*)/gm;
const markdownFiles = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      return markdownFiles(full);
    }
    return entry.name.endsWith('.md') ? [full] : [];
  });

describe('docs-librarian commands in the skills', () => {
  const skillsRoot = path.resolve(__dirname, '..', 'skills');
  const commands = markdownFiles(skillsRoot).flatMap((file) =>
    [...readFileSync(file, 'utf8').matchAll(cliCommand)].map((m) => ({ file: path.relative(skillsRoot, file), name: m[1] })),
  );

  it('the skills run at least one docs-librarian command', () => {
    expect(commands.length).toBeGreaterThan(0);
  });

  it('every docs-librarian command names a defined tool or a CLI command', () => {
    expect(commands.filter((c) => !toolNames.has(c.name) && !cliCommands.has(c.name))).toEqual([]);
  });
});

const changelogSkill = readFileSync(path.resolve(__dirname, '..', 'skills', 'dla-cc-changelog', 'SKILL.md'), 'utf8');
const changelogSchema = readFileSync(path.resolve(__dirname, '..', 'src', 'schemas', 'cc-docs.schema.ts'), 'utf8');

// TRDD-FG8GXGEF: maxPages now counts the pages the Jev page pass keeps (1 to MAX_PAGES, default PAGES); the old
// 'up to 5 always fits' pool-cap guidance (D-F1) no longer applies, because the recall module chunks the Jev pool.
describe('dla-cc-docs-search maxPages and maxResults guidance', () => {
  const docsSkill = readFileSync(path.resolve(__dirname, '..', 'skills', 'dla-cc-docs-search', 'SKILL.md'), 'utf8');
  const range = '`maxPages` (1 to ' + CC_DOCS_RECALL_CONFIG.MAX_PAGES + ', default ' + CC_DOCS_RECALL_CONFIG.PAGES + ')';
  it('SKILL.md states the maxPages range and default from the constants, and drops the old pool-cap guidance', () => {
    expect(docsSkill).toContain(range);
    expect(docsSkill).not.toContain('up to 5 always fits');
  });
  it('the maxPages schema text states the same range and default', () => {
    expect(CC_DOCS_MAX_PAGES_TEXT).toContain('(1 to ' + CC_DOCS_RECALL_CONFIG.MAX_PAGES + ', default ' + CC_DOCS_RECALL_CONFIG.PAGES + ')');
  });
  // TRDD-HXFYU1PA: the skill repeats the maxResults range in several places; every copy must match the constants.
  it('every "maxResults (1 to N, default M)" copy in SKILL.md matches the constants', () => {
    const stated = Array.from(docsSkill.matchAll(/`maxResults` \(1 to (\d+), default (\d+)/g), (m) => [Number(m[1]), Number(m[2])]);
    expect(stated.length).toBeGreaterThan(0);
    for (const pair of stated) {
      expect(pair).toEqual([JEV_CONFIG.MAX_RESULTS, JEV_CONFIG.DEFAULT_MAX_RESULTS]);
    }
    // The error-recovery line states the same maximum in other words.
    expect(docsSkill).toContain(`\`maxResults\` outside 1 to ${JEV_CONFIG.MAX_RESULTS}`);
  });
});

describe('dla-cc-changelog skill', () => {
  it('mentions only existing tools and calls get_claude_code_changelog', () => {
    const mentioned = [...changelogSkill.matchAll(toolLike)].map((m) => m[1]);
    expect(mentioned).toContain('get_claude_code_changelog');
    expect(mentioned.filter((n) => !toolNames.has(n))).toEqual([]);
  });

  it.each(['latest', 'version', 'fromVersion', 'toVersion'])('uses the parameter %s, which the changelog schema defines', (param) => {
    expect(changelogSkill).toContain('{"' + param + '"');
    expect(changelogSchema).toMatch(new RegExp('^  ' + param + ': z\\.', 'm'));
  });
});

// TRDD-U2RD1RG6 increment 4: one skill per Apple SDK, all over get_apple_sdk_changelog. The swift skill reads the Xcode notes with swiftToolchain.
const appleSdkSkills: [string, string][] = [
  ['dla-apple-ios-sdk-changelog', 'ios'],
  ['dla-apple-ipados-sdk-changelog', 'ipados'],
  ['dla-apple-macos-sdk-changelog', 'macos'],
  ['dla-apple-watchos-sdk-changelog', 'watchos'],
  ['dla-apple-tvos-sdk-changelog', 'tvos'],
  ['dla-apple-visionos-sdk-changelog', 'visionos'],
  ['dla-apple-xcode-sdk-changelog', 'xcode'],
  ['dla-apple-swift-sdk-changelog', 'xcode'],
  ['dla-apple-safari-sdk-changelog', 'safari'],
];

describe('Apple SDK changelog skill set', () => {
  const skillsRoot = path.resolve(__dirname, '..', 'skills');
  const namespaced = (name: string): string => '/docs-librarian-agent:' + name;

  it('has exactly one skill per platform of the source table, plus the swift skill over xcode', () => {
    const plain = appleSdkSkills.filter(([name]) => name !== 'dla-apple-swift-sdk-changelog');
    for (const key of Object.keys(APPLE_SDK_PLATFORM_SOURCE)) {
      expect(plain.filter(([, platform]) => platform === key)).toHaveLength(1);
    }
    expect(plain).toHaveLength(Object.keys(APPLE_SDK_PLATFORM_SOURCE).length);
  });

  it('has no skills/dla-apple-*-sdk-changelog directory missing from the list', () => {
    const onDisk = readdirSync(skillsRoot).filter((d) => /^dla-apple-.+-sdk-changelog$/.test(d));
    expect(onDisk.sort()).toEqual(appleSdkSkills.map(([name]) => name).sort());
  });

  it.each(['skills/dla-apple-docs-search/SKILL.md', 'README.md', 'README.ja.md', 'README.ko.md', 'README.zh-CN.md'])('%s names all nine skills in the namespaced form', (file) => {
    const text = readFileSync(path.resolve(__dirname, '..', file), 'utf8');
    expect(appleSdkSkills.map(([name]) => name).filter((n) => !text.includes('`' + namespaced(n) + '`'))).toEqual([]);
  });
});
describe.each(appleSdkSkills)('%s skill', (name, platform) => {
  const text = readFileSync(path.resolve(__dirname, '..', 'skills', name, 'SKILL.md'), 'utf8');

  it('mentions only existing tools and calls get_apple_sdk_changelog', () => {
    const mentioned = [...text.matchAll(toolLike)].map((m) => m[1]);
    expect(mentioned).toContain('get_apple_sdk_changelog');
    expect(mentioned.filter((n) => !toolNames.has(n))).toEqual([]);
  });

  it('has the matching name, an argument-hint and the namespaced heading', () => {
    expect(text).toContain('name: ' + name + '\n');
    expect(text).toMatch(name === 'dla-apple-swift-sdk-changelog' ? /^argument-hint: <Xcode version x/m : /^argument-hint: <version x/m);
    expect(text).toContain('# /docs-librarian-agent:' + name + '\n');
  });

  it('sends a platform value of the source table in every call', () => {
    expect(Object.keys(APPLE_SDK_PLATFORM_SOURCE)).toContain(platform);
    const platforms = [...text.matchAll(/"platform": "([a-z]+)"/g)].map((m) => m[1]);
    expect(platforms.length).toBeGreaterThan(0);
    expect(new Set(platforms)).toEqual(new Set([platform]));
  });

  it('names the response limits of the tool, read from the constants', () => {
    expect(text).toContain('N from 1 to ' + APPLE_SDK_MAX_PAGES + ')');
    expect(text).toContain('more than ' + APPLE_SDK_MAX_PAGES + ' pages is refused');
    expect(text).toContain(APPLE_SDK_RESPONSE_CHAR_LIMIT.toLocaleString('en-US') + ' characters');
  });

  it('maps X to the whole series and X.0 to the major page', () => {
    expect(text).toMatch(/\| `X`, e\.g\. `[^`]+`: the whole series[^\n]*"version": "X"\}` \|/);
    expect(text).toMatch(/\| `X\.0`, e\.g\. `[^`]+`: the major page only[^\n]*"version": "X\.0"\}` \|/);
  });

  it('uses example versions that exist in the recorded index of its platform', () => {
    const source = APPLE_SDK_PLATFORM_SOURCE[platform as keyof typeof APPLE_SDK_PLATFORM_SOURCE];
    const fixture = path.resolve(__dirname, 'fixtures', 'apple-sdk', source + '-release-notes.index.json');
    expect(existsSync(fixture)).toBe(true);
    let index: { references: Record<string, { url?: string }> };
    try {
      index = JSON.parse(readFileSync(fixture, 'utf8')) as typeof index;
    } catch (error) {
      throw new Error(`unreadable fixture ${fixture}: ${String(error)}`, { cause: error });
    }
    // The first digit run of a page slug is its version (ios-ipados-14_5_1-release-notes, macos-mojave_10_14_4-release-notes).
    const pad = (parts: string[]): string => [0, 1, 2].map((i) => parts[i] ?? '0').join('.');
    const pages = Object.values(index.references).flatMap((r) => {
      const digits = /(\d+(?:[_.]\d+)*)/.exec((r.url ?? '').split('/').pop() ?? '');
      return digits ? [digits[1].replace(/_/g, '.').split('.')] : [];
    });
    const keys = new Set(pages.map(pad));
    const majors = new Set(pages.map((p) => p[0]));
    const exists = (v: string): boolean => (v.includes('.') ? keys.has(pad(v.split('.'))) : majors.has(v));
    const versionLike = /^\d+(?:\.\d+){0,2}$/;
    const description = /^description: (.*)$/m.exec(text)?.[1] ?? '';
    const listed = /with (?:an Xcode version such as )?(.+?), latest 3/.exec(description)?.[1].split(', ') ?? [];
    const tokens = [...text.matchAll(/`([^`]+)`/g)].map((m) => m[1]).filter((t) => /^[0-9][0-9.-]*$/.test(t));
    const versions = [...listed, ...tokens].flatMap((t) => t.split('-'));
    expect(listed.length).toBeGreaterThan(0);
    expect(versions.filter((v) => !versionLike.test(v) || !exists(v))).toEqual([]);
  });
  it('only sends parameters the schema defines', () => {
    const params = [...text.matchAll(/"(latest|version|fromVersion|toVersion|swiftToolchain)":/g)].map((m) => m[1]);
    expect(new Set(params)).toEqual(new Set(['latest', 'version', 'fromVersion', 'toVersion', ...(name === 'dla-apple-swift-sdk-changelog' ? ['swiftToolchain'] : [])]));
  });
});
