// SYSTEM — what a release keeps about a screen, how a screen today is compared with it, and the status that follows.
// A status is never typed in: it follows from the records in releases/ (a release, and the answer to it).
//
// A screen's fingerprint has four parts, and it is the same screen when all four are equal:
//   markup   the BUILT page, parsed. Left out: comments, the lab's own bar, the order of attributes and classes,
//            white space, optional tags, the names of the files it loads, and the tags that load scripts and
//            stylesheets (a bundler decides how many there are; what they say is in the next three parts).
//   styles   the built CSS the page loads, as a set of (condition, selector, property, value). Only what can apply to
//            this page counts: a rule for a class, id or tag the page does not have is not part of it, nor is a
//            custom property nothing on the page reads. The order and grouping of rules do not count.
//   files    the contents of every image and other file the markup loads. A file a stylesheet loads counts in styles.
//   scripts  the design's own scripts, read from the SOURCE with the files they import. Built scripts differ with
//            every minifier and bundler, and a change of tools must not mark a screen.
// So a clean rebuild, a renamed bundle, a minifier setting or another build tool marks nothing, and an edit to a part,
// a rule that applies, an image or a script does. Two things do mark, and should: an upgrade that changes what a
// utility class does, and SVG minification switched on or off (it rewrites the drawings in the page).
// Tests: test/release-state.test.mjs, and on real builds test/release-library.test.mjs.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, posix, resolve, sep } from 'node:path';
import postcss from 'postcss';
import { parser } from 'posthtml-parser';
import { mapCss, mapSrcset } from './lib/refs.mjs';
import { unzip } from './lib/zip.mjs';
import { deviceOf } from './lib/screens.mjs';
import { decode, elements, expander, isElement, isMarkup, textOf } from './links.mjs';

export const sha = (/** @type {string | Buffer} */ data) => createHash('sha256').update(data).digest('hex');
const short = (/** @type {string | Buffer} */ data) => sha(data).slice(0, 16);
const read = (/** @type {string} */ file) => readFileSync(file, 'utf8');
const EXTERNAL = /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i;
const squash = (/** @type {string} */ s) => s.replace(/\s+/g, ' ').trim();
const classesOf = (/** @type {any} */ node) =>
  String(node.attrs?.class ?? '')
    .split(/\s+/)
    .filter(Boolean);

/** @typedef {{ markup: string, styles: string, scripts: string, files: string }} Fingerprint */
/** @typedef {{ label: string, to: string | null, name?: string }} Link */
/** @typedef {{ path: string, title: string, fingerprint: Fingerprint, text: string[], links: Link[], parts: string[], tokens: string[], device?: Record<string, string> }} Screen `device`: what its figure says of the device */

/** the device a page names on its <html>, as the attributes its figure takes over */

// ---------------------------------------------------------------------------------------------------------- styles

/** a CSS identifier starting at `i`, escapes resolved: `sm\:flex` → "sm:flex" */
function ident(/** @type {string} */ s, /** @type {number} */ i) {
  let name = '';
  for (; i < s.length; i++) {
    if (s[i] === '\\') {
      const hex = /^[0-9a-f]{1,6}/i.exec(s.slice(i + 1));
      if (hex) {
        name += String.fromCodePoint(parseInt(hex[0], 16));
        i += hex[0].length + (s[i + 1 + hex[0].length] === ' ' ? 1 : 0);
      } else name += s[++i] ?? '';
    } else if (/[\w-]/.test(s[i]) || s.charCodeAt(i) > 127) name += s[i];
    else break;
  }
  return { name, end: i };
}

/** `text` cut at the commas that stand outside brackets and quotes */
function alternatives(/** @type {string} */ text) {
  const out = [];
  let depth = 0;
  let from = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"' || c === "'") i = (text.indexOf(c, i + 1) + 1 || text.length) - 1;
    else if (c === '(' || c === '[') depth++;
    else if (c === ')' || c === ']') depth--;
    else if (c === ',' && !depth) {
      out.push(text.slice(from, i));
      from = i + 1;
    }
  }
  return [...out, text.slice(from)];
}

/** @typedef {{ classes: string[], ids: string[], tags: string[], page?: string, any?: Needs[][] }} Needs `any`: of each list, one */

/**
 * What one selector needs from a page before it can match anything: the classes, ids and tags it names, and the page
 * it is written for (`[data-page="home"]`, AGENTS.md's key for page rules). Inside :is(), :where() and :has() what
 * every alternative names is needed, and one of the alternatives whole; inside :not() nothing is. Other attributes are not counted: the lab and a
 * design's script set them while the page runs.
 * @returns {Needs}
 */
export function needsOf(/** @type {string} */ selector) {
  /** @type {Needs} */
  const needs = { classes: [], ids: [], tags: [] };
  let start = true; // at the start of a compound selector, where a tag name can stand
  for (let i = 0; i < selector.length;) {
    const c = selector[i];
    if (c === '"' || c === "'") {
      i = selector.indexOf(c, i + 1) + 1 || selector.length;
    } else if (c === '[') {
      const end = selector.indexOf(']', i);
      const attr = /^\s*data-page\s*=\s*["']?([^"'\]]*?)["']?\s*$/.exec(selector.slice(i + 1, end < 0 ? undefined : end));
      if (attr) needs.page = attr[1];
      i = end < 0 ? selector.length : end + 1;
      start = false;
    } else if (c === '.' || c === '#') {
      const { name, end } = ident(selector, i + 1);
      if (name) (c === '.' ? needs.classes : needs.ids).push(name);
      i = Math.max(end, i + 1);
      start = false;
    } else if (c === ':') {
      const { name, end } = ident(selector, i + (selector[i + 1] === ':' ? 2 : 1));
      i = Math.max(end, i + 1);
      start = false;
      if (selector[i] !== '(') continue;
      let close = i;
      for (let depth = 0; close < selector.length; close++) {
        if (selector[close] === '"' || selector[close] === "'") close = (selector.indexOf(selector[close], close + 1) + 1 || selector.length) - 1;
        else if (selector[close] === '(') depth++;
        else if (selector[close] === ')' && !--depth) break;
      }
      if (/^(?:is|where|has|matches|-webkit-any|-moz-any)$/i.test(name)) {
        const each = alternatives(selector.slice(i + 1, close)).map(needsOf);
        const shared = (/** @type {'classes' | 'ids' | 'tags'} */ kind) => each[0][kind].filter((n) => each.every((e) => e[kind].includes(n)));
        needs.classes.push(...shared('classes'));
        needs.ids.push(...shared('ids'));
        needs.tags.push(...shared('tags'));
        if (each.length > 1 && each.every((e) => e.classes.length || e.ids.length || e.tags.length || e.page !== undefined || e.any))
          (needs.any ??= []).push(each);
        if (each[0].page !== undefined && each.every((e) => e.page === each[0].page)) needs.page = each[0].page;
      }
      i = close + 1;
    } else if (/[\s>+~,]/.test(c)) {
      start = true;
      i++;
    } else if (start && /[a-z]/i.test(c)) {
      const { name, end } = ident(selector, i);
      needs.tags.push(name.toLowerCase());
      i = end;
      start = false;
    } else {
      start = false; // `*`, `&`
      i++;
    }
  }
  return needs;
}

/** @typedef {{ classes: Set<string>, ids: Set<string>, tags: Set<string>, page?: string, words: Set<string>, inline: string }} PageNeeds */

/** can a rule with these needs match on this page? A word of the design's scripts counts as a class, id or tag it adds */
const meets = (/** @type {Needs} */ needs, /** @type {PageNeeds} */ page, tags = true) => {
  const has = (/** @type {Set<string>} */ set) => (/** @type {string} */ name) => set.has(name) || page.words.has(name);
  /** @type {(n: Needs) => boolean} */
  const met = (n) =>
    n.classes.every(has(page.classes)) &&
    n.ids.every(has(page.ids)) &&
    (!tags || n.tags.every(has(page.tags))) &&
    (n.page === undefined || n.page === page.page) &&
    (n.any ?? []).every((each) => each.some(met));
  return met(needs);
};

// the workbench's own rules (src/_lab/README.md → Names): never part of a design
const LAB_SELECTOR = /\.lab-|\[data-lab|\[data-canvas|\.phone-(?:frame|screen)\b/;
const normSelector = (/** @type {string} */ s) =>
  squash(s)
    .replace(/\s*([>+~,])\s*/g, '$1')
    .replace(/\[[^\]]*\]/g, (a) => a.replace(/["']/g, '').replace(/\s*([~|^$*]?=)\s*/, '$1'))
    // `.x:is(.group:hover *)` and `:is(.group:hover .x)` select the same elements with the same weight: Tailwind has
    // written its group and peer variants both ways
    .replace(/^([^\s>+~,()]+):(is|where)\(([^,]+) \*\)$/, ':$2($3 $1)');
const hex = (/** @type {string} */ h) => (h.length < 6 ? [...h].map((c) => c + c).join('') : h).toLowerCase();
/** a value as written by any minifier: white space, a leading zero, the case and length of a hex colour */
const normValue = (/** @type {string} */ v) =>
  squash(v)
    .replace(/\s*([(),/])\s*/g, (m, c) => (c === '/' ? ' / ' : c))
    .replace(/(^|[^\w.])0+\.(\d)/g, '$1.$2')
    .replace(/#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})(?![\w-])/gi, (m, h) => `#${hex(h)}`);

/** @typedef {{ line: string, needs?: Needs, lab?: boolean, custom?: string, ident?: string, kind?: string, text: string }} Entry */

/**
 * One stylesheet as entries, one per (condition, selector, property). `file(url)` gives the content hash of a local
 * file the sheet loads, or null for another host's.
 * @param {string} css
 * @param {(url: string) => string | null} file
 */
export function sheetEntries(css, file) {
  /** @type {Entry[]} */
  const entries = [];
  /** @type {string[][]} */
  const layerOrders = [];
  const value = (/** @type {any} */ decl) =>
    normValue(
      String(decl.value).replace(/url\(\s*(["']?)([^"')]+)\1\s*\)/gi, (m, q, url) => {
        const hash = file(url);
        return hash ? `url(@${hash})` : `url(${url})`;
      }),
    ) + (decl.important ? ' !important' : '');
  /** a block whose every line belongs together and applies when something names it: @font-face, @keyframes, @property */
  const named = (/** @type {any} */ rule, /** @type {string} */ ctx) => {
    const name = rule.name.toLowerCase();
    const lines = [];
    rule.walkDecls((/** @type {any} */ d) => lines.push(`${d.parent === rule ? '' : normSelector(d.parent.selector ?? '')}{${d.prop}:${value(d)}`));
    const family = name === 'font-face' ? rule.nodes.find((/** @type {any} */ d) => d.prop === 'font-family')?.value : undefined;
    const name2 = squash(family ?? rule.params).replace(/["']/g, '');
    entries.push({ line: `${ctx}@${name} ${squash(rule.params)}\u001f${lines.sort().join(';')}`, kind: name, ident: name2, text: lines.join(' ') });
  };
  const visit = (/** @type {any} */ container, /** @type {string} */ ctx, /** @type {string[] | null} */ selectors) => {
    for (const node of container.nodes ?? []) {
      if (node.type === 'decl') {
        if (!selectors || node.prop.startsWith('--lab-')) continue;
        const v = value(node);
        for (const selector of selectors) {
          entries.push({
            line: `${ctx}\u001f${normSelector(selector)}\u001f${node.prop}\u001f${v}`,
            needs: needsOf(selector),
            lab: LAB_SELECTOR.test(selector),
            custom: node.prop.startsWith('--') ? node.prop : undefined,
            text: v,
          });
        }
      } else if (node.type === 'rule') {
        // a nested rule keeps only its own needs: fewer than it really has, so it is kept rather than lost
        visit(node, selectors ? `${ctx}${selectors.map(normSelector).join(',')} { ` : ctx, node.selectors);
      } else if (node.type === 'atrule') {
        const name = node.name.toLowerCase();
        if (!node.nodes) {
          if (name === 'layer') layerOrders.push(node.params.split(',').map(squash));
          else if (name === 'import') entries.push({ line: `@import ${squash(node.params)}`, text: '' });
        } else if (/^(?:font-face|(?:-\w+-)?keyframes|property|counter-style|font-feature-values|font-palette-values|position-try)$/.test(name)) {
          named(node, ctx);
        } else if (name === 'supports' && ctx.endsWith('@layer properties ')) {
          // Tailwind's stand-in for @property in browsers without it: the starting values of --tw-*, behind a browser
          // test it rewrites from one version to the next. The values count; the test is the tool's, not the design's
          visit(node, ctx, selectors);
        } else visit(node, `${ctx}@${name} ${squash(node.params)} `, selectors);
      }
    }
  };
  visit(postcss.parse(css), '', null);
  return { entries, layerOrders };
}

/**
 * The part of the stylesheets that can apply to one page, as sorted lines, and the custom properties the page reads.
 * @param {ReturnType<typeof sheetEntries>[]} sheets
 * @param {PageNeeds} page
 *   `words`: every word of the design's scripts (a class a script adds counts as present); `inline`: its style attributes
 */
export function stylesFor(sheets, page) {
  const fits = (/** @type {Entry} */ e) => !e.lab && !!e.needs && meets(e.needs, page);
  const all = sheets.flatMap((s) => s.entries);
  const fitting = all.filter(fits);
  const kept = fitting.filter((e) => !e.custom);
  // a custom property counts once something kept reads it — through other custom properties too
  const read = new Set([...page.words].filter((w) => w.startsWith('--')));
  const note = (/** @type {string} */ text) => {
    let grew = false;
    for (const [name] of text.matchAll(/--[\w-]+/g)) if (!read.has(name)) grew = read.add(name) && true;
    return grew;
  };
  note(page.inline);
  for (const e of kept) note(e.text);
  const custom = fitting.filter((e) => e.custom);
  const taken = new Set();
  for (let grew = true; grew;) {
    grew = false;
    for (const e of custom) {
      if (taken.has(e) || !read.has(/** @type {string} */ (e.custom))) continue;
      taken.add(e);
      kept.push(e);
      grew = note(e.text) || grew;
    }
  }
  // a named block counts when a kept value names it; one that names nothing checkable always counts
  const said = `${kept.map((e) => e.text).join(' ')} ${page.inline}`.toLowerCase();
  const names = (/** @type {Entry} */ e) =>
    e.kind === 'property' ? read.has(e.ident ?? '') : !e.ident || said.includes(e.ident.toLowerCase()) || page.words.has(e.ident);
  for (const e of all) if (e.kind ? names(e) : !e.needs && !e.lab) kept.push(e);
  const lines = new Set(kept.map((e) => e.line));
  // the order of layers, for the layers this page's rules are in
  const layers = new Set([...lines].flatMap((l) => [...l.matchAll(/@layer ([^\s{]+)/g)].map((m) => m[1])));
  for (const order of sheets.flatMap((s) => s.layerOrders)) {
    const mine = order.filter((name) => layers.has(name));
    if (mine.length > 1) lines.add(`@layer-order ${mine.join(',')}`);
  }
  return { lines: [...lines].sort(), reads: read };
}

/**
 * A stylesheet without what none of these pages can use: the rules for classes, ids and pages that are not theirs, and
 * the fonts, keyframes and pictures only those rules name. For a frozen copy: a client reads its files, so they must not
 * tell of other screens. A tag alone keeps a rule (the lab adds elements while a page runs), and so does the lab's own.
 * @param {string} css
 * @param {PageNeeds[]} pages
 */
export function pruneSheet(css, pages) {
  const sheet = postcss.parse(css);
  const drop = (/** @type {any} */ node) => {
    const { parent } = node;
    node.remove();
    // an empty @layer stays: it can be what sets the order of the layers
    if (parent && parent.type !== 'root' && !parent.nodes.length && parent.name !== 'layer') drop(parent);
  };
  sheet.walkComments((c) => void c.remove());
  sheet.walkRules((rule) => {
    if (rule.parent?.type === 'atrule' && /keyframes$/i.test(/** @type {any} */ (rule.parent).name)) return;
    const kept = rule.selectors.filter((s) => LAB_SELECTOR.test(s) || pages.some((page) => meets(needsOf(s), page, false)));
    if (!kept.length) drop(rule);
    else if (kept.length < rule.selectors.length) rule.selectors = kept;
  });
  const said = () => {
    let text = pages.map((p) => `${p.inline} ${[...p.words].join(' ')}`).join(' ');
    sheet.walkDecls((d) => {
      if (/** @type {any} */ (d.parent).name !== 'font-face') text += ` ${d.value}`;
    });
    return text.toLowerCase();
  };
  // a value with a file in it that nothing left reads: one can be read by another, so until nothing more goes
  for (let more = true; more;) {
    more = false;
    const text = said();
    sheet.walkDecls(/^--/, (d) => {
      if (!/url\(/i.test(d.value) || text.includes(d.prop.toLowerCase())) return;
      drop(d);
      more = true;
    });
  }
  const text = said();
  sheet.walkAtRules(/^(?:font-face|(?:-\w+-)?keyframes)$/i, (rule) => {
    const family = /** @type {any} */ (rule.nodes?.find((d) => d.type === 'decl' && d.prop.toLowerCase() === 'font-family'))?.value;
    const name = squash(family ?? rule.params)
      .replace(/["']/g, '')
      .toLowerCase();
    if (name && !name.startsWith('lab-') && !text.includes(name)) drop(rule);
  });
  return sheet.toString();
}

// ---------------------------------------------------------------------------------------------------------- markup

const NAV = new Set(['a', 'area', 'iframe', 'form']);
// what a minifier may write or leave out without changing the element: `disabled="disabled"`, `class=""`, `type="text"`
const BOOLEAN = new Set(
  'allowfullscreen async autofocus autoplay checked controls default defer disabled formnovalidate hidden inert ismap itemscope loop multiple muted nomodule novalidate open playsinline readonly required reversed selected'.split(
    ' ',
  ),
);
const EMPTY = new Set(['class', 'id', 'style', 'title', 'lang', 'dir']);
/** @type {Record<string, Record<string, string>>} */
const DEFAULTS = {
  input: { type: 'text' },
  form: { method: 'get' },
  button: { type: 'submit' },
  style: { type: 'text/css', media: 'all' },
  link: { type: 'text/css', media: 'all' },
  area: { shape: 'rect' },
};
const VOID_HINT = /\b(?:modulepreload|preload|prefetch|dns-prefetch|preconnect|lab-lazy)\b/i; // loading hints, and the lab's own scripts: not the design
const wordsOf = (/** @type {string} */ script) => {
  const words = new Set();
  for (const w of script.split(/[\s"'`(){},;=<>+!?|&]+/)) {
    if (!w) continue;
    words.add(w);
    for (const piece of w.split(/[.#]/)) if (piece) words.add(piece);
  }
  return words;
};

/**
 * One built page as the design it shows: the markup in a form that is equal whenever the design is, and what the
 * page needs for the other three parts.
 * @param {string} html
 * @param {string} key the page's path from the build's root, `wireframes/screen-home.html`
 * @param {(path: string) => string} fileHash the content hash of a file of the build, by its path from the root
 */
export function readMarkup(html, key, fileHash) {
  const dir = posix.dirname(key);
  /** the path of a local ref from the build's root; null for another host's, an anchor or nothing */
  const local = (/** @type {string} */ url) => {
    const path = url.split(/[?#]/)[0];
    if (!path || EXTERNAL.test(url)) return null;
    let plain = path;
    try {
      plain = decodeURIComponent(path);
    } catch {
      // a stray % is part of the name
    }
    return posix.normalize(plain.startsWith('/') ? plain.slice(1) : posix.join(dir, plain));
  };
  const rest = (/** @type {string} */ url) => url.slice(url.split(/[?#]/)[0].length);
  const page = {
    title: '',
    /** @type {string | undefined} */ page: undefined,
    classes: new Set(),
    ids: new Set(),
    tags: new Set(['html', 'head', 'body']),
    /** @type {string[]} */ sheets: [],
    /** @type {string[]} */ css: [],
    /** @type {string[]} */ files: [],
    /** @type {string[]} */ text: [],
    /** @type {Link[]} */ links: [],
    inline: '',
    handlers: '',
  };
  const fileRef = (/** @type {string} */ url) => {
    const path = local(url);
    if (path === null) return url;
    if (path.endsWith('.html')) return path + rest(url);
    page.files.push(fileHash(path));
    return `@file${rest(url)}`;
  };
  const label = (/** @type {any} */ node) => {
    const aria = node.attrs?.['aria-label'];
    if (aria) return squash(decode(String(aria)));
    const text = textOf(node.content);
    if (text) return text.length > 60 ? `${text.slice(0, 59)}…` : text;
    const icon = [...elements(node.content)].find((e) => e.node.attrs?.['data-lucide'])?.node.attrs['data-lucide'];
    return icon ? `${icon} icon` : 'A link';
  };
  /** @returns {any[]} */
  const walk = (/** @type {any[]} */ nodes, /** @type {boolean} */ shown) => {
    /** @type {any[]} */
    const out = [];
    for (const node of nodes ?? []) {
      if (!isElement(node)) {
        if (isMarkup(node)) continue;
        const text = squash(decode(String(node)));
        if (!text) continue;
        out.push(text);
        if (shown) page.text.push(text);
        continue;
      }
      const tag = String(node.tag).toLowerCase();
      const raw = node.attrs ?? {};
      // the lab's bar; and a script: what it says is read from the source (scriptsOf), where the lab's own are left out
      if ('data-lab-bar' in raw || tag === 'script') continue;
      const rel = String(raw.rel ?? '');
      if (tag === 'link' && VOID_HINT.test(rel)) continue;
      if (tag === 'link' && /\bstylesheet\b/i.test(rel) && local(String(raw.href ?? '')) !== null) {
        page.sheets.push(/** @type {string} */ (local(String(raw.href)))); // what it says is in the styles
        continue;
      }
      page.tags.add(tag);
      /** @type {Record<string, string>} */
      const attrs = {};
      for (const name of Object.keys(raw).sort()) {
        const key = name.toLowerCase();
        let value = raw[name] === true || raw[name] == null ? '' : decode(String(raw[name]));
        if (BOOLEAN.has(key) && value.toLowerCase() === key) value = '';
        if ((!value.trim() && EMPTY.has(key)) || DEFAULTS[tag]?.[key] === value.toLowerCase()) continue;
        if (key === 'class') {
          const list = [...new Set(value.split(/\s+/).filter(Boolean))].sort();
          for (const c of list) page.classes.add(c);
          value = list.join(' ');
        } else if (key === 'id') page.ids.add(value);
        else if (key === 'style') {
          value = normValue(mapCss(value, fileRef).replace(/\burl\(\s*(["'])(.*?)\1\s*\)/gis, 'url($2)'))
            .replace(/\s*([:;])\s*/g, '$1')
            .replace(/;$/, '');
          page.inline += ` ${value}`;
        } else if (key.startsWith('on')) page.handlers += ` ${value}`;
        else if (key === 'srcset' || key === 'imagesrcset') value = squash(mapSrcset(value, fileRef));
        else if (key === 'href' && NAV.has(tag)) value = local(value) === null ? value : local(value) + rest(value);
        else if (key === 'action' && tag === 'form') value = local(value) === null ? value : local(value) + rest(value);
        else if (key === 'src' && tag === 'iframe') value = local(value) === null ? value : local(value) + rest(value);
        else if (key === 'src' || key === 'poster' || key === 'href' || key === 'xlink:href' || (key === 'data' && tag === 'object')) value = fileRef(value);
        attrs[key] = value;
      }
      if (tag === 'body') page.page = attrs['data-page'];
      if (tag === 'html' || tag === 'head' || tag === 'body') {
        // optional tags: a minifier writes them or not. Their attributes stay, their content joins the page's
        if (Object.keys(attrs).length) out.push([`<${tag}>`, attrs]);
        out.push(...walk(node.content, shown && tag !== 'head'));
      } else if (tag === 'style') {
        page.css.push(textOf(node.content));
        out.push(['style', attrs]);
      } else {
        if (tag === 'title') page.title = textOf(node.content);
        if (tag === 'a') page.links.push({ label: label(node), to: attrs.href === undefined || attrs.href.startsWith('#') ? null : attrs.href });
        out.push([tag, attrs, walk(node.content, shown && tag !== 'title' && tag !== 'svg' && tag !== 'template')]);
      }
    }
    return out;
  };
  const tree = walk(parser(html), true);
  return { ...page, markup: short(JSON.stringify(tree)) };
}

// ---------------------------------------------------------------------------------------------------------- source

const NO_COMMENTS = /<!--[\s\S]*?-->/g;
/** a part as it reads to the build: comments out, white space collapsed, class names in order */
export const normalisePart = (/** @type {string} */ source) =>
  source
    .replace(NO_COMMENTS, '')
    .replace(/class="([^"]*)"/g, (m, c) => `class="${/\{\{/.test(c) ? squash(c) : c.split(/\s+/).filter(Boolean).sort().join(' ')}"`)
    .replace(/>\s+</g, '><')
    .replace(/\s+/g, ' ')
    .trim();

/** the parts a page includes, through every level (lab chrome left out), as paths from src/ */
export function partsOf(/** @type {string} */ src, /** @type {string} */ file, seen = new Set()) {
  for (const [, part] of read(file)
    .replace(NO_COMMENTS, '')
    .matchAll(/<include\s[^>]*src=["']([^"']+)["']/g)) {
    if (part.startsWith('_lab/') || seen.has(part) || !existsSync(join(src, part))) continue;
    seen.add(part);
    partsOf(src, join(src, part), seen);
  }
  return /** @type {string[]} */ ([...seen].sort());
}

const IMPORT =
  /\b(?:import|export)\b[^'"`;()]*?\bfrom\s*['"]([^'"]+)['"]|\bimport\s*\(?\s*['"]([^'"]+)['"]|\brequire\(\s*['"]([^'"]+)['"]|\bnew\s+URL\(\s*['"]([^'"]+)['"]\s*,\s*import\.meta\.url/g;
const SCRIPT = /\.(?:[cm]?js|jsx|tsx?)$/;

/**
 * The design's own scripts of one screen, from the source: each inline text, each file with the files it imports
 * (by content), a package by its installed version, and the element each stands in. Returns their fingerprint and
 * every word they contain.
 * @param {string} src
 * @param {string} key
 * @param {(file: string) => any[]} expand scripts/links.mjs expander: the screen as the build expands it, lab chrome out
 */
export function scriptsOf(src, key, expand) {
  const root = dirname(src);
  const from = join(src, key);
  const rel = (/** @type {string} */ file) => posix.relative(src.split(sep).join('/'), file.split(sep).join('/'));
  /** @type {any[]} */
  let tree;
  try {
    tree = expand(from);
  } catch {
    return { hash: 'unreadable', words: new Set() }; // the build fails on it too; `yarn links` says why
  }
  let text = '';
  const follow = (/** @type {string} */ file, /** @type {Map<string, string>} */ seen) => {
    const name = rel(file);
    if (seen.has(name)) return;
    if (!existsSync(file)) return void seen.set(name, 'missing');
    const bytes = readFileSync(file);
    seen.set(name, short(bytes));
    if (!SCRIPT.test(file)) return;
    const code = bytes.toString('utf8');
    text += ` ${code}`;
    for (const m of code.matchAll(IMPORT)) {
      const spec = m[1] ?? m[2] ?? m[3] ?? m[4];
      if (/^\.{0,2}\//.test(spec)) {
        const base = spec.startsWith('/') ? join(src, spec) : resolve(dirname(file), spec);
        follow([base, `${base}.js`, `${base}.mjs`, `${base}.ts`, join(base, 'index.js')].find((f) => existsSync(f) && !f.endsWith(sep)) ?? base, seen);
      } else if (!/^[a-z]+:/i.test(spec)) {
        const pkg = spec
          .split('/')
          .slice(0, spec.startsWith('@') ? 2 : 1)
          .join('/');
        const manifest = join(root, 'node_modules', pkg, 'package.json');
        seen.set(`package:${pkg}`, existsSync(manifest) ? String(JSON.parse(read(manifest)).version) : 'missing');
      } else seen.set(spec, 'external');
    }
  };
  const scripts = [];
  for (const { node, ancestors } of elements(tree)) {
    if (node.tag !== 'script') continue;
    const { src: url, ...rest } = node.attrs ?? {};
    const attrs = { ...rest, in: ancestors.map((a) => a.tag).join(' ') };
    if (url === undefined) {
      const code = (node.content ?? []).filter((/** @type {any} */ c) => typeof c === 'string').join('');
      text += ` ${code}`;
      scripts.push([attrs, short(code.trim())]);
    } else if (EXTERNAL.test(url)) scripts.push([attrs, url]);
    else {
      const seen = new Map();
      const path = url.split(/[?#]/)[0];
      follow(path.startsWith('/') ? join(src, path) : resolve(dirname(from), path), seen);
      scripts.push([attrs, [...seen].sort()]);
    }
  }
  return { hash: scripts.length ? short(JSON.stringify(scripts)) : 'none', words: wordsOf(text) };
}

/** the theme's values: every custom property of src/theme.css (a mode's or a selector's own value under its name) */
export function readTokens(/** @type {string} */ src) {
  /** @type {Record<string, string>} */
  const tokens = {};
  const file = join(src, 'theme.css');
  if (!existsSync(file)) return tokens;
  postcss.parse(read(file)).walkDecls(/^--/, (decl) => {
    const parent = /** @type {any} */ (decl.parent);
    const plain = parent.type === 'atrule' ? parent.name === 'theme' : /^(?::root|:host|html)(?:\s*,\s*(?::root|:host|html))*$/.test(parent.selector);
    tokens[plain ? decl.prop : `${squash(parent.type === 'atrule' ? `@${parent.name} ${parent.params}` : parent.selector)} ${decl.prop}`] = squash(decl.value);
  });
  return tokens;
}

// ---------------------------------------------------------------------------------------------------------- a lab

/**
 * Reads screens of one build: `dist` as built, `src` as written. Call `screen(key)` for each; files are read once.
 * @param {string} dist
 * @param {string} src
 */
export function reader(dist, src) {
  const expand = expander(src);
  const tokens = readTokens(src);
  /** @type {Map<string, string>} */
  const hashes = new Map();
  const fileHash = (/** @type {string} */ path) => {
    if (!hashes.has(path)) hashes.set(path, existsSync(join(dist, path)) ? short(readFileSync(join(dist, path))) : 'missing');
    return /** @type {string} */ (hashes.get(path));
  };
  /** @type {Map<string, ReturnType<typeof sheetEntries>>} */
  const sheets = new Map();
  const sheet = (/** @type {string} */ path) => {
    if (!sheets.has(path)) {
      const dir = posix.dirname(path);
      const css = existsSync(join(dist, path)) ? read(join(dist, path)) : '';
      sheets.set(
        path,
        sheetEntries(css, (url) => (EXTERNAL.test(url) || url.startsWith('#') ? null : fileHash(posix.normalize(posix.join(dir, url.split(/[?#]/)[0]))))),
      );
    }
    return /** @type {ReturnType<typeof sheetEntries>} */ (sheets.get(path));
  };
  /** @type {Record<string, string>} */
  const parts = {};
  /** @type {Map<string, Screen>} */
  const screens = new Map();
  /** @returns {Screen | undefined} undefined when the build has no such page */
  const screen = (/** @type {string} */ key) => {
    if (screens.has(key)) return screens.get(key);
    if (!existsSync(join(dist, key))) return undefined;
    const page = readMarkup(read(join(dist, key)), key, fileHash);
    const source = existsSync(join(src, key));
    const scripts = source ? scriptsOf(src, key, expand) : { hash: 'none', words: new Set() };
    for (const w of wordsOf(page.handlers)) scripts.words.add(w);
    const inline = page.css.map((css) =>
      sheetEntries(css, (url) => (EXTERNAL.test(url) ? null : fileHash(posix.normalize(posix.join(posix.dirname(key), url))))),
    );
    const styles = stylesFor([...page.sheets.map(sheet), ...inline], { ...page, words: scripts.words });
    const used = source ? partsOf(src, join(src, key)) : [];
    for (const part of used) parts[part] ??= short(normalisePart(read(join(src, part))));
    const title = (/** @type {string} */ path) =>
      existsSync(join(dist, path)) ? squash(decode(/<title[^>]*>([^<]*)/i.exec(read(join(dist, path)))?.[1] ?? '')) : '';
    const device = deviceOf(read(join(dist, key)));
    /** @type {Screen} */
    const state = {
      path: key,
      title: page.title || basename(key),
      ...(device && { device }),
      fingerprint: {
        markup: page.markup,
        styles: short(styles.lines.join('\n')),
        scripts: scripts.hash,
        files: page.files.length ? short(page.files.join(' ')) : 'none',
      },
      text: page.text,
      links: page.links.map((l) =>
        l.to && !EXTERNAL.test(l.to) && l.to.split(/[?#]/)[0].endsWith('.html') ? { ...l, name: title(l.to.split(/[?#]/)[0]) || undefined } : l,
      ),
      parts: used,
      tokens: Object.keys(tokens).filter((t) => styles.reads.has(t.split(' ').pop() ?? '')),
    };
    screens.set(key, state);
    return state;
  };
  /** what pruneSheet needs to know of a page; `foreign`: it runs a script of another host, which may add any class
   * @returns {PageNeeds & { foreign: boolean }} */
  const needs = (/** @type {string} */ key) => {
    const html = read(join(dist, key));
    const page = readMarkup(html, key, fileHash);
    const { words } = existsSync(join(src, key)) ? scriptsOf(src, key, expand) : { words: new Set() };
    for (const w of wordsOf(page.handlers)) words.add(w);
    return { ...page, words, inline: `${page.inline} ${page.css.join(' ')}`, foreign: /<script\b[^>]*\ssrc\s*=\s*["']?(?:https?:)?\/\//i.test(html) };
  };
  return { screen, needs, parts, tokens, styleLines: (/** @type {string} */ key) => linesOf(key) };

  // for tests and for looking at why two builds differ: the style lines of one page
  function linesOf(/** @type {string} */ key) {
    const page = readMarkup(read(join(dist, key)), key, fileHash);
    const scripts = existsSync(join(src, key)) ? scriptsOf(src, key, expand) : { hash: 'none', words: new Set() };
    return stylesFor(page.sheets.map(sheet), { ...page, words: scripts.words }).lines;
  }
}

/** @typedef {{ key: string, title: string, group: string, page: string, mode: string, modes?: string[] }} Frame `mode`: the theme mode the canvas shows it in, '' = as written; `modes`: when a scope shows it in several */

/** the screens a built canvas or sheet page shows, in the order it shows them, each with its group's name */
export function readFrames(/** @type {string} */ dist, /** @type {string} */ page) {
  /** @type {Frame[]} */
  const frames = [];
  if (!existsSync(join(dist, page))) return frames;
  const dir = posix.dirname(page);
  for (const { node, ancestors } of elements(parser(read(join(dist, page))))) {
    if (node.tag !== 'figure' || !classesOf(node).includes('lab-screen')) continue;
    const inside = [...elements(node.content)].map((e) => e.node);
    const src = inside.find((n) => n.tag === 'iframe')?.attrs?.src;
    if (!src || EXTERNAL.test(src)) continue;
    const caption = inside.find((n) => n.tag === 'figcaption');
    const link = caption && [...elements(caption.content)].find((e) => e.node.tag === 'a')?.node;
    // a group of a canvas, or a row of a page of screens: the heading of each is its name
    const group = ancestors.findLast((a) => classesOf(a).some((c) => c === 'lab-group' || c === 'rd-dir'));
    const heading =
      group &&
      [...elements(group.content)].find((e) =>
        classesOf(group).includes('lab-group')
          ? classesOf(e.node).includes('lab-group-title')
          : e.node.tag === 'h2' && e.ancestors.some((a) => classesOf(a).includes('rd-head')),
      )?.node;
    frames.push({
      key: posix.normalize(posix.join(dir, decode(String(src)).split(/[?#]/)[0])),
      title: link ? textOf(link.content) : '',
      group: heading ? textOf(heading.content) : '',
      page,
      mode: String([node, ...[...ancestors].reverse()].find((n) => n.attrs?.['data-lab-mode'] !== undefined)?.attrs['data-lab-mode'] ?? ''),
    });
  }
  return frames;
}

/** every page of a build that can show screens: `<section>/index.html` and `<section>/round-*.html`, a flow after the page it is made from */
export const canvasPages = (/** @type {string} */ dist) =>
  readdirSync(dist, { withFileTypes: true })
    .filter((d) => d.isDirectory() && d.name !== 'releases' && d.name !== 'review')
    .flatMap((d) =>
      readdirSync(join(dist, d.name))
        .filter((f) => /^(?:index|round-.*)\.html$/.test(f))
        .sort((a, b) => Number(a.endsWith('-flow.html')) - Number(b.endsWith('-flow.html')) || (a < b ? -1 : 1))
        .map((f) => `${d.name}/${f}`),
    );

// ---------------------------------------------------------------------------------------------------------- records

/** JSON with its keys in order, so the same facts always give the same bytes to hash */
export const canonical = (/** @type {unknown} */ value) =>
  JSON.stringify(value, (key, v) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(
          Object.keys(v)
            .sort()
            .map((k) => [k, v[k]]),
        )
      : v,
  );

/** the code people quote: it stands for what the release shows (every screen's fingerprint), not for the archive's bytes */
export function codeOf(/** @type {Record<string, any>} */ record) {
  const facts = { ...record };
  for (const key of ['code', 'archive', 'checksum']) delete facts[key];
  return sha(canonical(facts)).slice(0, 8).toUpperCase();
}
export const checksumOf = (/** @type {Record<string, any>} */ record) => sha(canonical({ ...record, checksum: undefined }));
/** `7f3a 91c2`, `7F3A-91C2` and `7f3a91c2` are the same code */
export const plainCode = (/** @type {unknown} */ code) =>
  String(code ?? '')
    .replace(/[^0-9a-z]/gi, '')
    .toUpperCase();
export const showCode = (/** @type {string} */ code) => `${plainCode(code).slice(0, 4)}-${plainCode(code).slice(4)}`;
export const slug = (/** @type {string} */ name) =>
  name
    .normalize('NFKD')
    .replace(/\p{M}/gu, '') // ž is z
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

/** @typedef {{ answer: 'approved' | 'refused', code?: string, by: string, how: string, date: string, except: string[] }} Answer */
/**
 * @typedef {object} Release
 * @property {string} id
 * @property {string} dir
 * @property {string} name the record's, or the folder's when the record cannot be read
 * @property {string} date
 * @property {Record<string, any> | null} record
 * @property {Answer[]} answers
 * @property {{ level: 'record' | 'archive' | 'answers', why: string } | null} damage
 */

const ANSWERS = new Set(['approved', 'refused']);

/**
 * Every release in `<root>/releases`, newest first, each checked: the record against its checksum and its code, the
 * archive against the record, the answers against the release they answer. Nothing here throws on a damaged one.
 * @returns {Release[]}
 */
export function readReleases(/** @type {string} */ root) {
  const dir = join(root, 'releases');
  if (!existsSync(dir)) return [];
  return (
    readdirSync(dir, { withFileTypes: true })
      // a folder with none of them is no release: what a file browser leaves behind when git takes a release away
      .filter((d) => d.isDirectory() && ['release.json', 'site.zip', 'answers.json'].some((f) => existsSync(join(dir, d.name, f))))
      .map((d) => {
        /** @type {Release} */
        const release = { id: d.name, dir: join(dir, d.name), name: d.name, date: '', record: null, answers: [], damage: null };
        const damaged = (/** @type {'record' | 'archive' | 'answers'} */ level, /** @type {string} */ why) => ({ ...release, damage: { level, why } });
        const file = join(release.dir, 'release.json');
        if (!existsSync(file)) return damaged('record', 'release.json is missing');
        let record;
        try {
          record = JSON.parse(read(file));
        } catch {
          return damaged('record', 'release.json cannot be read');
        }
        if (!record || typeof record !== 'object' || !Array.isArray(record.screens)) return damaged('record', 'release.json is not a release record');
        if (checksumOf(record) !== record.checksum || codeOf(record) !== plainCode(record.code) || record.id !== d.name)
          return damaged('record', 'release.json was changed after the release was made');
        Object.assign(release, { record, name: String(record.name), date: String(record.date) });
        const archive = join(release.dir, String(record.archive.file));
        if (!existsSync(archive)) return damaged('archive', `${record.archive.file} is missing`);
        if (sha(readFileSync(archive)) !== record.archive.sha256) return damaged('archive', `${record.archive.file} is not the file that was frozen`);
        const answers = join(release.dir, 'answers.json');
        if (existsSync(answers)) {
          try {
            release.answers = JSON.parse(read(answers));
          } catch {
            return damaged('answers', 'answers.json cannot be read');
          }
          const paths = new Set(record.screens.map((/** @type {Screen} */ s) => s.path));
          const said = (/** @type {unknown} */ v) => typeof v === 'string' && v.trim().length > 0;
          for (const a of Array.isArray(release.answers) ? release.answers : [null]) {
            const why = !a
              ? 'answers.json is not a list of answers'
              : !ANSWERS.has(a.answer)
                ? 'an answer is neither approved nor refused'
                : !said(a.by) || !said(a.how) || Number.isNaN(Date.parse(a.date))
                  ? 'an answer does not say who gave it, how and when'
                  : a.answer === 'approved' && plainCode(a.code) !== plainCode(record.code)
                    ? `an approval quotes the code ${a.code ?? '(none)'}, which is not this release's`
                    : a.code !== undefined && plainCode(a.code) !== plainCode(record.code)
                      ? `an answer quotes the code ${a.code}, which is not this release's`
                      : !Array.isArray(a.except) || a.except.some((/** @type {string} */ k) => !paths.has(k))
                        ? 'an answer leaves out a screen that is not in the release'
                        : '';
            if (why) return { ...damaged('answers', why), answers: [] };
          }
        }
        return release;
      })
      .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id))
  );
}

/** the answer that counts for a release: the last one recorded */
export const answerOf = (/** @type {Release} */ release) => release.answers.at(-1) ?? null;
const holds = (/** @type {Release} */ release, /** @type {string} */ key) => !!release.record?.screens.some((/** @type {Screen} */ s) => s.path === key);
/** was this screen approved in this release? */
export const approves = (/** @type {Release} */ release, /** @type {string} */ key) => {
  const answer = answerOf(release);
  return !release.damage && holds(release, key) && answer?.answer === 'approved' && !answer.except.includes(key);
};
export const screenIn = (/** @type {Release} */ release, /** @type {string} */ key) =>
  /** @type {Screen | undefined} */ (release.record?.screens.find((/** @type {Screen} */ s) => s.path === key));
export const sameScreen = (/** @type {Screen} */ a, /** @type {Screen} */ b) =>
  a.fingerprint.markup === b.fingerprint.markup &&
  a.fingerprint.styles === b.fingerprint.styles &&
  a.fingerprint.scripts === b.fingerprint.scripts &&
  a.fingerprint.files === b.fingerprint.files;

export const LABEL = {
  draft: 'Draft',
  review: 'In review',
  asked: 'Changes asked',
  approved: 'Approved',
  changed: 'Changed since approval',
  damaged: 'Record damaged',
};
/** @typedef {keyof typeof LABEL} Status */

/**
 * The status of a screen as it is now. It is compared with ONE release: the newest that contains it. An older
 * approval never makes it Approved again, so going back to a superseded look reads "Changed since approval".
 * @param {Screen} now
 * @param {Release[]} releases newest first (readReleases)
 * @returns {{ status: Status, release: Release | null }}
 */
export function statusOf(now, releases) {
  // a record that cannot be trusted may hide a newer release of any screen: no status can be vouched for
  const broken = releases.find((r) => r.damage?.level === 'record');
  if (broken) return { status: 'damaged', release: broken };
  const release = releases.find((r) => holds(r, now.path)) ?? null;
  if (!release) return { status: 'draft', release };
  if (release.damage) return { status: 'damaged', release };
  if (sameScreen(/** @type {Screen} */ (screenIn(release, now.path)), now)) {
    const answer = answerOf(release);
    return { status: !answer ? 'review' : approves(release, now.path) ? 'approved' : 'asked', release };
  }
  return { status: releases.some((r) => approves(r, now.path)) ? 'changed' : 'draft', release };
}

// ---------------------------------------------------------------------------------------------------------- reasons

const minus = (/** @type {string[]} */ a, /** @type {string[]} */ b) => {
  const left = [...b];
  return a.filter((x) => {
    const i = left.indexOf(x);
    if (i >= 0) left.splice(i, 1);
    return i < 0;
  });
};
const quote = (/** @type {string[]} */ list) =>
  list
    .slice(0, 4)
    .map((t) => `“${t.length > 60 ? `${t.slice(0, 59)}…` : t}”`)
    .join(', ') + (list.length > 4 ? ` and ${list.length - 4} more` : '');
export const partName = (/** @type {string} */ part) => basename(part, '.html').replace(/-/g, ' ');
const target = (/** @type {Link} */ link, /** @type {Set<string> | null} */ known) => {
  if (link.to === null) return 'nothing yet';
  const path = link.to.split(/[?#]/)[0];
  return known && !EXTERNAL.test(link.to) && !known.has(path) ? 'a screen outside this release' : (link.name ?? link.to);
};

/**
 * What is different in a screen, in plain words read from the markup — empty when it is the same screen.
 * @param {Screen} a the screen before
 * @param {{ parts: Record<string, string>, tokens: Record<string, string> }} then the parts and theme values before
 * @param {Screen} b the screen after
 * @param {{ parts: Record<string, string>, tokens: Record<string, string> }} now
 * @param {Set<string> | null} [known] for a client's eyes: the screens that may be named, by path
 */
export function reasons(a, then, b, now, known = null) {
  if (sameScreen(a, b)) return [];
  const out = [];
  if (a.title !== b.title) out.push(`Renamed from “${a.title}” to “${b.title}”`);
  const gone = minus(a.text, b.text);
  const added = minus(b.text, a.text);
  if (gone.length === 1 && added.length === 1) out.push(`Text ${quote(gone)} is now ${quote(added)}`);
  else {
    if (added.length) out.push(`New text: ${quote(added)}`);
    if (gone.length) out.push(`Text removed: ${quote(gone)}`);
  }
  // the same link by its place when none was added or removed (a renamed one can move too), else by its label
  const pairs = a.links.length === b.links.length ? b.links.map((l, i) => [a.links[i], l]) : b.links.map((l) => [a.links.find((x) => x.label === l.label), l]);
  for (const [before, link] of pairs) {
    if (!before || target(before, null) === target(link, null)) continue;
    const [was, is] = [target(before, known), target(link, known)];
    out.push(was === is ? `“${link.label}” now opens another screen, outside this release` : `“${link.label}” now opens ${is} instead of ${was}`);
  }
  const words = out.length;
  const values = b.tokens.filter((t) => then.tokens[t] !== now.tokens[t]);
  if (values.length)
    out.push(`Theme values changed: ${values.map((t) => `${t.replace(/^--/, '')} from ${then.tokens[t] ?? 'nothing'} to ${now.tokens[t]}`).join('; ')}`);
  if (a.fingerprint.files !== b.fingerprint.files) out.push('An image was replaced, added or removed');
  if (a.fingerprint.scripts !== b.fingerprint.scripts) out.push('A script changed: what the screen does may differ');
  if ((a.fingerprint.markup !== b.fingerprint.markup && !words) || (a.fingerprint.styles !== b.fingerprint.styles && !values.length))
    out.push(words ? 'Layout or styling changed' : 'Layout or styling changed. The words and links are the same');
  const shared = b.parts.filter((p) => then.parts[p] && now.parts[p] && then.parts[p] !== now.parts[p]);
  if (shared.length) out.push(`Shared part changed: ${shared.map(partName).join(', ')}`);
  return out;
}

// ---------------------------------------------------------------------------------------------------------- archive

/** the files of a release's archive, written under `out`; throws on a name that would leave it */
export function unpack(/** @type {Release} */ release, /** @type {string} */ out) {
  const entries = unzip(readFileSync(join(release.dir, String(release.record?.archive.file))));
  for (const { name, data } of entries) {
    const file = resolve(out, name);
    if (!file.startsWith(resolve(out) + sep)) throw new Error(`${release.id}: the archive holds a file outside itself (${name})`);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, data);
  }
  return entries.map((e) => e.name);
}

/**
 * Each screen of a release against the last release that approved that screen before it: new (never approved),
 * changed (with the reasons) or the same. The entry page of a frozen copy and the Review page both show this.
 * @param {Release} release
 * @param {Release[]} releases newest first
 * @param {{ client?: boolean }} [options] client: name no screen that is not in the release
 */
export function changesIn(release, releases, { client = false } = {}) {
  const known = client ? new Set((release.record?.screens ?? []).map((/** @type {Screen} */ s) => s.path)) : null;
  const older = releases.filter((r) => r.date < release.date);
  return (release.record?.screens ?? []).map((/** @type {Screen} */ screen) => {
    const base = older.find((r) => approves(r, screen.path)) ?? null;
    const before = base && screenIn(base, screen.path);
    // `shown`: an older release held it, so "new" means it was shown before and never approved
    if (!base || !before) return { screen, base: null, shown: older.some((r) => holds(r, screen.path)), state: /** @type {const} */ ('new'), why: [] };
    const why = reasons(before, /** @type {any} */ (base.record), screen, /** @type {any} */ (release.record), known);
    return { screen, base, shown: true, state: why.length ? /** @type {const} */ ('changed') : /** @type {const} */ ('same'), why };
  });
}

/** the counts of `changesIn` in words: "3 changed, 1 the same, 1 new, 1 not approved before" */
export function tally(/** @type {ReturnType<typeof changesIn>} */ changes) {
  const n = (/** @type {(c: ReturnType<typeof changesIn>[number]) => boolean} */ is) => changes.filter(is).length;
  return [
    [n((c) => c.state === 'changed'), 'changed'],
    [n((c) => c.state === 'same'), 'the same'],
    [n((c) => c.state === 'new' && !c.shown), 'new'],
    [n((c) => c.state === 'new' && c.shown), 'not approved before'],
  ]
    .filter(([count]) => count)
    .map(([count, word]) => `${count} ${word}`)
    .join(', ');
}

/** the approved screens of the releases compared with that this one no longer holds: "", or a sentence that names them */
export function leftOut(/** @type {ReturnType<typeof changesIn>} */ changes) {
  const here = new Set(changes.map((c) => c.screen.path));
  const gone = new Map();
  for (const { base } of changes)
    for (const s of /** @type {Screen[]} */ (base?.record?.screens ?? [])) if (base && !here.has(s.path) && approves(base, s.path)) gone.set(s.path, s.title);
  return gone.size ? `Not in this release any more: ${[...gone.values()].join(', ')}.` : '';
}

export const esc = (/** @type {unknown} */ s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const day = (/** @type {string} */ iso) =>
  new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
export const count = (/** @type {number} */ n, /** @type {string} */ one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
