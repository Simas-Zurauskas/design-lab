// The lab's compiler: one page, stylesheet or script of src/ at a time. `yarn build` runs it over everything
// (../build.mjs), `yarn dev` over what a browser asks for (../dev.mjs), so both make the same page.
// A page keeps its place and its addresses: dist/ mirrors src/. Only the stylesheets and scripts it loads get another
// name (after their contents, see _headers), and those are known later than the page: until then their address is a mark,
// `\0css:styles.css\0`, that finish() replaces. Everything about a page but that is worked out in one go, from files
// alone, so pages can be compiled in any order and side by side (pages.mjs).
// Tests: test/build.test.mjs.
import { existsSync, globSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { extname, join, posix, relative, resolve, sep } from 'node:path';
import tailwind from '@tailwindcss/postcss';
import * as esbuild from 'esbuild';
import postcss from 'postcss';
import { inlineIcons } from './icons.mjs';
import { includer } from './include.mjs';
import { elements } from '../links.mjs';
import { isScreenPage, pieces } from './pieces.mjs';
import { decode, EXTERNAL, leftovers, mapCss, mapRefs, namesIn, unescapeHtml } from './refs.mjs';
import { devicesFor, figureDevices, holdScripts, screenDevices } from './screens.mjs';

/** @typedef {'css' | 'js' | 'module'} Kind a stylesheet, a classic script, a module (bundled with what it imports) */
/**
 * @typedef {object} Page
 * @property {string} path from src/, as is every path here
 * @property {string} html with a mark for each stylesheet and script
 * @property {Set<string>} files what it was made of, as absolute paths
 * @property {Map<string, string>} devices the screens it shows, and what each said about its device
 * @property {Set<string>} asked what it shows that was read from other files: counts, uses (pieces.mjs)
 * @property {string} told the answers it was made with
 * @property {Set<string>} assets the files it names that are copied as they are
 * @property {Set<string>} pages the pages it leads to
 * @property {Set<string>} missing the files it names that are not there
 * @property {string[]} problems what must not ship: addresses that lead nowhere, template code left in it
 */
/**
 * @typedef {object} Made a stylesheet or script
 * @property {string} code
 * @property {Set<string>} files what it was made of, as absolute paths
 * @property {boolean} scans whether an edit of any design can change it
 * @property {Set<string>} assets the files its url()s name
 * @property {Set<string>} missing those that are not there
 * @property {string} named the text the files a script loads are named in
 * @property {string[]} problems
 */

export const SCRIPT = /\.(?:[cm]?js|tsx?|jsx)$/i;
const RAW = new Set(['script', 'style']);
const VOID = new Set('area base br col embed hr img input link meta param source track wbr'.split(' '));
const MARK = /\0(css|js|module):([^\0]+)\0/g;
const slashed = (/** @type {string} */ path) => path.split(sep).join('/');

/** a path as an attribute has it */
const address = (/** @type {string} */ path) => encodeURI(path).replace(/[?#]/g, encodeURIComponent).replaceAll('&', '&amp;');

const text = (/** @type {any} */ n) => (n.content ?? []).join('');
/** nodes as HTML: comments are notes for whoever edits the design and do not ship @returns {string} */
const render = (/** @type {any} */ nodes) => {
  let out = '';
  for (const n of nodes ?? []) {
    if (n === null || typeof n !== 'object') {
      if (typeof n === 'number' || (n && !n.startsWith('<!--'))) out += n;
      continue;
    }
    if (n.tag === false) {
      out += render(n.content);
      continue;
    }
    out += `<${n.tag}`;
    for (const [name, value] of Object.entries(n.attrs ?? {})) out += value === true ? ` ${name}` : ` ${name}="${String(value).replaceAll('"', '&quot;')}"`;
    out += '>';
    const tag = n.tag.toLowerCase();
    // the parser takes what follows a <BR> in capitals for its content
    out += RAW.has(tag) ? text(n) : render(n.content);
    if (!VOID.has(tag)) out += `</${n.tag}>`;
  }
  return out;
};

/** @param {string} root the lab @param {{ minify?: boolean }} [options] */
export function compiler(root, { minify = false } = {}) {
  const src = join(root, 'src');
  const parts = includer(src);
  const facts = pieces(root);
  const at = (/** @type {string} */ path) => join(src, path);
  const from = (/** @type {string} */ file) => slashed(relative(src, file));

  /** @type {Map<string, Map<string, boolean>>} */
  const folders = new Map();
  /** what is in a folder, by the exact name: macOS and Windows open a file under any letter case, a web host does not */
  const folder = (/** @type {string} */ path) => {
    if (!folders.has(path)) {
      /** @type {Map<string, boolean>} */
      const names = new Map();
      try {
        for (const e of readdirSync(at(path), { withFileTypes: true }))
          names.set(e.name.normalize(), e.isDirectory() || (e.isSymbolicLink() && statSync(join(at(path), e.name)).isDirectory()));
      } catch {
        // no such folder: nothing in it
      }
      folders.set(path, names);
    }
    return /** @type {Map<string, boolean>} */ (folders.get(path));
  };
  /** 'file', 'folder' or null for a path from src/ */
  const kindOf = (/** @type {string} */ path) => {
    const clean = path.replace(/\/$/, '').normalize();
    if (clean === '.' || clean === '') return 'folder';
    if (clean.startsWith('..')) return null;
    const dir = posix.dirname(clean);
    if (dir !== '.' && kindOf(dir) !== 'folder') return null;
    const isFolder = folder(dir).get(posix.basename(clean));
    return isFolder === undefined ? null : isFolder ? 'folder' : 'file';
  };

  /** what `url` leads to for a page or stylesheet in `dir`, as a path from src/ */
  const relativeTo = (/** @type {string} */ dir, /** @type {string} */ url) => {
    const path = decode(url.split(/[?#]/)[0]);
    return path.startsWith('/') ? path.slice(1) : posix.join(dir, path);
  };

  /** @returns {Page} */
  const page = (/** @type {string} */ path) => {
    const dir = posix.dirname(path);
    /** @type {Page} */
    const made = {
      path,
      html: '',
      files: new Set([at(path)]),
      devices: new Map(),
      asked: new Set(),
      told: '',
      assets: new Set(),
      pages: new Set(),
      missing: new Set(),
      problems: [],
    };
    const wrong = (/** @type {string} */ what) => made.problems.push(`${path}: ${what}`);
    const { nodes, files } = parts.expand(readFileSync(at(path), 'utf8'));
    for (const f of files) made.files.add(f);
    for (const { node } of elements(nodes)) {
      if (!('data-lab-flow' in (node.attrs ?? {}))) continue;
      const list = path.replace(/-flow\.html$/, '.html'); // the page these screens are listed on
      made.files.add(at(list));
      if (!isScreenPage(list) || kindOf(list) !== 'file') {
        made.missing.add(list);
        wrong(`data-lab-flow shows the screens of ${list}, which is not there`);
        continue;
      }
      const shown = parts.expand(readFileSync(at(list), 'utf8'));
      for (const f of shown.files) made.files.add(f);
      node.content = [facts.flow(shown.nodes)];
    }
    const project = facts.devices(made.asked);
    screenDevices(nodes, devicesFor(path.split('/')[0], project));
    made.devices = figureDevices(nodes, src, project);
    const { asked, problems } = facts.fill(nodes, path); // after the devices: it says them
    problems.forEach(wrong);
    for (const what of asked) made.asked.add(what);
    made.told = facts.told(made.asked);
    inlineIcons(nodes);
    holdScripts(nodes);

    // a module becomes one classic script that runs when the page is read, as a module does: from a folder (file://) a
    // browser loads no modules
    const modules = new Set();
    const walk = (/** @type {any[]} */ list) => {
      for (const n of list ?? []) {
        if (n === null || typeof n !== 'object') continue;
        const a = n.attrs;
        if (n.tag === 'script' && a?.type === 'module') {
          if (a.src && !EXTERNAL.test(a.src)) {
            modules.add(relativeTo(dir, a.src));
            delete a.type;
            if (!('async' in a)) a.defer = '';
          } else if (!a.src) {
            name(text(n));
            if (/\bimport\b[^;]*["']\.{0,2}\//.test(text(n)))
              wrong('an inline module that imports a file: put it in a file of its own, <script type="module" src="…">');
          }
        } else if (n.tag === 'script' && !a?.src) name(text(n));
        else if (n.tag === 'style' && /@(?:apply|reference|variant|theme)\b/.test(text(n)))
          wrong('Tailwind’s own rules (@apply, @theme …) in a <style>: they work in a stylesheet only');
        walk(n.content);
      }
    };
    const name = (/** @type {string} */ code) => {
      for (const file of namedIn(code, dir)) made.assets.add(file);
    };
    walk(nodes);

    const html = render(nodes);
    for (const why of leftovers(html)) wrong(why);
    made.html = mapRefs(html, (written, { tag, attr, source }) => {
      const url = unescapeHtml(written).trim();
      const plain = url.split(/[?#]/)[0];
      if (EXTERNAL.test(url) || !plain) return written;
      if (attr === '@import') {
        wrong(`@import "${url}" in a <style>: load the stylesheet with <link rel="stylesheet">`);
        return written;
      }
      const to = relativeTo(dir, url);
      const rest = url.slice(plain.length).replaceAll('&', '&amp;').replaceAll('"', '&quot;');
      const kind = kindOf(to);
      if (kind === 'folder' && kindOf(posix.join(to, 'index.html')) === 'file') made.pages.add(posix.join(to, 'index.html'));
      else if (kind !== 'file') {
        made.missing.add(to);
        wrong(`${url} leads nowhere${to.startsWith('..') ? ': it is outside src/' : ''}`);
      } else if (/\.html$/i.test(to)) made.pages.add(to);
      else if (tag === 'link' && /\.css$/i.test(to)) return `\0css:${to}\0${rest}`;
      else if ((tag === 'script' || (tag === 'link' && /\brel\s*=\s*["']?lab-lazy/.test(source))) && SCRIPT.test(to))
        return `\0${modules.has(to) ? 'module' : 'js'}:${to}\0${rest}`;
      else made.assets.add(to);
      // from the top of the site: that is no place when the page is opened as a file
      return plain.startsWith('/') ? fromTop(dir, to, url) + rest : written;
    });
    return made;
  };

  const fromTop = (/** @type {string} */ dir, /** @type {string} */ to, /** @type {string} */ url) =>
    address(posix.relative(dir, to) || (kindOf(to) === 'folder' ? '.' : posix.basename(to))) + (/^[^?#]*\/(?:[?#]|$)/.test(url) ? '/' : '');

  /** the files of src/ a script of a page in `dir` loads by their name */
  const namedIn = (/** @type {string} */ code, /** @type {string} */ dir) =>
    namesIn(code)
      .map((name) => relativeTo(dir, name))
      .filter((path) => kindOf(path) === 'file');

  const plugin = tailwind({ base: root, optimize: minify && { minify: true } });
  /** the stylesheets made before, by this compiler */
  const styled = new Set();
  /**
   * One stylesheet with what it imports, through Tailwind. `scans`: its classes come from the designs, so any of them
   * can change it.
   * @returns {Promise<Made>}
   */
  const style = async (/** @type {string} */ path) => {
    const file = at(path);
    const run = async () => await postcss([plugin]).process(readFileSync(file, 'utf8'), { from: file, map: false });
    let { css, messages } = await run();
    // of a stylesheet it made before, Tailwind names the imports from before this edit, a removed one too: the second time those of now
    if (styled.has(path)) ({ css, messages } = await run());
    styled.add(path);
    const files = new Set([file, ...messages.filter((m) => m.type === 'dependency').map((m) => resolve(m.file))]);
    const gone = [...files].find((f) => !existsSync(f)); // Tailwind goes on with what it remembers of it
    if (gone) throw new Error(`it imports ${from(gone)}, which is not there`);
    /** @type {Made} */
    const made = { code: '', files, scans: messages.some((m) => m.type === 'dir-dependency'), assets: new Set(), missing: new Set(), named: '', problems: [] };
    const dir = posix.dirname(path);
    made.code = mapCss(css, (url, isImport) => {
      const plain = url.split(/[?#]/)[0];
      if (!plain || EXTERNAL.test(url)) return url;
      const to = relativeTo(dir, url);
      if (isImport) made.problems.push(`${path}: @import of ${url}: write it as @import "${/^\.{0,2}\//.test(url) ? url : `./${url}`}"`);
      else if (kindOf(to) === 'file') made.assets.add(to);
      else {
        made.missing.add(to);
        made.problems.push(`${path}: url(${url}) leads nowhere`);
      }
      return plain.startsWith('/') ? address(posix.relative(dir, to)) + url.slice(plain.length) : url;
    });
    return made;
  };

  /** One script; a module with everything it imports. `named`: the text its file names are read from @returns {Promise<Made>} */
  const script = async (/** @type {string} */ path, /** @type {boolean} */ module) => {
    const file = at(path);
    const made = (/** @type {string} */ code, files = new Set([file]), named = '', problems = /** @type {string[]} */ ([])) => {
      return { code, files, scans: false, assets: new Set(), missing: new Set(), named, problems };
    };
    if (!module) {
      const source = readFileSync(file, 'utf8');
      const loader = /** @type {import('esbuild').Loader} */ (
        extname(path)
          .slice(1)
          .toLowerCase()
          .replace(/^[cm](?=[jt]s$)/, '')
      );
      const plain = !minify && loader === 'js';
      return made(plain ? source : (await esbuild.transform(source, { loader, minify, charset: 'utf8', logLevel: 'silent' })).code, undefined, source);
    }
    const { metafile, outputFiles, warnings } = await esbuild.build({
      absWorkingDir: root,
      entryPoints: [file],
      bundle: true,
      write: false,
      metafile: true,
      format: 'iife',
      platform: 'browser',
      charset: 'utf8',
      logLevel: 'silent',
      minify,
      sourcemap: minify ? false : 'inline',
    });
    // what a script that also runs from a folder cannot do, and esbuild lets pass
    const problems = Object.entries(metafile.inputs).flatMap(([name, { imports }]) =>
      imports
        .filter((i) => i.external && i.kind === 'import-statement')
        .map(
          (i) =>
            `${path}: ${name} imports ${i.path}: add the package with yarn, or load it where it is used, \`await import('${i.path}')\` in an async function`,
        ),
    );
    for (const { location } of warnings.filter((w) => w.id === 'empty-import-meta'))
      problems.push(`${path}: import.meta (${location?.file}:${location?.line}): name a file from the page's folder instead, 'img/one.png'`);
    const files = new Set(Object.keys(metafile.inputs).map((f) => resolve(root, f)));
    const own = [...files].filter((f) => f.startsWith(src + sep) && (SCRIPT.test(f) || /\.json$/i.test(f)));
    return made(outputFiles[0].text, files, own.map((f) => readFileSync(f, 'utf8')).join('\n'), problems);
  };

  /** the page shows without a file that does not compile, and says why; any edit can mend it */
  const orWhy =
    (/** @type {(path: string, module: boolean) => Promise<Made>} */ make) =>
    async (/** @type {string} */ path, module = false) => {
      try {
        return await make(path, module);
      } catch (e) {
        const { errors = [], message } = /** @type {import('esbuild').BuildFailure} */ (e);
        const whys = errors.length
          ? errors.map((x) => `${x.text}${x.location ? ` (${x.location.file}:${x.location.line})` : ''}`)
          : [message.replaceAll(src + sep, '')];
        const problems = whys.map((why) => (why.startsWith(`${path}:`) ? why : `${path}: ${why}`));
        const said = problems.join('\n');
        const code = make === style ? `/* ${said.replaceAll('*/', '')} */` : `console.error(${JSON.stringify(said)});`;
        return { code, files: new Set([at(path)]), scans: true, assets: new Set(), missing: new Set(), named: '', problems };
      }
    };

  /**
   * A page's HTML with the marks replaced.
   * @param {Page} page
   * @param {(kind: Kind, path: string) => Promise<{ path: string, query?: string, named?: string }>} ask the address a stylesheet or script has now
   */
  const finish = async (page, ask) => {
    const dir = posix.dirname(page.path);
    /** @type {Map<string, string>} */
    const names = new Map();
    for (const [mark, kind, path] of new Set([...page.html.matchAll(MARK)])) {
      if (names.has(mark)) continue;
      const { path: to, query = '', named } = await ask(/** @type {Kind} */ (kind), path);
      names.set(mark, address(posix.relative(dir, to)) + query);
      if (named) for (const file of namedIn(named, dir)) page.assets.add(file);
    }
    return page.html.replace(MARK, (mark) => /** @type {string} */ (names.get(mark)));
  };

  return {
    src,
    from,
    kindOf,
    page,
    style: orWhy(style),
    script: orWhy(script),
    finish,
    /** whether what a page shows of other files is still so */
    holds: (/** @type {Page} */ { asked, told }) => !asked.size || facts.told(asked) === told,
    /** files were added, changed or removed: what was remembered of them no longer holds */
    forget() {
      parts.forget();
      facts.forget();
      folders.clear();
    },
  };
}

/** the pages a lab is made of: package.json → source */
export function entries(/** @type {string} */ root) {
  const { source } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  return globSync(/** @type {string[]} */ (source), { cwd: root })
    .map((file) => posix.relative('src', slashed(file)))
    .sort();
}
