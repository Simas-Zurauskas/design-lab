// scripts/check.mjs — `yarn verify`: one case per rule, on small labs.
import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { check, classesIn } from '../scripts/check.mjs';
import { LAB_LINE, smallLab } from './support/small-lab.mjs';

const said = async (root, options) => (await check(root, options)).map((p) => `${p.file}${p.line ? `:${p.line}` : ''}  ${p.rule}  ${p.what}`);
/** a hi-fi screen with this body, on its canvas */
const hifi = (body, more = {}) => ({
  'src/hifi/index.html':
    '<figure class="lab-screen"><figcaption><a href="screen-a.html">A</a></figcaption><iframe src="screen-a.html" title="A"></iframe></figure>',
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

test('a misspelled class names the token that was meant; a variant on a class of the project does nothing', async (t) => {
  assert.match(await only(t, hifi('<b class="bg-primry">x</b>')), /did you mean bg-primary\?$/);
  assert.match(
    await only(t, hifi('<b class="hover:wf-btn">x</b>')),
    /hover:wf-btn makes no CSS — wf-btn is not a Tailwind class, so hover: does nothing on it$/,
  );
});

test('a script needs its marker, and a wireframe has none at all', async (t) => {
  assert.match(await only(t, hifi('<script>x()</script>')), /^src\/hifi\/screen-a\.html:2 {2}script {2}.*data-lab-script/);
  assert.match(await only(t, hifi('<b onclick="x()">x</b>')), /script {2}onclick=/);
  assert.deepEqual(await said(smallLab(t, hifi('<script data-lab-script>x()</script>'))), []);
  for (const path of ['src/components/wf/x.html', 'src/wireframes/index.html'])
    assert.match(await only(t, { [path]: '<script data-lab-script>x()</script>' }), /script {2}a wireframe holds no <script>/);
});

test('template code that would ship as text fails, with the cause', async (t) => {
  const part = { 'src/components/hifi/x.html': `<p>\n{{ this.a || '' }}</p>` };
  assert.match(await only(t, hifi('<include src="components/hifi/x.html"></include>', part)), /^src\/hifi\/screen-a\.html:2 {2}template {2}.*without a body/);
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
  const board = (cls, inner) => ({ 'src/hifi/index.html': `<div class="lab-board ${cls}"><p class="${inner}">x</p></div>` });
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
  const root = smallLab(t, { 'src/hifi/index.html': '', 'src/hifi/screen-a.html': `<title>A</title>${LAB_LINE}` });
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

test('an unknown icon, a missing part, a stray radio, a page the build skips and a long AGENTS.md or CLAUDE.md fail', async (t) => {
  assert.match(await only(t, hifi('<i data-lucide="hose"></i>')), /:2 {2}icon {2}Unknown Lucide icon "hose"/);
  assert.match(await only(t, hifi('<include src="components/x.html"></include>')), /:2 {2}include {2}components\/x\.html: no such file/);
  assert.match(await only(t, hifi('<button role="radio" aria-checked="true">A</button>')), /control {2}role="radio" outside/);
  assert.match(await only(t, hifi('', { 'src/hifi/settings-v2.html': '<html></html>' })), /^src\/hifi\/settings-v2\.html {2}build/);
  for (const guide of ['AGENTS.md', 'CLAUDE.md'])
    assert.match(await only(t, { 'src/hifi/index.html': '', [guide]: 'x'.repeat(20 * 1024 + 1) }), new RegExp(`^${guide} {2}size`));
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
