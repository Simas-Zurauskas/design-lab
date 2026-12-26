// scripts/release-state.mjs on real builds — a small library (a shared button, its CSS file, an image, scripts, a theme
// value) built by `yarn build` three times: as it is, once more from nothing, and with one edit of each kind. What must
// mark a screen marks exactly the screens it reaches.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { crc32, deflateSync } from 'node:zlib';
import { emptyLab } from '../scripts/lib/fixture.mjs';
import { reader, reasons } from '../scripts/release-state.mjs';

const work = join(dirname(fileURLToPath(import.meta.url)), '..', '.dev', 'library');
const SLUGS = ['cart', 'pay', 'card', 'photo', 'inline', 'file', 'import', 'tone', 'plain'];
/** a picture of one pixel */
function png(/** @type {number[]} */ rgba) {
  const chunk = (/** @type {string} */ type, /** @type {Buffer} */ data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const header = Buffer.from([0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0]); // 1 × 1, 8 bits, RGBA
  return Buffer.concat([
    Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(Buffer.from([0, ...rgba]))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
const page = (/** @type {string} */ slug, /** @type {string} */ body) =>
  `<!doctype html>\n<html lang="en">\n<head>\n  <meta charset="utf-8">\n  <title>${slug}</title>\n  <link rel="stylesheet" href="../styles.css">\n</head>\n<body data-page="${slug}">\n  <!-- ${slug} -->\n  ${body}\n  <include src="_lab/screen/chrome.html"></include>\n</body>\n</html>\n`;
const button = '<include src="components/hifi/button.html">{}</include>';
/** @type {Record<string, string | Buffer>} */
const LIBRARY = {
  'components/hifi/button.html': `<!-- the button: its label -->\n<a href="#" class="tl-btn flex h-12 items-center justify-center bg-primary text-on-primary">{{ this.label || 'Continue' }}</a>\n`,
  'components/hifi/css/app.css': '.tl-btn { letter-spacing: 0; }\n.tl-card { padding: 12px; }\n',
  'hifi/index.html': `<!doctype html><html lang="en"><head><title>Library</title><link rel="stylesheet" href="../styles.css"></head><body data-section="hifi" class="lab-page">
    <div class="lab-shell"><include src="_lab/shell/sidebar.html"></include><main class="lab-main"><div data-canvas class="lab-canvas"><div data-canvas-world class="lab-canvas-world">
    ${SLUGS.map((s) => `<figure class="lab-screen" id="frame-${s}"><figcaption><a href="screen-${s}.html">${s}</a></figcaption><div class="phone-frame"><iframe src="screen-${s}.html" title="${s}" class="phone-screen" loading="lazy"></iframe></div></figure>`).join('\n')}
    </div><include src="_lab/canvas/canvas.html"></include></div></main></div></body></html>`,
  'hifi/screen-cart.html': page('cart', `<h1 class="text-ink">Cart <i data-lucide="house" class="h-5 w-5"></i></h1>${button}`),
  'hifi/screen-pay.html': page(
    'pay',
    `<h1 class="">Pay</h1><form method="get" class="p-4  flex"><input type="text" disabled="disabled" aria-label="Name">${button}</form>`,
  ),
  'hifi/screen-card.html': page('card', '<div class="tl-card">A card</div>'),
  'hifi/screen-photo.html': page('photo', '<img src="img/photo.png" alt="A photo" class="h-10 w-10">'),
  'hifi/screen-inline.html': page('inline', '<p>Inline</p><script>document.documentElement.dataset.step = "one";</script>'),
  'hifi/screen-file.html': page('file', '<p>File</p><script src="js/tabs.js"></script>'),
  'hifi/screen-import.html': page('import', '<p>Import</p><script type="module" src="js/menu.js"></script>'),
  'hifi/screen-tone.html': page('tone', '<p class="text-positive">Paid</p>'),
  'hifi/screen-plain.html': page('plain', '<p class="text-ink">Plain</p>'),
  'hifi/img/photo.png': png([0, 0, 0, 255]),
  'hifi/js/tabs.js': 'document.documentElement.dataset.tabs = "one";\n',
  'hifi/js/menu.js': 'import { label } from "./util.js";\ndocument.documentElement.dataset.menu = label;\n',
  'hifi/js/util.js': 'export const label = "one";\n',
};
/** one edit of each kind: [file, what to replace, with what] */
const EDITS = /** @type {[string, string | null, string | Buffer][]} */ ([
  [
    'components/hifi/button.html',
    `justify-center bg-primary text-on-primary">{{ this.label || 'Continue' }}`,
    `justify-center bg-primary text-on-primary uppercase">{{ this.label || 'Reserve' }}`,
  ],
  ['components/hifi/css/app.css', 'padding: 12px', 'padding: 16px'],
  [
    'styles.css',
    null,
    '\n.tl-nobody { color: red; }\n[data-page="nowhere"] .tl-btn { color: red; }\n@media (width > 9000px) { .tl-nothing { display: none; } }\n',
  ],
  ['hifi/img/photo.png', null, png([255, 0, 0, 255])],
  ['hifi/screen-inline.html', 'dataset.step = "one"', 'dataset.step = "two"'],
  ['hifi/js/tabs.js', '"one"', '"two"'],
  ['hifi/js/util.js', '"one"', '"two"'],
  ['theme.css', '--color-positive: #2e7d4f', '--color-positive: #116633'],
]);

function library(/** @type {string} */ name, /** @type {(lab: string) => void} */ change = () => {}) {
  const lab = join(work, name);
  emptyLab(lab, ['src/index.html', 'src/hifi/*.html']);
  for (const [path, content] of Object.entries(LIBRARY)) {
    mkdirSync(dirname(join(lab, 'src', path)), { recursive: true });
    writeFileSync(join(lab, 'src', path), content);
  }
  const styles = join(lab, 'src', 'styles.css');
  const css = readFileSync(styles, 'utf8');
  const after = '@import "./design-system/system.css";';
  assert.ok(css.includes(after), 'styles.css imports the design system');
  writeFileSync(styles, css.replace(after, `${after}\n@import "./components/hifi/css/app.css";`));
  change(lab);
  return lab;
}
const edited = (/** @type {string} */ lab) => {
  for (const [path, from, to] of EDITS) {
    const file = join(lab, 'src', path);
    if (Buffer.isBuffer(to)) writeFileSync(file, to);
    else {
      const text = readFileSync(file, 'utf8');
      if (from !== null) assert.ok(text.includes(from), `${path} has what the edit replaces`);
      writeFileSync(file, from === null ? text + to : text.replace(from, to));
    }
  }
};
/** @type {Record<string, ReturnType<typeof reader>>} */
const built = {};
before(async () => {
  const labs = { base: library('base'), again: library('again'), edited: library('edited', edited) };
  await Promise.all(
    Object.entries(labs).map(async ([name, lab]) => {
      await promisify(execFile)(process.execPath, [join('scripts', 'build.mjs')], { cwd: lab }).catch((e) => {
        throw new Error(`the library "${name}" does not build:\n${e.stderr}`);
      });
      built[name] = reader(join(lab, 'dist'), join(lab, 'src'));
    }),
  );
});
after(() => rmSync(work, { recursive: true, force: true }));

const key = (/** @type {string} */ slug) => `hifi/screen-${slug}.html`;
const state = (/** @type {string} */ name, /** @type {string} */ slug) =>
  /** @type {import('../scripts/release-state.mjs').Screen} */ (built[name].screen(key(slug)) ?? assert.fail(`${name}: ${slug} was not built`));
/** which parts of each screen's fingerprint differ from the base build */
const marked = (/** @type {string} */ name) =>
  Object.fromEntries(
    SLUGS.map((slug) => {
      const [a, b] = [state('base', slug).fingerprint, state(name, slug).fingerprint];
      return /** @type {[string, string[]]} */ ([
        slug,
        Object.keys(a).filter((part) => a[/** @type {keyof typeof a} */ (part)] !== b[/** @type {keyof typeof b} */ (part)]),
      ]);
    }).filter(([, parts]) => parts.length),
  );

test('a build from nothing, of the same source, marks no screen', () => {
  assert.deepEqual(marked('again'), {});
});

test('each edit marks the screens it reaches, in the part it changed, and no other screen', () => {
  assert.deepEqual(marked('edited'), {
    cart: ['markup', 'styles'], // the button's words and class; the rule of the class it now has
    pay: ['markup', 'styles'],
    card: ['styles'], // the rule in components/hifi/css/
    photo: ['files'], // another picture under the same name
    inline: ['scripts'],
    file: ['scripts'],
    import: ['scripts'], // a file its script imports
    tone: ['styles'], // the theme value it reads
    // plain: nothing reaches it — not the new rules in styles.css, not the utility the button now uses
  });
});

test('and the reason for each is said in words', () => {
  const why = (/** @type {string} */ slug) => reasons(state('base', slug), built.base, state('edited', slug), built.edited);
  for (const slug of ['cart', 'pay'])
    assert.deepEqual(why(slug), ['Text “Continue” is now “Reserve”', 'Layout or styling changed', 'Shared part changed: button'], slug);
  assert.deepEqual(why('card'), ['Layout or styling changed. The words and links are the same']);
  assert.deepEqual(why('photo'), ['An image was replaced, added or removed']);
  for (const slug of ['inline', 'file', 'import']) assert.deepEqual(why(slug), ['A script changed: what the screen does may differ'], slug);
  assert.deepEqual(why('tone'), ['Theme values changed: color-positive from #2e7d4f to #116633']);
  assert.deepEqual(why('plain'), []);
});
