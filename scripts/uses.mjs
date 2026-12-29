// SYSTEM — `yarn uses`: what there is to build with. Every part in src/components/, in a line: what it is, and how many screens,
// boards and parts include it, directly or through another part; then the lab's own pieces for its pages (src/_lab/kit/).
// `yarn uses <part>` prints its header comment whole (size, place, locals) and the files and lines that include it: read that
// before you use a part, change it or delete it.
// Read from the <include>s as written, so an include that takes its path from a local ({{ … }}) can't be followed: those are
// named at the end. `--json` prints the same as data. Tests: test/uses.test.mjs.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parser } from 'posthtml-parser';
import { readArgs } from './lib/cli.mjs';
import { elements } from './links.mjs';

/** @typedef {{ part: string, line: number }} Include */
/** @typedef {{ file: string, line: number, through?: string }} Use — `through`: the part on that line that brings it in */
/** @typedef {{ part: string, header: string, screens: Use[], boards: Use[], parts: Use[] }} Row */

const isScreen = (/** @type {string} */ f) => /^[^/]+\/screen-[^/]*\.html$/.test(f);
const isPage = (/** @type {string} */ f) => /^[^/]+\/(index|round-[^/]*)\.html$/.test(f);

/** what a file includes, until it changes: `yarn dev` asks again after every edit @type {Map<string, { age: number, found: Include[] }>} */
const before = new Map();
const includesOf = (/** @type {string} */ path) => {
  const age = statSync(path).ctimeMs;
  const kept = before.get(path);
  if (kept?.age === age) return kept.found;
  const found = [...elements(parser(readFileSync(path, 'utf8'), { sourceLocations: true }))]
    .filter(({ node }) => node.tag === 'include' && node.attrs?.src && !node.attrs.src.startsWith('_lab/'))
    .map(({ node }) => ({ part: node.attrs.src, line: node.location.start.line }));
  before.set(path, { age, found });
  return found;
};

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
    includes.set(file, includesOf(path));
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
      header: headerOf(join(src, part)),
      screens: places.filter((p) => isScreen(p.file)),
      boards: places.filter((p) => isPage(p.file)),
      parts: places.filter((p) => !isScreen(p.file) && !isPage(p.file)),
    };
  });
  return { rows, byLocal: all.filter((i) => i.part.includes('{{')) };
}

/** the comment a part opens with: "name — what it is. Size, place. Locals: …" */
const headerOf = (/** @type {string} */ path) => (readFileSync(path, 'utf8').match(/^\s*<!--([\s\S]*?)-->/)?.[1] ?? '').replace(/\s+/g, ' ').trim();
/** its first sentence, without the name @param {string} header */
export const inShort = (header) => {
  const text = header.replace(/^[^—]{1,60}— /, '');
  const first = text.match(/^.*?[^.](?=[.:;](?:\s|$))/)?.[0] ?? text;
  return first.length > 96 ? `${first.slice(0, first.lastIndexOf(' ', 95))} …` : first;
};

const files = (/** @type {Use[]} */ list) => new Set(list.map((u) => u.file)).size;
const count = (/** @type {number} */ n, /** @type {string} */ what) => `${n} ${what}${n === 1 ? '' : 's'}`;

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const { positionals, values } = readArgs(import.meta.url, { allowPositionals: true, options: { json: { type: 'boolean' } } });
  if (positionals.length > 1) {
    console.error('✗ one part at a time: yarn uses <part>');
    process.exit(2);
  }
  const name = positionals[0]?.replace(/^src\//, '');
  const src = join(dirname(fileURLToPath(import.meta.url)), '..', 'src');
  const { rows, byLocal } = uses(src);
  const kit = readdirSync(join(src, '_lab/kit'))
    .filter((f) => f.endsWith('.html'))
    .map((f) => ({ part: `_lab/kit/${f}`, header: headerOf(join(src, '_lab/kit', f)) }));
  // `button` is components/wf/button.html, and components/hifi/button.html when there is one
  const shown = name ? rows.filter((r) => `/${r.part}`.endsWith(`/${name.replace(/\.html$/, '')}.html`)) : rows.filter((r) => r.part.startsWith('components/'));
  const system = name ? kit.filter((r) => `/${r.part}`.endsWith(`/${name.replace(/\.html$/, '')}.html`)) : kit;
  if (name && !shown.length && !system.length) {
    const near = rows.map((r) => r.part).filter((p) => p.includes(name.slice(0, 3)));
    console.error(`✗ no part "${name}"${near.length ? ` — there is ${near.slice(0, 8).join(', ')}` : ' — `yarn uses` lists them'}`);
    process.exitCode = 2;
  } else if (values.json) console.log(JSON.stringify(shown, null, 1));
  else if (name) {
    for (const r of system) console.log(`${r.part} — a piece of the lab, for its pages\n  ${r.header}\n`);
    for (const r of shown) {
      console.log(`${r.part} — ${count(files(r.screens), 'screen')}, ${count(r.boards.length, 'board')}, ${count(files(r.parts), 'part')}`);
      console.log(`  ${r.header || 'no header comment: write what it is, its size and its locals'}\n`);
      for (const u of [...r.screens, ...r.boards, ...r.parts]) console.log(`  src/${u.file}:${u.line}${u.through ? `  through ${u.through}` : ''}`);
    }
  } else {
    const wide = Math.max(0, ...[...shown, ...system].map((r) => r.part.length));
    const line = (/** @type {string} */ part, /** @type {string} */ header, /** @type {string} */ where) =>
      console.log(`${part.padEnd(wide)}  ${inShort(header) || 'no header comment'}${where && ` · ${where}`}`);
    for (const r of shown) {
      const used = r.screens.length + r.boards.length + r.parts.length;
      const where = `${count(files(r.screens), 'screen')}, ${count(r.boards.length, 'board')}, ${count(files(r.parts), 'part')}`;
      line(r.part, r.header, used ? where : 'used nowhere');
    }
    console.log('\nThe lab’s own, for its pages (never in a screen):');
    for (const r of system) line(r.part, r.header, '');
    console.log('\nHow to use one, its locals and where it is used: yarn uses <part>');
  }
  if (byLocal.length && !values.json) console.log(`\nNot followed, the path comes from a local: ${byLocal.map((i) => `src/${i.file}:${i.line}`).join(', ')}`);
}
