import { RANKING_CONFIG } from "./constants.js";
import { AppError, ErrorType } from "../types/error.js";
const RANKINGS = ["classic", "relevance"];
function resolveRanking(arg, tool, env = process.env) {
  if (arg !== void 0) {
    return assertRanking(arg, "ranking argument");
  }
  const fromEnv = env[RANKING_CONFIG.ENV]?.trim();
  if (fromEnv) {
    return assertRanking(fromEnv, RANKING_CONFIG.ENV);
  }
  return tool === "docs" ? RANKING_CONFIG.DEFAULT_DOCS : RANKING_CONFIG.DEFAULT_WWDC;
}
function assertRanking(value, source) {
  if (!RANKINGS.includes(value)) {
    throw new AppError({
      type: ErrorType.INVALID_INPUT,
      message: `Invalid ranking "${value}" from ${source}: expected one of ${RANKINGS.join(", ")}.`,
      suggestions: [`Set ${RANKING_CONFIG.ENV} to one of ${RANKINGS.join(", ")}, or pass ranking explicitly.`]
    });
  }
  return value;
}
export {
  RANKINGS,
  resolveRanking
};
