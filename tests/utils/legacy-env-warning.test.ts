import { legacyEnvWarnings } from '../../src/utils/legacy-env';
import { LEGACY_ENV_NAMES } from '../../src/utils/constants';

describe('legacyEnvWarnings', () => {
  it('returns nothing when no old variable is set', () => {
    expect(legacyEnvWarnings({ PATH: '/usr/bin', DOCS_LIBRARIAN_RANKING: 'classic' })).toEqual([]);
  });

  it('names the new variable for an old one and never contains the value', () => {
    const oldValue = 'classic-ranking-marker';
    const env: NodeJS.ProcessEnv = { ...process.env, APPLE_DOCS_MCP_RANKING: oldValue };
    const warnings = legacyEnvWarnings(env).filter((line) => line.startsWith('APPLE_DOCS_MCP_RANKING '));
    expect(warnings).toEqual(['APPLE_DOCS_MCP_RANKING is no longer read; rename it to DOCS_LIBRARIAN_RANKING.']);
    expect(warnings.join('\n')).not.toContain(oldValue);
  });

  it('warns once per set old name, for every one of the 11 old names, and an empty value still counts as set', () => {
    const env: NodeJS.ProcessEnv = {};
    for (const name of LEGACY_ENV_NAMES) {
      env[name] = '';
    }
    const warnings = legacyEnvWarnings(env);
    expect(LEGACY_ENV_NAMES).toHaveLength(11);
    expect(warnings).toHaveLength(11);
    for (const name of LEGACY_ENV_NAMES) {
      expect(warnings).toContain(`${name} is no longer read; rename it to ${name.replace('APPLE_DOCS_MCP_', 'DOCS_LIBRARIAN_')}.`);
    }
  });
});
