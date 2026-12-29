// src/_lab/core/lab.js — the parts every other lab script leans on: who hosts a page, the canvas's shortcut list
// (shared by the canvas and every screen), and the message protocol between frames.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runScript } from './support/run-script.mjs';

/**
 * a page's globals — `frame`: what window.frameElement returns (undefined = not framed at all)
 * `name`: window.name, `theme`: the page's own <html data-theme>
 * @param {{ frame?: { closest(selector: string): object | null } | null, protocol?: string, name?: string, theme?: string }} [page]
 */
const load = ({ frame, protocol = 'http:', name = '', theme } = {}) => {
  const listeners = [];
  const g = {
    location: { protocol, origin: `${protocol}//lab.test`, href: `${protocol}//lab.test/wireframes/screen-01.html` },
    document: { documentElement: { dataset: theme ? { theme } : {} } },
    name,
    Element: class {},
    performance: {},
    addEventListener: (type, fn) => listeners.push({ type, fn }),
    removeEventListener: () => {},
    setTimeout,
    URL,
  };
  // lab.js only compares self with top: framed = top is some other window
  const self = {};
  const sandbox = runScript('src/_lab/core/lab.js', { ...g, self, top: frame === undefined ? self : {}, frameElement: frame ?? null });
  return { Lab: sandbox.Lab, listeners, sandbox };
};
const frameIn = (selectorsItMatches) => ({ closest: (sel) => (selectorsItMatches.some((s) => sel.includes(s)) ? {} : null) });

test('a page that is not in a frame hosts itself', () => {
  assert.equal(load().Lab.hosted, false);
});

test('a screen inside a canvas or the full-screen viewer is hosted by the lab', () => {
  assert.equal(load({ frame: frameIn(['[data-canvas]']) }).Lab.hosted, true);
  assert.equal(load({ frame: frameIn(['.lab-viewer']) }).Lab.hosted, true);
});

test('a lab page embedded by someone else (a Notion embed) is framed but not hosted', () => {
  assert.equal(load({ frame: null, protocol: 'https:' }).Lab.hosted, false); // cross-origin parent over https
  assert.equal(load({ frame: frameIn([]) }).Lab.hosted, false); // same-origin parent that isn't a canvas / viewer
});

test('on file:// a cross-origin parent can only be the lab', () => {
  assert.equal(load({ frame: null, protocol: 'file:' }).Lab.hosted, true);
});

test('a screen in a frame wears the theme mode its host asks for, and the next screen in the frame starts in it', () => {
  const frame = frameIn(['[data-canvas]']);
  const { listeners, sandbox } = load({ frame, theme: 'dusk' });
  const html = sandbox.document.documentElement.dataset;
  const ask = (/** @type {string} */ mode, source = sandbox.parent) =>
    listeners.filter((l) => l.type === 'message').forEach((l) => l.fn({ data: { lab: 'mode:set', mode }, source }));
  sandbox.parent = {};
  ask('dark', {}); // not from the host
  assert.equal(html.theme, 'dusk');
  ask('dark');
  assert.equal(html.theme, 'dark');
  assert.equal(load({ frame, name: sandbox.name }).sandbox.document.documentElement.dataset.theme, 'dark');
  ask(''); // back to the page as written
  assert.equal(html.theme, 'dusk');
  assert.equal(load({ frame, name: 'somebody-elses' }).sandbox.document.documentElement.dataset.theme, undefined);
});

test('a page is the same page however the host spells it (Cloudflare drops .html and index.html)', () => {
  const { Lab } = load();
  assert.equal(Lab.path('screen-03.html'), '/wireframes/screen-03');
  assert.equal(Lab.path('https://lab.test/wireframes/screen-03'), '/wireframes/screen-03');
  assert.equal(Lab.path('index.html'), '/wireframes/');
  assert.equal(Lab.path('https://lab.test/wireframes/'), '/wireframes/');
  assert.equal(Lab.path('/index.html'), '/');
  assert.equal(Lab.path('screen-03.html?bare#top'), '/wireframes/screen-03'); // query and hash never change the page
  assert.equal(Lab.path('reindex.html'), '/wireframes/reindex'); // only a whole `index` segment is the folder
  assert.equal(Lab.dir('screen-03.html'), '/wireframes/');
  assert.equal(Lab.sameLab('../hifi/screen-a.html'), true);
  assert.equal(Lab.sameLab('index.html'), true);
  assert.equal(Lab.sameLab('../releases/round-1/hifi/screen-a.html'), false); // a frozen lab of its own
  assert.equal(Lab.sameLab('https://other.test/hifi/screen-a.html'), false);
});

test('canvas shortcuts: one list for the canvas and for screens that pass keys up', () => {
  const { Lab } = load();
  const key = (key, mods = {}) => Lab.canvasKey({ key, code: mods.code ?? '', altKey: false, ctrlKey: false, metaKey: false, shiftKey: false, ...mods });
  assert.equal(key('+'), 'in');
  assert.equal(key('='), 'in');
  assert.equal(key('+', { ctrlKey: true }), 'in'); // beats browser zoom
  assert.equal(key('', { code: 'NumpadAdd' }), 'in');
  assert.equal(key('-'), 'out');
  assert.equal(key('_'), 'out');
  assert.equal(key('!', { shiftKey: true, code: 'Digit1' }), 'fit');
  assert.equal(key(')', { shiftKey: true, code: 'Digit0' }), 'actual');
  assert.equal(key('?', { shiftKey: true }), 'help');
  assert.equal(key('?', { ctrlKey: true }), null); // browser / OS shortcuts stay theirs
  assert.equal(key('!', { metaKey: true, shiftKey: true, code: 'Digit1' }), null);
  assert.equal(key('+', { altKey: true }), null);
  assert.equal(key('/', { shiftKey: true }), 'find'); // shift: a / that sits over a 7
  assert.equal(key('/', { metaKey: true }), null);
  assert.equal(key('k', { metaKey: true }), 'find');
  assert.equal(key('k', { ctrlKey: true }), 'find');
  assert.equal(key('k'), null);
  assert.equal(key('a'), null);
});

test('messages: a known type is posted in the lab envelope; an unknown one throws', () => {
  const { Lab } = load();
  const sent = [];
  const target = { postMessage: (data, origin) => sent.push({ data: { ...data }, origin }) };
  Lab.post(target, 'canvas:hover', { page: 'p', lab: 'forged' });
  assert.deepEqual(sent, [{ data: { page: 'p', lab: 'canvas:hover' }, origin: '*' }]);
  assert.throws(() => Lab.post(target, 'canvas:hove'), /unknown message type "canvas:hove"/);
  assert.throws(() => Lab.on('hotspot:mode', () => {}), /unknown message type/);
});

test('messages: a handler hears only its own type', () => {
  const { Lab, listeners } = load();
  const heard = [];
  Lab.on('canvas:hover', (d) => heard.push(d.href));
  const deliver = (data) => listeners.filter((l) => l.type === 'message').forEach((l) => l.fn({ data }));
  deliver({ lab: 'canvas:hover', href: 'a' });
  deliver({ lab: 'canvas:pan', href: 'b' });
  deliver('not a lab message');
  deliver(null);
  assert.deepEqual(heard, ['a']);
});
