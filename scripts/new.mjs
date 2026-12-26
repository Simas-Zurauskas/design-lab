// SYSTEM — `yarn new`: the pages that touch several files, written and wired so that `yarn verify` passes at once.
//   yarn new screen <section> <slug> "Title" --on <page> [--group "J1 · Name" | --new-group "J2 · Name"] [--device desktop]
//   yarn new package <slug> "Name"                       a wireframe canvas, its tab, its board on the overview
//   yarn new round                                       the next Explorations round, its tab, the redirect to it
//   yarn new variant <r1-v02> "Name" [--screens 3]       a direction in a round: board, stylesheet, screens, its section
// It works out everything first and writes at the end: with a wrong name nothing is written, and it says what there is.
// It never overwrites a file. Tests: test/new.test.mjs.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { parser } from 'posthtml-parser';
import { DEVICES, elements } from './links.mjs';

const USAGE = readFileSync(fileURLToPath(import.meta.url), 'utf8')
  .split('\n')
  .filter((l) => l.startsWith('//   yarn new'))
  .map((l) => l.slice(2))
  .join('\n');

/** a wrong argument: the message says what would be right */
export class Refused extends Error {}
const refuse = (/** @type {string} */ message) => {
  throw new Refused(message);
};

const escape = (/** @type {string} */ s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const indent = (/** @type {string} */ html, /** @type {string} */ by) => html.replace(/^(?=.)/gm, by);
const hasClass = (/** @type {any} */ node, /** @type {string} */ name) => (node.attrs?.class ?? '').split(/\s+/).includes(name);
const plain = (/** @type {any[]} */ nodes) =>
  (nodes ?? [])
    .map((n) => (typeof n === 'string' ? n : plain(n.content)))
    .join('')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .trim();

/** the lab's files as they will be: read from disk, changed here, written together */
class Draft {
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
    for (const [path, { text }] of this.changes) {
      mkdirSync(dirname(join(this.src, path)), { recursive: true });
      writeFileSync(join(this.src, path), text);
    }
    return [...this.changes].map(([path, { note }]) => `${note === 'new' ? '+' : '~'} src/${path}${note === 'new' ? '' : `  ${note}`}`);
  }
}

const isWorld = (/** @type {any} */ n) => 'data-canvas-world' in (n.attrs ?? {});
const isSheetBody = (/** @type {any} */ n) => hasClass(n, 'lab-sheet-body');
const slugged = (/** @type {string | undefined} */ s) =>
  /^[a-z0-9]+(-[a-z0-9]+)*$/.test(s ?? '')
    ? /** @type {string} */ (s)
    : refuse(`"${s ?? ''}" is not a slug — lower-case words joined by "-", such as invite-share-sheet`);
const named = (/** @type {string | undefined} */ s, /** @type {string} */ what) => s?.trim() || refuse(`${what} needs a name in quotes`);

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

/** the scaffold, drawn for another device: its name on <html>, no phone column; the phone's status bar only on a phone */
const onDevice = (/** @type {string} */ html, /** @type {string} */ device) => {
  if (device === 'phone') return html;
  const wide = html.replace(/<html\b/, `<html data-lab-device="${device}"`).replace(' max-w-[390px]', '');
  return device.startsWith('phone')
    ? wide
    : wide.replace(/[ \t]*<include src="components\/status-bar\.html"><\/include>\n\n?/, '').replace(' border-x border-line', '');
};

/** @type {Record<string, (draft: Draft, args: (string | undefined)[], options: Record<string, string | undefined>) => string>} */
const kinds = {
  screen(draft, [section = '', slug, title], { on, group, 'new-group': newGroup, device = 'phone' }) {
    const canvases = (/** @type {string} */ dir) =>
      readdirSync(join(draft.src, dir)).filter(
        (f) => /^(index|round-.*)\.html$/.test(f) && f !== 'round-kit.html' && draft.read(`${dir}/${f}`).includes('data-canvas-world'),
      );
    const sections = readdirSync(draft.src, { withFileTypes: true })
      .filter((d) => d.isDirectory() && !/^(_|components$)/.test(d.name) && canvases(d.name).length)
      .map((d) => d.name);
    if (!sections.includes(section))
      refuse(
        `no canvas section "${section}" — there is ${sections.join(', ')}${section === 'explorations' ? '. A round takes a variant: yarn new variant' : ''}`,
      );
    slugged(slug);
    const name = named(title, 'a screen');
    const wireframe = section === 'wireframes';
    const devices = DEVICES.filter((d) => d !== 'free'); // that one needs a size, typed by hand
    if (!devices.includes(device)) refuse(`no device "${device}" — there is ${devices.join(', ')}`);
    if (wireframe && device !== 'phone') refuse('a wireframe is drawn on the phone — the kit has no other device');
    const pages = canvases(section).filter((f) => !wireframe || f !== 'index.html'); // the wireframes' index is an overview
    const wanted = on && `${on.replace(/\.html$/, '')}.html`;
    const canvas = wanted ? pages.find((f) => f === wanted || f === `round-${wanted}`) : pages.length === 1 ? pages[0] : undefined;
    if (!canvas)
      refuse(
        `${on ? `no canvas "${on}"` : 'which canvas?'} — --on ${pages.map((f) => f.replace(/^round-|\.html$/g, '')).join(' | ') || '…: none yet, yarn new package makes one'}`,
      );
    const path = `${section}/${canvas}`;
    const all = [...elements(parser(draft.read(path)))];
    const groups = all.filter(({ node }) => hasClass(node, 'lab-group-title')).map(({ node }) => plain(node.content));
    const target = newGroup ?? group ?? (groups.length === 1 ? groups[0] : undefined);
    if (newGroup && groups.includes(newGroup)) refuse(`src/${path} has a group "${newGroup}" — use --group`);
    if (!newGroup && (!target || !groups.includes(target)))
      refuse(
        groups.length
          ? `${group ? `no group "${group}"` : 'which group?'} on src/${path} — --group ${groups.map((g) => `"${g}"`).join(' | ')}, or --new-group "Name"`
          : `src/${path} has no group yet — --new-group "J1 · Name"`,
      );

    draft.create(
      `${section}/screen-${slug}.html`,
      wireframe
        ? page(
            name,
            '',
            `<body data-page="${slug}" class="bg-white font-sans text-gray-900 antialiased">
  <!-- ${slug} — what it shows. -->
  <div class="wf-frame">
    <main class="wf-main">
      <div class="wf-top">
        <include src="components/wf/status.html"></include>
        <include src="components/wf/nav-bar.html">${JSON.stringify({ back: '#', title: name }).replace(/</g, '\\u003c')}</include>
      </div>
      <div class="px-4">
      </div>
    </main>
  </div>`,
          )
        : onDevice(draft.read('hifi/screen-01.html'), device)
            .replace(/<title>[^<]*/, () => `<title>${escape(name)}`)
            .replace(/data-page="[^"]*"/, `data-page="${slug}"`)
            .replace(/(<h1[^>]*>)[^<]*/, (_, h1) => h1 + escape(name)),
    );
    const note = wireframe ? `  <include src="components/wf/note.html">{"slug": "${slug}", "text": "What it shows, in one line."}</include>\n` : '';
    const frame = figure(/** @type {string} */ (slug), name, note);
    if (newGroup) {
      const block = `<section class="lab-group">\n  <h2 class="lab-group-title">${escape(newGroup)}</h2>\n  <div class="lab-row">\n${indent(frame, '    ')}\n  </div>\n</section>`;
      const holdsGroups = (/** @type {any} */ n) => hasClass(n, 'lab-row') && (n.content ?? []).some((/** @type {any} */ c) => hasClass(c, 'lab-group'));
      if (all.some(({ node }) => holdsGroups(node))) draft.append(path, holdsGroups, 'row of groups', block, `group "${newGroup}" with frame-${slug}`);
      else draft.append(path, isWorld, 'canvas', `<div class="lab-row">\n${indent(block, '  ')}\n</div>`, `group "${newGroup}" with frame-${slug}`);
    } else {
      const inGroup = (/** @type {any} */ n, /** @type {any[]} */ above) =>
        hasClass(n, 'lab-row') && (above.at(-1)?.content ?? []).some((/** @type {any} */ c) => hasClass(c, 'lab-group-title') && plain(c.content) === target);
      draft.append(path, inGroup, `.lab-row in the group "${target}"`, frame, `frame-${slug} in "${target}"`);
    }
    return wireframe
      ? 'Next: the header comment and the canvas note say what it shows; links to it from other screens.'
      : 'Next: its content, from theme tokens and components; links to it from other screens.';
  },

  package(draft, [slug, title]) {
    slugged(slug);
    const name = named(title, 'a package');
    const path = `wireframes/round-${slug}.html`;
    draft.create(
      path,
      draft
        .read('wireframes/index.html')
        .replace(/<title>[^<]*/, () => `<title>Wireframes · ${escape(name)} — Design Lab`)
        .replace(/aria-label="[^"]*overview[^"]*"/i, () => `aria-label="${escape(name)} canvas"`),
    );
    const board = (/** @type {string} */ width, /** @type {string} */ heading, more = '') =>
      `<div class="lab-board wf-board ${width}">\n  <h2>${heading}</h2>\n  <p>What this package covers.</p>\n${more}</div>`;
    draft.fill(
      path,
      isWorld,
      'canvas',
      `<div class="lab-row">\n${indent(board('w-[820px]', escape(name), '  <p><a href="index.html">← Overview</a> · <a href="round-kit.html">Kit</a></p>\n'), '  ')}\n</div>`,
    );
    draft.changes.set(path, { text: draft.read(path), note: 'new' });

    const tabs = 'wireframes/parts/packages.html';
    const tab = `<a href="round-${slug}.html">${escape(name)}</a>`;
    const text = draft.read(tabs);
    const kit = text.search(/[ \t]*<a href="round-kit\.html"/); // the kit stays the last tab
    if (kit >= 0) draft.edit(tabs, `${text.slice(0, kit)}  ${tab}\n${text.slice(kit)}`, 'its tab');
    else draft.append(tabs, (n) => n.tag === 'nav', '<nav>', tab, 'its tab');

    const overview = 'wireframes/index.html';
    const onOverview = board('w-[520px]', tab);
    const boards = (/** @type {any} */ n) =>
      hasClass(n, 'lab-row') &&
      [...elements(n.content)].some(({ node, ancestors }) => /^round-/.test(node.attrs?.href ?? '') && ancestors.some((a) => a.tag === 'h2'));
    if ([...elements(parser(draft.read(overview)))].some(({ node }) => boards(node)))
      draft.append(overview, boards, 'row of package boards', onOverview, 'its board');
    else draft.append(overview, isWorld, 'canvas', `<div class="lab-row">\n${indent(onOverview, '  ')}\n</div>`, 'its board');
    return `Next: what it covers, on both boards; then yarn new screen wireframes <slug> "Title" --on ${slug} --new-group "J1 · Name"`;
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
      .replaceAll(`Round ${last}`, `Round ${n}`)
      .replaceAll(`r${last}-v`, `r${n}-v`);
    draft.create(path, skeleton);
    draft.fill(
      path,
      isSheetBody,
      '.lab-sheet-body',
      `<section class="lab-sheet-section" id="r${n}-empty">\n  <h2 class="lab-sheet-title">Round ${n}</h2>\n  <p>No directions yet.</p>\n</section>`,
    );
    draft.changes.set(path, { text: draft.read(path), note: 'new' });
    draft.append('explorations/parts/rounds.html', (node) => node.tag === 'nav', '<nav>', `<a href="${file(n)}">Round ${n}</a>`, 'its tab');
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

  variant(draft, [id = '', title], { screens = '3' }) {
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
    draft.create(`explorations/${id}.css`, `/* R${r} V${v} · ${name.replaceAll('*/', '')} — every selector under .${id} */\n.${id} {\n}\n`);
    draft.create(
      `explorations/parts/${id}-board.html`,
      `<!-- R${r} V${v} · ${name.replaceAll('--', '-')} — the direction's board: the idea, colours, type, one specimen. -->\n<div class="lab-board ${id} w-[1286px]">\n  <h2>V${v} · ${escape(name)}</h2>\n</div>\n`,
    );
    const figures = Array.from({ length: count }, (_, i) => {
      const slug = `${id}-${i + 1}`;
      const caption = `R${r} V${v} · Screen ${i + 1}`;
      draft.create(
        `explorations/screen-${slug}.html`,
        page(
          caption,
          `  ${css}\n`,
          `<body data-page="${slug}" class="${id} antialiased">\n  <div class="mx-auto flex min-h-dvh w-full max-w-[390px] flex-col">\n    <include src="components/status-bar.html"></include>\n  </div>`,
        ),
      );
      return figure(slug, caption);
    });
    const text = draft.read(path);
    if (text.includes(`id="r${r}-empty"`)) {
      const { start, end } = draft.element(path, (n) => n.attrs?.id === `r${r}-empty`, 'placeholder');
      draft.edit(path, text.slice(0, text.lastIndexOf('\n', start) + 1) + text.slice(end).replace(/^[ \t]*\n/, ''), '');
    }
    const section = `<section class="lab-sheet-section" id="${id}"><div class="lab-sheet-fit">\n  <include src="explorations/parts/${id}-board.html"></include>\n  <div class="lab-row">\n${indent(figures.join('\n'), '    ')}\n  </div>\n</div></section>`;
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
    options: { on: { type: 'string' }, group: { type: 'string' }, 'new-group': { type: 'string' }, device: { type: 'string' }, screens: { type: 'string' } },
  });
  const [kind = '', ...args] = positionals;
  if (!Object.hasOwn(kinds, kind)) refuse(`${kind ? `no kind "${kind}"` : 'what?'}\n${USAGE}`);
  const draft = new Draft(join(root, 'src'));
  const next = kinds[kind](draft, args, values);
  return { written: draft.write(), next };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const { written, next } = scaffold(join(dirname(fileURLToPath(import.meta.url)), '..'), process.argv.slice(2));
    console.log(`${written.join('\n')}\n${next}`);
  } catch (e) {
    const wrongOption = e instanceof Error && 'code' in e && String(e.code).startsWith('ERR_PARSE_ARGS');
    if (!(e instanceof Refused) && !wrongOption) throw e;
    console.error(`✗ ${e.message}`);
    process.exitCode = 2;
  }
}
