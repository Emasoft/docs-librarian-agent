/**
 * Shared section-tree fixtures for the cc-docs section-tree tests.
 */

/** An H2 with two H3 children, followed by a second H2 leaf. */
export const GUIDE_WITH_STEPS_TEXT = [
  '## Guide',
  '',
  'Lead text of guide.',
  '',
  '### First step',
  '',
  'Body of first step.',
  '',
  '### Second step',
  '',
  'Body of second step.',
  '',
  '## Next',
  '',
  'Body of next.',
].join('\n');
