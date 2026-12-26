// scripts/new.mjs — `yarn new`: each kind, on a copy of this lab, leaves nothing for `yarn verify` to report.
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { check, format } from '../scripts/check.mjs';
import { readPage } from '../scripts/links.mjs';
import { Refused, scaffold } from '../scripts/new.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const copy = (t) => {
  const lab = realpathSync(mkdtempSync(join(tmpdir(), 'lab-new-')));
  t.after(() => rmSync(lab, { recursive: true, force: true }));
  for (const name of ['src', 'package.json']) cpSync(join(root, name), join(lab, name), { recursive: true });
  return lab;
};
const files = (lab) =>
  readdirSync(join(lab, 'src'), { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => join(e.parentPath, e.name));
const page = (lab, path) => readPage(join(lab, 'src', path), join(lab, 'src'));
/** the problems the lab did not have before */
const added = async (lab, before) => (await check(lab)).map(format).filter((p) => !before.includes(p));

test('a package, a screen in a new group and one more beside it are wired up and pass', async (t) => {
  const lab = copy(t);
  const before = (await check(lab)).map(format);
  scaffold(lab, ['package', 'zz-shop', 'Shop & "more"']);
  scaffold(lab, ['screen', 'wireframes', 'zz-cart', 'Cart · "2" & up', '--on', 'zz-shop', '--new-group', 'J1 · Buy & pay']);
  scaffold(lab, ['screen', 'wireframes', 'zz-paid', 'Paid', '--on', 'round-zz-shop.html']); // one group: no need to name it
  assert.deepEqual(await added(lab, before), []);
  assert.deepEqual(
    page(lab, 'wireframes/round-zz-shop.html').frames.map((f) => [f.src, f.caption]),
    [
      ['screen-zz-cart.html', 'Cart · "2" & up'],
      ['screen-zz-paid.html', 'Paid'],
    ],
  );
  assert.equal(page(lab, 'wireframes/screen-zz-cart.html').title, 'Cart · "2" & up');
  // the include's JSON takes the title as it is: an entity in it would show on the screen
  assert.match(readFileSync(join(lab, 'src/wireframes/screen-zz-cart.html'), 'utf8'), /"title":"Cart · \\"2\\" & up"/);
  const toPackage = page(lab, 'wireframes/index.html').links.filter((l) => l.href === 'round-zz-shop.html');
  assert.deepEqual(
    toPackage.map((l) => l.label),
    ['"Shop & "more""', '"Shop & "more""'],
  ); // its tab and its board
});

test('a hi-fi screen starts from the scaffold and lands on the canvas', async (t) => {
  const lab = copy(t);
  const before = (await check(lab)).map(format);
  scaffold(lab, ['screen', 'hifi', 'zz-home', 'Home', '--on', 'index', '--new-group', 'ZZ']);
  assert.deepEqual(await added(lab, before), []);
  assert.ok(page(lab, 'hifi/index.html').frames.some((f) => f.src === 'screen-zz-home.html'));
  scaffold(lab, ['screen', 'hifi', 'zz-web', 'Web', '--on', 'index', '--group', 'ZZ', '--device', 'desktop']);
  assert.deepEqual(await added(lab, before), []);
  const web = readFileSync(join(lab, 'src/hifi/screen-zz-web.html'), 'utf8');
  assert.match(web, /<html data-lab-device="desktop" lang="en">/);
  assert.doesNotMatch(web, /390px|status-bar/);
});

test('a round opens as the latest; a variant brings its board, its screens and its stylesheet', async (t) => {
  const lab = copy(t);
  const before = (await check(lab)).map(format);
  scaffold(lab, ['round']);
  const latest = readFileSync(join(lab, 'src/explorations/index.html'), 'utf8').match(/url=(round-(\d+)\.html)/);
  assert.ok(latest);
  const r = Number(latest[2]);
  scaffold(lab, ['variant', `r${r}-v01`, 'Warm paper', '--screens', '2']);
  scaffold(lab, ['variant', `r${r}-v02`, 'Night']);
  assert.deepEqual(await added(lab, before), []);
  const round = readFileSync(join(lab, 'src/explorations', latest[1]), 'utf8');
  assert.equal(page(lab, `explorations/${latest[1]}`).frames.length, 5);
  assert.match(round.split('</head>')[0], new RegExp(`href="r${r}-v01.css"[\\s\\S]*href="r${r}-v02.css"`));
  assert.doesNotMatch(round, /No directions yet/);
  scaffold(lab, ['round']); // the next one takes none of this along
  const next = readFileSync(join(lab, 'src/explorations', `round-${String(r + 1).padStart(2, '0')}.html`), 'utf8');
  assert.doesNotMatch(next, new RegExp(`r${r}-v0|lab-screen"`));
});

test('a wrong name or a taken one writes no file and lists what there is', (t) => {
  const lab = copy(t);
  scaffold(lab, ['package', 'zz-shop', 'Shop']);
  scaffold(lab, ['screen', 'wireframes', 'zz-cart', 'Cart', '--on', 'zz-shop', '--new-group', 'J1 · Buy']);
  writeFileSync(join(lab, 'src/explorations/parts/r1-v77-board.html'), 'mine');
  const all = files(lab);
  const text = all.map((f) => readFileSync(f, 'utf8'));
  const refused = (argv, message) =>
    assert.throws(
      () => scaffold(lab, argv),
      (e) => e instanceof Refused && message.test(e.message),
    );
  refused(['screen', 'wireframes', 'zz-paid', 'Paid', '--on', 'zz-shop', '--group', 'J2 · Pay'], /no group "J2 · Pay".*--group "J1 · Buy"/);
  refused(['screen', 'wireframes', 'zz-paid', 'Paid', '--on', 'zz-shoop'], /no canvas "zz-shoop".*zz-shop/);
  refused(['screen', 'wirefames', 'zz-paid', 'Paid'], /no canvas section "wirefames".*wireframes/);
  refused(['screen', 'wireframes', 'zz-cart', 'Cart', '--on', 'zz-shop'], /exists already/);
  refused(['screen', 'wireframes', 'Paid Now', 'Paid', '--on', 'zz-shop'], /not a slug/);
  refused(['variant', 'r99-v01', 'Night'], /no round 99.*round-01\.html/);
  refused(['variant', 'r1-v77', 'Night'], /r1-v77-board\.html exists already/); // its stylesheet, planned before, isn't written either
  refused(['component', 'x'], /no kind "component"[\s\S]*yarn new screen/);
  assert.deepEqual(files(lab), all);
  assert.deepEqual(
    all.map((f) => readFileSync(f, 'utf8')),
    text,
  );
});
