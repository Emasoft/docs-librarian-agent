#!/usr/bin/env node
// Corpus fence scan for TRDD-WXJTXCAY.
//
// WHY THIS EXISTS: the corpus figure recorded on 2026-10-20 ("554") does not
// reproduce, and the PRESERVED RECORD ITSELF is internally inconsistent: the
// step-3 work order's THE CORPUS SCAN block describes a SHAPE test (a fence
// indented 4+ whose content is at column 0-3) but prints a MARKER-LINE count
// as its first output. A retraction that names no method and no inconsistency
// is unauditable, so the rules are ENUMERATED here, the recorded figure is
// checked against each of them, and the card's CORPUS-SCAN field records the
// same table. This script is the re-derivation instrument: point it at any
// corpus snapshot and it prints the same table, so a later session can DIFF the
// record rather than trust it.
//
// IT IS NOT WIRED INTO ANY PIPELINE. It has no dependencies beyond Node's
// standard library and the repository's own source, it fetches nothing, and it
// writes nothing. `npm run lint`, `npm run typecheck` and `npm test` do not
// exercise it.
//
// USAGE:
//   npx tsx scripts/cc-docs-corpus-fence-scan.mjs <corpus-dir> [--concatenated <file>]
//
//   <corpus-dir>   a directory of .md pages, walked recursively, in sorted path
//                  order. This is the PER-PAGE rendering.
//   --concatenated <file>
//                  an additional rendering: one text file holding every page
//                  concatenated (the "llms-full" rendering). Optional.
//
// EXIT: 0 on success, non-zero on a usage error or an unreadable path.
//
// WHY THE INVOCATION IS `npx tsx` AND NOT PLAIN `node`: this script imports the
// shipped module `../src/tools/cc-docs/section-tree.ts` — a TYPESCRIPT file — so
// the TypeScript has to be handled before Node can load it. `tsx` is already a
// devDependency of this project, and it is the invocation that works on EVERY
// Node the project supports: VERIFIED on Node 20.5.1 and on Node 26. Plain
// `node` works only where type-stripping is enabled (unflagged from Node
// 22.18 and 23.6); on an older Node it dies at import with
// ERR_UNKNOWN_FILE_EXTENSION, which is a confusing way to learn that a
// TypeScript import was involved. Node's own `--experimental-strip-types` flag
// also works from Node 22.6, but it is version-dependent and its necessity
// depends on the exact patch version, so it is NOT what this script asks for.

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { createHash } from 'node:crypto';
import { buildSectionTree } from '../src/tools/cc-docs/section-tree.ts';

const USAGE =
  'usage: node scripts/cc-docs-corpus-fence-scan.mjs <corpus-dir> [--concatenated <file>]';

// THE RECORDED FIGURE, as printed in the step-3 work order's preserved scan
// block. Every rule below is checked against it.
const RECORDED_FIGURE = 554;

// The module's own fence pattern (src/tools/cc-docs/section-tree.ts FENCE_PATTERN):
// an ATX fence opener may be indented 0-3 spaces, and only whitespace may follow
// the marker on the closer line.
const MODULE_FENCE = /^ {0,3}(`{3,}|~{3,})(.*)$/;
// The LOOSE pattern: the marker may be indented arbitrarily. This is the rule
// under which the corpus's indent-4+ fences are visible at all.
const LOOSE_FENCE = /^(`{3,}|~{3,})(.*)$/;
// An ATX heading the module recognises: up to 3 leading spaces, then the hashes.
const HEADING = /^ {0,3}#{1,6} /;

function parseArgs(argv) {
  const args = argv.slice(2);
  if (args.length === 0 || args.includes('--help') || args.includes('-h')) {
    return { help: true, corpusDir: null, concatenated: null };
  }
  let corpusDir = null;
  let concatenated = null;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--concatenated') {
      concatenated = args[++i] ?? null;
      if (!concatenated) throw new Error('--concatenated needs a file path');
    } else if (corpusDir === null) {
      corpusDir = a;
    } else {
      throw new Error(`unexpected argument: ${a}`);
    }
  }
  if (!corpusDir) throw new Error('a corpus directory is required');
  return { help: false, corpusDir, concatenated };
}

function listMarkdownPages(root) {
  const out = [];
  const walk = (dir) => {
    const entries = readdirSync(dir, { withFileTypes: true }).sort((a, b) =>
      a.name < b.name ? -1 : a.name > b.name ? 1 : 0
    );
    for (const entry of entries) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile() && entry.name.endsWith('.md')) out.push(full);
    }
  };
  walk(root);
  return out.sort();
}

// Classify every line of one text under a fence pattern: does it OPEN a fence,
// CLOSE one, or is it FENCE BODY? Each result carries the line's indent and
// its raw text.
//
// The closer rule mirrors the module: the closer must be the same kind (backtick
// vs tilde), at least as long as the opener, and carry only whitespace after the
// marker.
function classifyFenceLines(text, pattern) {
  const lines = text.split('\n');
  const out = [];
  let open = null;
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const stripped = raw.replace(/^ +/, '');
    const indent = raw.length - stripped.length;
    // The MODULE pattern carries its own indent limit, so it must see the RAW
    // line: stripping first would let an indent-4 fence match it.
    const m = pattern.exec(pattern === MODULE_FENCE ? raw : stripped);
    if (open === null) {
      if (m) {
        const tilde = m[1].startsWith('~~~');
        // A backtick fence's info string may not contain a backtick.
        if (!tilde && m[2].includes('`')) {
          out.push({ kind: 'not-a-fence', indent, text: raw });
          continue;
        }
        open = { tilde, length: m[1].length };
        out.push({ kind: 'opener', indent, text: raw });
      } else {
        out.push({ kind: 'not-a-fence', indent, text: raw });
      }
      continue;
    }
    if (
      m &&
      m[2].trim() === '' &&
      m[1].length >= open.length &&
      (open.tilde ? m[1].startsWith('~~~') : m[1].startsWith('```'))
    ) {
      open = null;
      out.push({ kind: 'closer', indent, text: raw });
    } else {
      out.push({ kind: 'body', indent, text: raw });
    }
  }
  return out;
}

// R3a: the fences at indent 4+ whose CONTENT is at column 0-3 — the shape the
// original method's PROSE describes. One count per fence, not per line.
//
// The scan reads the fence BODY lines, because the content's indent is the
// thing the shape test is about.
function countShapeFences(text) {
  const classified = classifyFenceLines(text, LOOSE_FENCE);
  const hits = [];
  for (let k = 0; k < classified.length; k++) {
    const opener = classified[k];
    if (opener.kind !== 'opener' || opener.indent < 4) continue;
    let minContentIndent = Infinity;
    let contentAtCol0to3 = false;
    for (let j = k + 1; j < classified.length; j++) {
      const line = classified[j];
      if (line.kind === 'closer') break;
      if (line.kind !== 'body') continue;
      if (line.text.trim() === '') continue;
      minContentIndent = Math.min(minContentIndent, line.indent);
      if (line.indent <= 3) {
        contentAtCol0to3 = true;
        break;
      }
    }
    hits.push({
      line: k + 1,
      openerIndent: opener.indent,
      minContentIndent: minContentIndent === Infinity ? null : minContentIndent,
      shape: contentAtCol0to3,
    });
  }
  return { count: hits.filter((h) => h.shape).length, hits };
}

// R3b: the original method's SECOND output line, "headingAtCol0_insideUnrecognisedFence".
//
// "Unrecognised fence" is the residual defect's own shape: a fence the MODULE
// does not recognise (its pattern allows indent 0-3 only), so a heading the
// MODULE does recognise sits inside it. The heading must be at column 0-3 and
// inside such a fence's body.
function countHeadingsInsideUnrecognisedFences(text) {
  // The module's own reading: which lines does it treat as inside a fence?
  const moduleView = classifyFenceLines(text, MODULE_FENCE);
  // The loose reading: which lines does a fence at indent 4+ actually cover?
  const looseView = classifyFenceLines(text, LOOSE_FENCE);
  let count = 0;
  for (let i = 0; i < moduleView.length; i++) {
    if (moduleView[i].kind !== 'not-a-fence') continue; // inside a recognised fence
    const raw = moduleView[i].text;
    if (!HEADING.test(raw)) continue;
    // Is this line inside a fence that the MODULE did not recognise?
    const loose = looseView[i];
    if (loose.kind === 'body' && loose.indent >= 4) count++;
  }
  return count;
}

function countThemeOpeners(text) {
  let n = 0;
  for (const line of text.split('\n')) {
    const stripped = line.replace(/^ +/, '');
    const indent = line.length - stripped.length;
    const m = LOOSE_FENCE.exec(stripped);
    if (indent >= 4 && m && m[2].includes('theme=')) n++;
  }
  return n;
}

const RULES = [
  {
    id: 'R1',
    what:
      'fence-marker lines (opener or closer) at indent 4 or more, under the LOOSE pattern (marker may be indented arbitrarily) - the shape of the recorded output line indented4plusFenceLines',
    renderings: ['per-page', 'joined', 'concatenated'],
  },
  {
    id: 'R2',
    what:
      'fence-marker lines at indent 4 or more, under the MODULE pattern (opener indent 0-3) - the rule the shipped module actually applies',
    renderings: ['per-page', 'joined', 'concatenated'],
  },
  {
    id: 'R3a',
    what:
      "the fences at indent 4 or more whose CONTENT is at column 0-3, one count per fence - the shape the original method's PROSE describes",
    renderings: ['per-page', 'joined', 'concatenated'],
  },
  {
    id: 'R3b',
    what:
      'the headings at column 0-3 inside an UNRECOGNISED (indent 4+) fence - the original method\'s SECOND output line, headingAtCol0_insideUnrecognisedFence',
    renderings: ['per-page', 'joined', 'concatenated'],
  },
  {
    id: 'R4',
    what:
      'fence OPENERS at indent 4 or more whose info string carries theme= (the family that yields the closest reproducible figure)',
    renderings: ['per-page', 'joined', 'concatenated'],
  },
];

// THE PER-PAGE RENDERING scans each page INDEPENDENTLY. This matters: in a
// joined text a fence opened in one page and never closed there swallows the
// next page's content, so counts after that boundary change. The two
// renderings are therefore reported separately rather than one being called
// the corpus.
function runRule(rule, pages, joinedText, concatenatedText) {
  const perRendering = { 'per-page': 0 };
  if (rule.id === 'R1' || rule.id === 'R2') {
    const pattern = rule.id === 'R1' ? LOOSE_FENCE : MODULE_FENCE;
    let total = 0;
    for (const p of pages) {
      total += classifyFenceLines(p.text, pattern).filter(
        (l) => (l.kind === 'opener' || l.kind === 'closer') && l.indent >= 4
      ).length;
    }
    perRendering['per-page'] = total;
  } else if (rule.id === 'R3a') {
    let total = 0;
    for (const p of pages) total += countShapeFences(p.text).count;
    perRendering['per-page'] = total;
  } else if (rule.id === 'R3b') {
    let total = 0;
    for (const p of pages) total += countHeadingsInsideUnrecognisedFences(p.text);
    perRendering['per-page'] = total;
  } else {
    let total = 0;
    for (const p of pages) total += countThemeOpeners(p.text);
    perRendering['per-page'] = total;
  }
  if (rule.renderings.includes('joined')) {
    if (rule.id === 'R1' || rule.id === 'R2') {
      const pattern = rule.id === 'R1' ? LOOSE_FENCE : MODULE_FENCE;
      perRendering['joined'] = classifyFenceLines(joinedText, pattern).filter(
        (l) => (l.kind === 'opener' || l.kind === 'closer') && l.indent >= 4
      ).length;
    } else if (rule.id === 'R3a') {
      perRendering['joined'] = countShapeFences(joinedText).count;
    } else if (rule.id === 'R3b') {
      perRendering['joined'] = countHeadingsInsideUnrecognisedFences(joinedText);
    } else {
      perRendering['joined'] = countThemeOpeners(joinedText);
    }
  }
  if (concatenatedText !== null && rule.renderings.includes('concatenated')) {
    if (rule.id === 'R1' || rule.id === 'R2') {
      const pattern = rule.id === 'R1' ? LOOSE_FENCE : MODULE_FENCE;
      perRendering['concatenated'] = classifyFenceLines(concatenatedText, pattern).filter(
        (l) => (l.kind === 'opener' || l.kind === 'closer') && l.indent >= 4
      ).length;
    } else if (rule.id === 'R3a') {
      perRendering['concatenated'] = countShapeFences(concatenatedText).count;
    } else if (rule.id === 'R3b') {
      perRendering['concatenated'] = countHeadingsInsideUnrecognisedFences(concatenatedText);
    } else {
      perRendering['concatenated'] = countThemeOpeners(concatenatedText);
    }
  }
  return perRendering;
}

// THE ALIASING MEASUREMENT, using the SHIPPED module's own buildSectionTree so
// the unit-shape rule is the module's, not a re-implementation's.
//
// A unit's heading path is slugged and joined with "--"; units sharing that
// chain are a GROUP. A group whose members carry DIFFERENT heading texts is a
// TRUE ALIASING group - the case the format's stability rule names as its one
// exception. A group whose members carry the SAME text is the ordinary
// ordinal case, which the ~N mechanism handles by design.
function slugSegment(text) {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+/, '')
    .replace(/-+$/, '');
}

function measureAliasing(pages) {
  const groups = new Map();
  let units = 0;
  for (const p of pages) {
    const tree = buildSectionTree(p.text);
    for (const unit of tree) {
      units++;
      const path = (unit.headingPath ?? []).map(slugSegment);
      const chain = path.join('--');
      if (!chain) continue;
      // The id depends on the PAGE, the heading path and the occurrence count of
      // that path WITHIN THE PAGE. So the group key is page + chain: two units
      // on different pages never share an id, so they are never a group.
      const key = `${p.path}::${chain}`;
      const list = groups.get(key) ?? [];
      list.push({ page: p.path, chain, text: unit.headingPath.join(' / ') });
      groups.set(key, list);
    }
  }
  const shared = [...groups.entries()].filter(([, members]) => members.length > 1);
  const trueAliasing = shared.filter(([, members]) => {
    const texts = new Set(members.map((m) => m.text));
    return texts.size > 1;
  });
  return { units, sharedGroups: shared.length, trueAliasingGroups: trueAliasing.length, shared };
}

function main() {
  let opts;
  try {
    opts = parseArgs(process.argv);
  } catch (err) {
    console.error(String(err.message));
    console.error(USAGE);
    process.exit(2);
  }
  if (opts.help) {
    console.log(USAGE);
    return;
  }
  if (!statSync(opts.corpusDir).isDirectory()) {
    console.error(`not a directory: ${opts.corpusDir}`);
    process.exit(2);
  }
  const files = listMarkdownPages(opts.corpusDir);
  const pages = files.map((f) => ({
    path: relative(opts.corpusDir, f),
    text: readFileSync(f, 'utf-8'),
  }));
  const hash = createHash('sha256');
  for (const p of pages) {
    hash.update(p.path);
    hash.update(' ');
    hash.update(p.text);
  }
  const joinedText = pages.map((p) => p.text).join('\n');
  const concatenatedText = opts.concatenated
    ? readFileSync(opts.concatenated, 'utf-8')
    : null;

  console.log('CORPUS');
  console.log(`  dir                 ${opts.corpusDir}`);
  console.log(`  pages               ${pages.length}`);
  console.log(`  pages sha256        ${hash.digest('hex')}`);
  console.log('  joined rendering    pages concatenated in sorted path order, scanned as ONE text');
  if (opts.concatenated) console.log(`  concatenated file   ${opts.concatenated}`);
  console.log('');
  console.log('RULES');
  for (const r of RULES) console.log(`  ${r.id}  ${r.what}`);
  console.log('');
  console.log('RESULTS');
  console.log(`  (the recorded figure is ${RECORDED_FIGURE}; "excluded" means the rule's count differs from it)`);
  for (const r of RULES) {
    const res = runRule(r, pages, joinedText, concatenatedText);
    const cells = Object.entries(res)
      .map(([k, v]) => `${k}=${v === null ? 'n/a' : v}${v === RECORDED_FIGURE ? ' [EQUALS THE RECORDED FIGURE]' : ' [excluded]'}`)
      .join('  ');
    console.log(`  ${r.id}  ${cells}`);
  }
  console.log('');
  console.log('PER-PAGE DETAIL FOR R1');
  for (const p of pages) {
    const marks = classifyFenceLines(p.text, LOOSE_FENCE).filter(
      (l) => (l.kind === 'opener' || l.kind === 'closer') && l.indent >= 4
    );
    if (marks.length) console.log(`  ${p.path}: ${marks.length} line(s) at indent 4 or more`);
  }
  console.log('');
  console.log('PER-PAGE DETAIL FOR R3a (each indent-4+ fence and its minimum content indent)');
  for (const p of pages) {
    const res = countShapeFences(p.text);
    for (const h of res.hits) {
      console.log(
        `  ${p.path}:${h.line}  openerIndent=${h.openerIndent}  minContentIndent=${h.minContentIndent}  shape=${h.shape}`
      );
    }
  }
  console.log('');
  console.log('ALIASING MEASUREMENT (the shipped module\'s buildSectionTree)');
  const alias = measureAliasing(pages);
  console.log(`  units               ${alias.units}`);
  console.log(`  shared-chain groups ${alias.sharedGroups}`);
  console.log(`  TRUE aliasing       ${alias.trueAliasingGroups}  (groups whose members carry DIFFERENT heading texts)`);
  for (const [chain, members] of alias.shared) {
    const texts = new Set(members.map((m) => m.text));
    console.log(
      `    ${chain}  x${members.length}  ${texts.size > 1 ? 'TRUE ALIASING' : 'same text (ordinal case)'}`
    );
  }
}

main();
