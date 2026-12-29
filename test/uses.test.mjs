// scripts/uses.mjs — `yarn uses`: where a part is used, directly and through another part.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, before, test } from 'node:test';
import { inShort, uses } from '../scripts/uses.mjs';

const include = (part) => `<include src="components/hifi/${part}.html">{"label": "Go"}</include>`;
const FILES = {
  'components/hifi/button.html': '<button>{{ this.label }}</button>',
  'components/hifi/pinbar.html': `<div>\n${include('button')}</div>`,
  'components/hifi/old.html': '<b></b>',
  'components/hifi/slot.html': '<include src="{{ this.part }}">{}</include>',
  'components/index.html': `<div class="lab-board">\n\n${include('button')}</div>`,
  'hifi/screen-a.html': `${include('button')}\n${include('button')}`,
  'hifi/screen-b.html': `<p></p>\n${include('button')}`,
  'hifi/screen-c.html': `<!-- ${include('old')} -->${include('button')}`,
  'hifi/screen-d.html': `<p>\n</p>\n${include('pinbar')}`,
  'hifi/screen-e.html': '<include src="_lab/screen/chrome.html"></include>',
  '_lab/screen/chrome.html': include('old'),
};
let src;
let found;
before(() => {
  src = mkdtempSync(join(tmpdir(), 'uses-'));
  for (const [path, html] of Object.entries(FILES)) {
    mkdirSync(join(src, dirname(path)), { recursive: true });
    writeFileSync(join(src, path), html);
  }
  found = uses(src);
});
after(() => rmSync(src, { recursive: true, force: true }));
const row = (name) => found.rows.find((r) => r.part === `components/hifi/${name}.html`);

test('a part lists its 4 screens and 1 board, with lines, also where another part brings it in', () => {
  assert.deepEqual(
    [...new Set(row('button').screens.map((u) => u.file))],
    ['hifi/screen-a.html', 'hifi/screen-b.html', 'hifi/screen-c.html', 'hifi/screen-d.html'],
  );
  assert.deepEqual(row('button').boards, [{ file: 'components/index.html', line: 3 }]);
  assert.deepEqual(row('button').parts, [{ file: 'components/hifi/pinbar.html', line: 2 }]);
  assert.deepEqual(row('button').screens.at(-1), { file: 'hifi/screen-d.html', line: 3, through: 'components/hifi/pinbar.html' });
});

test('a part nothing includes is listed with no uses; a commented include and the lab do not count', () => {
  assert.deepEqual(row('old'), { part: 'components/hifi/old.html', header: '', screens: [], boards: [], parts: [] });
});

test('an include that takes its path from a local is named, not guessed', () => {
  assert.deepEqual(
    found.byLocal.map(({ file, line }) => `${file}:${line}`),
    ['components/hifi/slot.html:1'],
  );
});

test('a part is told by its header comment: the first sentence in the list, the whole of it on its own', () => {
  assert.equal(inShort('button — 56 tall, as wide as its place. "primary" on a pale ground. Locals: label.'), '56 tall, as wide as its place');
  assert.equal(inShort('photo — a beach as it is: whole, edge to edge'), 'a beach as it is');
  assert.ok(inShort(`x — ${'word '.repeat(40)}`).length < 100);
  assert.equal(inShort(''), '');
});
