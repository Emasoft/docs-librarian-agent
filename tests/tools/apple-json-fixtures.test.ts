/**
 * Regression tests for three tool defects, replayed against REAL Apple JSON saved under tests/fixtures
 * (byte-identical to developer.apple.com/tutorials/data responses; the UIKit index is a pruned subset of real nodes).
 * Apple is faked only at global.fetch (the seam tests/setup.ts already uses), serving those saved files.
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { handleResolveReferencesBatch } from '../../src/tools/resolve-references-batch.js';
import { handleGetPlatformCompatibility } from '../../src/tools/get-platform-compatibility.js';
import { searchFrameworkSymbols } from '../../src/tools/search-framework-symbols.js';
import { apiCache, indexCache } from '../../src/utils/cache.js';

const DATA = 'https://developer.apple.com/tutorials/data';
const fixture = (name: string): string => readFileSync(join(__dirname, '..', 'fixtures', name), 'utf-8');
const served: Record<string, string> = {
  [`${DATA}/documentation/swiftdata.json`]: 'apple-docjson-swiftdata.json',
  [`${DATA}/documentation/vision.json`]: 'apple-docjson-vision.json',
  [`${DATA}/documentation/vision/detectbarcodesrequest.json`]: 'apple-docjson-vision-detectbarcodesrequest.json',
  [`${DATA}/documentation/vision/detectdocumentsegmentationrequest.json`]: 'apple-docjson-vision-detectdocumentsegmentationrequest.json',
  [`${DATA}/documentation/vision/detecttextrectanglesrequest.json`]: 'apple-docjson-vision-detecttextrectanglesrequest.json',
  [`${DATA}/index/uikit`]: 'apple-index-uikit-uiwindowscene.json',
};
const requested: string[] = [];

beforeEach(() => {
  apiCache.clear();
  indexCache.clear();
  requested.length = 0;
  (global.fetch as jest.Mock).mockReset();
  (global.fetch as jest.Mock).mockImplementation((url: string) => {
    requested.push(url);
    const file = served[url];
    if (!file) {
      throw new Error(`unexpected fetch ${url}`);
    }
    const body = JSON.parse(fixture(file));
    return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(body) });
  });
});

describe('resolve_references_batch ordering', () => {
  it('puts ModelContext in the first 20 of SwiftData and renders no Unknown image-asset entry', async () => {
    const text = await handleResolveReferencesBatch('https://developer.apple.com/documentation/swiftdata', 20);

    expect(text).toContain('ModelContext');
    expect(text).not.toContain('[Unknown]');
  });
});

describe('get_platform_compatibility on a framework page without metadata.platforms', () => {
  it('reports the platforms of the first symbol children and says the page itself lists none', async () => {
    const text = await handleGetPlatformCompatibility('https://developer.apple.com/documentation/vision', 'framework');

    expect(text).toContain('This page itself lists no platforms');
    expect(text).toContain('**iOS**');
    expect(text).not.toContain('No platform information available');
    // articles and sample code come first in Vision; only symbol pages are sampled
    expect(requested.filter(u => u.includes('/vision/'))).toEqual([
      `${DATA}/documentation/vision/detectbarcodesrequest.json`,
      `${DATA}/documentation/vision/detectdocumentsegmentationrequest.json`,
      `${DATA}/documentation/vision/detecttextrectanglesrequest.json`,
    ]);
  });

  it('still fails visibly when related lookup is off, so nothing can supply platforms', async () => {
    const text = await handleGetPlatformCompatibility('https://developer.apple.com/documentation/vision', 'single', false);

    expect(text).toBe('No platform information available for: https://developer.apple.com/documentation/vision');
  });
});

describe('search_framework_symbols deduplication', () => {
  it('lists a class once although Apple files it under several topic groups', async () => {
    const repeats = fixture('apple-index-uikit-uiwindowscene.json').split('"path": "/documentation/uikit/uiwindowscene"').length - 1;
    expect(repeats).toBeGreaterThan(1);

    const text = await searchFrameworkSymbols('uikit', 'class', undefined, 'swift', 10);

    expect(text.split('(https://developer.apple.com/documentation/uikit/uiwindowscene)').length - 1).toBe(1);
  });
});
