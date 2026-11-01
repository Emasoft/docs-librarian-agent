/**
 * TRDD-U2RD1RG6 increment 2 - parser for one Apple release-notes page (DocC JSON).
 *
 * Structure (measured over all 122 Xcode and iOS pages on 2026-11-01): primaryContentSections[0].content is a flat array:
 * H2 "Overview" and its paragraphs, then H3 (framework or area), H4 (kind), then lists. Blocks seen: paragraph,
 * unorderedList, orderedList, aside, thematicBreak; list items hold paragraph, codeListing, nested lists and aside.
 * Sections are keyed by heading text, never by anchor (anchors repeat). The parser fails only when
 * primaryContentSections is missing; every node it does not know is kept as text or as a visible marker, never dropped.
 */

import { AppError, ErrorType } from '../../types/error.js';
import { renderInline, unsupportedNodeMarker, type InlineReferences } from '../doc-formatter.js';
import { logger } from '../../utils/logger.js';

export interface ParsedKind {
  /** H4 text exactly as found (not limited to the four known kinds). */
  kind: string;
  /** One rendered Markdown string per list item; several paragraphs of an item are joined by a blank line. */
  bullets: string[];
}

export interface ParsedSection {
  /** H3 text. */
  framework: string;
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
  return asArray(node.items)
    .map((item, index) => {
      const marker = ordered ? `${index + 1}. ` : '- ';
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

/** Bullets of a list block: one string per item (a non-list block under a kind counts as one bullet). */
function bulletsOf(block: unknown, references: InlineReferences): string[] {
  const node = asNode(block);
  if (node.type === 'unorderedList' || node.type === 'orderedList') {
    return asArray(node.items).map((item) => renderBlocks(asNode(item).content, references));
  }
  return [renderBlock(block, references)];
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
  const sections: ParsedSection[] = [];
  let currentSection: ParsedSection | undefined;
  let currentKind: ParsedKind | undefined;
  let inOverview = true;

  for (const part of root.primaryContentSections) {
    const partNode = asNode(part);
    if (partNode.kind !== 'content') {
      logger.warn(`apple-sdk: primary content section of kind ${String(partNode.kind)} in ${slug} is not parsed`);
      continue;
    }
    for (const block of asArray(partNode.content)) {
      const node = asNode(block);
      if (node.type === 'heading' && typeof node.text === 'string' && (node.level === 2 || node.level === 3 || node.level === 4)) {
        const text = node.text.trim();
        if (node.level === 2 && text === 'Overview') {
          inOverview = true;
        } else if (node.level === 4 && currentSection !== undefined) {
          inOverview = false;
          currentKind = { kind: text, bullets: [] };
          currentSection.kinds.push(currentKind);
        } else {
          // H3, or an H2 other than Overview, opens a section; an H4 before any section opens one named after the kind.
          inOverview = false;
          currentSection = { framework: text, kinds: [] };
          sections.push(currentSection);
          currentKind = undefined;
          if (node.level === 4) {
            currentKind = { kind: text, bullets: [] };
            currentSection.kinds.push(currentKind);
          }
        }
        continue;
      }
      if (inOverview) {
        overview.push(renderBlock(block, references));
        continue;
      }
      if (currentKind === undefined) {
        currentKind = { kind: NO_KIND_HEADING, bullets: [] };
        currentSection?.kinds.push(currentKind);
      }
      currentKind.bullets.push(...bulletsOf(block, references));
    }
  }

  const overviewText = overview.join('\n\n');
  return { title, overview: overviewText, isBeta: /\bbeta\b/i.test(`${title}\n${overviewText}`), sections };
}
