// scripts/release.mjs, scripts/review.mjs, scripts/lib/zip.mjs — `yarn release`: the frozen copy, its record, and
// what the build shows of them. The lab each test makes: test/support/release-lab.mjs.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { freeze, leaks, main, recordAnswer, resolveScope } from '../scripts/release.mjs';
import { readReleases } from '../scripts/release-state.mjs';
import { review } from '../scripts/review.mjs';
import { unzip, zip } from '../scripts/lib/zip.mjs';
import { FILES, build, built, cleanup, commit, git, lab, next, release, screen, stops, temp, write } from './support/release-lab.mjs';

after(cleanup);

// ---- the archive format

test('an archive gives back the files it was made of, and an ordinary unzip reads it', () => {
  const entries = [
    { name: 'index.html', data: Buffer.from('<h1>Sveiki, pasauli</h1>'.repeat(50)) },
    { name: 'img/fish.png', data: Buffer.from([0, 1, 2, 255]) },
    { name: 'empty.txt', data: Buffer.alloc(0) },
  ];
  const named = [...entries, { name: 'img/žuvis.png', data: Buffer.from('ž') }];
  assert.deepEqual(unzip(zip(named)), named);
  const archive = zip(entries);
  assert.deepEqual(zip(entries), archive, 'the same files give the same bytes');
  const broken = Buffer.from(archive);
  broken[40] ^= 0xff;
  assert.throws(() => unzip(broken));
  const dir = temp(mkdtempSync(join(tmpdir(), 'zip-')));
  writeFileSync(join(dir, 'a.zip'), archive);
  const system = spawnSync('unzip', ['-q', 'a.zip', '-d', 'out'], { cwd: dir });
  if (system.error) return; // no unzip on this machine
  assert.equal(system.status, 0, String(system.stderr));
  assert.equal(readFileSync(join(dir, 'out/index.html'), 'utf8'), entries[0].data.toString());
  assert.deepEqual(readFileSync(join(dir, 'out/img/fish.png')), entries[1].data);
});

// ---- the scope

test('a scope is a canvas page, one group of it or single screens', () => {
  const root = lab();
  const keys = (/** @type {string} */ scope) => resolveScope(join(root, 'src'), scope).map((f) => f.key);
  assert.deepEqual(keys('app/index.html'), ['app/screen-a.html', 'app/screen-b.html', 'app/screen-c.html']);
  assert.deepEqual(keys('src/app'), keys('app/index.html'));
  assert.deepEqual(keys('app/index.html#Checkout flow'), ['app/screen-a.html', 'app/screen-b.html']);
  assert.deepEqual(keys('app/index.html#sett'), ['app/screen-c.html']);
  assert.deepEqual(keys('app/screen-c.html, other/index.html'), ['app/screen-c.html', 'other/screen-x.html']);
  const commas = lab({ 'app/index.html': FILES['app/index.html'].replace('Checkout flow', 'Pay, then confirm') });
  const two = resolveScope(join(commas, 'src'), 'app/index.html#Pay, then confirm, other/index.html');
  assert.deepEqual(
    two.map((f) => f.key),
    ['app/screen-a.html', 'app/screen-b.html', 'other/screen-x.html'],
  );
  assert.throws(() => keys('app/index.html#e'), /fits more than one group.*Checkout flow, Settings/);
  assert.throws(() => keys('app/index.html#Billing'), /no group "Billing".*Checkout flow, Settings/);
  assert.throws(() => keys('nowhere'), /not a canvas page. Pages with screens: app\/index.html, other\/index.html/);
  assert.throws(() => keys('app/screen-z.html'), /no screen app\/screen-z.html/);
});

// ---- freezing

test('a release holds the scoped screens with what they load, and nothing of another section', async () => {
  const root = lab();
  const { record } = await release(root, 'Sprint 1');
  const files = new Map(unzip(readFileSync(join(root, 'releases/sprint-1/site.zip'))).map((e) => [e.name, e.data.toString()]));
  assert.deepEqual([...files.keys()], ['index.html', 'app/screen-a.html', 'app/screen-b.html', 'img/cat.png', 'lab.js', 'styles.css']);
  assert.deepEqual(leaks(new Map([...files].map(([name, text]) => [name, Buffer.from(text)]))), []);

  const a = String(files.get('app/screen-a.html'));
  assert.match(a, /<a href="screen-b.html">Next<\/a>/, 'a link inside the release works');
  assert.match(a, /<a href="#">Elsewhere<\/a><a href="#">Review<\/a>/, 'a link out of it does nothing');
  assert.match(a, /<a href="..\/index.html" data-lab-gallery/, '‹ Gallery opens the copy’s own first page');
  assert.match(a, /data-lab-bar[^>]*><span class="lab-release" data-lab-release>Sprint 1 · frozen 2 January 2026 · code [0-9A-F]{4}-[0-9A-F]{4}<\/span>/);
  assert.deepEqual(
    record.screens.map((/** @type {any} */ s) => [s.path, s.group, s.outside.map((/** @type {any} */ l) => l.label)]),
    [
      ['app/screen-a.html', 'Checkout flow', ['Elsewhere', 'Review']],
      ['app/screen-b.html', 'Checkout flow', []],
    ],
  );
  const first = String(files.get('index.html'));
  assert.match(first, /<h1>Sprint 1<\/h1>/);
  assert.ok(first.indexOf('href="app/screen-a.html"') < first.indexOf('href="app/screen-b.html"'), 'the screens in flow order');
  assert.doesNotMatch(first, /https?:|<script|<link/, 'the first page stands alone');

  assert.equal(git(root, 'rev-parse', 'release/sprint-1^{commit}'), git(root, 'rev-parse', 'HEAD'));
  assert.equal(record.commit, git(root, 'rev-parse', 'HEAD'));
});

/** the files of a frozen copy, by their path */
const frozen = (/** @type {string} */ root, /** @type {string} */ id) =>
  new Map(unzip(readFileSync(join(root, `releases/${id}/site.zip`))).map((e) => [e.name, e.data.toString()]));

test('a frozen copy says nothing of the lab’s other screens: no style, no picture, no title', async () => {
  const root = lab({
    'styles.css': '.card{color:red}.merger{background:url(img/merger.png)}',
    'img/merger.png': 'secret',
    'app/screen-c.html': screen('Merger', '<p class="merger">Soon</p>'),
  });
  await release(root, 'One');
  assert.ok(![...frozen(root, 'one')].some(([name, text]) => /merger/i.test(name + text)));
  // a link that now leads to a screen outside is told without its name
  recordAnswer({ root, answer: 'approved', name: 'One', code: readReleases(root)[0].record?.code, by: 'Ona', how: 'email', now: next() });
  write(root, { 'app/screen-a.html': FILES['app/screen-a.html'].replace('screen-b.html', 'screen-c.html') });
  commit(root);
  await release(root, 'Two');
  const first = String(frozen(root, 'two').get('index.html'));
  assert.match(first, /“Next” now opens a screen outside this release instead of B/);
  assert.doesNotMatch(first, /merger/i);
});

test('a frozen page opens as the canvas shows it, sends no form out of the release, and may be called anything', async () => {
  const form =
    '<form class="f" action="screen-c.html" method="get"><button formaction="screen-b.html">Go</button><button formaction="screen-c.html">Out</button></form>';
  const root = lab({
    'app/index.html': FILES['app/index.html'].replace('class="lab-group"', 'class="lab-group" data-lab-mode="dark"'),
    'app/screen-b.html': screen('B', form).replace('<html', '<html data-theme="light" data-lab-device="desktop"'),
  });
  const { record } = await release(root, "Ž $& $' cost");
  assert.equal(record.id, 'z-cost');
  const b = String(frozen(root, 'z-cost').get('app/screen-b.html'));
  assert.match(b, /<html data-lab-device="desktop" lang="en" data-theme="dark">/);
  assert.match(b, /<form method="dialog" class="f"><button formaction="screen-b.html">Go<\/button><button formmethod="dialog">Out<\/button>/);
  assert.match(b, /data-lab-bar[^>]*><span[^>]*>Ž \$&amp; \$' cost · frozen/);
  assert.match(b, /data-lab-gallery/);
  assert.match(built(root).page, /<figure class="lab-screen" data-lab-device="desktop">/);
});

test('a file a script loads by its name comes along; the list of every screen never does', async () => {
  const root = lab({
    'lab.js': 'load("../late.1a2b.png"); load("../lab-index.js")',
    'late.1a2b.png': 'x',
    'lab-index.js': 'every screen',
  });
  await release(root, 'One');
  assert.ok(frozen(root, 'one').has('late.1a2b.png'));
  assert.ok(!frozen(root, 'one').has('lab-index.js'));
});

test('what a file browser leaves in releases/ is no release', async () => {
  const root = lab();
  mkdirSync(join(root, 'releases/old'), { recursive: true });
  writeFileSync(join(root, 'releases/old/.DS_Store'), '');
  assert.deepEqual(readReleases(root), []);
});

test('a name without quotes and a mistyped option stop with words', async () => {
  const root = lab();
  await stops(() => main(['Two', 'words', '--scope', 'app'], root), /One name, in quotes: yarn release "Two words"/);
  for (const answer of ['approve', 'refuse'])
    await stops(
      () => main([answer, 'Two', 'words', '--by', 'Ann, PM', '--how', 'call'], root),
      new RegExp(`One name, in quotes: yarn release ${answer} "Two words"`),
    );
  const cli = spawnSync(process.execPath, [join(import.meta.dirname, '../scripts/release.mjs'), 'One', '--scop', 'app'], { encoding: 'utf8' });
  assert.match(cli.stderr, /^✗ Unknown option '--scop'/);
  assert.doesNotMatch(cli.stderr, /\n {4}at /);
});

test('a release is refused, in words to act on, while there are changes that are not committed', async () => {
  const root = lab();
  write(root, { 'app/screen-a.html': screen('A', 'edited') });
  await stops(
    () => release(root, 'Sprint 1'),
    /changes that are not committed \(1 file, for example src\/app\/screen-a.html\).*commit them, then run this again/,
  );
  assert.ok(!existsSync(join(root, 'releases')), 'nothing was written');
  assert.equal(git(root, 'tag'), '', 'nothing was tagged');
  commit(root);
  await release(root, 'Sprint 1');
  await stops(() => release(root, 'Sprint 2'), /last release or answer is not committed yet \(releases\/\).*Commit it/);
});

test('a release never changes: its name is used once, and it needs a name and a scope', async () => {
  const root = lab();
  await release(root, 'Sprint 1');
  commit(root);
  await stops(() => release(root, 'Sprint 1'), /"Sprint 1" exists already \(releases\/sprint-1\)/);
  await stops(() => release(root, 'sprint 1!'), /exists already/);
  await stops(() => release(root, '  '), /Give the release a name/);
  await stops(() => release(root, 'Sprint 2', ''), /Say what to freeze/);
  await stops(() => freeze({ root, name: 'Sprint 2', scope: 'app', build: () => 1 }), /do not build, so nothing was frozen/);
  assert.deepEqual(git(root, 'tag').split('\n'), ['release/sprint-1']);
});

test('after a squash merge, a fresh clone still prints the source of a frozen screen from the tag', async () => {
  const root = lab();
  git(root, 'checkout', '-q', '-b', 'feature');
  write(root, { 'app/screen-a.html': screen('A', '<h1>Only on the branch</h1>') });
  commit(root, 'the feature');
  await release(root, 'Sprint 1');
  commit(root, 'release');
  write(root, { 'app/screen-a.html': screen('A', '<h1>Later work</h1>') });
  commit(root, 'more');
  git(root, 'checkout', '-q', 'main');
  git(root, 'merge', '-q', '--squash', 'feature');
  git(root, 'commit', '-q', '-m', 'the feature, squashed');
  git(root, 'branch', '-q', '-D', 'feature');
  const clone = temp(`${root}-clone`);
  git(dirname(root), 'clone', '-q', `file://${root}`, clone);
  assert.match(git(clone, 'show', 'release/sprint-1:src/app/screen-a.html'), /<h1>Only on the branch<\/h1>/);
  assert.match(readFileSync(join(clone, 'src/app/screen-a.html'), 'utf8'), /Later work/);
  assert.equal(readReleases(clone)[0].damage, null, 'and the record is intact there');
});

test('a font from another host is copied into the release, inside the stylesheet that loads it', async () => {
  /** @type {string[]} */
  const asked = [];
  const host = createServer((req, res) => {
    asked.push(String(req.url));
    if (req.url === '/css?family=Test')
      res.writeHead(200, { 'content-type': 'text/css; charset=utf-8' }).end('@font-face{font-family:Test;src:url(/f/test.woff2) format("woff2")}');
    else if (req.url === '/f/test.woff2') res.writeHead(200, { 'content-type': 'font/woff2' }).end(Buffer.from('font bytes'));
    else res.writeHead(404).end();
  });
  await new Promise((done) => host.listen(0, '127.0.0.1', () => done(undefined)));
  const there = `http://127.0.0.1:${/** @type {any} */ (host.address()).port}`;
  try {
    const head = `<link rel="preconnect" href="${there}"><link rel="stylesheet" href="${there}/css?family=Test">`;
    const root = lab({ 'app/screen-a.html': screen('A', `<h1 style="font-family:Test">Hello</h1><a href="${there}/elsewhere">A site</a>`, head) });
    await release(root, 'Fonts');
    const files = new Map(unzip(readFileSync(join(root, 'releases/fonts/site.zip'))).map((e) => [e.name, e.data]));
    const sheet = [...files.keys()].find((f) => /^_ext\/127\.0\.0\.1\/\w+\.css$/.test(f));
    assert.ok(sheet, [...files.keys()].join(' '));
    // the font is inside the stylesheet: a browser may refuse a font file outside the folder of a page opened from disk
    assert.equal(
      String(files.get(sheet)),
      `@font-face{font-family:Test;src:url(data:font/woff2;base64,${Buffer.from('font bytes').toString('base64')}) format("woff2")}`,
    );
    assert.deepEqual(
      [...files.keys()].filter((f) => f.endsWith('.woff2')),
      [],
    );
    const a = String(files.get('app/screen-a.html'));
    assert.ok(a.includes(`<link rel="stylesheet" href="../${sheet}">`));
    assert.doesNotMatch(a, /preconnect/);
    assert.equal(a.split(there).length - 1, 1, 'only the link a person may click still names the other host');
    assert.deepEqual(leaks(files), []);

    // a host that does not answer stops the release, and nothing is left behind
    const lost = lab({ 'app/screen-a.html': screen('A', 'x', `<link rel="stylesheet" href="${there}/gone.css">`) });
    await stops(() => release(lost, 'Fonts'), /Could not copy .*gone\.css into the release \(the site answered 404\)/);
    assert.ok(!existsSync(join(lost, 'releases')));
    assert.equal(git(lost, 'tag'), '');
  } finally {
    host.close();
  }
});

// ---- the record is checked, and the build shows what it finds

test('an edited record, and a missing archive, fail the check by name; the build goes on and shows "Record damaged"', async () => {
  const root = lab();
  await release(root, 'Sprint 1');
  commit(root);
  await release(root, 'Sprint 2', 'app/screen-c.html');
  /** @type {string[]} */
  let said = [];
  const verify = async () => main(['verify'], root, (line) => said.push(line));
  assert.equal(await verify(), 0);
  assert.deepEqual(
    said.map((l) => l.slice(0, 10)),
    ['✓ Sprint 2', '✓ Sprint 1'],
  );
  assert.deepEqual(built(root).statuses, { a: 'review', b: 'review', c: 'review' });

  // a missing archive: that release's screens
  const zipFile = join(root, 'releases/sprint-2/site.zip');
  const kept = readFileSync(zipFile);
  rmSync(zipFile);
  said = [];
  assert.equal(await verify(), 1);
  assert.match(said.join('\n'), /✗ Release "Sprint 2" is damaged: site.zip is missing/);
  let now = built(root);
  assert.deepEqual(now.statuses, { a: 'review', b: 'review', c: 'damaged' });
  assert.match(now.log.join('\n'), /Release "Sprint 2" is damaged.*Record damaged/);
  writeFileSync(zipFile, Buffer.concat([kept, Buffer.from('x')]));
  assert.equal(await verify(), 1, 'another file under the same name');
  writeFileSync(zipFile, kept);
  assert.equal(await verify(), 0);

  // an edited record: no status can be vouched for
  const file = join(root, 'releases/sprint-1/release.json');
  const text = readFileSync(file, 'utf8');
  for (const edit of [
    (/** @type {string} */ t) => t.replace('"Continue"', '"Reserve"'),
    (/** @type {string} */ t) => t.replace(/"markup": "\w/, '"markup": "x'),
  ]) {
    writeFileSync(file, edit(text));
    assert.notEqual(edit(text), text);
    said = [];
    assert.equal(await verify(), 1);
    assert.match(said.join('\n'), /✗ Release "sprint-1" is damaged: release.json was changed after the release was made/);
    now = built(root);
    assert.deepEqual(now.statuses, { a: 'damaged', b: 'damaged', c: 'damaged' });
    await stops(() => release(root, 'Sprint 3'), /Release "sprint-1" is damaged/);
  }
  writeFileSync(file, text);
});

test('with no release the build is left as it was', () => {
  const root = lab();
  const before = build(root);
  before(join(root, 'dist'));
  const page = readFileSync(join(root, 'dist/app/index.html'), 'utf8');
  assert.deepEqual(review(root, join(root, 'dist')).log, []);
  assert.equal(readFileSync(join(root, 'dist/app/index.html'), 'utf8'), page);
  assert.ok(!existsSync(join(root, 'dist/releases')));
});
