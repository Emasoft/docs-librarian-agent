import * as z from "../utils/schema.js";
import { JEV_CONFIG } from "../utils/constants.js";
import { RANKINGS } from "../utils/ranking.js";
const searchAppleDocsSchema = z.object({
  query: z.string().describe("Search query for Apple Developer Documentation"),
  type: z.enum(["all", "documentation", "sample"]).default("all").describe("Type of content to search for (documentation=API reference, sample=code samples)"),
  select: z.boolean().optional().describe("Jev semantic selection: keep only the best-matching results. Default: on when a Jev key is found (see DOCS_LIBRARIAN_JEV_RERANK=0 to turn off); true while it is off is an error"),
  maxResults: z.number().int().min(1).max(JEV_CONFIG.MAX_RESULTS).default(JEV_CONFIG.DEFAULT_MAX_RESULTS).describe(`With select on: how many results to return at most (1-${JEV_CONFIG.MAX_RESULTS}, default ${JEV_CONFIG.DEFAULT_MAX_RESULTS})`),
  ranking: z.enum(RANKINGS).optional().describe("Ranking route: classic = the original search and grouping; relevance = wide recall (expanded queries and related pages) then Jev. Default follows DOCS_LIBRARIAN_RANKING, else relevance")
});
export {
  searchAppleDocsSchema
};
