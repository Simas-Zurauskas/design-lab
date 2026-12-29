// SYSTEM — `yarn shot`: a picture of a screen or a canvas, for whoever cannot look at a browser (an agent), and what is
// wrong in it that a picture hides.
//   yarn shot <section>/<slug> … [--full]             screens at their device size; --full: as long as they scroll
//   … --mode dark                                     screens in a theme mode of theme.css
//   … --device desktop                                on this device only; without it a screen drawn for several is
//                                                     pictured on each, and a page on its first
//   yarn shot <section>/<page> ["Group title"]        a page of screens or its flow (wireframes/sample-flow), or one group of it (components/index "Button": one part)
//   yarn shot --diff [<section> | <section>/<page>] … which screens changed since the last commit (--base <commit>: since
//                                                     that one), before and after: scripts/lib/diff.mjs
// Builds dist/ first, writes PNGs to process/shots/ and prints their paths, each followed by its page errors, missing
// files, sideways overflow, broken images and targets under 24px. Tests: test/shot.test.mjs, and the checks named "shot" in scripts/smoke.mjs.
/* global document, DocumentTimeline, getComputedStyle, innerWidth, innerHeight -- inside tab.evaluate, which runs in the page */
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { list } from './check.mjs';
import { NoBrowser, serve, withBrowser } from './lib/browser.mjs';
import { readArgs, Refused } from './lib/cli.mjs';
import { build, checkOut, compare, comparePictures, name, page as diffPage, percent } from './lib/diff.mjs';
import { inspect } from './lib/inspect.mjs';
import { deviceOf } from './lib/screens.mjs';
import { DEVICES } from './links.mjs';
import { count, readFrames } from './release-state.mjs';

/** @typedef {{ page: string, group?: string }} Shot page: its file under src/ */

const isScreen = (/** @type {string} */ page) => /\/screen-[^/]*$/.test(page);

/**
 * The pages meant by `args`: `wireframes/item` is a screen, `wireframes/round-sample` or `wireframes/sample` a page
 * of screens, `hifi` that section's index; a text after a page is a group on it.
 * @param {string} src @param {string[]} args @returns {Shot[]}
 */
export function findPages(src, args) {
  const all = readdirSync(src, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !d.name.startsWith('_'))
    .flatMap((d) => readdirSync(join(src, d.name)).map((f) => `${d.name}/${f}`))
    .filter((p) => /\/(index|(screen|round)-.*)\.html$/.test(p));
  /** @type {Shot[]} */
  const shots = [];
  for (const arg of args) {
    const [section, name = 'index'] = arg
      .replace(/^(\.\/)?src\//, '')
      .replace(/\.html$|\/$/, '')
      .split('/');
    const page = [name, `screen-${name}`, `round-${name}`].map((f) => `${section}/${f}.html`).find((p) => all.includes(p));
    const last = shots.at(-1);
    if (page) shots.push({ page });
    else if (last && !last.group && !isScreen(last.page) && !/^[\w-]+\/[\w.-]+$/.test(arg)) last.group = arg;
    else {
      const inSection = all.filter((p) => p.startsWith(`${section}/`));
      const names = (inSection.length ? inSection : all).map((p) => p.replace(/\.html$/, '').replace(/\/(screen|round)-/, '/'));
      throw new Refused(`no page "${arg}" — there is ${list(names, `${section}/${name}`)}`);
    }
  }
  return shots;
}

/** the devices a built screen is drawn for, when there are several @returns {string[]} */
const devicesOf = (/** @type {string} */ dist, /** @type {string} */ page) =>
  /** @type {Record<string, string>} */ (deviceOf(readFileSync(join(dist, page), 'utf8')) || {})['data-lab-devices']?.split(' ') ?? [];

/** the title among `names` that `group` means: itself, or the first that contains it */
function findGroup(/** @type {string[]} */ names, /** @type {string} */ group, /** @type {string} */ page) {
  const found = names.includes(group) ? group : names.find((n) => n.toLowerCase().includes(group.toLowerCase()));
  if (found) return found;
  const there = [...new Set(names)].map((n) => `"${n}"`).join(', ');
  throw new Refused(`no group "${group}" on ${page} — ${there ? `there is ${there}` : 'it has none'}`);
}

/**
 * One picture, and a line per problem on the page.
 * @param {import('playwright-core').Browser} browser @param {string} base where dist/ is served
 * @param {Shot} shot @param {{ path?: string, full?: boolean, mode?: string, scale?: number, device?: string }} [options]
 *   scale: pixels of the picture per CSS pixel; device: another one than the screen names (src/_lab/core/tokens.css)
 */
export async function shoot(browser, base, { page, group }, { path, full, mode, scale = 2, device } = {}) {
  const screen = isScreen(page);
  if (mode && !screen) throw new Refused(`--mode is for screens; on ${page} write data-lab-mode="${mode}" on a figure or a group`);
  const context = await browser.newContext({
    viewport: screen ? { width: 390, height: 844 } : { width: 1600, height: 1000 },
    deviceScaleFactor: scale,
  });
  try {
    if (device && !screen) await context.addInitScript((d) => localStorage.setItem('lab:device', d), device); // what the switch in the header keeps (device/device.js)
    const tab = await context.newPage();
    tab.setDefaultTimeout(15000);
    /** @type {Set<string>} */
    const problems = new Set();
    tab.on('pageerror', (e) => problems.add(`page error: ${e.message}`));
    tab.on(
      'response',
      (r) => r.status() >= 400 && !r.url().endsWith('/favicon.ico') && problems.add(`missing file: ${r.url().replace(base, '')} (${r.status()})`),
    );
    tab.on('requestfailed', (r) => r.failure()?.errorText !== 'net::ERR_ABORTED' && problems.add(`missing file: ${r.url()} (${r.failure()?.errorText})`));
    const url = `${base}/${page}${screen ? '?bare' : ''}`;
    await tab.goto(url);
    // a page that only leads to another (Explorations opens its latest round): the picture is of that one
    const on = await tab
      .evaluate(
        () =>
          document
            .querySelector('meta[http-equiv="refresh" i]')
            ?.getAttribute('content')
            ?.match(/url=\s*(.+)/i)?.[1],
      )
      .catch(() => '');
    if (on) await tab.goto(new URL(on, url).href);
    else if (on === '') await tab.waitForLoadState(); // already on its way

    if (screen) {
      // the page says how big its device is (src/_lab/core/tokens.css)
      const [width, height] = await tab.evaluate((other) => {
        if (other) document.documentElement.dataset.labDevice = other;
        const css = getComputedStyle(document.documentElement);
        return ['--lab-device-w', '--lab-device-h'].map((v) => parseFloat(css.getPropertyValue(v)));
      }, device);
      if (width && height && (width !== 390 || height !== 844)) {
        await tab.setViewportSize({ width, height });
        await tab.goto(url);
      }
      if (mode) {
        const modes = await tab.evaluate((wanted) => {
          const html = document.documentElement;
          html.dataset.theme = wanted;
          // named on :root in theme.css, or by an Explorations variant on its own class
          return [html, document.body].flatMap((el) => getComputedStyle(el).getPropertyValue('--theme-modes').split(/\s+/)).filter(Boolean);
        }, mode);
        if (!modes.includes(mode)) throw new Refused(`no theme mode "${mode}" on ${page} — ${modes.length ? `there is ${modes.join(', ')}` : 'it has none'}`);
      }
      await tab.addStyleTag({ content: NO_BARS });
    } else if (group) {
      const titles = tab.locator('.lab-group-title, .rd-sec > .rd-head h2');
      const names = (await titles.allTextContents()).map((t) => t.replace(/\s+/g, ' ').trim());
      const at = names.indexOf(findGroup(names, group, page));
      await titles.nth(at).evaluate((t) => {
        const row = t.closest('.rd-sec'); // on a sheet: scrolled to. On a canvas a press zooms to it, and it may lie where a real click cannot reach
        if (row) row.scrollIntoView({ block: 'start', behavior: 'instant' });
        else /** @type {HTMLElement} */ (t).click();
      });
    }
    if (full) {
      const more = await tab.evaluate(() =>
        Math.max(
          ...[document.documentElement, ...document.querySelectorAll('body *')].map((e) =>
            e === document.documentElement || /auto|scroll/.test(getComputedStyle(e).overflowY) ? e.scrollHeight - e.clientHeight : 0,
          ),
        ),
      );
      const size = /** @type {{ width: number, height: number }} */ (tab.viewportSize());
      await tab.setViewportSize({ width: size.width, height: Math.min(size.height + more, 8000) }); // a browser's picture has a largest size
    }
    await still(tab);
    // what is measured is what the picture shows (animations: 'disabled' below): the end of what moves, a loop at rest
    if (screen) await tab.evaluate(atRest);
    if (screen) for (const line of await tab.evaluate(inspect)) problems.add(line);
    const png = await tab.screenshot({ path, animations: 'disabled' });
    return { png, problems: [...problems] };
  } finally {
    await context.close();
  }
}

/** ?bare still shows the lab's bar, and a screen's scroll indicators flash when it opens */
export const NO_BARS = '.lab-scroll-layer { display: none !important }';

/** in the page: every animation at its end, a loop at rest */
export function atRest() {
  for (const a of document.getAnimations()) {
    if (!(a.timeline instanceof DocumentTimeline) || a.playState === 'paused') continue;
    if (a.effect?.getComputedTiming().endTime === Infinity) a.cancel();
    else a.finish();
  }
}

/** waits until pictures, fonts and the screens in view are there and the canvas has stopped moving */
export async function still(/** @type {import('playwright-core').Page} */ tab) {
  await tab.evaluate(async () => {
    const inView = (/** @type {Element} */ e) => {
      const r = e.getBoundingClientRect();
      return r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth;
    };
    const place = () => JSON.stringify(document.querySelector('[data-canvas-world]')?.getBoundingClientRect() ?? '');
    const pause = () => new Promise((done) => setTimeout(done, 80));
    for (const i of document.images) i.loading = 'eager'; // one below the fold would be neither loaded nor broken
    const ready = () =>
      [...document.images].every((i) => i.complete) &&
      [...document.querySelectorAll('iframe')].filter(inView).every((f) => {
        const d = f.contentDocument;
        return !d || (d.readyState === 'complete' && d.URL !== 'about:blank');
      });
    let last = '';
    for (const end = Date.now() + 10000; Date.now() < end; await pause()) {
      const now = place();
      if (now === last && ready()) break;
      last = now;
    }
    await document.fonts.ready;
  });
}

const fileName = (/** @type {Shot} */ { page, group }) =>
  [page.replace(/\.html$/, '').replace('/screen-', '/'), group]
    .filter(Boolean)
    .join('-')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/-$/, '');

/**
 * Pictures of every screen that differs between two built labs, in `out`, and a page that shows them side by side.
 * @param {string} before @param {string} after @param {string} out
 * @param {{ base: string, wanted?: (key: string) => boolean, mode?: string }} o base: what to call the earlier one
 */
export async function shootDiff(before, after, out, { base, wanted, mode }) {
  const { changed, ...rest } = compare(before, after, wanted);
  rmSync(out, { recursive: true, force: true });
  /** @type {(import('./lib/diff.mjs').Pictured)[]} */
  const pictured = [];
  const drawn = changed.flatMap((c) => {
    const on = devicesOf(join(after, 'dist'), c.key);
    return on.length ? on.map((device) => ({ ...c, title: `${c.title}, ${device}`, device })) : [{ ...c, device: undefined }];
  });
  if (changed.length) {
    mkdirSync(out, { recursive: true });
    const [then, now] = await Promise.all([before, after].map((lab) => serve(join(lab, 'dist'))));
    try {
      await withBrowser(async (browser) => {
        const queue = drawn.map((c, at) => ({ ...c, at }));
        const worker = async () => {
          const tab = await browser.newPage();
          for (let c = queue.shift(); c; c = queue.shift()) {
            const id = fileName({ page: c.key, group: c.device });
            const [a, b] = await Promise.all(
              [then, now].map((side, i) =>
                shoot(browser, side.url, { page: c.key }, { path: join(out, `${id}-${i ? 'after' : 'before'}.png`), full: true, mode, device: c.device }),
              ),
            );
            const { share, png } = await comparePictures(tab, a.png, b.png);
            writeFileSync(join(out, `${id}-where.png`), png);
            pictured[c.at] = { key: c.key, title: c.title, why: c.why, device: c.device, id, share };
          }
        };
        await Promise.all([worker(), worker(), worker()]);
      });
    } finally {
      then.close();
      now.close();
    }
  }
  const shown = pictured.filter((c) => c.share);
  const same = pictured.filter((c, i) => !shown.some((s) => s.key === c.key) && pictured.findIndex((p) => p.key === c.key) === i);
  const found = { shown, same, ...rest };
  if (changed.length) writeFileSync(join(out, 'index.html'), diffPage(base, found));
  return found;
}

/** `yarn shot --diff` in `root` */
async function diff(/** @type {string} */ root, /** @type {string[]} */ args, /** @type {string} */ rev, /** @type {string | undefined} */ mode) {
  const src = join(root, 'src');
  const sections = readdirSync(src, { withFileTypes: true }).filter((d) => d.isDirectory() && !d.name.startsWith('_'));
  const whole = args.filter((a) => sections.some((d) => d.name === a));
  const pages = findPages(
    src,
    args.filter((a) => !whole.includes(a)),
  );
  const earlier = checkOut(root, rev);
  if (!earlier) throw new Refused(`git has no commit "${rev}" to compare with`);
  const [now, then] = await Promise.all([build(root), build(earlier.lab)]);
  if (now) throw new Refused(`the build fails, so there is nothing to compare\n${now}`);
  if (then) throw new Refused(`${rev} (${earlier.commit}) does not build with today's scripts, so there is nothing to compare with\n${then}`);
  // a canvas stands for the screens on it
  const keys = pages.flatMap(({ page, group }) => {
    if (isScreen(page)) return page;
    const frames = readFrames(join(root, 'dist'), page);
    const title = group && findGroup(frames.map((f) => f.group).filter(Boolean), group, page);
    return frames.filter((f) => !title || f.group === title).map((f) => f.key);
  });
  const out = join(root, 'process', 'shots', 'diff');
  const wanted = (/** @type {string} */ key) => !args.length || whole.includes(key.split('/')[0]) || keys.includes(key);
  const base = `${rev} (${earlier.commit})`;
  const { shown, same, added, removed, total } = await shootDiff(earlier.lab, root, out, { base, wanted, mode });
  rmSync(earlier.lab, { recursive: true, force: true });
  console.log(`${new Set(shown.map((c) => c.key)).size} of ${count(total, 'screen')} changed since ${base}`);
  for (const c of shown)
    console.log([`${name(c.key)}${c.device ? ` (${c.device})` : ''}  ${percent(c.share)} of the picture`, ...c.why.map((w) => `  ${w}`)].join('\n'));
  for (const [says, list] of /** @type {const} */ ([
    ['New', added],
    ['Removed', removed],
    ['Changed in the code, the same in the picture', same.map((c) => c.key)],
  ]))
    if (list.length) console.log(`${says}: ${list.map(name).join(', ')}`);
  if (shown.length) console.log(`Before and after: ${relative(root, join(out, 'index.html'))} (each picture beside it: <screen>-before, -after, -where.png)`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..');
  try {
    const { positionals, values } = readArgs(import.meta.url, {
      allowPositionals: true,
      options: { full: { type: 'boolean' }, mode: { type: 'string' }, device: { type: 'string' }, diff: { type: 'boolean' }, base: { type: 'string' } },
    });
    if (values.diff || values.base) {
      if (values.device) throw new Refused('--device does not go with --diff: a screen drawn for several devices is compared on each');
      await diff(root, positionals, values.base ?? 'HEAD', values.mode);
      process.exit();
    }
    const { device } = values;
    const names = DEVICES.filter((d) => d !== 'free');
    if (device && !names.includes(device)) throw new Refused(`no device "${device}" — there is ${names.join(', ')}`);
    const shots = findPages(join(root, 'src'), positionals);
    if (!shots.length) throw new Refused('which page? yarn shot <section>/<slug> …, or yarn shot <section>/<page> "Group title"');
    const failed = await build(root);
    if (failed) {
      console.error(`${failed}\n✗ the build fails, so there is no picture`);
      process.exit(1);
    }
    const out = join(root, 'process', 'shots');
    mkdirSync(out, { recursive: true });
    const { url, close } = await serve(join(root, 'dist'));
    try {
      await withBrowser(async (browser) => {
        for (const shot of shots) {
          const several = device || !isScreen(shot.page) ? [] : devicesOf(join(root, 'dist'), shot.page);
          for (const on of several.length ? several : [device]) {
            const path = join(out, `${[fileName(shot), on, values.mode, values.full && 'full'].filter(Boolean).join('-')}.png`);
            const { problems } = await shoot(browser, url, shot, { path, full: values.full, mode: values.mode, device: on });
            console.log([relative(root, path), ...problems.map((p) => `  ${p}`)].join('\n'));
          }
        }
      });
    } finally {
      close();
    }
  } catch (e) {
    if (e instanceof Error && /browser has been closed/.test(e.message)) process.exit(130); // stopped by a signal, which closed it
    if (!(e instanceof Refused || e instanceof NoBrowser)) throw e;
    console.error(`✗ ${e.message}`);
    process.exitCode = 2;
  }
}
