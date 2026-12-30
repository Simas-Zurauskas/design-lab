# `_lab/` — the workbench (SYSTEM)

Everything in this folder is the **Design Lab itself** — the frame designs are shown in — never a design.
Designs live in `src/<section>/`, `src/components/` and `src/theme.css`. Change anything here only when
asked to change the workbench. Every file starts with a `LAB CHROME` header saying what it is.

## Conventions

- **One job per folder**; each keeps its CSS, JS and HTML include together.
- **Names**: lab classes are `lab-*`, lab attributes `data-lab-*` / `data-canvas*`, storage keys `lab:*`,
  window messages `{ lab: '<type>' }`. Designs never use any of them (except the arrangement classes a section page
  uses on purpose — see *Section page*).
- **Colors and the devices**: only in `core/tokens.css` (`--lab-*`; colors light + dark, `--lab-device-*` /
  `--lab-bezel-*` per device). No hex anywhere else in lab CSS (one exception: the white under a screen while it loads).
- **Scripts are classic** (no `import`) so the build works from `file://`; each is an IIFE. Shared helpers live
  once on the `Lab` global (`core/lab.js`: `var Lab`, typed from that file by `yarn typecheck`) — reuse them,
  don't re-write them. No runtime icon script: Lucide icons are inlined into the pages when they are compiled
  (`scripts/lib/icons.mjs`).
- **Checked**: `yarn typecheck` (a misspelled `Lab.*`
  member or message type fails), `yarn test` (`test/` — view maths, `Lab` core, the scripts, the compiler, the dev server).
- **Zero per-design wiring**: a screen has one lab line; a section page has three includes. Behavior comes
  from plain HTML (`<a href>`, `aria-pressed`, `role="radio"`, `popovertarget`, `commandfor`); a design's own script is the marked exception (below).

## Map

| Folder | What | Files | Loaded by |
| --- | --- | --- | --- |
| `core/` | Shared foundation | `tokens.css` lab colors (light/dark) + the devices · `lab.js` the `Lab` global: `hosted`, the message protocol (`post` / `on`), the canvas shortcut list (`canvasKey`), `toggle`, shared helpers · `keep.js` the state of the screens a page shows, across a reload | `lab.css` · first script of `shell/sidebar.html` and `screen/chrome.html`; `keep.js` before `gallery.js` and `viewer.js` |
| `shell/` | Frame of every section page | `sidebar.html` nav + light/dark switch (boots core + theme) · `controls.html` the header's controls — Find, and Groups, Mode, Hotspots, Motion, ↺ Reset all, each shown once the canvas has something for it · `sidebar.js` current section + switch · `pages.js` the section's other pages: a plain list of links, `<nav data-lab-pages>`, becomes the menu beside the title · `theme.js` applies light/dark · `shell.css` page, sidebar (one scrolling row on top under 768 px), header (controls wrap, or scroll under 768 px), `.lab-btn`, `.lab-seg` (buttons, or links as page tabs) | section pages (`sidebar.html` first in `<body>`, `controls.html` in the header); `theme.js` also in screens |
| `canvas/` | The pan/zoom field | `canvas.html` toolbar, shortcuts, empty state (a section's own `<p class="lab-canvas-empty">` before the include replaces it) + loads every section-page script · `view-math.js` clamp / zoom / fit / steps / view rect (pure) · `canvas.js` engine (input, culling) · `canvas.css` field, rows, groups, screens, boards · `gallery.js` ↺ reset and copy-link buttons in the name labels | section pages (`canvas.html`) |
| `sheet/` | The scrolling page (Explorations' rounds) | `sheet.html` loads `frame/frame.js`, `sheet.js` + `canvas/gallery.js` · `sheet.js` answers its screens' `canvas:hello`, turns their wheel / middle-drag into page scroll, opens the page where it should · `round.css` the one layout of every round page (`rd-*`): overview, a direction's head, board and screens, compare strips; nothing in it sticks to the top. The `mood-board-creator` skill holds the same file and writes only a page's sizes · `sheet.css` `.lab-sheet` (the scroller), `.lab-sheet-body`, `.lab-sheet-section`, `.lab-sheet-fit` (zooms a board + its row down in steps when the window is narrow), `.lab-sheet-title` (a section heading), `.lab-sheet-grid` (one screen compared across variants: five to a row at ~50 %) — screens, rows and boards are `canvas.css`'s | sheet pages (`sheet.html`) · `lab.css` |
| `frame/` | The device a screen stands in, one for the whole lab: sheet, canvas, full screen, review | `frame.css` the edge, the same on a phone and a desktop, a desktop's top bar, a screen's two devices beside each other · `frame.js` on a screen that scrolls, a mouse sign in a chip beside its name, and on a desktop a scrollbar that stays and can be dragged (a phone has the one of `screen/scroll-indicators.js`, while it scrolls); a clicked screen has the wheel until the pointer leaves · `rest.js` which screens of a page are live: *How many screens a page holds* below | `lab.css` · `sheet.html`, `canvas.html`, and `screen/chrome.html` on a screen opened on its own |
| `device/` | Phone, Desktop or Both | `device.js` turns every screen drawn for several devices to the one chosen, or shows its twins. The build writes the switch and the twins (`scripts/lib/pieces.mjs`) | `shell/controls.html` |
| `kit/` | The pieces of the standard pages that `round.css` does not have | `kit.css` facts, part cards, a part with its states, a screen's note, a table, an empty page (`kt-*`) · `note.html` the line and the states under a screen · `tokens.html` + `tokens.js` what the Design System reads off the running design: a token's value, a contrast · `logo.html`, `app-icon.html` a drawing on every ground and at every size · `mail.html` + `mail.css` the mail app around an email, as wide as the screen | every standard page but Explorations, and the pages for launch · `lab.css` |
| `blank/`, `sample.json` | A lab without a project | `sample.json` every file of the sample project, from `src/`: what `yarn new project` removes. A file added to the sample goes in it, one taken out goes from it (its stylesheet tells whether the sample is still there) · `blank/` the theme and the Design System it puts back, at their paths from `src/` | `scripts/new.mjs`; the theme also `scripts/lib/fixture.mjs` |
| `toc/` | Groups list | `toggle.html` header switch (Off / On) · `toc.js` builds the list: a canvas's groups (a name zooms to its group), or a sheet's sections with an `id` (a name scrolls to its section; the one in view is marked and in the address) · `toc.css` over the canvas, or a column beside the sheet | `shell/controls.html` (`toggle.html`), `canvas.html` and `sheet.html` (`toc.js`) |
| `mode/` | The design's theme modes | `mode.js` finds the modes, builds the header's Mode switch, tells each screen its mode and turns the Components boards and the pictures of a store listing; in the Design System document it repeats a `data-lab-each-mode` block per mode · `mode.css` registers `--theme-modes` | `shell/controls.html`; `screen/chrome.html`, on a screen opened on its own only · `lab.css` |
| `find/` | Find by name | `button.html` the header's button · `find.js` the box: this page's groups, screens and boards, then the screens of every other page from `lab-index.js` (`scripts/lib/find-index.mjs`) · `find.css` | `shell/controls.html` (`button.html`), `canvas.html` and `sheet.html` (`find.js`) |
| `flows/` | Line link → screen | `flows.js` draws the hovered link's line while hotspots show (`Lab.hotspots`) · `flows.css` | `canvas.html` (`flows.js`) |
| `hotspots/` | Outlines on what's clickable | `toggle.html` switch (+ `host.js`) · `host.js` hands the mode to screens (and to the page: `Lab.hotspots`) · `screen.js` sets it inside a screen · `hotspots.css` | `shell/controls.html` + full-screen bar (`toggle.html`), `screen/chrome.html` (`screen.js`) |
| `motion/` | What moves in the screens: slowed, held, replayed | `screen.js` in every screen: notices motion, loads the next two only when needed · `driver.js` drives the screen's animations · `host.js` builds the Motion button and its menu, the full-screen transport, and replays openings (`data-lab-replay`) · `motion.css` | `shell/controls.html` (`host.js`), `screen/chrome.html` (`screen.js`; `host.js` and `driver.js` as `lab-lazy` links) · `lab.css` |
| `screen/` | What every screen gets | `chrome.html` the one include · `viewer.js` full-screen device view + bar · `steps.js` its ← → and Escape, `?present`, the bar on a phone · `extent.js` tells its page how far the screen scrolls, and keeps the wheel after a click · `bridge.js` screen ↔ host · `interact.js` in-screen state · `script.js` runs a design's own scripts, `Lab.state` · `cite.js` Alt-click copies a reference for an agent (on boards too: section pages load it) · `drag-scroll.js` · `scroll-indicators.js` · `screen.css` | every screen (`chrome.html`); `script.js` only on one with a script (the build puts it there) |
| `review/` | Releases on the pages | `review.css` the status above a screen's name, the release line in a frozen screen's bar, the Review page · `review.html` loads `sheet/sheet.js` + `review.js` · `review.js` a reviewer's notes → one plain-text message | `lab.css` · `src/review/index.html` (`review.html`) |
| `assets/` | Asset boards | `assets.css`: grounds to judge a mark on, artboards of an exact size, platform guides over them that never reach a file | `lab.css` |
| `wireframe/` | The wireframe medium | `wireframe.css` `.wf-img` `.wf-line` | `lab.css` (used inside wireframe screens) |
| `lab.css` | CSS entry — imports the above in order | | `src/styles.css` |

Also system, outside this folder: the compiler (*Compiling* below), `scripts/smoke.mjs` (`yarn smoke`: the workbench driven in a browser on a small test lab,
`test/lab/`, that `scripts/lib/fixture.mjs` builds into `.dev/`; `scripts/lib/browser.mjs` is the one browser launcher
and static server), `scripts/links.mjs` (`yarn links` — checks each screen, canvas and board as the
build expands it (`scripts/lib/include.mjs`), locals and `{{ }}` / `<if>` resolved; `--json` for scripts), `scripts/check.mjs` (`yarn verify` — the design
rules of `AGENTS.md` plus the problems of `yarn links`; a new rule = a report there and a case in `test/check.test.mjs`),
`scripts/check-hook.mjs` (the same on the file an agent just edited; `.claude/settings.json` calls it), `scripts/uses.mjs`
(`yarn uses` — every part with the first sentence of its header comment; one part: its whole header and where it is included), `scripts/new.mjs` (`yarn new` — writes a screen, package,
round, variant or page for launch and wires it in, or clears the sample project; works everything out first, writes last; the words it leaves to fill in: `scripts/lib/filler.mjs`, which `yarn verify` points out), `scripts/lib/cli.mjs`
(`--help` and unknown options, the same for every command), `scripts/shot.mjs` (`yarn shot`
— pictures of pages; what it reports is measured in the page by `scripts/lib/inspect.mjs`; `--diff`, an earlier commit built beside `dist/` and compared
with it, is `scripts/lib/diff.mjs`), `scripts/export.mjs` (`yarn export` — files out of the lab, from elements marked `data-export`), `scripts/release.mjs` + `scripts/release-state.mjs` + `scripts/review.mjs` +
`scripts/lib/zip.mjs` (*Releases* below), `.github/CODEOWNERS` (who merges an answer),
`_headers` (response headers for hosts that read such a file: caching, no indexing, no framing by other sites; copied into `dist/` by `yarn build`),
`test/` (`yarn test`), `src/index.html` (redirect to the first section, Explorations), `package.json` (its `source` globs
are the build's entries: `src/*/index.html`, `src/*/round-*.html`, `src/*/screen-*.html`), the tool configs and
`.github/workflows/`.

## Compiling

`yarn build` and `yarn dev` share one compiler. It bundles nothing: a page keeps its own scripts and stylesheets.

| File in `scripts/` | What |
| --- | --- |
| `lib/compile.mjs` | One page, stylesheet or script: includes, icons, devices, Tailwind and Lightning CSS, every address checked (exists, letter case, inside `src/`). A `<script type="module">` and what it imports become one classic script (esbuild), so it runs from `file://` too; two such scripts on a page each have their own copy of a file both import |
| `lib/include.mjs` | `<include>` with its locals. A part included twice with the same locals is worked out once |
| `lib/refs.mjs` · `lib/icons.mjs` · `lib/screens.mjs` | The addresses in HTML and CSS · Lucide icons · what a page takes from its screens' files (devices) and what a screen with a script needs |
| `lib/pages.mjs` | Spreads the pages over the processor's cores, for `yarn build` |
| `build.mjs` | `dist/`: the folders of `src/`, with a content hash in the names of CSS and JS. Every problem is listed; one is enough to fail |
| `dev.mjs` · `lib/live.js` | The dev server compiles a page when a browser asks for it, so its start does not depend on the size of the lab, and keeps no page on disk; an edit in `scripts/` restarts it at the same port, one that breaks it waits for the next · what each open page does with the news of an edit |
| `lib/pictures.mjs` | The small pictures of screens a zoomed-out canvas asks `yarn dev` for, kept in `.dev/pictures/` |
| `lib/find-index.mjs` | `lab-index.js`, the list behind Find |

After an edit in dev: a page made of the edited file reloads (on a canvas, only that screen), a stylesheet is swapped in
place, and an error shows as a page that recovers with the next good save. Each news of an edit has a number, and a page that was
still loading when it came asks for it (`lib/live.js`). The server answers to this computer's own addresses only.

## Section page (`src/<section>/index.html`)

```html
<body data-section="wireframes" class="lab-page">
  <div class="lab-shell">
    <include src="_lab/shell/sidebar.html"></include>          <!-- FIRST: boots Lab + theme -->
    <main class="lab-main">
      <header class="lab-header">
        <div><h1>Title</h1></div>
        <include src="_lab/shell/controls.html"></include>       <!-- Find, Groups, Hotspots, ↺ Reset all -->
      </header>
      <div data-canvas class="lab-canvas" role="region" aria-label="… canvas">
        <div data-canvas-world class="lab-canvas-world"> …arrangement… </div>
        <include src="_lab/canvas/canvas.html"></include>        <!-- LAST: controls + scripts -->
      </div>
    </main>
  </div>
</body>
```

Only the flow of a page of screens is a canvas (below). A **sheet** page, every other one, is the same page with a scrolling document in place of the canvas —
no pan/zoom, no flow lines; its Groups list has the sections with an `id` and stands beside it; Hotspots, ↺ reset and links to a screen work the same:

```html
      <header class="lab-header">
        <div><h1>Explorations</h1><include src="explorations/parts/rounds.html"></include></div>  <!-- its pages -->
        <include src="_lab/shell/controls.html"></include>
      </header>
      <div data-lab-sheet class="lab-sheet">
        <div class="lab-sheet-body">
          <section class="lab-sheet-section" id="…"><div class="lab-sheet-fit"> …a .lab-board, a .lab-row of screens… </div></section>
        </div>
        <include src="_lab/sheet/sheet.html"></include>          <!-- LAST: scripts -->
      </div>
```

A section with several pages: one `<nav data-lab-pages aria-label="Rounds">` of plain `<a href>`s, a part every one of them
includes after its `<h1>`. `shell/pages.js` makes it the menu, in any section; a page writes no button, class or script for it.
The round page's own layout is a rule of `yarn verify` (`round`, in `scripts/check.mjs`). The column is one for all pages, in
`sheet/sheet.css`. Screens wrap in it: phones four to a line, a desktop alone on one, the two of a pair on one.

### Standard pages

Design System, Components, the wireframe Kit, the package pages of Wireframes and High fidelity (`round-<package>.html`) and every
feature page are sheets in the round page's layout plus `kit/`. The compiler fills their marks from
the files (`scripts/lib/pieces.mjs`), so nobody types a count: `<nav data-lab-nav>` the sidebar · `<ul class="kt-cards" data-lab-parts>` a
card per part · `<section data-lab-part="components/…html">` how many states, the file, the screens it is on, `mirrors:` as its name in the
app · `<ol class="rd-steps" data-lab-steps="Design" data-lab-waits>` a feature's steps · `<dl class="kt-facts" data-lab-facts>` the numbers of a
feature, a package or the design system · `<div data-lab-colors>` the colours of `theme.css`, by its comments · on a package page, beside
the menu, the switch **Screens | Flow**. `round-<package>-flow.html` holds only `<div data-canvas-world data-lab-flow>`: the compiler puts
the rows of the package's page there as groups, so nothing is written twice.

The pages for launch, Brand, Emails, Store listing and Website, are the same sheets, made when a product needs them (`yarn new brand`). What
they are, the texts and limits of each store, the sizes of its pictures and the files of an export are in `scripts/lib/launch.mjs`. Their marks:
`<div data-lab-inbox>` a line per mail, from the locals of `kit/mail.html` in its screen · `<dl data-lab-store="App Store">` the texts of a store
with their lengths · `<figure data-lab-picture="iphone" id="…">` a store picture, exported under its id · `<div data-lab-files>` the files `yarn export`
writes · `<p data-lab-empty>` what to ask for, gone once something is made. `yarn verify`: `store` (a text over its limit), `mail`.

`yarn dev` reloads an open page when a number on it changes elsewhere. `yarn verify` checks the layout and that every part is shown
(`layout`, `part`, `step`). A part drawn over a page stands in a box of a set height, and its card shows all of it; `--kt-zoom` on a
`.kt-ground` sets a card's scale by hand. The Kit is the example to copy from, and `src/feature-sample/` as long as the sample project is there.

Arrangement of a canvas (plain CSS flow, no coordinates): `.lab-row` (screens, or groups side by side) ·
`section.lab-group > h2.lab-group-title` (a journey; its title zooms to it) · `figure.lab-screen`
(figcaption name + `data-reset` button, `.phone-frame > iframe.phone-screen`) · `.lab-board` (fixed-width
non-screen content). Sizes are world units: 1 = one device px at 100%.

## Screen (`src/<section>/screen-*.html`)

A normal page the device's width (a phone's 390 px unless its `<html>` names another device); its last line in `<body>` is `<include src="_lab/screen/chrome.html"></include>`.
That gives: the full-screen device viewer + bar (‹ Gallery, ← →, ↺ Reset, Hotspots, Present), hotspot outlines,
interactions, the canvas bridge, drag-to-scroll, scroll indicators. Shown by the lab (a canvas frame, a sheet frame
or the full-screen viewer) the bar stays hidden and `Lab.hosted` is true. A page merely *framed* by someone else
(a Notion embed) is not hosted: it keeps its own bar, viewer and switches.

**Its device**: the project's, `:root { --devices: phone desktop; }` in `theme.css`, the main one first. A screen for one of them only says
`<html data-lab-device="desktop">`, one for a few of its own `data-lab-devices="tablet desktop"`; in Explorations a screen that says
nothing is a phone's. The sizes are in `core/tokens.css`. The build copies all this to the figures that show the screen, so a frame
has its size before the screen has loaded; a figure that names a device keeps its own. The copy finds the screen's file through
the page's `data-section`, so that must be the folder's name, and through the frame's `src`, as releases do: a loader that keeps
the address in `data-src` loses both, and no check reports it. The full-screen viewer takes what each screen says in its `canvas:hello`.

Of several devices a page shows one, chosen in the header for the whole lab (`lab:device`), and it is the same live screen at
another size. For **Both** the build has put a second figure of the screen beside it (`data-lab-twin`, no `id`, no note), hidden and
over http not loaded until then: the two stand in a `.lab-pair`, under one name, on a sheet and on the canvas. A script
that goes over the figures of a page skips the twins. A new device = a block in `core/tokens.css`. On a sheet the note
of the first figure runs under both: `device.js` sets `--lab-taller` on the pair, `kit/kit.css` uses it.

A zoomed frame is rounded to whole pixels, so at a wrong zoom a 390 px phone is told it is 389. The zooms in `sheet.css` are chosen
against that: keep their steps, and measure `innerWidth` after changing one.

**What loads only when used**: `chrome.html` holds the full-screen bar's Mode script in a `<template data-lab-alone>`, which
`viewer.js` brings to life; a screen in a frame never loads it. A control only the bar needs goes there too.

**How many screens a page holds** (`frame/rest.js`): a package at most 24 (`SCREENS_ON_A_PAGE`, `yarn verify`), because more is
no longer one thing to look at. The lab itself carries a hundred and more, a feature or a round can have them. A live screen is a page with scripts of its own, about
5 MB and a thousand elements, so only those near the view are live: one starts within a view's height of it, four at a time and
the nearest first, and one more than two heights away is emptied (`data-lab-resting`) and opens again where it was left. One somebody
has changed (its ↺ is lit), is in, or scrolls never is: a script's own state could not be put back. On a canvas under 25 % none starts;
`yarn dev` makes a small picture of each instead (`scripts/lib/pictures.mjs`, with the browser of `yarn shot`), first the one it had, then
the one after the last edit. Without pictures, in a built lab or without that browser, every screen in view is live. Measured with 117
screens: 200 to 300 MB instead of 870, 15 live screens instead of 117. So:

- a script that goes over the frames of a page can meet an empty one, and a frame that has not started has no `src` yet: ask `Lab.srcOf(frame)`;
- listen to a frame's `load` only while it has no `data-lab-resting`;
- hold no element of a screen's page once it is unloaded (`lab:rest` on the frame, just before), or it stays in memory.

A flow whose groups would be too small to read on one line breaks into lines, as wide as shows the whole largest in the window
(`arrange` in `canvas.js`, `lineWidth` in `view-math.js`).

On a canvas, a screen more than 400 px outside the view is culled: `canvas.js` marks its frame `data-lab-culled` and
`canvas.css` skips it (`content-visibility: hidden` on the iframe itself, so its page keeps the device size). It stays
loaded with its state, but until it's drawn it gets no animation frames and can't hit-test (`elementFromPoint` →
null). Lab code in screens must not count on either while culled.

A canvas moves only through `canvas.js`: `focus()` or `scrollIntoView()` in a screen leaves the view alone, and Tab goes
past the screens (`tabindex="-1"` on their frames): the zoom toolbar, the Groups list, then each group's title (a heading
with a button in it) and its screens' names, which it skips while they are too small to read. A keyboard user reaches a
screen's controls in full screen: Tab to its name, Enter. There a radio group is one Tab stop and the arrow keys choose
(`interact.js`), unless its radios carry a `tabindex` of their own.

**Where a section page opens** (canvas and sheet alike): coming back to it (a reload, Back, or from another page of its
section, as ‹ Gallery does) lands where it was left; opened with a `#link`, at what the link names (`Lab.linked`: an
element id, else the slug of a screen's file, else the title of a group or a board); otherwise a sheet at its top, a
canvas fitted — or, when all of it would fit only under 12%, where names are hidden, on its first group. A canvas is
left at a screen, not at a point: the view is stored with the nearest screen's file (else a group's title, else an
id) and the way from it, so an edit that moves the screen moves the view along. A `#link` counts only when the page is
opened or the hash changes: a reload or Back must not jump back to it. On `file://` there is no referrer, so
`core/lab.js` keeps the last page's address (`lab:last`).

**A reload keeps the screens in use** (`core/keep.js`): in dev an edit reloads the pages made of the edited file, a canvas with its frames.
The page that shows screens saves, per screen, the page it was clicked to, the controls that differ from how they opened
(toggles, choices, fields, `<details>`, open popovers and dialogs) and scroll positions, and puts them back after a reload; ↺ is lit again, and pressing it
forgets them. Only differences are saved, so an edit to how a screen opens shows. A control is found by its name and a scroller
by its tag and classes: one that an edit renamed is skipped. Not kept: passwords, chosen files, and state inside a design's own
script. On `file://` a page cannot read its frames, so nothing is kept.

**A design's own script** (`<script data-lab-script>`) runs once per open. In full screen the viewer replaces the page with a
frame of the same screen, and the lab line comes too late to stop a script above it. So the build
(`scripts/lib/screens.mjs`) holds each marked script in a `<template>` and puts `core/lab.js` and `screen/script.js` first
in that screen's `<head>`; `Lab.run` writes the script back in its place, except on a page the viewer will replace. `Lab.state`
is the one store that is separate per frame and cleared by ↺: it lives in `Lab.memory`, and ↺ puts the frame in anew
(`Lab.renew`), which works on `file://` as well.

**A screen with behavior of its own** comes first: a toggle its script has just flipped is not
flipped again (`interact.js`); `preventDefault()` on `pointerdown`, or `draggable="true"`, keeps a drag from scrolling
(`drag-scroll.js`); a scroller's snapping and smooth scrolling pause for a drag and come back as they were. What a script
changes lights ↺ only through a field, a toggle or `Lab.state.set`, and only once the user has touched the screen; ↺ works
unlit too.

**Motion** (`motion/`): `driver.js` works through the browser's own Animation objects, so a design needs no markup. It is
loaded into a screen the first time something is asked of it, and into every one that opens while the speed is not 1×.
The timeline of the transport holds what started together or while something of it still moved; an animation that starts after
that begins a new one. What pointing at something starts obeys the speed but is not on it. An animation the design holds
(`animation-play-state: paused`) stays held. Out of reach, and said so in the menu: animations that follow scrolling, and what a
script draws by itself (`requestAnimationFrame`). SMIL, videos and GIFs are out of reach too. On a phone-sized window there is no transport. `<body data-lab-replay>` on a section page: a screen
that comes to rest at least 60 % in view, at 25 % zoom or more, plays its opening again; one moved by a script is opened again
instead, and one with a lit ↺ is left alone.

**A script most screens never need** is a `<link rel="lab-lazy" data-lab-lazy="<name>" href="…">` in `screen/chrome.html`: the build
keeps the address right, the browser ignores the link, and `motion/screen.js` turns it into a `<script>`.

`?bare` in a screen's address is the screen alone: no bar, no device, no hotspots. Clicking to another screen keeps it.

## Releases (`releases/<id>/`)

`yarn release "<name>" --scope …` (`scripts/release.mjs`) refuses on uncommitted changes, builds the lab
into `.dev/release/`, keeps the scoped screens with every file they load, and tags the commit `release/<id>` last. The
last step of `yarn build` (`scripts/review.mjs`) reads the records back. `yarn dev` does not: it shows no statuses.

| File | What |
| --- | --- |
| `release.json` | The record: `name`, `date`, `tag`, `commit`, `scope`; `screens` (each: `path`, `title`, `page`, `group`, its `device` and `mode` if it names one, `fingerprint`, and for saying later what differs its `text`, `links`, `parts`, `tokens`; `outside` = its links that leave the release); `parts` (a hash per design part) and `tokens` (the theme's values) at that time; `code` (8 hex digits over all of that: what people quote); `archive` (the sha256 of `site.zip`); `checksum` (over the whole record). |
| `site.zip` | The frozen pages: `index.html` (name, date, code, the screens in flow order, what changed in each since the release that approved it — `entryPage`, self-contained), the screens at their own paths, the files they load. A link out of the scope is `#`; ‹ Gallery opens `index.html`; a file from another host is copied to `_ext/`, a font into the stylesheet that loads it; a stylesheet keeps only what these screens can use (`pruneSheet`; all of it when one runs another host's script, and the command says so); a screen opens in the theme mode its canvas gives it; a form that leaves the scope sends nothing; the bar carries the release line. `yarn build` unpacks it to `dist/releases/<id>/`. |
| `answers.json` | The answers, oldest first: `answer` (`approved` / `refused`), `code`, `by`, `how`, `date`, `except` (screens an approval leaves out). The last one counts. Written by `yarn release approve` / `refuse`, merged by a person. |

- **Checked** by `yarn release verify` (CI) and before each new release: the record against its checksum and code, the
  archive against the record, every answer against its release. The build never fails on a damaged one. It shows
  "Record damaged": on every screen when a record cannot be trusted, on that release's screens when its archive or answers are off.
- **The same screen** (`scripts/release-state.mjs`) = four equal parts. *Markup*: the built page, parsed; comments, the
  lab's bar, attribute and class order, white space, optional tags, file names and the tags that load scripts and
  stylesheets do not count. *Styles*: the built CSS as a set of (condition, selector, property, value), only the rules
  whose classes, ids, tags and `[data-page]` the page has, and the custom properties something reads; `.lab-*` rules and
  `--lab-*` never count. *Files*: the contents of the images it loads. *Scripts*: the design's own, read from the source
  with the files they import. So a rebuild, a renamed bundle or a change to the lab marks nothing.
- **Status** (`statusOf`): a screen is compared with one release, the newest that holds it. Equal: In review (no
  answer), Approved, or Changes asked (refused, or left out of the approval). Different: Changed since approval if any
  release approved it, else Draft. With no `releases/` folder nothing is written.
- **Review page**: `src/review/index.html` is a sheet with an empty `[data-lab-review]`; the build fills it
  (`reviewPage`). Reasons come from the records (`reasons`): words, link targets, theme values, parts, else "Layout or
  styling changed". `review.js` writes the message with `textContent` and spells out characters that cannot be seen.
- **Limits**: switching `minifySvg` rewrites the icons in every page, and an upgrade that changes the CSS of a utility
  class changes the screens that use it: both mark screens. Design scripts are compared as written, not as bundled.
  The theme mode a canvas asks for (`data-lab-mode`) is in the record and not compared: turning a group dark marks nothing.

**Presenting** (`screen/steps.js`): a canvas or sheet stores its screens' order; the viewer opened from it steps through
them, and a step makes that screen the one ↺ brings back. Opened from a typed address or a shared link there is no order
and no steps. `?present` hides the bar and the name and turns hotspots off; the choice lives in the address only, so a
link can carry it. The arrow keys and Escape come up from the screen (`Lab.isViewerKey` lists where they stay: fields,
controls reached with the keyboard, radios, tabs, sliders; Escape while a dialog or popover is open).

## Messages between frames (`postMessage`)

Every message is `{ lab: TYPE, …fields }`, sent with `Lab.post(window, TYPE, fields)` and handled with
`Lab.on(TYPE, (data, event) => …)`. The types are listed once, in `MESSAGES` in `core/lab.js`: an unknown type
throws, and fails `yarn typecheck`.

| From → to | Type | Meaning |
| --- | --- | --- |
| screen → host | `canvas:hello` / ← `canvas:host` | handshake (the only way to know on `file://`): the screen says its address, its title and the device it is drawn for, the answer whether the host is a canvas, a sheet or the full-screen viewer |
| screen → canvas | `canvas:wheel` · `canvas:gesture` · `canvas:pan` · `canvas:key` | scroll / pinch / middle-drag / shortcuts over a screen move the canvas (a sheet gets only `canvas:wheel`, `canvas:pan` and the key of the find box: the others and pinch stay the browser's; the viewer only `←`, `→` and Escape) |
| screen → canvas | `canvas:hover` | the link pointed at: where it is and where it goes (flows) |
| screen → host | `frame:extent` · `frame:press` | how far the screen scrolls and where it stands, on load and on every change · it was pressed, so it gets the wheel |
| host → screen | `frame:inside` · `frame:to` | the wheel is the screen's, or no longer · scroll there: the frame's scrollbar is dragged |
| screen → host | `hotspots:ask` / ← `hotspots:mode` | hotspot mode, asked on load, pushed on change |
| host → screen | `mode:set` | the theme mode to wear (`<html data-theme>`), `''` for the page as written; answers `canvas:hello`, pushed on change |
| screen → host | `motion:state` | what moves in the screen (`moves`, `follows` scrolling, `scripted`); once driven also where its timeline stands |
| host → screen | `motion:set` | speed, loop — on change, and to a screen that says hello while they are not the default |
| host → screen | `motion:do` | play, pause, replay, seek, list the timings |
| screen → host | `screen:changed` | a control changed (a toggle, a field, `<details>`, a popover or dialog) — light the screen's ↺ reset |
| screen → host | `screen:cited` | a reference was copied: the page around the screen says so, where it reads at any zoom |

Hosts accept messages only from their own frames (`event.source` checked) — every handler, no exceptions.

## Storage

| Key | Where | What |
| --- | --- | --- |
| `lab:theme` | localStorage | light / dark choice (absent = follow the system) |
| `lab:canvas:<page>` | session | canvas view to return to: zoom, center, the nearest screen |
| `lab:device` | local | the device the screens are shown on: a name, or `both` |
| `lab:sheet:<page>` | session | sheet scroll position to return to |
| `lab:screens:<page>` | session | the screens' state to put back after a reload |
| `lab:last` | session | the lab page shown last, without its hash — stands in for the referrer on `file://` |
| `lab:hotspots:<page>` | session | per-page Hotspots choice (default Hover) |
| `lab:toc:<page>` | session | per-page Groups list choice (default On; Off on a narrow page) |
| `lab:hotspots:<section>/(full screen)` | session | the full-screen views' hotspot choice |
| `lab:motion-rate:<page>` | session | per-page speed; the full-screen views of a section share theirs, and `lab:motion-loop:…` |
| `lab:mode:<page>` · `lab:mode:<section>/(full screen)` | session | the Mode switch: per page (default As set), and of the full-screen views (default: the mode the screen had where it was opened) |
| `window.name` of a frame, `lab:memory` | the frame; session where a screen is the page itself | `Lab.memory`: what a frame keeps from screen to screen (its theme mode, the values of `Lab.state`); works on `file://`, gone when the page around it loads again, on ↺, and on a section page |
| `lab:entry` | session | the screen a full-screen viewing started on (↺ Reset target) |
| `lab:order:<page>` | session | the screens a canvas or sheet shows, in order — what the full-screen viewer steps through |
| `lab:gallery` | session | the section page that viewing was opened from — where ‹ Gallery goes (empty: the section's `index.html`) |

## Recipes (system changes)

- **New section** — `src/<name>/index.html` from the skeleton above (`data-section="<name>"`). The sidebar finds it; its name is the
  page's `<h1>`. A page every lab has: `STANDARD` in `scripts/lib/pieces.mjs`; one made for launch: `LAUNCH` in
  `scripts/lib/launch.mjs` and `PAGES` in `scripts/new.mjs`.
- **New sheet page** (a page that scrolls instead of panning, e.g. another round) — the sheet skeleton above; the
  build picks up `src/*/round-*.html` by glob and `yarn links` checks its screens' names like a canvas's. Another
  file-name pattern needs both `package.json` → `source` and `scripts/links.mjs` (`pages`).
- **New lab color** — add `--lab-<name>` to both blocks of `core/tokens.css`, use `var(--lab-<name>)`.
- **New remembered switch** — markup `<div data-lab-toggle="name" class="lab-seg">` with
  `<button data-mode="…">`s; drive it with `Lab.toggle('name', { fallback, onChange })`. In the header it goes in
  `shell/controls.html`; `shell.css` hides every control there but Find and Groups and Mode until the page has a screen.
- **New message between frames** — add its type to `MESSAGES` in `core/lab.js` (with a one-line meaning), then
  `Lab.post` / `Lab.on` it; add a row to the table above.
- **New canvas shortcut** — add it to `Lab.canvasKey` (`core/lab.js`) as a toolbar action name and handle that
  name in `canvas.js`'s `act()` — screens pass it up by themselves.
- **New behavior inside every screen** — a classic script in `screen/`, added to `screen/chrome.html` after
  `core/lab.js`.
- **New behavior** — add a check to `scripts/smoke.mjs`, and what it needs to a page in `test/lab/`.
- **A lab script or rule that must never mark a screen** — nothing to do for a script (lab chrome is left out when a
  screen's scripts are read); a CSS rule keeps to `.lab-*` / `[data-lab-*]` selectors and `--lab-*` properties.
- **Verify** — `yarn typecheck`, `yarn test` and, after a build, `yarn smoke` pass (canvas, screen or shell changes:
  `yarn smoke --engine webkit` and `--engine firefox` too); `yarn build` passes (a link to a missing screen
  or a ref that resolves nowhere hard-fails); `yarn verify` prints no problem; the page works from `dist/` opened as a file.
