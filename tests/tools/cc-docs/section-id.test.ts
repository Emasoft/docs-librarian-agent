/**
 * TRDD-WXJTXCAY increment 5a — sectionId derivation.
 *
 * Contract under test (one rule per `it`):
 * - the id is `<pageSlug>` ALONE for a unit with an EMPTY heading path, and
 *   `<pageSlug>--<pathSegment>--<pathSegment>…` otherwise;
 * - `pageSlug` is the page's FULL corpus-relative path minus the `.md`
 *   extension, each path segment slugified and the segments joined with `/`;
 * - the slug rule is pinned: A-Z mapped to a-z, every character outside
 *   [a-z0-9] becomes `-`, runs of `-` collapse to one, leading and trailing
 *   `-` are trimmed, ASCII ONLY, applied to each segment SEPARATELY;
 * - `_` and `~` are RESERVED MARKERS the slug rule can never produce;
 * - a heading that slugifies to nothing yields the segment `_`;
 * - the occurrence ordinal `~2`, `~3`… is appended to the LAST segment of the
 *   FULL `--`-joined chain of SLUGGED heading segments, per full chain.
 *
 * DOCUMENT ORDER IS A RECORDED DEVIATION: the ids do NOT sort into document
 * order, and no id component carries a positional index — document order is
 * satisfied by the TREE's order. A stable id and a string-sortable id are
 * mutually incompatible in general, and STABILITY is the stated requirement.
 * So the test below asserts that the ids are ASSIGNED in the tree's document
 * order, and deliberately does NOT assert that the id STRINGS sort into it.
 */

import { readFileSync } from 'node:fs';
import path from 'node:path';

import {
  deriveSectionIds,
  deriveSectionId,
  slugSegment,
} from '../../../src/tools/cc-docs/section-id.js';

const repoRoot = path.resolve(__dirname, '..', '..', '..');

/** A unit as the derivation consumes it: the RAW heading path, outermost first. */
interface UnitLike {
  headingPath: string[];
}

describe('TRDD-WXJTXCAY increment 5a — sectionId derivation', () => {
  it('derives the worked example exactly: the ordinal is per FULL chain', () => {
    // A page `p.md` (page part `p`), `## Setup` twice under `## A` and once
    // under `## B`. The third unit gets NO ordinal, because its full chain
    // differs, even though it shares the last segment `setup`.
    const units: UnitLike[] = [
      { headingPath: ['A', 'Setup'] },
      { headingPath: ['A', 'Setup'] },
      { headingPath: ['B', 'Setup'] },
    ];

    const ids = deriveSectionIds('p.md', units);

    expect(ids).toEqual(['p--a--setup', 'p--a--setup~2', 'p--b--setup']);
  });

  it('gives a unit with an EMPTY heading path the page part ALONE, with no `--`', () => {
    const ids = deriveSectionIds('p.md', [{ headingPath: [] }]);

    expect(ids).toEqual(['p']);
    expect(ids[0]).not.toContain('--');
  });

  it('uses the FULL corpus-relative path as the page part, not the last segment', () => {
    // Two pages can share a last segment; an id built from the last segment
    // alone would collide across pages.
    const ids = deriveSectionIds('plugin/overview.md', [{ headingPath: ['Setup'] }]);
    const other = deriveSectionIds('overview.md', [{ headingPath: ['Setup'] }]);

    expect(ids[0]).toBe('plugin/overview--setup');
    expect(other[0]).toBe('overview--setup');
    expect(ids[0]).not.toBe(other[0]);
  });

  it('strips the corpus root when the path starts with it, and uses the WHOLE path otherwise', () => {
    const stripped = deriveSectionIds('/docs/en/guide/setup.md', [{ headingPath: [] }]);
    const whole = deriveSectionIds('/other/root/page.md', [{ headingPath: [] }]);

    expect(stripped[0]).toBe('guide/setup');
    expect(whole[0]).toBe('other/root/page');
  });

  it('slugifies with the pinned rule: A-Z to a-z, non-[a-z0-9] to `-`, runs collapse, trimmed', () => {
    expect(slugSegment('Getting Started')).toBe('getting-started');
    expect(slugSegment('C++')).toBe('c');
    expect(slugSegment('C#')).toBe('c');
    expect(slugSegment('Example workflows 2')).toBe('example-workflows-2');
    expect(slugSegment('a---b')).toBe('a-b');
    expect(slugSegment('--trimmed--')).toBe('trimmed');
  });

  it('slugifies ASCII ONLY: a non-ASCII character becomes `-`, never its transliteration', () => {
    // `ï` is NOT `i`: the rule is ASCII only, and it is locale-independent.
    // A non-ASCII character in the MIDDLE survives as a `-`, so `naïve` is
    // `na-ve` and cannot collide with `nave`.
    expect(slugSegment('naïve')).toBe('na-ve');
    expect(slugSegment('nave')).toBe('nave');
    expect(slugSegment('naïve')).not.toBe(slugSegment('nave'));
  });

  it('separates a trailing non-ASCII heading from its ASCII twin via the ordinal', () => {
    // `café` slugifies to `caf`, because the pinned rule TRIMS the trailing
    // `-` the `é` became. So `café` and `caf` share a slug, and the
    // OCCURRENCE ORDINAL is what keeps their ids distinct — the format's
    // injectivity guarantee, and the reason the ordinal counts the SLUGGED
    // path rather than the raw text.
    const ids = deriveSectionIds('p.md', [
      { headingPath: ['café'] },
      { headingPath: ['caf'] },
    ]);

    expect(ids).toEqual(['p--caf', 'p--caf~2']);
  });

  it('yields `_` for a heading that slugifies to nothing, and `_` does not alias a heading', () => {
    expect(slugSegment('!!!')).toBe('_');
    expect(slugSegment('Section')).toBe('section');

    const ids = deriveSectionIds('p.md', [{ headingPath: ['!!!'] }]);
    expect(ids[0]).toBe('p--_');
  });

  it('separates two DIFFERENT headings that slugify alike via the occurrence ordinal', () => {
    const ids = deriveSectionIds('p.md', [
      { headingPath: ['C++'] },
      { headingPath: ['C#'] },
    ]);

    expect(ids).toEqual(['p--c', 'p--c~2']);
  });

  it('appends the ordinal to the LAST segment, never as a trailing `--` element', () => {
    const ids = deriveSectionIds('p.md', [
      { headingPath: ['A', 'Setup'] },
      { headingPath: ['A', 'Setup'] },
    ]);

    expect(ids[1]).toBe('p--a--setup~2');
    expect(ids[1]).not.toContain('--~');
  });

  it('never confuses an ordinal with a naturally-numbered heading', () => {
    const ids = deriveSectionIds('p.md', [
      { headingPath: ['Example workflows 2'] },
      { headingPath: ['Example workflows'] },
      { headingPath: ['Example workflows'] },
    ]);

    expect(ids[0]).toBe('p--example-workflows-2');
    expect(ids[1]).toBe('p--example-workflows');
    expect(ids[2]).toBe('p--example-workflows~2');
  });

  it('is STABLE: an unrelated section added elsewhere does not change an existing id', () => {
    const before = deriveSectionIds('p.md', [
      { headingPath: ['Alpha'] },
      { headingPath: ['Beta'] },
    ]);

    const after = deriveSectionIds('p.md', [
      { headingPath: ['Alpha'] },
      { headingPath: ['Inserted'] },
      { headingPath: ['Beta'] },
    ]);

    expect(after[0]).toBe(before[0]);
    expect(after[2]).toBe(before[1]);
  });

  it('ASSIGNS the ids in the tree\'s document order — the ids do NOT sort into it', () => {
    // The ids are assigned in the units' order. The strings deliberately do
    // NOT sort into that order: `p--a--b` sorts AFTER `p--a-b`, so a plain
    // string sort would reorder these two. Document order is a property of
    // the TREE's order, not of the id's string — the recorded deviation.
    const units: UnitLike[] = [
      { headingPath: ['a-b'] },
      { headingPath: ['a', 'b'] },
    ];

    const ids = deriveSectionIds('p.md', units);

    expect(ids).toEqual(['p--a-b', 'p--a--b']);
    expect([...ids].sort()).toEqual(['p--a--b', 'p--a-b']);
  });

  it('produces ids that are safe in a URL fragment and in JSON', () => {
    const ids = deriveSectionIds('docs/en/guide.md', [
      { headingPath: ['Setup & Configure'] },
      { headingPath: ['100% Done!'] },
    ]);

    for (const id of ids) {
      expect(id).toMatch(/^[a-z0-9/_~.-]+$/);
      expect(id).not.toContain(' ');
      expect(id).not.toContain('#');
      expect(JSON.parse(JSON.stringify({ id })).id).toBe(id);
    }
  });

  it('never lets a slug contain `--`, so the first `--` in an id IS the page/heading boundary', () => {
    // A slugified segment can never contain `--`: a run of non-alphanumerics
    // collapses to a single `-`. So the separator between the page part and
    // the heading path's segments is unambiguous.
    for (const heading of ['a -- b', 'a---b', 'a  b', 'a_b', 'a.b', 'a!b', 'a~b']) {
      expect(slugSegment(heading)).not.toContain('--');
    }

    const ids = deriveSectionIds('p.md', [{ headingPath: ['a -- b'] }]);
    expect(ids[0]).toBe('p--a-b');
    // Exactly ONE `--`: the boundary. The heading contributed a single `-`.
    expect(ids[0]?.split('--').length).toBe(2);
  });

  it('derives a single id for a single unit, with the ordinal passed in', () => {
    expect(deriveSectionId('p.md', ['A', 'Setup'], 1)).toBe('p--a--setup');
    expect(deriveSectionId('p.md', ['A', 'Setup'], 2)).toBe('p--a--setup~2');
  });

  it('keeps the module\'s header comment and the format copies in step (the drift check)', () => {
    // The load-bearing tokens the format's rule depends on, measured against
    // every passage that carries the rule. The shared tokens are the ones
    // present in EVERY copy passage (the module header, the format home, the
    // spec coverage-map entry, trap T3, the card's STATE block, the card's
    // requirement line and the (5a) work order's format section); the rest
    // are the ones that make the module's comment a SUBSTANTIVE copy rather
    // than a pointer.
    //
    // THE CHECK IS PASSAGE-SCOPED, NOT FILE-SCOPED: each copy is EXTRACTED
    // from its file and checked on its own text. A file-scoped check would
    // let a token that survives only in trap T3 satisfy the coverage-map
    // entry, which is exactly the divergence the copy rule exists to
    // prevent.
    const sharedTokens = [
      'occurrence ordinal',
      'RECORDED DEVIATION',
      'TREE',
      'stability',
      'DOCUMENT ORDER',
      'ordinal',
      'heading path',
    ];

    const moduleTokens = [
      'pageSlug',
      'pathSegment',
      'A-Z',
      'a-z0-9',
      'ASCII',
      'RESERVED MARKERS',
      'slugifies to nothing',
      'FULL `--`-joined chain',
      'per full chain',
      'p--a--setup',
      'p--a--setup~2',
      'p--b--setup',
      'inferred browser slug',
      'injective',
      'URL- and JSON-safe',
      'locale-independent',
      'corpus root',
      'BREAKING CHANGE',
      'design/tasks/WXJTXCAY-inc5-slice2-work-order.md',
    ];

    const read = (relative: string): string =>
      readFileSync(path.join(repoRoot, relative), 'utf8');

    /**
     * Extract ONE passage: the single line that starts with `startPrefix`.
     *
     * A copy in this corpus is a single line, or a bounded block of lines, so
     * the passage is taken by LINE PREFIX — never by a section heading, which
     * would silently widen a one-line copy into the rest of its file and make
     * the check vacuous for that copy.
     */
    const lineStarting = (text: string, startPrefix: string): string => {
      const line = text
        .split('\n')
        .find((candidate) => candidate.startsWith(startPrefix));
      return line ?? '';
    };

    /**
     * Extract a passage made of the lines from the one starting with
     * `startPrefix` up to (but not including) the next line starting with
     * `endPrefix`. Used for the passages that are blocks, not single lines.
     */
    const linesStarting = (
      text: string,
      startPrefix: string,
      endPrefix: string,
    ): string => {
      const lines = text.split('\n');
      const start = lines.findIndex((line) => line.startsWith(startPrefix));
      if (start < 0) {
        return '';
      }
      let end = lines.length;
      for (let index = start + 1; index < lines.length; index += 1) {
        if ((lines[index] ?? '').startsWith(endPrefix)) {
          end = index;
          break;
        }
      }
      return lines.slice(start, end).join('\n');
    };

    const moduleText = read('src/tools/cc-docs/section-id.ts');
    const homeText = read('design/tasks/WXJTXCAY-inc5-slice2-work-order.md');
    const trapsText = read(
      'design/requirements/WXJTXCAY-cc-docs-increment-traps.md',
    );
    const cardText = read(
      // WHY archived/: the card completed on 2026-11-01 (b78c383); archived cards are frozen, so this path is final.
      'design/archived/TRDD-20261018_233704+0200-WXJTXCAY-add-cc-docs-search-from-the-live-claude-code-documentation-i.md',
    );
    const workOrderText = read('design/tasks/WXJTXCAY-inc5a-work-order.md');

    const passages: { name: string; text: string }[] = [
      {
        // The implementing module's copy: its HEADER COMMENT only, so a clause
        // that moved into the code would not satisfy the copy rule.
        name: 'the module header comment',
        text: linesStarting(moduleText, '/**', 'import '),
      },
      {
        name: 'the format home',
        text: linesStarting(
          homeText,
          '### THE sectionId — THE FORMAT IS DECIDED',
          '### ',
        ),
      },
      {
        name: 'the spec coverage-map entry',
        text: lineStarting(trapsText, "'Retrieval units' -> inc 5."),
      },
      {
        name: 'trap T3',
        text: lineStarting(trapsText, 'sectionId stability:'),
      },
      {
        name: "the card's STATE block",
        text: linesStarting(cardText, 'STATE=', '## Approval log'),
      },
      {
        name: "the card's requirement line",
        text: lineStarting(cardText, 'IDs and citations:'),
      },
      {
        // The (5a) work order RESTATES the format in its "THE FORMAT — AS
        // IMPLEMENTED" section, so it is treated as a copy and kept in step
        // even though its own subject is the increment. The conservative
        // reading: a carrier that restates the rule must not be allowed to
        // drift silently.
        name: 'the (5a) work order',
        text: linesStarting(
          workOrderText,
          '## THE FORMAT — AS IMPLEMENTED',
          '## ',
        ),
      },
    ];

    const missing: string[] = [];
    for (const passage of passages) {
      if (passage.text.trim().length === 0) {
        missing.push(
          `the passage "${passage.name}" was NOT FOUND — the copy set drifted`,
        );
        continue;
      }
      for (const token of sharedTokens) {
        if (!passage.text.toLowerCase().includes(token.toLowerCase())) {
          missing.push(`${passage.name} is missing the shared token "${token}"`);
        }
      }
    }
    expect(missing).toEqual([]);

    const moduleComment = passages[0]?.text ?? '';
    const missingFromModule: string[] = [];
    for (const token of moduleTokens) {
      if (!moduleComment.toLowerCase().includes(token.toLowerCase())) {
        missingFromModule.push(
          `the module's header comment is missing "${token}"`,
        );
      }
    }
    expect(missingFromModule).toEqual([]);
  });
});
