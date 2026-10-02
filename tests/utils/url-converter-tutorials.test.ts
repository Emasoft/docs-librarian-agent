/**
 * convertToJsonApiUrl: every web URL form maps to the JSON URL Apple actually serves (each expected URL returns HTTP 200).
 */

import { convertToJsonApiUrl } from '../../src/utils/url-converter.js';

const DATA = 'https://developer.apple.com/tutorials/data';

describe('convertToJsonApiUrl URL forms', () => {
  it('maps a documentation URL under data/documentation', () => {
    expect(convertToJsonApiUrl('https://developer.apple.com/documentation/swiftui/view')).toBe(`${DATA}/documentation/swiftui/view.json`);
  });

  it('maps a tutorial page URL keeping the tutorials/ segment (data/swiftui/... is a 404)', () => {
    expect(convertToJsonApiUrl('https://developer.apple.com/tutorials/swiftui/creating-and-combining-views')).toBe(
      `${DATA}/tutorials/swiftui/creating-and-combining-views.json`,
    );
  });

  it('maps a tutorial collection URL with a trailing slash keeping the tutorials/ segment', () => {
    expect(convertToJsonApiUrl('https://developer.apple.com/tutorials/app-dev-training/')).toBe(`${DATA}/tutorials/app-dev-training.json`);
  });

  it('maps a design URL under data/design', () => {
    expect(convertToJsonApiUrl('https://developer.apple.com/design/human-interface-guidelines/layout')).toBe(
      `${DATA}/design/human-interface-guidelines/layout.json`,
    );
  });

  it.each(['#overview', '?q=1'])('maps a documentation URL ending in /%s without a stray slash before .json', (suffix) => {
    expect(convertToJsonApiUrl(`https://developer.apple.com/documentation/swiftui/view/${suffix}`)).toBe(`${DATA}/documentation/swiftui/view.json`);
  });

  it.each(['#overview', '?q=1'])('maps a tutorial URL ending in /%s without a stray slash before .json', (suffix) => {
    expect(convertToJsonApiUrl(`https://developer.apple.com/tutorials/app-dev-training/${suffix}`)).toBe(`${DATA}/tutorials/app-dev-training.json`);
  });
});
