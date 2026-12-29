// scripts/lib/pieces.mjs — what the standard pages show without anybody typing it: the sidebar, parts, a feature's steps and facts.
import assert from 'node:assert/strict';
import { existsSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { parser } from 'posthtml-parser';
import { pieces } from '../scripts/lib/pieces.mjs';
import { elements, textOf } from '../scripts/links.mjs';
import { smallLab } from './support/small-lab.mjs';

const NAV = '<nav data-lab-nav></nav>';
const page = (html, path, lab) => {
  const nodes = parser(html);
  const { asked, problems } = lab.fill(nodes, path);
  const all = [...elements(nodes)].map((e) => e.node);
  const where = (test) => all.filter((n) => n.attrs && test(n.attrs, n));
  return { asked, problems, where, text: (test) => where(test).map((n) => textOf(n.content ?? []).trim()) };
};
const has = (name) => (a) => (a.class ?? '').split(' ').includes(name);

test('every section of this lab has one link in the sidebar, and every link opens its section', () => {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const links = page(NAV, 'index.html', pieces(root)).where((a) => a['data-side']);
  const made = existsSync(join(root, 'releases')) && readdirSync(join(root, 'releases')).some((d) => existsSync(join(root, 'releases', d, 'release.json')));
  const sections = readdirSync(join(root, 'src')).filter(
    (name) => !name.startsWith('_') && existsSync(join(root, 'src', name, 'index.html')) && (name !== 'review' || made),
  );
  assert.deepEqual(links.map((n) => `${n.attrs['data-side']} → ${n.attrs.href}`).sort(), sections.map((name) => `${name} → ../${name}/index.html`).sort());
});

test('the sidebar: standard pages in their order with counts, then features, launch pages and the rest; review once there is a release', (t) => {
  const root = smallLab(t, {
    'src/hifi/index.html': '',
    'src/hifi/screen-a.html': '',
    'src/explorations/index.html': '',
    'src/explorations/round-01.html': '',
    'src/explorations/round-02.html': '',
    'src/review/index.html': '',
    'src/feature-plain/index.html': '<h1>Plain</h1><!-- <p data-lab-waits> -->',
    'src/feature-export/index.html': '<h1>Export &amp; share</h1><ol data-lab-steps="Design" data-lab-waits></ol>',
    'src/emails/index.html': '<h1>Mail</h1>',
    'src/notes/index.html': '<h1>Notes</h1>',
    'src/loose/screen-a.html': '',
  });
  const lab = pieces(root);
  const nav = () => page(NAV, 'hifi/index.html', lab);
  const sides = () =>
    nav()
      .where((a) => a['data-side'])
      .map((n) => n.attrs['data-side']);
  assert.deepEqual(sides(), ['explorations', 'hifi', 'feature-export', 'feature-plain', 'emails', 'notes']);
  assert.deepEqual(nav().text(has('lab-nav-label')), ['In the works', 'Brand and launch', 'Other pages']);
  const [explorations, hifi, waiting, plain] = nav().where((a) => a['data-side']);
  assert.equal(explorations.attrs.title, '2 rounds');
  assert.equal(hifi.attrs.title, '1 screen');
  const dots = (n) => [...elements(n.content)].filter((e) => e.node.attrs?.class === 'lab-nav-waits').length;
  assert.deepEqual([dots(waiting), dots(plain)], [1, 0]);

  const { asked } = nav();
  const before = lab.told(asked);
  writeFileSync(join(root, 'src', 'hifi', 'screen-b.html'), '');
  assert.equal(lab.told(asked), before, 'read once, until told to forget');
  lab.forget();
  assert.notEqual(lab.told(asked), before);
});

test('the name of the project stands over the sidebar and first in the title; without one the page stays as it is', (t) => {
  const html = '<title lang="en">Kit — Design Lab</title><a class="lab-brand" data-lab-name>Design Lab</a>';
  const named = page(html, 'hifi/index.html', pieces(smallLab(t, { 'src/theme.css': '/* --project: "No" */ :root { --project: "Tern & \\"co\\""; }' })));
  assert.deepEqual(
    named.text((a, n) => 'data-lab-name' in a || n.tag === 'title'),
    ['Tern & "co" · Kit', 'Tern & "co" Design Lab'],
  );
  assert.ok(named.asked.has('project'));
  const plain = page(html, 'hifi/index.html', pieces(smallLab(t, { 'src/theme.css': '' })));
  assert.deepEqual(
    plain.text((a, n) => 'data-lab-name' in a || n.tag === 'title'),
    ['Kit — Design Lab', 'Design Lab'],
  );
});

test('a part: a card, its states, the screens that use it, its name in the app', (t) => {
  const root = smallLab(t, {
    'src/components/hifi/button.html': '<!-- button — a button.\n  mirrors: @app/ui Button -->\n<a id="b" href="#">Go</a>',
    'src/components/hifi/plain.html': '<!-- plain — nothing yet. -->\n<b>x</b>',
    'src/components/wf/row.html': '<!-- wf row — a row. -->\n<b>x</b>',
    'src/hifi/screen-a.html': '<title>Pay &amp; go</title><include src="components/hifi/button.html"></include>',
  });
  const section = (file, id) =>
    `<section id="${id}" data-lab-part="${file}"><header class="rd-head"><h2>Name ${id}</h2></header><p class="kt-rule">Rule.</p><figure class="kt-spec"><div class="kt-ground"><a id="b" href="#x">Go</a></div></figure><figure class="kt-spec"></figure></section>`;
  const html =
    '<ul class="kt-cards" data-lab-parts></ul>' +
    section('components/hifi/button.html', 'one') +
    section('components/hifi/plain.html', 'two') +
    section('components/wf/row.html', 'three') +
    section('components/hifi/gone.html', 'four');
  const { where, text, problems } = page(html, 'components/index.html', pieces(root));
  assert.deepEqual(text(has('rd-tag')), ['2 states', '2 states', '2 states']);
  assert.deepEqual(text((a, n) => n.tag === 'li' && 'class' in a === false).length, 3);
  const [one, two, three] = text(has('kt-line'));
  assert.match(one, /components\/hifi\/button\.html.*Used on 1 screen.*Pay (&amp;|&) go.*In the app: @app\/ui Button/s);
  assert.match(two, /Not used on a screen yet.*In the app: not yet/s);
  assert.doesNotMatch(three, /In the app/);
  assert.equal(where((a, n) => n.tag === 'section' && 'data-lab-themed' in a).length, 2);
  const [picture] = where(has('kt-pic'));
  assert.deepEqual([...elements(picture.content)].map((e) => [e.node.tag, e.node.attrs]).at(-1), ['span', {}]); // no link and no second id="b"
  assert.deepEqual(problems, ['data-lab-part="components/hifi/gone.html": no such file in src/']);
});

test('a feature: its step, and its screens and parts counted once, gray and themed', (t) => {
  const root = smallLab(t, {
    'src/wireframes/screen-home.html': '',
    'src/feature-x/index.html': '',
    'src/feature-x/screen-wf-home.html': '',
    'src/feature-x/screen-home.html': '',
    'src/feature-x/screen-wf-new.html': '',
    'src/feature-x/parts/wf-bar.html': '',
    'src/feature-x/parts/bar.html': '',
  });
  const feature = (steps) =>
    page(
      `<ol data-lab-steps="${steps}" data-lab-waits></ol><dl data-lab-facts></dl><i data-lab-state="drawn"></i><i data-lab-state="none"></i>`,
      'feature-x/index.html',
      pieces(root),
    );
  const { where, text } = feature('Design');
  assert.deepEqual(
    text((a, n) => n.tag === 'li'),
    ['Today Done', 'Wireframe Done', 'Design Waits for your look', 'Approved Next', 'In the app Later'],
  );
  assert.equal(where((a) => a['aria-current'] === 'step').length, 1);
  assert.deepEqual(
    text((a, n) => n.tag === 'dl'),
    ['Screens changed 1 New screens 1 States drawn 1 of 2 New parts 1'],
  );
  assert.match(feature('Desing').problems[0], /"Desing" is no step/);
});

test('a page of screens: how many, what is drawn, where it starts, the device; its rows, and the switch to them as a flow', (t) => {
  const files = {
    'src/hifi/round-shop.html': '',
    'src/hifi/screen-a.html': '<html lang="en">',
    'src/hifi/screen-b.html': '',
  };
  const frame = (slug, name, device = '') =>
    `<figure class="lab-screen"${device}><figcaption><a href="screen-${slug}.html">${name}</a></figcaption><iframe src="screen-${slug}.html"></iframe><div class="kt-note"><p>About it</p></div></figure>`;
  const row = (id, frames) =>
    `<section class="rd-dir" id="${id}"><header class="rd-head"><h2>Row ${id}</h2></header><div class="lab-row rd-row">${frames}</div></section>`;
  const html =
    '<dl data-lab-facts></dl>' +
    row('one', frame('a', 'Cart &amp; pay') + frame('b', 'Paid', ' data-lab-device="desktop"')) +
    row('two', frame('a', 'Cart') + '<i data-lab-state="drawn"></i>');
  const alone = page(html, 'hifi/round-shop.html', pieces(smallLab(t, files)));
  assert.deepEqual(
    alone.text((a, n) => n.tag === 'dt'),
    ['Screens', 'States drawn', 'Starts at', 'Devices'],
  );
  assert.deepEqual(
    alone.text((a, n) => n.tag === 'dd'),
    ['2', '1 of 1', 'Cart & pay', 'Phone, Desktop'],
  );
  assert.deepEqual(alone.text(has('rd-tag')), ['2 screens', '1 screen']);
  assert.equal(alone.where(has('lab-views')).length, 0, 'no flow page, no switch to it');

  const lab = pieces(smallLab(t, { ...files, 'src/hifi/round-shop-flow.html': '' }));
  const views = (nodes, path) => {
    const [found] = page(nodes, path, lab).where(has('lab-views'));
    return found?.content.map((a) => [a.attrs.href, a.attrs['aria-current']]);
  };
  const menu = '<div><nav data-lab-pages></nav></div>';
  assert.deepEqual(views(menu + html, 'hifi/round-shop.html'), [
    ['round-shop.html', 'page'],
    ['round-shop-flow.html', undefined],
  ]);
  assert.deepEqual(views(menu, 'hifi/round-shop-flow.html'), [
    ['round-shop.html', undefined],
    ['round-shop-flow.html', 'page'],
  ]);
  assert.equal(views(menu, 'hifi/round-shop.html'), undefined, 'nothing to switch while there is no screen');

  const groups = [...elements([lab.flow(parser(html))])].map((e) => e.node).filter((n) => has('lab-group')(n.attrs ?? {}));
  assert.deepEqual(
    groups.map((g) => [g.attrs.id, [...elements(g.content)].filter((e) => e.node.tag === 'figure').length]),
    [
      ['one', 2],
      ['two', 1],
    ],
  );
  assert.equal([...elements(groups)].filter((e) => has('kt-note')(e.node.attrs ?? {})).length, 0, 'a flow has no notes under its screens');
});

test('screens drawn for several devices: one switch, and every screen once more for Both, counted once', (t) => {
  const figure = (slug, attrs = '') =>
    `<figure class="lab-screen" id="frame-${slug}"${attrs}><figcaption><a href="screen-${slug}.html">${slug}</a></figcaption><iframe src="screen-${slug}.html"></iframe><div class="kt-note"></div></figure>`;
  const both = ' data-lab-device="phone" data-lab-devices="phone desktop"';
  const html = `<header class="lab-header"><div><h1>Shop</h1></div></header><dl data-lab-facts></dl><section class="rd-dir" id="one"><header class="rd-head"><h2>One</h2></header><div class="lab-row rd-row">${figure('a', both)}${figure('b', ' data-lab-device="desktop"')}</div></section>`;
  const lab = pieces(smallLab(t, { 'src/hifi/round-shop.html': '' }));
  const shown = page(html, 'hifi/round-shop.html', lab);
  const modes = (p) => p.where((a) => a['data-mode']).map((n) => n.attrs['data-mode']);
  assert.deepEqual(modes(shown), ['phone', 'desktop', 'both']);
  assert.deepEqual(shown.text(has('rd-tag')), ['2 screens']);
  const twins = shown.where((a) => a['data-lab-twin']);
  assert.equal(twins.length, 1, 'a screen for one device has none');
  assert.equal(twins[0].attrs['data-lab-twin'], 'desktop');
  assert.equal(twins[0].attrs.id, undefined, 'an id is there once');
  const inTwin = [...elements(twins[0].content)].map((e) => e.node);
  assert.equal(
    inTwin.some((n) => has('kt-note')(n.attrs ?? {})),
    false,
    'its note is there once',
  );
  assert.equal(inTwin.find((n) => n.tag === 'iframe')?.attrs?.loading, 'lazy', 'not loaded before it is shown');

  const one = page(html.replace(both, ''), 'hifi/round-shop.html', lab);
  assert.deepEqual([modes(one), one.where(has('lab-pair')).length], [[], 0], 'one device each: nothing to switch');
});

test('the Design System: the colours of theme.css under its comments, letters on what they are for, its faces and modes', (t) => {
  const css = `@theme static {
  /* brand — the main ones */
  --color-primary: #00f; /* The main action */
  --color-on-primary: #fff;
  /* text */
  --color-ink: #111;
  /* type */
  --font-display: Inter;
  --font-body: Lora;
}
:root { --theme-modes: light dark; }`;
  const { text, where } = page(
    '<dl data-lab-facts></dl><div data-lab-colors></div>',
    'design-system/index.html',
    pieces(smallLab(t, { 'src/theme.css': css, 'src/design-system/index.html': '' })),
  );
  assert.deepEqual(
    text((a, n) => n.tag === 'dd'),
    ['3', '2', '2'],
  );
  assert.deepEqual(text(has('kt-sub')), ['Brand', 'Text']);
  assert.deepEqual(
    where((a) => a['data-lab-color']).map((n) => textOf(n.content).replace(/\s+/g, ' ').trim()),
    ['primary The main action', 'Aa on-primary', 'ink'],
  );
  assert.deepEqual(
    where(has('kt-fill')).map((n) => n.attrs.style),
    ['background-color: var(--color-primary)', 'background-color: var(--color-primary); color: var(--color-on-primary)', 'background-color: var(--color-ink)'],
  );
});

test('Emails: a line of the inbox per mail on the page, on a phone and on a desktop; what to ask for is gone with the first', (t) => {
  const mail = (subject) =>
    `<title>${subject}</title><include src="_lab/kit/mail.html">{"sender": "Tern", "subject": "${subject}", "preview": "Hi", "time": "09:41"}</include>`;
  const lab = pieces(smallLab(t, { 'src/emails/index.html': '', 'src/emails/screen-a.html': mail('One'), 'src/emails/screen-b.html': mail('Two') }));
  const frame = (slug) =>
    `<figure class="lab-screen"><figcaption><a href="screen-${slug}.html">X</a></figcaption><iframe src="screen-${slug}.html" title="X"></iframe></figure>`;
  const html = (
    row,
  ) => `<body data-section="emails"><dl class="kt-facts" data-lab-facts></dl><p data-lab-empty>Ask</p><section class="lab-sheet-section rd-sec" id="inbox"><header class="rd-head"><h2>Inbox</h2></header><div data-lab-inbox></div></section>
    <section class="lab-sheet-section rd-sec rd-dir" id="all"><header class="rd-head"><h2>Every email</h2></header><div class="lab-row">${row}</div></section></body>`;
  const empty = page(html(''), 'emails/index.html', lab);
  assert.deepEqual([empty.text((a) => 'data-lab-empty' in a), empty.where((a) => 'data-lab-inbox' in a).length], [['Ask'], 0]);
  const filled = page(html(frame('a') + frame('b')), 'emails/index.html', lab);
  assert.equal(filled.where((a) => 'data-lab-empty' in a).length, 0);
  const lines = filled.where(has('kt-inbox'));
  assert.deepEqual(
    lines.map((n) => [n.attrs['data-on'], textOf(n.content).match(/One|Two/g)]),
    [
      ['phone', ['One', 'Two']],
      ['desktop', ['One', 'Two']],
    ],
  );
  assert.deepEqual(filled.text(has('rd-tag')), ['2 emails']);
});

test('Store listing: each text with its length; a picture at the size of the store, exported under its id', (t) => {
  const lab = pieces(smallLab(t, { 'src/store/index.html': '' }));
  const html = (picture) =>
    `<body data-section="store"><dl data-lab-store="Google Play"><div data-lab-text="name">Tern</div></dl><div class="kt-shots"><figure data-lab-picture="${picture}" id="first">x</figure></div></body>`;
  const filled = page(html('iphone'), 'store/index.html', lab);
  assert.deepEqual(filled.problems, []);
  const [box] = filled.where((a) => a['data-export']);
  assert.deepEqual([box.attrs['data-export'], box.attrs['data-export-as'], box.attrs.style], ['first', 'store@3', '--w: 440px; --h: 956px']);
  assert.match(textOf(filled.where((a) => a.id === 'first')[0].content), /1320 × 2868/);
  assert.match(textOf(filled.where((a) => 'data-lab-store' in a)[0].content), /4 of 30/);
  assert.match(page(html('watch'), 'store/index.html', lab).problems[0], /watch.*iphone, ipad/);
});
