/**
 * TRDD-U2RD1RG6 increment 2 - parser for one Apple release-notes page (DocC JSON).
 *
 * Structure (measured over all 122 Xcode and iOS pages on 2026-11-01): primaryContentSections[0].content is a flat array:
 * H2 "Overview" and its paragraphs, then H3 (framework or area), H4 (kind), then lists. Blocks seen: paragraph,
 * unorderedList, orderedList, aside, thematicBreak; list items hold paragraph, codeListing, nested lists and aside. Non-list blocks
 * directly under a kind (paragraph, aside, codeListing: 79 over 351 pages) are kept as the kind's notes, not as bullets; Safari 16.5
 * uses H2 for the area and H3 for the kind (section level 2).
 * Sections are keyed by heading text, never by anchor (anchors repeat). The parser fails only when
 * primaryContentSections is missing; every node it does not know is kept as text or as a visible marker, never dropped.
 */

import { AppError, ErrorType } from '../../types/error.js';
import { renderInline, unsupportedNodeMarker, type InlineReferences } from '../doc-formatter.js';
import { logger } from '../../utils/logger.js';

export interface ParsedKind {
  /** H4 text exactly as found (not limited to the four known kinds). */
  kind: string;
  /**
   * Non-list blocks found directly under the kind (paragraph, aside, codeListing, ...), rendered, in page order.
   * WHY apart from bullets (TRDD-U2RD1RG6): the live scan found 79 such blocks; counted as bullets they inflated the item counts.
   */
  notes: string[];
  /** One rendered Markdown string per list item; several paragraphs of an item are joined by a blank line. */
  bullets: string[];
}

export interface ParsedSection {
  /** H3 text (H2 text when level is 2). */
  framework: string;
  /** 3 for an H3 section; 2 for an H2 other than Overview (Safari 16.5 uses H2 for the area and H3 for the kind). */
  level: 2 | 3;
  kinds: ParsedKind[];
}

export interface ParsedPage {
  title: string;
  overview: string;
  /** True when the title or the Overview says beta. */
  isBeta: boolean;
  sections: ParsedSection[];
}

/** Kind label for list content that sits under an H3 with no H4 before it. */
export const NO_KIND_HEADING = '(no kind heading)';

/** Section label for an H4 that appears before any H3 (TRDD-U2RD1RG6: the H4 text is the kind, not a framework name). */
export const NO_FRAMEWORK_HEADING = '(no framework heading)';

/**
 * A beta announcement in the first sentence of the Overview, e.g. "iOS 27.3 beta includes ...".
 * WHY the first sentence only (TRDD-U2RD1RG6 live scan, 351 pages): the whole Overview matched two FINAL releases, watchOS 6
 * ("bundled with Xcode 11 beta", sentence 2) and Xcode 13.4.1 ("Xcode 14 beta" in a parenthetical, sentence 3).
 */
const BETA_ANNOUNCEMENT = /\b\d+(\.\d+)*\s+beta\b/i;

type Node = Record<string, unknown>;

const asNode = (value: unknown): Node => (value !== null && typeof value === 'object' ? (value as Node) : {});
const asArray = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

/** Fence longer than any backtick run inside the code, so the block cannot be closed early. */
function fenceFor(code: string): string {
  const longest = Math.max(0, ...(code.match(/`+/g) ?? []).map((run) => run.length));
  return '`'.repeat(Math.max(3, longest + 1));
}

function renderBlocks(blocks: unknown, references: InlineReferences): string {
  return asArray(blocks)
    .map((block) => renderBlock(block, references))
    .join('\n\n');
}

function renderList(node: Node, references: InlineReferences, ordered: boolean): string {
  // WHY honour start (TRDD-U2RD1RG6): an ordered list that continues at 3 must not be renumbered from 1.
  const start = typeof node.start === 'number' && Number.isInteger(node.start) ? node.start : 1;
  return asArray(node.items)
    .map((item, index) => {
      const marker = ordered ? `${start + index}. ` : '- ';
      const text = renderBlocks(asNode(item).content, references);
      // WHY indent continuation lines: they stay inside the item when this list is nested in another one.
      return marker + text.split('\n').join('\n' + ' '.repeat(marker.length));
    })
    .join('\n');
}

function renderBlock(block: unknown, references: InlineReferences): string {
  const node = asNode(block);
  switch (node.type) {
    case 'paragraph':
      return renderInline(node.inlineContent, references);
    case 'codeListing': {
      const code = asArray(node.code).join('\n');
      const fence = fenceFor(code);
      const syntax = typeof node.syntax === 'string' ? node.syntax : '';
      return `${fence}${syntax}\n${code}\n${fence}`;
    }
    case 'aside': {
      const style = typeof node.style === 'string' ? node.style : '';
      const label = typeof node.name === 'string' && node.name !== '' ? node.name : style !== '' ? style.charAt(0).toUpperCase() + style.slice(1) : 'Note';
      return `${label}: ${renderBlocks(node.content, references)}`
        .split('\n')
        .map((line) => (line === '' ? '>' : `> ${line}`))
        .join('\n');
    }
    case 'unorderedList':
      return renderList(node, references, false);
    case 'orderedList':
      return renderList(node, references, true);
    case 'thematicBreak':
      return '---';
    default: {
      // Unknown block: keep whatever text it carries; only a node with none gets the marker.
      const text = Array.isArray(node.inlineContent) ? renderInline(node.inlineContent, references) : typeof node.text === 'string' ? node.text : '';
      if (text !== '') {
        return text;
      }
      logger.warn(`apple-sdk: unsupported block node type ${String(node.type)}; rendered as a marker`);
      return unsupportedNodeMarker(node.type);
    }
  }
}

export function parseReleaseNotesPage(json: unknown, slug: string): ParsedPage {
  const root = asNode(json);
  if (!Array.isArray(root.primaryContentSections)) {
    throw new AppError({
      type: ErrorType.PARSE_ERROR,
      message: `Apple release notes page ${slug} has no primaryContentSections; the page format changed.`,
      suggestions: ['Open the page on developer.apple.com and report the format change.'],
    });
  }
  const references = asNode(root.references) as InlineReferences;
  const title = typeof asNode(root.metadata).title === 'string' ? (asNode(root.metadata).title as string) : slug;

  const overview: string[] = [];
  let firstOverviewParagraph: string | undefined;
  const sections: ParsedSection[] = [];
  // WHY one state object: the helpers below assign these, and TypeScript does not track assignments made inside closures on plain `let`s.
  const open: { section?: ParsedSection; kind?: ParsedKind } = {};
  let inOverview = true;

  const openSection = (framework: string, level: 2 | 3): ParsedSection => {
    const section: ParsedSection = { framework, level, kinds: [] };
    sections.push(section);
    open.section = section;
    open.kind = undefined;
    return section;
  };
  const openKind = (section: ParsedSection, kind: string): ParsedKind => {
    const opened: ParsedKind = { kind, notes: [], bullets: [] };
    section.kinds.push(opened);
    open.kind = opened;
    return opened;
  };
  /** Content with no heading above it still needs a home: an unnamed kind (and section) is created, never a drop. */
  const currentKind = (): ParsedKind => open.kind ?? openKind(open.section ?? openSection(NO_FRAMEWORK_HEADING, 3), NO_KIND_HEADING);

  for (const part of root.primaryContentSections) {
    const partNode = asNode(part);
    if (partNode.kind !== 'content') {
      // WHY a visible marker as well as the log line (TRDD-U2RD1RG6): the reader of the overview must see that content was not parsed.
      logger.warn(`apple-sdk: primary content section of kind ${String(partNode.kind)} in ${slug} is not parsed`);
      overview.push(unsupportedNodeMarker(`section:${String(partNode.kind)}`));
      continue;
    }
    for (const block of asArray(partNode.content)) {
      const node = asNode(block);
      if (node.type === 'heading' && typeof node.text === 'string' && typeof node.level === 'number' && node.level >= 2 && node.level <= 6) {
        const text = node.text.trim();
        if (node.level === 2 && text === 'Overview') {
          inOverview = true;
        } else if (node.level === 2) {
          // An H2 other than Overview opens a level-2 section; its H3 and H4 headings are kinds (Safari 16.5).
          inOverview = false;
          openSection(text, 2);
        } else if (node.level === 3 && open.section?.level === 2) {
          openKind(open.section, text);
        } else if (node.level === 3) {
          inOverview = false;
          openSection(text, 3);
        } else if (node.level === 4) {
          inOverview = false;
          openKind(open.section ?? openSection(NO_FRAMEWORK_HEADING, 3), text);
        } else if (inOverview) {
          // H5 and H6 are sub-labels, not structure: a bold note on the current kind (or in the Overview).
          overview.push(`**${text}**`);
        } else {
          currentKind().notes.push(`**${text}**`);
        }
        continue;
      }
      if (inOverview) {
        const rendered = renderBlock(block, references);
        overview.push(rendered);
        if (node.type === 'paragraph' && firstOverviewParagraph === undefined) {
          firstOverviewParagraph = rendered;
        }
        continue;
      }
      if (node.type === 'thematicBreak') {
        continue; // a separator between kinds, not content
      }
      const kind = currentKind();
      if (node.type === 'unorderedList' || node.type === 'orderedList') {
        kind.bullets.push(...asArray(node.items).map((item) => renderBlocks(asNode(item).content, references)));
      } else {
        kind.notes.push(renderBlock(block, references));
      }
    }
  }
  const firstSentence = (firstOverviewParagraph ?? '').split(/(?<=[.!?])\s/)[0];
  return { title, overview: overview.join('\n\n'), isBeta: /\bbeta\b/i.test(title) || BETA_ANNOUNCEMENT.test(firstSentence), sections };
}
