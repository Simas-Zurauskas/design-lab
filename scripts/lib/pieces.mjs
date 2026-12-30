// What a section page shows that the lab reads from the files, so that nobody types it and it is never old:
//   <a data-lab-name>                   the project's name over the sidebar, and first in the title of the page (--project in theme.css)
//   <nav data-lab-nav>                  the sidebar: the standard pages, the features in the works, what is made for launch
//   <ul class="kt-cards" data-lab-parts>      a card for every part shown on the page
//   <section data-lab-part="components/hifi/button.html">   how many states, the file, the screens that use it, its name in the app
//   <ol class="rd-steps" data-lab-steps="Design" data-lab-waits>   the five steps of a feature, up to the one it is at
//   <dl class="kt-facts" data-lab-facts>      a feature: screens changed and new, states drawn, new parts; a page of screens: how
//                                             many, states drawn, where it starts, the device; the Design System: what theme.css has
//   <section class="… rd-dir">          on a page with facts: how many screens the row has
//   <nav data-lab-pages>                beside it, on a page of screens and on its flow: the switch between the two
//   <figure data-lab-devices="…">       (screens.mjs) screens drawn for several devices: the switch Phone | Desktop | Both beside the title,
//                                       and for Both the same screen once more for each other device (data-lab-twin; device/device.js)
//   <div data-canvas-world data-lab-flow>     round-<name>-flow.html: the rows of round-<name>.html, on the canvas
//   <div data-lab-inbox>                Emails: every mail on the page as a line of an inbox, cut where a phone and a desktop cut it
//   <dl data-lab-store="App Store">     Store listing: <div data-lab-text="name">…</div> for each text, with its length and the limit
//   <figure data-lab-picture="iphone" id="…">   a picture of the listing: a box of the size the store takes, exported under its id
//   <div data-lab-files>                Brand: every file that `yarn export` writes from this page
//   <p class="kt-empty" data-lab-empty>  on these pages: what to ask for, gone with the first thing made. A section with nothing goes too
//   <div data-lab-colors>               every colour of theme.css: its name and the comment beside it, under the comment above
// The compiler (compile.mjs) fills them in each page. What a page was told is kept with it (`told`), so `yarn dev` knows
// which open pages an edit elsewhere makes old. Tests: test/pieces.test.mjs.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, posix } from 'node:path';
import postcss from 'postcss';
import { elements, textOf } from '../links.mjs';
import { uses } from '../uses.mjs';
import { LAUNCH, mailOf, PICTURES, planOf, storeTexts } from './launch.mjs';
import { projectDevices, projectName } from './screens.mjs';

/** @typedef {{ side: string, name: string, icon?: string, count?: number, unit?: string, waits?: boolean }} Item a link of the sidebar */
/** @typedef {{ label: string, items: Item[] }} Group `label` '': the standard pages */
/** @typedef {{ screens: { file: string, title: string }[], parts: number, themed: boolean, mirrors: string }} Part */

/** the pages every lab has, in the order the work goes */
export const STANDARD = [
  { side: 'explorations', name: 'Explorations', icon: 'shapes', unit: 'round' },
  { side: 'design-system', name: 'Design System', icon: 'palette' },
  { side: 'wireframes', name: 'Wireframes', icon: 'panels-top-left', unit: 'screen' },
  { side: 'components', name: 'Components', icon: 'component', unit: 'part' },
  { side: 'hifi', name: 'High fidelity', icon: 'monitor-smartphone', unit: 'screen' },
  { side: 'review', name: 'Review', icon: 'circle-check' }, // there once a release is
];
/** a feature's way, from what there is today to the app */
export const STEPS = ['Today', 'Wireframe', 'Design', 'Approved', 'In the app'];
/** a gray screen or part in a feature's folder, beside its themed one: screen-wf-home.html, parts/wf-select-bar.html */
export const isGray = (/** @type {string} */ path) => path.startsWith('components/wf/') || /^(screen-)?wf-/.test(posix.basename(path));
export const isFeature = (/** @type {string} */ section) => section.startsWith('feature-');
/** where a part is shown with its states: the page and the folder it is about */
export const PART_PAGES = [
  { page: 'components/index.html', folder: 'components/hifi' },
  { page: 'wireframes/round-kit.html', folder: 'components/wf' },
];

/** the sections whose screens are on pages of their own, round-<name>.html: a part of the product each */
export const SCREEN_PAGES = ['wireframes', 'hifi'];
export const SCREENS_ON_A_PAGE = 24; // the most a package has: more is no longer one thing to look at
export const isScreenPage = (/** @type {string} */ path) => /^(wireframes|hifi)\/round-(?!kit\.html$)[^/]*(?<!-flow)\.html$/.test(path);
/** the same screens on the canvas */
export const flowPage = (/** @type {string} */ path) => path.replace(/\.html$/, '-flow.html');

const esc = (/** @type {string} */ s) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');
/** an element for the tree @returns {any} */
const h = (/** @type {string} */ tag, /** @type {Record<string, string | undefined>} */ attrs = {}, /** @type {any[]} */ ...content) => ({
  tag,
  attrs: Object.fromEntries(Object.entries(attrs).filter(([, v]) => v !== undefined)),
  content: content.flat().filter((c) => c !== null && c !== undefined && c !== false),
});
const has = (/** @type {any} */ n, /** @type {string} */ name) => (n.attrs?.class ?? '').split(/\s+/).includes(name);
const count = (/** @type {number} */ n, /** @type {string} */ what) => `${n} ${what}${n === 1 ? '' : 's'}`;
const uncommented = (/** @type {string} */ html) => html.replace(/<!--[\s\S]*?-->/g, '');
const SHARED = new Set(['id', 'for', 'name', 'href', 'popovertarget', 'commandfor', 'aria-labelledby', 'aria-describedby', 'aria-controls']);
const LISTED = 40; // screens named under a part: past that the list is not read

/** @param {string} root the lab */
export function pieces(root) {
  const src = join(root, 'src');
  /** @type {Map<string, any>} */
  const known = new Map();
  /** @template T @param {string} what @param {() => T} find @returns {T} */
  const once = (what, find) => {
    if (!known.has(what)) known.set(what, find());
    return known.get(what);
  };
  const names = (/** @type {string} */ path) =>
    once(`in ${path}`, () => (statSync(join(src, path), { throwIfNoEntry: false })?.isDirectory() ? readdirSync(join(src, path)).sort() : []));
  const read = (/** @type {string} */ path) => once(`text ${path}`, () => (existsSync(join(src, path)) ? readFileSync(join(src, path), 'utf8') : ''));
  const screens = (/** @type {string} */ section) => names(section).filter((/** @type {string} */ f) => /^screen-.*\.html$/.test(f));
  const parts = (/** @type {string} */ folder) => names(folder).filter((/** @type {string} */ f) => f.endsWith('.html'));
  const inTag = (/** @type {string} */ path, /** @type {string} */ tag) =>
    (uncommented(read(path)).match(new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)</${tag}>`, 'i'))?.[1] ?? '').replace(/<[^>]+>/g, '').trim();

  /** the sidebar @returns {Group[]} */
  const nav = () => {
    const sections = names('.').filter((/** @type {string} */ d) => !d.startsWith('_') && names(d).includes('index.html'));
    const counts = /** @type {Record<string, () => number>} */ ({
      explorations: () => names('explorations').filter((/** @type {string} */ f) => /^round-\d+\.html$/.test(f)).length,
      wireframes: () => screens('wireframes').length,
      components: () => parts('components/hifi').length,
      hifi: () => screens('hifi').length,
    });
    const released = once('releases', () => {
      const dir = join(root, 'releases');
      return existsSync(dir) && readdirSync(dir).some((d) => existsSync(join(dir, d, 'release.json')));
    });
    const standard = STANDARD.filter(({ side }) => sections.includes(side) && (side !== 'review' || released)).map((page) => ({
      ...page,
      count: counts[page.side]?.() ?? 0,
    }));
    const features = sections.filter(isFeature).map((/** @type {string} */ side) => ({
      side,
      name: inTag(`${side}/index.html`, 'h1') || side,
      waits: /<[^>]*\sdata-lab-waits\b/.test(uncommented(read(`${side}/index.html`))),
    }));
    const launch = LAUNCH.filter(({ side }) => sections.includes(side)).map((page) => ({ ...page, count: page.unit ? screens(page.side).length : 0 }));
    const placed = new Set([...STANDARD, ...features, ...launch].map((p) => p.side));
    const others = sections
      .filter((/** @type {string} */ side) => !placed.has(side))
      .map((/** @type {string} */ side) => ({ side, name: inTag(`${side}/index.html`, 'h1') || side, icon: 'file' }));
    return [
      { label: '', items: standard },
      { label: 'In the works', items: features },
      { label: 'Brand and launch', items: launch },
      { label: 'Other pages', items: others },
    ].filter((g) => g.items.length);
  };

  /** what is known of a part @returns {Part | null} */
  const part = (/** @type {string} */ path) => {
    const text = read(path);
    if (!text) return null;
    const row = once('uses', () => uses(src)).rows.find((r) => r.part === path);
    return {
      screens: [...new Set((row?.screens ?? []).map((u) => u.file))].map((file) => ({ file, title: inTag(file, 'title') || file })),
      parts: new Set((row?.parts ?? []).map((u) => u.file)).size,
      themed: !isGray(path),
      mirrors: text.match(/<!--[\s\S]*?\bmirrors:\s*([^\n]+?)\s*(?:-->|\n)[\s\S]*$/)?.[1] ?? '',
    };
  };

  /** a feature's own screens and parts, from its folder */
  const feature = (/** @type {string} */ section) => {
    const plain = (/** @type {string[]} */ files) => new Set(files.map((f) => f.replace(/^(screen-)?wf-/, '$1'))); // gray and themed: one screen
    const own = [...plain(screens(section))];
    const there = new Set([...screens('wireframes'), ...screens('hifi')]);
    const changed = own.filter((/** @type {string} */ f) => there.has(f)).length;
    return { changed, added: own.length - changed, parts: plain(parts(`${section}/parts`)).size };
  };

  /** what theme.css has: its colours in the groups its comments make, its faces, its modes */
  const theme = () => {
    /** @type {{ about: string, colors: { name: string, job: string }[] }[]} */
    const groups = [{ about: '', colors: [] }];
    const faces = new Set();
    let modes = 1;
    let last = /** @type {{ name: string, job: string } | null} */ (null);
    const css = read('theme.css');
    if (!css) return { groups, faces: 0, modes };
    const sheet = postcss.parse(css);
    sheet.walkDecls('--theme-modes', (d) => void (modes = d.value.trim().split(/\s+/).length));
    sheet.walkAtRules('theme', (block) =>
      block.each((n) => {
        if (n.type === 'comment') {
          const beside = last && !/\n/.test(n.raws.before ?? '');
          if (beside && last) last.job = n.text;
          else groups.push({ about: n.text.split(/\s*—\s*/)[0].replace(/\s+/g, ' '), colors: [] });
          last = null;
          return;
        }
        last = null;
        if (n.type !== 'decl') return;
        if (/^--font-(?!.*--)/.test(n.prop)) faces.add(n.value.replace(/\s+/g, ' '));
        const name = n.prop.match(/^--color-(.+)$/)?.[1];
        if (name) groups[groups.length - 1].colors.push((last = { name, job: '' }));
      }),
    );
    return { groups: groups.filter((g) => g.colors.length), faces: faces.size, modes };
  };

  /** a device's name @returns {string} */
  const deviceName = (/** @type {string} */ device) => {
    const [kind, size] = device.split('-');
    const name = { phone: 'Phone', tablet: 'Tablet', desktop: 'Desktop' }[kind];
    return !name ? 'Own size' : size ? `${size[0].toUpperCase()}${size.slice(1)} ${name.toLowerCase()}` : name;
  };

  /** the answer to what a page asked: 'nav', 'theme', 'devices', 'project', 'part:…', 'flow:…', 'mail:…', or 'feature:…' */
  const answer = (/** @type {string} */ asked) =>
    once(asked, () => {
      const [, kind, of] = /** @type {RegExpMatchArray} */ (asked.match(/^(\w+):?(.*)$/s));
      const answers = {
        nav,
        theme,
        devices: () => projectDevices(src),
        project: () => projectName(src),
        part: () => part(of),
        flow: () => existsSync(join(src, flowPage(of))),
        mail: () => mailOf(read(of)),
        feature: () => feature(of),
      };
      return answers[/** @type {keyof typeof answers} */ (kind)]();
    });

  // ---- the elements

  const link = (/** @type {Item} */ { side, name, icon, count: n, unit, waits }) =>
    h(
      'a',
      { 'data-side': side, href: `../${side}/index.html`, ...(icon && { 'data-std': '' }), title: n && unit ? count(n, unit) : undefined },
      icon && h('i', { 'data-lucide': icon }),
      h('span', {}, esc(name)),
      !!n && h('small', {}, String(n)),
      waits && h('b', { class: 'lab-nav-waits', role: 'img', 'aria-label': 'Waits for your look', title: 'Waits for your look' }),
    );
  const navContent = () =>
    /** @type {Group[]} */ (answer('nav')).flatMap(({ label, items }, i) =>
      label
        ? h(
            'div',
            { class: 'lab-nav-group', role: 'group', 'aria-labelledby': `lab-nav-${i}` },
            h('p', { class: 'lab-nav-label', id: `lab-nav-${i}` }, label),
            items.map(link),
          )
        : items.map(link),
    );

  const stepList = (/** @type {string} */ at, /** @type {boolean} */ waits) => {
    const now = STEPS.indexOf(at);
    const approved = at === 'Approved'; // a moment, not work: it is done as soon as it is said
    return STEPS.map((step, i) => {
      const done = i < now || (approved && i === now);
      const says = done ? 'Done' : i === now ? (waits ? 'Waits for your look' : 'In progress') : i === now + 1 ? 'Next' : 'Later';
      return h(
        'li',
        { 'data-step': done ? 'done' : i === now ? 'now' : undefined, 'aria-current': i === now ? 'step' : undefined },
        step,
        h('small', {}, says),
      );
    });
  };

  const viewSwitch = (/** @type {string} */ page, /** @type {string} */ path) =>
    h(
      'nav',
      { class: 'lab-seg lab-views', 'aria-label': 'View' },
      [
        { to: page, name: 'Screens', icon: 'layout-grid' },
        { to: flowPage(page), name: 'Flow', icon: 'workflow' },
      ].map(({ to, name, icon }) =>
        h('a', { href: posix.basename(to), 'aria-current': to === path ? 'page' : undefined }, h('i', { 'data-lucide': icon }), name),
      ),
    );

  /** one of the devices the screens are drawn for: device/device.js, screen/viewer.js */
  const deviceSwitch = (/** @type {string[]} */ devices) =>
    h(
      'div',
      { class: 'lab-seg lab-views', role: 'group', 'aria-label': 'Device', 'data-lab-toggle': 'device' },
      [
        ...devices.map((device) => ({
          mode: device,
          name: deviceName(device),
          icon: { phone: 'smartphone', tablet: 'tablet' }[device.split('-')[0]] ?? 'monitor',
        })),
        { mode: 'both', name: devices.length > 2 ? 'All' : 'Both', icon: 'monitor-smartphone' },
      ].map(({ mode, name, icon }) => h('button', { type: 'button', 'data-mode': mode, title: name }, h('i', { 'data-lucide': icon }), h('span', {}, name))),
    );

  /** without the notes under the screens: a flow shows how screens connect, and zoomed out their text would overlap */
  const noNotes = (/** @type {any} */ n) =>
    Array.isArray(n) ? n.filter((c) => !has(c ?? {}, 'kt-note')).map(noNotes) : n?.content ? { ...n, content: noNotes(n.content) } : n;

  /** a figure once more for each other device it is drawn for: hidden, and not loaded, until Both is chosen */
  const twinsOf = (/** @type {any} */ figure) =>
    figure.attrs['data-lab-devices']
      .split(' ')
      .slice(1)
      .map((/** @type {string} */ device) => {
        const attrs = Object.fromEntries(Object.entries(figure.attrs).filter(([name]) => !['id', 'data-lab-devices', 'data-lab-device'].includes(name)));
        const lazy = (/** @type {any} */ n) =>
          !n?.tag ? n : { ...n, attrs: { ...n.attrs, ...(n.tag === 'iframe' && { loading: 'lazy' }) }, content: n.content?.map(lazy) };
        return { ...figure, attrs: { ...attrs, 'data-lab-twin': device }, content: noNotes(figure.content).map(lazy) };
      });
  /** beside each other, one step of the flow: the same on a page and on the canvas */
  const pairs = (/** @type {any[]} */ nodes) => {
    const paired = (/** @type {any} */ n) => n?.tag === 'figure' && has(n, 'lab-screen') && 'data-lab-devices' in (n.attrs ?? {});
    const walk = (/** @type {any[]} */ list) => {
      for (const [i, n] of list.entries()) {
        if (!n || typeof n !== 'object') continue;
        if (paired(n)) list[i] = h('div', { class: 'lab-pair' }, n, twinsOf(n));
        else walk(n.content ?? []);
      }
    };
    walk(nodes);
  };

  /** a copy to look at only: no link, and no name two elements would share */
  const picture = (/** @type {any} */ n) => {
    if (n === null || typeof n !== 'object') return n;
    const attrs = Object.fromEntries(Object.entries(n.attrs ?? {}).filter(([name]) => !SHARED.has(name)));
    return { ...n, tag: n.tag === 'a' ? 'span' : n.tag, attrs, content: n.content?.map(picture) };
  };

  /** a part drawn on a ground of a set height, a dialog over its page: the whole of it in the picture. --kt-zoom on the ground says it by hand */
  const smaller = (/** @type {any} */ ground) => {
    const set = ground?.attrs?.style?.match(/--kt-zoom:[^;]+/)?.[0];
    if (set) return set;
    const heights = [...elements(ground?.content ?? [])].map(({ node }) => Number(node.attrs?.style?.match(/(?:^|;)\s*height:\s*(\d+)px/)?.[1] ?? 0));
    const tall = Math.max(0, ...heights) + 48; // its padding
    return tall > 232 ? `--kt-zoom: ${(116 / tall).toFixed(2)}` : undefined;
  };

  /** the line under a part's rule */
  const partLine = (/** @type {string} */ path, /** @type {Part} */ { screens: used, parts: within, themed, mirrors }) => {
    const name = posix.basename(path, '.html');
    const id = `used-${name}`;
    return h(
      'div',
      { class: 'kt-line' },
      h('span', {}, 'File ', h('code', {}, esc(path))),
      used.length
        ? h(
            'span',
            {},
            h('button', { type: 'button', class: 'kt-used', popovertarget: id, style: `anchor-name: --${id}` }, `Used on ${count(used.length, 'screen')}`),
            h(
              'span',
              { id, popover: '', class: 'lab-menu lab-pages kt-uses', style: `position-anchor: --${id}` },
              used.slice(0, LISTED).map(({ file, title }) => h('a', { href: `../${encodeURI(file)}` }, title)),
              used.length > LISTED && h('span', {}, `and ${used.length - LISTED} more: yarn uses ${name}`),
            ),
          )
        : h('span', {}, within ? `Used in ${count(within, 'other part')}` : 'Not used on a screen yet'),
      themed && h('span', {}, 'In the app: ', mirrors ? h('code', {}, esc(mirrors)) : 'not yet'),
    );
  };

  /** the screens in it: the address and the name of each, and the device or devices the build gave it (screens.mjs) */
  const framesIn = (/** @type {any[]} */ all) =>
    all
      .filter((n) => n.tag === 'figure' && has(n, 'lab-screen'))
      .map((n) => {
        const inside = [...elements(n.content)].map((e) => e.node);
        const devices = String(n.attrs['data-lab-devices'] ?? n.attrs['data-lab-device'] ?? 'phone').split(' ');
        return {
          src: String(inside.find((c) => c.tag === 'iframe')?.attrs?.src ?? ''),
          name: textOf(inside.find((c) => c.tag === 'a')?.content ?? []),
          devices,
        };
      });

  /** a mail as a line of an inbox; what does not fit is cut by the style, as an inbox does it */
  const mailLine = (/** @type {Record<string, string>} */ { sender = '', subject = '', preview = '', time = '' }) =>
    h(
      'li',
      {},
      h('i', { 'aria-hidden': 'true' }, esc(sender.slice(0, 1))),
      h('b', {}, esc(sender)),
      h('time', {}, esc(time)),
      h('span', {}, esc(subject)),
      h('small', {}, esc(preview)),
    );

  /** a text of a store listing, and how much of its limit it takes */
  const storeText = (/** @type {ReturnType<typeof storeTexts>['stores'][0]['texts'][0]} */ { name, content, used, limit, bytes }) =>
    h(
      'div',
      { 'data-lab-over': used > limit ? '' : undefined },
      h('dt', {}, name),
      h('dd', { class: content ? undefined : 'kt-none' }, content ?? 'Not written yet'),
      h('dd', { class: 'kt-limit' }, `${used} of ${limit}${bytes ? ' bytes' : ''}`),
    );

  /** a picture of a listing in place of its content: drawn at the size a person sees, shown smaller, exported at the size of the store */
  const storePicture = (/** @type {any} */ n, /** @type {(typeof PICTURES)[keyof typeof PICTURES]} */ { name, w, h: tall, scale }) => {
    n.attrs.class = 'kt-shot';
    const box = { class: 'lab-artboard', style: `--w: ${w}px; --h: ${tall}px`, 'data-export': n.attrs.id, 'data-export-as': `store@${scale}` };
    n.content = [
      h('div', { style: `zoom: ${Math.min(560 / tall, 640 / w).toFixed(3)}` }, h('div', box, n.content)),
      h('figcaption', {}, h('b', {}, `${n.attrs.id}.png`), ` ${name}, ${w * scale} × ${tall * scale}`),
    ];
  };

  /** a logo as its file has it: as wide as the drawing asks for, in whole pixels; shown smaller where the tile has no room (kit/logo.html). Returns what is wrong */
  const logoFile = (/** @type {any} */ n) => {
    const drawing = [...elements(n.content)].find((e) => e.node.tag === 'svg')?.node;
    const [, , w, tall] = String(drawing?.attrs?.viewBox)
      .split(/[\s,]+/)
      .map(Number);
    if (!(w > 0 && tall > 0)) return `the drawing of "${n.attrs['data-export']}" has no <svg viewBox="0 0 width height">`;
    const height = Number(n.attrs['data-lab-logo']);
    const width = Math.max(1, Math.round((height * w) / tall));
    n.content = [
      h('div', { 'data-export': n.attrs['data-export'], 'data-export-as': n.attrs['data-export-as'], style: `--w: ${width}px; --h: ${height}px` }, n.content),
    ];
    n.attrs = { style: `zoom: ${Math.min(1, 228 / width).toFixed(3)}` };
    return undefined;
  };

  /** the files `yarn export` writes for an element: their names, and their size where it is known here */
  const filesOf = (/** @type {any} */ n) => {
    const name = n.attrs['data-export'];
    const { svg, ico, pictures, size } = planOf(name, n.attrs['data-export-as'] || (n.tag === 'svg' ? 'svg' : 'png'));
    const [w, tall] = size ?? ['w', 'h'].map((side) => Number(n.attrs.style?.match(new RegExp(`--${side}:\\s*(\\d+)px`))?.[1] ?? 0));
    return [
      ...(svg ? [{ file: `${name}.svg`, px: '' }] : []),
      ...(ico ? [{ file: 'favicon.ico', px: '16, 32, 48' }] : []),
      ...pictures.map(({ file, px, scale = 1 }) => ({ file, px: px ? `${px} × ${px}` : w && tall ? `${w * scale} × ${tall * scale}` : '' })),
    ];
  };

  /**
   * The rows of a page of screens as groups of a canvas.
   * @param {any[]} nodes that page, expanded
   */
  const flow = (nodes) =>
    h(
      'div',
      { class: 'lab-row' },
      [...elements(nodes)]
        .map((e) => e.node)
        .filter((n) => has(n, 'rd-dir'))
        .map((n) => {
          const inside = [...elements(n.content)].map((e) => e.node);
          const title = inside.find((c) => c.tag === 'h2')?.content;
          const mode = n.attrs['data-lab-mode'];
          const rows = inside.filter((c) => has(c, 'lab-row'));
          return h(
            'section',
            { class: 'lab-group', id: n.attrs.id, 'data-lab-mode': mode },
            h('h2', { class: 'lab-group-title' }, title),
            rows.map((row) => h('div', { class: 'lab-row' }, noNotes(row.content))),
          );
        }),
    );

  /**
   * Fills the page's own marks, in place.
   * @param {any[]} nodes the page, expanded
   * @param {string} path the page, from src/
   * @returns {{ asked: Set<string>, problems: string[] }} what it was told about, and what is wrong with its marks
   */
  const fill = (nodes, path) => {
    const section = path.split('/')[0];
    /** @type {Set<string>} */
    const asked = new Set();
    /** @type {string[]} */
    const problems = [];
    const ask = (/** @type {string} */ what) => {
      asked.add(what);
      return answer(what);
    };
    const all = [...elements(nodes)].map(({ node }) => node);
    const marked = (/** @type {string} */ mark) => all.filter((n) => mark in (n.attrs ?? {}));

    for (const n of marked('data-lab-name')) {
      const name = /** @type {string} */ (ask('project'));
      if (!name) continue;
      n.content = [h('span', {}, esc(name)), h('small', {}, n.content)];
      // several labs are open at a time: a browser's tab shows how a title starts
      for (const title of all.filter((e) => e.tag === 'title'))
        title.content = [
          `${esc(name)} · ${(title.content ?? [])
            .join('')
            .trim()
            .replace(/ — Design Lab$/, '')}`,
        ];
    }

    for (const n of marked('data-lab-nav')) {
      ask('nav');
      n.content = navContent();
    }

    /** @type {any[]} */
    const cards = [];
    for (const n of marked('data-lab-part')) {
      const file = n.attrs['data-lab-part'];
      const known = /** @type {Part | null} */ (ask(`part:${file}`));
      if (!known) {
        problems.push(`data-lab-part="${file}": no such file in src/`);
        continue;
      }
      if (known.themed) n.attrs['data-lab-themed'] = '';
      const inside = [...elements(n.content)].map((e) => e.node);
      const states = inside.filter((c) => has(c, 'kt-spec')).length;
      const head = inside.find((c) => has(c, 'rd-head'));
      head?.content?.push(h('span', { class: 'rd-tag' }, count(states, 'state')));
      const after = n.content.findIndex((/** @type {any} */ c) => has(c ?? {}, 'kt-rule') || c === head);
      const rule = n.content.findIndex((/** @type {any} */ c) => has(c ?? {}, 'kt-rule'));
      n.content.splice((rule >= 0 ? rule : after) + 1, 0, partLine(file, known));
      const ground = inside.find((c) => has(c, 'kt-ground'));
      const title = inside.find((c) => /^h[1-4]$/.test(c.tag));
      cards.push(
        h(
          'li',
          { 'data-lab-themed': known.themed ? '' : undefined },
          h('div', { class: 'kt-pic', inert: '', 'aria-hidden': 'true' }, h('div', { style: smaller(ground) }, (ground?.content ?? []).map(picture))),
          h(
            'p',
            {},
            h('a', { href: `#${n.attrs.id ?? ''}` }, esc(textOf(title?.content ?? []))),
            h('small', { title: count(states, 'state') }, String(states)),
          ),
        ),
      );
    }
    for (const n of marked('data-lab-parts')) n.content = cards;

    for (const n of marked('data-lab-steps')) {
      const at = n.attrs['data-lab-steps'];
      if (!STEPS.includes(at)) problems.push(`data-lab-steps="${at}" is no step: there is ${STEPS.join(', ')}`);
      n.content = stepList(at, 'data-lab-waits' in n.attrs);
    }
    // Screens | Flow, beside the menu of packages: the same place on both pages
    const [menu] = marked('data-lab-pages');
    const page = path.replace(/-flow\.html$/, '.html');
    if (menu && isScreenPage(page) && (page !== path || (framesIn(all).length > 0 && ask(`flow:${path}`)))) {
      const beside = all.find((n) => n.content?.includes(menu)).content;
      beside.splice(beside.indexOf(menu) + 1, 0, viewSwitch(page, path));
    }

    // Phone | Desktop after it, and in the bar of a screen opened on its own
    const several = [...new Set(marked('data-lab-devices').flatMap((n) => n.attrs['data-lab-devices'].split(' ')))];
    if (several.length > 1) {
      const [bar] = marked('data-lab-bar');
      const header = all.find((n) => n.tag === 'header' && has(n, 'lab-header'));
      const place = bar ?? [...elements(header?.content ?? [])].map((e) => e.node).find((n) => n.tag === 'div');
      place?.content?.push(deviceSwitch(several));
    }

    // the pages for launch
    const launch = LAUNCH.find((p) => p.side === section && path === `${p.side}/index.html`);
    /** @type {Record<string, any>} */
    let made = {}; // what the first card says of them
    if (launch) {
      const frames = new Set(framesIn(all).map((f) => f.src));
      const { stores } = storeTexts(nodes);
      for (const { node, texts } of stores) node.content = texts.map(storeText);
      const texts = stores.flatMap((s) => s.texts);
      const pictures = marked('data-lab-picture');
      for (const n of pictures) {
        const kind = n.attrs['data-lab-picture'];
        if (!Object.hasOwn(PICTURES, kind)) problems.push(`data-lab-picture="${kind}" is none: there is ${Object.keys(PICTURES).join(', ')}`);
        else if (!n.attrs.id) problems.push(`data-lab-picture="${kind}" has no id: it is the name of its file`);
        else storePicture(n, PICTURES[/** @type {keyof typeof PICTURES} */ (kind)]);
      }
      const mails = [...frames].map((src) => /** @type {Record<string, string> | null} */ (ask(`mail:${posix.join(section, src)}`))).filter((m) => m !== null);
      for (const n of marked('data-lab-inbox'))
        n.content = mails.length ? ['phone', 'desktop'].map((on) => h('ol', { class: 'kt-inbox', 'data-on': on }, mails.map(mailLine))) : [];
      problems.push(...marked('data-lab-logo').flatMap((n) => logoFile(n) ?? []));
      /** @type {{ name: string, files: { file: string, px: string }[] }[]} */
      let written = [];
      try {
        written = [...elements(nodes)].flatMap(({ node: n }) => (n.attrs?.['data-export'] ? [{ name: n.attrs['data-export'], files: filesOf(n) }] : []));
      } catch (e) {
        problems.push(/** @type {Error} */ (e).message);
      }
      for (const n of marked('data-lab-files'))
        n.content = written.flatMap(({ name, files }) => [
          h('h3', { class: 'kt-sub' }, esc(name)),
          h(
            'ul',
            { class: 'kt-files' },
            files.map(({ file, px }) => h('li', {}, h('code', {}, esc(file)), px && ` ${px}`)),
          ),
        ]);
      const over = texts.filter((t) => t.used > t.limit).length;
      const drew = { [launch.unit === 'email' ? 'Emails' : launch.unit === 'page' ? 'Pages' : 'Screens']: frames.size };
      made = {
        ...(texts.length && { Texts: `${texts.filter((t) => t.used).length} of ${texts.length}`, ...(over && { 'Over the limit': over }) }),
        ...(section === 'store' && { Pictures: pictures.length }),
        ...(section === 'brand' && { Files: written.flatMap((w) => w.files).length }),
        ...((launch.unit || frames.size) && drew),
      };

      // nothing yet: what to ask for, and no empty sections
      const started = section === 'brand' ? !marked('data-lab-stand-in').length : frames.size || pictures.length || texts.some((t) => t.used);
      const empty = (/** @type {any} */ n) =>
        ['data-lab-inbox', 'data-lab-files'].some((mark) => mark in (n.attrs ?? {})) || has(n, 'kt-shots') || has(n, 'lab-row')
          ? !n.content?.some((/** @type {any} */ c) => c?.tag)
          : false;
      for (const { node: n, ancestors } of [...elements(nodes)]) {
        const goes = has(n, 'lab-sheet-section') ? [...elements(n.content)].some((e) => empty(e.node)) : started && 'data-lab-empty' in (n.attrs ?? {});
        if (goes) ancestors.at(-1)?.content.splice(ancestors.at(-1).content.indexOf(n), 1);
      }
    }

    const facts = marked('data-lab-facts');
    const states = marked('data-lab-state');
    const drawn = states.length ? { 'States drawn': `${states.filter((s) => s.attrs['data-lab-state'] === 'drawn').length} of ${states.length}` } : {};
    /** @type {Record<string, any>} */
    let said = {};
    if (facts.length && isFeature(section)) {
      const { changed, added, parts: made } = /** @type {ReturnType<typeof feature>} */ (ask(`feature:${section}`));
      said = { 'Screens changed': changed, 'New screens': added, ...drawn, ...(made && { 'New parts': made }) };
    } else if (facts.length && isScreenPage(path)) {
      const shown = framesIn(all);
      const devices = new Set(shown.flatMap((s) => s.devices).map(deviceName));
      said = { Screens: new Set(shown.map((s) => s.src)).size, ...drawn };
      if (shown[0])
        Object.assign(said, { 'Starts at': h('a', { href: shown[0].src }, shown[0].name), [devices.size > 1 ? 'Devices' : 'Device']: [...devices].join(', ') });
    } else if (facts.length && launch) {
      const devices = new Set(
        framesIn(all)
          .flatMap((s) => s.devices)
          .map(deviceName),
      );
      said = { ...made, ...drawn, ...(devices.size && { [devices.size > 1 ? 'Devices' : 'Device']: [...devices].join(', ') }) };
    } else if (facts.length && section === 'design-system') {
      const { groups, faces, modes } = /** @type {ReturnType<typeof theme>} */ (ask('theme'));
      said = { Colours: groups.flatMap((g) => g.colors).length, Typefaces: faces, 'Theme modes': modes };
    }
    for (const n of facts)
      n.content = [
        ...(n.content ?? []),
        ...Object.entries(said).map(([name, value]) => h('div', {}, h('dt', {}, name), h('dd', {}, typeof value === 'number' ? String(value) : value))),
      ];
    if (facts.length)
      for (const n of all.filter((e) => has(e, 'rd-dir'))) {
        const inside = [...elements(n.content)].map((e) => e.node);
        const head = inside.find((c) => has(c, 'rd-head'));
        head?.content?.push(h('span', { class: 'rd-tag' }, count(framesIn(inside).length, launch?.unit ?? 'screen')));
      }

    for (const n of marked('data-lab-colors'))
      n.content = /** @type {ReturnType<typeof theme>} */ (ask('theme')).groups.flatMap(({ about, colors }, _, groups) => [
        about && h('h3', { class: 'kt-sub' }, esc(about[0].toUpperCase() + about.slice(1))),
        h(
          'ul',
          { class: 'kt-colors' },
          colors.map(({ name, job }) => {
            // on-primary is seen as it is used: letters on primary
            const ground = groups.flatMap((g) => g.colors).find((c) => name === `on-${c.name}`)?.name;
            const style = ground ? `background-color: var(--color-${ground}); color: var(--color-${name})` : `background-color: var(--color-${name})`;
            return h(
              'li',
              { 'data-lab-color': name },
              h('span', { class: 'kt-fill', style }, ground && h('span', { class: 'kt-words', 'aria-hidden': 'true' }, 'Aa')),
              h('b', {}, esc(name)),
              h('code', { 'data-lab-value': `--color-${name}` }),
              job && h('p', {}, esc(job)),
            );
          }),
        ),
      ]);
    if (several.length > 1) pairs(nodes); // last: everything above counts each screen once
    return { asked, problems };
  };

  return {
    fill,
    flow,
    /** the devices of the project, for a page that shows its screens */
    devices(/** @type {Set<string>} */ asked) {
      asked.add('devices');
      return /** @type {string[]} */ (answer('devices'));
    },
    /** the answers a page was given, as text to compare */
    told: (/** @type {Set<string>} */ asked) => JSON.stringify([...asked].map(answer)),
    forget: () => known.clear(),
  };
}
