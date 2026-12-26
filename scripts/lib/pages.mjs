// The pages of a build, compiled and written: in this process when there are few, spread over the computer's cores when
// there are many (this file is also what each worker runs). A worker compiles and writes pages; the stylesheets and
// scripts they load are made once, by the process that started it, and a worker asks for their names.
import { mkdirSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { compiler } from './compile.mjs';

/** @typedef {{ path: string, named?: string }} Named a file of dist/, and the text whose file names a page must bring along */
/** @typedef {(kind: import('./compile.mjs').Kind, path: string) => Promise<Named>} Ask */
/** @typedef {{ assets: Set<string>, pages: Set<string>, problems: string[] }} Found */

/** under this many pages a worker takes longer to start than it saves */
const WORTH = 80;
/** what a process holds of pages that wait for the name of a stylesheet, in characters: Tailwind may take seconds */
const WAITING = 24e6;

/** compiles `paths` into `dist` @returns {Promise<Found>} */
async function write(/** @type {string} */ root, /** @type {string} */ dist, /** @type {string[]} */ paths, /** @type {Ask} */ ask) {
  const lab = compiler(root, { minify: true });
  /** @type {Found} */
  const found = { assets: new Set(), pages: new Set(), problems: [] };
  const waiting = new Set();
  let held = 0;
  const one = async (/** @type {import('./compile.mjs').Page} */ page) => {
    const file = join(dist, page.path);
    const html = await lab.finish(page, ask);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, html);
    for (const a of page.assets) found.assets.add(a);
    for (const p of page.pages) found.pages.add(p);
    found.problems.push(...page.problems);
  };
  for (const path of paths) {
    let page;
    try {
      page = lab.page(path);
    } catch (e) {
      found.problems.push(`${path}: ${e instanceof Error ? e.message : e}`);
      continue;
    }
    held += page.html.length;
    const job = one(page).finally(() => {
      held -= page.html.length;
      waiting.delete(job);
    });
    waiting.add(job);
    // lets answers in, and what they free be written
    if (held > WAITING) await Promise.race(waiting);
    else if (waiting.size % 16 === 0) await new Promise((r) => setImmediate(r));
  }
  await Promise.all(waiting);
  return found;
}

/**
 * @param {string} root
 * @param {string} dist
 * @param {string[]} paths
 * @param {Ask} ask
 * @returns {Promise<Found>}
 */
export async function writePages(root, dist, paths, ask) {
  const many = Math.min(8, availableParallelism() - 1, Math.floor(paths.length / WORTH));
  if (many < 2) return write(root, dist, paths, ask);
  const all = await Promise.all(
    Array.from(
      { length: many },
      (_, i) =>
        new Promise((/** @type {(found: Found) => void} */ done, fail) => {
          const mine = paths.filter((_, n) => n % many === i); // neighbours are alike: each worker gets some of every kind
          const worker = new Worker(fileURLToPath(import.meta.url), { workerData: { root, dist, paths: mine } });
          worker.on('message', async ({ kind, path, found }) => {
            if (found) return done(found);
            try {
              worker.postMessage({ kind, path, named: await ask(kind, path) });
            } catch (e) {
              fail(e);
            }
          });
          worker.on('error', fail);
          worker.on('exit', (code) => code && fail(new Error(`a build worker stopped (${code})`)));
        }),
    ),
  );
  const union = (/** @type {'assets' | 'pages'} */ of) => new Set(all.flatMap((f) => [...f[of]]));
  return { assets: union('assets'), pages: union('pages'), problems: all.flatMap((f) => f.problems) };
}

if (!isMainThread && workerData?.paths) {
  const port = /** @type {import('node:worker_threads').MessagePort} */ (parentPort);
  /** @type {Map<string, { answer: Promise<Named>, done: (named: Named) => void }>} */
  const asked = new Map();
  port.on('message', ({ kind, path, named }) => asked.get(`${kind}:${path}`)?.done(named));
  const { root, dist, paths } = workerData;
  const found = await write(root, dist, paths, (kind, path) => {
    const key = `${kind}:${path}`;
    if (!asked.has(key)) {
      /** @type {any} */
      let done;
      const answer = new Promise((resolve) => (done = resolve));
      asked.set(key, { answer, done });
      port.postMessage({ kind, path });
    }
    return /** @type {{ answer: Promise<Named> }} */ (asked.get(key)).answer;
  });
  port.postMessage({ found });
  port.close();
}
