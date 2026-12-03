/**
 * A SKILL.md whose frontmatter is not valid YAML cannot be loaded by Claude Code.
 * An unquoted scalar containing ": " is invalid YAML (it opens a nested mapping),
 * which shipped once in the Swift SDK changelog skill. The repo has no YAML parser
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
    expect(skillDirs.length).toBeGreaterThanOrEqual(13);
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

// WHY: Claude Code substitutes $N (shorthand for $ARGUMENTS[N]) in a skill's content with
// the N-th argument of the invocation (docs: skills.md, Available string substitutions).
// dla-cc-docs-search once said 'about $0.03 per search', and loading it with the args
// 'a way to ...' rendered 'about a.03'. A literal amount must be written without a bare
// dollar sign before a digit, or escaped as \$1.00, which the docs define as literal.
// Only SKILL.md is checked: the substitution applies to the skill content, while files
// under references/ are read later with the Read tool.
describe('SKILL.md body', () => {
  it.each(skillDirs)('%s has no unescaped $<digit>, which Claude Code would replace with an argument', (dir) => {
    const text = readFileSync(path.join(skillsRoot, dir, 'SKILL.md'), 'utf8');
    expect(text.match(/(?<!\\)\$[0-9]/g) ?? []).toEqual([]);
  });
});

// WHY: dla-ask-the-librarian forks into the docs-librarian-main-agent; a wrong agent id or a
// renamed agent file would make the skill fail only at run time. The agent preloads every skill
// except the entry point that launches it (preloading it would only add a self-invocation path).
describe('dla-ask-the-librarian entry point', () => {
  const agentFile = path.resolve(__dirname, '..', 'agents', 'docs-librarian-main-agent.md');
  const agentFields = ((): Record<string, string> => {
    const match = /^---\n([\s\S]*?)\n---\n/.exec(readFileSync(agentFile, 'utf8'));
    const fields: Record<string, string> = {};
    for (const line of (match?.[1] ?? '').split('\n')) {
      const kv = /^([a-z][a-z-]*): (.*)$/.exec(line);
      if (kv) {
        fields[kv[1]] = kv[2];
      }
    }
    return fields;
  })();

  it('forks to the docs-librarian-main-agent of this plugin, in the foreground', () => {
    const fields = frontmatter('dla-ask-the-librarian');
    expect(fields.context).toBe('fork');
    expect(fields.agent).toBe('docs-librarian-agent:' + agentFields.name);
    expect(agentFields.name).toBe('docs-librarian-main-agent');
    expect(fields.background).toBe('false');
    expect(fields['argument-hint']).toBe('<question>');
  });

  it('is preloaded by no one, and the agent preloads every other skill', () => {
    // CPV requires a YAML list for an agent's skills field: [a, b, c]. Strip the brackets, then split.
    const preloaded = agentFields.skills.replace(/^\[|\]$/g, '').split(', ');
    expect(preloaded).not.toContain('dla-ask-the-librarian');
    expect([...preloaded].sort()).toEqual(skillDirs.filter((d) => d !== 'dla-ask-the-librarian').sort());
  });
});
