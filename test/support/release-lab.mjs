// A small lab in a throwaway git repository, for the tests of `yarn release`: its "build" is a copy of src/, so nothing
// waits for a build (the real one is in test/release-library.test.mjs).
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { Stop, freeze } from '../../scripts/release.mjs';
import { review } from '../../scripts/review.mjs';

export const figure = (/** @type {string} */ slug, /** @type {string} */ title) =>
  `<figure class="lab-screen" id="frame-${slug}"><figcaption><a href="screen-${slug}.html">${title}</a></figcaption><div class="phone-frame"><iframe src="screen-${slug}.html" title="${title}"></iframe></div></figure>`;
const group = (/** @type {string} */ title, /** @type {string} */ inside) =>
  `<section class="lab-group"><h2 class="lab-group-title">${title}</h2><div class="lab-row">${inside}</div></section>`;
export const screen = (/** @type {string} */ title, /** @type {string} */ body, head = '') =>
  `<!doctype html><html lang="en"><head><title>${title}</title><link rel="stylesheet" href="../styles.css">${head}</head><body data-page="${title.toLowerCase()}">${body}
  <div data-lab-bar class="lab-bar" hidden><a href="index.html" data-lab-gallery class="lab-btn">‹ Gallery</a></div><script src="../lab.js"></script></body></html>`;
export const FILES = {
  'styles.css': '.card{color:red}.lab-bar{position:fixed}',
  'lab.js': '/* the lab */',
  'img/cat.png': 'cat, first picture',
  'app/index.html': `<title>App</title>${group('Checkout flow', figure('a', 'A') + figure('b', 'B'))}${group('Settings', figure('c', 'C'))}`,
  'app/screen-a.html': screen(
    'A',
    '<h1 class="card">Continue</h1><a href="screen-b.html">Next</a><a href="../other/screen-x.html">Elsewhere</a><a href="../review/index.html">Review</a><img src="../img/cat.png" alt="">',
  ),
  'app/screen-b.html': screen('B', '<a href="screen-a.html">Back</a><script>document.title = "B";</script>'),
  'app/screen-c.html': screen('C', '<p>Settings</p>'),
  'other/index.html': `<title>Other</title>${figure('x', 'X')}`,
  'other/screen-x.html': screen('X', '<p>Another section</p>'),
  'review/index.html': '<title>Review</title><div class="lab-sheet"><div data-lab-review class="lab-review"><p>No release yet.</p></div></div>',
};

/** @type {string[]} */
const made = [];
/** a folder that `cleanup` removes */
export const temp = (/** @type {string} */ dir) => (made.push(dir), dir);
/** call in `after`: removes every lab this file made */
export const cleanup = () => made.forEach((dir) => rmSync(dir, { recursive: true, force: true }));
export const git = (/** @type {string} */ cwd, /** @type {string[]} */ ...args) =>
  execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
export const write = (/** @type {string} */ root, /** @type {Record<string, string>} */ files) => {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, 'src', path)), { recursive: true });
    writeFileSync(join(root, 'src', path), text);
  }
};
export const commit = (/** @type {string} */ root, message = 'work') => {
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', message);
};
/** a lab with FILES (and `files` over them), committed */
export function lab(/** @type {Record<string, string>} */ files = {}) {
  const root = temp(realpathSync(mkdtempSync(join(tmpdir(), 'release-'))));
  write(root, { ...FILES, ...files });
  writeFileSync(join(root, '.gitignore'), 'dist\n.dev\n');
  git(root, 'init', '-q', '-b', 'main');
  for (const [key, value] of [
    ['user.name', 'Test'],
    ['user.email', 'test@example.com'],
    ['commit.gpgsign', 'false'],
    ['tag.gpgsign', 'false'],
  ])
    git(root, 'config', key, value);
  commit(root, 'designs');
  return root;
}
/** the lab's "build": src/ as it is */
export const build = (/** @type {string} */ root) => (/** @type {string} */ dist) => {
  cpSync(join(root, 'src'), dist, { recursive: true });
  return 0;
};
let clock = Date.UTC(2026, 0, 1);
/** a day after the last call: releases and answers in the order they were made */
export const next = () => new Date((clock += 86_400_000));
export const release = (/** @type {string} */ root, /** @type {string} */ name, scope = 'app/index.html#checkout') =>
  freeze({ root, name, scope, now: next(), build: build(root) });
/** builds the lab into dist/ and runs the build's last step; the status of each screen of the canvas by its slug */
export function built(/** @type {string} */ root) {
  const dist = join(root, 'dist');
  rmSync(dist, { recursive: true, force: true });
  build(root)(dist);
  const { log } = review(root, dist);
  const canvas = readFileSync(join(dist, 'app/index.html'), 'utf8');
  const statuses = Object.fromEntries(
    [...canvas.matchAll(/<span class="lab-status" data-status="(\w+)"[^>]*>[^<]*<\/span><a href="screen-(\w+)\.html"/g)].map((m) => [m[2], m[1]]),
  );
  return { dist, log, statuses, page: readFileSync(join(dist, 'review/index.html'), 'utf8') };
}
/** the command stops with words for the person, and they fit */
export const stops = async (/** @type {() => unknown} */ run, /** @type {RegExp} */ words) =>
  assert.rejects(
    async () => run(),
    (e) => e instanceof Stop && (words.test(e.message) || assert.fail(`said: ${e.message}`)),
  );
