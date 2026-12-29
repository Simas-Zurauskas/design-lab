// scripts/new.mjs — `yarn new`: each kind, on a copy of this lab, leaves nothing for `yarn verify` to report.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { check, format } from '../scripts/check.mjs';
import { readPage } from '../scripts/links.mjs';
import { projectName } from '../scripts/lib/screens.mjs';
import { Refused } from '../scripts/lib/cli.mjs';
import { hasSample, sampleFiles, scaffold } from '../scripts/new.mjs';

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
const opens = (lab, section) => readFileSync(join(lab, 'src', section, 'index.html'), 'utf8').match(/url=([\w-]+)\.html/)?.[1];
/** a section opens on its first package: a new one, as long as there is none but the sample's */
const openedBy = (lab, section, page) => {
  const now = opens(lab, section);
  return now && !sampleFiles(join(lab, 'src')).includes(`${section}/${now}.html`) ? now : page;
};
/** the problems the lab did not have before */
const added = async (lab, before) => (await check(lab)).map(format).filter((p) => !before.includes(p));

test('a package, a screen in a new group and one more beside it are wired up and pass', async (t) => {
  const lab = copy(t);
  const before = (await check(lab)).map(format);
  const first = openedBy(lab, 'wireframes', 'round-zz-shop');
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
  const read = (path) => readFileSync(join(lab, 'src', path), 'utf8');
  const menu = [...read('wireframes/parts/packages.html').matchAll(/href="(round-[\w-]+)\.html"/g)].map((m) => m[1]);
  assert.ok(menu.includes('round-zz-shop'));
  assert.equal(menu.at(-1), 'round-kit', 'the kit stays last');
  assert.equal(opens(lab, 'wireframes'), first, 'the first real package takes the place of the sample');
  scaffold(lab, ['screen', 'wireframes', 'zz-pay', 'Pay', '--on', 'zz-shop', '--after', 'zz-cart']);
  assert.deepEqual(await added(lab, before), []);
  assert.deepEqual(
    page(lab, 'wireframes/round-zz-shop.html').frames.map((f) => f.src),
    ['screen-zz-cart.html', 'screen-zz-pay.html', 'screen-zz-paid.html'],
  );
  assert.throws(() => scaffold(lab, ['screen', 'wireframes', 'zz-x', 'X', '--on', 'zz-shop', '--after', 'zz-no']), /no screen "zz-no".*zz-cart \| zz-pay/);
  assert.match(read('wireframes/round-zz-shop-flow.html'), /data-lab-flow/);
  assert.doesNotMatch(read('wireframes/round-zz-shop.html'), /package-empty/, 'it has screens now');
});

test('a package of finished screens: the first one opens the section; a screen starts from the scaffold', async (t) => {
  const lab = copy(t);
  const before = (await check(lab)).map(format);
  const first = openedBy(lab, 'hifi', 'round-zz-shop');
  scaffold(lab, ['package', 'zz-shop', 'Shop', '--hifi']);
  assert.deepEqual(await added(lab, before), []);
  assert.equal(opens(lab, 'hifi'), first);
  scaffold(lab, ['screen', 'hifi', 'zz-home', 'Home', '--on', 'zz-shop', '--new-group', 'ZZ']);
  assert.deepEqual(await added(lab, before), []);
  assert.ok(page(lab, 'hifi/round-zz-shop.html').frames.some((f) => f.src === 'screen-zz-home.html'));
  scaffold(lab, ['screen', 'hifi', 'zz-web', 'Web', '--on', 'zz-shop', '--group', 'ZZ', '--device', 'desktop']);
  assert.deepEqual(await added(lab, before), []);
  const web = readFileSync(join(lab, 'src/hifi/screen-zz-web.html'), 'utf8');
  assert.match(web, /<html data-lab-device="desktop" lang="en">/);
  assert.doesNotMatch(web, /390px|status-bar/);
});

test('a feature: its page, a gray and a themed screen, a part of each kind; it is in the sidebar', async (t) => {
  const lab = copy(t);
  const before = (await check(lab)).map(format);
  scaffold(lab, ['feature', 'zz-export', 'Export & share']);
  scaffold(lab, ['screen', 'feature-zz-export', 'zz-list', 'List', '--group', 'Wireframe']);
  scaffold(lab, ['screen', 'feature-zz-export', 'zz-done', 'Done', '--group', 'Wireframe']); // the row is there now
  scaffold(lab, ['screen', 'feature-zz-export', 'zz-list', 'List', '--group', 'Design']);
  scaffold(lab, ['component', 'zz-bar', 'Bar', '--feature', 'zz-export']);
  scaffold(lab, ['component', 'zz-bar', 'Gray bar', '--feature', 'zz-export', '--kit']);
  assert.deepEqual(await added(lab, before), []);
  assert.deepEqual(
    page(lab, 'feature-zz-export/index.html').frames.map((f) => f.src),
    ['screen-wf-zz-list.html', 'screen-wf-zz-done.html', 'screen-zz-list.html'],
  );
  assert.throws(() => scaffold(lab, ['screen', 'feature-zz-export', 'zz-x', 'X']), /which row\?/);
  assert.throws(() => scaffold(lab, ['screen', 'feature-zz-none', 'zz-x', 'X', '--group', 'Design']), /no feature "feature-zz-none"/);
});

test('a component gets its section on Components, a kit part on the Kit', async (t) => {
  const lab = copy(t);
  const before = (await check(lab)).map(format);
  scaffold(lab, ['component', 'zz-card', 'Card & "more"']);
  scaffold(lab, ['component', 'zz-chip', 'Chip', '--kit']);
  assert.deepEqual(await added(lab, before), []);
  const text = (path) => readFileSync(join(lab, 'src', path), 'utf8');
  assert.match(text('components/index.html'), /data-lab-part="components\/hifi\/zz-card\.html"/);
  // an id the page has already, of its own or of a part whose file is gone: the menu would lead to the first
  rmSync(join(lab, 'src/components/hifi/zz-card.html'));
  assert.throws(() => scaffold(lab, ['component', 'zz-card', 'Card']), /has a section "zz-card" already/);
  assert.doesNotMatch(text('components/index.html'), /components-empty/);
  assert.match(text('wireframes/round-kit.html'), /data-lab-part="components\/wf\/zz-chip\.html"/);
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
  scaffold(lab, ['variant', `r${r}-v03`, 'Wide', '--screens', '1', '--device', 'desktop']);
  assert.deepEqual(await added(lab, before), []);
  const round = readFileSync(join(lab, 'src/explorations', latest[1]), 'utf8');
  assert.equal(page(lab, `explorations/${latest[1]}`).frames.length, 6);
  const said = (v) => readFileSync(join(lab, `src/explorations/screen-r${r}-${v}-1.html`), 'utf8').match(/<html[^>]*>/)?.[0];
  assert.match(said('v02'), /data-lab-devices="phone desktop"/, 'the devices of the project (theme.css)');
  assert.match(said('v03'), /data-lab-device="desktop"/);
  assert.match(round.split('</head>')[0], new RegExp(`href="r${r}-v01.css"[\\s\\S]*href="r${r}-v02.css"`));
  assert.doesNotMatch(round, /No directions yet/);
  // every round has the one layout: the overview lists each direction, whose head and board follow (_lab/sheet/round.css)
  assert.match(round, /lab-sheet-body rd-page/);
  assert.equal(round.match(/<li><span class="rd-n">/g)?.length, 3);
  assert.equal(round.match(/class="rd-head"/g)?.length, 3);
  scaffold(lab, ['round']); // the next one takes none of this along
  const next = readFileSync(join(lab, 'src/explorations', `round-${String(r + 1).padStart(2, '0')}.html`), 'utf8');
  assert.doesNotMatch(next, new RegExp(`r${r}-v0|lab-screen"`));
  const menu = [...readFileSync(join(lab, 'src/explorations/parts/rounds.html'), 'utf8').matchAll(/href="(round-\d+)\.html"/g)].map((m) => m[1]);
  assert.deepEqual(menu, [...menu].sort().reverse(), 'newest first');
});

test('a name is what was typed: an entity in it, the end of a comment; one without quotes or with template code is refused', async (t) => {
  const lab = copy(t);
  const before = (await check(lab)).map(format);
  scaffold(lab, ['package', 'zz-shop', 'Shop']);
  scaffold(lab, ['screen', 'wireframes', 'zz-cart', 'Cart', '--on', 'zz-shop', '--new-group', 'Use &lt; and <']);
  scaffold(lab, ['screen', 'wireframes', 'zz-paid', 'Paid', '--on', 'zz-shop', '--group', 'Use &lt; and <']);
  scaffold(lab, ['round']);
  const r = Number(readFileSync(join(lab, 'src/explorations/index.html'), 'utf8').match(/url=round-(\d+)/)?.[1]);
  scaffold(lab, ['variant', `r${r}-v01`, 'a **// ---> b', '--screens', '1']);
  assert.deepEqual(await added(lab, before), []);
  const text = (path) => readFileSync(join(lab, 'src/explorations', path), 'utf8');
  assert.match(text(`r${r}-v01.css`), /^\/\*(?:(?!\*\/).)* \*\/\n\.r\d+-v01 \{/);
  assert.match(text(`parts/r${r}-v01-board.html`), /^<!--(?:(?!-->).)* -->\n<div/);
  const all = files(lab);
  assert.throws(() => scaffold(lab, ['screen', 'wireframes', 'zz-x', 'My', 'cart', '--on', 'zz-shop']), /in quotes: "My cart"/);
  assert.throws(() => scaffold(lab, ['project', 'My', 'app', '--yes']), /in quotes: "My app"/);
  assert.throws(() => scaffold(lab, ['round', '12']), /takes nothing after it/);
  assert.throws(() => scaffold(lab, ['feature', 'zz-x', 'A {{ b }}']), /template code/);
  assert.deepEqual(files(lab), all);
});

test('the launch pages and what goes on them pass; a second time is refused', async (t) => {
  const lab = copy(t);
  const before = (await check(lab)).map(format);
  for (const side of ['brand', 'emails', 'store', 'website']) {
    if (!existsSync(join(lab, 'src', side))) scaffold(lab, [side]);
    assert.throws(() => scaffold(lab, [side]), /exists already/);
  }
  assert.deepEqual(await added(lab, before), []);
  scaffold(lab, ['screen', 'emails', 'zz-hello', 'Hello & "you"', '--new-group', 'ZZ']);
  scaffold(lab, ['screen', 'website', 'zz-home', 'Home', '--new-group', 'ZZ']);
  scaffold(lab, ['screen', 'brand', 'zz-splash', 'Splash', '--new-group', 'ZZ']);
  assert.deepEqual(await added(lab, before), []);
  assert.ok(page(lab, 'emails/index.html').frames.some((f) => f.src === 'screen-zz-hello.html'));
  assert.throws(() => scaffold(lab, ['screen', 'store', 'zz-x', 'X']), /has no screens/);
  assert.throws(() => scaffold(lab, ['screen', 'emails', 'zz-x', 'X', '--group', 'Z']), /no group "Z" on src\/emails\/index\.html.*"ZZ"/);
  assert.throws(() => scaffold(lab, ['screen', 'emails', 'zz-x', 'X', '--new-group', 'ZZ']), /has a group "ZZ"/);
});

test('a new project: the sample goes and the lab is blank, once, after a look, and only what git can bring back', async (t) => {
  const lab = copy(t);
  if (!hasSample(join(lab, 'src'))) return t.skip('this lab has its own project');
  const sample = sampleFiles(join(lab, 'src'));
  const there = sample.filter((f) => existsSync(join(lab, 'src', f)));
  assert.deepEqual(there, sample, 'src/_lab/sample.json names files that are not there');
  // work done beside the sample stays, and leans on it: not what this is about
  for (const [, f] of scaffold(lab, ['project', 'X']).next.matchAll(/^ {2}(src\/.+)$/gm)) rmSync(join(lab, f));
  const all = files(lab);
  assert.match(scaffold(lab, ['project', 'Tern & co']).next, /Nothing has changed yet/);
  assert.deepEqual(files(lab), all);
  assert.throws(() => scaffold(lab, ['project', 'Tern & co', '--yes']), /commit first/);
  assert.deepEqual(files(lab), all);

  const git = (...args) =>
    execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', '-c', 'commit.gpgsign=false', ...args], { cwd: lab });
  git('init', '-q');
  git('add', '-A');
  git('commit', '-q', '-m', 'the lab');
  const own = join(lab, 'src/hifi/screen-zz-own.html');
  writeFileSync(own, 'mine');
  assert.match(scaffold(lab, ['project', 'Tern & "co"', '--yes']).next, /so it stays:\n {2}src\/hifi\/screen-zz-own\.html/);
  assert.equal(readFileSync(own, 'utf8'), 'mine');
  rmSync(own);
  assert.deepEqual(
    sample.filter((f) => existsSync(join(lab, 'src', f))),
    [],
  );
  assert.match(readFileSync(join(lab, 'src/theme.css'), 'utf8'), /Project: Tern & "co"\.[\s\S]*--project: "Tern & \\"co\\"";/);
  assert.equal(projectName(join(lab, 'src')), 'Tern & "co"');
  assert.deepEqual((await check(lab)).map(format), []);
  for (const f of ['scripts', '_headers']) cpSync(join(root, f), join(lab, f), { recursive: true });
  symlinkSync(join(root, 'node_modules'), join(lab, 'node_modules'), 'junction');
  execFileSync(process.execPath, [join('scripts', 'build.mjs')], { cwd: lab, stdio: 'pipe' });
  assert.throws(() => scaffold(lab, ['project', 'Tern', '--yes']), /gone already/);

  scaffold(lab, ['package', 'zz-first', 'First', '--hifi']);
  assert.equal(opens(lab, 'hifi'), 'round-zz-first');
  // files of the project that are called as the sample's were are the project's
  scaffold(lab, ['component', 'button', 'Button']);
  assert.throws(() => scaffold(lab, ['project', 'Tern']), /gone already/);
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
  refused(['screen', 'wireframes', 'zz-paid', 'Paid', '--on', 'zz-shoop'], /no package "zz-shoop".*zz-shop/);
  refused(['screen', 'wirefames', 'zz-paid', 'Paid'], /no screens in "?wirefames"?.*wireframes/);
  refused(['screen', 'wireframes', 'zz-cart', 'Cart', '--on', 'zz-shop'], /exists already/);
  refused(['screen', 'wireframes', 'Paid Now', 'Paid', '--on', 'zz-shop'], /not a slug/);
  refused(['variant', 'r99-v01', 'Night'], /no round 99.*round-01\.html/);
  refused(['variant', 'r1-v77', 'Night'], /r1-v77-board\.html exists already/); // its stylesheet, planned before, isn't written either
  refused(['widget', 'x'], /no kind "widget"[\s\S]*yarn new screen/);
  refused(['component', 'button', 'Button', '--kit'], /exists already/);
  assert.deepEqual(files(lab), all);
  assert.deepEqual(
    all.map((f) => readFileSync(f, 'utf8')),
    text,
  );
});
