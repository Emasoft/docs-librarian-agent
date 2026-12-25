/**
 * Tests for the WWDC relevance matcher (src/tools/wwdc/wwdc-rank.ts) and the `ranking` route of
 * handleSearchWWDCContent, on a small in-memory corpus.
 */

// Deliberate misspellings and accent-folded inputs used as fuzzy-match test data; kept out of the global dictionary.
// cspell:ignore concurency observtion actro datas axyz Métal
import {
  buildCorpus,
  expandTerm,
  findEvidence,
  rankVideos,
  tokens,
  withinOneEdit,
} from '../../../src/tools/wwdc/wwdc-rank.js';
import type { WWDCVideo } from '../../../src/types/wwdc.js';

jest.mock('../../../src/utils/wwdc-data-source.js', () => ({
  loadGlobalMetadata: jest.fn(),
  loadYearIndex: jest.fn(),
  loadVideoData: jest.fn(),
  loadTopicIndex: jest.fn(),
}));

import { handleSearchWWDCContent } from '../../../src/tools/wwdc/wwdc-handlers.js';
import { loadGlobalMetadata, loadYearIndex, loadVideoData } from '../../../src/utils/wwdc-data-source.js';

function video(id: string, title: string, transcript: string, extra: Partial<WWDCVideo> = {}): WWDCVideo {
  return {
    id,
    year: '2024',
    url: `https://developer.apple.com/videos/play/wwdc2024/${id}/`,
    title,
    duration: '10:00',
    topics: [],
    hasTranscript: true,
    hasCode: false,
    transcript: { fullText: transcript, segments: [] },
    resources: {},
    ...extra,
  };
}

const FILLER = 'This session walks through the details of the new framework in depth. '.repeat(3);

// Words of "Observation macro" sit on DIFFERENT lines: the classic whole-query substring match finds nothing.
const observation = video('1', 'Discover Observation in SwiftUI',
  `${FILLER}\nObservation tracks reads of your properties.\nThe macro generates the plumbing.\n${FILLER}`);
const macrosOnly = video('2', 'Write Swift macros', `${FILLER}\nA macro expands at compile time.\n${FILLER}`);
const unrelated = video('3', 'Meet Metal shaders', `${FILLER}\nShaders run on the GPU.\n${FILLER}`);
const asl = video('4', 'Discover Observation in SwiftUI (ASL)', 'Observation macro observation macro.');
const actors = video('5', 'Protect mutable state with Swift actors', `${FILLER}\nAn actor isolates its state.\n${FILLER}`);
const longKeynote = video('6', 'Platforms State of the Union',
  `${'Filler words about many other topics and platforms. '.repeat(400)}\nOne actor mention.\n`);
const withCode = video('7', 'Meet SwiftData', 'Models are macros.', {
  hasCode: true,
  codeExamples: [
    { language: 'swift', title: 'Model', code: 'import SwiftData\n@Model class Trip {}' },
    { language: 'objc', title: 'Legacy', code: '@interface Trip' },
  ],
});

const corpusVideos = [observation, macrosOnly, unrelated, asl, actors, longKeynote, withCode];

describe('tokens', () => {
  it('splits compound README terms, drops stop words, dedupes, keeps @ # +', () => {
    expect(tokens('async/await')).toEqual(['async', 'await']);
    expect(tokens('Core Data')).toEqual(['core', 'data']);
    expect(tokens('SwiftUI')).toEqual(['swiftui']);
    expect(tokens('@Observable')).toEqual(['@observable']);
    expect(tokens('how to use the actors actors')).toEqual(['actors']);
    expect(tokens('C++')).toEqual(['c++']);
  });

  it('folds diacritics', () => {
    expect(tokens('Métal shaders')).toEqual(['metal', 'shaders']);
  });

  it('drops contraction suffixes instead of producing one-letter terms', () => {
    expect(tokens("What's new in Swift")).toEqual(['new', 'swift']);
    expect(tokens("don't block the main thread")).toEqual(['don', 'block', 'main', 'thread']);
    expect(tokens('Apple’s app')).toEqual(['apple', 'app']);
  });

  it('returns no tokens for a non-Latin query (the matcher then falls back to the phrase)', () => {
    expect(tokens('日本語')).toEqual([]);
  });
});

describe('typo expansion', () => {
  it('detects distance-1 edits including transpositions', () => {
    expect(withinOneEdit('concurency', 'concurrency')).toBe(true);
    expect(withinOneEdit('observtion', 'observation')).toBe(true);
    expect(withinOneEdit('actro', 'actor')).toBe(true);
    expect(withinOneEdit('data', 'date')).toBe(true);
    expect(withinOneEdit('abc', 'axyz')).toBe(false);
  });

  it('expands only terms of 5+ chars, at distance 1, with the same first letter', () => {
    const vocab = new Set(['concurrency', 'date', 'dates', 'sdata']);
    expect(expandTerm('concurency', vocab)).toEqual(['concurency', 'concurrency']);
    expect(expandTerm('data', vocab)).toEqual(['data']); // 4 chars: not expanded, so data never becomes date
    expect(expandTerm('datas', vocab)).toEqual(['datas', 'dates']); // same first letter only: not sdata
  });
});

describe('rankVideos', () => {
  const corpus = buildCorpus(corpusVideos);

  it('drops (ASL) twins from the corpus', () => {
    expect(corpus.docs.map(d => d.video.id)).not.toContain('4');
  });

  it('matches prefix variants within the 3-char bound', () => {
    const ids = (q: string) => rankVideos(corpus, q).ranked.map(r => r.video.id);
    expect(ids('actor')).toContain('5'); // actor -> actors
    expect(ids('macro')).toContain('2'); // macro -> macros
    expect(rankVideos(buildCorpus([video('9', 'Databases', 'x')]), 'data').ranked).toHaveLength(0); // data !-> databases (+5)
  });

  it('recovers typos (concurency, observtion)', () => {
    const c = buildCorpus([video('1', 'Embracing Swift concurrency', FILLER), unrelated]);
    expect(rankVideos(c, 'Swift concurency').ranked[0].video.id).toBe('1');
    expect(rankVideos(corpus, 'Observtion').ranked[0].video.id).toBe('1');
  });

  it('finds "Observation macro" although the words are on different lines (classic finds nothing)', () => {
    const res = rankVideos(corpus, 'Observation macro');
    expect(res.ranked[0].video.id).toBe('1');
    expect(res.ranked[0]).toMatchObject({ covered: 2, total: 2 });
    expect(res.allTerms).toBe(1);
  });

  it('ranks a video with every term above a video with one term', () => {
    const ids = rankVideos(corpus, 'Observation macro').ranked.map(r => r.video.id);
    expect(ids.indexOf('1')).toBeLessThan(ids.indexOf('2'));
    expect(rankVideos(corpus, 'Observation macro').ranked.find(r => r.video.id === '2')).toMatchObject({ covered: 1 });
  });

  it('weights a title hit above a transcript hit', () => {
    const c = buildCorpus([
      video('a', 'Something else', `${FILLER}\nWe use Metal here.\n`),
      video('b', 'Meet Metal', FILLER),
    ]);
    expect(rankVideos(c, 'Metal').ranked.map(r => r.video.id)).toEqual(['b', 'a']);
  });

  it('normalises for transcript length (a keynote needs more mentions than a focused talk)', () => {
    const ids = rankVideos(corpus, 'actor').ranked.map(r => r.video.id);
    expect(ids).toEqual(['5', '6']);
  });

  it('gives a phrase bonus to the adjacent literal query', () => {
    const c = buildCorpus([
      video('a', 'What is new', `${FILLER}\ncore things and data things.\n`),
      video('b', 'What is new', `${FILLER}\nCore Data is here.\n`),
    ]);
    expect(rankVideos(c, 'Core Data').ranked.map(r => r.video.id)).toEqual(['b', 'a']);
  });

  it('is deterministic and breaks ties by newer year then id', () => {
    const c = buildCorpus([
      video('b', 'Same', 'x', { year: '2023' }),
      video('a', 'Same', 'x', { year: '2023' }),
      video('c', 'Same', 'x', { year: '2025' }),
    ]);
    const run = () => rankVideos(c, 'Same').ranked.map(r => r.video.id);
    expect(run()).toEqual(['c', 'a', 'b']);
    expect(run()).toEqual(run());
  });

  it('uses the phrase itself for a query with no Latin tokens', () => {
    const c = buildCorpus([video('j', 'Japanese', 'これは 日本語 のテキストです')]);
    expect(rankVideos(c, '日本語').terms).toEqual(['日本語']);
  });

  it('returns nothing for a blank query', () => {
    expect(rankVideos(corpus, '   ').ranked).toEqual([]);
  });

  it('scope: transcript ignores titles and code, code ignores transcripts', () => {
    const c = buildCorpus(corpusVideos);
    expect(rankVideos(c, 'SwiftData', 'transcript').ranked).toHaveLength(0); // only in title and code
    expect(rankVideos(c, 'SwiftData', 'code').ranked.map(r => r.video.id)).toEqual(['7']);
    expect(rankVideos(c, 'SwiftData', 'both').ranked.map(r => r.video.id)).toEqual(['7']);
  });

  it('language keeps only code examples in that language', () => {
    expect(rankVideos(buildCorpus(corpusVideos, 'objc'), 'interface', 'code').ranked.map(r => r.video.id)).toEqual(['7']);
    expect(rankVideos(buildCorpus(corpusVideos, 'swift'), 'interface', 'code').ranked).toHaveLength(0);
  });
});

describe('findEvidence', () => {
  it('puts the line holding the most distinct terms first, with its neighbours', () => {
    const v = video('x', 'T', 'one macro line\nlead\nObservation and the macro together\ntail\nlast');
    const { matchers } = rankVideos(buildCorpus([v]), 'Observation macro');
    const ev = findEvidence(v, matchers);
    expect(ev[0]).toEqual({ type: 'transcript', context: 'lead ... Observation and the macro together ... tail', timestamp: undefined });
    expect(ev.length).toBeLessThanOrEqual(3);
  });

  it('adds code evidence in the classic shape', () => {
    const { matchers } = rankVideos(buildCorpus([withCode]), 'SwiftData');
    const ev = findEvidence(withCode, matchers, 'code');
    expect(ev[0].context).toBe('[swift] Model: import SwiftData');
  });
});

describe('handleSearchWWDCContent ranking routes', () => {
  beforeEach(() => {
    jest.mocked(loadGlobalMetadata).mockResolvedValue({
      version: '1.0',
      lastUpdated: '2025-01-01',
      totalVideos: corpusVideos.length,
      topics: [],
      years: ['2024'],
      statistics: { byTopic: {}, byYear: {}, videosWithCode: 0, videosWithTranscript: 0, videosWithResources: 0 },
    });
    jest.mocked(loadYearIndex).mockResolvedValue({
      year: '2024',
      videoCount: corpusVideos.length,
      topics: [],
      videos: corpusVideos.map(({ id, year, title, topics, duration, url }) => (
        { id, year, title, topics, duration, hasCode: true, hasTranscript: true, url, dataFile: `videos/2024-${id}.json` })),
    });
    jest.mocked(loadVideoData).mockImplementation(async (_y: string, id: string) => {
      const found = corpusVideos.find(v => v.id === id);
      if (!found) {
        throw new Error(`Video not found: ${id}`);
      }
      return found;
    });
  });

  it('classic needs the exact text; relevance forgives a typo', async () => {
    const found = await handleSearchWWDCContent('Observation macro', 'both', undefined, undefined, 5, false, undefined, 'classic');
    expect(found).toContain('(ASL)'); // its transcript holds the phrase, and classic keeps the ASL twin
    const out = await handleSearchWWDCContent('Observtion macro', 'both', undefined, undefined, 5, false, undefined, 'classic');
    expect(out).toBe('No content found containing "Observtion macro".');
    const relevant = await handleSearchWWDCContent('Observtion macro', 'both', undefined, undefined, 5, false, undefined, 'relevance');
    expect(relevant).toContain('## [Discover Observation in SwiftUI]');
  });

  it('relevance finds it, drops the ASL twin and labels partial matches', async () => {
    const out = await handleSearchWWDCContent('Observation macro', 'both', undefined, undefined, 5, false, undefined, 'relevance');
    expect(out).toContain('## [Discover Observation in SwiftUI]');
    expect(out).not.toContain('(ASL)');
    expect(out).toContain('matches 1 of 2 terms'); // the macros-only video
    expect(out).not.toContain('No video contains every term');
  });

  it('relevance says so when no video holds every term', async () => {
    const out = await handleSearchWWDCContent('Observation shaders', 'both', undefined, undefined, 5, false, undefined, 'relevance');
    expect(out).toContain('No video contains every term; results match some of: observation, shaders.');
  });

  it('rejects a ranking value outside the enum as an error result', async () => {
    // @ts-expect-error deliberately outside the Ranking enum
    const out = await handleSearchWWDCContent('x', 'both', undefined, undefined, 5, false, undefined, 'bogus');
    expect(out).toMatch(/^Error: Failed to search WWDC content: Invalid ranking "bogus"/);
  });
});
