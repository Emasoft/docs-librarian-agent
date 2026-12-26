import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve(__dirname, '..');
const runHook = (input: string, note?: string): { status: number | null; stdout: string } =>
  spawnSync(process.execPath, [path.join(root, 'scripts', 'remind-docs-routing.mjs')], {
    input, encoding: 'utf8', timeout: 60_000, env: { PATH: process.env.PATH, ...(note === undefined ? {} : { DOCS_LIBRARIAN_ROUTING_NOTE: note }) },
  });

describe('docs routing reminder hook', () => {
  it.each([
    { hook_event_name: 'SessionStart', source: 'startup' },
    { hook_event_name: 'SubagentStart', agent_type: 'general-purpose' },
  ])('names both search commands on $hook_event_name', (input) => {
    const { status, stdout } = runHook(JSON.stringify(input));
    expect(status).toBe(0);
    const { hookSpecificOutput } = JSON.parse(stdout) as { hookSpecificOutput: { hookEventName: string; additionalContext: string } };
    expect(hookSpecificOutput.hookEventName).toBe(input.hook_event_name);
    expect(hookSpecificOutput.additionalContext).toContain('docs-librarian claude "question" searches the official Claude Code docs');
    expect(hookSpecificOutput.additionalContext).toContain('docs-librarian apple "question" searches Apple');
  });

  it.each([
    ['the librarian agent', JSON.stringify({ hook_event_name: 'SubagentStart', agent_type: 'docs-librarian-agent:docs-librarian-main-agent' })],
    ['another event', JSON.stringify({ hook_event_name: 'Stop' })],
    ['input that is not JSON', 'x'],
    ['null', 'null'],
    ['no input', ''],
  ])('adds nothing and does not fail for %s', (_name, input) => {
    expect(runHook(input)).toMatchObject({ status: 0, stdout: '' });
  });

  it('adds nothing when the user turned it off, and only then', () => {
    const input = JSON.stringify({ hook_event_name: 'SessionStart', source: 'startup' });
    expect(runHook(input, '0')).toMatchObject({ status: 0, stdout: '' });
    expect(runHook(input, '1').stdout).toContain('docs-librarian claude');
  });

  it('is registered for both events', () => {
    const { hooks } = JSON.parse(readFileSync(path.join(root, 'hooks', 'hooks.json'), 'utf8')) as { hooks: Record<string, unknown> };
    for (const event of ['SessionStart', 'SubagentStart']) {
      expect(JSON.stringify(hooks[event])).toContain('scripts/remind-docs-routing.mjs');
    }
  });
});
