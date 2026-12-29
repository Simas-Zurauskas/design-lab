// scripts/links.mjs — `yarn links`: the link map, and the checks that fail it.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { analyze, print, toJson } from '../scripts/links.mjs';

const said = (section) => section.problems.map((p) => `${p.file}: ${p.what}`);

// a small src/ with two sections, a design part, lab chrome, and one of every case the map has to get right
const FILES = {
  'components/part.html': '<a href="screen-02.html">From a part</a>',
  '_lab/chrome.html': '<a href="index.html">‹ Gallery</a>',
  'wf/screen-01.html': `<!doctype html><html><head><title>01 · Home</title></head><body>
    <!-- <a href="screen-99.html">old</a> -->
    <a href='screen-02.html'>Next</a>
    <a href="../other/screen-01.html">Elsewhere</a>
    <a href="#">Later</a>
    <nav aria-label="Screen"><a href="screen-02.html" title="Back to list"><img src="x.svg"></a></nav>
    <nav><a href="screen-01.html">Home</a><span aria-current="page">Now</span></nav>
    <include src="components/part.html"></include>
    <button aria-pressed="false">Chip</button>
    <div role="radiogroup" aria-label="Size"><button role="radio" aria-checked="true">S</button></div>
    <button><i data-lucide="x"></i></button>
    <a href="screen-03.html" aria-label="Onward">→</a>
    <include src="_lab/chrome.html"></include>
  </body></html>`,
  'wf/screen-02.html': '<title>02 · Detail &amp; more</title><a href="screen-01.html" aria-label="Back"><i data-lucide="chevron-left"></i></a>',
  'wf/index.html': `
    <figure class="lab-screen"><figcaption><a href="screen-01.html">01 · Home</a></figcaption><iframe src="screen-01.html" title="Home"></iframe></figure>
    <figure class="lab-screen"><figcaption><a href="screen-02.html">02 · Details</a></figcaption><iframe src="screen-02.html" title="Detail &amp; more"></iframe></figure>`,
  'other/screen-01.html': '<title>01 · Other</title>',
  'other/round-01.html': `
    <figure class="lab-screen"><figcaption><a href="screen-01.html">01 · Else</a></figcaption><iframe src="screen-01.html" title="Other"></iframe></figure>`,
};
let src;
let wf;
before(() => {
  src = mkdtempSync(join(tmpdir(), 'links-'));
  for (const [path, html] of Object.entries(FILES)) {
    mkdirSync(join(src, dirname(path)), { recursive: true });
    writeFileSync(join(src, path), html);
  }
  wf = analyze(src).find((s) => s.name === 'wf');
});
after(() => rmSync(src, { recursive: true, force: true }));

const linkTo = (label) => wf.screens[0].links.find((l) => l.label === `"${label}"`);

test('only sections with screens are listed; lab and part folders are not sections', () => {
  assert.deepEqual(
    analyze(src).map((s) => s.name),
    ['other', 'wf'],
  );
});

test('links are read the way the build reads them', () => {
  assert.equal(linkTo('Next').to, 'screen'); // single-quoted
  assert.equal(linkTo('Next').target.title, '02 · Detail & more'); // entities decoded
  assert.equal(linkTo('From a part').to, 'screen'); // from an <include>d design part
  assert.equal(linkTo('Later').to, 'placeholder');
  assert.deepEqual([linkTo('Home').to, linkTo('Home').nav], ['self', true]); // the nav marks the current tab: a tab bar
  assert.equal(linkTo('Back to list').nav, false); // a nav bar is not
  assert.deepEqual([linkTo('Elsewhere').to, linkTo('Elsewhere').target], ['page', join('other', 'screen-01.html')]); // exists: not missing
  assert.equal(linkTo('old'), undefined); // inside a comment
  assert.equal(linkTo('‹ Gallery'), undefined); // lab chrome is not design
});

test('controls are classified by their markup', () => {
  const kinds = wf.screens[0].controls.map((c) => c.kind);
  assert.deepEqual(kinds, ['toggle', 'choice', 'inert']);
  assert.deepEqual(wf.screens[0].groups, ['Size']);
});

test('a missing target, an unnamed control and a canvas name out of step with <title> each fail', () => {
  assert.deepEqual(said(wf), [
    'wf/screen-01.html: "Onward" links to screen-03.html — no such page',
    'wf/screen-01.html: [icon x] has no accessible name — add aria-label',
    'wf/index.html: caption "02 · Details" ≠ <title> "02 · Detail & more" (screen-02.html)',
  ]);
});

test('round pages are checked like the index canvas', () => {
  const other = analyze(src).find((s) => s.name === 'other');
  assert.deepEqual(said(other), ['other/round-01.html: caption "01 · Else" ≠ <title> "01 · Other" (screen-01.html)']);
});

test('screens every other screen reaches are not orphans', () => {
  assert.deepEqual(wf.orphans, []);
});

// components that take their href and label as locals — <include src="…">{"href": …}</include> — are checked on what
// the build renders from them (scripts/lib/include.mjs), never on their raw {{ template }}
const LOCALS = {
  'components/hifi/slab.html': `<if condition="typeof href !== 'undefined' && href"><a href="{{ typeof href !== 'undefined' ? href : '' }}" class="slab">{{ label }}</a></if>
    <else><button type="button">{{ typeof label !== 'undefined' ? label : '' }}</button></else>`,
  'components/hifi/icon-button.html': `<a href="{{ this.href || '#' }}" aria-label="{{ label }}" class="h-9 w-9"><i data-lucide="x"></i></a>`,
  'components/hifi/maybe.html': `<if condition="show"><a href="{{ typeof later !== 'undefined' ? later : 'screen-98.html' }}">Hidden</a><a href="screen-99.html">{{ label }}</a></if>`,
  'components/hifi/next.html': `<include src="components/hifi/slab.html">{"href": "{{ next }}", "label": "Onward"}</include>`,
  'components/hifi/broken.html': `<a href="{{ nope.nope }}">Broken</a>`,
  'hf/screen-01.html': `<title>01 · Start</title>
    <include src="components/hifi/slab.html">{"href": "screen-02.html", "label": "Log reps"}</include>
    <include src="components/hifi/slab.html">{"href": "screen-09.html", "label": "Ghost"}</include>
    <include src="components/hifi/icon-button.html">{"href": "screen-02.html", "label": "Close"}</include>
    <include src="components/hifi/maybe.html">{"show": false, "label": "Hidden too"}</include>
    <include src="components/hifi/next.html">{"next": "screen-02.html"}</include>
    <include src="components/hifi/slab.html">{"label": "Not yet"}</include>`,
  'hf/screen-02.html': `<title>02 · Log</title><include src="components/hifi/icon-button.html">{"href": "screen-01.html", "label": "Back"}</include>`,
  'broken/screen-01.html': `<title>01 · Broken</title><include src="components/hifi/broken.html">{"x": 1}</include>`,
};
let hf;
let localsSrc;
before(() => {
  localsSrc = mkdtempSync(join(tmpdir(), 'links-locals-'));
  for (const [path, html] of Object.entries(LOCALS)) {
    mkdirSync(join(localsSrc, dirname(path)), { recursive: true });
    writeFileSync(join(localsSrc, path), html);
  }
  hf = analyze(localsSrc).find((s) => s.name === 'hf');
});
after(() => rmSync(localsSrc, { recursive: true, force: true }));

const hfLink = (label) => hf.screens[0].links.find((l) => l.label === `"${label}"`);

test('an href and label passed as include locals resolve to an existing screen', () => {
  assert.deepEqual([hfLink('Log reps').to, hfLink('Log reps').target.title], ['screen', '02 · Log']);
  assert.ok(!hf.screens[0].links.some((l) => /\{\{/.test(`${l.href}${l.label}`)), 'no raw template left');
});

test('an href from locals to a page that does not exist fails with the usual message', () => {
  assert.deepEqual(said(hf), ['hf/screen-01.html: "Ghost" links to screen-09.html — no such page']);
});

test('an aria-label from a local names an icon-only link', () => {
  assert.deepEqual([hfLink('Close').to, hfLink('Close').named], ['screen', true]);
  assert.equal(hf.screens[1].links[0].label, '"Back"');
});

test('what a false <if> leaves out is not checked, and locals reach nested includes', () => {
  assert.equal(hfLink('Hidden'), undefined);
  assert.equal(hfLink('Hidden too'), undefined);
  assert.equal(hfLink('Onward').to, 'screen');
  assert.deepEqual(
    hf.screens[0].controls.map((c) => c.label),
    ['"Not yet"'],
  ); // no href local: the <else> button
});

test('a page the build cannot expand fails instead of crashing the map', () => {
  const broken = analyze(localsSrc).find((s) => s.name === 'broken');
  assert.equal(broken.problems.length, 1);
  assert.match(said(broken)[0], /^broken\/screen-01\.html: the build can't expand it — /);
});

/** the one section `s` of a lab made of these files: a string is the page's <body> */
const section = (t, files) => {
  const root = mkdtempSync(join(tmpdir(), 'links-case-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const [path, html] of Object.entries(files)) {
    mkdirSync(join(root, dirname(path)), { recursive: true });
    writeFileSync(join(root, path), html);
  }
  return analyze(root).find((s) => s.name === 's');
};
const figure = (src, caption, frame) =>
  `<figure class="lab-screen"><figcaption><a href="${src}">${caption}</a></figcaption><iframe src="${src}" title="${frame}"></iframe></figure>`;

for (const [title, frame] of [
  ['Camera · front', 'Camera · front'],
  ['05 · Settings', 'Settings'],
  ['R1 V01 · Home', 'Home'],
])
  test(`a frame named "${frame}" fits the screen "${title}"`, (t) => {
    const s = section(t, { 's/screen-a.html': `<title>${title}</title>`, 's/index.html': figure('screen-a.html', title, frame) });
    assert.deepEqual(said(s), []);
  });

test('a frame named neither way fails', (t) => {
  const s = section(t, { 's/screen-a.html': '<title>Camera · front</title>', 's/index.html': figure('screen-a.html', 'Camera · front', 'Camera') });
  assert.deepEqual(said(s), ['s/index.html: frame title "Camera" ≠ "front" (screen-a.html)']);
});

test('a frame may open its screen in a state after #', (t) => {
  const s = section(t, { 's/screen-a.html': '<title>A</title>', 's/index.html': figure('screen-a.html#step=2', 'A', 'A') });
  assert.deepEqual(said(s), []);
  assert.deepEqual(s.unframed, []);
});

test('a ?query leads to the same page', (t) => {
  const s = section(t, {
    's/screen-a.html': '<title>A</title><a href="screen-b.html?x=1">Go</a>',
    's/screen-b.html': '<title>B</title>',
    's/index.html': figure('screen-a.html', 'A', 'A') + figure('screen-b.html', 'B', 'B'),
  });
  assert.deepEqual(said(s), []);
});

test('alt and title name a link; a field is named by its label, wherever that is', (t) => {
  const s = section(t, {
    's/screen-a.html': `<title>A</title>
      <a href="#"><img alt="Home"></a> <a href="#" title="Later"></a> <button><span><img alt="Close"></span></button>
      <label for="mail">Email</label><input id="mail"> <label>Name <input></label> <input placeholder="Search"> <input type="submit"> <input type="hidden">
      <select aria-label="Size"></select>`,
  });
  assert.deepEqual(said(s), []);
});

test('a field, a role="button" and a switch without a name each fail', (t) => {
  const s = section(t, {
    's/screen-a.html':
      '<title>A</title><input><select><option>One</option></select><div role="button"></div><span role="switch" aria-checked="true"></span><a href="#"><img alt=""></a>',
  });
  assert.deepEqual(
    said(s).map((p) => p.match(/\[<(\w+)>/)?.[1]),
    ['a', 'input', 'select', 'div', 'span'],
  );
});

test('a form that sends to a missing page fails', (t) => {
  const s = section(t, {
    's/screen-a.html': '<title>A</title><form action="screen-b.html"></form><form action="screen-c.html"></form><form action="#"></form>',
    's/screen-b.html': '<title>B</title>',
  });
  assert.deepEqual(said(s), ['s/screen-a.html: a form sends to screen-c.html — no such page']);
});

test('letter case counts, also where the disk does not mind', (t) => {
  const s = section(t, { 's/screen-a.html': '<title>A</title><a href="Screen-b.html">B</a>', 's/screen-b.html': '<title>B</title>' });
  assert.match(said(s).join(), /^s\/screen-a\.html: "B" links to Screen-b\.html, but the file is screen-b\.html/);
});

test('an address from the top of the site is read as the build reads it', (t) => {
  const s = section(t, {
    's/screen-a.html': '<title>A</title><a href="/s/screen-b.html">B</a><a href="/s/screen-c.html">C</a>',
    's/screen-b.html': '<title>B</title>',
  });
  assert.deepEqual(said(s), ['s/screen-a.html: "C" links to screen-c.html — no such page']);
});

test('a screen in a subfolder fails: it is never built', (t) => {
  const s = section(t, { 's/index.html': '', 's/flow/screen-a.html': '<title>A</title>' });
  assert.deepEqual(said(s), ['s/flow/screen-a.html: a screen in a subfolder is never built — move it to s/']);
});

test('screens on no canvas are listed, not failed', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'links-case-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, 'hifi'));
  for (const n of ['a', 'b']) writeFileSync(join(root, 'hifi', `screen-${n}.html`), `<title>${n}</title>`);
  writeFileSync(join(root, 'hifi', 'index.html'), figure('screen-a.html', 'a', 'a'));
  const [hifi] = analyze(root);
  assert.deepEqual(
    hifi.unframed.map((s) => s.title),
    ['b'],
  );
  assert.deepEqual(said(hifi), []);
});

test('boards are checked like screens, parts and locals included, in a section without screens too', (t) => {
  const s = section(t, {
    'components/icon.html': `<a href="{{ this.href || '#' }}" aria-label="{{ this.label || '' }}"></a>`,
    's/index.html': '<div class="lab-board"><include src="components/icon.html">{"href": "../s/round-x.html"}</include></div>',
  });
  assert.deepEqual(said(s), [
    's/index.html: [<a> with no label] links to round-x.html — no such page',
    's/index.html: [<a> with no label] has no accessible name — add aria-label',
  ]);
});

test('the JSON map names link targets by path', () => {
  const [, json] = JSON.parse(JSON.stringify(toJson(analyze(src))));
  assert.equal(json.screens[0].file, 'wf/screen-01.html');
  assert.equal(json.screens[0].links.find((l) => l.label === '"Next"').target, 'wf/screen-02.html');
  assert.deepEqual(json.pages[0].frames[0].src, 'screen-01.html');
});

test('a frame may show a screen of another section, under any name; that screen is then on a canvas', (t) => {
  const s = section(t, {
    'other/screen-a.html': '<title>A</title>',
    's/index.html': figure('../other/screen-a.html', 'Today', 'Today') + figure('../other/screen-b.html', 'B', 'B'),
  });
  assert.deepEqual(said(s), [
    's/index.html: "B" links to ../other/screen-b.html — no such page',
    's/index.html: a frame shows ../other/screen-b.html — no such screen',
  ]);
});

test('a state in a note that names a screen links to it: one that does not exist fails', (t) => {
  const note =
    '<div><each loop="s in (this.states || [])"><if condition="s[2]"><a href="{{ s[2] }}">{{ s[0] }}</a></if><else><b>{{ s[0] }}</b></else></each></div>';
  const s = section(t, {
    '_lab/kit/note.html': note,
    's/screen-a.html': '<title>A</title>',
    's/index.html': `${figure('screen-a.html', 'A', 'A')}<include src="_lab/kit/note.html">{"states": [["Full", "", "screen-a.html"], ["Empty", "", "screen-b.html"], ["Later", "", ""]]}</include>`,
  });
  assert.deepEqual(said(s), ['s/index.html: "Empty" links to screen-b.html — no such page']);
});

test('a button that opens an overlay changes the UI; one whose overlay is not there, or cannot open that way, fails', (t) => {
  const s = section(t, {
    's/screen-a.html': `<title>A</title><button popovertarget="menu">Menu</button><div id="menu" popover>Items</div>
      <button commandfor="sure" command="show-modal">Remove</button><dialog id="sure"><button commandfor="sure" command="close">Cancel</button></dialog>
      <button commandfor="menu" command="toggle-popover">Menu too</button><button commandfor="menu" command="--spin">For a script</button>`,
    's/screen-b.html': `<title>B</title><p id="text">Text</p><dialog id="sure"></dialog>
      <button popovertarget="gone">1</button><button popovertarget="text">2</button><button commandfor="gone" command="show-modal">3</button>
      <button commandfor="text" command="show-modal">4</button><button commandfor="sure">5</button><a href="#" popovertarget="sure">6</a>`,
  });
  assert.deepEqual(said(s), [
    's/screen-b.html: popovertarget="gone" opens nothing: no element on this page has that id',
    's/screen-b.html: popovertarget="text" opens nothing: <p id="text"> has no popover attribute',
    's/screen-b.html: commandfor="gone" opens nothing: no element on this page has that id',
    's/screen-b.html: commandfor="text" opens nothing: command="show-modal" is for a <dialog>, not for <p>',
    's/screen-b.html: commandfor="sure" needs command="show-modal" or "close" (a <dialog>), or "toggle-popover"',
    's/screen-b.html: popovertarget="sure" works on a <button> only, not on <a>',
  ]);
  assert.deepEqual([...new Set(s.screens[0].controls.map((c) => c.kind))], ['overlay']);
  const lines = [];
  print([s], (line) => lines.push(line));
  assert.ok(lines.includes('  ◦ changes the UI: 2 overlays (menu, sure)'), lines.join('\n'));
});

test('a page with a script of its own is listed, and its plain buttons are left to it', (t) => {
  const s = section(t, {
    's/screen-a.html': '<title>A</title><button>Send</button><script data-lab-script>go()</script>',
    's/screen-b.html': '<title>B</title><button>Send</button>',
  });
  const lines = [];
  print([s], (line) => lines.push(line));
  const map = lines.join('\n');
  assert.match(map, /A\n {2}· left to its script: "Send"\nB\n {2}· does nothing: "Send"/);
  assert.match(map, /With a script of their own:\n {4}A \(screen-a\.html\)(\n\n|$)/);
  assert.deepEqual(
    toJson([s])[0].screens.map((p) => p.scripted),
    [true, false],
  );
});

test('a theme mode that no stylesheet names fails; theme.css and a variant’s own stylesheet can name them', (t) => {
  const page = (mode) => `<main>${figure('screen-a.html', 'A', 'A').replace('<figure', `<figure data-lab-mode="${mode}"`)}</main>`;
  const files = { 's/screen-a.html': '<title>A</title>', 'theme.css': '/* :root { --theme-modes: light dusk; } */' };
  const problems = (more) => section(t, { ...files, ...more }).problems.map((p) => p.what);
  assert.deepEqual(problems({ 's/index.html': page('dark') }), ['data-lab-mode="dark" is no theme mode — theme.css names none (--theme-modes)']);
  const named = { 'theme.css': ':root { --theme-modes: light dark; }', 's/r1-v01.css': '.r1-v01 { --theme-modes: day night }' };
  assert.deepEqual(problems({ ...named, 's/index.html': page('dark') }), []);
  assert.deepEqual(problems({ ...named, 's/index.html': page('night') }), []);
  assert.match(problems({ ...named, 's/index.html': page('dusk') })[0], /^data-lab-mode="dusk" is no theme mode — there is .*light, dark/);
});

test('a device that does not exist fails, on a screen and on a figure, and so does a free one without its size', (t) => {
  const s = section(t, {
    's/screen-a.html': '<html data-lab-device="dekstop"><title>A</title></html>',
    's/screen-b.html': '<html data-lab-device="free"><title>B</title></html>',
    's/screen-c.html': '<html data-lab-device="free" style="--lab-device-w: 1200px; --lab-device-h: 630px"><title>C</title></html>',
    's/index.html':
      figure('screen-a.html', 'A', 'A').replace('<figure', '<figure data-lab-device="phone"') +
      figure('screen-b.html', 'B', 'B').replace('<figure', '<figure data-lab-device="ipad"'),
  });
  const problems = said(s);
  assert.equal(problems.length, 3, problems.join(' | '));
  assert.match(problems[0], /^s\/screen-a\.html: data-lab-device="dekstop" is no device — there is phone, .*desktop/);
  assert.match(problems[1], /^s\/screen-b\.html: data-lab-device="free" needs its size/);
  assert.match(problems[2], /^s\/index\.html: data-lab-device="ipad" is no device/);
});
