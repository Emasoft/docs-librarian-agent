import { CURRENT_ENV_PREFIX, LEGACY_ENV_NAMES, LEGACY_ENV_PREFIX } from './constants.js';

/**
 * One warning line per old APPLE_DOCS_MCP_* variable that is set in `env`. The old names are not read (USER decision
 * 2026-12-03, see LEGACY_ENV_NAMES); the line names the new variable so the user can rename the export.
 * WHY only the NAME is used: the value of a variable can be a secret path or key, so it is never read into a message.
 * Pure: no network, no disk, no logging; the caller logs each line.
 */
export function legacyEnvWarnings(env: NodeJS.ProcessEnv): string[] {
  const warnings: string[] = [];
  for (const oldName of LEGACY_ENV_NAMES) {
    if (env[oldName] !== undefined) {
      const newName = CURRENT_ENV_PREFIX + oldName.slice(LEGACY_ENV_PREFIX.length);
      warnings.push(`${oldName} is no longer read; rename it to ${newName}.`);
    }
  }
  return warnings;
}
