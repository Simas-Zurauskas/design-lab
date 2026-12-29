// SYSTEM — `yarn release`: a frozen copy of one feature, and the answer to it.
//   yarn release "<name>" --scope <what>    freeze: build, keep the scoped screens with every file
//                                           they load as releases/<id>/site.zip, write the record
//                                           releases/<id>/release.json, tag the commit release/<id>
//       <what>, from src/, comma-separated:  hifi/index.html            every screen on a canvas page
//                                            "hifi/index.html#Checkout" one group of it, by its title
//                                            hifi/screen-cart.html      single screens
//   yarn release approve <name> --code … --by "Name, role" --how "email of 2 May" [--except <screens>]
//   yarn release refuse <name> --by … --how …      record the answer in releases/<id>/answers.json
//   yarn release status                     approved screens that are no longer what was approved, with the cause
//   yarn release verify                     every record, its code, its archive and its answers (CI runs it)
// The record and what is compared: scripts/release-state.mjs. The tool only prepares an answer's record: a person
// merges it (.github/CODEOWNERS). Tests: test/release.test.mjs.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, posix, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { buildSite } from './build.mjs';
import { help, wrongOption } from './lib/cli.mjs';
import { mapCss, mapRefs, namesIn } from './lib/refs.mjs';
import { zip } from './lib/zip.mjs';
import {
  answerOf,
  canvasPages,
  changesIn,
  checksumOf,
  codeOf,
  count,
  day,
  esc,
  plainCode,
  pruneSheet,
  readFrames,
  readReleases,
  reader,
  sha,
  showCode,
  slug,
  tally,
  leftOut,
} from './release-state.mjs';
import { survey } from './review.mjs';

/** @typedef {import('./release-state.mjs').Release} Release */
/** @typedef {import('./release-state.mjs').Frame} Frame */

/** a problem the person can act on: printed as it is, without a stack */
export class Stop extends Error {}
/** @returns {never} */
const stop = (/** @type {string} */ message) => {
  throw new Stop(message);
};
const plain = (/** @type {string} */ url) => {
  try {
    return decodeURIComponent(url.split(/[?#]/)[0]);
  } catch {
    return url.split(/[?#]/)[0]; // a stray % is part of the name
  }
};
const EXTERNAL = /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i;
const REMOTE = /^(?:https?:)?\/\//i;
const git = (/** @type {string} */ root, /** @type {string[]} */ ...args) => {
  try {
    return execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trimEnd(); // a status line starts with a space
  } catch {
    return null;
  }
};
const find = (/** @type {Release[]} */ releases, /** @type {string | undefined} */ name) =>
  releases.find((r) => r.id === name || r.id === slug(name ?? '') || r.name === name) ??
  stop(
    name
      ? `No release is called "${name}". There ${releases.length === 1 ? 'is' : 'are'}: ${releases.map((r) => r.name).join(', ') || 'none yet'}.`
      : 'Say which release: its name.',
  );
const damageLine = (/** @type {Release} */ r) =>
  `Release "${r.name}" is damaged: ${r.damage?.why}. Restore releases/${r.id} from git${r.damage?.level === 'archive' ? ', or put the archive back' : ''}.`;

// ---------------------------------------------------------------------------------------------------------- scope

/**
 * The screens a scope names, in flow order (the order of their canvas).
 * @param {string} dist a build
 * @param {string} scope
 * @returns {Frame[]}
 */
export function resolveScope(dist, scope) {
  /** @type {Map<string, Frame>} */
  const found = new Map();
  const pages = canvasPages(dist);
  const withScreens = () => pages.filter((p) => readFrames(dist, p).length).join(', ') || 'none';
  /** @type {string[]} */
  const items = [];
  for (const piece of scope.split(',')) {
    const item = piece.trim().replace(/^(?:\.\/)?(?:src\/)?/, '');
    if (!item) continue;
    const path = item.split('#')[0];
    // a comma can stand in a group's title: what names no page belongs to the group before it
    if (items.at(-1)?.includes('#') && !existsSync(join(dist, path)) && !existsSync(join(dist, `${path}.html`)) && !path.endsWith('.html'))
      items.push(`${items.pop()},${piece}`);
    else items.push(item);
  }
  for (const item of items) {
    const [named, group] = /** @type {[string, string | undefined]} */ (item.split(/#(.*)/s, 2));
    const path = existsSync(join(dist, `${named}.html`)) ? `${named}.html` : named; // as `yarn shot` takes them
    if (/(?:^|\/)screen-[^/]*\.html$/.test(path)) {
      if (!existsSync(join(dist, path))) stop(`--scope: there is no screen ${path}.`);
      const shown = pages.filter((p) => posix.dirname(p) === posix.dirname(path)).flatMap((p) => readFrames(dist, p));
      found.set(path, shown.find((f) => f.key === path) ?? { key: path, title: '', group: '', page: '', mode: '' });
      continue;
    }
    const page = path.endsWith('.html') ? path : posix.join(path, 'index.html');
    if (!pages.includes(page)) stop(`--scope: ${page} is not a canvas page. Pages with screens: ${withScreens()}.`);
    let frames = readFrames(dist, page);
    if (group !== undefined) {
      const names = [...new Set(frames.map((f) => f.group).filter(Boolean))];
      const want = group.trim().toLowerCase();
      const hit = [(/** @type {string} */ n) => n === want, (/** @type {string} */ n) => n.startsWith(want), (/** @type {string} */ n) => n.includes(want)]
        .map((test) => names.filter((n) => test(n.toLowerCase())))
        .find((list) => list.length);
      if (hit?.length !== 1)
        stop(
          `--scope: ${hit ? `"${group}" fits more than one group of ${page}` : `${page} has no group "${group}"`}. Its groups: ${names.join(', ') || 'none'}.`,
        );
      frames = frames.filter((f) => f.group === /** @type {string[]} */ (hit)[0]);
    }
    if (!frames.length) stop(`--scope: ${page} shows no screens. Pages with screens: ${withScreens()}.`);
    for (const f of frames) {
      const first = found.get(f.key);
      if (!first) found.set(f.key, f);
      else if (![first.mode, ...(first.modes ?? [])].includes(f.mode)) first.modes = [...(first.modes ?? [first.mode]), f.mode];
    }
  }
  if (!found.size) stop(`Say what to freeze: --scope <canvas page, group or screens>. Pages with screens: ${withScreens()}.`);
  return [...found.values()];
}

// ---------------------------------------------------------------------------------------------------------- the copy

const USER_AGENT = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36'; // a font host picks the file format by it
const LOADING_REL = /\b(?:stylesheet|icon|apple-touch-icon|mask-icon|manifest|preload|modulepreload|lab-lazy)\b/i;
const NAV_TAGS = new Set(['a', 'area', 'form', 'iframe']);
/** @type {Record<string, string>} */
const FONTS = { '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.otf': 'font/otf' };
const TYPES = {
  'text/css': '.css',
  'font/woff2': '.woff2',
  'font/woff': '.woff',
  'font/ttf': '.ttf',
  'image/svg+xml': '.svg',
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/webp': '.webp',
  'text/javascript': '.js',
  'application/javascript': '.js',
};

const FORM_TAG = /<(form|button|input)\b(?:"[^"]*"|'[^']*'|[^>"'])*>/gi;
const attrPattern = (/** @type {string} */ name) => new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i');
const attrOf = (/** @type {string} */ tag, /** @type {string} */ name) => {
  const m = attrPattern(name).exec(tag);
  return m ? (m[1] ?? m[2] ?? m[3]) : undefined;
};
const without = (/** @type {string} */ tag, /** @type {string} */ name) => tag.replace(attrPattern(name), '');

/**
 * The files of the frozen copy: the scoped screens, rewritten so that nothing in them leaves the copy, and every file
 * they load — a file from another host is fetched and kept under `_ext/`. A font goes into the stylesheet that loads
 * it: opened from a folder, a browser may refuse a font file that lies outside the page's own folder.
 * @param {object} o
 * @param {string} o.dist the build the pages are taken from
 * @param {string[]} o.screens their paths
 * @param {string} o.line what every page says about the release, as HTML
 * @param {Map<string, string>} [o.modes] the theme mode a screen opens in, by its path
 * @param {(css: string) => string} [o.prune] takes out of a stylesheet of the lab what these screens cannot use
 * @param {(url: string) => Promise<{ ok: boolean, status: number, headers: { get: (name: string) => string | null }, arrayBuffer: () => Promise<ArrayBuffer> }>} [o.fetch]
 * @returns {Promise<Map<string, Buffer>>} path in the archive → contents
 */
export async function frozenFiles({
  dist,
  screens,
  line,
  modes,
  prune = (css) => css,
  fetch: get = (url) => fetch(url, { headers: { 'user-agent': USER_AGENT } }),
}) {
  /** @type {Map<string, Buffer>} */
  const files = new Map();
  const inScope = new Set(screens);
  /** @type {Map<string, Promise<string>>} */
  const fetched = new Map();
  /** what was fetched from another host, by its path in the copy */
  /** @type {Map<string, Buffer>} */
  const kept = new Map();
  /** another host's file, copied: its path in the archive */
  const remote = (/** @type {string} */ url) => {
    const address = new URL(url.startsWith('//') ? `https:${url}` : url).href;
    if (!fetched.has(address))
      fetched.set(
        address,
        (async () => {
          let response;
          try {
            response = await get(address);
          } catch (e) {
            stop(
              `Could not copy ${address} into the release (${e instanceof Error ? e.message : e}). A frozen page must not depend on another site: check the connection, or take the file into the lab.`,
            );
          }
          if (!response.ok)
            stop(`Could not copy ${address} into the release (the site answered ${response.status}). A frozen page must not depend on another site.`);
          const type = (response.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
          const { hostname, pathname } = new URL(address);
          const ext = /** @type {Record<string, string>} */ (TYPES)[type] ?? (/^\.\w{1,5}$/.test(extname(pathname)) ? extname(pathname) : '.bin');
          const path = `_ext/${hostname.replace(/[^\w.-]/g, '_')}/${sha(address).slice(0, 12)}${ext}`;
          let body = Buffer.from(await response.arrayBuffer());
          if (ext === '.css') body = Buffer.from(await css(body.toString('utf8'), path, address));
          kept.set(path, body);
          return path;
        })(),
      );
    return /** @type {Promise<string>} */ (fetched.get(address));
  };
  const from = (/** @type {string} */ file, /** @type {string} */ to) => posix.relative(posix.dirname(file), to) || posix.basename(to);
  const inline = (/** @type {string} */ path, /** @type {Buffer} */ data) => `data:${FONTS[extname(path).toLowerCase()]};base64,${data.toString('base64')}`;
  /** the fetched files that only a stylesheet named, as fonts: they live in the stylesheet, not in the copy */
  const inlined = new Set();
  /** a stylesheet with everything it loads brought along; `base` is its address when it came from another host */
  const css = async (/** @type {string} */ text, /** @type {string} */ file, /** @type {string} */ base) => {
    /** @type {Map<string, string>} */
    const moved = new Map();
    /** @type {Set<string>} */
    const named = new Set();
    mapCss(text, (url) => (named.add(url), url));
    for (const url of named) {
      if (/^(?:data:|#)/i.test(url)) continue;
      if (base || REMOTE.test(url)) {
        const path = await remote(base ? new URL(url, base).href : url);
        if (!(extname(path) in FONTS)) moved.set(url, from(file, path));
        else {
          moved.set(url, inline(path, /** @type {Buffer} */ (kept.get(path))));
          inlined.add(path);
        }
      } else if (!EXTERNAL.test(url)) {
        const path = posix.normalize(posix.join(posix.dirname(file), plain(url)));
        if (extname(path).toLowerCase() in FONTS && existsSync(join(dist, path))) moved.set(url, inline(path, readFileSync(join(dist, path))));
        else await local(path);
      }
    }
    return mapCss(text, (url) => moved.get(url) ?? url);
  };
  /** one of the build's own files, with what it loads */
  const local = async (/** @type {string} */ path) => {
    if (files.has(path) || path.endsWith('.html')) return;
    const file = join(dist, path);
    if (!existsSync(file) || !statSync(file).isFile()) stop(`${path} is loaded by a frozen screen and is not in the build.`);
    files.set(path, readFileSync(file));
    if (/\.css$/i.test(path)) files.set(path, Buffer.from(await css(prune(readFileSync(file, 'utf8')), path, '')));
  };

  for (const key of screens) {
    const dir = posix.dirname(key);
    const html = readFileSync(join(dist, key), 'utf8');
    const target = (/** @type {string} */ url) => posix.normalize(posix.join(dir, plain(url)));
    /** @type {{ url: string, path: Promise<string> }[]} */
    const copies = [];
    /** @type {string[]} */
    const loads = [];
    let page = mapRefs(html, (url, at) => {
      if (/\bdata-lab-gallery\b/.test(at.source)) return from(key, 'index.html'); // ‹ Gallery: the copy's own entry page
      if (NAV_TAGS.has(at.tag) && (at.attr === 'href' || at.attr === 'src')) {
        if (at.tag === 'iframe' && REMOTE.test(url))
          stop(`${key} shows a page of another site in a frame (${url}). That cannot be frozen: take it out, or leave this screen out of the release.`);
        // a link: inside the copy it works, to anything else of the lab it does nothing (the record lists it)
        return EXTERNAL.test(url) || url.startsWith('#') || inScope.has(target(url)) ? url : '#';
      }
      if (at.tag === 'link' && !LOADING_REL.test(/\brel\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/i.exec(at.source)?.[1] ?? '')) return url;
      if (REMOTE.test(url)) {
        copies.push({ url, path: remote(url) });
        return `\u0000${copies.length - 1}\u0000`;
      }
      if (!EXTERNAL.test(url) && !url.startsWith('#') && url.split(/[?#]/)[0]) loads.push(target(url));
      return url;
    });
    for (const path of loads) await local(path);
    // what a script loads later is named in its own text, nowhere else
    const code = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script/gi)].map((m) => m[1]);
    for (const path of loads) if (path.endsWith('.js')) code.push(String(files.get(path)));
    for (const path of namesIn(code.join('\n')).map(target)) if (!path.startsWith('..') && existsSync(join(dist, path))) await local(path);
    for (const [i, copy] of copies.entries()) {
      const path = await copy.path;
      inlined.delete(path); // a page names it too: it stays a file
      page = page.replace(`\u0000${i}\u0000`, () => from(key, path));
    }
    // a form that leaves the copy does nothing: method="dialog" outside a dialog sends nothing and opens nothing
    page = page.replace(FORM_TAG, (tag, name) => {
      const attr = name.toLowerCase() === 'form' ? 'action' : 'formaction';
      const to = attrOf(tag, attr);
      if (!to || EXTERNAL.test(to) || to.startsWith('#') || inScope.has(target(to))) return tag;
      const method = attr === 'action' ? 'method' : 'formmethod';
      return without(without(tag, attr), method).replace(/^<[\w-]+/, (open) => `${open} ${method}="dialog"`);
    });
    const mode = modes?.get(key);
    if (mode) {
      const html = /<html\b[^>]*>/i.exec(page)?.[0];
      const opened = `${without(html ?? '<html>', 'data-theme').slice(0, -1)} data-theme="${esc(mode)}">`;
      page = html ? page.replace(html, () => opened) : page.replace(/^(?:\s*<!doctype[^>]*>)?/i, (start) => start + opened);
    }
    // a hint to connect to another host early is a request to it too
    page = page.replace(/<link\b[^>]*>/gi, (tag) => (/\brel\s*=\s*["']?[^"'>]*\b(?:preconnect|dns-prefetch)\b/i.test(tag) ? '' : tag));
    // the release's name and date, in the bar a screen shows when it is opened on its own
    const bar = /<[a-z][^>]*\sdata-lab-bar\b[^>]*>/i.exec(page);
    page = bar ? page.replace(bar[0], () => bar[0] + line) : page + line;
    files.set(key, Buffer.from(page));
  }
  for (const [path, body] of kept) if (!inlined.has(path)) files.set(path, body);
  return files;
}

/** every ref of the copy's pages that still leaves it, or names a file it does not hold: must be empty */
export function leaks(/** @type {Map<string, Buffer>} */ files) {
  /** @type {string[]} */
  const out = [];
  for (const [key, data] of files) {
    if (!key.endsWith('.html')) continue;
    mapRefs(data.toString('utf8'), (url, at) => {
      const nav = NAV_TAGS.has(at.tag) && (at.attr === 'href' || at.attr === 'src');
      const hint = at.tag === 'link' && !LOADING_REL.test(at.source);
      const path = url.split(/[?#]/)[0];
      if (REMOTE.test(url) ? !nav && !hint : !EXTERNAL.test(url) && path && !files.has(posix.normalize(posix.join(posix.dirname(key), plain(url)))))
        out.push(`${key} → ${url}`);
      return url;
    });
  }
  return out;
}

const ENTRY_CSS = `
:root{color-scheme:light dark;--bg:#f3f4f6;--surface:#fff;--line:#d1d5db;--text:#111827;--muted:#4b5563;--focus:#2563eb}
@media (prefers-color-scheme:dark){:root{--bg:#0f1115;--surface:#181b21;--line:#3a404b;--text:#e8eaed;--muted:#aab1bc;--focus:#60a5fa}}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--text);font:16px/1.5 ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;-webkit-font-smoothing:antialiased}
main{max-width:672px;margin:0 auto;padding:48px 20px 96px}
h1{margin:0;font-size:28px;line-height:1.2;letter-spacing:-.01em;overflow-wrap:anywhere}
h2{margin:40px 0 12px;font-size:15px;line-height:1.4;font-weight:600;color:var(--muted)}
p{margin:8px 0 0;max-width:60ch}
.code{font-variant-numeric:tabular-nums;font-weight:600;white-space:nowrap}
.note{color:var(--muted);font-size:15px}
ol{margin:0;padding:0;list-style:none;border:1px solid var(--line);border-radius:12px;background:var(--surface);overflow:hidden;counter-reset:n}
li{counter-increment:n}
li+li{border-top:1px solid var(--line)}
li>a{display:flex;align-items:baseline;gap:12px;min-height:52px;padding:14px 16px;color:inherit;text-decoration:none}
li>a::before{content:counter(n);flex:none;min-width:1.5em;color:var(--muted);font-variant-numeric:tabular-nums}
li>a>span:first-of-type{flex:1;min-width:0;font-weight:600;overflow-wrap:anywhere}
li>a>span+span{flex:none;color:var(--muted);font-size:14px}
li>a:hover>span:first-of-type{text-decoration:underline}
li>a:focus-visible{outline:2px solid var(--focus);outline-offset:-2px;border-radius:12px}
li>ul{margin:-6px 0 0;padding:0 16px 14px calc(16px + 1.5em + 12px);list-style:none;color:var(--muted);font-size:15px}
li>ul>li{counter-increment:none}
li>ul>li+li{border:0;margin-top:2px}
`.replace(/\n/g, '');

/**
 * The page a frozen copy opens on: its name, date and code, its screens in flow order, and what changed in each since
 * the release that last approved it. It stands alone: no file of the lab, nothing from another host.
 * @param {Record<string, any>} record
 * @param {ReturnType<typeof changesIn>} changes
 */
export function entryPage(record, changes) {
  const compared = changes.filter((c) => c.base);
  const bases = [...new Set(compared.map((c) => c.base))];
  const since = !compared.length
    ? ''
    : `<p>Compared with ${bases.map((b) => `${esc(b?.name)}, approved on ${day(String(b && answerOf(b)?.date))}`).join(', and ')}: ${tally(changes)}.${leftOut(changes) && ` ${esc(leftOut(changes))}`}</p>`;
  const groups = [...new Set(changes.map((c) => c.screen.group ?? ''))];
  const mark = (/** @type {(typeof changes)[number]} */ c) =>
    c.state === 'changed' ? 'Changed' : c.state === 'same' ? 'Same as before' : c.shown ? 'Not approved before' : compared.length ? 'New' : '';
  const list = groups
    .map((group) => {
      const items = changes
        .filter((c) => (c.screen.group ?? '') === group)
        .map(
          (c) =>
            `<li><a href="${esc(encodeURI(c.screen.path))}"><span>${esc(c.screen.title)}</span>${mark(c) ? `<span>${mark(c)}</span>` : ''}</a>${c.why.length ? `<ul>${c.why.map((w) => `<li>${esc(w)}</li>`).join('')}</ul>` : ''}</li>`,
        );
      return `<h2>${esc(group || 'Screens')}</h2><ol>${items.join('')}</ol>`;
    })
    .join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${esc(record.name)}</title><style>${ENTRY_CSS}</style></head><body><main><h1>${esc(record.name)}</h1><p>Frozen on ${day(record.date)}. Release code <span class="code">${showCode(record.code)}</span>.</p><p class="note">These pages stay as they are. Quote the code when you answer, so the answer is tied to exactly what you saw.</p>${since}${list}</main></body></html>\n`;
}

// ---------------------------------------------------------------------------------------------------------- freeze

/**
 * `yarn release "<name>" --scope …`. Everything is checked before anything is written; the tag comes last.
 * @param {object} o
 * @param {string} o.root the lab (the top of its git repository)
 * @param {string} o.name
 * @param {string} o.scope
 * @param {Date} [o.now]
 * @param {(dist: string) => number | Promise<number>} [o.build] builds the lab into `dist`: how many problems it has
 * @param {Parameters<typeof frozenFiles>[0]['fetch']} [o.fetch]
 */
export async function freeze({ root, name, scope, now = new Date(), build = async (dist) => (await buildSite(dist)).problems.length, fetch: get }) {
  const id = slug(name ?? '');
  if (!id) stop('Give the release a name: yarn release "Checkout, round 2" --scope hifi/index.html');
  if (!scope) stop('Say what to freeze: --scope <a canvas page, "page#Group" or screens>, for example --scope hifi/index.html');
  const top = git(root, 'rev-parse', '--show-toplevel');
  if (!top || realpathSync(top) !== realpathSync(root)) stop('A release tags a commit, and this folder is not the top of a git repository.');
  const releases = readReleases(root);
  const broken = releases.find((r) => r.damage);
  if (broken) stop(damageLine(broken));
  const tag = `release/${id}`;
  if (existsSync(join(root, 'releases', id)) || git(root, 'rev-parse', '--verify', '--quiet', `refs/tags/${tag}`))
    stop(`A release called "${name}" exists already (releases/${id}). A release never changes: give this one a new name.`);
  const dirty = (git(root, 'status', '--porcelain') ?? '')
    .split('\n')
    .filter(Boolean)
    .map((l) => l.slice(3));
  if (dirty.length)
    stop(
      dirty.every((f) => f.startsWith('releases/'))
        ? `The last release or answer is not committed yet (${dirty[0]}). Commit it, then run this again.`
        : `There are changes that are not committed (${count(dirty.length, 'file')}, for example ${dirty.find((f) => !f.startsWith('releases/'))}). A release freezes one commit: commit them, then run this again.`,
    );
  const commit = git(root, 'rev-parse', 'HEAD') ?? stop('There is no commit yet: commit the designs, then run this again.');

  const work = join(root, '.dev', 'release');
  rmSync(work, { recursive: true, force: true });
  try {
    const dist = join(work, 'dist');
    if (await build(dist)) stop('The designs do not build, so nothing was frozen. Run yarn build to see why.');
    const frames = resolveScope(dist, scope);
    const src = join(root, 'src');
    const read = reader(dist, src);
    const paths = new Set(frames.map((f) => f.key));
    const screens = frames.map((frame) => {
      const state = read.screen(frame.key) ?? stop(`${frame.key} was not built.`);
      const local = (/** @type {string | null} */ to) => !!to && !EXTERNAL.test(to);
      return {
        ...state,
        page: frame.page,
        group: frame.group,
        ...(frame.mode && { mode: frame.mode }), // the frozen page opens in the mode the canvas shows it in
        // links that leave the release: they do nothing in the frozen pages
        outside: state.links.filter((l) => local(l.to) && !paths.has(String(l.to).split(/[?#]/)[0])).map((l) => ({ label: l.label, to: l.to })),
      };
    });
    /** @type {Record<string, any>} */
    const record = {
      format: 1,
      id,
      name,
      date: now.toISOString(),
      tag,
      commit,
      scope,
      screens,
      parts: Object.fromEntries(Object.entries(read.parts).sort(([a], [b]) => a.localeCompare(b))),
      tokens: read.tokens,
    };
    record.code = codeOf(record);
    const self = /** @type {Release} */ ({ id, dir: join(root, 'releases', id), name, date: record.date, record, answers: [], damage: null });
    const line = `<span class="lab-release" data-lab-release>${esc(name)} · frozen ${day(record.date)} · code ${showCode(record.code)}</span>`;
    const needs = [...paths].map((key) => ({ key, ...read.needs(key) }));
    const foreign = needs.filter((n) => n.foreign).map((n) => screens.find((s) => s.path === n.key)?.title ?? n.key);
    const files = await frozenFiles({
      dist,
      screens: [...paths],
      line,
      modes: new Map(frames.map((f) => [f.key, f.mode])),
      prune: foreign.length ? undefined : (css) => pruneSheet(css, needs),
      fetch: get,
    });
    files.set('index.html', Buffer.from(entryPage(record, changesIn(self, releases, { client: true }))));
    if (existsSync(join(dist, '_headers'))) files.set('_headers', readFileSync(join(dist, '_headers')));
    const left = leaks(files);
    if (left.length) stop(`The frozen copy would still load files it does not hold:\n  ${left.join('\n  ')}`);
    const archive = zip(
      [...files].sort(([a], [b]) => (a === 'index.html' ? -1 : b === 'index.html' ? 1 : a.localeCompare(b))).map(([path, data]) => ({ name: path, data })),
    );
    record.archive = { file: 'site.zip', sha256: sha(archive), bytes: archive.length };
    record.checksum = checksumOf(record);

    mkdirSync(self.dir, { recursive: true });
    writeFileSync(join(self.dir, 'site.zip'), archive);
    writeFileSync(join(self.dir, 'release.json'), `${JSON.stringify(record, null, 2)}\n`);
    try {
      execFileSync('git', ['tag', '-a', tag, '-m', `${name} (release code ${showCode(record.code)})`, commit], {
        cwd: root,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    } catch (e) {
      rmSync(self.dir, { recursive: true, force: true });
      stop(`git could not tag the commit, so nothing was frozen: ${String(/** @type {any} */ (e).stderr ?? e).trim()}`);
    }
    return { id, record, files: [...files.keys()], foreign, several: frames.filter((f) => f.modes) };
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

// ---------------------------------------------------------------------------------------------------------- answers

/**
 * `yarn release approve|refuse`: adds the answer to releases/<id>/answers.json. An approval needs its evidence: the
 * code the person quoted, who they are and where they said it.
 * @param {object} o
 * @param {string} o.root
 * @param {'approved' | 'refused'} o.answer
 * @param {string} [o.name]
 * @param {string} [o.code]
 * @param {string} [o.by]
 * @param {string} [o.how]
 * @param {string} [o.except] comma-separated screens: a path, a file name, a slug or a title
 * @param {Date} [o.now]
 */
export function recordAnswer({ root, answer, name, code, by, how, except, now = new Date() }) {
  const releases = readReleases(root);
  const release = find(releases, name);
  if (release.damage) stop(damageLine(release));
  const record = /** @type {Record<string, any>} */ (release.record);
  const said = (/** @type {string | undefined} */ v) => !!v && v.trim().length > 1;
  if (!said(by) || !said(how)) stop(`An answer is recorded with who gave it and where: --by "Name, role" --how "email of 2 May".`);
  if (answer === 'approved' && !said(code))
    stop(`An approval quotes the release code: --code <the code the person quoted>. Without it nobody can tell what they approved.`);
  if (code !== undefined && plainCode(code) !== plainCode(record.code))
    stop(`The code ${code} is not the code of "${release.name}" (${showCode(record.code)}): the person answered about something else.`);
  const screens = /** @type {import('./release-state.mjs').Screen[]} */ (record.screens);
  const left = (except ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((want) => {
      const w = want.toLowerCase().replace(/^src\//, '');
      const hit = screens.filter((s) =>
        [s.path, posix.basename(s.path), posix.basename(s.path, '.html').replace(/^screen-/, ''), s.title].some((n) => n.toLowerCase() === w),
      );
      return hit.length === 1
        ? hit[0].path
        : stop(
            `--except ${want}: ${hit.length ? 'more than one screen fits' : 'not a screen of this release'}. Its screens: ${screens.map((s) => s.path).join(', ')}.`,
          );
    });
  if (answer === 'refused' && left.length) stop('--except belongs to an approval: a refusal covers the whole release.');
  const entry = {
    answer,
    ...(code === undefined ? {} : { code: showCode(code) }),
    by: String(by).trim(),
    how: String(how).trim(),
    date: now.toISOString(),
    except: [...new Set(left)],
  };
  writeFileSync(join(release.dir, 'answers.json'), `${JSON.stringify([...release.answers, entry], null, 2)}\n`);
  const newer = releases.filter((r) => r.date > release.date && r.record?.screens.some((/** @type {any} */ s) => screens.some((mine) => mine.path === s.path)));
  const owners = join(root, '.github', 'CODEOWNERS');
  return {
    release,
    entry,
    notes: [
      newer.length ? `A newer release covers some of these screens (${newer.map((r) => r.name).join(', ')}): their status follows the newest release.` : '',
      !existsSync(owners) || /@REPLACE-WITH-OWNER\b/.test(readFileSync(owners, 'utf8'))
        ? 'No owner is set in .github/CODEOWNERS yet: until one is, anyone who can push can merge an answer.'
        : '',
    ].filter(Boolean),
  };
}

// ---------------------------------------------------------------------------------------------------------- command

/** the command: `print` gets each line it says; returns the exit status, throws `Stop` on a problem to act on */
export async function main(/** @type {string[]} */ argv, /** @type {string} */ root, /** @type {(line: string) => void} */ print = console.log) {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      scope: { type: 'string' },
      code: { type: 'string' },
      by: { type: 'string' },
      how: { type: 'string' },
      except: { type: 'string' },
    },
  });
  const [first, second] = positionals;
  if (first === 'verify') {
    const releases = readReleases(root);
    for (const r of releases)
      print(r.damage ? `✗ ${damageLine(r)}` : `✓ ${r.name} · ${showCode(r.record?.code)} · ${count(r.record?.screens.length, 'screen')}`);
    if (!releases.length) print('No releases yet.');
    return releases.some((r) => r.damage) ? 1 : 0;
  }
  if (first === 'approve' || first === 'refuse') {
    // the first word alone may be another release, and a refusal is recorded without a code that would tell
    if (positionals.length > 2) stop(`One name, in quotes: yarn release ${first} "${positionals.slice(1).join(' ')}" …`);
    const { release, entry, notes } = recordAnswer({ root, answer: first === 'approve' ? 'approved' : 'refused', name: second, ...values });
    const titles = entry.except.map((k) => release.record?.screens.find((/** @type {any} */ s) => s.path === k).title);
    print(
      `${release.name}: ${first === 'approve' ? 'approved' : 'changes asked'} by ${entry.by} (${entry.how})${titles.length ? `, except ${titles.join(', ')}` : ''}.`,
    );
    print(`Recorded in releases/${release.id}/answers.json. It counts once it is merged: commit it on a branch and open a pull request for a person to merge.`);
    for (const note of notes) print(note);
    return 0;
  }
  if (first === 'status') {
    const work = join(root, '.dev', 'status');
    try {
      // its own build, so the answer is about the files as they are now, not about the last yarn build
      if ((await buildSite(join(work, 'dist'))).problems.length) stop('The designs do not build. Run yarn build to see why.');
      const { releases, screens } = survey(root, join(work, 'dist'));
      for (const r of releases.filter((r) => r.damage)) print(`✗ ${damageLine(r)}`);
      const changed = screens.filter((s) => s.status === 'changed');
      const approved = screens.filter((s) => s.status === 'approved').length;
      if (!changed.length) print(`No approved screen has changed (${approved} approved).`);
      else {
        print(`${count(changed.length, 'approved screen')} changed since approval (${approved} still as approved):\n`);
        for (const s of changed) print(`${s.state.title} (${s.key}), compared with ${s.release?.name}\n${s.why.map((w) => `  ${w}`).join('\n')}\n`);
      }
      return 0; // a design that moved on is not a failure: the answer is what was printed
    } finally {
      rmSync(join(work, 'dist'), { recursive: true, force: true });
    }
  }
  if (positionals.length > 1) stop(`One name, in quotes: yarn release "${positionals.join(' ')}" --scope …`);
  const { id, record, files, foreign, several } = await freeze({ root, name: first, scope: values.scope ?? '' });
  const outside = record.screens.flatMap((/** @type {any} */ s) => s.outside.map((/** @type {any} */ l) => `${s.title} → “${l.label}”`));
  print(`${record.name}: ${count(record.screens.length, 'screen')} frozen, code ${showCode(record.code)}`);
  print(`  releases/${id}/release.json   the record`);
  print(
    `  releases/${id}/site.zip       the frozen pages, ${count(files.length, 'file')}, ${Math.ceil(record.archive.bytes / 1024)} KB: unzip and open index.html`,
  );
  print(`  tag ${record.tag}   the source of these pages`);
  if (outside.length)
    print(
      `${count(outside.length, 'link')} to pages outside the release ${outside.length === 1 ? 'does' : 'do'} nothing in the frozen pages: ${outside.join(', ')}`,
    );
  const modes = record.screens.filter((/** @type {any} */ s) => s.mode);
  if (modes.length) print(`Opened in the mode of the canvas: ${modes.map((/** @type {any} */ s) => `${s.title} (${s.mode})`).join(', ')}`);
  for (const f of several)
    print(
      `${f.title} is on the canvas in several modes (${f.modes?.map((m) => m || 'as written').join(', ')}): the frozen page opens in the first, its Mode switch has the others.`,
    );
  if (foreign.length)
    print(
      `${foreign.join(', ')}: a script of another site may use any style, so the copy holds the lab's whole stylesheet, unreleased parts too. Look before you send it.`,
    );
  print(`Next: commit releases/${id}, then push it with the tag (git push origin HEAD ${record.tag}).`);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  help(import.meta.url);
  try {
    process.exit(await main(process.argv.slice(2), join(dirname(fileURLToPath(import.meta.url)), '..')));
  } catch (e) {
    if (!(e instanceof Stop) && !wrongOption(e)) throw e;
    console.error(`✗ ${/** @type {Error} */ (e).message}${wrongOption(e) ? '\n  The commands: README.md, "Releases and approval"' : ''}`);
    process.exit(1);
  }
}
