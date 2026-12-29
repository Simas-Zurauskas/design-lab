// scripts/export.mjs — `yarn export`: which files a mark asks for, and the .ico it packs. The files themselves, their sizes
// and what must not be in them: the check named "export" in scripts/smoke.mjs.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { icoOf } from '../scripts/export.mjs';
import { Refused } from '../scripts/lib/cli.mjs';
import { planOf } from '../scripts/lib/launch.mjs';

const files = (/** @type {string} */ as) => planOf('mark', as).pictures.map((p) => p.file);

test('each form names its files', () => {
  assert.deepEqual(files('svg png@1,2,1.5'), ['mark.png', 'mark@2x.png', 'mark@1.5x.png']);
  assert.equal(planOf('mark', 'svg png').svg, true);
  assert.deepEqual(files('favicon'), ['apple-touch-icon.png', 'icon-192.png', 'icon-512.png']);
  assert.deepEqual(files('app-icon'), ['mark-1024.png', 'mark-512.png']);
  assert.deepEqual(planOf('mark', 'og').size, [1200, 630]);
  assert.deepEqual(planOf('window', 'store@3').pictures, [{ file: 'window.png', scale: 3, opaque: true }]);
});

test('a form that does not exist is refused, and the ones that do are named', () => {
  assert.throws(
    () => planOf('mark', 'svg jpg'),
    (e) => e instanceof Refused && /data-export-as="jpg" — there is svg, png@1,2,3, favicon/.test(e.message),
  );
  for (const as of ['png@0', 'png@40', 'png@', 'png@1,']) assert.throws(() => planOf('mark', as), Refused, as);
});

test('an .ico points at each picture it holds', () => {
  const images = [16, 256].map((px) => ({ px, png: Buffer.from(`picture ${px}`) }));
  const ico = icoOf(images);
  assert.deepEqual([ico.readUInt16LE(0), ico.readUInt16LE(2), ico.readUInt16LE(4)], [0, 1, 2]);
  images.forEach(({ png }, i) => {
    const [size, at] = [ico.readUInt32LE(6 + i * 16 + 8), ico.readUInt32LE(6 + i * 16 + 12)];
    assert.deepEqual(ico.subarray(at, at + size), png);
  });
  assert.equal(ico[6 + 16], 0, '256 is written as 0');
});
