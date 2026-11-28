/**
 * A SKILL.md whose frontmatter is not valid YAML cannot be loaded by Claude Code.
 * An unquoted scalar containing ": " is invalid YAML (it opens a nested mapping),
 * which shipped once in adm-apple-swift-sdk-changelog. The repo has no YAML parser
 * dependency, so this checks the plain-scalar rules the skills rely on: every
 * frontmatter line is `key: value`, and an unquoted value has no ": " or " #".
 */
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

const skillsRoot = path.resolve(__dirname, '..', 'skills');
const skillDirs = readdirSync(skillsRoot, { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => d.name);

function frontmatter(dir: string): Record<string, string> {
  const text = readFileSync(path.join(skillsRoot, dir, 'SKILL.md'), 'utf8');
  const match = /^---\n([\s\S]*?)\n---\n/.exec(text);
  if (!match) {
    throw new Error(`${dir}: no frontmatter block`);
  }
  const fields: Record<string, string> = {};
  for (const line of match[1].split('\n')) {
    const kv = /^([a-z][a-z-]*): (.*)$/.exec(line);
    if (!kv) {
      throw new Error(`${dir}: frontmatter line is not 'key: value': ${line}`);
    }
    const value = kv[2];
    if (!/^["'[{|>]/.test(value) && (value.includes(': ') || value.includes(' #'))) {
      throw new Error(`${dir}: unquoted value of '${kv[1]}' contains ': ' or ' #' (invalid YAML)`);
    }
    fields[kv[1]] = value;
  }
  return fields;
}

describe('SKILL.md frontmatter', () => {
  it('finds the skills', () => {
    expect(skillDirs.length).toBeGreaterThanOrEqual(12);
  });

  it.each(skillDirs)('%s has valid YAML frontmatter with name equal to its directory', (dir) => {
    const fields = frontmatter(dir);
    expect(fields.name).toBe(dir);
    expect(fields.description.length).toBeGreaterThan(0);
    if ('argument-hint' in fields) {
      expect(fields['argument-hint'].length).toBeGreaterThan(0);
    }
  });
});
