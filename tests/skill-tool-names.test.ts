/**
 * skills/apple-docs-search tells Claude which MCP tools to call. If a tool is
 * renamed or removed in src/tools/definitions.ts and the skill files are not
 * updated, the skill sends Claude to tools that do not exist. This test fails
 * CI when a snake_case tool name used in the skill is not a defined tool.
 */
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { toolDefinitions } from '../src/tools/definitions.js';
import { APPLE_SDK_PLATFORM_SOURCE } from '../src/tools/apple-sdk/apple-sdk-index.js';

const skillDir = path.resolve(__dirname, '..', 'skills', 'apple-docs-search');
const files = [
  'SKILL.md',
  ...readdirSync(path.join(skillDir, 'references')).map((f) => path.join('references', f)),
];
const toolNames = new Set(toolDefinitions.map((t) => t.name));
// Tool names follow the verb_noun pattern; only code-formatted identifiers that start with a tool verb are checked.
const toolLike = /`((?:search|get|list|find|browse|resolve|download)_[a-z_]+)`/g;

describe('apple-docs-search skill', () => {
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

const changelogSkill = readFileSync(path.resolve(__dirname, '..', 'skills', 'cc-changelog', 'SKILL.md'), 'utf8');
const changelogSchema = readFileSync(path.resolve(__dirname, '..', 'src', 'schemas', 'cc-docs.schema.ts'), 'utf8');

describe('cc-docs-search maxPages guidance (D-F1)', () => {
  const docsSkill = readFileSync(path.resolve(__dirname, '..', 'skills', 'cc-docs-search', 'SKILL.md'), 'utf8');
  it('SKILL.md says maxPages up to 5 always fits and no longer says up to 20', () => {
    expect(docsSkill).toContain('`maxPages` up to 5 always fits');
    expect(docsSkill).not.toContain('(up to 20) only when');
  });
  it('the maxPages schema text says up to 5 always fits', () => {
    expect(changelogSchema).toContain('Up to 5 always fits');
  });
});

describe('cc-changelog skill', () => {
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
  ['apple-ios-sdk-changelog', 'ios'],
  ['apple-ipados-sdk-changelog', 'ipados'],
  ['apple-macos-sdk-changelog', 'macos'],
  ['apple-watchos-sdk-changelog', 'watchos'],
  ['apple-tvos-sdk-changelog', 'tvos'],
  ['apple-visionos-sdk-changelog', 'visionos'],
  ['apple-xcode-sdk-changelog', 'xcode'],
  ['apple-swift-sdk-changelog', 'xcode'],
  ['apple-safari-sdk-changelog', 'safari'],
];

describe.each(appleSdkSkills)('%s skill', (name, platform) => {
  const text = readFileSync(path.resolve(__dirname, '..', 'skills', name, 'SKILL.md'), 'utf8');

  it('mentions only existing tools and calls get_apple_sdk_changelog', () => {
    const mentioned = [...text.matchAll(toolLike)].map((m) => m[1]);
    expect(mentioned).toContain('get_apple_sdk_changelog');
    expect(mentioned.filter((n) => !toolNames.has(n))).toEqual([]);
  });

  it('has the matching name, an argument-hint and the namespaced heading', () => {
    expect(text).toContain('name: ' + name + '\n');
    expect(text).toMatch(/^argument-hint: <version x/m);
    expect(text).toContain('# /emasoft-apple-documentation-plugin:' + name + '\n');
  });

  it('sends a platform value of the source table in every call', () => {
    expect(Object.keys(APPLE_SDK_PLATFORM_SOURCE)).toContain(platform);
    const platforms = [...text.matchAll(/"platform": "([a-z]+)"/g)].map((m) => m[1]);
    expect(platforms.length).toBeGreaterThan(0);
    expect(new Set(platforms)).toEqual(new Set([platform]));
  });

  it('only sends parameters the schema defines', () => {
    const params = [...text.matchAll(/"(latest|version|fromVersion|toVersion|swiftToolchain)":/g)].map((m) => m[1]);
    expect(new Set(params)).toEqual(new Set(['latest', 'version', 'fromVersion', 'toVersion', ...(name === 'apple-swift-sdk-changelog' ? ['swiftToolchain'] : [])]));
  });
});
