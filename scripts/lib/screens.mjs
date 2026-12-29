// What a page can only know at build time.
// A section page: the device of each screen it shows. A screen names its device once,
// <html data-lab-device="desktop">; its figure needs the same name to get the right size before the screen has loaded,
// and on file:// the page can never look into it. So the name (with the sizes of a "free" one) is copied to the figure
// here, unless the figure, or something around it, names a device itself.
// Most screens name none: they are drawn for the devices of the project, `:root { --devices: phone desktop; }` in
// theme.css. Of several, the page shows one at a time: data-lab-devices="phone desktop" on the figure (and on the screen's
// own <html>) are those the switch in the header goes through (src/_lab/device/device.js). A screen can also name its
// own few that way. Explorations have looks of their own: a screen there that says nothing is a phone's.
// A screen with a script of its own (<script data-lab-script>): the full-screen viewer shows a screen in a frame of itself,
// so its script would run in the page and again in the frame. The lab's own line comes last in <body>, too late to stop it:
// each such script is held in a <template> and started by src/_lab/screen/script.js, which goes first in <head> here.
// Tests: test/screens.test.mjs.
import { readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { decode, unescapeHtml } from './refs.mjs';

const NAME = 'data-lab-device';
const SEVERAL = 'data-lab-devices';
const dirOf = (/** @type {string} */ file, /** @type {string} */ src) => relative(src, file).split(sep)[0];
const has = (node, name) => (node.attrs?.class ?? '').split(/\s+/).includes(name);
function find(nodes, wanted) {
  for (const n of Array.isArray(nodes) ? nodes : []) {
    if (!n || typeof n !== 'object') continue;
    const found = wanted(n) ? n : find(n.content, wanted);
    if (found) return found;
  }
  return null;
}

const words = (/** @type {string} */ s) => s.trim().split(/\s+/).filter(Boolean);
/** what theme.css says, without its comments */
const themeOf = (/** @type {string} */ src) => {
  const file = join(src, 'theme.css');
  return statSync(file, { throwIfNoEntry: false })?.isFile() ? readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '') : '';
};
/** the project's name: --project in theme.css, a CSS string. '' when it has none */
export const projectName = (/** @type {string} */ src) => (themeOf(src).match(/--project\s*:\s*"((?:\\.|[^"\\])*)"/)?.[1] ?? '').replace(/\\(.)/g, '$1').trim();
/** the devices a project is designed for, the main one first: --devices in theme.css; none said: the phone */
export function projectDevices(src) {
  const css = themeOf(src);
  return words([...css.matchAll(/--devices\s*:([^;}]*)/g)].at(-1)?.[1] ?? ''); // the last one holds, as in the browser
}
/** what an element says about a list of devices: nothing when it is the phone alone */
export const saysDevices = (/** @type {string[]} */ list) =>
  list.length > 1 ? { [NAME]: list[0], [SEVERAL]: list.join(' ') } : list[0] && list[0] !== 'phone' ? { [NAME]: list[0] } : undefined;
/** the devices of the project for a page of this section. A mail and a website are seen on both, whatever the product runs on */
export const devicesFor = (/** @type {string} */ section, /** @type {string[]} */ project) => {
  if (section === 'explorations') return [];
  return section === 'emails' || section === 'website' ? [...new Set([project[0] ?? 'phone', 'phone', 'desktop'])] : project;
};

/** the device, or the devices, a screen's file names on its <html>: the attributes its figure takes over */
export function deviceOf(html) {
  const tag = html.replace(/<!--[\s\S]*?-->/g, '').match(/<html\b[^>]*>/i)?.[0] ?? '';
  const several = tag.match(/\sdata-lab-devices\s*=\s*["']([^"']+)/i)?.[1];
  if (several) return saysDevices(words(several));
  const device = tag.match(/\sdata-lab-device\s*=\s*["']?([^"'\s>]+)/i)?.[1];
  const sizes = tag.match(/--lab-device-[wh]\s*:[^;"']+/g) ?? [];
  return device && { [NAME]: device, ...(sizes.length && { style: sizes.join('; ') }) };
}

/** changes every node `change` returns something for into that: a list of nodes */
function replace(nodes, change) {
  for (let i = 0; i < (Array.isArray(nodes) ? nodes.length : 0); i++) {
    if (!nodes[i] || typeof nodes[i] !== 'object') continue;
    const by = change(nodes[i]);
    if (by) nodes.splice(i, 1, ...by);
    else replace(Array.isArray(nodes[i]) ? nodes[i] : nodes[i].content, change);
    if (by) i += by.length - 1;
  }
}
export function holdScripts(tree) {
  const own = (n) => n.tag === 'script' && 'data-lab-script' in (n.attrs ?? {});
  const core = (n) => n.tag === 'script' && /_lab\/core\/lab\.js$/.test(n.attrs?.src ?? '');
  const head = find(tree, (n) => n.tag === 'head');
  const lab = find(tree, core);
  if (!head || !lab || !find(tree, own) || !find(tree, (n) => 'data-lab-bar' in (n.attrs ?? {}))) return;
  const start = { tag: 'script', content: ['Lab.run(document.currentScript)'] };
  replace(tree, (n) => (own(n) ? [{ tag: 'template', content: [n] }, start] : core(n) ? [] : null));
  head.content.unshift(lab, { tag: 'script', attrs: { src: lab.attrs.src.replace('core/lab.js', 'screen/script.js') } });
}

/**
 * A screen's own <html> says the devices of the project when it names none: the full-screen viewer and `yarn shot` read it.
 * @param {any[]} tree the page, expanded; changed in place @param {string[]} project
 */
export function screenDevices(tree, project) {
  const html = find(tree, (n) => n.tag === 'html');
  if (!html || !find(tree, (n) => 'data-lab-bar' in (n.attrs ?? {}))) return;
  const a = (html.attrs ??= {});
  if (a[SEVERAL]) Object.assign(a, saysDevices(words(a[SEVERAL])));
  else if (!a[NAME]) Object.assign(a, saysDevices(project));
}

/**
 * Gives each figure of a section page the device its screen names, or the project's.
 * @param {any[]} tree the page, expanded; changed in place
 * @param {string} src
 * @param {string[]} [project]
 * @returns {Map<string, string>} the screens read → what each says about its device
 */
export function figureDevices(tree, src, project = []) {
  const seen = new Map();
  const section = find(tree, (n) => n.tag === 'body')?.attrs?.['data-section'];
  if (!section) return seen;
  const walk = (nodes) => {
    for (const n of Array.isArray(nodes) ? nodes : []) {
      if (!n || typeof n !== 'object') continue;
      if (n.attrs?.[SEVERAL]) Object.assign(n.attrs, saysDevices(words(n.attrs[SEVERAL])));
      if (n.attrs?.[NAME]) continue; // it names one, for everything in it
      if (n.tag !== 'figure' || !has(n, 'lab-screen')) {
        walk(n.content);
        continue;
      }
      // <body data-section="…"> says which folder a frame's src starts from
      const from = find(n.content, (c) => c.tag === 'iframe')?.attrs?.src;
      const to = from && decode(unescapeHtml(from).trim().split(/[?#]/)[0]);
      const file = to && join(src, to.startsWith('/') ? '' : section, to);
      if (!file || !statSync(file, { throwIfNoEntry: false })?.isFile()) continue; // the build fails on a missing page itself
      const own = deviceOf(readFileSync(file, 'utf8'));
      seen.set(file, JSON.stringify(own || {})); // `yarn dev`: the page is built again when this changes
      const { style, ...device } = /** @type {Record<string, string>} */ (own ?? saysDevices(devicesFor(dirOf(file, src), project)) ?? {});
      Object.assign(n.attrs, device, style && { style: [n.attrs.style, style].filter(Boolean).join('; ') });
    }
  };
  walk(tree);
  return seen;
}
