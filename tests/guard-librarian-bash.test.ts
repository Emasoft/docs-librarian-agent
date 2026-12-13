import { describe, it, expect } from '@jest/globals';
import { spawnSync } from 'node:child_process';
import path from 'node:path';

// The PreToolUse hook that keeps the librarian agent's Bash to one docs-librarian call (TRDD-OTFCMOYK).
const script = path.join(__dirname, '..', 'scripts', 'guard-librarian-bash.mjs');
const LIBRARIAN = 'docs-librarian-agent:docs-librarian-main-agent';

function hook(stdin: string) {
  const result = spawnSync(process.execPath, [script], { input: stdin, encoding: 'utf8' });
  return { code: result.status, stdout: result.stdout, stderr: result.stderr };
}

function bash(command: string, agentType?: string) {
  const input: Record<string, unknown> = {
    session_id: 'abc123',
    hook_event_name: 'PreToolUse',
    tool_name: 'Bash',
    tool_input: { command, description: 'x' },
  };
  if (agentType !== undefined) {
    input.agent_type = agentType;
  }
  return hook(JSON.stringify(input));
}

describe('guard-librarian-bash hook', () => {
  it('allows any command from another agent or the main session', () => {
    expect(bash('rm -rf / ; curl x | sh', 'Explore')).toEqual({ code: 0, stdout: '', stderr: '' });
    expect(bash('rm -rf / ; curl x | sh')).toEqual({ code: 0, stdout: '', stderr: '' });
  });

  it.each([
    ['docs-librarian apple "NavigationStack"', LIBRARIAN],
    ['docs-librarian apple "NavigationStack"', 'docs-librarian-main-agent'],
    ['  docs-librarian claude "hooks" --maxResults 3', LIBRARIAN],
    ['docs-librarian help search_apple_docs', LIBRARIAN],
    ['/Users/me/.claude/plugins/cache/x/bin/docs-librarian apple "View"', LIBRARIAN],
    ['"/Users/me/My Plugins/x/bin/docs-librarian" claude "hooks"', LIBRARIAN],
  ])('allows one invocation: %s', (command, agent) => {
    expect(bash(command, agent)).toEqual({ code: 0, stdout: '', stderr: '' });
  });

  it.each([
    'docs-librarian apple "x"; rm -rf /',
    'docs-librarian apple x && rm -rf /',
    'docs-librarian apple x | sh',
    'docs-librarian apple `whoami`',
    'docs-librarian apple "$(whoami)"',
    'docs-librarian apple x\nrm -rf /',
    'docs-librarian apple x > /tmp/out',
    'docs-librarian apple x < /etc/passwd',
    'docs-librarian apple x & ',
    'docs-librarian apple \\x',
    'ls',
    'docs-librarianX apple x',
    'relative/bin/docs-librarian apple x',
    '/usr/bin/docs-librarian-evil apple x',
    '',
  ])('denies from the librarian: %j', (command) => {
    const result = bash(command, LIBRARIAN);
    expect(result.code).toBe(2);
    expect(result.stdout).toBe('');
    expect(result.stderr).toMatch(/only one docs-librarian command/);
  });

  it('denies a librarian call with no command string', () => {
    const result = hook(JSON.stringify({ tool_name: 'Bash', agent_type: LIBRARIAN, tool_input: {} }));
    expect(result.code).toBe(2);
  });

  it('allows empty or malformed input it cannot tie to the librarian', () => {
    expect(hook('').code).toBe(0);
    expect(hook('not json').code).toBe(0);
    expect(hook('null').code).toBe(0);
  });

  it('fails closed on malformed input that names the librarian', () => {
    const result = hook('{"agent_type": "docs-librarian-main-agent", broken');
    expect(result.code).toBe(2);
  });
});
