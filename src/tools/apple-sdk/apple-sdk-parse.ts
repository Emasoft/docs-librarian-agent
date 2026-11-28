/**
 * TRDD-U2RD1RG6 increment 2 - parser for one Apple release-notes page (DocC JSON).
 *
 * Structure (measured over all 351 listed pages of the 7 sources on 2026-11-01): primaryContentSections[0].content is a flat array:
 * H2 "Overview" and its paragraphs, then H3 (framework or area), H4 (kind), then lists. Blocks seen: paragraph,
 * unorderedList, orderedList, aside, thematicBreak; list items hold paragraph, codeListing, nested lists and aside. Non-list blocks
 * directly under a kind (paragraph, aside, codeListing: 79 over 351 pages) are kept as the kind's "note" entries, not as bullets.
 * Safari 16.5 uses H2 for the area and H3 for the kind (section level 2); an H3 under an H2 is a kind only when no H4 follows it
 * before the next H2 or H3, otherwise it is a framework section tagged with that H2 as its area.
 * Sections are keyed by heading text, never by anchor (anchors repeat). The parser fails only when
 * primaryContentSections is missing; every node it does not know is kept as text or as a visible marker, never dropped.
 */

import { AppError, ErrorType } from '../../types/error.js';
import { renderInline, unsupportedNodeMarker, type InlineReferences } from '../doc-formatter.js';
import { logger } from '../../utils/logger.js';

/**
 * One block under a kind, in page order. WHY one ordered list (TRDD-U2RD1RG6 review of df43527): separate notes and bullets
 * arrays lost the position of a note that followed a bullet (macos-13_1, SwiftUI Navigation). A bullet is a list item; a note is
 * any other block (paragraph, aside, codeListing, H5/H6 sub-label).
 */
export interface ParsedEntry {
  type: 'note' | 'bullet';
  /** Rendered Markdown; several paragraphs of a list item are joined by a blank line. */
  text: string;
}

export interface ParsedKind {
  /** H4 text exactly as found (not limited to the four known kinds). */
  kind: string;
  /** Everything under the kind in page order; counts and filters derive from this one list. */
  entries: ParsedEntry[];
}

export interface ParsedSection {
  /** H3 text (H2 text when level is 2). */
  framework: string;
  /** 3 for an H3 section; 2 for an H2 other than Overview (Safari 16.5 uses H2 for the area and H3 for the kind). */
  level: 2 | 3;
  /** For a level-3 section opened under an H2 other than Overview: that H2 text. */
  area?: string;
  kinds: ParsedKind[];
}

/** A page published before its final release. */
export type Prerelease = 'beta' | 'release-candidate';

export interface ParsedPage {
  title: string;
  overview: string;
  /** Set when the title or the first Overview paragraph announces a beta or a release candidate. */
  prerelease: Prerelease | null;
  /** True when the page abstract starts with "Released " (Safari pages: "Released October 26, 2026 - 27.2"); Apple's own statement that it is final. */
  released: boolean;
  sections: ParsedSection[];
}

/** Kind label for list content that sits under an H3 with no H4 before it. */
export const NO_KIND_HEADING = '(no kind heading)';

/** Section label for an H4 that appears before any H3 (TRDD-U2RD1RG6: the H4 text is the kind, not a framework name). */
export const NO_FRAMEWORK_HEADING = '(no framework heading)';
/**
 * A version followed by beta or by Release Candidate / RC, e.g. "iOS 27.3 beta includes ..." or "Xcode 15 RC", or the words "this beta".
 * WHY the first Overview paragraph (TRDD-U2RD1RG6 review of acb1fdb, M2): the first SENTENCE alone missed a page whose beta
 * wording sits later. The cost is a flag on some final releases (watchOS 6 "bundled with Xcode 11 beta"); that is safe because the
 * tool labels only the platform's newest page (or a concurrent older-major newest, see prereleaseSuffix) and gives every other flagged page nothing.
 * WHY no entry-text signal (D-PRERELEASE v3): the final iOS 27.2 page keeps "not included in this beta" in its Known Issues; entries are not evidence.
 */
// WHY two top-level alternatives instead of \b(?:A|B)\b: same matches, and no quantified group opens inside another group (TRDD-MK1FVPR7).
const BETA_ANNOUNCEMENT = /\b\d+(?:\.\d+)*\s+beta\b|\bthis beta\b/i;
const RELEASE_CANDIDATE_ANNOUNCEMENT = /\b\d+(\.\d+)*\s+(?:release\s+candidate|rc)\b/i;

function detectPrerelease(text: string): Prerelease | null {
  if (BETA_ANNOUNCEMENT.test(text)) {
    return 'beta';
  }
  return RELEASE_CANDIDATE_ANNOUNCEMENT.test(text) ? 'release-candidate' : null;
}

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

/** True when an H4 occurs after blocks[from] and before the next H2 or H3. */
function h4FollowsBeforeNextH2OrH3(blocks: unknown[], from: number): boolean {
  for (let index = from + 1; index < blocks.length; index += 1) {
    const node = asNode(blocks[index]);
    if (node.type !== 'heading') {
      continue;
    }
    if (node.level === 4) {
      return true;
    }
    if (node.level === 2 || node.level === 3) {
      return false;
    }
  }
  return false;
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
  // area is the text of the open H2 other than Overview; it tags the level-3 sections opened under it.
  const open: { section?: ParsedSection; kind?: ParsedKind; area?: string } = {};
  let inOverview = true;

  const openSection = (framework: string, level: 2 | 3, area?: string): ParsedSection => {
    // An H2 that turned out to be a container of framework H3s (no kind, no content of its own) is not a section.
    if (level === 3 && open.section?.level === 2 && open.section.kinds.length === 0) {
      sections.splice(sections.indexOf(open.section), 1);
    }
    const section: ParsedSection = area === undefined ? { framework, level, kinds: [] } : { framework, level, area, kinds: [] };
    sections.push(section);
    open.section = section;
    open.kind = undefined;
    return section;
  };
  const openKind = (section: ParsedSection, kind: string): ParsedKind => {
    const opened: ParsedKind = { kind, entries: [] };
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
    const blocks = asArray(partNode.content);
    for (let index = 0; index < blocks.length; index += 1) {
      const block = blocks[index];
      const node = asNode(block);
      if (node.type === 'heading' && typeof node.text === 'string' && typeof node.level === 'number' && node.level >= 2 && node.level <= 6) {
        const text = node.text.trim();
        if (node.level === 2 && text === 'Overview') {
          // WHY reset (TRDD-U2RD1RG6 review of df43527): content after a second Overview must not attach to the previous section or kind.
          inOverview = true;
          open.section = undefined;
          open.kind = undefined;
          open.area = undefined;
        } else if (node.level === 2) {
          // An H2 other than Overview opens a level-2 section; its H3 headings are kinds unless an H4 follows (see below).
          inOverview = false;
          open.area = text;
          openSection(text, 2);
        } else if (node.level === 3 && open.area !== undefined) {
          inOverview = false;
          // WHY structural (TRDD-U2RD1RG6 review of df43527): Safari 16.5 puts kinds on H3 under an H2 area, but a future page may put
          // framework H3s with kind H4s under an H2; an H4 before the next H2 or H3 tells the two layouts apart without a title list.
          if (open.section?.level === 2 && !h4FollowsBeforeNextH2OrH3(blocks, index)) {
            openKind(open.section, text);
          } else {
            openSection(text, 3, open.area);
          }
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
          currentKind().entries.push({ type: 'note', text: `**${text}**` });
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
        for (const item of asArray(node.items)) {
          kind.entries.push({ type: 'bullet', text: renderBlocks(asNode(item).content, references) });
        }
      } else {
        kind.entries.push({ type: 'note', text: renderBlock(block, references) });
      }
    }
  }
  const prerelease = detectPrerelease(title) ?? detectPrerelease(firstOverviewParagraph ?? '');
  const released = renderInline(root.abstract, references).trimStart().startsWith('Released ');
  return { title, overview: overview.join('\n\n'), prerelease, released, sections };
}
