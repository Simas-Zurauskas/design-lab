// scripts/shot.mjs — `yarn shot`: which pages its arguments mean. The pictures and what it reports: scripts/smoke.mjs.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import { Refused, findPages } from '../scripts/shot.mjs';
import { smallLab } from './support/small-lab.mjs';

const lab = (/** @type {import('node:test').TestContext} */ t) =>
  join(
    smallLab(t, { 'src/hifi/index.html': '', 'src/hifi/screen-settings.html': '', 'src/hifi/screen-start.html': '', 'src/hifi/round-shop.html': '' }),
    'src',
  );

test('a page goes by its slug, its file or its section, and a canvas takes a group', (t) => {
  const src = lab(t);
  assert.deepEqual(findPages(src, ['hifi/settings', 'src/hifi/screen-start.html', 'hifi/shop', 'J1 · Buy / pay', 'hifi']), [
    { page: 'hifi/screen-settings.html' },
    { page: 'hifi/screen-start.html' },
    { page: 'hifi/round-shop.html', group: 'J1 · Buy / pay' },
    { page: 'hifi/index.html' },
  ]);
});

test('an unknown page is refused with the nearest names first', (t) => {
  const src = lab(t);
  assert.throws(
    () => findPages(src, ['hifi/setings']),
    (e) => e instanceof Refused && /no page "hifi\/setings" — there is hifi\/settings, /.test(e.message),
  );
  assert.throws(() => findPages(src, ['hify/start']), /there is hifi\/start, /);
  assert.throws(() => findPages(src, ['hifi/shop', 'hifi/strat']), /no page "hifi\/strat" — there is hifi\/start, /); // not a group
});
