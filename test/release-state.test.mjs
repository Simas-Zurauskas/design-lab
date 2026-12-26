// scripts/release-state.mjs — what counts as the same screen, and the status that follows from the releases.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { needsOf, pruneSheet, readMarkup, reasons, sheetEntries, statusOf, stylesFor, changesIn, tally } from '../scripts/release-state.mjs';
import { markCanvas } from '../scripts/review.mjs';

// ---- styles: only what can apply to the page

const page = (/** @type {Partial<Parameters<typeof stylesFor>[1]>} */ over = {}) => ({
  classes: new Set(['card', 'btn']),
  ids: new Set(['top']),
  tags: new Set(['html', 'head', 'body', 'div', 'a']),
  page: 'home',
  words: new Set(),
  inline: '',
  ...over,
});
const lines = (/** @type {string} */ css, p = page()) => stylesFor([sheetEntries(css, () => null)], p).lines;

test('a selector needs its classes, ids and tags, and not what stands inside :not() or :is()', () => {
  assert.deepEqual(needsOf('ul.list > li#first:hover'), { classes: ['list'], ids: ['first'], tags: ['ul', 'li'] });
  assert.deepEqual(needsOf('.a:not(.b) [data-x=".e"]'), { classes: ['a'], ids: [], tags: [] });
  assert.deepEqual(needsOf('.sm\\:flex'), { classes: ['sm:flex'], ids: [], tags: [] });
  assert.equal(needsOf('[data-page="home"] .nav').page, 'home');
  // what every alternative names is needed; a rule written wholly inside :is() is not a rule for every page
  assert.deepEqual(needsOf(':is(:where(.group):hover .x)'), { classes: ['group', 'x'], ids: [], tags: [] });
  const { any, ...all } = needsOf('.a:is(.b, .b.c):has(> img, picture img)');
  assert.deepEqual(all, { classes: ['a', 'b'], ids: [], tags: ['img'] });
  assert.equal(any?.length, 2, 'and one alternative of each');
  assert.deepEqual(needsOf('.a:not(:is(.b))::after'), { classes: ['a'], ids: [], tags: [] });
});

test('a rule for a class, an id, a tag or a page this screen does not have is not part of its styles', () => {
  const base = '.card{color:red}';
  for (const other of ['.other{color:blue}', '#other{color:blue}', 'table{color:blue}', '[data-page="cart"] .card{color:blue}', '.card .other{color:blue}'])
    assert.deepEqual(lines(base + other), lines(base), other);
  for (const mine of [
    '.btn{color:blue}',
    '#top{color:blue}',
    'a{color:blue}',
    '[data-page="home"] .card{color:blue}',
    '@media (width > 600px){.card{color:blue}}',
  ])
    assert.notDeepEqual(lines(base + mine), lines(base), mine);
});

test('a rule for one of several classes counts only when the screen has one of them', () => {
  assert.deepEqual(lines(':is(.other, .more){color:blue}.card:where(.other, #more){color:blue}'), []);
  for (const mine of [':is(.other, .btn){color:blue}', '.card:is(.other, *){color:blue}', '.card:is(:hover, .other){color:blue}'])
    assert.notDeepEqual(lines(mine), [], mine);
});

test('a stylesheet for a client says nothing of what the released screens do not use', () => {
  const css =
    '@layer base,app;/* merger */.card,.merger{color:red}.merger{background:url(merger.png)}@media (width > 1px){.merger .btn{color:red}}' +
    ':root{--ink:red;--merger:url(m.png);--both:url(b.png)}.card{animation:in 1s;background:var(--both)}@keyframes in{to{opacity:1}}@keyframes merger{to{opacity:0}}' +
    '@font-face{font-family:"Merger Sans";src:url(m.woff2)}button{font:inherit}.lab-bar{top:0}:is(.merger,.secret){top:0}';
  const pruned = pruneSheet(css, [page({ page: 'home' }), page({ classes: new Set(['more']) })]);
  assert.doesNotMatch(pruned, /merger|secret|m\.png/i);
  for (const kept of ['@layer base,app', '.card{color:red}', '--ink:red', 'b.png', '@keyframes in', 'button{', '.lab-bar{'])
    assert.ok(pruned.includes(kept), kept);
  assert.match(pruneSheet('.merger{top:0}', [page({ words: new Set(['merger']) })]), /merger/, 'a class a script adds');
});

test('a value that changes marks the screen; the order, grouping and spelling a minifier chooses do not', () => {
  const a = lines('.card { color: #FFF; margin: 0.5rem }\n.btn { color: #fff }');
  assert.deepEqual(lines('.btn,.card{color:#ffffff}.card{margin:.5rem}'), a);
  assert.notDeepEqual(lines('.btn,.card{color:#fffffe}.card{margin:.5rem}'), a);
});

test('the two ways Tailwind has written a group variant are one rule', () => {
  const p = page({ classes: new Set(['group', 'x']) });
  const a = lines('.x:is(:where(.group):hover *){color:red}', p);
  assert.deepEqual(lines(':is(:where(.group):hover .x){color:red}', p), a);
  assert.notDeepEqual(lines(':is(:where(.group):focus .x){color:red}', p), a);
  assert.deepEqual(lines(':is(:where(.group):hover .x){color:red}'), [], 'and it is a rule for the pages that have both classes');
});

test('a custom property counts once something the screen uses reads it, through other properties too', () => {
  const css = ':root{--a:1px;--b:var(--a);--unused:3px}.card{margin:var(--b)}';
  assert.notDeepEqual(lines(css.replace('--a:1px', '--a:2px')), lines(css));
  assert.deepEqual(lines(css.replace('--unused:3px', '--unused:4px')), lines(css));
  // read from a style attribute, or named by the design's script
  assert.notDeepEqual(lines(css.replace('3px', '4px'), page({ inline: 'width:var(--unused)' })), lines(css, page({ inline: 'width:var(--unused)' })));
});

test('the browser test around Tailwind’s starting values is the tool’s: a new one marks nothing, a new value does', () => {
  const css = (/** @type {string} */ test, /** @type {string} */ value) =>
    `@layer properties{@supports ${test}{*,:before{--tw-border-style:${value}}}}.card{border-style:var(--tw-border-style)}`;
  const old = lines(css('((-webkit-hyphens:none) and (not (margin-trim:inline)))', 'solid'));
  assert.deepEqual(lines(css('((-webkit-hyphens:none) and (not (margin-trim:block)))', 'solid')), old);
  assert.notDeepEqual(lines(css('((-webkit-hyphens:none) and (not (margin-trim:inline)))', 'dashed')), old);
  // a design's own @supports is part of it
  assert.notDeepEqual(lines('@supports (display:grid){.card{color:red}}'), lines('@supports (display:flex){.card{color:red}}'));
});

test("the lab's own rules and tokens are never part of a design", () => {
  const css = '.card{color:red}';
  assert.deepEqual(lines(`${css}.lab-bar{top:1px}[data-lab-bar] a{color:blue}:root{--lab-muted:#000}.phone-frame{width:1px}`), lines(css));
});

test('a font or an animation counts when the screen names it, and a class a script adds counts as present', () => {
  const css = '.card{font-family:Inter;animation:spin 1s}@font-face{font-family:Inter;src:url(a.woff2)}@font-face{font-family:Other;src:url(b.woff2)}';
  const hash = (/** @type {string} */ v) => (/** @type {string} */ url) => `${url}-${v}`;
  const of = (/** @type {string} */ v, p = page()) => stylesFor([sheetEntries(css, hash(v))], p).lines;
  assert.ok(of('1').some((l) => l.includes('@font-face') && l.includes('a.woff2-1')));
  assert.ok(!of('1').some((l) => l.includes('b.woff2')), 'a font nothing names is left out');
  assert.notDeepEqual(of('2'), of('1'), 'the same file name with other contents is another font');
  assert.notDeepEqual(lines('.card{color:red}.is-open{color:blue}', page({ words: new Set(['is-open']) })), lines('.card{color:red}'));
});

// ---- markup: the design, however the build wrote it

const markup = (/** @type {string} */ html, key = 'app/screen-a.html', hash = (/** @type {string} */ path) => `h:${path}`) =>
  readMarkup(html, key, hash).markup;
const PAGE = `<!doctype html><html lang="en"><head><title>A</title><link rel="stylesheet" href="../styles.css"></head>
  <body data-page="a"><h1 class="big title">Hello</h1><a href="screen-b.html">Next</a><img src="../img/cat.png" alt="">
  <div data-lab-bar class="lab-bar"><a href="index.html">Gallery</a></div><script src="../lab.js"></script></body></html>`;

test('the same design is the same markup: quotes, order, white space, optional tags, file names, bundles, the lab’s bar', () => {
  const minified =
    "<!DOCTYPE html><html lang=en><title>A</title><link href=../styles.5fa1.css rel=stylesheet><link href=../shared.css rel=stylesheet><body data-page=a><h1 class='title  big'>Hello</h1>" +
    '<!-- note --><a href=screen-b.html>Next</a><img alt="" src=../img/cat.9c2e.png><div class="lab-bar other" data-lab-bar><a href=round-1.html>Back</a><b>new</b></div>' +
    '<script src=../lab.77aa.js></script><script src=../shared.js></script><script>added()</script>';
  // the renamed files hold the same bytes: the build named them by another rule
  assert.equal(
    markup(minified, 'app/screen-a.html', (path) => `h:${path.replace(/\.[0-9a-f]{4}\./, '.')}`),
    markup(PAGE),
  );
});

test('a changed word, class, attribute, link or order of elements is another markup', () => {
  for (const [from, to] of [
    ['Hello', 'Hallo'],
    ['class="big title"', 'class="big"'],
    ['<h1', '<h1 hidden'],
    ['screen-b.html', 'screen-c.html'],
    ['<a href="screen-b.html">Next</a><img src="../img/cat.png" alt="">', '<img src="../img/cat.png" alt=""><a href="screen-b.html">Next</a>'],
  ])
    assert.notEqual(markup(PAGE.replace(from, to)), markup(PAGE), `${from} → ${to}`);
});

test('an image replaced under the same name changes the files, not the markup', () => {
  const read = (/** @type {string} */ bytes) => readMarkup(PAGE, 'app/screen-a.html', (path) => (path === 'img/cat.png' ? bytes : 'same'));
  assert.equal(read('one').markup, read('two').markup);
  assert.notDeepEqual(read('one').files, read('two').files);
});

// ---- the status

const fp = (/** @type {string} */ look) => ({ markup: look, styles: 's', scripts: 'none', files: 'none' });
const screen = (/** @type {string} */ path, /** @type {string} */ look) =>
  /** @type {any} */ ({ path, title: path, fingerprint: fp(look), text: [look], links: [], parts: [], tokens: [] });
const release = (/** @type {string} */ name, /** @type {string} */ date, /** @type {any[]} */ screens, /** @type {any[]} */ answers = [], damage = null) =>
  /** @type {any} */ ({ id: name, dir: '', name, date, record: damage?.level === 'record' ? null : { screens, parts: {}, tokens: {} }, answers, damage });
const yes = (except = /** @type {string[]} */ ([])) => ({ answer: 'approved', code: 'X', by: 'Ona', how: 'email', date: '2026-01-02', except });
const no = { answer: 'refused', by: 'Ona', how: 'email', date: '2026-01-02', except: [] };
const status = (/** @type {string} */ look, /** @type {any[]} */ releases, path = 'a') => statusOf(screen(path, look), releases).status;

test('a status follows from the newest release that holds the screen, and its last answer', () => {
  assert.equal(status('v1', []), 'draft');
  assert.equal(status('v1', [release('r1', '1', [screen('b', 'v1')])]), 'draft', 'in no release');
  assert.equal(status('v1', [release('r1', '1', [screen('a', 'v1')])]), 'review');
  assert.equal(status('v1', [release('r1', '1', [screen('a', 'v1')], [yes()])]), 'approved');
  assert.equal(status('v1', [release('r1', '1', [screen('a', 'v1')], [no])]), 'asked', 'a refused release is not "In review"');
  assert.equal(status('v1', [release('r1', '1', [screen('a', 'v1')], [yes(['a'])])]), 'asked', 'left out of the approval');
  assert.equal(status('v1', [release('r1', '1', [screen('a', 'v1')], [yes(), no])]), 'asked', 'only the last answer counts');
  assert.equal(status('v2', [release('r1', '1', [screen('a', 'v1')], [yes()])]), 'changed');
  assert.equal(status('v2', [release('r1', '1', [screen('a', 'v1')])]), 'draft', 'changed, and never approved');
});

test('going back to the look of a superseded release does not show Approved', () => {
  const r1 = release('r1', '1', [screen('a', 'v1')], [yes()]);
  const r2 = release('r2', '2', [screen('a', 'v2')]);
  assert.equal(status('v2', [r2, r1]), 'review');
  assert.equal(status('v1', [r2, r1]), 'changed');
  assert.equal(status('v1', [{ ...r2, answers: [yes()] }, r1]), 'changed');
  assert.equal(status('v1', [{ ...r2, answers: [no] }, r1]), 'changed');
});

test('a damaged record marks every screen, a damaged archive the screens of its release', () => {
  const good = release('r1', '1', [screen('a', 'v1')], [yes()]);
  const lost = release('r2', '2', [], [], /** @type {any} */ ({ level: 'record', why: 'release.json was changed' }));
  assert.equal(status('v1', [lost, good]), 'damaged');
  const noZip = release('r2', '2', [screen('b', 'v1')], [yes()], /** @type {any} */ ({ level: 'archive', why: 'site.zip is missing' }));
  assert.equal(status('v1', [noZip, good]), 'approved');
  assert.equal(status('v1', [noZip, good], 'b'), 'damaged');
});

// ---- the reasons, and where they are written

test('what differs is said in words read from the markup', () => {
  const then = { parts: { 'components/nav-bar.html': '1' }, tokens: { '--color-primary': 'red' } };
  const now = { parts: { 'components/nav-bar.html': '2' }, tokens: { '--color-primary': 'blue' } };
  const a = { ...screen('a', 'v1'), text: ['Continue', 'Total'], links: [{ label: 'Next', to: 'app/b.html', name: 'B' }], parts: ['components/nav-bar.html'] };
  const b = { ...a, fingerprint: fp('v2'), text: ['Reserve', 'Total'], links: [{ label: 'Next', to: null }], tokens: ['--color-primary'] };
  assert.deepEqual(reasons(a, then, b, now), [
    'Text “Continue” is now “Reserve”',
    '“Next” now opens nothing yet instead of B',
    'Theme values changed: color-primary from red to blue',
    'Shared part changed: nav bar',
  ]);
  assert.deepEqual(reasons(a, then, a, now), [], 'the same screen has no reasons, whatever changed around it');
  assert.deepEqual(reasons(a, then, { ...a, fingerprint: { ...fp('v1'), styles: 'other' } }, then), [
    'Layout or styling changed. The words and links are the same',
  ]);
  assert.deepEqual(reasons(a, then, { ...a, fingerprint: { ...fp('v1'), scripts: 'x' } }, then), ['A script changed: what the screen does may differ']);
});

test('a release is compared with the last release that approved each screen', () => {
  const r1 = release('r1', '1', [screen('a', 'v1'), screen('b', 'v1'), screen('c', 'v1')], [yes(['c'])]);
  const r2 = release('r2', '2', [screen('a', 'v2'), screen('b', 'v1'), screen('c', 'v1'), screen('d', 'v1')]);
  const changes = changesIn(r2, [r2, r1]);
  assert.deepEqual(
    changes.map((c) => [c.screen.path, c.state, c.shown]),
    [
      ['a', 'changed', true],
      ['b', 'same', true],
      ['c', 'new', true],
      ['d', 'new', false],
    ],
  );
  assert.equal(tally(changes), '1 changed, 1 the same, 1 new, 1 not approved before');
});

test('the status goes above the name of each screen of a canvas, however the build quoted it', () => {
  const row = (/** @type {any} */ s) => /** @type {any} */ ({ status: s, release: { name: 'R <1>', answers: [] } });
  const rows = new Map([
    ['app/screen-a.html', row('review')],
    ['app/screen-b.html', row('changed')],
  ]);
  const html =
    '<figure class=lab-screen><figcaption><a href=screen-a.html>A</a></figcaption></figure>' +
    '<figure class="lab-screen"><figcaption class="x"> <a class="y" href="screen-b.html?x#y">B</a></figcaption></figure>' +
    "<figure class=lab-screen><figcaption><a href='screen-c.html'>C</a></figcaption></figure>";
  const out = markCanvas(html, 'app/index.html', rows);
  assert.match(out, /<figcaption><span class="lab-status" data-status="review" title="R &lt;1&gt;: waiting for an answer">In review<\/span><a href=screen-a/);
  assert.match(out, /<figcaption class="x"><span class="lab-status" data-status="changed"[^>]*>Changed since approval<\/span> <a class="y"/);
  assert.match(out, /<figcaption><a href='screen-c.html'>/, 'a screen the build has no state for gets no mark');
});
