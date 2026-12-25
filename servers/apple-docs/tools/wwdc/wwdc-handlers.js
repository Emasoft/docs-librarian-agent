import { logger } from "../../utils/logger.js";
import {
  loadGlobalMetadata,
  loadTopicIndex,
  loadYearIndex,
  loadVideoData
} from "../../utils/wwdc-data-source.js";
import { selectWithJev, resolveSelect, formatJevUsage } from "../../utils/jev-select.js";
import { API_LIMITS, JEV_CONFIG, WIDE_RECALL_CONFIG } from "../../utils/constants.js";
import { AppError, ErrorType } from "../../types/error.js";
import { resolveRanking } from "../../utils/ranking.js";
import { buildCorpus, rankVideos, findEvidence } from "./wwdc-rank.js";
async function loadVideosData(videoFiles) {
  const videos = [];
  for (const file of videoFiles) {
    const match = file.match(/(\d{4})-(\d+)\.json$/);
    if (match) {
      const [, year, videoId] = match;
      try {
        const video = await loadVideoData(year, videoId);
        videos.push(video);
      } catch (error) {
        logger.debug(`Failed to load video ${file}:`, error);
      }
    }
  }
  return videos;
}
async function handleListWWDCVideos(year, topic, hasCode, limit = 50) {
  try {
    const metadata = await loadGlobalMetadata();
    let allVideos = [];
    if (topic?.includes("-")) {
      try {
        const topicIndex = await loadTopicIndex(topic);
        const videosToLoad = year && year !== "all" ? topicIndex.videos.filter((v) => v.year === year) : topicIndex.videos;
        const videoFiles = videosToLoad.map((v) => v.dataFile);
        const videos = await loadVideosData(videoFiles);
        allVideos = videos.map((v) => ({ ...v, year: v.year }));
      } catch {
        logger.warn(`Failed to load topic index for ${topic}, will search by keyword instead`);
      }
    }
    if (allVideos.length === 0 && year && year !== "all") {
      const yearIndex = await loadYearIndex(year);
      const videoFiles = yearIndex.videos.map((v) => v.dataFile);
      const videos = await loadVideosData(videoFiles);
      allVideos = videos.map((v) => ({ ...v, year: v.year }));
    } else if (allVideos.length === 0) {
      const yearsToLoad = metadata.years;
      for (const y of yearsToLoad) {
        try {
          const yearIndex = await loadYearIndex(y);
          const videoFiles = yearIndex.videos.map((v) => v.dataFile);
          const videos = await loadVideosData(videoFiles);
          const videosWithYear = videos.map((v) => ({ ...v, year: y }));
          allVideos.push(...videosWithYear);
        } catch (error) {
          logger.warn(`Failed to load year ${y}:`, error);
        }
      }
    }
    let filteredVideos = allVideos;
    if (topic && allVideos.length > 0) {
      const topicLower = topic.toLowerCase();
      const wasFilteredByTopicIndex = topic.includes("-") && allVideos.length > 0;
      if (!wasFilteredByTopicIndex) {
        filteredVideos = filteredVideos.filter(
          (v) => v.topics.some((t) => t.toLowerCase().includes(topicLower)) || v.title.toLowerCase().includes(topicLower)
        );
      }
    }
    if (hasCode !== void 0) {
      filteredVideos = filteredVideos.filter((v) => v.hasCode === hasCode);
    }
    const limitedVideos = filteredVideos.slice(0, limit);
    return formatVideoList(limitedVideos, year, topic, hasCode);
  } catch (error) {
    logger.error("Failed to list WWDC videos:", error);
    const errorMessage = error instanceof Error ? error.message : String(error);
    return `Error: Failed to list WWDC videos: ${errorMessage}`;
  }
}
async function handleSearchWWDCContent(query, searchIn = "both", year, language, limit, select, maxResults, ranking) {
  let route;
  try {
    route = resolveRanking(ranking, "wwdc");
  } catch (error) {
    logger.error("Failed to search WWDC content:", error);
    const errorMessage = error instanceof Error ? error.message : String(error);
    return `Error: Failed to search WWDC content: ${errorMessage}`;
  }
  return route === "classic" ? searchWWDCClassic(query, searchIn, year, language, limit, select, maxResults) : searchWWDCRelevance(query, searchIn, year, language, limit, select, maxResults);
}
async function searchWWDCClassic(query, searchIn = "both", year, language, limit, select, maxResults) {
  try {
    const useJev = resolveSelect(select);
    if (!useJev && limit !== void 0 && limit > API_LIMITS.WWDC_SEARCH_MAX_LIMIT) {
      throw new AppError({
        type: ErrorType.INVALID_INPUT,
        message: `limit above ${API_LIMITS.WWDC_SEARCH_MAX_LIMIT} needs select on (Jev); with select off the maximum is ${API_LIMITS.WWDC_SEARCH_MAX_LIMIT}`
      });
    }
    const effectiveLimit = limit ?? (useJev ? JEV_CONFIG.MAX_CANDIDATES : API_LIMITS.WWDC_SEARCH_DEFAULT_LIMIT);
    const metadata = await loadGlobalMetadata();
    const queryLower = query.toLowerCase();
    const results = [];
    const yearsToSearch = year ? [year] : metadata.years;
    for (const y of yearsToSearch) {
      try {
        const yearIndex = await loadYearIndex(y);
        const potentialVideos = yearIndex.videos.filter((v) => {
          const titleMatch = v.title?.toLowerCase().includes(queryLower) || false;
          const topicMatch = v.topics?.some((t) => t.toLowerCase().includes(queryLower)) || false;
          return titleMatch || topicMatch || (searchIn === "code" || searchIn === "both") && v.hasCode || (searchIn === "transcript" || searchIn === "both") && v.hasTranscript;
        });
        if (potentialVideos.length === 0) {
          continue;
        }
        const videoFiles = potentialVideos.map((v) => v.dataFile);
        const videos = await loadVideosData(videoFiles);
        for (const video of videos) {
          const matches = [];
          if ((searchIn === "transcript" || searchIn === "both") && video.transcript) {
            const transcriptMatches = searchInTranscript(video.transcript.fullText, queryLower);
            matches.push(...transcriptMatches.map((m) => ({
              type: "transcript",
              context: m.context,
              timestamp: m.timestamp
            })));
          }
          if ((searchIn === "code" || searchIn === "both") && video.codeExamples) {
            const codeMatches = searchInCode(video.codeExamples, queryLower, language);
            matches.push(...codeMatches.map((m) => ({
              type: "code",
              context: m.context,
              timestamp: m.timestamp
            })));
          }
          if (matches.length > 0) {
            results.push({
              video: { ...video, year: y },
              matches: matches.slice(0, 3)
              // Max 3 matches per video
            });
          }
        }
      } catch (error) {
        logger.warn(`Failed to search year ${y}:`, error);
      }
    }
    results.sort((a, b) => b.matches.length - a.matches.length);
    if (useJev) {
      const candidates = results.slice(0, effectiveLimit);
      const rows = candidates.map((r) => ({
        title: r.video.title,
        url: r.video.url,
        topics: r.video.topics.join(", "),
        evidence: r.matches[0]?.context
      }));
      const jev = await selectWithJev(query, rows, { maxResults, source: "wwdc" });
      const selected = jev.selected.map((s) => ({ ...candidates[s.index], score: s.score }));
      return formatSearchResults(selected, query, searchIn, jev.noStrongMatch, { scored: jev.scored, matching: results.length });
    }
    const limitedResults = results.slice(0, effectiveLimit);
    return formatSearchResults(limitedResults, query, searchIn);
  } catch (error) {
    logger.error("Failed to search WWDC content:", error);
    const errorMessage = error instanceof Error ? error.message : String(error);
    return `Error: Failed to search WWDC content: ${errorMessage}`;
  }
}
let corpusCache;
function corpusFor(videos, language) {
  const key = `${language ?? ""}|${videos.map((v) => `${v.year}-${v.id}:${v.title.length}:${v.transcript?.fullText.length ?? 0}:${v.codeExamples?.length ?? 0}`).join(",")}`;
  if (corpusCache?.key !== key) {
    const started = Date.now();
    corpusCache = { key, corpus: buildCorpus(videos, language) };
    logger.info(`WWDC relevance corpus built in ${Date.now() - started} ms (${videos.length} videos)`);
  }
  return corpusCache.corpus;
}
async function searchWWDCRelevance(query, searchIn, year, language, limit, select, maxResults) {
  try {
    const useJev = resolveSelect(select);
    if (!useJev && limit !== void 0 && limit > API_LIMITS.WWDC_SEARCH_MAX_LIMIT) {
      throw new AppError({
        type: ErrorType.INVALID_INPUT,
        message: `limit above ${API_LIMITS.WWDC_SEARCH_MAX_LIMIT} needs select on (Jev); with select off the maximum is ${API_LIMITS.WWDC_SEARCH_MAX_LIMIT}`
      });
    }
    const effectiveLimit = limit ?? (useJev ? WIDE_RECALL_CONFIG.MAX_CANDIDATES : API_LIMITS.WWDC_SEARCH_DEFAULT_LIMIT);
    const metadata = await loadGlobalMetadata();
    const videos = [];
    for (const y of year ? [year] : metadata.years) {
      const yearIndex = await loadYearIndex(y);
      const loaded = await loadVideosData(yearIndex.videos.map((v) => v.dataFile));
      videos.push(...loaded.map((v) => ({ ...v, year: y })));
    }
    const { ranked, terms, matchers, allTerms } = rankVideos(corpusFor(videos, language), query, searchIn);
    const withEvidence = (r) => ({
      video: r.video,
      matches: findEvidence(r.video, matchers, searchIn, language),
      coverage: { covered: r.covered, total: r.total }
    });
    if (useJev) {
      const candidates = ranked.slice(0, effectiveLimit).map(withEvidence);
      const rows = candidates.map((r) => ({
        title: r.video.title,
        url: r.video.url,
        topics: r.video.topics.join(", "),
        evidence: r.matches[0]?.context
      }));
      const jev = await selectWithJev(query, rows, { maxResults, source: "wwdc" });
      const selected = jev.selected.map((s) => ({ ...candidates[s.index], score: s.score }));
      return formatSearchResults(selected, query, searchIn, jev.noStrongMatch, { scored: jev.scored, matching: ranked.length }, {
        weakMatch: jev.weakMatch,
        usage: formatJevUsage(jev)
      });
    }
    const top = ranked.slice(0, effectiveLimit).map(withEvidence);
    return formatSearchResults(top, query, searchIn, false, void 0, {
      note: ranked.length > 0 && allTerms === 0 ? `No video contains every term; results match some of: ${terms.join(", ")}.` : void 0
    });
  } catch (error) {
    logger.error("Failed to search WWDC content:", error);
    const errorMessage = error instanceof Error ? error.message : String(error);
    return `Error: Failed to search WWDC content: ${errorMessage}`;
  }
}
async function handleGetWWDCVideo(year, videoId, includeTranscript = true, includeCode = true) {
  try {
    const video = await loadVideoData(year, videoId);
    return formatVideoDetail(video, includeTranscript, includeCode);
  } catch (error) {
    logger.error("Failed to get WWDC video:", error);
    const errorMessage = error instanceof Error ? error.message : String(error);
    return `Error: Failed to get WWDC video: ${errorMessage}`;
  }
}
async function handleGetWWDCCodeExamples(framework, topic, year, language, limit = 30) {
  try {
    const metadata = await loadGlobalMetadata();
    const codeExamples = [];
    const yearsToSearch = year ? [year] : metadata.years;
    for (const y of yearsToSearch) {
      try {
        const yearIndex = await loadYearIndex(y);
        const videosWithCode = yearIndex.videos.filter((v) => v.hasCode);
        let filteredVideos = videosWithCode;
        if (topic) {
          if (topic.includes("-")) {
            try {
              const topicIndex = await loadTopicIndex(topic);
              const topicVideoIds = new Set(topicIndex.videos.map((v) => v.id));
              filteredVideos = videosWithCode.filter((v) => topicVideoIds.has(v.id));
            } catch {
              const topicLower = topic.toLowerCase();
              filteredVideos = videosWithCode.filter(
                (v) => v.topics.some((t) => t.toLowerCase().includes(topicLower)) || v.title.toLowerCase().includes(topicLower)
              );
            }
          } else {
            const topicLower = topic.toLowerCase();
            filteredVideos = videosWithCode.filter(
              (v) => v.topics.some((t) => t.toLowerCase().includes(topicLower)) || v.title.toLowerCase().includes(topicLower)
            );
          }
        }
        if (filteredVideos.length === 0) {
          continue;
        }
        const videoFiles = filteredVideos.map((v) => v.dataFile);
        const videos = await loadVideosData(videoFiles);
        for (const video of videos) {
          if (!video.codeExamples || video.codeExamples.length === 0) {
            continue;
          }
          for (const example of video.codeExamples) {
            if (language && example.language.toLowerCase() !== language.toLowerCase()) {
              continue;
            }
            if (framework && !example.code.toLowerCase().includes(framework.toLowerCase())) {
              continue;
            }
            codeExamples.push({
              code: example.code,
              language: example.language,
              title: example.title,
              timestamp: example.timestamp,
              videoTitle: video.title,
              videoUrl: video.url,
              year: y
            });
          }
        }
      } catch (error) {
        logger.warn(`Failed to search code examples for year ${y}:`, error);
      }
    }
    const limitedExamples = codeExamples.slice(0, limit);
    return formatCodeExamples(limitedExamples, framework, topic, language);
  } catch (error) {
    logger.error("Failed to get WWDC code examples:", error);
    const errorMessage = error instanceof Error ? error.message : String(error);
    return `Error: Failed to get WWDC code examples: ${errorMessage}`;
  }
}
function searchInTranscript(fullText, query) {
  const matches = [];
  const lines = fullText.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.toLowerCase().includes(query)) {
      const context = [
        lines[i - 1] || "",
        line,
        lines[i + 1] || ""
      ].filter((l) => l.trim()).join(" ... ");
      matches.push({ context });
    }
  }
  return matches;
}
function searchInCode(codeExamples, query, language) {
  const matches = [];
  for (const example of codeExamples) {
    if (language && example.language.toLowerCase() !== language.toLowerCase()) {
      continue;
    }
    if (example.code.toLowerCase().includes(query)) {
      const lines = example.code.split("\n");
      const matchingLines = lines.filter((line) => line.toLowerCase().includes(query));
      matches.push({
        context: `[${example.language}] ${example.title || ""}: ${matchingLines[0]}`,
        timestamp: example.timestamp
      });
    }
  }
  return matches;
}
function formatVideoList(videos, year, topic, hasCode) {
  if (videos.length === 0) {
    return "No WWDC videos found matching the criteria.";
  }
  let content = "# WWDC Video List\n\n";
  const filters = [];
  if (year && year !== "all") {
    filters.push(`Year: ${year}`);
  }
  if (topic) {
    filters.push(`Topic: ${topic}`);
  }
  if (hasCode !== void 0) {
    filters.push(`Has Code: ${hasCode ? "Yes" : "No"}`);
  }
  if (filters.length > 0) {
    content += `**Filter Conditions:** ${filters.join(", ")}

`;
  }
  content += `**Found ${videos.length} videos**

`;
  const videosByYear = videos.reduce((acc, video) => {
    if (!acc[video.year]) {
      acc[video.year] = [];
    }
    acc[video.year].push(video);
    return acc;
  }, {});
  Object.keys(videosByYear).sort((a, b) => parseInt(b) - parseInt(a)).forEach((y) => {
    content += `## WWDC${y}

`;
    videosByYear[y].forEach((video) => {
      content += `### [${video.title}](${video.url})
`;
      const metadata = [];
      if (video.duration) {
        metadata.push(`Duration: ${video.duration}`);
      }
      if (video.speakers && video.speakers.length > 0) {
        metadata.push(`Speakers: ${video.speakers.join(", ")}`);
      }
      if (video.hasTranscript) {
        metadata.push("Transcript");
      }
      if (video.hasCode) {
        metadata.push("Code Examples");
      }
      if (metadata.length > 0) {
        content += `*${metadata.join(" | ")}*
`;
      }
      if (video.topics.length > 0) {
        content += `**Topics:** ${video.topics.join(", ")}
`;
      }
      content += "\n";
    });
  });
  return content;
}
function formatSearchResults(results, query, searchIn, noStrongMatch = false, jevCounts, extras) {
  if (results.length === 0) {
    return `No ${searchIn === "code" ? "code" : searchIn === "transcript" ? "transcript" : "content"} found containing "${query}".`;
  }
  let content = "# WWDC Content Search Results\n\n";
  content += `**Search Query:** "${query}"
`;
  content += `**Search Scope:** ${searchIn === "code" ? "Code" : searchIn === "transcript" ? "Transcript" : "All Content"}
`;
  content += `**Found ${results.length} related videos**

`;
  if (extras?.note) {
    content += `${extras.note}

`;
  }
  if (jevCounts) {
    const { scored, matching } = jevCounts;
    content += matching > scored ? `Selected ${results.length} of ${scored} scored (of ${matching} matching) by relevance (Jev)

` : `Selected ${results.length} of ${scored} candidates by relevance (Jev)

`;
  }
  if (extras?.usage) {
    content += `${extras.usage}

`;
  }
  if (noStrongMatch) {
    content += `> **No strong match:** no video scored above the relevance threshold; the best score is ${results[0].score?.toFixed(2)}. Treat the result below as a weak guess.

`;
  }
  if (extras?.weakMatch) {
    content += `> **Weak match:** the best score is ${results[0].score?.toFixed(2)} (below ${JEV_CONFIG.WEAK_MATCH.toFixed(2)}). These results are related to the query, not a confident answer; try shorter identifier-level queries.

`;
  }
  results.forEach((result) => {
    content += `## [${result.video.title}](${result.video.url})
`;
    content += `*WWDC${result.video.year} | ${result.matches.length} matches`;
    if (result.coverage && result.coverage.covered < result.coverage.total) {
      content += ` | matches ${result.coverage.covered} of ${result.coverage.total} terms`;
    }
    if (result.score !== void 0) {
      content += ` | relevance score ${result.score.toFixed(2)}`;
    }
    content += "*\n\n";
    result.matches.forEach((match) => {
      content += `**${match.type === "code" ? "Code" : "Transcript"}**`;
      if (match.timestamp) {
        content += ` (${match.timestamp})`;
      }
      content += "\n";
      content += `> ${match.context}

`;
    });
  });
  return content;
}
function formatVideoDetail(video, includeTranscript, includeCode) {
  let content = `# ${video.title}

`;
  content += `**WWDC${video.year}** | [Watch Video](${video.url})

`;
  if (video.duration) {
    content += `**Duration:** ${video.duration}
`;
  }
  if (video.speakers && video.speakers.length > 0) {
    content += `**Speakers:** ${video.speakers.join(", ")}
`;
  }
  if (video.topics.length > 0) {
    content += `**Topics:** ${video.topics.join(", ")}
`;
  }
  if (video.resources.hdVideo || video.resources.sdVideo || video.resources.resourceLinks) {
    content += "\n**Resources:**\n";
    if (video.resources.hdVideo) {
      content += `- [HD Video](${video.resources.hdVideo})
`;
    }
    if (video.resources.sdVideo) {
      content += `- [SD Video](${video.resources.sdVideo})
`;
    }
    if (video.resources.resourceLinks && video.resources.resourceLinks.length > 0) {
      video.resources.resourceLinks.forEach((link) => {
        content += `- [${link.title}](${link.url})
`;
      });
    }
  }
  if (video.chapters && video.chapters.length > 0) {
    content += "\n## Chapters\n\n";
    video.chapters.forEach((chapter) => {
      content += `- **${chapter.timestamp}** ${chapter.title}
`;
    });
  }
  if (includeTranscript && video.transcript) {
    content += "\n## Transcript\n\n";
    if (video.transcript.segments.length > 0) {
      video.transcript.segments.forEach((segment) => {
        content += `**${segment.timestamp}**
`;
        content += `${segment.text}

`;
      });
    } else {
      content += video.transcript.fullText;
    }
  }
  if (includeCode && video.codeExamples && video.codeExamples.length > 0) {
    content += "\n## Code Examples\n\n";
    video.codeExamples.forEach((example, index) => {
      if (example.title) {
        content += `### ${example.title}`;
      } else {
        content += `### Code Example ${index + 1}`;
      }
      if (example.timestamp) {
        content += ` (${example.timestamp})`;
      }
      content += "\n\n";
      content += `\`\`\`${example.language}
`;
      content += example.code;
      content += "\n```\n\n";
      if (example.context) {
        content += `*${example.context}*

`;
      }
    });
  }
  if (video.relatedVideos && video.relatedVideos.length > 0) {
    content += "\n## Related Videos\n\n";
    video.relatedVideos.forEach((related) => {
      content += `- [${related.title}](${related.url}) (WWDC${related.year})
`;
    });
  }
  return content;
}
function formatCodeExamples(examples, framework, topic, language) {
  if (examples.length === 0) {
    return "No code examples found matching the criteria.";
  }
  let content = "# WWDC Code Examples\n\n";
  const filters = [];
  if (framework) {
    filters.push(`Framework: ${framework}`);
  }
  if (topic) {
    filters.push(`Topic: ${topic}`);
  }
  if (language) {
    filters.push(`Language: ${language}`);
  }
  if (filters.length > 0) {
    content += `**Filter Conditions:** ${filters.join(", ")}

`;
  }
  content += `**Found ${examples.length} code examples**

`;
  const examplesByLanguage = examples.reduce((acc, ex) => {
    if (!acc[ex.language]) {
      acc[ex.language] = [];
    }
    acc[ex.language].push(ex);
    return acc;
  }, {});
  Object.keys(examplesByLanguage).forEach((lang) => {
    content += `## ${lang.charAt(0).toUpperCase() + lang.slice(1)}

`;
    examplesByLanguage[lang].forEach((example) => {
      content += `### ${example.title || "Code Example"}
`;
      content += `*From: [${example.videoTitle}](${example.videoUrl}) (WWDC${example.year})*`;
      if (example.timestamp) {
        content += ` *@ ${example.timestamp}*`;
      }
      content += "\n\n";
      content += `\`\`\`${example.language}
`;
      content += example.code;
      content += "\n```\n\n";
    });
  });
  return content;
}
async function handleBrowseWWDCTopics(topicId, includeVideos = true, year, limit = 20) {
  try {
    const metadata = await loadGlobalMetadata();
    if (!topicId) {
      let content2 = "# WWDC Topics\n\n";
      content2 += `Found ${metadata.topics.length} topics:

`;
      metadata.topics.forEach((topic2) => {
        content2 += `## [${topic2.name}](${topic2.url})
`;
        content2 += `**Topic ID:** ${topic2.id}
`;
        const topicStats = metadata.statistics.byTopic[topic2.id];
        if (topicStats) {
          content2 += `**Videos:** ${topicStats}
`;
        }
        content2 += "\n";
      });
      return content2;
    }
    const topic = metadata.topics.find((t) => t.id === topicId);
    if (!topic) {
      return `Topic "${topicId}" not found. Available topics: ${metadata.topics.map((t) => t.id).join(", ")}`;
    }
    let content = `# ${topic.name}

`;
    content += `**Topic ID:** ${topic.id}
`;
    content += `**URL:** [${topic.url}](${topic.url})

`;
    if (includeVideos) {
      try {
        const topicIndex = await loadTopicIndex(topicId);
        let videosToShow = topicIndex.videos;
        if (year && year !== "all") {
          videosToShow = videosToShow.filter((v) => v.year === year);
        }
        videosToShow = videosToShow.slice(0, limit);
        content += `## Videos (${videosToShow.length}${videosToShow.length === limit ? "+" : ""})

`;
        if (videosToShow.length === 0) {
          content += "No videos found for this topic.\n";
        } else {
          const videosByYear = videosToShow.reduce((acc, video) => {
            if (!acc[video.year]) {
              acc[video.year] = [];
            }
            acc[video.year].push(video);
            return acc;
          }, {});
          Object.keys(videosByYear).sort((a, b) => parseInt(b) - parseInt(a)).forEach((y) => {
            content += `### WWDC${y}

`;
            videosByYear[y].forEach((video) => {
              content += `- [${video.title}](${video.url})`;
              const features = [];
              if (video.hasTranscript) {
                features.push("Transcript");
              }
              if (video.hasCode) {
                features.push("Code");
              }
              if (features.length > 0) {
                content += ` | ${features.join(" | ")}`;
              }
              content += "\n";
            });
            content += "\n";
          });
        }
      } catch (error) {
        content += `Error loading videos for topic: ${error instanceof Error ? error.message : String(error)}
`;
      }
    }
    return content;
  } catch (error) {
    logger.error("Failed to browse WWDC topics:", error);
    const errorMessage = error instanceof Error ? error.message : String(error);
    return `Error: Failed to browse WWDC topics: ${errorMessage}`;
  }
}
async function handleFindRelatedWWDCVideos(videoId, year, includeExplicitRelated = true, includeTopicRelated = true, includeYearRelated = false, limit = 15) {
  try {
    const sourceVideo = await loadVideoData(year, videoId);
    let content = `# Related Videos for "${sourceVideo.title}"

`;
    content += `**Source:** [${sourceVideo.title}](${sourceVideo.url}) (WWDC${year})

`;
    const relatedVideos = [];
    if (includeExplicitRelated && sourceVideo.relatedVideos) {
      for (const related of sourceVideo.relatedVideos) {
        try {
          const relatedVideo = await loadVideoData(related.year, related.id);
          relatedVideos.push({
            video: { ...relatedVideo, year: related.year },
            relationship: "Explicitly related",
            score: 10
          });
        } catch (error) {
          logger.warn(`Failed to load related video ${related.year}-${related.id}:`, error);
        }
      }
    }
    if (includeTopicRelated && sourceVideo.topics && sourceVideo.topics.length > 0) {
      for (const topic of sourceVideo.topics) {
        try {
          const metadata = await loadGlobalMetadata();
          const topicEntry = metadata.topics.find(
            (t) => t.name.toLowerCase() === topic.toLowerCase() || t.id.toLowerCase().includes(topic.toLowerCase().replace(/\s+/g, "-"))
          );
          if (topicEntry) {
            const topicIndex = await loadTopicIndex(topicEntry.id);
            const topicVideos = topicIndex.videos.filter((v) => v.id !== videoId);
            const videoFiles = topicVideos.slice(0, 10).map((v) => v.dataFile);
            const videos = await loadVideosData(videoFiles);
            for (const video of videos) {
              if (relatedVideos.find((r) => r.video.id === video.id && r.video.year === video.year)) {
                continue;
              }
              const sharedTopics = (sourceVideo.topics || []).filter(
                (t) => video.topics?.some((vt) => vt.toLowerCase() === t.toLowerCase()) || false
              );
              const score = sharedTopics.length * 2;
              relatedVideos.push({
                video: { ...video, year: video.year },
                relationship: `Same topic: ${topicEntry.name}`,
                score
              });
            }
          }
        } catch (error) {
          logger.warn(`Failed to find topic-related videos for topic ${topic}:`, error);
        }
      }
    }
    if (includeYearRelated) {
      try {
        const yearIndex = await loadYearIndex(year);
        const yearVideos = yearIndex.videos.filter(
          (v) => v.id !== videoId && v.topics.some((t) => sourceVideo.topics?.some((st) => st.toLowerCase() === t.toLowerCase()) || false)
        );
        const videoFiles = yearVideos.slice(0, 10).map((v) => v.dataFile);
        const videos = await loadVideosData(videoFiles);
        for (const video of videos) {
          if (relatedVideos.find((r) => r.video.id === video.id && r.video.year === video.year)) {
            continue;
          }
          const sharedTopics = (sourceVideo.topics || []).filter(
            (t) => video.topics?.some((vt) => vt.toLowerCase() === t.toLowerCase()) || false
          );
          const score = sharedTopics.length;
          relatedVideos.push({
            video: { ...video, year: video.year },
            relationship: `Same year, shared topics: ${sharedTopics.join(", ")}`,
            score
          });
        }
      } catch (error) {
        logger.warn("Failed to find year-related videos:", error);
      }
    }
    relatedVideos.sort((a, b) => b.score - a.score);
    const limitedResults = relatedVideos.slice(0, limit);
    if (limitedResults.length === 0) {
      content += "No related videos found.\n";
    } else {
      content += `## Related Videos (${limitedResults.length})

`;
      limitedResults.forEach((result) => {
        content += `### [${result.video.title}](${result.video.url})
`;
        content += `*WWDC${result.video.year} | ${result.relationship}*

`;
        const features = [];
        if (result.video.duration) {
          features.push(`Duration: ${result.video.duration}`);
        }
        if (result.video.hasTranscript) {
          features.push("Transcript");
        }
        if (result.video.hasCode) {
          features.push("Code");
        }
        if (features.length > 0) {
          content += `${features.join(" | ")}
`;
        }
        if (result.video.topics.length > 0) {
          content += `**Topics:** ${result.video.topics.join(", ")}
`;
        }
        content += "\n";
      });
    }
    return content;
  } catch (error) {
    logger.error("Failed to find related WWDC videos:", error);
    const errorMessage = error instanceof Error ? error.message : String(error);
    return `Error: Failed to find related WWDC videos: ${errorMessage}`;
  }
}
async function handleListWWDCYears() {
  try {
    const metadata = await loadGlobalMetadata();
    let content = "# Available WWDC Years\n\n";
    if (!metadata.years || metadata.years.length === 0) {
      return "No WWDC years available.";
    }
    const sortedYears = [...metadata.years].sort((a, b) => b.localeCompare(a));
    content += `**Total Years:** ${sortedYears.length}

`;
    content += "## Years with Video Counts\n\n";
    for (const year of sortedYears) {
      const videoCount = metadata.statistics?.byYear?.[year] || 0;
      content += `- **${year}**: ${videoCount} videos
`;
    }
    content += `
**Total Videos:** ${metadata.totalVideos || 0}
`;
    if (metadata.statistics) {
      content += "\n## Statistics\n\n";
      content += `- **Videos with Code:** ${metadata.statistics.videosWithCode || 0}
`;
      content += `- **Videos with Transcript:** ${metadata.statistics.videosWithTranscript || 0}
`;
      content += `- **Videos with Resources:** ${metadata.statistics.videosWithResources || 0}
`;
    }
    return content;
  } catch (error) {
    logger.error("Failed to list WWDC years:", error);
    const errorMessage = error instanceof Error ? error.message : String(error);
    return `Error: Failed to list WWDC years: ${errorMessage}`;
  }
}
export {
  handleBrowseWWDCTopics,
  handleFindRelatedWWDCVideos,
  handleGetWWDCCodeExamples,
  handleGetWWDCVideo,
  handleListWWDCVideos,
  handleListWWDCYears,
  handleSearchWWDCContent
};
