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

import { PROCESSING_LIMITS } from '../../src/utils/constants.js';

const DATA = 'https://developer.apple.com/tutorials/data';
const fixture = (name: string): string => readFileSync(join(__dirname, '..', 'fixtures', name), 'utf-8');
// apple-index-uikit-uiwindowscene.json is https://developer.apple.com/tutorials/data/index/uikit pruned to the
// 'swift' language (the 'occ' language is dropped) and then to every node on a path leading to
// /documentation/uikit/uiwindowscene: the UIKit module node plus the three ancestor chains
// (app-and-environment > scenes, app-and-environment > multitasking-on-ipad-mac-and-apple-vision-pro > scenes,
// windows-and-screens > scenes) that each end in a UIWindowScene node with its own children removed. Every kept node
// keeps all its own keys (path, title, type) unchanged. Regenerate: keep a node when its path is that symbol (minus its
// children) or when one of its children is kept; verified equal to the saved file on 2026-10-02.
const served: Record<string, string> = {
  [`${DATA}/documentation/swiftdata.json`]: 'apple-docjson-swiftdata.json',
  [`${DATA}/documentation/vision.json`]: 'apple-docjson-vision.json',
  [`${DATA}/documentation/vision/detectbarcodesrequest.json`]: 'apple-docjson-vision-detectbarcodesrequest.json',
  [`${DATA}/documentation/vision/detectdocumentsegmentationrequest.json`]: 'apple-docjson-vision-detectdocumentsegmentationrequest.json',
  [`${DATA}/documentation/vision/detecttextrectanglesrequest.json`]: 'apple-docjson-vision-detecttextrectanglesrequest.json',
  [`${DATA}/documentation/swiftui/food-truck-building-a-swiftui-multiplatform-app.json`]: 'apple-docjson-swiftui-food-truck.json',
  [`${DATA}/tutorials/swiftui/creating-and-combining-views.json`]: 'apple-tutorialjson-creating-and-combining-views.json',
  [`${DATA}/index/uikit`]: 'apple-index-uikit-uiwindowscene.json',
};
const requested: string[] = [];

describe('resolve_references_batch asset references on real pages', () => {
  it('renders no url-less asset entry (image, video, file) on a tutorial page', async () => {
    // creating-and-combining-views carries 48 image, 28 file and 2 video references, none with a url.
    const page = JSON.parse(fixture('apple-tutorialjson-creating-and-combining-views.json'));
    const urlless = Object.values<{ type: string; url?: string }>(page.references).filter(r => !r.url);
    expect(new Set(urlless.map(r => r.type))).toEqual(new Set(['image', 'file', 'video']));

    // convertToJsonApiUrl drops the first /tutorials/ segment, so the doubled one reaches data/tutorials/swiftui/...
    const text = await handleResolveReferencesBatch('https://developer.apple.com/tutorials/tutorials/swiftui/creating-and-combining-views', 1000);

    expect(text).toContain('# References from Creating and combining views');
    expect(text).not.toContain('(#)');
    // the page's one untitled reference is the download archive, which has a url and must stay listed
    expect(text.split('[Unknown]').length - 1).toBe(1);
    expect(text).toContain('[Unknown](https://developer.apple.com/downloads/com.apple.SwiftUI/CreatingAndCombiningViews.zip)');
  });

  it('keeps the download reference of a sample-code page, which carries the archive url', async () => {
    const page = JSON.parse(fixture('apple-docjson-swiftui-food-truck.json'));
    const downloads = Object.values<{ type: string; url?: string }>(page.references).filter(r => r.type === 'download');
    expect(downloads.length).toBeGreaterThan(0);
    expect(downloads[0].url).toBeTruthy();

    const text = await handleResolveReferencesBatch('https://developer.apple.com/documentation/swiftui/food-truck-building-a-swiftui-multiplatform-app', 1000);

    expect(text).toContain('FoodTruckBuildingASwiftUIMultiplatformApp.zip');
  });
});


describe('resolve_references_batch url-less references', () => {
  it('keeps a url-less non-image reference as a "#" entry while still dropping every image asset', async () => {
    // Apple emitted no url-less reference other than type image in any page checked, so one is injected
    // into the real SwiftData page (topic type, no url) to prove only images are dropped.
    const page = JSON.parse(fixture('apple-docjson-swiftdata.json'));
    const imageIds = Object.keys(page.references).filter(id => page.references[id].type === 'image');
    expect(imageIds.length).toBeGreaterThan(0);
    page.references['doc://injected/urlless'] = { identifier: 'doc://injected/urlless', title: 'Urlless Topic', type: 'topic', role: 'collection' };
    (global.fetch as jest.Mock).mockImplementation(() => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(page) }));

    const text = await handleResolveReferencesBatch('https://developer.apple.com/documentation/swiftdata', 1000);

    expect(text).toContain('### [Urlless Topic](#)');
    expect(text).not.toContain('[Unknown]');
  });
});

describe('get_platform_compatibility symbol sampling limits', () => {
  const visionUrl = 'https://developer.apple.com/documentation/vision';
  const symbolRequests = (): string[] => requested.filter(u => u.includes('/documentation/vision/'));
  const serveVisionWithSymbols = (symbol: (url: string) => Promise<unknown>): void => {
    (global.fetch as jest.Mock).mockImplementation((url: string) => {
      requested.push(url);
      if (url === `${DATA}/documentation/vision.json`) {
        const body = JSON.parse(fixture('apple-docjson-vision.json'));
        return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(body) });
      }
      return symbol(url);
    });
  };

  it('stops after the symbol fetch cap when symbol pages list no platforms', async () => {
    // A real Apple page whose metadata has no platforms stands in for every symbol page.
    const noPlatforms = JSON.parse(fixture('apple-docjson-swiftui-concepts-tutorial.json'));
    expect(noPlatforms.metadata.platforms).toBeUndefined();
    serveVisionWithSymbols(() => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(noPlatforms) }));

    const text = await handleGetPlatformCompatibility(visionUrl, 'framework');

    expect(symbolRequests()).toHaveLength(PROCESSING_LIMITS.MAX_FRAMEWORK_SYMBOL_FETCHES);
    expect(PROCESSING_LIMITS.MAX_FRAMEWORK_SYMBOL_FETCHES).toBe(9);
    expect(text).toBe(`No platform information available for: ${visionUrl}`);
  });

  it('reports an error instead of "no platform information" when every symbol fetch fails', async () => {
    serveVisionWithSymbols(() => Promise.resolve({ ok: false, status: 404, json: () => Promise.reject(new Error('not json')) }));

    const text = await handleGetPlatformCompatibility(visionUrl, 'framework');

    expect(symbolRequests()).toHaveLength(PROCESSING_LIMITS.MAX_FRAMEWORK_SYMBOL_FETCHES);
    expect(text).toMatch(/^Error: Failed to analyze platform compatibility: All 9 symbol page fetches failed: /);
  });
});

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
