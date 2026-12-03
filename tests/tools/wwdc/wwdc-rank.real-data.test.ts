/**
 * Relevance route on the REAL pinned WWDC corpus (no mocks). Skipped, with a printed reason, unless
 * DOCS_LIBRARIAN_WWDC_DATA_DIR points at an extracted wwdc-data archive (CI installs the pinned one).
 */

// Deliberate misspelling used as fuzzy-match test input; kept out of the global dictionary.
// cspell:ignore concurency
import { handleSearchWWDCContent } from '../../../src/tools/wwdc/wwdc-handlers.js';
import { WWDC_DATA } from '../../../src/utils/constants.js';

const dataDir = process.env[WWDC_DATA.DIR_ENV];
const suite = dataDir ? describe : describe.skip;
if (!dataDir) {
  // eslint-disable-next-line no-console
  console.log(`wwdc-rank.real-data: skipped, ${WWDC_DATA.DIR_ENV} is not set (point it at an extracted wwdc-data archive)`);
}

const titles = (out: string): string[] => [...out.matchAll(/^## \[(.+?)\]\(/gm)].map(m => m[1]);

async function search(query: string, limit = 10): Promise<string[]> {
  const out = await handleSearchWWDCContent(query, 'both', undefined, undefined, limit, false, undefined, 'relevance');
  expect(out).not.toMatch(/^Error:/);
  return titles(out);
}

suite('relevance route on the real WWDC corpus', () => {
  // The first call builds the folded corpus and vocabulary (about 5 s); later calls reuse it.
  let buildMs = 0;
  beforeAll(async () => {
    const started = Date.now();
    await search('warm up');
    buildMs = Date.now() - started;
  }, 120000);

  it('builds the corpus and vocabulary in under 10 s of search time', () => {
    expect(buildMs).toBeLessThan(10000 + 2000); // + the one-off JSON load shared with classic
  });

  it('"Observation macro" finds Discover Observation in SwiftUI in the top 3', async () => {
    expect((await search('Observation macro')).slice(0, 3)).toContain('Discover Observation in SwiftUI');
  });

  it('"visionOS immersive space" puts an immersive title first', async () => {
    expect((await search('visionOS immersive space'))[0].toLowerCase()).toContain('immersive');
  });

  it('"Vision Pro" finds a visionOS title in the top 3', async () => {
    expect((await search('Vision Pro')).slice(0, 3).some(t => /visionos/i.test(t))).toBe(true);
  });

  it('"Swift concurrency" finds Embracing Swift concurrency first', async () => {
    expect((await search('Swift concurrency'))[0]).toBe('Embracing Swift concurrency');
  });

  it('the typo "Swift concurency" finds the same first result', async () => {
    expect((await search('Swift concurency'))[0]).toBe('Embracing Swift concurrency');
  });

  it('"actors" finds Protect mutable state with Swift actors in the top 3', async () => {
    expect((await search('actors')).slice(0, 3)).toContain('Protect mutable state with Swift actors');
  });

  it('"async/await" finds Meet async/await in Swift first', async () => {
    expect((await search('async/await'))[0]).toMatch(/^Meet async\/await/);
  });

  it.each(['SwiftUI', 'machine learning', 'accessibility'])('"%s" has a title match first', async query => {
    const first = (await search(query))[0].toLowerCase();
    expect(query.toLowerCase().split(' ').some(w => first.includes(w))).toBe(true);
  });

  it('never returns an (ASL) twin', async () => {
    for (const q of ['State of the Union', 'SwiftUI', 'accessibility']) {
      expect((await search(q, 50)).filter(t => /\(ASL\)$/.test(t))).toEqual([]);
    }
  });

  it('answers a query in under 500 ms once the corpus is built', async () => {
    const started = Date.now();
    await search('Live Activities');
    expect(Date.now() - started).toBeLessThan(500);
  });
});
