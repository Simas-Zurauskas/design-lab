// scripts/dev.mjs — what `yarn dev` answers, and what it tells the open tabs after an edit. In a browser: the check named
// "dev" in scripts/smoke.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { spawn } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { serveLab } from '../scripts/dev.mjs';
import { smallLab } from './support/small-lab.mjs';

const project = join(dirname(fileURLToPath(import.meta.url)), '..');
const page = (/** @type {string} */ title, /** @type {string} */ body, html = '') =>
  `<!doctype html><html lang="en"${html}><head><title>${title}</title><link rel="stylesheet" href="../styles.css"></head><body>${body}</body></html>`;

/** a lab being served: `get` a page, `edit` a file and wait for what the tabs hear */
async function dev(/** @type {import('node:test').TestContext} */ t, /** @type {Record<string, string>} */ files) {
  const root = smallLab(t, {
    'src/styles.css': '@import "tailwindcss" source(none);\n@import "./theme.css";\n@source "./**/*.html";\n',
    'src/hifi/screen-a.html': page('A', '<h1 class="mt-[11px]">A</h1><include src="components/part.html">{"n": 1}</include><script src="../js/a.js"></script>'),
    'src/hifi/screen-b.html': page('B', '<img src="img/b.png" alt="">'),
    'src/hifi/index.html': page('All', ['a', 'b'].map((s) => `<figure class="lab-screen"><iframe src="screen-${s}.html"></iframe></figure>`).join('')).replace(
      '<body>',
      '<body data-section="hifi">',
    ),
    'src/components/part.html': '<p>{{ this.n }}</p>',
    'src/js/a.js': 'var a = 1;',
    'src/hifi/img/b.png': '0123456789',
    ...files,
  });
  symlinkSync(join(project, 'node_modules'), join(root, 'node_modules'), 'junction');
  /** @type {string[]} */
  const log = [];
  const server = await serveLab(root, { port: 0, log: (line) => log.push(line) });
  t.after(server.close);
  // macOS reports edits only from a moment after it was asked to
  for (let i = 0; i < 20 && !log.length; i++) {
    writeFileSync(join(root, 'src/probe.txt'), String(i));
    for (let waited = 0; waited < 250 && !log.length; waited += 10) await new Promise((r) => setTimeout(r, 10));
  }
  const get = async (/** @type {string} */ path, headers = {}) => {
    const res = await fetch(`${server.url}/${path}`, { headers, redirect: 'manual' });
    return { status: res.status, headers: res.headers, text: await res.text() };
  };
  const tab = new WebSocket(server.url.replace('http', 'ws'));
  await new Promise((done) => (tab.onopen = done));
  /** @type {((news: any) => void)[]} */
  const waiting = [];
  tab.onmessage = (e) => {
    const { pages, styles, all } = JSON.parse(e.data);
    waiting.shift()?.({ pages, styles, all });
  };
  const edit = (/** @type {string} */ path, /** @type {string | null} */ text) =>
    new Promise((/** @type {(news: { pages: string[], styles: Record<string, string>, all: boolean }) => void} */ done, fail) => {
      waiting.push(done);
      setTimeout(fail, 5000, new Error(`no news of ${path}`)).unref();
      const file = join(root, 'src', path);
      if (text === null) return rmSync(file);
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, text);
    });
  return { root, server, log, get, edit };
}
const linked = (/** @type {string} */ html, /** @type {string} */ file) => new RegExp(`"\\.\\./(${file}\\?v=\\w+)"`).exec(html)?.[1] ?? assert.fail(html);

test('a page as the build makes it, its styles and scripts kept by the browser until they change', async (t) => {
  const { get } = await dev(t, {});
  const { status, text } = await get('hifi/screen-a.html');
  assert.equal(status, 200);
  assert.match(text, /<p>1<\/p>/);
  const css = await get(linked(text, 'styles\\.css'));
  assert.match(css.text, /margin-top: 11px/);
  assert.match(css.headers.get('cache-control') ?? '', /immutable/);
  const js = await get(linked(text, 'js/a\\.js'));
  assert.equal(js.text, 'var a = 1;');
  assert.match(js.headers.get('content-type') ?? '', /javascript/);
  // the addresses a hosted lab has work too
  assert.equal((await get('hifi/screen-a')).status, 200);
  assert.equal((await get('hifi/')).status, 200);
  assert.equal((await get('hifi')).headers.get('location'), '/hifi/');
  const index = await get('lab-index.js');
  assert.match(index.text, /^window\.LAB_INDEX = .*screen-b\.html/);
});

test('an edit reloads the pages made of the file and no other', async (t) => {
  const { get, edit, root } = await dev(t, {});
  for (const p of ['hifi/index.html', 'hifi/screen-a.html', 'hifi/screen-b.html']) await get(p);
  const none = { pages: [], styles: {}, all: false };
  assert.deepEqual(await edit('hifi/screen-b.html', page('B', '<p>new</p>')), { ...none, pages: ['hifi/screen-b.html'] });
  assert.match((await get('hifi/screen-b.html')).text, /<p>new<\/p>/);
  assert.deepEqual(await edit('components/part.html', '<p>part {{ this.n }}</p>'), {
    ...none,
    pages: ['hifi/screen-a.html', 'components/part.html'],
  });
  assert.match((await get('hifi/screen-a.html')).text, /<p>part 1<\/p>/);
  assert.deepEqual((await edit('js/a.js', 'var a = 2;')).pages, ['hifi/screen-a.html']);
  assert.equal((await get(linked((await get('hifi/screen-a.html')).text, 'js/a\\.js'))).text, 'var a = 2;');
  // a canvas has nothing of its screens but their device
  assert.deepEqual((await edit('hifi/screen-b.html', page('B', '', ' data-lab-device="desktop"'))).pages.sort(), ['hifi/index.html', 'hifi/screen-b.html']);
  assert.match((await get('hifi/index.html')).text, /<figure class="lab-screen" data-lab-device="desktop">/);
  // an edit nobody told of (a missed event) shows on the next request anyway
  const { url } = { url: 'hifi/screen-b.html' };
  const seen = edit(url, page('B', '<p>later</p>'));
  assert.match((await get(url)).text, /later/);
  await seen;
  assert.ok(root);
});

test('a new screen reloads the open pages whose counts it changes, not every open page', async (t) => {
  const nav = '<nav data-lab-nav></nav>';
  const { get, edit } = await dev(t, { 'src/wireframes/index.html': page('W', nav), 'src/hifi/screen-c.html': page('C', '<p>c</p>') });
  assert.match((await get('wireframes/index.html')).text, /title="3 screens"/);
  await get('hifi/screen-c.html');
  assert.deepEqual((await edit('hifi/screen-d.html', page('D', 'd'))).pages.sort(), ['hifi/screen-d.html', 'wireframes/index.html']);
  assert.match((await get('wireframes/index.html')).text, /title="4 screens"/);
});

test('a token or a new class changes the stylesheet in place; the picture of a stylesheet reloads all', async (t) => {
  const { get, edit } = await dev(t, {
    'src/hifi/own.css': '.a{background:url(img/b.png)}',
    'src/hifi/screen-c.html': page('C', '').replace('../styles', 'own'),
  });
  const before = linked((await get('hifi/screen-a.html')).text, 'styles\\.css');
  await get('hifi/screen-c.html');
  const token = await edit('theme.css', '@theme static {\n  --color-primary: #123456;\n}\n');
  assert.deepEqual([token.pages, Object.keys(token.styles), token.all], [[], ['styles.css'], false]);
  const now = `styles.css?v=${token.styles['styles.css']}`;
  assert.notEqual(now, before);
  assert.match((await get(now)).text, /#123456/);
  const added = await edit('hifi/screen-a.html', page('A', '<h1 class="mt-[12px]">A</h1>'));
  assert.deepEqual(added.pages, ['hifi/screen-a.html']);
  assert.match((await get(`styles.css?v=${added.styles['styles.css']}`)).text, /margin-top: 12px/);
  assert.equal((await edit('hifi/img/b.png', 'other')).all, true);
});

test('a page that does not build says why, once in the terminal, and comes back when it is mended', async (t) => {
  const { get, edit, log } = await dev(t, {});
  await edit('hifi/screen-x.html', page('X', '<i data-lucide="nothing"></i>'));
  for (let i = 0; i < 2; i++) {
    const { status, text } = await get('hifi/screen-x.html');
    assert.equal(status, 500);
    assert.match(text, /Unknown Lucide icon "nothing"/);
    assert.match(text, /WebSocket/, 'the page still follows edits');
  }
  assert.equal(log.filter((l) => l.startsWith('✗')).length, 1);
  assert.deepEqual((await edit('hifi/screen-x.html', page('X', '<a href="gone.html">x</a>'))).pages, ['hifi/screen-x.html']);
  assert.equal((await get('hifi/screen-x.html')).status, 200);
  assert.match(log.join('\n'), /✗ hifi\/screen-x\.html: gone\.html leads nowhere/);
  assert.deepEqual((await edit('hifi/screen-x.html', null)).pages, ['hifi/screen-x.html']);
  assert.equal((await get('hifi/screen-x.html')).status, 404);
});

test('a video player gets the part it asks for; nothing outside src/ and no other site gets anything', async (t) => {
  const { get, server } = await dev(t, {});
  const part = await get('hifi/img/b.png', { range: 'bytes=2-4' });
  assert.deepEqual([part.status, part.text, part.headers.get('content-range')], [206, '234', 'bytes 2-4/10']);
  assert.equal((await get('hifi/img/b.png', { range: 'bytes=-3' })).text, '789');
  assert.equal((await get('hifi/img/b.png', { range: 'bytes=20-' })).status, 416);
  const etag = (await get('hifi/img/b.png')).headers.get('etag') ?? '';
  assert.equal((await get('hifi/img/b.png', { 'if-none-match': etag })).status, 304);
  /** as sent: fetch() would tidy the path */
  const raw = (/** @type {string} */ path, headers = {}) =>
    new Promise((done) =>
      request({ port: server.port, host: '127.0.0.1', path, headers }, (res) => done(res.resume().statusCode))
        .on('error', () => done('refused'))
        .end(),
    );
  for (const path of ['/../package.json', '/%2e%2e/package.json', '/..%2fpackage.json', '/hifi/..%2f..%2fpackage.json'])
    assert.equal(await raw(path), 404, path);
  const listen = { connection: 'upgrade', upgrade: 'websocket', 'sec-websocket-key': 'x', origin: 'https://other.example' };
  assert.equal(await raw('/', listen), 'refused');
  assert.equal(await raw('/', { ...listen, origin: 'null' }), 'refused', 'a sandboxed frame');
  assert.equal(await raw('/', { host: `other.example:${server.port}` }), 403, 'a name of another site that leads to this computer');
  assert.equal((await get('hifi/screen-b.html')).status, 200);
});

test('a port in use: the next one', async (t) => {
  const { server, root } = await dev(t, {});
  const second = await serveLab(root, { port: server.port, log: () => {} });
  t.after(second.close);
  assert.notEqual(second.port, server.port);
});

test('two quick edits, and an edit while a page is being made: the newest file wins', async (t) => {
  const { get, edit, root } = await dev(t, {});
  const file = join(root, 'src/components/part.html');
  for (let i = 0; i < 5; i++) {
    const heard = edit('components/part.html', `<p>first ${i}</p>`);
    await get('hifi/screen-a.html');
    await new Promise((r) => setTimeout(r, 15 * i));
    writeFileSync(file, `<p>second ${i}</p>`);
    const [, early] = await Promise.all([heard, get('hifi/screen-b.html')]);
    assert.equal(early.status, 200);
    await new Promise((r) => setTimeout(r, 150));
    assert.match((await get('hifi/screen-a.html')).text, new RegExp(`second ${i}`));
  }
});

test('a page that was made before a news hears it when it connects; one made after it does not', async (t) => {
  const { get, edit, server } = await dev(t, {});
  const at = async () => /data-lab-news="(\d+)"/.exec((await get('hifi/screen-a.html')).text)?.[1];
  const before = await at();
  await edit('components/part.html', '<p>new</p>');
  const after = await at();
  const hears = async (/** @type {string | undefined} */ since) => {
    const socket = new WebSocket(`${server.url.replace('http', 'ws')}/?since=${since}`);
    const said = await Promise.race([
      new Promise((done) => (socket.onmessage = (e) => done(JSON.parse(e.data)))),
      new Promise((done) => (socket.onopen = () => setTimeout(done, 200, null))),
    ]);
    socket.close();
    return said;
  };
  assert.ok((await hears(before)).pages.includes('hifi/screen-a.html'));
  assert.equal(await hears(after), null);
  assert.equal((await hears('99')).all, true, 'a page of a server that ran before');
});

test('a file that a page names and that comes later is picked up: a stylesheet, a picture, a part', async (t) => {
  const { get, edit } = await dev(t, {
    'src/hifi/screen-c.html': page('C', '<img src="img/late.png" alt="">').replace('../styles', 'late'),
    'src/hifi/screen-d.html': page('D', '<include src="components/late.html">{}</include>'),
    'src/hifi/late2.css': '.a{background:url(img/late2.png)}',
    'src/hifi/screen-e.html': page('E', '').replace('../styles', 'late2'),
  });
  await get('hifi/screen-c.html');
  assert.equal((await get('hifi/screen-d.html')).status, 500);
  await get('hifi/screen-e.html');
  assert.ok((await edit('hifi/late.css', '.b{color:red}')).pages.includes('hifi/screen-c.html'));
  assert.ok(linked((await get('hifi/screen-c.html')).text.replace('"late', '"../late'), 'late\\.css'));
  await get('hifi/screen-d.html');
  assert.ok((await edit('hifi/img/late.png', 'x')).pages.includes('hifi/screen-c.html'));
  await get('hifi/screen-d.html');
  assert.ok((await edit('components/late.html', '<p>here</p>')).pages.includes('hifi/screen-d.html'));
  assert.match((await get('hifi/screen-d.html')).text, /<p>here<\/p>/);
  assert.equal((await edit('hifi/img/late2.png', 'x')).all, true);
});

test('a folder of parts that is renamed, and a stylesheet whose import is deleted, are noticed', async (t) => {
  const { get, edit, root } = await dev(t, {
    'src/components/set/one.html': '<p>one</p>',
    'src/hifi/screen-c.html': page('C', '<include src="components/set/one.html">{}</include>').replace('../styles', 'own'),
    'src/hifi/own.css': '@import "./more.css";',
    'src/hifi/more.css': '.more{color:red}',
  });
  const css = linked((await get('hifi/screen-c.html')).text.replace('"own', '"../own'), 'own\\.css');
  assert.match((await get(`hifi/${css}`)).text, /\.more/);
  const { styles } = await edit('hifi/more.css', null);
  assert.match((await get(`hifi/own.css?v=${styles['hifi/own.css']}`)).text, /more\.css.*is not there/);
  await edit('hifi/more.css', '.more{color:red}');
  await get('hifi/screen-c.html');
  const heard = edit('hifi/unrelated.txt', 'x');
  renameSync(join(root, 'src/components/set'), join(root, 'src/components/sets'));
  const first = await heard;
  await new Promise((r) => setTimeout(r, 150));
  assert.ok(first.pages.includes('hifi/screen-c.html') || (await get('hifi/screen-c.html')).status === 500);
});

test('a stylesheet and its @import removed in one step: no later edit has to mend it', async (t) => {
  const { get, edit, root, log } = await dev(t, {
    'src/hifi/screen-c.html': page('C', '').replace('../styles', 'own'),
    'src/hifi/own.css': '@import "./more.css";\n@import "./two.css";',
    'src/hifi/more.css': '.more{color:red}',
    'src/hifi/two.css': '.two{color:red}',
  });
  await get('hifi/screen-c.html');
  await get(`hifi/${/own\.css\?v=\w+/.exec((await get('hifi/screen-c.html')).text)?.[0]}`);
  rmSync(join(root, 'src/hifi/more.css'));
  const { styles } = await edit('hifi/own.css', '@import "./two.css";');
  const { text } = await get(`hifi/own.css?v=${styles['hifi/own.css']}`);
  assert.match(text, /\.two/);
  assert.doesNotMatch(text, /\.more|is not there/);
  assert.doesNotMatch(log.join('\n'), /is not there/);
});

test('a picture or font with ?v= in its address is what it is', async (t) => {
  const { get } = await dev(t, {});
  assert.match((await get('hifi/img/b.png?v=2')).headers.get('content-type') ?? '', /image\/png/);
});

test('an edit of the lab’s own scripts starts the server again at the same address, and one that is broken waits for the next edit', async (t) => {
  // `yarn dev` as it is run, on a copy of the scripts
  const root = smallLab(t, { 'src/index.html': '<!doctype html><title>Lab</title><p>hello</p>' });
  const here = join(dirname(fileURLToPath(import.meta.url)), '..');
  for (const part of ['scripts', 'src/_lab']) cpSync(join(here, part), join(root, part), { recursive: true });
  symlinkSync(join(here, 'node_modules'), join(root, 'node_modules'));
  const dev = spawn(process.execPath, [join(root, 'scripts/dev.mjs'), '--port', '0'], { stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  for (const stream of [dev.stdout, dev.stderr]) stream.on('data', (d) => (out += d));
  t.after(() => dev.kill());
  const heard = async (/** @type {RegExp} */ what) => {
    for (const end = Date.now() + 8000; Date.now() < end; await new Promise((r) => setTimeout(r, 40))) if (what.test(out)) return out.match(what) ?? [];
    throw new Error(`never said ${what}:\n${out}`);
  };
  const [, url] = await heard(/Design Lab: (\S+)/);
  const types = join(root, 'scripts/lib/types.mjs');
  const good = readFileSync(types, 'utf8');
  writeFileSync(types, `${good}\n// edited\n`);
  await heard(/started again/);
  assert.match(await (await fetch(url)).text(), /hello/);
  writeFileSync(types, 'const broken = ;');
  await heard(/The lab stopped/);
  out = '';
  writeFileSync(types, good);
  await heard(/started again/);
  assert.match(await (await fetch(url)).text(), /hello/);
  // package.json saved as an editor saves it, a new file in its place, and more than once
  for (let i = 0; i < 2; i++) {
    out = '';
    writeFileSync(join(root, 'package.json.tmp'), readFileSync(join(here, 'package.json')));
    renameSync(join(root, 'package.json.tmp'), join(root, 'package.json'));
    await heard(/started again/);
  }
});
