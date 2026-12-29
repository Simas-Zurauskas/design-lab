// `yarn build` — src/ → dist/, from empty: every page (scripts/lib/compile.mjs) at the path it has in src/, the
// stylesheets and scripts they load under a name with their contents' hash, the files they name copied, then _headers,
// the find box's index and the releases (scripts/review.mjs: each screen's status on the canvases, the Review page, the
// frozen copies). Fails when an address leads nowhere or template code was left in a page, and says where.
// Node only, no shell commands, so it runs on Windows too. Tests: test/build.test.mjs.
import { createHash } from 'node:crypto';
import { constants, copyFileSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { copyFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { readArgs } from './lib/cli.mjs';
import { compiler, entries } from './lib/compile.mjs';
import { findIndex } from './lib/find-index.mjs';
import { writePages } from './lib/pages.mjs';
import { review } from './review.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

/**
 * The pages of src/ built into `dist` (emptied first), without the releases: what `yarn release` freezes and compares.
 * @param {string} dist
 * @returns {Promise<{ pages: number, problems: string[] }>} every reason why it must not ship: none when all is well
 */
export async function buildSite(dist) {
  rmSync(dist, { recursive: true, force: true });
  mkdirSync(dist, { recursive: true });
  const lab = compiler(root, { minify: true });
  /** @type {string[]} */
  const problems = [];
  /** @type {Set<string>} */
  const assets = new Set();

  /** @type {Map<string, Promise<import('./lib/pages.mjs').Named>>} */
  const made = new Map();
  const ask = (/** @type {import('./lib/compile.mjs').Kind} */ kind, /** @type {string} */ path) => {
    const key = `${kind}:${path}`;
    const make = async () => {
      const file = kind === 'css' ? await lab.style(path) : await lab.script(path, kind === 'module');
      problems.push(...file.problems);
      for (const a of file.assets) assets.add(a);
      const hash = createHash('sha256').update(file.code).digest('hex').slice(0, 8);
      const name = path.replace(/\.\w+$/, `.${hash}.${kind === 'css' ? 'css' : 'js'}`);
      mkdirSync(dirname(join(dist, name)), { recursive: true });
      writeFileSync(join(dist, name), file.code);
      return { path: name, named: file.named };
    };
    if (!made.has(key)) made.set(key, make());
    return /** @type {Promise<import('./lib/pages.mjs').Named>} */ (made.get(key));
  };

  const pages = new Set(entries(root));
  // a page outside package.json → source that a design links to is built too
  for (let next = [...pages]; next.length;) {
    const found = await writePages(root, dist, next, ask);
    problems.push(...found.problems);
    for (const a of found.assets) assets.add(a);
    next = [...found.pages].filter((p) => !pages.has(p));
    for (const p of next) pages.add(p);
  }
  await Promise.all(
    [...assets].map(async (path) => {
      mkdirSync(dirname(join(dist, path)), { recursive: true });
      await copyFile(join(lab.src, path), join(dist, path), constants.COPYFILE_FICLONE); // a copy that takes no space, where the disk can
    }),
  );
  copyFileSync(join(root, '_headers'), join(dist, '_headers'));
  return { pages: pages.size, problems: [...new Set(problems)].sort() };
}

const AT_MOST = 50; // lines: past that a list is not read
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  readArgs(import.meta.url, {});
  const start = performance.now();
  const dist = join(root, 'dist');
  const { pages, problems } = await buildSite(dist);
  if (problems.length) {
    const shown = problems.slice(0, AT_MOST);
    const more = problems.length - shown.length;
    console.error(`✗ dist/ is not complete, ${problems.length} to fix:\n${shown.map((p) => `  ${p}`).join('\n')}${more ? `\n  … ${more} more` : ''}`);
    process.exit(1);
  }
  // a damaged record is reported and shown on the canvases, and the build goes on: design state must not block a deploy
  for (const line of review(root, dist).log) console.log(line);
  writeFileSync(join(dist, 'lab-index.js'), findIndex(root));
  console.log(`dist/: ${pages} pages in ${((performance.now() - start) / 1000).toFixed(1)} s`);
}
