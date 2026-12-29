// `yarn shot --diff` (scripts/shot.mjs): which screens differ between the designs as they are and an earlier commit.
// The earlier commit is built beside dist/ with today's scripts, both builds are read the way a release is read
// (scripts/release-state.mjs), and only the screens that differ are photographed. Built files are never compared as
// they are: a class added on one screen gives the stylesheet every page loads another name.
// Tests: test/diff.test.mjs, and the check named "diff" in scripts/smoke.mjs.
/* global Image, OffscreenCanvas -- inside tab.evaluate, which runs in the page */
import { spawn, spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, readdirSync, rmSync, symlinkSync } from 'node:fs';
import { join, sep } from 'node:path';
import { count, esc, reader, reasons } from '../release-state.mjs';

/** @typedef {{ key: string, title: string, why: string[] }} Changed */
/** @typedef {Changed & { id: string, share: number, device?: string }} Pictured share: how much of the picture differs, 0 to 1; device: of a screen drawn for several */

/** the files of commit `rev` written into `<root>/.dev/diff`, ready to build; its short name, or null when there is none */
export function checkOut(/** @type {string} */ root, /** @type {string} */ rev) {
  const git = (/** @type {string[]} */ args, /** @type {{ cwd?: string, env?: NodeJS.ProcessEnv }} */ o = {}) => {
    const r = spawnSync('git', args, { cwd: root, encoding: 'utf8', ...o });
    return r.status === 0 ? r.stdout.trim() : null;
  };
  const commit = git(['rev-parse', '--verify', '--quiet', '--short', `${rev}^{commit}`]);
  const tree = commit && git(['rev-parse', '--verify', '--quiet', `${commit}:./`]); // ./ : the lab may be a folder of a repository
  const top = git(['rev-parse', '--show-toplevel']);
  if (!commit || !tree || !top) return null;
  const lab = join(root, '.dev', 'diff');
  rmSync(lab, { recursive: true, force: true });
  mkdirSync(join(root, '.dev'), { recursive: true });
  // an index of its own, so what is staged stays as it is
  const o = { cwd: top, env: { ...process.env, GIT_INDEX_FILE: `${lab}.index` } };
  const ok = git(['read-tree', tree], o) !== null && git(['checkout-index', '--all', `--prefix=${lab.split(sep).join('/')}/`], o) !== null;
  rmSync(`${lab}.index`, { force: true });
  if (!ok) return null;
  for (const f of ['scripts', 'releases']) rmSync(join(lab, f), { recursive: true, force: true });
  cpSync(join(root, 'scripts'), join(lab, 'scripts'), { recursive: true });
  symlinkSync(join(root, 'node_modules'), join(lab, 'node_modules'), 'junction');
  return { lab, commit };
}

/** `yarn build` in `lab`: what it printed when it fails, or '' */
export const build = (/** @type {string} */ lab) =>
  new Promise((/** @type {(problem: string) => void} */ done) => {
    let said = '';
    const child = spawn(process.execPath, [join('scripts', 'build.mjs')], { cwd: lab });
    for (const s of [child.stdout, child.stderr]) s.on('data', (d) => (said += d));
    child.on('close', (status) => done(status === 0 ? '' : said || 'the build stopped'));
  });

/** every screen of a build, as `<section>/screen-<slug>.html` */
const screensOf = (/** @type {string} */ dist) =>
  readdirSync(dist, { withFileTypes: true })
    .filter((d) => d.isDirectory() && d.name !== 'releases')
    .flatMap((d) =>
      readdirSync(join(dist, d.name))
        .filter((f) => /^screen-.*\.html$/.test(f))
        .map((f) => `${d.name}/${f}`),
    )
    .sort();

/**
 * Compares two built labs (`src/` and `dist/` in each).
 * @param {string} before
 * @param {string} after
 * @param {(key: string) => boolean} [wanted]
 */
export function compare(before, after, wanted = () => true) {
  const [was, is] = [before, after].map((lab) => screensOf(join(lab, 'dist')).filter(wanted));
  const [then, now] = [before, after].map((lab) => reader(join(lab, 'dist'), join(lab, 'src')));
  /** @type {Changed[]} */
  const changed = [];
  for (const key of is) {
    const [a, b] = [then.screen(key), now.screen(key)];
    const why = a && b ? reasons(a, then, b, now) : [];
    if (b && why.length) changed.push({ key, title: b.title, why });
  }
  return { changed, added: is.filter((k) => !was.includes(k)), removed: was.filter((k) => !is.includes(k)), total: is.length };
}

/** Two renders of one page can differ in a few pixels, by a little: that is not a change. */
const NOISE = { colour: 16, pixels: 4 };

/**
 * How much of two pictures differs, and a picture of where: the later one in pale grey, the differences in red.
 * @param {import('playwright-core').Page} tab any page: the browser decodes and draws
 * @param {Buffer} before
 * @param {Buffer} after
 */
export async function comparePictures(tab, before, after) {
  const { pixels, total, png } = await tab.evaluate(
    async ([a, b, limit]) => {
      const load = async (/** @type {unknown} */ data) => {
        const image = new Image();
        image.src = `data:image/png;base64,${data}`;
        await image.decode();
        return image;
      };
      const [one, two] = await Promise.all([load(a), load(b)]);
      const [w, h] = [Math.max(one.width, two.width), Math.max(one.height, two.height)];
      const canvas = new OffscreenCanvas(w, h);
      const context = /** @type {OffscreenCanvasRenderingContext2D} */ (canvas.getContext('2d', { willReadFrequently: true }));
      const read = (/** @type {HTMLImageElement} */ image) => {
        context.clearRect(0, 0, w, h);
        context.drawImage(image, 0, 0);
        return context.getImageData(0, 0, w, h);
      };
      const [x, y] = [read(one).data, read(two)];
      let pixels = 0;
      for (let i = 0; i < x.length; i += 4) {
        const [r, g, bl, al] = [y.data[i], y.data[i + 1], y.data[i + 2], y.data[i + 3]];
        const off = Math.abs(x[i] - r) + Math.abs(x[i + 1] - g) + Math.abs(x[i + 2] - bl) + Math.abs(x[i + 3] - al);
        const pale = 255 - (255 - (r + g + bl) / 3) * 0.25;
        if (off > Number(limit)) pixels++;
        y.data.set(off > Number(limit) ? [220, 38, 38, 255] : [pale, pale, pale, 255], i);
      }
      context.putImageData(y, 0, 0);
      const bytes = new Uint8Array(await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer());
      let text = '';
      for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      return { pixels, total: w * h, png: btoa(text) };
    },
    [before.toString('base64'), after.toString('base64'), NOISE.colour],
  );
  return { share: pixels > NOISE.pixels ? pixels / total : 0, png: Buffer.from(png, 'base64') };
}

export const percent = (/** @type {number} */ share) => (share < 0.001 ? 'under 0.1%' : `${(share * 100).toFixed(1)}%`);
export const name = (/** @type {string} */ key) => key.replace(/\.html$/, '').replace('/screen-', '/');

/**
 * The page with each changed screen before and after, a file to open or send.
 * @param {string} base what it is compared with
 * @param {{ shown: Pictured[], same: Changed[], added: string[], removed: string[], total: number }} found
 */
export function page(base, { shown, same, added, removed, total }) {
  const rest = (/** @type {string} */ title, /** @type {string[]} */ keys) =>
    keys.length ? `<h2>${title}</h2><ul>${keys.map((k) => `<li>${esc(name(k))}</li>`).join('')}</ul>` : '';
  const picture = (/** @type {Pictured} */ c, /** @type {string} */ kind, /** @type {string} */ says) =>
    `<figure><figcaption>${says}</figcaption><a href="${c.id}-${kind}.png"><img loading="lazy" src="${c.id}-${kind}.png" alt="${esc(c.title)}, ${says.toLowerCase()}"></a></figure>`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Changed since ${esc(base)}</title><style>
:root{color-scheme:light;font:15px/1.5 system-ui,sans-serif;color:#1f2937;background:#f3f4f6}
*{box-sizing:border-box}body{margin:0 auto;max-width:1240px;padding:32px 24px 64px}
h1{font-size:24px;line-height:1.25;margin:0 0 4px}h2{font-size:18px;line-height:1.35;margin:40px 0 4px}
p,ul{margin:0;color:#4b5563}ul{padding-left:20px}
.row{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:24px;margin-top:16px}
figure{margin:0}figcaption{font-size:13px;color:#4b5563;margin-bottom:8px}img{display:block;width:100%;border:1px solid #d1d5db;border-radius:8px;background:#fff}
a:focus-visible{outline:2px solid #1d4ed8;outline-offset:3px;display:block;border-radius:8px}
@media (max-width:640px){.row{grid-auto-flow:column;grid-template-columns:none;grid-auto-columns:78%;overflow-x:auto}}
</style></head><body><h1>${shown.length ? `${count(new Set(shown.map((c) => c.key)).size, 'screen')} changed` : 'No screen looks different'}</h1><p>${count(total, 'screen')} compared with ${esc(base)}</p>
${shown
  .map(
    (c) =>
      `<section><h2>${esc(c.title)}</h2><p>${esc(name(c.key))} · ${percent(c.share)} of the picture differs</p><ul>${c.why.map((w) => `<li>${esc(w)}</li>`).join('')}</ul><div class="row">${picture(c, 'before', 'Before')}${picture(c, 'after', 'After')}${picture(c, 'where', 'What differs, in red')}</div></section>`,
  )
  .join('\n')}
${rest('New', added)}${rest('Removed', removed)}${rest(
    'Changed in the code, the same in the picture',
    same.map((c) => c.key),
  )}</body></html>
`;
}
