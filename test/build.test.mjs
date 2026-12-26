// `yarn build` on a lab of its own (scripts/build.mjs, scripts/lib/compile.mjs, scripts/lib/pages.mjs): what dist/ holds,
// what stops it, and that many pages, compiled side by side, come out as the same files every time.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import vm from 'node:vm';
import { emptyLab } from '../scripts/lib/fixture.mjs';

const work = join(dirname(fileURLToPath(import.meta.url)), '..', '.dev', 'build-test');
const page = (/** @type {string} */ title, /** @type {string} */ body, head = '') =>
  `<!doctype html><html lang="en"><head><title>${title}</title><link rel="stylesheet" href="../styles.css">${head}</head><body>${body}<include src="_lab/screen/chrome.html"></include></body></html>`;
/** @param {string} name @param {Record<string, string>} files from src/ */
function lab(name, files) {
  const root = join(work, name);
  emptyLab(root, ['src/index.html', 'src/hifi/*.html']);
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, 'src', path)), { recursive: true });
    writeFileSync(join(root, 'src', path), text);
  }
  return root;
}
const build = (/** @type {string} */ root) =>
  promisify(execFile)(process.execPath, [join('scripts', 'build.mjs')], { cwd: root }).then(
    ({ stdout }) => ({ code: 0, said: stdout }),
    (e) => ({ code: e.code, said: e.stderr }),
  );
const filesOf = (/** @type {string} */ root) =>
  readdirSync(join(root, 'dist'), { recursive: true, encoding: 'utf8', withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => join(e.parentPath, e.name).slice(join(root, 'dist').length + 1))
    .sort();

const FILES = {
  'hifi/screen-a.html': page(
    'A',
    `<!-- a note --><h1 class="mt-[37px]">A</h1><a href="screen-b.html?state=2#end">B</a><a href="../elsewhere/page.html">C</a><a href="./">All</a>
    <img src="img/one%20two.png" srcset="img/x2.png 2x" alt="" data-json='{"a": "it&#39;s"}'><p style="background: url('img/style.png')"></p>
    <svg viewBox="0 0 9 9"><path class="stroke-surface" stroke-width="4" stroke-linecap="round" d="M1 1h7"/></svg>
    <script data-lab-script>document.body.dataset.x = 'img/swapped.png';</script>`,
    '<link rel="stylesheet" href="own.css"><script type="module" src="js/main.ts"></script>',
  ),
  'hifi/screen-b.html': page('B', '<h1>B</h1>', '<script type="module" src="js/main.ts"></script>'),
  'elsewhere/page.html': page('C', '<h1>C</h1>'), // in no pattern of package.json → source: a link leads to it
  'elsewhere/index.html': '<!doctype html><title>Elsewhere</title>',
  'hifi/own.css': `@import "./more.css"; @keyframes a{from{opacity:0}}
    .own{background:url(img/css.png)} .svg{background:url("data:image/svg+xml,<path fill='url(%23b)'/>")}
    .scroll{animation:a linear both;animation-timeline:scroll()} .view{animation:a linear both;animation-timeline:view()}`,
  'hifi/more.css': '/* url(img/a-comment.png) */ .more{color:red}',
  'hifi/js/main.ts': `import { hello } from './part.js';\nimport data from './data.json';\nconst words: string = hello(data.name);\nglobalThis.said = words;`,
  'hifi/js/part.js': `export const hello = (name) => 'Hello ' + name + 'img/from-a-part.png'.slice(0, 0);`,
  'hifi/js/data.json': '{"name": "you"}',
  'hifi/img/unused.png': 'x',
  ...Object.fromEntries(['one two', 'x2', 'style', 'swapped', 'css', 'from-a-part'].map((n) => [`hifi/img/${n}.png`, n])),
};
/** @type {string} */
let good;
/** @type {{ code: number, said: string }} */
let built;
const read = (/** @type {string} */ path) => readFileSync(join(good, 'dist', path), 'utf8');
before(async () => {
  good = lab('good', FILES);
  built = await build(good);
});
after(() => rmSync(work, { recursive: true, force: true }));

test('dist/ has the pages at their own paths, with what they load and nothing else', () => {
  assert.equal(built.code, 0, built.said);
  const files = filesOf(good);
  for (const p of ['index.html', '_headers', 'lab-index.js', 'hifi/screen-a.html', 'elsewhere/page.html']) assert.ok(files.includes(p), p);
  assert.deepEqual(
    files.filter((f) => f.startsWith('hifi') && f.includes('.png')),
    ['css', 'from-a-part', 'one two', 'style', 'swapped', 'x2'].map((n) => join('hifi', 'img', `${n}.png`)),
  );
  assert.ok(files.every((f) => !/\.(?:css|js)$/.test(f) || f === 'lab-index.js' || /\.[\da-f]{8}\.(?:css|js)$/.test(f)));
  assert.ok(!files.some((f) => f.endsWith('.ts') || f.startsWith(join('components', 'wf'))));
});

test('a page keeps its addresses, but for the names of its stylesheets and scripts; comments stay home', () => {
  const html = read('hifi/screen-a.html');
  for (const kept of [
    'href="screen-b.html?state=2#end"',
    'href="./"',
    'src="img/one%20two.png"',
    'stroke-width="4"',
    'data-json="{&quot;a&quot;: &quot;it&#39;s&quot;}"',
  ])
    assert.ok(html.includes(kept), kept);
  assert.doesNotMatch(html, /<!--|\0/);
  for (const [, url] of html.matchAll(/(?:href|src)="([^"#?]+\.(?:css|js))"/g)) assert.ok(existsSync(join(good, 'dist', 'hifi', url)), url);
});

test('a stylesheet comes with its imports and the classes of the designs; a scroll timeline stays out of the shorthand', () => {
  const css = (/** @type {string} */ html, /** @type {RegExp} */ which) => read(join('hifi', /** @type {string[]} */ (which.exec(html))[1]));
  const html = read('hifi/screen-a.html');
  assert.match(css(html, /href="(\.\.\/styles\.[^"]+)"/), /margin-top:37px/);
  const own = css(html, /href="(own\.[^"]+)"/);
  assert.match(own, /\.more\{color:red\}/);
  assert.match(own, /animation-timeline:\s*scroll\(/);
  assert.match(own, /animation-timeline:\s*view\(/);
  assert.doesNotMatch(own, /animation:[^;}]*(?:scroll|view)\(/);
});

test('a module becomes one classic script with what it imports, TypeScript and JSON too: it runs from a folder', () => {
  const [tag, src] = /** @type {string[]} */ (/<script[^>]*src="(js\/main\.[^"]+)"[^>]*>/.exec(read('hifi/screen-a.html')));
  assert.match(tag, /defer/);
  assert.doesNotMatch(tag, /module/);
  const page = vm.createContext({});
  vm.runInContext(read(join('hifi', src)), page);
  assert.equal(page.said, 'Hello you');
});

test('valid pages the lab did not expect: capitals, entities, spaces, addresses from the top, files named in every way', async () => {
  const pictures = ['set1', 'set2', "it's", 'p(1)', 'c d', 'after', 'top', 'žuvis', 'inline', 'json', 'absolute'];
  const root = lab('odd', {
    'hifi/screen-a.html': page(
      'A & B',
      `<textarea>x <b>bold</b> y</textarea>a<BR>b<img src=" img/it&#39;s.png " alt=""><img src="/hifi/img/top.png?a=1&amp;b=2" alt=""><a href="/hifi/screen-b.html#x">b</a><a href="/hifi/">all</a>
      <style>/* url(img/old.png) */ .a{background:url(/hifi/img/absolute.png)}</style><script type="module">document.title = "img/inline.png";</script>
      <script>const a = ['img/žuvis.png?v=1']</script>`,
      '<link rel="stylesheet" href="own.css"><script type="module" src="m.js"></script>',
    ),
    'hifi/screen-b.html': page('B', ''),
    'hifi/index.html': '<!doctype html><title>All</title><body data-section="hifi"><figure class="lab-screen"><iframe src="../hifi/"></iframe></figure></body>',
    'hifi/own.css': `@import "./more.css"; .x::before{content:"/*"} .set{background:image-set("img/set1.png" 1x, "img/set2.png" type("image/png") 2x)}
      .p{background:url("img/p(1).png")} .c{background:url(img/c\\ d.png)} .after::after{content:"*/";background:url(img/after.png)}`,
    'hifi/more.css': '.more{color:red}',
    'hifi/m.js': `import d from './d.json'; globalThis.d = d;`,
    'hifi/d.json': '{"picture": "img/json.png"}',
    ...Object.fromEntries(pictures.map((n) => [`hifi/img/${n}.png`, n])),
  });
  const { code, said } = await build(root);
  assert.equal(code, 0, said);
  assert.deepEqual(
    filesOf(root)
      .filter((f) => f.endsWith('.png'))
      .map((f) => f.normalize()),
    pictures.map((n) => join('hifi', 'img', `${n}.png`)).sort(),
  );
  const html = readFileSync(join(root, 'dist/hifi/screen-a.html'), 'utf8');
  for (const kept of [
    '<textarea>x <b>bold</b> y</textarea>',
    'a<BR>b',
    'src="img/top.png?a=1&amp;b=2"',
    'href="screen-b.html#x"',
    'href="./"',
    'url(img/absolute.png)',
  ])
    assert.ok(html.includes(kept), `${kept}\n${html.slice(0, 1500)}`);
});

test('every problem stops the build, with the page and the address', async () => {
  const { code, said } = await build(
    lab('bad', {
      'hifi/screen-a.html': page('A', '<a href="gone.html">x</a><a href="Screen-b.html">case</a><img src="../../secret.png" alt=""><p>{{ this.x }}</p>'),
      'hifi/screen-b.html': page('B', '<include src="components/nothing.html">{}</include>'),
      'hifi/screen-c.html': page('C', '<i data-lucide="no-such-icon"></i>'),
      'hifi/screen-d.html': page('D', '', '<link rel="stylesheet" href="own.css"><script type="module" src="own.js"></script>'),
      'hifi/screen-e.html': page('E', '<style>.a { @apply flex; }</style><script type="module">import "./own.js"</script>'),
      'hifi/own.css': '.a{background:url(gone.png)}',
      'hifi/own.js': 'import "./gone.js";',
      'hifi/screen-f.html': page('F', '<include src="_lab/x.html">{"t": "a <b>x</b>"}</include>'),
      'hifi/screen-g.html': page(
        'G',
        '<style>@import "own.css";</style>',
        '<link rel="stylesheet" href="unclosed.css"><link rel="stylesheet" href="import.css"><script type="module" src="cdn.js"></script>',
      ),
      'hifi/unclosed.css': '.a{color:red',
      'hifi/import.css': '@import url(own.css); .b{background:image-set("no.png" 1x)}',
      'hifi/cdn.js': 'import x from "https://cdn.example/x.js"; x(new URL("a.png", import.meta.url));',
    }),
  );
  assert.equal(code, 1);
  for (const line of [
    'screen-a.html: gone.html leads nowhere',
    'screen-a.html: Screen-b.html leads nowhere',
    'screen-a.html: ../../secret.png leads nowhere: it is outside src/',
    'screen-a.html: template code left in the page',
    'screen-b.html: <include src="components/nothing.html">: no such file in src/',
    'screen-c.html: Unknown Lucide icon "no-such-icon"',
    'own.css: url(gone.png) leads nowhere',
    'own.js: Could not resolve "./gone.js" (src/hifi/own.js:1)',
    'screen-e.html: Tailwind',
    'screen-e.html: an inline module',
    'screen-f.html: <include src="_lab/x.html">: a <b> in its locals',
    'screen-g.html: @import "own.css" in a <style>',
    'unclosed.css:',
    'import.css: @import of own.css: write it as @import "./own.css"',
    'import.css: url(no.png) leads nowhere',
    'cdn.js: src/hifi/cdn.js imports https://cdn.example/x.js',
    'cdn.js: import.meta (src/hifi/cdn.js:1)',
  ])
    assert.ok(said.includes(`  hifi/${line}`), `${line}\n${said}`);
});

test('hundreds of pages, spread over the cores, are the same files each time and the same as one by one', async () => {
  const many = Object.fromEntries(
    Array.from({ length: 400 }, (_, i) => [`hifi/screen-n${i}.html`, page(`N${i}`, `<p class="mt-[${i}px]">${i}</p><img src="img/style.png" alt="">`)]),
  );
  const root = lab('many', { ...FILES, ...many });
  assert.match((await build(root)).said, /^dist\/: 4\d\d pages/m);
  cpSync(join(root, 'dist'), join(root, 'first'), { recursive: true });
  // one at a time: the same compiler, asked for one page after the other
  const file = join(root, 'scripts', 'lib', 'pages.mjs');
  writeFileSync(file, readFileSync(file, 'utf8').replace('const WORTH = 80', 'const WORTH = 1e9'));
  await build(root);
  const all = filesOf(root);
  assert.equal(all.length, readdirSync(join(root, 'first'), { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).length);
  for (const f of all) assert.ok(readFileSync(join(root, 'dist', f)).equals(readFileSync(join(root, 'first', f))), f);
});
