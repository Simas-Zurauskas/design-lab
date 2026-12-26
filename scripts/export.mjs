// SYSTEM — `yarn export`: files out of the lab, for an app, a site or a store.
//   yarn export [<section> …]          every element with data-export="<name>" → exports/<section>/
//       data-export-as="svg"            the drawing, its colours written into it (what an <svg> gets when nothing is said)
//                      "png@1,2,3"      a PNG per scale: name.png, name@2x.png …; transparent where the design is
//                      "favicon"        favicon.ico (16, 32, 48), apple-touch-icon.png, icon-192.png, icon-512.png
//                      "app-icon"       name-1024.png without transparency (the stores refuse it), name-512.png
//                      "og"             name.png, 1200 × 630, for link previews
//                      … or several, with spaces between
//   yarn export --screens <section> | <section>/<slug> … [--mode dark] [--device phone-large] [--scale 3]
//                                       a PNG per screen → exports/<section>/screens/
// Builds dist/ first. What to export is read from the built pages, so only a page that has some is opened. Boards to draw
// on: src/_lab/assets/assets.css. Tests: test/export.test.mjs, and the checks named "export" in scripts/smoke.mjs.
/* global document, getComputedStyle, OffscreenCanvas, SVGElement, SVGSVGElement -- inside tab.evaluate, which runs in the page */
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { list } from './check.mjs';
import { NoBrowser, serve, withBrowser } from './lib/browser.mjs';
import { build, comparePictures } from './lib/diff.mjs';
import { canvasPages, count } from './release-state.mjs';
import { SCAFFOLD } from './links.mjs';
import { Refused, findPages, shoot, still } from './shot.mjs';

/** @typedef {{ file: string, px?: number, scale?: number, opaque?: boolean }} Picture px: its width whatever the element's; scale: times the element's */
/** @typedef {{ svg: boolean, ico: boolean, pictures: Picture[], size?: [number, number], square?: boolean }} Plan */

const ICO = [16, 32, 48];
const KINDS = ['svg', 'png@1,2,3', 'favicon', 'app-icon', 'og'];

/** the files one `data-export-as` asks for */
export function planOf(/** @type {string} */ name, /** @type {string} */ as) {
  /** @type {Plan} */
  const plan = { svg: false, ico: false, pictures: [] };
  for (const kind of as.trim().split(/\s+/)) {
    const scales = /^png(?:@(\d+(?:\.\d+)?(?:,\d+(?:\.\d+)?)*))?$/.exec(kind);
    if (kind === 'svg') plan.svg = true;
    else if (scales) {
      for (const scale of (scales[1] ?? '1').split(',').map(Number)) {
        if (!(scale > 0 && scale <= 10)) throw new Refused(`"${name}": a scale is more than 0 and at most 10, not ${scale}`);
        plan.pictures.push({ file: `${name}${scale === 1 ? '' : `@${scale}x`}.png`, scale });
      }
    } else if (kind === 'favicon') {
      plan.ico = plan.square = true;
      plan.pictures.push({ file: 'apple-touch-icon.png', px: 180, opaque: true }, { file: 'icon-192.png', px: 192 }, { file: 'icon-512.png', px: 512 });
    } else if (kind === 'app-icon') {
      plan.square = true;
      plan.pictures.push({ file: `${name}-1024.png`, px: 1024, opaque: true }, { file: `${name}-512.png`, px: 512 });
    } else if (kind === 'og') {
      plan.size = [1200, 630];
      plan.pictures.push({ file: `${name}.png`, scale: 1, opaque: true });
    } else throw new Refused(`"${name}": there is no data-export-as="${kind}" — there is ${KINDS.join(', ')}`);
  }
  return plan;
}

/** a Windows icon file: a directory, then each picture as a PNG (every browser of today reads PNG in it) */
export function icoOf(/** @type {{ px: number, png: Buffer }[]} */ images) {
  const head = Buffer.alloc(6 + images.length * 16);
  head.writeUInt16LE(1, 2); // an icon, not a cursor
  head.writeUInt16LE(images.length, 4);
  let at = head.length;
  images.forEach(({ px, png }, i) => {
    const entry = 6 + i * 16;
    head.writeUInt8(px % 256, entry); // 0 stands for 256
    head.writeUInt8(px % 256, entry + 1);
    head.writeUInt16LE(1, entry + 4);
    head.writeUInt16LE(32, entry + 6);
    head.writeUInt32LE(png.length, entry + 8);
    head.writeUInt32LE(at, entry + 12);
    at += png.length;
  });
  return Buffer.concat([head, ...images.map((i) => i.png)]);
}

/** a PNG's own header: its size, and whether it has an alpha channel */
export const pngInfo = (/** @type {Buffer} */ png) => ({ width: png.readUInt32BE(16), height: png.readUInt32BE(20), alpha: png[25] === 4 || png[25] === 6 });

// Only the element that is exported can be seen, at the top left corner and free of what stands around it: the canvas's
// position and zoom, a board's colour, the guides over an artboard. It stays where it is in the page, so it keeps the
// colours and fonts it inherits.
const ALONE = `
html, body { background: none !important }
body { margin: 0 !important; transform-origin: 0 0 !important }
[data-exporting-in] { transform: none !important; zoom: 1 !important; opacity: 1 !important; filter: none !important; backdrop-filter: none !important;
  mix-blend-mode: normal !important; clip-path: none !important; mask: none !important; overflow: visible !important; perspective: none !important;
  contain: none !important; content-visibility: visible !important; will-change: auto !important; translate: none !important; scale: none !important; rotate: none !important }
body *:not([data-exporting], [data-exporting] *) { visibility: hidden !important }
[data-exporting] { visibility: visible !important; margin: 0 !important; outline: none !important }
[data-lab-overlay]::before, [data-lab-overlay]::after { content: none !important }
*, *::before, *::after { animation: none !important; transition: none !important }`;

/** puts the n-th element to export alone at the corner of the page; its size */
function isolate(/** @type {number} */ n) {
  for (const e of document.querySelectorAll('[data-exporting], [data-exporting-in]')) {
    e.removeAttribute('data-exporting');
    e.removeAttribute('data-exporting-in');
  }
  document.body.style.transform = 'none';
  const el = /** @type {HTMLElement} */ (document.querySelectorAll('[data-export]')[n]);
  for (let up = el.parentElement; up && up !== document.body; up = up.parentElement) up.setAttribute('data-exporting-in', '');
  el.setAttribute('data-exporting', '');
  const { width, height } = getComputedStyle(el); // before it leaves its place, which may stretch it
  const important = (/** @type {Record<string, string>} */ css) => Object.entries(css).forEach(([k, v]) => el.style.setProperty(k, v, 'important'));
  important({ width, height, 'max-width': 'none', 'max-height': 'none', position: 'fixed', inset: '0 auto auto 0' });
  const at = el.getBoundingClientRect();
  important({ left: `${-at.left}px`, top: `${-at.top}px` });
  const r = el.getBoundingClientRect();
  return { x: r.x, y: r.y, width: r.width, height: r.height };
}

/** the drawing in the element that is alone, as a file of its own: what the page's CSS gives it is written into it */
function drawing() {
  const root = /** @type {Element} */ (document.querySelector('[data-exporting]'));
  const all = root instanceof SVGSVGElement ? [root] : [...root.querySelectorAll('svg')].filter((s) => !s.parentElement?.closest('svg'));
  if (all.length !== 1) return { problem: all.length ? `it holds ${all.length} drawings, and a file is one <svg>` : 'it holds no <svg>; use png' };
  const svg = all[0];
  /** @type {Set<string>} */
  const notes = new Set();
  /** @type {Record<string, string>} what each property is when nobody sets it, inherited ones first */
  const INHERITED = {
    fill: 'rgb(0, 0, 0)',
    stroke: 'none',
    'stroke-width': '1px',
    'stroke-linecap': 'butt',
    'stroke-linejoin': 'miter',
    'stroke-miterlimit': '4',
    'stroke-dasharray': 'none',
    'stroke-dashoffset': '0px',
    'fill-opacity': '1',
    'stroke-opacity': '1',
    'fill-rule': 'nonzero',
    'clip-rule': 'nonzero',
  };
  /** @type {Record<string, string>} */
  const OWN = { opacity: '1', 'stop-color': 'rgb(0, 0, 0)', 'stop-opacity': '1' };
  const context = /** @type {OffscreenCanvasRenderingContext2D} */ (new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true }));
  /** any CSS colour as #rrggbb and an opacity, which every program that opens an SVG reads */
  const colour = (/** @type {string} */ css) => {
    context.clearRect(0, 0, 1, 1);
    context.fillStyle = css;
    context.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = context.getImageData(0, 0, 1, 1).data;
    return { hex: `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`, alpha: Math.round((a / 255) * 1000) / 1000 };
  };
  const { width, height } = svg.getBoundingClientRect();
  const copy = /** @type {SVGSVGElement} */ (svg.cloneNode(true));
  const pairs = [svg, ...svg.querySelectorAll('*')].map((e, i) => /** @type {const} */ ([e, [copy, ...copy.querySelectorAll('*')][i]]));
  const ids = new Set(pairs.map(([e]) => e.id).filter(Boolean));
  /** @type {Element[]} */
  const drop = [];
  for (const [from, to] of pairs) {
    const css = getComputedStyle(from);
    if (from !== svg && css.display === 'none' && !from.closest('defs, symbol, clipPath, mask, linearGradient, radialGradient, pattern, filter, marker')) {
      drop.push(to);
      continue;
    }
    const above = from !== svg && from.parentElement ? getComputedStyle(from.parentElement) : null;
    /** @type {Record<string, string>} */
    const set = {};
    for (const [name, initial] of [...Object.entries(INHERITED), ...Object.entries(OWN)]) {
      const value = css.getPropertyValue(name);
      to.removeAttribute(name);
      if (value !== (name in INHERITED ? (above?.getPropertyValue(name) ?? initial) : initial)) set[name] = value;
    }
    for (const [paint, opacity] of [
      ['fill', 'fill-opacity'],
      ['stroke', 'stroke-opacity'],
      ['stop-color', 'stop-opacity'],
    ]) {
      if (!set[paint] || /^(none|url\(|context-)/.test(set[paint])) continue;
      const { hex, alpha } = colour(set[paint]);
      set[paint] = hex;
      const whole = Math.round(alpha * Number(css.getPropertyValue(opacity)) * 1000) / 1000;
      if (alpha < 1) set[opacity] = String(whole);
    }
    for (const [name, value] of Object.entries(set)) to.setAttribute(name, value.replace(/url\("?[^"#)]*(#[^")]+)"?\)/g, 'url($1)').replace(/(\d)px\b/g, '$1'));
    if (from !== svg && css.transform !== 'none' && !from.hasAttribute('transform'))
      notes.add('a CSS transform is not in the SVG file: write it as the transform attribute');
    if (/^(text|tspan)$/.test(from.localName)) notes.add('its text needs the font wherever the SVG is opened: draw the letters as paths');
    if (from.localName === 'image' || from.localName === 'foreignObject') notes.add(`<${from.localName}> in the drawing may not show elsewhere`);
    for (const { name, value } of [...to.attributes]) {
      const ref = /^(?:xlink:)?href$/.test(name) ? /^#(.+)/.exec(value)?.[1] : /url\(#([^)]+)\)/.exec(value)?.[1];
      if (ref && !ids.has(ref)) notes.add(`it uses "#${ref}", which is outside the drawing, so the SVG file lacks it`);
      if (/^(class|style|role|focusable|tabindex|data-.*|aria-(?!label$).*)$/.test(name)) to.removeAttribute(name);
    }
  }
  for (const e of drop) e.remove();
  copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  copy.setAttribute('width', String(Math.round(width * 1000) / 1000));
  copy.setAttribute('height', String(Math.round(height * 1000) / 1000));
  if (!copy.hasAttribute('viewBox')) copy.setAttribute('viewBox', `0 0 ${width} ${height}`);
  return { text: `${copy.outerHTML}\n`, notes: [...notes], whole: root === svg };
}

/**
 * Everything the built pages name with data-export, written to `<out>/<section>/`.
 * @param {import('playwright-core').Browser} browser
 * @param {string} base where `dist` is served
 * @param {string} dist
 * @param {string} out
 * @param {string[]} [sections] all when empty
 * @returns {Promise<{ file: string, says: string, problems: string[] }[]>}
 */
export async function exportAssets(browser, base, dist, out, sections = []) {
  const pages = canvasPages(dist)
    .filter((p) => !sections.length || sections.includes(p.split('/')[0]))
    .filter((p) => /\sdata-export[\s=>]/.test(readFileSync(join(dist, p), 'utf8')));
  /** @type {{ file: string, says: string, problems: string[] }[]} */
  const written = [];
  /** @type {Map<string, string>} */
  const taken = new Map();
  const context = await browser.newContext({ viewport: { width: 1600, height: 1000 }, reducedMotion: 'reduce' });
  try {
    for (const page of pages) {
      const tab = await context.newPage();
      const second = await context.newPage();
      await tab.goto(`${base}/${page}`);
      await tab.evaluate(() => document.querySelectorAll('iframe').forEach((f) => f.remove())); // screens: nothing here needs them
      await still(tab);
      await tab.addStyleTag({ content: ALONE });
      const found = await tab.evaluate(() =>
        [...document.querySelectorAll('[data-export]')].map((e) => ({
          name: e.getAttribute('data-export') ?? '',
          as: e.getAttribute('data-export-as') || (e instanceof SVGElement ? 'svg' : 'png'),
        })),
      );
      const dir = join(out, page.split('/')[0]);
      mkdirSync(dir, { recursive: true });
      for (const [n, { name, as }] of found.entries()) {
        if (!/^[\p{L}\p{N}][\p{L}\p{N}._-]*$/u.test(name)) throw new Refused(`data-export="${name}" on ${page}: a file name of letters, digits, - and _`);
        const plan = planOf(name, as);
        const { x, y, width, height } = await tab.evaluate(isolate, n);
        const [w, h] = [Math.round(width), Math.round(height)];
        const wrong = (/** @type {string} */ why) => new Refused(`data-export="${name}" on ${page}: ${why}`);
        if (!w || !h) throw wrong('it has no size');
        if (Math.abs(x) > 0.5 || Math.abs(y) > 0.5) throw wrong('it cannot be taken out of what stands around it; put data-export on a simpler element');
        if (plan.square && w !== h) throw wrong(`an icon is square, and it is ${w} × ${h}`);
        if (plan.size && (w !== plan.size[0] || h !== plan.size[1])) throw wrong(`"${as}" is ${plan.size.join(' × ')}, and it is ${w} × ${h}`);
        const uneven = Math.abs(width - w) > 0.01 || Math.abs(height - h) > 0.01 ? [`it is ${width} × ${height} on the board; the file has whole pixels`] : [];

        const take = async (/** @type {number} */ scale, opaque = false) => {
          const clip = { x: 0, y: 0, width: Math.round(w * scale), height: Math.round(h * scale) };
          await tab.setViewportSize({ width: clip.width, height: clip.height });
          await tab.evaluate((k) => document.body.style.setProperty('transform', `scale(${k})`, 'important'), scale);
          return tab.screenshot({ clip, omitBackground: !opaque });
        };
        const save = (/** @type {string} */ file, /** @type {string | Buffer} */ data, /** @type {string} */ says, /** @type {string[]} */ problems = []) => {
          const path = join(dir, file);
          const other = taken.get(path);
          if (other) throw wrong(`${file} is written already, by ${other}`);
          taken.set(path, `"${name}" on ${page}`);
          writeFileSync(path, data);
          written.push({ file: path, says, problems });
        };
        for (const p of plan.pictures) {
          const png = await take(p.scale ?? /** @type {number} */ (p.px) / w, p.opaque);
          const is = pngInfo(png);
          save(p.file, png, `${is.width} × ${is.height}`, uneven);
        }
        if (plan.ico) {
          const images = [];
          for (const px of ICO) images.push({ px, png: await take(px / w) });
          save('favicon.ico', icoOf(images), ICO.join(', '));
        }
        if (plan.svg) {
          await tab.evaluate(() => document.body.style.setProperty('transform', 'none', 'important'));
          const { text, notes, problem, whole } = await tab.evaluate(drawing);
          if (!text) throw wrong(String(problem));
          const problems = [...(notes ?? [])];
          if (whole) {
            // the file on its own must look like the drawing on the board
            await second.setViewportSize({ width: w * 2, height: h * 2 });
            await second.setContent(
              `<style>html,body{margin:0;background:none}img{display:block;width:${w * 2}px;height:${h * 2}px}</style><img alt="" src="data:image/svg+xml;base64,${Buffer.from(text).toString('base64')}">`,
            );
            const alone = await second.screenshot({ clip: { x: 0, y: 0, width: w * 2, height: h * 2 }, omitBackground: true });
            const { share } = await comparePictures(second, await take(2), alone);
            if (share > 0.01) problems.push(`the SVG file does not look like the drawing on the board (${(share * 100).toFixed(1)}% differs)`);
          }
          save(`${name}.svg`, text, `${w} × ${h}`, problems);
        }
      }
      await tab.close();
      await second.close();
    }
  } finally {
    await context.close();
  }
  return written;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..');
  const src = join(root, 'src');
  try {
    const { positionals, values } = parseArgs({
      allowPositionals: true,
      options: { screens: { type: 'boolean' }, mode: { type: 'string' }, device: { type: 'string' }, scale: { type: 'string' } },
    });
    const sections = readdirSync(src, { withFileTypes: true })
      .filter((d) => d.isDirectory() && !d.name.startsWith('_'))
      .map((d) => d.name);
    const scale = Number(values.scale ?? 3);
    if (!(scale > 0 && scale <= 10)) throw new Refused(`--scale is more than 0 and at most 10, not ${values.scale}`);
    if (!values.screens && (values.mode || values.device || values.scale))
      throw new Refused('--mode, --device and --scale go with --screens; an asset names its own');
    if (values.screens && !positionals.length) throw new Refused('which screens? yarn export --screens <section>, or <section>/<slug> …');
    const devices = [
      ...readFileSync(join(src, '_lab', 'core', 'tokens.css'), 'utf8').matchAll(/^\[data-lab-device="([\w-]+)"\]|,\n\[data-lab-device="([\w-]+)"\]/gm),
    ]
      .map((m) => m[1] ?? m[2])
      .filter((d) => d !== 'free');
    if (values.device && !devices.includes(values.device)) throw new Refused(`no device "${values.device}" — there is ${devices.join(', ')}`);
    /** @type {string[]} */
    let screens = [];
    if (values.screens) {
      screens = positionals.flatMap((arg) =>
        sections.includes(arg)
          ? readdirSync(join(src, arg))
              .filter((f) => /^screen-.*\.html$/.test(f))
              .map((f) => `${arg}/${f}`)
              .filter((f) => f !== SCAFFOLD)
          : findPages(src, [arg]).map((s) => s.page),
      );
      const canvas = screens.find((s) => !/\/screen-[^/]*$/.test(s));
      if (canvas) throw new Refused(`${canvas} is a canvas; name its section or its screens`);
      if (!screens.length) throw new Refused(`no screens in ${positionals.join(', ')}`);
    } else {
      const wrong = positionals.find((p) => !sections.includes(p));
      if (wrong) throw new Refused(`no section "${wrong}" — there is ${list(sections, wrong)}`);
    }

    const failed = await build(root);
    if (failed) {
      console.error(`${failed}\n✗ the build fails, so nothing is exported`);
      process.exit(1);
    }
    const dist = join(root, 'dist');
    const out = join(root, 'exports');
    const { url, close } = await serve(dist);
    try {
      await withBrowser(async (browser) => {
        const say = (/** @type {string} */ file, /** @type {string} */ says, /** @type {string[]} */ problems) =>
          console.log([`${relative(root, file)}  ${says}`, ...problems.map((p) => `  ${p}`)].join('\n'));
        for (const page of screens) {
          const [section, file] = page.split('/');
          const dir = join(out, section, 'screens');
          mkdirSync(dir, { recursive: true });
          const name = [file.replace(/^screen-|\.html$/g, ''), values.device, values.mode].filter(Boolean).join('-');
          const path = join(dir, `${name}${scale === 1 ? '' : `@${scale}x`}.png`);
          const { png, problems } = await shoot(browser, url, { page }, { path, scale, mode: values.mode, device: values.device });
          const { width, height } = pngInfo(png);
          say(
            path,
            `${width} × ${height}`,
            problems.filter((p) => /^(page error|missing file|broken image)/.test(p)),
          );
        }
        if (screens.length) return;
        const written = await exportAssets(browser, url, dist, out, positionals);
        for (const w of written) say(w.file, w.says, w.problems);
        console.log(
          written.length
            ? count(written.length, 'file')
            : `Nothing to export${positionals.length ? ` in ${positionals.join(', ')}` : ''}: mark an element with data-export="<name>" (its forms: scripts/export.mjs)`,
        );
      });
    } finally {
      close();
    }
  } catch (e) {
    if (e instanceof Error && /browser has been closed/.test(e.message)) process.exit(130); // stopped by a signal, which closed it
    const wrongOption = e instanceof Error && 'code' in e && String(e.code).startsWith('ERR_PARSE_ARGS');
    if (!(e instanceof Refused || e instanceof NoBrowser) && !wrongOption) throw e;
    console.error(`✗ ${e.message}`);
    process.exitCode = 2;
  }
}
