// scripts/lib/diff.mjs — `yarn shot --diff`: the last commit of a small lab against its files as they are, both really
// built. Which screens it names; the pictures are the check named "diff" in scripts/smoke.mjs.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build, checkOut, compare } from '../scripts/lib/diff.mjs';
import { emptyLab } from '../scripts/lib/fixture.mjs';

const lab = join(dirname(fileURLToPath(import.meta.url)), '..', '.dev', 'diff-lab');
const git = (/** @type {string[]} */ ...args) =>
  execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', '-c', 'commit.gpgsign=false', ...args], { cwd: lab, encoding: 'utf8' });
const write = (/** @type {string} */ path, /** @type {string} */ text) => {
  mkdirSync(dirname(join(lab, 'src', path)), { recursive: true });
  writeFileSync(join(lab, 'src', path), text);
};
const screen = (/** @type {string} */ name, /** @type {string} */ body) =>
  write(
    `hifi/screen-${name}.html`,
    `<!doctype html><html lang="en"><head><title>${name}</title><link rel="stylesheet" href="../styles.css"></head><body data-page="${name}">${body}<include src="_lab/screen/chrome.html"></include></body></html>`,
  );
const row = (/** @type {string} */ size) =>
  write('components/hifi/row.html', `<p class="flex text-ink"><i data-lucide="chevron-right" class="${size}"></i>{{ this.label || 'Row' }}</p>`);

test('an icon size changed in a part names the screens that include it, and nothing else', async (t) => {
  t.after(() => rmSync(lab, { recursive: true, force: true }));
  emptyLab(lab, ['src/index.html', 'src/hifi/*.html']);
  writeFileSync(join(lab, '.gitignore'), 'node_modules\ndist\n.dev\n');
  row('h-5 w-5');
  screen('list', '<include src="components/hifi/row.html">{"label": "One"}</include>');
  screen('menu', '<include src="components/hifi/row.html">{"label": "Two"}</include>');
  screen('plain', '<p class="h-7 text-ink">Plain</p>');
  screen('old', '<p>Old</p>');
  git('init', '-q', '-b', 'main');
  git('add', '-A');
  git('commit', '-q', '-m', 'the lab');

  row('h-7 w-7');
  rmSync(join(lab, 'src', 'hifi', 'screen-old.html'));
  screen('fresh', '<p>Fresh</p>');
  git('add', 'src/components/hifi/row.html');
  const staged = git('status', '--porcelain');

  const earlier = checkOut(lab, 'HEAD') ?? assert.fail('the commit was not found');
  assert.equal(git('status', '--porcelain'), staged, 'what is staged stays staged');
  assert.match(readFileSync(join(earlier.lab, 'src/components/hifi/row.html'), 'utf8'), /h-5 w-5/);
  assert.equal(checkOut(lab, 'no-such-commit'), null);

  assert.deepEqual(await Promise.all([build(lab), build(earlier.lab)]), ['', '']);
  const { changed, ...rest } = compare(earlier.lab, lab);
  assert.deepEqual(
    changed.map((c) => [c.key, c.why.at(-1)]),
    ['list', 'menu'].map((s) => [`hifi/screen-${s}.html`, 'Shared part changed: row']),
  );
  assert.deepEqual(rest, { added: ['hifi/screen-fresh.html'], removed: ['hifi/screen-old.html'], total: 4 });
  assert.deepEqual(compare(earlier.lab, lab, (key) => key.includes('plain')).changed, []);
});
