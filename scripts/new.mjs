// SYSTEM — `yarn new`: the pages that touch several files, written and wired so that `yarn verify` passes at once.
//   yarn new package <slug> "Name" [--hifi]              a page of wireframes (--hifi: of finished screens), the same as a flow, its place in the menu
//   yarn new screen <wireframes | hifi> <slug> "Title" --on <package> [--group "Name" | --new-group "Name" | --after <slug>] [--device desktop, when it is for that one only]
//   yarn new feature <slug> "Name"                       a feature in the works: its page, and its line in the sidebar
//   yarn new component <slug> "Name" [--kit] [--feature <slug>]   a part and its section on Components, on the wireframe Kit (--kit: a gray one) or on the feature's page
//   yarn new brand | emails | store | website            a page for launch: the logo and the app icon, the mails, the store listing, the website
//   yarn new screen <emails | website | brand> <slug> "Title" [--group "Name" | --new-group "Name"]   a mail, a page of the website, a splash screen
//   yarn new project "Name" [--yes]                      a blank lab: the sample project goes (_lab/sample.json), the standard pages say what to ask for.
//                                                        Without --yes it only says what it would do
//   yarn new round                                       the next Explorations round, its place in the menu, the redirect to it
//   yarn new variant <r1-v02> "Name" [--screens 3] [--device desktop]   a direction in a round: board, stylesheet, screens, its section
// It works out everything first and writes at the end: with a wrong name nothing is written, and it says what there is.
// It never overwrites a file; only `project` removes any, and only what git can bring back. Tests: test/new.test.mjs.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, rmdirSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { parser } from 'posthtml-parser';
import { help, Refused, wrongOption } from './lib/cli.mjs';
import { FILLER } from './lib/filler.mjs';
import { isLaunch } from './lib/launch.mjs';
import { flowPage, isFeature, isScreenPage, PART_PAGES, SCREEN_PAGES } from './lib/pieces.mjs';
import { unescapeHtml } from './lib/refs.mjs';
import { projectDevices, saysDevices } from './lib/screens.mjs';
import { DEVICES, elements } from './links.mjs';

const USAGE = readFileSync(fileURLToPath(import.meta.url), 'utf8')
  .split('\n')
  .filter((l) => /^\/\/ {3}(yarn new| {20})/.test(l))
  .map((l) => l.slice(2))
  .join('\n');

const refuse = (/** @type {string} */ message) => {
  throw new Refused(message);
};

const escape = (/** @type {string} */ s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const indent = (/** @type {string} */ html, /** @type {string} */ by) => html.replace(/^(?=.)/gm, by);
const hasClass = (/** @type {any} */ node, /** @type {string} */ name) => (node.attrs?.class ?? '').split(/\s+/).includes(name);
const plain = (/** @type {any[]} */ nodes) => unescapeHtml((nodes ?? []).map((n) => (typeof n === 'string' ? n : plain(n.content))).join('')).trim();
/** a name inside a comment, which it must not close: with a space in what would */
const noted = (/** @type {string} */ name) => name.replace(/\*(?=\/)|-(?=-)/g, '$& ');

/** the lab's files as they will be: read from disk, changed here, written together */
class Draft {
  /** @type {string[]} */
  removed = [];
  /** @type {Map<string, { text: string, note: string }>} */
  changes = new Map();
  constructor(/** @type {string} */ src) {
    this.src = src;
  }
  exists(/** @type {string} */ path) {
    return this.changes.has(path) || existsSync(join(this.src, path));
  }
  read(/** @type {string} */ path) {
    if (!this.exists(path)) refuse(`src/${path} does not exist`);
    return this.changes.get(path)?.text ?? readFileSync(join(this.src, path), 'utf8');
  }
  create(/** @type {string} */ path, /** @type {string} */ text) {
    if (this.exists(path)) refuse(`src/${path} exists already — pick another name`);
    this.changes.set(path, { text, note: 'new' });
  }
  edit(/** @type {string} */ path, /** @type {string} */ text, /** @type {string} */ note) {
    this.changes.set(path, { text, note: [this.changes.get(path)?.note, note].filter(Boolean).join(', ') });
  }
  /** the element `find` accepts (the last one), with where its text starts and where its closing tag does */
  element(/** @type {string} */ path, /** @type {(node: any, ancestors: any[]) => boolean} */ find, /** @type {string} */ what) {
    const text = this.read(path);
    const starts = [0];
    for (const m of text.matchAll(/\n/g)) starts.push(m.index + 1);
    const found = [...elements(parser(text, { sourceLocations: true }))].filter(({ node, ancestors }) => find(node, ancestors)).at(-1)?.node;
    if (!found) return refuse(`src/${path} has no ${what} — add one, or restore the page's skeleton`);
    const at = (/** @type {{ line: number, column: number }} */ p) => starts[p.line - 1] + p.column - 1;
    const start = at(found.location.start);
    const end = at(found.location.end) + 1;
    return { node: found, start, end, close: text.lastIndexOf('</', end - 1) };
  }
  /** `html` as the last thing inside an element, indented to fit */
  append(
    /** @type {string} */ path,
    /** @type {Parameters<Draft['element']>[1]} */ find,
    /** @type {string} */ what,
    /** @type {string} */ html,
    /** @type {string} */ note,
  ) {
    const text = this.read(path);
    const { close } = this.element(path, find, what);
    const line = text.lastIndexOf('\n', close - 1) + 1;
    const alone = /^\s*$/.test(text.slice(line, close)); // the closing tag has its line to itself
    const by = text.slice(line).match(/^[ \t]*/)?.[0] ?? '';
    const block = `${indent(html, `${by}  `)}\n`;
    this.edit(path, alone ? text.slice(0, line) + block + text.slice(line) : `${text.slice(0, close)}\n${block}${by}${text.slice(close)}`, note);
  }
  /** what an element holds, replaced */
  fill(/** @type {string} */ path, /** @type {Parameters<Draft['element']>[1]} */ find, /** @type {string} */ what, /** @type {string} */ html) {
    const text = this.read(path);
    const { start, close } = this.element(path, find, what);
    const open = text.indexOf('>', start) + 1;
    const by = text.slice(text.lastIndexOf('\n', start) + 1).match(/^[ \t]*/)?.[0] ?? '';
    this.edit(path, `${text.slice(0, open)}\n${html ? `${indent(html, `${by}  `)}\n` : ''}${by}${text.slice(close)}`, '');
  }
  write() {
    for (const path of this.removed) rmSync(join(this.src, path));
    // the folders that are empty now
    for (let dirs = new Set(this.removed.map((path) => dirname(path))); dirs.size; dirs = new Set([...dirs].map((dir) => dirname(dir))))
      for (const dir of dirs) {
        const here = join(this.src, dir);
        if (dir !== '.' && existsSync(here) && !readdirSync(here).length) rmdirSync(here);
        else dirs.delete(dir);
      }
    for (const [path, { text }] of this.changes) {
      mkdirSync(dirname(join(this.src, path)), { recursive: true });
      writeFileSync(join(this.src, path), text);
    }
  }
  /** what it writes and removes, a line each */
  says() {
    return [
      ...this.removed.map((path) => `- src/${path}`),
      ...[...this.changes].map(([path, { note }]) => `${note === 'new' ? '+' : '~'} src/${path}${note === 'new' ? '' : `  ${note}`}`),
    ];
  }
}

const isSheetBody = (/** @type {any} */ n) => hasClass(n, 'lab-sheet-body');
const slugged = (/** @type {string | undefined} */ s) =>
  /^[a-z0-9]+(-[a-z0-9]+)*$/.test(s ?? '')
    ? /** @type {string} */ (s)
    : refuse(`"${s ?? ''}" is not a slug — lower-case words joined by "-", such as invite-share-sheet`);
const named = (/** @type {string | undefined} */ s, /** @type {string} */ what) => s?.trim() || refuse(`${what} needs a name in quotes`);
/** how many words each kind takes: one more is a name without its quotes */
const TAKES = /** @type {Record<string, number>} */ ({ screen: 3, package: 2, feature: 2, component: 2, variant: 2, project: 1 });

const page = (/** @type {string} */ title, /** @type {string} */ head, /** @type {string} */ body) => `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escape(title)}</title>
  <link rel="stylesheet" href="../styles.css">
${head}</head>
${body}
  <include src="_lab/screen/chrome.html"></include>
</body>
</html>
`;
const figure = (/** @type {string} */ slug, /** @type {string} */ title, note = '') => `<figure class="lab-screen" id="frame-${slug}">
  <figcaption><a href="screen-${slug}.html">${escape(title)}</a><button data-reset class="lab-btn" title="Reset this screen">↺</button></figcaption>
  <div class="phone-frame"><iframe src="screen-${slug}.html" title="${escape(title)}" class="phone-screen" loading="lazy"></iframe></div>
${note}</figure>`;

/** a page of the standard layout (_lab/sheet/round.css, _lab/kit/kit.css): the head card, then its sections */
const standardPage = (
  /** @type {string} */ section,
  /** @type {string} */ name,
  /** @type {string} */ about,
  /** @type {string} */ over,
  /** @type {string} */ sections,
  { heading = name, menu = '', world = '' } = {},
) => `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${heading === name ? '' : `${heading} · `}${escape(name)}${world && ' · Flow'} — Design Lab</title>
  <link rel="stylesheet" href="../styles.css">
</head>
<body data-section="${section}" class="lab-page">
  <div class="lab-shell">
    <include src="_lab/shell/sidebar.html"></include>
    <main class="lab-main">
      <header class="lab-header">
        <div>
          <h1>${escape(heading)}</h1>${menu && `\n          ${menu}`}
        </div>
        <include src="_lab/shell/controls.html"></include>
      </header>

      <!-- ${about} -->
${world || sheet(name, over, sections)}
    </main>
  </div>
</body>
</html>
`;
/** what scrolls on it */
const sheet = (/** @type {string} */ name, /** @type {string} */ over, /** @type {string} */ sections) => `      <div data-lab-sheet class="lab-sheet">
        <div class="lab-sheet-body rd-page">
          <section class="lab-sheet-section rd-sec" id="overview">
            <div class="rd-over">
              <div class="rd-top"><h2>${escape(name)}</h2></div>
${indent(over, '              ')}
            </div>
          </section>
${sections && `${indent(sections, '          ')}\n`}        </div>
        <include src="_lab/sheet/sheet.html"></include>
      </div>`;
/** a row of screens on a page of the standard layout */
const screenSection = (
  /** @type {string} */ id,
  /** @type {string} */ title,
  /** @type {string} */ frames,
) => `<section class="lab-sheet-section rd-sec rd-dir" id="${id}">
  <header class="rd-head"><h2>${escape(title)}</h2></header>
  <div class="lab-sheet-fit rd-fit">
    <div class="lab-row rd-row">
${indent(frames, '      ')}
    </div>
  </div>
</section>`;
const slugOf = (/** @type {string} */ title) =>
  title
    .normalize('NFKD')
    .replace(/\p{M}/gu, '') // ž is z
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'group';
const isHeadOf = (/** @type {string} */ title) => (/** @type {any} */ n) =>
  hasClass(n, 'rd-head') && plain((n.content ?? []).find((/** @type {any} */ c) => c?.tag === 'h2')?.content) === title;

const headsOf = (/** @type {any[]} */ all) =>
  all
    .filter(({ node, ancestors }) => node.tag === 'h2' && ancestors.some((/** @type {any} */ a) => hasClass(a, 'rd-dir')))
    .map(({ node }) => plain(node.content));
const note = `  <include src="_lab/kit/note.html">{"text": "${FILLER.screen}", "states": []}</include>\n`;
/** a screen at the end of a row, which is made when it is the first in it */
const addTo = (/** @type {Draft} */ draft, /** @type {string} */ path, /** @type {string} */ row, /** @type {string} */ frame, /** @type {string} */ id) => {
  const all = [...elements(parser(draft.read(path)))];
  if (headsOf(all).includes(row))
    return draft.append(
      path,
      (n, above) => hasClass(n, 'lab-row') && above.some((a) => (a.content ?? []).some(isHeadOf(row))),
      `.lab-row under "${row}"`,
      frame,
      `frame-${id} in "${row}"`,
    );
  const taken = new Set(all.map(({ node }) => node.attrs?.id));
  let section = slugOf(row);
  for (let n = 2; taken.has(section); n++) section = `${slugOf(row)}-${n}`;
  draft.append(path, isSheetBody, '.lab-sheet-body', screenSection(section, row, frame), `"${row}" with frame-${id}`);
};
/** a screen in the row right behind another one */
const addAfter = (
  /** @type {Draft} */ draft,
  /** @type {string} */ path,
  /** @type {string} */ after,
  /** @type {string} */ frame,
  /** @type {string} */ id,
) => {
  const isIt = (/** @type {any} */ n) => hasClass(n, 'lab-screen') && [after, `wf-${after}`].some((slug) => n.attrs.id === `frame-${slug}`);
  const there = [...elements(parser(draft.read(path)))].map(({ node }) => node).filter((n) => hasClass(n, 'lab-screen') && n.attrs.id);
  if (!there.some(isIt)) refuse(`no screen "${after}" on src/${path} — --after ${there.map((n) => n.attrs.id.replace(/^frame-/, '')).join(' | ')}`);
  const { start, end } = draft.element(path, isIt, `frame-${after}`);
  const text = draft.read(path);
  const by = text.slice(text.lastIndexOf('\n', start) + 1).match(/^[ \t]*/)?.[0] ?? '';
  draft.edit(path, `${text.slice(0, end)}\n${indent(frame, by)}${text.slice(end)}`, `frame-${id} after "${after}"`);
};
/** a page's words for "nothing here yet", which go with the first thing on it */
const noLongerEmpty = (/** @type {Draft} */ draft, /** @type {string} */ path, /** @type {string} */ id) => {
  const text = draft.read(path);
  if (!text.includes(`id="${id}"`)) return;
  const { start, end } = draft.element(path, (n) => n.attrs?.id === id, 'placeholder');
  draft.edit(path, text.slice(0, text.lastIndexOf('\n', start) + 1) + text.slice(end).replace(/^[ \t]*\n/, ''), '');
};

/** the scaffold of a screen for one device only: its name on <html>, the phone's status bar only on a phone. None: every device of the project */
const onDevice = (/** @type {string} */ html, /** @type {string | undefined} */ device) => {
  if (!device) return html;
  const named = html.replace(/<html\b/, `<html data-lab-device="${device}"`);
  return device.startsWith('phone') ? named : withoutStatusBar(named);
};
const withoutStatusBar = (/** @type {string} */ html) =>
  html.replace(/[ \t]*<include src="components\/(?:wf\/status|status-bar)\.html">[^<]*<\/include>\n\n?/, '');
/** the menu of a section's packages, beside its title */
const packagesMenu = (
  /** @type {string} */ heading,
  /** @type {string} */ link,
) => `<!-- The pages of ${heading}: the menu beside the title (_lab/shell/pages.js marks the one you are on). A package is a part of the
     product, a set of journeys on one page. yarn new package adds one here. -->
<nav data-lab-pages aria-label="Packages">
  ${link}
</nav>
`;
const DRAWN = DEVICES.filter((d) => d !== 'free'); // that one needs a size, typed by hand
const checked = (/** @type {string | undefined} */ device) =>
  device === undefined || DRAWN.includes(device) ? device : refuse(`no device "${device}" — there is ${DRAWN.join(', ')}`);

/** a screen with nothing in it yet: the gray skeleton, or the themed one */
const blank = (
  /** @type {Draft} */ draft,
  /** @type {string} */ slug,
  /** @type {string} */ name,
  /** @type {boolean} */ wireframe,
  /** @type {string | undefined} */ device,
) =>
  wireframe
    ? onDevice(
        page(
          name,
          '',
          `<body data-page="${slug}" class="bg-white font-sans text-gray-900 antialiased">
  <!-- ${slug} — what it shows. -->
  <div class="wf-frame">
    <main class="wf-main">
      <div class="wf-top">
        <include src="components/wf/status.html">{}</include>
        <!-- one of the main places of the app: wf/root-header.html in its place, and wf/tabbar.html at the foot -->
        <include src="components/wf/nav-bar.html">${JSON.stringify({ back: '#', title: name }).replace(/</g, '\\u003c')}</include>
      </div>
      <div class="px-5">
      </div>
    </main>
  </div>`,
        ),
        device,
      )
    : onDevice(
        page(
          name,
          '',
          `<body data-page="${slug}" class="bg-surface font-body text-ink antialiased">
  <!-- ${slug} — what it shows. Theme tokens and components/hifi/ parts only; the phone first, lg: for the desktop. -->
  <div class="flex min-h-dvh w-full flex-col">
    <include src="components/status-bar.html">{}</include>
    <header class="mx-auto w-full max-w-[960px] px-5 pt-2 pb-3 lg:pt-10">
      <h1 class="font-display ${/--text-title\s*:/.test(draft.read('theme.css')) ? 'text-title' : 'text-[34px]/[41px]'} font-bold">${escape(name)}</h1>
    </header>
    <main class="mx-auto flex w-full max-w-[960px] flex-1 flex-col gap-4 px-5 pb-6">
    </main>
  </div>`,
        ),
        device,
      );

const FEATURE_ROWS = ['Wireframe', 'Design']; // the steps of a feature that have screens of their own
/** a screen of a feature: in its Wireframe or its Design row, which is made when it is the first */
function featureScreen(
  /** @type {Draft} */ draft,
  /** @type {string} */ section,
  /** @type {string | undefined} */ slug,
  /** @type {string | undefined} */ title,
  /** @type {string | undefined} */ row = '',
  /** @type {string | undefined} */ device,
) {
  const path = `${section}/index.html`;
  if (!draft.exists(path)) refuse(`no feature "${section}" — yarn new feature ${section.replace(/^feature-/, '')} "Name" makes it`);
  const name = named(title, 'a screen');
  if (!FEATURE_ROWS.includes(row)) refuse(`which row? — --group ${FEATURE_ROWS.join(' | --group ')}`);
  const wireframe = row === 'Wireframe';
  const id = (wireframe ? 'wf-' : '') + slugged(slug?.replace(/^wf-/, ''));
  draft.create(`${section}/screen-${id}.html`, blank(draft, id, name, wireframe, checked(device)));
  addTo(draft, path, row, figure(id, name, note), id);
  return `Next: the line under it and its states, ["Empty", "what differs", "its screen, when it is drawn"]. The step the feature is at: data-lab-steps in ${path}.`;
}

/** the pages for launch: what each says, what to ask for, what stands on it */
const drawing = (/** @type {string} */ part) => `<include src="brand/parts/${part}.html"></include>`;
const kit = (/** @type {string} */ piece, /** @type {string} */ part) =>
  `<include src="_lab/kit/${piece}.html">{"file": "brand/parts/${part}.html", "name": "${part}"}</include>`;
const section = (/** @type {string} */ id, /** @type {string} */ title, /** @type {string} */ inside) =>
  `<section class="lab-sheet-section rd-sec" id="${id}">\n  <header class="rd-head"><h2>${title}</h2></header>\n${indent(inside, '  ')}\n</section>`;
const store = (/** @type {string} */ name) => section(slugOf(name), name, `<dl data-lab-store="${name}">\n</dl>`);
/** @type {Record<string, { name: string, now: string, ask: string, about: string, sections: string, row?: string, next: string, parts?: Record<string, string> }>} */
const PAGES = {
  brand: {
    name: 'Brand',
    now: 'The mark, the app icon and the first moment of the app.',
    ask: 'Gray stand-ins until the brand is designed. Ask for it: <q>design a logo and an app icon</q>.',
    about: `Each drawing is one part in brand/parts/, an <svg> in currentColor and theme tokens; the pieces of _lab/kit/ try it on every ground and at every
           size. The files listed are what yarn export brand writes. A splash screen: yarn new screen brand <slug> "Title"`,
    sections: [
      section('logo', 'Mark', kit('logo', 'mark')),
      section('wordmark', 'Wordmark', kit('logo', 'wordmark')),
      section('lockup', 'Mark and wordmark', kit('logo', 'lockup')),
      section('app-icon', 'App icon', kit('app-icon', 'app-icon')),
      screenSection('splash', 'Splash', '').replace(/\n\s*\n/, '\n'),
      section('files', 'Files', '<div data-lab-files></div>'),
    ].join('\n'),
    row: 'Splash',
    next: 'the drawings in src/brand/parts/ (each says what it needs)',
    parts: {
      mark: `<!-- mark — the symbol. One <svg>, its colours currentColor and theme tokens (class="fill-primary"), no padding in the viewBox. -->
<svg data-lab-stand-in viewBox="0 0 64 64" role="img" aria-label="Mark"><circle cx="32" cy="32" r="32" fill="currentColor" opacity=".25"/></svg>
`,
      wordmark: `<!-- wordmark — the name, its letters as paths, so it needs no font. One <svg> in currentColor, no padding in the viewBox. -->
<svg data-lab-stand-in viewBox="0 0 260 64" role="img" aria-label="Wordmark"><rect y="8" width="260" height="48" rx="8" fill="currentColor" opacity=".25"/></svg>
`,
      lockup: `<!-- lockup — the mark and the name together, as they stand in a header. One <svg>, the drawings of mark.html and wordmark.html. -->
<svg data-lab-stand-in viewBox="0 0 344 64" role="img" aria-label="Mark and wordmark"><circle cx="32" cy="32" r="32" fill="currentColor" opacity=".25"/><rect x="84" y="8" width="260" height="48" rx="8" fill="currentColor" opacity=".25"/></svg>
`,
      'app-icon': `<!-- app icon — fills the square to its edges, no transparency and no rounded corners: each platform cuts its own. -->
<svg data-lab-stand-in viewBox="0 0 1024 1024" role="img" aria-label="App icon"><rect width="1024" height="1024" class="fill-line"/><circle cx="512" cy="512" r="256" class="fill-ink-muted" opacity=".4"/></svg>
`,
    },
  },
  emails: {
    name: 'Emails',
    now: 'Every mail the product sends, as it arrives.',
    ask: 'No emails yet. Ask for one and say when it is sent: <q>design the mail a person gets after signing up</q>.',
    about: `A screen per mail, in rows; its sender, subject and first words are the locals of _lab/kit/mail.html in the screen, and the inbox is made of
           them. Add one: yarn new screen emails <slug> "Title"`,
    sections: section('inbox', 'Inbox', '<div data-lab-inbox></div>'),
    row: 'Every email',
    next: 'yarn new screen emails <slug> "Title"',
  },
  store: {
    name: 'Store listing',
    now: 'How the product is presented in the stores.',
    ask: 'Nothing written yet. Ask for it: <q>write the App Store and Google Play listing, with four pictures</q>.',
    about: `A text: <div data-lab-text="name">…</div> in the <dl> of its store (App Store: name, subtitle, promo, description, keywords; Google Play: name,
           short, description), paragraphs as <p>. A picture: <figure data-lab-picture="iphone" id="its-file-name">the design, 440 × 956</figure> in
           .kt-shots (ipad 1032 × 1376, play-phone 360 × 640, play-feature 1024 × 500). The lengths, limits, sizes and files are the build's`,
    sections: [store('App Store'), store('Google Play'), section('pictures', 'Pictures', '<div class="kt-shots">\n</div>')].join('\n'),
    next: 'the texts and the pictures, in src/store/index.html (the comment in it says how); yarn export store writes the pictures',
  },
  website: {
    name: 'Website',
    now: 'The pages people see before they have the product.',
    ask: 'No pages yet. Ask for one: <q>design the landing page</q>.',
    about: 'A screen per page of the website, in rows, each with its line and states (_lab/kit/note.html). Add one: yarn new screen website <slug> "Title"',
    sections: '',
    row: 'Pages',
    next: 'yarn new screen website <slug> "Title"',
  },
};
function launchPage(/** @type {Draft} */ draft, /** @type {string} */ side) {
  const { name, now, ask, about, sections, next, parts = {} } = PAGES[side];
  const over = `<p class="rd-now">${now}</p>\n<dl class="kt-facts" data-lab-facts></dl>\n<p class="kt-empty" data-lab-empty>${ask}</p>`;
  draft.create(`${side}/index.html`, standardPage(side, name, about, over, sections));
  for (const [part, text] of Object.entries(parts)) draft.create(`${side}/parts/${part}.html`, text);
  return `Next: ${next}.`;
}
/** a mail, a page of the website or a splash screen */
function launchScreen(
  /** @type {Draft} */ draft,
  /** @type {string} */ side,
  /** @type {string | undefined} */ slug,
  /** @type {string | undefined} */ title,
  /** @type {Record<string, string | undefined>} */ { group, newGroup, device },
) {
  const path = `${side}/index.html`;
  const { row = '' } = PAGES[side];
  if (!row) refuse('the store listing has no screens — its pictures are <figure data-lab-picture="iphone" id="…"> in src/store/index.html');
  if (!draft.exists(path)) refuse(`no ${side} page yet — yarn new ${side} makes it`);
  const id = slugged(slug);
  const name = named(title, 'a screen');
  const groups = headsOf([...elements(parser(draft.read(path)))]);
  const target = newGroup ?? group ?? (groups.length > 1 ? undefined : (groups[0] ?? row));
  if (newGroup && groups.includes(newGroup)) refuse(`src/${path} has a group "${newGroup}" — use --group`);
  if (!target || (!newGroup && groups.length && !groups.includes(target)))
    return refuse(
      `${group ? `no group "${group}"` : 'which group?'} on src/${path} — --group ${groups.map((g) => `"${g}"`).join(' | ')}, or --new-group "Name"`,
    );
  checked(device);
  const themed = 'class="font-body text-ink antialiased"';
  const html = {
    emails: () =>
      page(
        name,
        '',
        `<body data-page="${id}" ${themed}>
  <include src="_lab/kit/mail.html">{"sender": "Sender", "address": "hello@example.com", "subject": ${JSON.stringify(name).replace(/</g, '\\u003c')}, "preview": "The first words, seen in the inbox.", "time": "09:41"}</include>
  <main class="mx-auto w-full max-w-[600px] px-5 pb-10">
    <!-- The mail goes here, 600 wide at most, one column: mail apps know little CSS. THEME TOKENS ONLY. -->
    <h1 class="font-display text-2xl font-bold">${escape(name)}</h1>
  </main>`,
      ),
    website: () => withoutStatusBar(blank(draft, id, name, false, undefined)),
    brand: () =>
      page(
        name,
        '',
        `<body data-page="${id}" ${themed}>
  <!-- The first moment of the app: one flat ground and the mark, as the system draws it. -->
  <main class="grid min-h-dvh place-items-center bg-surface [&_svg]:h-24">
    ${draft.exists('brand/parts/mark.html') ? drawing('mark') : ''}
  </main>`,
      ),
  }[side]?.();
  draft.create(`${side}/screen-${id}.html`, onDevice(html ?? '', device ?? (side === 'brand' ? 'phone' : undefined)));
  addTo(draft, path, target, figure(id, name, note), id);
  return side === 'emails'
    ? 'Next: who it is from, its subject and its first words (the locals of kit/mail.html); then the mail; then the line under it.'
    : 'Next: its content, from theme tokens; the line under it and its states.';
}

/** the sample project: the files that `yarn new project` removes, from src/ @returns {string[]} */
export const sampleFiles = (/** @type {string} */ src) => JSON.parse(readFileSync(join(src, '_lab', 'sample.json'), 'utf8'));
/** is the sample still here? Its stylesheet says so: a project of one's own has files of the same names (button.html, screen-today.html) */
export const hasSample = (/** @type {string} */ src) => sampleFiles(src).some((path) => path.endsWith('.css') && existsSync(join(src, path)));
/** of the lab itself, in the folders of the designs */
const STAYS = [
  'components/index.html',
  'components/status-bar.html',
  'hifi/index.html',
  'wireframes/index.html',
  'wireframes/round-kit.html',
  'wireframes/parts/packages.html',
];
/** of these, the ones git could not bring back as they are now */
const unsaved = (/** @type {string} */ src, /** @type {string[]} */ paths) => {
  const git = (/** @type {string[]} */ ...args) => spawnSync('git', [...args, '--', ...paths], { cwd: src, encoding: 'utf8', maxBuffer: 1 << 26 });
  const kept = git('ls-files', '-z');
  if (kept.status !== 0) return paths; // no repository
  const tracked = new Set(kept.stdout.split('\0'));
  const changed = new Set(git('diff', '--name-only', '--relative', '-z', 'HEAD').stdout.split('\0'));
  return paths.filter((p) => !tracked.has(p) || changed.has(p));
};
/** the first page of a section with nothing in it yet */
const nothingYet = (/** @type {string} */ side, /** @type {string} */ name, /** @type {string} */ now, /** @type {string} */ ask, menu = '') =>
  standardPage(
    side,
    name,
    'Empty until the first one is made: yarn new, without arguments, says how',
    `${now}<p class="kt-empty" id="${side}-empty">${ask}</p>`,
    '',
    { menu },
  );

/** @type {Record<string, (draft: Draft, args: (string | undefined)[], options: Record<string, any>) => string>} */
const kinds = {
  screen(draft, [section = '', slug, title], { on, group, 'new-group': newGroup, after, device }) {
    if (after && (isFeature(section) || isLaunch(section))) refuse('--after is for the packages of Wireframes and High fidelity');
    if (after && (group || newGroup)) refuse('--after names the place: leave out the group');
    if (isFeature(section)) return featureScreen(draft, section, slug, title, group ?? newGroup, device);
    if (isLaunch(section)) return launchScreen(draft, section, slug, title, { group, newGroup, device });
    if (!SCREEN_PAGES.includes(section))
      refuse(
        `no screens in "${section}" — there is ${[...SCREEN_PAGES, 'emails', 'website', 'brand'].join(', ')}, or feature-<slug>${section === 'explorations' ? '. A round takes a variant: yarn new variant' : ''}`,
      );
    slugged(slug);
    const name = named(title, 'a screen');
    const wireframe = section === 'wireframes';
    checked(device);
    const pages = readdirSync(join(draft.src, section)).filter((f) => isScreenPage(`${section}/${f}`));
    const wanted = on && `${on.replace(/\.html$/, '')}.html`;
    const page = wanted ? pages.find((f) => f === wanted || f === `round-${wanted}`) : pages.length === 1 ? pages[0] : undefined;
    if (!page)
      refuse(
        pages.length
          ? `${on ? `no package "${on}"` : 'which package?'} — --on ${pages.map((f) => f.replace(/^round-|\.html$/g, '')).join(' | ')}`
          : `no package in ${section} yet — yarn new package <slug> "Name"${wireframe ? '' : ' --hifi'} makes one`,
      );
    const path = `${section}/${page}`;
    const groups = headsOf([...elements(parser(draft.read(path)))]);
    const target = newGroup ?? group ?? (groups.length === 1 ? groups[0] : undefined);
    if (newGroup && groups.includes(newGroup)) refuse(`src/${path} has a group "${newGroup}" — use --group`);
    if (!after && (!target || (!newGroup && !groups.includes(target))))
      return refuse(
        groups.length
          ? `${group ? `no group "${group}"` : 'which group?'} on src/${path} — --group ${groups.map((g) => `"${g}"`).join(' | ')}, or --new-group "Name"`
          : `src/${path} has no group yet — --new-group "Name", a journey`,
      );
    draft.create(`${section}/screen-${slug}.html`, blank(draft, /** @type {string} */ (slug), name, wireframe, device));
    noLongerEmpty(draft, path, 'package-empty');
    const frame = figure(/** @type {string} */ (slug), name, note);
    if (after) addAfter(draft, path, after, frame, /** @type {string} */ (slug));
    else addTo(draft, path, /** @type {string} */ (target), frame, /** @type {string} */ (slug));
    return `Next: its content${wireframe ? '' : ', from theme tokens and components'}; the line under it and its states, ["Empty", "what differs", "its screen, when it is drawn"]; links to it from other screens.`;
  },

  package(draft, [slug, title], { hifi }) {
    const section = hifi ? 'hifi' : 'wireframes';
    const heading = hifi ? 'High fidelity' : 'Wireframes';
    const name = named(title, 'a package');
    const path = `${section}/round-${slugged(slug)}.html`;
    if (!isScreenPage(path)) refuse(`"${slug}" is taken by the lab — pick another slug`);
    const menu = `${section}/parts/packages.html`;
    const place = `<include src="${menu}"></include>`;
    draft.create(
      path,
      standardPage(
        section,
        name,
        `A package: a row of screens per journey, each with its line and states (_lab/kit/note.html). Add one: yarn new screen ${section} <slug>
           "Title" --on ${slug}. The facts, the counts and the switch to the flow are filled in by the build`,
        `<p class="rd-now">${FILLER.package}</p>\n<dl class="kt-facts" data-lab-facts></dl>\n<p class="kt-empty" id="package-empty">No screens yet. Ask for a journey and name its screens: <q>${hifi ? 'draw the Item journey in high fidelity' : 'wireframe finding an item, opening it and removing it'}</q>.</p>`,
        '',
        { heading, menu: place },
      ),
    );
    draft.create(
      flowPage(path),
      standardPage(section, name, `The screens of round-${slug}.html on the canvas, put here by the build: nothing to write on this page`, '', '', {
        heading,
        menu: place,
        world: `      <div data-canvas class="lab-canvas" role="region" aria-label="${escape(name)} as a flow">
        <div data-canvas-world data-lab-flow class="lab-canvas-world"></div>
        <include src="_lab/canvas/canvas.html"></include>
      </div>`,
      }),
    );

    const link = `<a href="round-${slug}.html">${escape(name)}</a>`;
    if (!draft.exists(menu)) draft.create(menu, packagesMenu(heading, link));
    else {
      const text = draft.read(menu);
      const kit = text.search(/[ \t]*<a href="round-kit\.html"/); // the kit stays last
      if (kit >= 0) draft.edit(menu, `${text.slice(0, kit)}  ${link}\n${text.slice(kit)}`, 'in the menu');
      else draft.append(menu, (n) => n.tag === 'nav', '<nav>', link, 'in the menu');
    }

    // the section opens on its first package: until now on its words for "nothing yet", or on the sample
    const index = `${section}/index.html`;
    const opens = draft.read(index).match(/url=([\w-]+\.html)/)?.[1];
    if (opens ? sampleFiles(draft.src).includes(`${section}/${opens}`) : draft.read(index).includes(`id="${section}-empty"`))
      draft.edit(
        index,
        `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <!-- ${heading} opens on its first package. The packages are round-<package>.html; their menu, parts/packages.html. -->
  <meta http-equiv="refresh" content="0; url=round-${slug}.html">
  <title>${heading} — Design Lab</title>
</head>
<body>
  <a href="round-${slug}.html">${heading} — ${escape(name)}</a>
</body>
</html>
`,
        'opens it',
      );
    return `Next: what it covers, in one line; then yarn new screen ${section} <slug> "Title" --on ${slug} --new-group "Name of the journey"`;
  },

  feature(draft, [slug, title]) {
    const section = `feature-${slugged(slug?.replace(/^feature-/, ''))}`;
    const name = named(title, 'a feature');
    draft.create(
      `${section}/index.html`,
      standardPage(
        section,
        name,
        `A feature in the works, from the first minute until it is in the app. Then its screens move to hifi/, its parts to components/hifi/ and this
           folder is deleted. data-lab-steps is the step it is at: Today, Wireframe, Design, Approved or In the app. data-lab-waits beside it: the owner has
           to look, which also puts the dot in the sidebar. The steps, the facts and the counts are filled in by the build`,
        `<p class="rd-now">${FILLER.feature}</p>\n<ol class="rd-steps" data-lab-steps="Today"></ol>\n<dl class="kt-facts" data-lab-facts></dl>`,
        '',
      ),
    );
    return `Next: what changes, in one or two lines; then yarn new screen ${section} <slug> "Title" --group Wireframe`;
  },

  component(draft, [slug, title], { kit, feature }) {
    const id = (kit && feature ? 'wf-' : '') + slugged(slug);
    const name = named(title, 'a part');
    const section = feature && `feature-${feature.replace(/^feature-/, '')}`;
    const { page: path, folder } = section
      ? { page: `${section}/index.html`, folder: `${section}/parts` }
      : (PART_PAGES.find((p) => p.folder.endsWith(kit ? '/wf' : '/hifi')) ?? PART_PAGES[0]);
    if (!draft.exists(path)) refuse(section ? `no feature "${feature}" — yarn new feature makes it` : `src/${path} does not exist`);
    const file = `${folder}/${id}.html`;
    draft.create(
      file,
      `<!-- ${kit ? 'wf ' : ''}${slug} — what it is, its size, where it sits. Locals: label. -->\n` +
        (kit ? `<div class="wf-line">{{ this.label || '' }}</div>\n` : `<div class="text-ink">{{ this.label || '' }}</div>\n`),
    );
    if (draft.read(path).includes(`id="${id}"`)) refuse(`src/${path} has a section "${id}" already — pick another name`);
    noLongerEmpty(draft, path, 'components-empty');
    draft.append(
      path,
      isSheetBody,
      '.lab-sheet-body',
      `<section class="lab-sheet-section rd-sec" id="${id}" data-lab-part="${file}">
  <header class="rd-head"><h2>${escape(name)}</h2></header>
  <p class="kt-rule">${FILLER.component}</p>
  <div class="kt-specs">
    <figure class="kt-spec"><div class="kt-ground"><include src="${file}">${JSON.stringify({ label: name }).replace(/</g, '\\u003c')}</include></div><figcaption><b>Normal</b></figcaption></figure>
  </div>
</section>`,
      'its section',
    );
    return `Next: the part in src/${file}, its rule, and a figure for every state it has${kit ? '' : ': normal, pressed, disabled, loading, error, a long text'}. A part as wide as the phone: kt-specs--phone.`;
  },

  ...Object.fromEntries(Object.keys(PAGES).map((side) => [side, (/** @type {Draft} */ draft) => launchPage(draft, side)])),

  project(draft, [title], { yes }) {
    const name = named(title, 'a project');
    const { src } = draft;
    if (!hasSample(src)) refuse('the sample project is gone already: this lab has a project of its own, and nothing here removes that');
    draft.removed = sampleFiles(src).filter((path) => existsSync(join(src, path)));
    const back = (/** @type {string} */ path, /** @type {string} */ text) => {
      draft.removed = draft.removed.filter((p) => p !== path);
      if (!draft.exists(path) || draft.read(path) !== text) draft.edit(path, text, 'blank');
    };
    const blanks = join(src, '_lab', 'blank');
    for (const e of readdirSync(blanks, { recursive: true, withFileTypes: true }).filter((e) => e.isFile())) {
      const file = join(e.parentPath, e.name);
      back(
        relative(blanks, file).split(sep).join('/'),
        readFileSync(file, 'utf8')
          .replace('"PROJECT_NAME"', () => `"${name.replace(/["\\*]/g, '\\$&')}"`) // theme.css: a CSS string
          .replace('PROJECT_NAME', () => noted(name)), // and a comment
      );
    }
    // the stylesheets of the sample are no longer imported
    const sheet = draft.read('styles.css');
    back(
      'styles.css',
      sheet.replace(/^@import "\.\/([^"]+)".*\n/gm, (line, path) => (draft.removed.includes(path) ? '' : line)),
    );
    back('wireframes/parts/packages.html', packagesMenu('Wireframes', '<a href="round-kit.html">Kit</a>'));
    back(
      'wireframes/index.html',
      nothingYet(
        'wireframes',
        'Wireframes',
        '',
        'No wireframes yet. Ask for a journey and name its screens: <q>wireframe finding an item, opening it and removing it</q>.',
        '<include src="wireframes/parts/packages.html"></include>',
      ),
    );
    back(
      'hifi/index.html',
      nothingYet('hifi', 'High fidelity', '', 'No finished screens yet. Ask for a journey: <q>draw finding an item in high fidelity</q>.'),
    );
    back(
      'components/index.html',
      nothingYet(
        'components',
        'Components',
        '<ul class="kt-cards" data-lab-parts></ul>\n',
        'No parts yet. They come with the first finished screens, or ask for one: <q>design the button with all its states</q>.',
      ),
    );
    if (yes) {
      const lost = unsaved(src, [...draft.removed, ...[...draft.changes.keys()].filter((path) => existsSync(join(src, path)))]);
      if (lost.length)
        refuse(
          `commit first: git is what brings the sample back, and it does not have ${lost.length === 1 ? 'this file' : `these ${lost.length} files`} as now\n${lost
            .slice(0, 12)
            .map((path) => `  src/${path}`)
            .join('\n')}${lost.length > 12 ? `\n  and ${lost.length - 12} more` : ''}`,
        );
    }
    const own = readdirSync(src, { recursive: true, withFileTypes: true })
      .filter((e) => e.isFile() && !e.name.startsWith('.'))
      .map((e) => relative(src, join(e.parentPath, e.name)).split(sep).join('/'))
      .filter((path) => /\//.test(path) && !/^(_lab|review|explorations|design-system|components\/wf)\//.test(path))
      .filter((path) => !STAYS.includes(path) && !draft.removed.includes(path) && !draft.changes.has(path));
    const rounds = readdirSync(join(src, 'explorations')).filter((f) => /^round-\d+\.html$/.test(f)).length;
    const kept =
      (own.length ? `Not of the sample, so it stays:\n${own.map((path) => `  src/${path}`).join('\n')}\n` : '') +
      `Explorations stay as they are: ${rounds} round${rounds === 1 ? '' : 's'}.\n`;
    return (
      kept +
      (yes
        ? 'Next: yarn verify. Then the look: yarn new round for the first directions or, when it is decided, its values in src/theme.css. Then yarn new package <slug> "Name" for the first wireframes.'
        : `Nothing has changed yet. This is what it would remove (-) and make blank (~): yarn new project "${name}" --yes`)
    );
  },

  round(draft) {
    const last = Math.max(0, ...readdirSync(join(draft.src, 'explorations')).map((f) => Number(f.match(/^round-(\d+)\.html$/)?.[1] ?? 0)));
    if (!last) refuse('src/explorations/ has no round-NN.html to start from');
    const file = (/** @type {number} */ n) => `round-${String(n).padStart(2, '0')}.html`;
    const n = last + 1;
    const path = `explorations/${file(n)}`;
    // the last round without what its variants brought: their stylesheets and fonts, and the sections
    const skeleton = draft
      .read(`explorations/${file(last)}`)
      .replace(/<head>[\s\S]*?<\/head>/, (head) =>
        head.replace(
          /[ \t]*(<link\b(?![^>]*"\.\.\/styles\.css")[^>]*>|<include\b[^>]*>[\s\S]*?<\/include>|<style\b[\s\S]*?<\/style>)[ \t]*\n?/g,
          (m, _tag, at) => (head.lastIndexOf('<!--', at) > head.lastIndexOf('-->', at) ? m : ''),
        ),
      )
      .replace('class="lab-sheet-body"', 'class="lab-sheet-body rd-page"')
      .replaceAll(`Round ${last}`, `Round ${n}`)
      .replaceAll(`r${last}-v`, `r${n}-v`);
    draft.create(path, skeleton);
    draft.fill(
      path,
      isSheetBody,
      '.lab-sheet-body',
      `<section class="lab-sheet-section rd-sec" id="r${n}-overview"><div class="rd-over">\n  <div class="rd-top"><h2>Round ${n}</h2></div>\n  <p class="rd-now" id="r${n}-empty">No directions yet.</p>\n  <ol class="rd-list" aria-label="Directions"></ol>\n</div></section>`,
    );
    draft.changes.set(path, { text: draft.read(path), note: 'new' });
    const menu = 'explorations/parts/rounds.html'; // newest first
    const { start } = draft.element(menu, (node) => node.tag === 'nav', '<nav>');
    const rounds = draft.read(menu);
    const first = rounds.indexOf('>', start) + 1;
    draft.edit(menu, `${rounds.slice(0, first)}\n  <a href="${file(n)}">Round ${n}</a>${rounds.slice(first)}`, 'in the menu');
    draft.edit(
      'explorations/index.html',
      draft
        .read('explorations/index.html')
        .replace(/round-\d+\.html/g, file(n))
        .replace(/Round \d+(?=<)/g, `Round ${n}`),
      'opens it',
    );
    return `Next: yarn new variant r${n}-v01 "Name"`;
  },

  variant(draft, [id = '', title], { screens = '3', device }) {
    const [, r, v] = id.match(/^r(\d+)-v(\d\d)$/) ?? refuse(`"${id}" is not a variant — it looks like r1-v02`);
    const name = named(title, 'a variant');
    const count = /^[1-9]$/.test(screens) ? Number(screens) : refuse(`--screens ${screens}: a number from 1 to 9`);
    const path = `explorations/round-${r.padStart(2, '0')}.html`;
    if (!draft.exists(path))
      refuse(
        `no round ${r} — there is ${readdirSync(join(draft.src, 'explorations'))
          .filter((f) => /^round-/.test(f))
          .join(', ')}; yarn new round makes the next`,
      );
    const css = `<link rel="stylesheet" href="${id}.css">`;
    // a round is drawn for the devices of the project too. Its screens say so themselves: one that says nothing is a phone's
    const one = checked(device);
    const devices = one ? [one] : projectDevices(draft.src);
    const wide = devices.some((d) => !d.startsWith('phone'));
    const phone = !devices.length || devices.some((d) => d.startsWith('phone'));
    const { [devices.length > 1 ? 'data-lab-devices' : 'data-lab-device']: said = '' } = saysDevices(devices) ?? {};
    draft.create(`explorations/${id}.css`, `/* R${r} V${v} · ${noted(name)} — every selector under .${id} */\n.${id} {\n}\n`);
    draft.create(
      `explorations/parts/${id}-board.html`,
      `<!-- R${r} V${v} · ${noted(name)} — the direction's board: the idea, colours, type, one specimen. -->\n<div class="lab-board ${id} w-[${wide ? 1452 : 1286}px]">\n  <h2>V${v} · ${escape(name)}</h2>\n</div>\n`,
    );
    const figures = Array.from({ length: count }, (_, i) => {
      const slug = `${id}-${i + 1}`;
      const caption = `R${r} V${v} · Screen ${i + 1}`;
      draft.create(
        `explorations/screen-${slug}.html`,
        page(
          caption,
          `  ${css}\n`,
          `<body data-page="${slug}" class="${id} antialiased">\n  <div class="mx-auto flex min-h-dvh w-full ${wide ? '' : 'max-w-[390px] '}flex-col">\n${phone ? '    <include src="components/status-bar.html">{}</include>\n' : ''}  </div>`,
        ).replace(/<html\b/, said ? `<html data-lab-device${devices.length > 1 ? 's' : ''}="${said}"` : '<html'),
      );
      return figure(slug, caption);
    });
    noLongerEmpty(draft, path, `r${r}-empty`);
    // the layout is _lab/sheet/round.css, the same on every round
    if (draft.read(path).includes('class="rd-list"'))
      draft.append(
        path,
        (n) => hasClass(n, 'rd-list'),
        'list of directions',
        `<li><span class="rd-n">${v}</span><h3><a href="#${id}">${escape(name)}</a></h3></li>`,
        '',
      );
    const section = `<section class="lab-sheet-section rd-sec rd-dir" id="${id}">
  <header class="rd-head"><h2><span class="rd-n">${v}</span> ${escape(name)}</h2></header>
  <div class="lab-sheet-fit rd-fit">
    <div class="rd-board" id="${id}-board"><p class="rd-label"><b>Board</b> The idea, colours and type. A picture, nothing to press.</p><div class="rd-art">
      <include src="explorations/parts/${id}-board.html"></include>
    </div></div>
    <div class="lab-row rd-row">\n${indent(figures.join('\n'), '      ')}\n    </div>
  </div>
</section>`;
    draft.append(path, isSheetBody, '.lab-sheet-body', section, 'its section');
    draft.append(path, (n) => n.tag === 'head', '<head>', css, 'its stylesheet'); // without it the board on the round page has no styles
    return `Next: its look in ${id}.css. A Google Fonts <link> goes in the <head> of the round page and of each screen.`;
  },
};

/**
 * Writes one kind of page into the lab at `root`: the files written, a line each, and what is left to do.
 * @param {string} root @param {string[]} argv
 */
export function scaffold(root, argv) {
  const { positionals, values } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      on: { type: 'string' },
      group: { type: 'string' },
      'new-group': { type: 'string' },
      after: { type: 'string' },
      device: { type: 'string' },
      screens: { type: 'string' },
      kit: { type: 'boolean' },
      hifi: { type: 'boolean' },
      feature: { type: 'string' },
      yes: { type: 'boolean' },
    },
  });
  const [kind = '', ...args] = positionals;
  if (!Object.hasOwn(kinds, kind)) refuse(`${kind ? `no kind "${kind}"` : 'what?'}\n${USAGE}`);
  const takes = TAKES[kind] ?? 0;
  if (args.length > takes)
    refuse(takes ? `one name, in quotes: "${args.slice(takes - 1).join(' ')}"` : `yarn new ${kind} takes nothing after it, not "${args.join(' ')}"`);
  const code = [...args, values.group, values['new-group']].find((s) => s?.includes('{{'));
  if (code) refuse(`"${code}": {{ is template code in a page — write the name without it`);
  const draft = new Draft(join(root, 'src'));
  const next = kinds[kind](draft, args, values);
  if (kind !== 'project' || values.yes) draft.write();
  return { written: draft.says(), next };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  help(import.meta.url);
  try {
    const { written, next } = scaffold(join(dirname(fileURLToPath(import.meta.url)), '..'), process.argv.slice(2));
    console.log(`${written.join('\n')}\n${next}`);
  } catch (e) {
    if (!(e instanceof Refused) && !wrongOption(e)) throw e;
    console.error(`✗ ${/** @type {Error} */ (e).message.split('. To specify')[0]}`);
    process.exitCode = 2;
  }
}
