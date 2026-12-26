// What a page can only know at build time.
// A section page: the device of each screen it shows. A screen names its device once,
// <html data-lab-device="desktop">; its figure needs the same name to get the right size before the screen has loaded,
// and on file:// the page can never look into it. So the name (with the sizes of a "free" one) is copied to the figure
// here, unless the figure, or something around it, names a device itself.
// A screen with a script of its own (<script data-lab-script>): the full-screen viewer shows a screen in a frame of itself,
// so its script would run in the page and again in the frame. The lab's own line comes last in <body>, too late to stop it:
// each such script is held in a <template> and started by src/_lab/screen/script.js, which goes first in <head> here.
// Tests: test/screens.test.mjs.
import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { decode, unescapeHtml } from './refs.mjs';

const NAME = 'data-lab-device';
const has = (node, name) => (node.attrs?.class ?? '').split(/\s+/).includes(name);
function find(nodes, wanted) {
  for (const n of Array.isArray(nodes) ? nodes : []) {
    if (!n || typeof n !== 'object') continue;
    const found = wanted(n) ? n : find(n.content, wanted);
    if (found) return found;
  }
  return null;
}

/** the device a screen's file names on its <html>: the attributes its figure takes over */
export function deviceOf(html) {
  const tag = html.replace(/<!--[\s\S]*?-->/g, '').match(/<html\b[^>]*>/i)?.[0] ?? '';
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
 * Gives each figure of a section page the device its screen names.
 * @param {any[]} tree the page, expanded; changed in place
 * @param {string} src
 * @returns {Map<string, string>} the screens read → what each says about its device
 */
export function figureDevices(tree, src) {
  const seen = new Map();
  const section = find(tree, (n) => n.tag === 'body')?.attrs?.['data-section'];
  if (!section) return seen;
  const walk = (nodes) => {
    for (const n of Array.isArray(nodes) ? nodes : []) {
      if (!n || typeof n !== 'object' || n.attrs?.[NAME]) continue; // it names one, for everything in it
      if (n.tag !== 'figure' || !has(n, 'lab-screen')) {
        walk(n.content);
        continue;
      }
      // <body data-section="…"> says which folder a frame's src starts from
      const from = find(n.content, (c) => c.tag === 'iframe')?.attrs?.src;
      const file = from && join(src, section, decode(unescapeHtml(from).trim().split(/[?#]/)[0]));
      if (!file || !statSync(file, { throwIfNoEntry: false })?.isFile()) continue; // the build fails on a missing page itself
      const says = /** @type {Record<string, string>} */ (deviceOf(readFileSync(file, 'utf8')) ?? {});
      seen.set(file, JSON.stringify(says)); // `yarn dev`: the page is built again when this changes
      const { style, ...device } = says;
      Object.assign(n.attrs, device, style && { style: [n.attrs.style, style].filter(Boolean).join('; ') });
    }
  };
  walk(tree);
  return seen;
}
