// The find box's list of every page's screens (src/_lab/find/find.js reads it as lab-index.js): of `yarn links --json`,
// the pages and the screens on them. `yarn build` writes it; `yarn dev` runs this file as a worker, so reading a large
// lab does not hold up the pages.
import { join } from 'node:path';
import { isMainThread, parentPort, workerData } from 'node:worker_threads';
import { analyze, toJson } from '../links.mjs';

export function findIndex(/** @type {string} */ root) {
  const index = toJson(analyze(join(root, 'src'))).map(({ name, pages }) => ({
    name,
    pages: pages
      .filter((p) => !p.redirect)
      .map(({ file, title, frames }) => ({ file, title, frames: frames.map(({ id, group, caption, src }) => ({ id, group, caption, src })) })),
  }));
  return `window.LAB_INDEX = ${JSON.stringify(index)};\n`;
}

if (!isMainThread && workerData?.findIndex) parentPort?.postMessage(findIndex(workerData.findIndex));
