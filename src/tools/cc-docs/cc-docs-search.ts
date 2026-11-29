/**
 * TRDD-FG8GXGEF Part 3c: the Jev row of an index page. The pass-1 index scorer (scoreIndexPagesWithJev) that used to live
 * here is gone: the search now scores pages through the recall module (cc-docs-recall.ts), which builds its own page rows
 * from this one. The function stays in this module because scripts_dev/measure-pass1-recall.ts imports it from here.
 */

import type { JevRow } from '../../utils/jev-select.js';
import type { LiveIndexPage } from './live-index.js';

/**
 * Explicit JevRow conversion from an index page: title, summary, canonical URL and EVERY topic path of the page, joined by
 * " | " (the primary path first). Empty/missing optional fields are omitted, not sent as empty strings. Explicit fields
 * only: never spread the domain object. WHY the narrow page type: only these four fields are read, so a corpus page (which
 * has no compatibility field `topic`) is accepted as it is.
 */
export function liveIndexPageToJevRow(page: Pick<LiveIndexPage, 'title' | 'url' | 'summary' | 'topicPaths'>): JevRow {
  const row: JevRow = { title: page.title, url: page.url };
  if (page.summary) {
    row.summary = page.summary;
  }
  // Every distinct placement path, primary first. The joined value is a LIST
  // of topic paths, not a single path: the separator is the literal " | ".
  const topics = page.topicPaths.join(' | ');
  if (topics) {
    row.topics = topics;
  }
  return row;
}
