/**
 * TRDD-WXJTXCAY increment 7a — markdown-blocks shared patterns.
 */

import {
  H2_PATTERN,
  H3_PATTERN,
  RAW_HEADING_PATTERN,
} from '../../../src/tools/cc-docs/markdown-blocks.js';

describe('TRDD-WXJTXCAY increment 7a — markdown blocks', () => {
  it('exported RegExp constants carry no g or y flag, so sharing them leaks no lastIndex', () => {
    for (const re of [H2_PATTERN, H3_PATTERN, RAW_HEADING_PATTERN]) {
      expect(re.global).toBe(false);
      expect(re.sticky).toBe(false);
    }
  });
});
