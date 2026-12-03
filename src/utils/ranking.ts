import { RANKING_CONFIG } from './constants.js';
import { AppError, ErrorType } from '../types/error.js';

export type Ranking = (typeof RANKINGS)[number];
export const RANKINGS = ['classic', 'relevance'] as const;
export type RankingTool = 'docs' | 'wwdc';

/**
 * Resolves a search tool's ranking route: the tool argument, else DOCS_LIBRARIAN_RANKING, else the per-tool default.
 * An env value outside the enum is an error naming both the value and the choices (no silent default); the schemas
 * already reject a bad argument, but the check is repeated so direct callers fail the same way.
 */
export function resolveRanking(
  arg: Ranking | undefined,
  tool: RankingTool,
  env: NodeJS.ProcessEnv = process.env,
): Ranking {
  if (arg !== undefined) {
    return assertRanking(arg, 'ranking argument');
  }
  const fromEnv = env[RANKING_CONFIG.ENV]?.trim();
  if (fromEnv) {
    return assertRanking(fromEnv, RANKING_CONFIG.ENV);
  }
  return tool === 'docs' ? RANKING_CONFIG.DEFAULT_DOCS : RANKING_CONFIG.DEFAULT_WWDC;
}

function assertRanking(value: string, source: string): Ranking {
  if (!(RANKINGS as readonly string[]).includes(value)) {
    throw new AppError({
      type: ErrorType.INVALID_INPUT,
      message: `Invalid ranking "${value}" from ${source}: expected one of ${RANKINGS.join(', ')}.`,
      suggestions: [`Set ${RANKING_CONFIG.ENV} to one of ${RANKINGS.join(', ')}, or pass ranking explicitly.`],
    });
  }
  return value as Ranking;
}
