// SYSTEM — `yarn uses`: every part in src/components/ with how many screens, boards and parts include it, directly or
// through another part. `yarn uses <part>` lists the files and lines; look there before changing or deleting a part.
// Read from the <include>s as written, so an include that takes its path from a local ({{ … }}) can't be followed: those are
// named at the end. `--json` prints the same as data. Tests: test/uses.test.mjs.
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parser } from 'posthtml-parser';
import { elements } from './links.mjs';

/** @typedef {{ part: string, line: number }} Include */
/** @typedef {{ file: string, line: number, through?: string }} Use — `through`: the part on that line that brings it in */
/** @typedef {{ part: string, screens: Use[], boards: Use[], parts: Use[] }} Row */

const isScreen = (/** @type {string} */ f) => /^[^/]+\/screen-[^/]*\.html$/.test(f);
const isPage = (/** @type {string} */ f) => /^[^/]+\/(index|round-[^/]*)\.html$/.test(f);

/**
 * Every design file under `src` (not the lab's own) with its includes, and what each includes in the end.
 * @param {string} src
 */
export function readIncludes(src) {
  /** @type {Map<string, Include[]>} */
  const includes = new Map();
  for (const e of readdirSync(src, { withFileTypes: true, recursive: true })) {
    const path = join(e.parentPath, e.name);
    const file = relative(src, path).split(sep).join('/');
    if (!file.endsWith('.html') || file.startsWith('_lab/')) continue;
    const found = [...elements(parser(readFileSync(path, 'utf8'), { sourceLocations: true }))]
      .filter(({ node }) => node.tag === 'include' && node.attrs?.src && !node.attrs.src.startsWith('_lab/'))
      .map(({ node }) => ({ part: node.attrs.src, line: node.location.start.line }));
    includes.set(file, found);
  }
  const closure = (/** @type {string} */ file, seen = /** @type {Set<string>} */ (new Set())) => {
    for (const { part } of includes.get(file) ?? []) if (!seen.has(part)) closure(part, seen.add(part));
    return seen;
  };
  return { includes, closure };
}

/**
 * Where each part is used: a row per file in components/, and per file elsewhere that something includes.
 * @param {string} src
 */
export function uses(src) {
  const { includes, closure } = readIncludes(src);
  const reach = new Map([...includes.keys()].map((file) => [file, closure(file)]));
  const all = [...includes].flatMap(([file, list]) => list.map((i) => ({ file, ...i })));
  const parts = new Set([...includes.keys()].filter((f) => f.startsWith('components/') && !isPage(f) && !isScreen(f)));
  for (const { part } of all) if (includes.has(part)) parts.add(part);
  /** @type {Row[]} */
  const rows = [...parts].sort().map((part) => {
    /** @type {Use[]} */
    const places = all
      .filter((i) => i.part === part || reach.get(i.part)?.has(part))
      .map(({ file, line, part: on }) => (on === part ? { file, line } : { file, line, through: on }));
    return {
      part,
      screens: places.filter((p) => isScreen(p.file)),
      boards: places.filter((p) => isPage(p.file)),
      parts: places.filter((p) => !isScreen(p.file) && !isPage(p.file)),
    };
  });
  return { rows, byLocal: all.filter((i) => i.part.includes('{{')) };
}

const files = (/** @type {Use[]} */ list) => new Set(list.map((u) => u.file)).size;
const count = (/** @type {number} */ n, /** @type {string} */ what) => `${n} ${what}${n === 1 ? '' : 's'}`;

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const args = process.argv.slice(2);
  const name = args.find((a) => !a.startsWith('--'))?.replace(/^src\//, '');
  const { rows, byLocal } = uses(join(dirname(fileURLToPath(import.meta.url)), '..', 'src'));
  // `button` is components/wf/button.html, and components/hifi/button.html when there is one
  const shown = name ? rows.filter((r) => `/${r.part}`.endsWith(`/${name.replace(/\.html$/, '')}.html`)) : rows.filter((r) => r.part.startsWith('components/'));
  if (name && !shown.length) {
    const near = rows.map((r) => r.part).filter((p) => p.includes(name.slice(0, 3)));
    console.error(`✗ no part "${name}"${near.length ? ` — there is ${near.slice(0, 8).join(', ')}` : ' — `yarn uses` lists them'}`);
    process.exitCode = 2;
  } else if (args.includes('--json')) console.log(JSON.stringify(shown, null, 1));
  else if (name) {
    for (const r of shown) {
      console.log(`${r.part} — ${count(files(r.screens), 'screen')}, ${count(r.boards.length, 'board')}, ${count(files(r.parts), 'part')}`);
      for (const u of [...r.screens, ...r.boards, ...r.parts]) console.log(`  src/${u.file}:${u.line}${u.through ? `  through ${u.through}` : ''}`);
    }
  } else {
    const wide = Math.max(0, ...shown.map((r) => r.part.length));
    for (const r of shown) {
      const used = r.screens.length + r.boards.length + r.parts.length;
      const where = `${count(files(r.screens), 'screen')}, ${count(r.boards.length, 'board')}, ${count(files(r.parts), 'part')}`;
      console.log(`${r.part.padEnd(wide)}  ${used ? where : 'used nowhere'}`);
    }
  }
  if (byLocal.length && !args.includes('--json'))
    console.log(`\nNot followed, the path comes from a local: ${byLocal.map((i) => `src/${i.file}:${i.line}`).join(', ')}`);
}
