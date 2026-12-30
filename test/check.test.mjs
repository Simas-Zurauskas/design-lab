// scripts/check.mjs — `yarn verify`: one case per rule, on small labs.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, rmSync, symlinkSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { check, classesIn } from '../scripts/check.mjs';
import { LAB_LINE, smallLab } from './support/small-lab.mjs';

const project = join(dirname(fileURLToPath(import.meta.url)), '..');
const said = async (root, options) => (await check(root, options)).map((p) => `${p.file}${p.line ? `:${p.line}` : ''}  ${p.rule}  ${p.what}`);
const FIRST = '<section class="lab-sheet-section rd-sec"><div class="rd-over"></div></section>';
/** a section's front, on the shared layout and with nothing to report */
const FRONT = `<div class="lab-sheet-body rd-page">${FIRST}</div>`;
const FRAME = '<figure class="lab-screen"><figcaption><a href="screen-a.html">A</a></figcaption><iframe src="screen-a.html" title="A"></iframe></figure>';
/** a hi-fi screen with this body, on the page of its package */
const hifi = (body, more = {}) => ({
  'src/hifi/index.html': FRONT,
  'src/hifi/round-one.html': `<div class="lab-sheet-body rd-page">${FIRST}<section class="lab-sheet-section rd-sec rd-dir"><header class="rd-head"></header>${FRAME}</section></div>`,
  'src/hifi/screen-a.html': `<title>A</title>\n${body}\n${LAB_LINE}`,
  ...more,
});
/** the only problem of a lab, as text */
const only = async (t, files) => {
  const problems = await said(smallLab(t, files));
  assert.equal(problems.length, 1, problems.join('\n') || 'no problem found');
  return problems[0];
};

test('a lab that keeps the rules has no problems', async (t) => {
  const part = `<!-- Locals: label, on --><b class="wf-btn{{ this.on ? ' text-primary' : '' }} hover:text-ink group rounded-card hook-name text-lead">{{ this.label || '' }}</b>`;
  const root = smallLab(
    t,
    hifi('<include src="components/hifi/part.html">{"label": "Go", "on": true}</include><p class="bg-line/50 shadow-md w-[390px] text-(--color-ink)">x</p>', {
      'src/components/hifi/part.html': part,
      'src/components/hifi/css/x.css':
        '.text-lead { margin: 0 } .x { color: var(--color-ink); background: color-mix(in srgb, var(--color-line) 40%, transparent) url("a.svg#fff"); -webkit-mask: linear-gradient(#000, transparent); outline-color: rgb(from var(--color-ink) r g b / 50%); }',
    }),
  );
  assert.deepEqual(await said(root), []);
});

test('a colour that is not a token fails in every place hi-fi can write one', async (t) => {
  const at = async (files) => (await only(t, files)).replace(/ is not a theme token.*/, '');
  assert.equal(await at(hifi('<p class="p-2\n hover:bg-orange-500">x</p>')), 'src/hifi/screen-a.html:3  token  hover:bg-orange-500');
  assert.equal(await at(hifi('<p class="text-[oklch(0.6_0.2_30)]">x</p>')), 'src/hifi/screen-a.html:2  token  text-[oklch(0.6_0.2_30)]');
  assert.equal(await at(hifi('<p class="text-[tomato]">x</p>')), 'src/hifi/screen-a.html:2  token  text-[tomato]');
  assert.equal(await at(hifi('<p style="padding: 0; color: tomato">x</p>')), 'src/hifi/screen-a.html:2  token  color: tomato');
  assert.equal(await at(hifi('<style>\n.x { border: 1px solid #f00 }\n</style>')), 'src/hifi/screen-a.html:3  token  border: #f00');
  assert.equal(await at(hifi('<svg><path fill="#ff0000"/></svg>')), 'src/hifi/screen-a.html:2  token  fill="#ff0000"');
  const css = (text) => hifi('', { 'src/components/hifi/css/x.css': text });
  assert.equal(await at(css('/* #fff */\n.x {\n  --edge: #f00;\n}')), 'src/components/hifi/css/x.css:3  token  --edge: #f00');
  assert.equal(await at(css('.x { color: var(--color-red-500); }')), 'src/components/hifi/css/x.css:1  token  color: var(--color-red-500)');
  assert.equal(await at(css('.x { @apply p-2 bg-red-500; }')), 'src/components/hifi/css/x.css:1  token  bg-red-500');
});

test('a colour or a token in a wireframe fails; gray, white and black pass', async (t) => {
  const kit = (html) => ({ 'src/components/wf/x.html': html });
  assert.match(await only(t, kit('<b class="bg-blue-500">x</b>')), /^src\/components\/wf\/x\.html:1 {2}gray {2}bg-blue-500 /);
  assert.match(await only(t, kit('<b class="text-primary">x</b>')), /gray {2}text-primary /);
  assert.match(await only(t, kit('<b style="color: #eee">x</b>')), /gray {2}color: #eee /);
  assert.deepEqual(await said(smallLab(t, kit('<b class="bg-gray-100 text-black border-white" style="color: white">x</b>'))), []);
});

test('a round may use any colour', async (t) => {
  assert.deepEqual(await said(smallLab(t, { 'src/explorations/index.html': '<b class="bg-red-500" style="color: #123456">x</b>' })), []);
});

test('a round page without the one layout fails, wherever it leaves it; with it, and for a compare strip, it passes', async (t) => {
  const over = '<section class="lab-sheet-section rd-sec" id="over"><div class="rd-over"></div></section>';
  const frame = '<div class="lab-screen"></div>';
  const round = (sections, body = 'lab-sheet-body rd-page', head = '') => ({
    'src/explorations/round-01.html': `${head}\n<div class="${body}">\n${sections}</div>`,
  });
  const dir = (inner, cls = 'rd-sec') => `${over}\n<section class="lab-sheet-section ${cls}" id="v01">${inner}</section>`;
  const at = /^src\/explorations\/round-01\.html:/;
  assert.match(await only(t, round(over, 'lab-sheet-body')), /round-01\.html:2 {2}round {2}without class rd-page/);
  assert.match(await only(t, round('<section class="lab-sheet-section rd-sec" id="v01"></section>')), /:3 {2}round {2}the first section is the overview/);
  assert.match(await only(t, round(dir(frame, ''))), /:4 {2}round {2}a section of a round/);
  assert.match(await only(t, round(dir(frame))), /:4 {2}round {2}a direction starts with/);
  const sticky = await only(t, round(over, undefined, '<style>.rd-head { position: sticky }</style>'));
  assert.match(sticky, at);
  assert.match(sticky, /round {2}nothing on a round page stays on top/);
  assert.deepEqual(await said(smallLab(t, round(dir(`<header class="rd-head"></header>${frame}`)))), []);
  assert.deepEqual(await said(smallLab(t, round(dir(`<div class="rd-grid">${frame}</div>`)))), []);
});

test('a page of parts keeps the shared layout and shows every part of its folder; a feature says its step', async (t) => {
  const over = (inner = '') => `<section class="lab-sheet-section rd-sec"><div class="rd-over">${inner}</div></section>`;
  const lay = (inner) => `<title>P</title><div class="lab-sheet-body rd-page">${inner}</div>`;
  const shows = (part, rule = '<p class="kt-rule">When.</p>') => `<section data-lab-part="${part}">${rule}<figure class="kt-spec"></figure></section>`;
  const part = 'components/hifi/x.html';
  const page = (html) => ({ 'src/components/index.html': html, [`src/${part}`]: '<b>x</b>' });
  assert.deepEqual(await said(smallLab(t, page(lay(over() + shows(part))))), []);
  assert.match(await only(t, page(lay(shows(part)))), /layout {2}the first section says what the page is/);
  assert.match(await only(t, page(lay(over()))), /part {2}components\/hifi\/x\.html is not shown/);
  assert.match(await only(t, page(lay(over() + shows(part, '')))), /part {2}components\/hifi\/x\.html has no rule/);
  assert.match(await only(t, page(lay(over() + shows(part) + shows('components/hifi/y.html')))), /part {2}components\/hifi\/y\.html: no such file/);
  assert.match(await only(t, page('<title>P</title>')), /layout {2}not on the shared layout/);
  const feature = (step) => ({ 'src/feature-x/index.html': lay(over(`<ol data-lab-steps="${step}"></ol>`)) });
  assert.deepEqual(await said(smallLab(t, feature('Design'))), []);
  assert.match(await only(t, feature('Doing')), /step {2}"Doing" is no step/);
  const file = (name) => ({ [`src/feature-x/parts/${name}.html`]: '<b class="bg-gray-100">x</b>' });
  assert.deepEqual(await said(smallLab(t, file('wf-a'))), []);
  assert.match(await only(t, file('a')), /token {2}bg-gray-100 /);
});

test('a page of screens keeps the shared layout, and the front of its section only opens it', async (t) => {
  const over = FIRST;
  const lay = (inner) => `<title>P</title><div class="lab-sheet-body rd-page">\n${inner}</div>`;
  const row = (cls, head = '<header class="rd-head"></header>') => `<section class="lab-sheet-section rd-sec ${cls}" id="one">${head}${FRAME}</section>`;
  const at = (path, html) => ({
    [`src/${path.split('/')[0]}/index.html`]: FRONT,
    [`src/${path.split('/')[0]}/screen-a.html`]: `<title>A</title>${LAB_LINE}`,
    [`src/${path}`]: html,
  });
  for (const path of ['wireframes/round-shop.html', 'hifi/round-shop.html']) {
    assert.deepEqual(await said(smallLab(t, at(path, lay(over + row('rd-dir'))))), []);
    assert.match(await only(t, at(path, lay(row('rd-dir')))), /layout {2}the first section says what the page is/);
    assert.match(await only(t, at(path, lay(over + row('')))), /layout {2}a row of screens is a \.rd-dir/);
    assert.match(await only(t, at(path, lay(over + row('rd-dir', '')))), /layout {2}a row of screens is a \.rd-dir/);
    assert.match(await only(t, at(path, `<title>P</title>${FRAME}`)), /layout {2}not on the shared layout/);
  }
  assert.match(await only(t, { 'src/design-system/index.html': '<title>P</title>' }), /layout {2}not on the shared layout/);
  const many = (/** @type {number} */ n) => at('hifi/round-many.html', lay(over + row('rd-dir').replace(FRAME, FRAME.repeat(n))));
  assert.match(await only(t, many(25)), /^src\/hifi\/round-many\.html {2}layout {2}25 screens on one page, 24 at most/);
  assert.deepEqual(await said(smallLab(t, many(24))), []);
  assert.match(await only(t, at('hifi/index.html', lay(over + row('rd-dir')))), /layout {2}screens are on a package page/);
  assert.deepEqual(await said(smallLab(t, { 'src/hifi/index.html': lay(over) })), []);
  assert.deepEqual(await said(smallLab(t, { 'src/hifi/index.html': '<meta http-equiv="refresh" content="0; url=#">' })), []);
});

test('a renamed token or local fails where the old name is still used', async (t) => {
  const token = await only(
    t,
    hifi('<p>\n<b class="border-line">x</b></p>', {
      'src/theme.css': '@theme static {\n  --color-border: #e3e3e7;\n}',
      'src/styles.css': '@import "tailwindcss";\n@import "./theme.css";',
    }),
  );
  assert.match(token, /^src\/hifi\/screen-a\.html:3 {2}class {2}border-line makes no CSS/);
  const local = await only(
    t,
    hifi('<include src="components/hifi/button.html">{"label": "Go",\n "variant": "primary"}</include>', {
      'src/components/hifi/button.html': `<!-- Locals: label, variant --><b class="variant{{ this.kind ? ' is-' + this.kind : '' }}">{{ this.label || '' }}</b>`,
    }),
  );
  assert.equal(local, 'src/hifi/screen-a.html:3  include  components/hifi/button.html has no local "variant" — it reads kind, label');
});

test('a device the lab does not know is named in theme.css, with the line', async (t) => {
  const theme = (devices) => ({ 'src/theme.css': `@theme static {\n  --color-ink: #1a1a1c;\n}\n:root {\n  --devices: ${devices};\n}` });
  assert.deepEqual(await said(smallLab(t, theme('phone desktop'))), []);
  assert.match(await only(t, theme('phone destkop')), /^src\/theme\.css:5 {2}device {2}.*destkop/);
});

test('a misspelled class names the token that was meant; a variant on a class of the project does nothing', async (t) => {
  assert.match(await only(t, hifi('<b class="bg-primry">x</b>')), /did you mean bg-primary\?$/);
  assert.match(
    await only(t, hifi('<b class="hover:wf-btn">x</b>')),
    /hover:wf-btn makes no CSS — wf-btn is not a Tailwind class, so hover: does nothing on it$/,
  );
});

test('a picture that is not there fails, in a part too; one from elsewhere is left alone', async (t) => {
  assert.match(await only(t, hifi('<img src="img/a.webp" alt="">')), /^src\/hifi\/screen-a\.html:2 {2}file {2}img\/a\.webp: no such picture/);
  assert.match(
    await only(
      t,
      hifi('<include src="components/hifi/x.html">{"n": "b"}</include>', {
        'src/components/hifi/x.html': `<img srcset="../hifi/img/{{ this.n || 'a' }}.webp 2x" alt="">`,
      }),
    ),
    /img\/b\.webp: no such picture/,
  );
  assert.deepEqual(
    await said(smallLab(t, hifi('<img src="img/50%25.png" alt=""><img src="data:image/gif;base64,R0lGOD" alt="">', { 'src/hifi/img/50%.png': 'x' }))),
    [],
  );
});

test('a script needs its marker, and a wireframe has none at all', async (t) => {
  assert.match(await only(t, hifi('<script>x()</script>')), /^src\/hifi\/screen-a\.html:2 {2}script {2}.*data-lab-script/);
  assert.match(await only(t, hifi('<b onclick="x()">x</b>')), /script {2}onclick=/);
  assert.deepEqual(await said(smallLab(t, hifi('<script data-lab-script>x()</script>'))), []);
  for (const path of ['src/components/wf/x.html', 'src/wireframes/parts/x.html'])
    assert.match(await only(t, { [path]: '<script data-lab-script>x()</script>' }), /script {2}a wireframe holds no <script>/);
});

test('template code that would ship as text fails, with the cause', async (t) => {
  const part = { 'src/components/hifi/x.html': `<p>\n{{ this.a || '' }}</p>` };
  assert.deepEqual(await said(smallLab(t, hifi('<include src="components/hifi/x.html"></include>', part))), []);
  assert.match(await only(t, hifi('<p>{{ this.a }}</p>')), /^src\/hifi\/screen-a\.html:2 {2}template {2}.*never a page itself/);
  assert.match(await only(t, hifi('<include src="components/hifi/x.html">{"a": "<b>1</b>"}</include>', part)), /a <b> in the locals/);
  assert.match(await only(t, hifi('<include src="components/hifi/x.html">{"a": 1,}</include>', part)), /^src\/hifi\/screen-a\.html:2 {2}include {2}.*not JSON/);
  assert.match(await only(t, hifi('<p>{{ name }}</p>')), /^src\/hifi\/screen-a\.html:2 {2}template {2}.*never a page itself/);
  const between = hifi('<include src="components/hifi/x.html">{"a": 1}</include>', {
    'src/components/hifi/x.html': `<p class="{{ this.a }}" {{ this.b }}>x</p>`,
  });
  assert.match(await only(t, between), /template {2}.*between attributes/);
});

test('animation next to animation-timeline fails, in a stylesheet and in a <style>; apart they pass', async (t) => {
  const both = '.x {\n  animation: a linear;\n  animation-timeline: scroll();\n}';
  assert.match(await only(t, hifi('', { 'src/hifi/x.css': both })), /^src\/hifi\/x\.css:2 {2}timeline/);
  assert.match(await only(t, { 'src/explorations/index.html': `<style>\n${both}</style>` }), /^src\/explorations\/index\.html:3 {2}timeline/);
  assert.deepEqual(
    await said(smallLab(t, hifi('', { 'src/hifi/x.css': '.x { animation: a 1s; } .y { animation-name: a; animation-timeline: view(); }' }))),
    [],
  );
});

test('a viewport breakpoint inside a board fails, on the board and below it; a container query passes', async (t) => {
  const board = (cls, inner) => ({ 'src/hifi/index.html': `${FRONT}<div class="lab-board ${cls}"><p class="${inner}">x</p></div>` });
  assert.match(await only(t, board('w-[390px] md:p-4', '')), /board {2}md:p-4/);
  assert.match(await only(t, board('w-[390px]', 'max-lg:hidden')), /board {2}max-lg:hidden/);
  assert.deepEqual(await said(smallLab(t, board('w-[390px]', '@md:p-4'))), []);
});

test('a screen needs the lab line, a title and unique ids that its labels reach', async (t) => {
  const screen = (html) => ({ ...hifi(''), 'src/hifi/screen-a.html': html });
  assert.match(await only(t, screen('<title>A</title>')), /^src\/hifi\/screen-a\.html {2}lab-line/);
  const untitled = smallLab(t, screen(LAB_LINE));
  assert.match((await said(untitled, { only: [join(untitled, 'src/hifi/screen-a.html')] })).join(), /^src\/hifi\/screen-a\.html {2}title {2}no <title>/);
  assert.match(await only(t, hifi('<b id="a"></b>\n<b id="a"></b>')), /^src\/hifi\/screen-a\.html:2 {2}id {2}id "a" is used 2 times/);
  assert.match(await only(t, hifi('<b aria-labelledby="gone">x</b>')), /:2 {2}id {2}aria-labelledby="gone" points at no element/);
  assert.deepEqual(await said(smallLab(t, screen('<title>A</title><meta http-equiv="refresh" content="0; url=screen-a.html">'))), []); // an old address
});

test('a screen on no canvas fails the whole run, not a run on one file', async (t) => {
  const root = smallLab(t, { 'src/hifi/index.html': FRONT, 'src/hifi/screen-a.html': `<title>A</title>${LAB_LINE}` });
  assert.match((await said(root)).join(), /^src\/hifi\/screen-a\.html {2}canvas/);
  assert.deepEqual(await said(root, { only: [join(root, 'src/hifi/screen-a.html')] }), []);
});

test('the problems of yarn links come with a line, in the part that has them', async (t) => {
  const part = { 'src/components/hifi/x.html': `<p>\n<a href="#"><i data-lucide="x"></i></a>{{ this.a || '' }}</p>` };
  assert.equal(
    await only(t, hifi('<include src="components/hifi/x.html">{}</include>', part)),
    'src/components/hifi/x.html:2  links  [icon x] has no accessible name — add aria-label',
  );
  assert.match(await only(t, hifi('<a href="screen-b.html">B</a>')), /^src\/hifi\/screen-a\.html:2 {2}links {2}"B" links to screen-b\.html — no such page/);
});

test('a stylesheet that cannot be read is one problem, with its file and line, not a crash', async (t) => {
  const css = (/** @type {Record<string, string>} */ files) => only(t, hifi('<p class="text-nothing">x</p>', files));
  const styles = '@import "tailwindcss" source(none);\n@import "./theme.css";\n';
  assert.match(await css({ 'src/theme.css': '@theme static {\n  --color-ink: #111;\n}\n}\n' }), /^src\/theme\.css:4 {2}css {2}Unexpected }/);
  assert.match(await css({ 'src/styles.css': `${styles}.a { color: red` }), /^src\/styles\.css:3 {2}css {2}Unclosed block/);
  assert.match(await css({ 'src/styles.css': `${styles}.a { @apply nope-1; }` }), /^src\/styles\.css:3 {2}css {2}.*`nope-1`/);
  assert.match(await css({ 'src/styles.css': styles.replace('./', '') }), /^src\/styles\.css:2 {2}css {2}Cannot find module 'theme\.css' —/);
  assert.match(await only(t, { 'src/store/index.html': '' }), /^src\/store\/index\.html {2}layout/); // nor an empty page
});

test('a folder means every file in it', (t) => {
  const root = smallLab(t, { ...hifi('<p class="text-red-500">x</p>'), 'package.json': '{ "source": ["src/*/*.html"] }' });
  for (const part of ['scripts', 'src/_lab']) cpSync(join(project, part), join(root, part), { recursive: true });
  symlinkSync(join(project, 'node_modules'), join(root, 'node_modules'), 'junction');
  const { status, stdout } = spawnSync(process.execPath, ['scripts/check.mjs', 'src/hifi'], { cwd: root, encoding: 'utf8' });
  assert.match(stdout, /^src\/hifi\/screen-a\.html:2 {2}token {2}text-red-500/);
  assert.equal(status, 1);
});

test('an unknown icon, a missing part, a stray radio, a page the build skips and a long AGENTS.md or CLAUDE.md fail', async (t) => {
  assert.match(await only(t, hifi('<i data-lucide="hose"></i>')), /:2 {2}icon {2}Unknown Lucide icon "hose"/);
  assert.match(await only(t, hifi('<include src="components/x.html"></include>')), /:2 {2}include {2}components\/x\.html: no such file/);
  assert.match(await only(t, hifi('<button role="radio" aria-checked="true">A</button>')), /control {2}role="radio" outside/);
  assert.match(await only(t, hifi('', { 'src/hifi/settings-v2.html': '<html></html>' })), /^src\/hifi\/settings-v2\.html {2}build/);
  for (const guide of ['AGENTS.md', 'CLAUDE.md'])
    assert.match(await only(t, { 'src/hifi/index.html': FRONT, [guide]: 'x'.repeat(20 * 1024 + 1) }), new RegExp(`^${guide} {2}size`));
});

test('classes are read out of an expression: its branches, not what it compares or what a word is glued to', () => {
  assert.deepEqual(classesIn(`a b{{ this.x === 'no' ? ' c d' : '' }} e-{{ this.y ? 'f' : 'g' }} {{ this.z || 'h i' }} {{ 'j-' + this.k }}`), [
    'a',
    'c',
    'd',
    'h',
    'i',
  ]);
});

test('only the files asked for are read', async (t) => {
  const root = smallLab(t, hifi('<b class="text-red-500">x</b>', { 'src/hifi/screen-b.html': '<b class="text-red-500">x</b>' }));
  rmSync(join(root, 'src/hifi/index.html'));
  const files = new Set((await check(root, { only: [join(root, 'src/hifi/screen-a.html')] })).map((p) => p.file));
  assert.deepEqual([...files], ['src/hifi/screen-a.html']);
});

test('what a rule asks for beside the markup: a name on a choice, a width on a board, no browser storage', async (t) => {
  const radios = '<button role="radio" aria-checked="true">Day</button>';
  assert.match(await only(t, hifi(`<div role="radiogroup">${radios}</div>`)), /:2 {2}name {2}a radiogroup with no name/);
  assert.match(await only(t, hifi('<div class="lab-board p-4">x</div>')), /:2 {2}board {2}a board with no width/);
  assert.match(await only(t, hifi("<script data-lab-script>localStorage.setItem('a', 1)</script>")), /:2 {2}script {2}localStorage is shared/);
  const fine = `<div role="radiogroup" aria-label="When">${radios}</div><div class="lab-board w-[896px]">x</div>`;
  assert.deepEqual(await said(smallLab(t, hifi(fine))), []);
});

test('a word in a class string of a part is not one of its locals', async (t) => {
  const part = { 'src/components/hifi/x.html': `<b class="{{ this.big ? 'text-lg' : '' }}">{{ this['label'] || '' }}</b>` };
  assert.match(await only(t, hifi('<include src="components/hifi/x.html">{"text": "Go"}</include>', part)), /has no local "text"/);
  assert.deepEqual(await said(smallLab(t, hifi('<include src="components/hifi/x.html">{"label": "Go", "big": true}</include>', part))), []);
});

test('the launch pages: theme colours in a mail, a mail that says who it is from, a store text within its limit', async (t) => {
  const listing = (text) => ({ 'src/store/index.html': FRONT.replace('</div></section>', `</div></section><dl data-lab-store="App Store">\n${text}</dl>`) });
  assert.deepEqual(await said(smallLab(t, listing('<div data-lab-text="name">Tern</div>'))), []);
  assert.match(await only(t, listing(`<div data-lab-text="name">${'x'.repeat(31)}</div>`)), /^src\/store\/index\.html:2 {2}store {2}.*1 too many/);

  const window = (locals) => `<include src="_lab/kit/mail.html">${JSON.stringify(locals)}</include>`;
  const mail = (body) => ({
    'src/_lab/kit/mail.html': "<!-- Locals: sender, subject, preview --><p>{{ this.sender || '' }}{{ this.subject || '' }}{{ this.preview || '' }}</p>",
    'src/emails/index.html': `<div class="lab-sheet-body rd-page">${FIRST}<section class="lab-sheet-section rd-sec rd-dir"><header class="rd-head"></header>${FRAME}</section></div>`,
    'src/emails/screen-a.html': `<title>A</title>\n${body}\n${LAB_LINE}`,
  });
  const whole = { sender: 'Tern', subject: 'Hello', preview: 'Hi' };
  assert.deepEqual(await said(smallLab(t, mail(window(whole)))), []);
  assert.match(await only(t, mail('<p>x</p>')), /mail {2}/);
  assert.match(await only(t, mail(window({ ...whole, subject: undefined }))), /mail {2}.*no subject/);
  assert.match(await only(t, mail(`${window(whole)}<p class="bg-orange-500">x</p>`)), /token {2}bg-orange-500/);
});
