// SYSTEM — `yarn links`: the link map of every section with screens, read straight from the screens' markup. A
// screen's <a href> is the ONLY link data there is: clicking it, its hotspot outline and its flow line on the
// canvas all come from that same attribute — nothing is defined twice.
//   → goes to a screen       <a href="screen-05.html">
//   ◦ changes the UI         <button aria-pressed> / role="radio" / a <button popovertarget> or <button commandfor> that opens an
//                            overlay on the same screen (see src/_lab/screen/interact.js)
//   · does nothing yet       <a href="#"> (placeholder) / a plain <button> — not clickable in the lab
// Each screen and each section page (index.html, round-*.html: canvases, sheets, their boards) is expanded by the
// build's own code — scripts/lib/include.mjs — so an <include>'s locals, {{ expressions }}, <if> / <each> resolve exactly as they do in dist/, and comments, quoting and entities count the way the build counts
// them; the checks read the expanded page. Fails (exit 1) on:
//   - a link or a form to a page that doesn't exist, or whose name differs in letter case (a web host is strict about it);
//   - a link, button, field, role="button" or role="switch" with no accessible name (AGENTS.md rule 4);
//   - a caption or frame title out of step with the screen's <title>;
//   - a data-lab-device that src/_lab/core/tokens.css does not have, or a "free" one without its size;
//   - a data-lab-devices with a name that is no device;
//   - a data-lab-mode that no --theme-modes under src/ names;
//   - a button for a popover or a dialog that is not on the page, or that it cannot open;
//   - a page the build can't expand (a throwing expression), and a screen-*.html in a subfolder, which is never built.
// Also lists placeholders, screens nothing links to, pages with a script of their own and screens on no canvas. `--json` prints the map as JSON.
// Tests: test/links.test.mjs.
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname, resolve, relative, basename, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { readArgs } from './lib/cli.mjs';
import { includer } from './lib/include.mjs';
import { unescapeHtml as decode } from './lib/refs.mjs';

// the devices a frame can have: the names core/tokens.css gives a size
export const DEVICES = [...readFileSync(new URL('../src/_lab/core/tokens.css', import.meta.url), 'utf8').matchAll(/^\[data-lab-device="([\w-]+)"\]/gm)].map(
  (m) => m[1],
);
/** what is wrong with an element's data-lab-device, if anything */
const deviceProblem = ({ 'data-lab-device': device, style = '' }) => {
  if (!DEVICES.includes(device)) return `data-lab-device="${device}" is no device — there is ${DEVICES.join(', ')}`;
  const sized = ['w', 'h'].every((side) => new RegExp(`--lab-device-${side}\\s*:\\s*[\\d.]+px`).test(style));
  return device === 'free' && !sized ? 'data-lab-device="free" needs its size: style="--lab-device-w: 1200px; --lab-device-h: 630px"' : null;
};

/** what is wrong with a list of devices — data-lab-devices, or --devices in theme.css (scripts/lib/screens.mjs) */
export const devicesProblem = (/** @type {string} */ said) => {
  const list = said.trim().split(/\s+/).filter(Boolean);
  const wrong = list.find((d) => d === 'free' || !DEVICES.includes(d));
  if (wrong) return `"${wrong}" is no device — there is ${DEVICES.filter((d) => d !== 'free').join(', ')}`;
  return list.length ? null : 'no device named';
};

/** what is wrong with a button that opens or closes an overlay — `popovertarget`, or `commandfor` + `command` */
const overlayProblem = ({ tag, attrs: a }, byId) => {
  const by = 'popovertarget' in a ? 'popovertarget' : 'commandfor';
  const at = `${by}="${a[by]}"`;
  const target = byId.get(a[by]);
  const command = a.command ?? '';
  if (tag !== 'button' && !(tag === 'input' && by === 'popovertarget')) return `${at} works on a <button> only, not on <${tag}>`;
  if (!target) return `${at} opens nothing: no element on this page has that id`;
  if (by === 'commandfor' && command.startsWith('--')) return null; // for the page's own script
  if (by === 'popovertarget' || /^(toggle|show|hide)-popover$/.test(command))
    return 'popover' in (target.attrs ?? {}) ? null : `${at} opens nothing: <${target.tag} id="${a[by]}"> has no popover attribute`;
  if (!/^(show-modal|close|request-close)$/.test(command)) return `${at} needs command="show-modal" or "close" (a <dialog>), or "toggle-popover"`;
  return target.tag === 'dialog' ? null : `${at} opens nothing: command="${command}" is for a <dialog>, not for <${target.tag}>`;
};

/** the theme modes the designs under `src` have: what their stylesheets call --theme-modes (src/_lab/mode/mode.js) */
const themeModes = (src) =>
  new Set(
    readdirSync(src, { recursive: true, encoding: 'utf8' })
      .filter((f) => f.endsWith('.css') && !f.startsWith('_lab'))
      .map((f) => readFileSync(join(src, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, ''))
      .flatMap((css) => [...css.matchAll(/--theme-modes\s*:([^;}]*)/g)].flatMap((m) => m[1].trim().split(/\s+/)))
      .filter(Boolean),
  );

export const isElement = (n) => n !== null && typeof n === 'object';
const isMarkup = (n) => typeof n === 'string' && n.startsWith('<!'); // a comment or the doctype — not text

const NOTE = '_lab/kit/note.html'; // a state in a note names the screen that draws it: a link of the design

/**
 * A page of `src` as the build expands it (scripts/lib/include.mjs), but for this: lab chrome (`_lab/…`, the notes aside) is left out —
 * its links (‹ Gallery …) aren't part of any design — and so is a part that doesn't exist (the build fails on that
 * itself, and on locals that are not JSON: `yarn verify` names the line). Icons are not drawn: an icon-only control is named by its data-lucide.
 * @returns {(file: string) => any[]}
 */
export const expander = (src) => {
  const parts = includer(src, { skip: (path) => (path.startsWith('_lab/') && path !== NOTE) || !existsSync(join(src, path)), lenient: true });
  return (file) => parts.expand(readFileSync(file, 'utf8')).nodes;
};

/** every element under `nodes`, with its ancestors */
export function* elements(nodes, ancestors = []) {
  for (const n of nodes ?? []) {
    if (!isElement(n)) continue;
    yield { node: n, ancestors };
    yield* elements(n.content, [...ancestors, n]);
  }
}
const textOf = (nodes) =>
  (nodes ?? [])
    .map((n) => (isElement(n) ? textOf(n.content) : isMarkup(n) ? ' ' : decode(n)))
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();

/** the name an element gives by itself or through what is in it: aria-label, alt, its text, then title */
const spoken = (n) => {
  const a = n.attrs ?? {};
  const inside = () =>
    (n.content ?? [])
      .map((c) => (isElement(c) ? spoken(c) : isMarkup(c) ? '' : decode(c)))
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
  return decode(a['aria-label'] ?? '').trim() || decode(a.alt ?? '').trim() || inside() || decode(a.title ?? '').trim();
};
// the parsing helpers, for the scripts that read screens the same way (scripts/release-state.mjs)
export { decode, isMarkup, textOf };

/** what a link or control is called — and whether it has an accessible name at all */
const nameOf = (n, label = '') => {
  if (n.attrs?.['aria-labelledby']) return { label: `[labelled by #${n.attrs['aria-labelledby']}]`, named: true };
  const text = n.attrs?.['aria-label']?.trim() ? spoken(n) : label || spoken(n);
  if (text) return { label: `"${text.length > 32 ? `${text.slice(0, 31)}…` : text}"`, named: true };
  const icon = [...elements(n.content)].find(({ node }) => node.attrs?.['data-lucide'])?.node.attrs['data-lucide'];
  return { label: icon ? `[icon ${icon}]` : `[<${n.tag}> with no label]`, named: false, icon };
};
/** a form field: named by its <label> too, by what it says on a button, and in the end by its placeholder */
const fieldName = (node, ancestors, labels) => {
  const a = node.attrs ?? {};
  const type = (a.type ?? '').toLowerCase();
  const said = /^(submit|reset|button)$/.test(type) ? a.value || (type === 'button' ? '' : type) : '';
  const around = ancestors.find((p) => p.tag === 'label');
  return nameOf({ ...node, content: [] }, labels.get(a.id) || (around && spoken(around)) || decode(said || a.title || a.placeholder || ''));
};

/** one page, expanded the way the build expands it: its title, links, forms, controls (buttons, toggles, choices, fields),
 * radio groups, frames — or, when the build can't expand it either (bad locals JSON, a throwing expression), `error` */
export function readPage(file, src, expand = expander(src), visit = /** @type {((all: any[]) => void) | null} */ (null)) {
  let tree;
  try {
    tree = expand(file);
  } catch (e) {
    const error = String(e?.message ?? e).split('\n')[0];
    return { file: basename(file), title: basename(file), links: [], forms: [], controls: [], groups: [], frames: [], modes: [], wrong: [], error };
  }
  const all = [...elements(tree)];
  visit?.(all);
  const title = textOf(all.find(({ node }) => node.tag === 'title')?.node.content) || basename(file);
  const byId = new Map(all.filter(({ node }) => node.attrs?.id).map(({ node }) => [node.attrs.id, node]));
  const labels = new Map(all.filter(({ node }) => node.tag === 'label' && node.attrs?.for).map(({ node }) => [node.attrs.for, spoken(node)]));
  const links = [];
  const forms = [];
  const controls = [];
  const groups = [];
  const modes = []; // the theme modes its frames are asked to wear
  const wrong = []; // mistakes an element shows by itself: [a piece of its text, what is wrong]
  for (const { node, ancestors } of all) {
    const a = node.attrs ?? {};
    const disabled = 'disabled' in a || a['aria-disabled'] === 'true';
    if (node.tag === 'a') {
      const nav = ancestors.find((p) => p.tag === 'nav');
      // a tab bar marks the tab you are on; a nav bar (back, title, actions) is a <nav> too
      const tab = !!nav && [...elements(nav.content)].some((e) => 'aria-current' in (e.node.attrs ?? {}));
      links.push({ href: a.href && decode(a.href), nav: tab, ...nameOf(node) });
    } else if (/^(input|select|textarea)$/.test(node.tag)) {
      if (a.type?.toLowerCase() !== 'hidden') controls.push({ kind: 'field', disabled, ...fieldName(node, ancestors, labels) });
    } else if (node.tag === 'button' || 'aria-pressed' in a || /^(radio|button|switch)$/.test(a.role ?? '')) {
      controls.push({ kind: 'aria-pressed' in a ? 'toggle' : a.role === 'radio' ? 'choice' : 'inert', disabled, ...nameOf(node) });
    }
    const overlay = a.popovertarget ?? a.commandfor;
    if (overlay !== undefined) {
      wrong.push([`="${overlay}"`, overlayProblem(node, byId)]);
      if (/^(button|input)$/.test(node.tag)) Object.assign(controls[controls.length - 1], { kind: 'overlay', opens: overlay });
    }
    if (node.tag === 'form' && a.action) forms.push(decode(a.action));
    if ('data-lab-device' in a) wrong.push([`data-lab-device="${a['data-lab-device']}"`, deviceProblem(a)]);
    if ('data-lab-devices' in a) wrong.push([`data-lab-devices="${a['data-lab-devices']}"`, devicesProblem(a['data-lab-devices'])]);
    if ('data-lab-mode' in a) modes.push(a['data-lab-mode']);
    if (a.role === 'radiogroup') groups.push(a['aria-label'] ? decode(a['aria-label']) : '(unnamed)');
  }
  // an old address that only sends on to another page
  const redirect = all.some(({ node }) => node.tag === 'meta' && node.attrs?.['http-equiv']?.toLowerCase() === 'refresh');
  const scripted = all.some(({ node }) => node.tag === 'script'); // its own: the lab's are not in the tree
  const section = all.find(({ node }) => node.tag === 'body')?.node.attrs?.['data-section'];
  return {
    file: basename(file),
    title,
    section,
    redirect,
    scripted,
    links,
    forms,
    controls,
    groups,
    frames: framesOf(all),
    modes,
    wrong: wrong.filter(([, what]) => what),
  };
}

/** the screens a page shows (figure.lab-screen): the group or section it is in, caption text + link, and the frame's src + title */
const framesOf = (all) =>
  all
    .filter(({ node }) => node.tag === 'figure' && /\blab-screen\b/.test(node.attrs?.class ?? ''))
    .map(({ node, ancestors }) => {
      const inside = [...elements(node.content)].map((e) => e.node);
      const around = ancestors.findLast((p) => /\blab-(group|sheet-section)\b/.test(p.attrs?.class ?? ''));
      const title = around && [...elements(around.content)].find((e) => /^h[1-4]$/.test(e.node.tag))?.node;
      const caption = inside.find((n) => n.tag === 'figcaption');
      const link = caption && [...elements(caption.content)].find((e) => e.node.tag === 'a')?.node;
      const frame = inside.find((n) => n.tag === 'iframe');
      return {
        id: node.attrs?.id ?? null,
        group: title ? textOf(title.content) : null,
        caption: link ? textOf(link.content) : null,
        href: link?.attrs?.href ?? null,
        src: frame?.attrs?.src ?? null,
        frameTitle: frame?.attrs?.title != null ? decode(frame.attrs.title) : null,
      };
    });

/** every path under `src` as the folders list it: macOS and Windows open a file under any letter case, a web host does not */
const listing = (src) => {
  const read = () => {
    const names = new Map();
    const exact = new Set();
    for (const e of readdirSync(src, { withFileTypes: true, recursive: true })) {
      const path = join(e.parentPath, e.name);
      names.set(path.toLowerCase(), path);
      exact.add(path);
    }
    return (path) => (exact.has(path) ? path : names.get(path.toLowerCase()));
  };
  let find; // read at the first question: a page without links never asks
  return (path) => (find ??= read())(path);
};
const unescape = (url) => {
  try {
    return decodeURIComponent(url);
  } catch {
    return url; // a stray % is part of the name
  }
};

/** every section under `src`: its screens with resolved links, its pages, orphans, screens on no canvas, and problems (each
 * fails): `{ file, near, what }` — the file under src/, a piece of its text the problem sits at, the message.
 * `only` (paths) limits it to those pages: what the whole map is needed for — orphans, screens on no canvas — stays empty then.
 * `visit(file, elements)` is given every page expanded, while it is in memory. */
export function analyze(src, { only = /** @type {string[] | null} */ (null), visit = /** @type {((file: string, all: any[]) => void) | null} */ (null) } = {}) {
  const expand = expander(src);
  const listed = listing(src);
  let themed; // read at the first page that asks for a mode
  const framed = new Set(); // paths of the screens some page of any section shows
  const sections = readdirSync(src, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !d.name.startsWith('_'))
    .map((d) => d.name)
    .sort()
    .map((name) => {
      const dir = join(src, name);
      const files = readdirSync(dir)
        .filter((f) => !only || only.includes(join(dir, f)))
        .sort();
      const read = (/** @type {string} */ f) => readPage(join(dir, f), src, expand, (all) => visit?.(join(dir, f), all));
      const screens = files.filter((f) => /^screen-.*\.html$/.test(f)).map(read);
      // the section's pages that show screens and boards: its index (a canvas or a sheet) and any round pages
      const pages = files.filter((f) => /^(index|round-.*)\.html$/.test(f)).map(read);
      const byPath = new Map(screens.map((s) => [join(dir, s.file), s]));
      const incoming = new Map(screens.map((s) => [s, 0]));
      const problems = [];
      const problem = (page, near, what) => problems.push({ file: `${name}/${page.file}`, near, what });

      /** what an address leads to, or why it leads nowhere */
      const target = (href) => {
        const to = unescape(href.split(/[?#]/)[0]);
        const path = to.startsWith('/') ? join(src, to) : resolve(dir, to); // from the top of the site, as the build reads it
        const real = path.startsWith(join(src, '/')) ? listed(path) : existsSync(path) && path;
        if (!real) return { path, why: `${relative(dir, path)} — no such page` };
        return real === path
          ? { path }
          : { path: real, why: `${relative(dir, path)}, but the file is ${relative(dir, real)}: letter case counts on a web host` };
      };

      for (const s of [...screens, ...pages]) {
        if (s.error) problem(s, null, `the build can't expand it — ${s.error}`);
        s.links = s.links.map((l) => {
          if (!l.href || l.href.startsWith('#')) return { ...l, to: 'placeholder' };
          if (/^([a-z][a-z0-9+.-]*:|\/\/)/i.test(l.href)) return { ...l, to: 'external' };
          const { path, why } = target(l.href);
          if (why) {
            problem(s, l.href, `${l.label} links to ${why}`);
            return { ...l, to: 'missing', target: relative(dir, path) };
          }
          const screen = byPath.get(path);
          if (screen === s) return { ...l, to: 'self' };
          if (!screen) return { ...l, to: 'page', target: relative(src, path) };
          if (screens.includes(s)) incoming.set(screen, incoming.get(screen) + 1); // a canvas links to all of its screens
          return { ...l, to: 'screen', target: screen };
        });
        for (const action of s.forms) {
          if (/^(#|[a-z][a-z0-9+.-]*:|\/\/)/i.test(action)) continue;
          const { why } = target(action);
          if (why) problem(s, action, `a form sends to ${why}`);
        }
        for (const [near, what] of s.wrong) problem(s, near, what);
        for (const mode of s.modes) {
          const there = [...(themed ??= themeModes(src))];
          if (there.includes(mode)) continue;
          const have = there.length ? `there is ${there.join(', ')}` : 'theme.css names none (--theme-modes)';
          problem(s, `data-lab-mode="${mode}"`, `data-lab-mode="${mode}" is no theme mode — ${have}`);
        }
        for (const c of [...s.links, ...s.controls])
          if (!c.named) problem(s, c.icon ? `"${c.icon}"` : c.href, `${c.label} has no accessible name — add aria-label`);
      }
      // a frame may show another section's screen; and one page checked by itself still needs the names of its screens
      const screenAt = (/** @type {string} */ path) => {
        if (!byPath.has(path) && /^screen-.*\.html$/.test(basename(path)) && existsSync(path)) byPath.set(path, readPage(path, src, expand));
        return byPath.get(path);
      };
      for (const page of pages) {
        if (page.frames.length && page.section && page.section !== name)
          problem(page, 'data-section', `<body data-section="${page.section}"> in the section ${name} — its frames get no device`);
        for (const f of page.frames) {
          const { path, why } = f.src ? target(f.src) : { path: '', why: '' };
          const s = screenAt(path);
          if (!s) {
            problem(page, f.src, f.src ? `a frame shows ${f.src} — no such screen` : `the frame "${f.caption}" has no src`);
            continue;
          }
          framed.add(path);
          if (why) problem(page, f.src, `the frame "${s.title}" shows ${why}`);
          const short = s.title.replace(/^[^·]*·\s*/, ''); // "05 · It's a match" → "It's a match"
          if (dirname(path) !== dir) continue; // another section's screen, shown here for a reason: named for that
          if (f.caption !== s.title) problem(page, f.src, `caption "${f.caption}" ≠ <title> "${s.title}" (${s.file})`);
          if (f.href !== f.src) problem(page, f.src, `caption opens ${f.href} but the frame shows ${f.src}`);
          if (f.frameTitle !== short && f.frameTitle !== s.title) problem(page, f.src, `frame title "${f.frameTitle}" ≠ "${short}" (${s.file})`);
        }
      }
      for (const e of readdirSync(dir, { withFileTypes: true, recursive: true }))
        if (e.parentPath !== dir && /^screen-.*\.html$/.test(e.name) && (!only || only.includes(join(e.parentPath, e.name))))
          problem(
            { file: relative(dir, join(e.parentPath, e.name)).split(sep).join('/') },
            null,
            `a screen in a subfolder is never built — move it to ${name}/`,
          );

      const orphans = screens.length > 1 && !only ? screens.filter((s) => incoming.get(s) === 0) : [];
      return { name, screens, pages, orphans, problems };
    })
    .filter((sec) => sec.screens.length || sec.pages.length || sec.problems.length);
  const onNone = (/** @type {string} */ name, /** @type {any} */ s) => !only && !s.redirect && !framed.has(join(src, name, s.file));
  // a page with a script of its own may place its frames with it: then nobody can tell from the markup
  return sections.map((sec) => ({ ...sec, unframed: sec.pages.some((p) => p.scripted) ? [] : sec.screens.filter((s) => onNone(sec.name, s)) }));
}

/** the map without its cycles: a link names its target by path under src/ */
export const toJson = (sections) =>
  sections.map(({ name, screens, pages, orphans, unframed, problems }) => {
    const file = (s) => `${name}/${s.file}`;
    const plain = (s) => ({
      file: file(s),
      title: s.title,
      links: s.links.map(({ target, ...l }) => ({ ...l, ...(target && { target: typeof target === 'string' ? target : file(target) }) })),
      controls: s.controls,
      groups: s.groups,
      scripted: s.scripted,
    });
    return {
      name,
      screens: screens.map(plain),
      pages: pages.map((p) => ({ ...plain(p), redirect: p.redirect, frames: p.frames })),
      orphans: orphans.map(file),
      unframed: unframed.map(file),
      problems: problems.map((p) => ({ file: p.file, what: p.what })),
    };
  });

export function print(sections, log = console.log) {
  for (const sec of sections) {
    if (!sec.screens.length && !sec.problems.length) continue; // only boards or a document, and nothing wrong
    log(`\n${sec.name} — ${sec.screens.length} screen${sec.screens.length === 1 ? '' : 's'}\n`);
    for (const s of sec.screens) {
      log(s.title);
      for (const l of s.links) {
        const nav = l.nav ? ' (tab bar)' : '';
        if (l.to === 'external') log(`  ↗ ${l.href.padEnd(24)} ${l.label}`);
        else if (l.to === 'self') log(`  ↺ ${'itself'.padEnd(24)} ${l.label}${nav}`);
        else if (l.to === 'screen') log(`  → ${l.target.title.padEnd(24)} ${l.label}${nav}`);
        else if (l.to === 'page') log(`  ↗ ${l.target.padEnd(24)} ${l.label}${nav}`);
        else if (l.to === 'missing') log(`  ✗ ${`${l.target} — MISSING`.padEnd(24)} ${l.label}`);
      }
      const toggles = s.controls.filter((c) => c.kind === 'toggle' && !c.disabled).length;
      const choices = s.groups.length;
      const overlays = [...new Set(s.controls.filter((c) => c.kind === 'overlay' && !c.disabled).map((c) => c.opens))];
      if (toggles || choices || overlays.length) {
        const parts = [
          choices && `${choices} choice${choices > 1 ? 's' : ''} (${s.groups.join(', ')})`,
          toggles && `${toggles} toggle${toggles > 1 ? 's' : ''}`,
          overlays.length && `${overlays.length} overlay${overlays.length > 1 ? 's' : ''} (${overlays.join(', ')})`,
        ];
        log(`  ◦ changes the UI: ${parts.filter(Boolean).join(', ')}`);
      }
      const inert = s.controls.filter((c) => c.kind === 'inert').map((c) => c.label);
      if (inert.length) log(`  · ${s.scripted ? 'left to its script' : 'does nothing'}: ${inert.join(', ')}`);
    }
    const pending = sec.screens.flatMap((s) => s.links.filter((l) => l.to === 'placeholder').map((l) => `    ${s.title.padEnd(26)} ${l.label}`));
    if (pending.length) log(`\n  Not wired to a screen yet (href="#"):\n${pending.join('\n')}`);
    if (sec.orphans.length) log(`\n  Nothing links here:\n${sec.orphans.map((s) => `    ${s.title}`).join('\n')}`);
    const scripted = [...sec.screens, ...sec.pages].filter((s) => s.scripted);
    if (scripted.length) log(`\n  With a script of their own:\n${scripted.map((s) => `    ${s.title} (${s.file})`).join('\n')}`);
    if (sec.unframed.length) log(`\n  On no page:\n${sec.unframed.map((s) => `    ${s.title} (${s.file})`).join('\n')}`);
    if (sec.problems.length) log(`\n  ✗ Problems:\n${sec.problems.map((p) => `    ${p.file}: ${p.what}`).join('\n')}`);
  }
  log('');
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const { values } = readArgs(import.meta.url, { options: { json: { type: 'boolean' } } });
  const sections = analyze(join(dirname(fileURLToPath(import.meta.url)), '..', 'src'));
  if (values.json) console.log(JSON.stringify(toJson(sections), null, 1));
  else print(sections);
  const problems = sections.reduce((n, s) => n + s.problems.length, 0);
  if (problems) {
    console.error(`✗ ${problems} problem${problems > 1 ? 's' : ''} — see above`);
    process.exitCode = 1; // not exit(): a long map is still on its way down the pipe
  }
}
