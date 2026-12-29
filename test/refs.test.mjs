// scripts/lib/refs.mjs — every address a page's markup has, found and replaced; template code left in a page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { leftovers, mapRefs, namesIn } from '../scripts/lib/refs.mjs';

/** the page with `../` before each address that is not of another host, and what was found */
const fix = (html) => {
  const found = [];
  const out = mapRefs(html, (url) => {
    found.push(url);
    return /^(?:[a-z]+:|#)/.test(url) ? url : `../${url}`;
  });
  return { html: out, found };
};

test('an address is replaced quoted or not; what is no address stays', () => {
  assert.equal(
    fix('<link rel=stylesheet href=styles.css><script src="app.js"></script>').html,
    '<link rel=stylesheet href=../styles.css><script src="../app.js"></script>',
  );
  assert.deepEqual(fix('<a href=#top></a><img data-src=app.js>').found, ['#top']);
});

test("an inline script body is never rewritten, but its tag's own src is", () => {
  const html = `<script src=app.js>const s = 'src=app.js'</script>`;
  assert.equal(fix(html).html, `<script src=../app.js>const s = 'src=app.js'</script>`);
});

// one address per attribute
const attr = (before, after) => {
  const r = fix(before);
  assert.equal(r.html, after);
};
test('xlink:href', () => attr('<use xlink:href="app.js#i"/>', '<use xlink:href="../app.js#i"/>'));
test('poster', () => attr('<video poster=app.js></video>', '<video poster=../app.js></video>'));
test('object data, but no other data', () => attr('<object data=app.js></object><x data=app.js></x>', '<object data=../app.js></object><x data=app.js></x>'));
test('srcset: every candidate, a data: url left whole', () =>
  attr(
    '<img srcset="app.js 1x,styles.css 2x, data:image/png;base64,AA== 3x, https://x.test/a.png 4x">',
    '<img srcset="../app.js 1x,../styles.css 2x, data:image/png;base64,AA== 3x, https://x.test/a.png 4x">',
  ));
test('srcset without descriptors, and imagesrcset', () =>
  attr('<img srcset="app.js, styles.css"><link imagesrcset="app.js 1x">', '<img srcset="../app.js, ../styles.css"><link imagesrcset="../app.js 1x">'));
test('url() in style="" and in <style>', () =>
  attr(
    `<p style="background:url(app.js)"></p><p style='background:url("app.js")'></p><style>a{b:url('app.js')}</style>`,
    `<p style="background:url(../app.js)"></p><p style='background:url("../app.js")'></p><style>a{b:url('../app.js')}</style>`,
  ));

test('text and comments are not refs', () => {
  const html = '<p>Write href=foo and src=app.js</p><!-- <include src="_lab/x.html"> <a href=gone.html> {{ x }} -->';
  assert.deepEqual(fix(html), { html, found: [] });
  assert.deepEqual(leftovers(html), []);
});

test('a data: url in quotes is one address, whatever is in it', () => {
  const svg = `data:image/svg+xml,<path fill='url(%23b)'/>`;
  assert.deepEqual(fix(`<style>a{b:url("${svg}")}c{d:url(e.png)}</style>`).found, [svg, 'e.png']);
});

test('template code left in a page is reported with its cause, but may be shown in <code>', () => {
  assert.deepEqual(leftovers('<code>{{ x }}</code><pre>&lt;if&gt; {{ y }}</pre>'), []);
  assert.match(leftovers('<p>{{ this.label }}</p>').join(), /never a page itself/);
  assert.match(leftovers('<p class="{{ this.c }}">a</p>').join(), /never a page itself/);
  assert.match(leftovers('<each loop="x in y">a</each>').join(), /never a page itself/);
  assert.match(leftovers('<h1 class="a" {{ this.b }}>a</h1>').join(), /between attributes/);
});

test('the files a script names, but not another script', () => {
  assert.deepEqual(namesIn(`img.src = 'img/after one.png'; fetch("../data.json"); load(\`a.webp\`); load('lab-index.js'); x = 'a.b'`), [
    'img/after one.png',
    '../data.json',
    'a.webp',
  ]);
});
