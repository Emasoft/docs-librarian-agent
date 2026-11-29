/**
 * Hand-made RecalledSection values for the report and inline-output tests (TRDD-FG8GXGEF Part 3c). The unit starts at a
 * non-zero offset of its page so that the window-range arithmetic (window range minus unit start) is exercised for real.
 */

import type { RecalledSection } from '../../../src/tools/cc-docs/cc-docs-recall.js';

export const UNIT_OFFSET = 100;

export interface FakeRecalledOptions {
  pageSlug: string;
  pageTitle: string;
  headingPath: string[];
  id: string;
  /** The whole unit text, heading line included. */
  text: string;
  score: number;
  /** The best window as offsets INSIDE the unit text (default: the whole unit). */
  window?: { start: number; end: number };
  /** Repeated table header outside the window range (default none). */
  prefix?: string;
  label?: string;
}

export function fakeRecalled(o: FakeRecalledOptions): RecalledSection {
  const window = o.window ?? { start: 0, end: o.text.length };
  const bestWindow = {
    windowIndex: 1,
    windowCount: 1,
    label: o.label ?? 'window 1/1',
    range: { start: UNIT_OFFSET + window.start, end: UNIT_OFFSET + window.end },
    prefix: o.prefix ?? '',
    score: o.score,
  };
  return {
    section: {
      id: o.id,
      parentId: null,
      headingPath: o.headingPath,
      level: 2,
      body: o.text,
      pageUrl: `https://code.claude.com/docs/en/${o.pageSlug}.md`,
      pageTitle: o.pageTitle,
      slug: o.pageSlug,
      summary: undefined,
      topicPaths: [],
    },
    unit: {
      id: o.id,
      parentId: null,
      headingPath: o.headingPath,
      level: 2,
      byteRange: { start: UNIT_OFFSET, end: UNIT_OFFSET + o.text.length },
      body: o.text,
      text: o.text,
    },
    score: o.score,
    windows: [bestWindow],
    bestWindow,
  };
}
