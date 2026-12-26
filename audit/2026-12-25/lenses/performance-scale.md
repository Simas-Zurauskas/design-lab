# Performance and scale

The template is fast. The lab stops scaling in three places, all measured:

- `yarn dev` often dies after its first build on labs of 300 screens and more (7 of 12 starts).
- Section pages keep every screen frame alive: 2.96 GB of renderer memory for 100 real screens.
- The production build of the largest fork takes 190 s and 4.8 GB, almost all of it Parcel's own overhead.

A handful of small changes fix the dev server, the stale `dist/`, the CSS scan and the shipped source maps today.
For the build itself, a 300-line script that runs the same posthtml and Tailwind plugins without Parcel built the
same pages 5 to 13 times faster. It is worth adopting once module scripts have a bundler step.

Measured with Parcel 2.16.4, Tailwind 4.3.3, Node 22.23.4 and headless Chromium on a shared machine (load 5 to 25).
Times are noisy; counts, bytes and ratios are not. Scripts, the one command for each and every number:
`prototypes/build/bench/README.md`. Fork A (2,136 screens)
and Fork B (587) were built from read-only clones; "synthetic" is a generated lab of N hi-fi screens.

## Findings

### PERF-1 · `yarn dev` exits after its first build on a large lab — high · S · reproduced

`parcel serve` builds, prints `Server running`, then exits 1 with `Events were dropped by the FSEvents client. File
system must be re-scanned.` It happened on 7 of 12 starts that had to write `dist/` (labs of 300 and 600 screens,
Fork B). Parcel watches the whole project root, and the dev build writes every page into `dist/` inside it: 987
files for 300 screens.

- Evidence: `package.json:20` (`"dev": "parcel"`). With `--watch-dir src`, or with `dist` outside the project, 0 of 4
  starts died. Parcel's docs: it "watches every file in your project root (including all `node_modules`)"
  (https://parceljs.org/features/development/); `--watch-dir` sets the watched root
  (https://parceljs.org/features/cli/).
- Reproduce: `sh bench/dev-start-survival.sh <600-screen lab> 3`.
- Fix: `"dev": "parcel --watch-dir src --dist-dir .dev-dist"`, and `.dev-dist` in `.gitignore`. Without
  `--watch-dir src` the separate dist caused extra rebuilds (7 builds for 3 edits instead of 4).
- Verify: the same script survives every start; `sh bench/dev-new-class.sh` still prints "yes" for each edit (it did,
  3 of 3, with both flags).

### PERF-2 · Dev and build share `dist/`, and nothing ever cleans it — high · S · reproduced

Three failures with one cause (`package.json:20-21`, `CLAUDE.md:147`):

- `dist/` deleted while the dev cache is warm: `parcel serve` prints `Built in 68ms`, writes nothing and answers 404
  for every page.
- `yarn build`, then `yarn dev` with a warm dev cache: `Built in 31ms`, and the server hands out the production
  pages (minified, production script names).
- Old output stays and is deployed with the next local build. Fork A's own `dist/` holds 2,756 pages and 798 scripts;
  a clean build of the same source makes 2,209 pages and 17 scripts. Fork B's own `dist/` is a dev build: 721
  scripts, 677 of them with Parcel's dev runtime, and 54 MB of source maps.

Fix: the dev dist of PERF-1, and remove `dist/` at the start of `build`. A production build with a warm cache and no
`dist/` rewrites everything (0.5 s at 150 screens, 1.7 s at 2,400). Verify: after a dev session
`grep -l HMR_PORT dist/*.js` prints nothing (checked in a clone: dev wrote 534 files to `.dev-dist`, `dist/` kept
its 202); `find dist -name '*.html' | wc -l` equals the number of pages in `src`.

### PERF-3 · A section page keeps every screen frame alive — high · L · reproduced

Nothing unloads a frame. `canvas.js:99-111` skips drawing the ones outside the view (`canvas.css:229`), but their
documents stay, and a canvas opens fitted, so all of them load.

| Page (opened fitted) | All frames loaded | Requests | Renderer memory | Main thread in a 60-event pan | Frames over 33 ms |
| --- | --- | --- | --- | --- | --- |
| Canvas, 50 synthetic screens | 0.47 s | 612 | 318 MB | 0.66 s | 0 |
| Canvas, 150 | 1.6 s | 1,812 | 558 MB | 2.0 s | 1 |
| Canvas, 300 | 3.6 s | 3,612 | 943 MB | 5.4 s | 71 |
| Canvas, 300, stills prototype | 0.70 s | 312 | 479 MB | 0.99 s | 0 |

Synthetic screens are light: about 2.5 MB each (derived from the table). Real ones are not. A Fork B sheet of 100
screens starts at 951 MB with 6 frames loaded and reaches 2,956 MB once scrolled to the end, about 21 MB a screen
(derived), and stays there. Forks C and D have pages of 100 frames. Fork A has pages of 690 and 1,726 frames and
already defers them itself: none is loaded when the 690-frame page opens.

- Reproduce: `node bench/page-load.mjs <dist> hifi/round-c300.html`, and `--scroll` on a sheet.
- Fix, in two steps. (1) A frame budget: a frame more than about two viewports away, and not clicked or changed,
  goes back to `about:blank` with `location.replace` and reloads when it returns; this needs no build step and covers
  sheets. (2) Stills when zoomed out: the build shoots every screen once (301 screens in 4.2 s, 11 KB each) and the
  canvas shows the picture until a screen is drawn about 150 px wide, then swaps in the live frame. Prototype:
  `proto/thumbs.mjs`, `proto/stills.js`. It adds Playwright as a build-time tool for labs that want stills.
- Prototype gaps: `gallery.js` treats a woken frame as "navigated", so it is never put back to sleep; `canvas.js`
  must measure the device, not the frame, to cull correctly. Both belong in those files.
- Verify: the table's last row on a 300-frame canvas; renderer memory after `--scroll` stays near its value at open.

### PERF-4 · The build is slow and heavy because of Parcel itself, not the plugins — high · L · reproduced

| Lab | Parcel cold | Peak memory | Same build without Parcel (spike) | Peak memory |
| --- | --- | --- | --- | --- |
| Template, 14 pages | 2.2 s | 529 MB | 0.17 s | 124 MB |
| Synthetic 600 | 4.8 s | 937 MB | 0.78 s | 182 MB |
| Synthetic 2,400 | 28.7 s | 1,785 MB | 3.13 s | 248 MB |
| Fork B, 630 pages | 43 to 50 s | 2.7 to 3.5 GB | 3.7 to 5.3 s | 0.68 GB |
| Fork A, 2,209 pages | 190 s | 4.8 GB | 35.7 s | 2.2 GB |

Where Parcel's time goes: on Fork A, 159 of 190 s is packaging; on the 2,400-screen lab the building phase grows
from 1.5 s (600 screens) to 16.9 s while the plugins inside it total under 5 s in a trace. Each `style=""` attribute
becomes a CSS asset of its own: 9,000 of them took a 300-screen build from 2.7 to 4.1 s up to 7.6 to 11.0 s (two
interleaved runs) and its memory from 0.8 to 1.3 GB; Fork B has 20,870. Media passes through the cache: Fork B's 616 MB of source became a 641 MB `dist/` and a
1.34 GB cache, 3.9 GB after a dev session.

The spike (`spike/build.mjs`, 300 lines, no new dependency) runs the lab's own `.posthtmlrc` plugins and
`@tailwindcss/postcss`, writes `dist/` as a mirror of `src/` with hashed `.css` and `.js` names, clones media, and
fails on a reference that resolves nowhere. It makes `fix-nested-urls` unnecessary. Equivalence against
`parcel build --no-optimize` (`spike/equiv.mjs`): template 14 of 14 pages, DOM identical, pixels identical on 13,
the 14th differs from itself between runs; Fork B 630 of 630 pages and, of 70 compared, the DOM differs on 8, only
where Parcel re-spells inline styles (`0em` → `0px`).

Verdict: tune now (PERF-1, 2, 6, 10), then move. Staying on Parcel is defensible for a lab under about 500 screens.
What moving costs:

- Module scripts need a bundler. Three of eight forks use `<script type="module">` (Fork A on 1,931 pages, with JSON
  and one TypeScript import); the spike copies them unbundled, which runs over http but not from `file://`. One new
  dev dependency (esbuild) or a rule that designs use classic scripts.
- Lost: Parcel's HTML and SVG minifiers (SVGO rewrites icon paths, a few pixels of anti-aliasing differ), its CSS
  targets, hashed media names.
- To write: tests for the build script, the dev server (PERF-5), new `package.json` scripts, the three docs.

Verify: `node spike/equiv.mjs <parcel dist> <spike dist>` exits 0 on the template; `sh bench/scale-series.sh`.

### PERF-5 · One edited screen reloads the canvas and every frame on it — medium · M · reproduced

In `yarn dev`, saving one screen reloaded 54 to 58 documents on a 50-frame canvas, so every screen's state is lost,
and the canvas holds 51 WebSockets, one per document. The rebuild itself is quick: 0.25 to 0.48 s at 300 screens,
1.3 to 1.6 s on Fork B. A full reload is Parcel's documented default (https://parceljs.org/features/development/).

- Reproduce: `node bench/dev-rebuild.mjs <lab> --page hifi/round-c050.html`.
- Fix: the spike's dev server (`spike/dev.mjs`, 80 lines): the top page holds one event stream and passes changes to
  its frames over a `BroadcastChannel`; only the edited page reloads, a stylesheet is swapped in place. Measured on
  the same lab: 1 document reloaded, 1 connection, rebuild 0.06 to 0.10 s; Fork B starts in 4.6 s instead of 52 s.
- Verify: the same command with `--spike`.

### PERF-6 · Tailwind scans the whole project, not the designs — medium · S · reproduced

`src/styles.css:1` has no source list, so Tailwind reads every file git does not ignore. In the template that is
103 files, including `CLAUDE.md`, `README.md`, `test/` and `scripts/`, and 14 selectors in the shipped sheet come
from words in them (`.w-[896px]`, `.h-9`, `.blur`, `.resize`). The reports in `audit/` are not ignored either, so
they will be scanned too (by reading). In Fork B
it reads 53 MB of which 6.7 MB is HTML, and the sheet compiles in 4.7 s instead of 0.9 s. In Fork A it reads 944 MB
on every compile, 141 MB of it JSON.

- Reproduce: `node bench/tw-scan.mjs <lab> --list`; `node bench/tw-css.mjs <lab> --show`.
- Fix:
  ```css
  @import "tailwindcss" source(none);
  @source "./**/*.html";
  @source "./**/*.js";
  @source not "./_lab";
  ```
  Syntax per https://tailwindcss.com/docs/detecting-classes-in-source-files.
- Verify: done in a clone. The sheet loses exactly those 14 selectors (46,396 → 45,246 bytes) and a class added to a
  screen in dev still reaches the stylesheet.

### PERF-7 · The build fails once screens link deep enough — medium · S · reproduced

A lab whose screens link to each other in a chain of 800 fails to build; 700 passes. With 3 random links per screen,
1,200 screens pass and 2,400 fail. The message is `AssertionError: internalBundleGraph != null`; underneath is
`RangeError: Maximum call stack size exceeded` in Parcel's recursive graph walk. No fork is near it today (deepest
chain 45), but a large clickable prototype is exactly the shape that gets there.

- Reproduce: `node bench/gen-synthetic.mjs 1200 --chain 800 && sh bench/build-once.sh syn-1200`.
- Fix: run the build as `PARCEL_WORKER_BACKEND=process node --stack-size=3900 node_modules/parcel/lib/bin.js build …`
  (1,200 chained screens then build in 11 s; `--stack-size` alone fails with `ERR_WORKER_INVALID_EXEC_ARGV`), and
  have `yarn links` print the chain depth (`bench/link-depth.mjs` computes it). The spike has no such limit.
- Verify: the reproduce command passes.

### PERF-8 · `fix-nested-urls` rereads every page on every build — medium · S · reproduced

On Fork A a warm build with nothing changed takes Parcel 1.8 s and `fix-nested-urls` 12.9 s; after one edit,
12.4 s and 5.3 s. `scripts/fix-nested-urls.mjs:44-63` walks and rewrites all of `dist/`, and `:23` tests every
reference against every `<script>` range. It also rejects a `parcel build --no-optimize` output, because kept
comments contain `<include src="_lab/screen/chrome.html">` (6 false errors on the template).

Fix: skip pages not modified since the build started, find the script range by binary search, and strip comments
before matching. It disappears with the spike. Verify: the Fork A warm build's second step under 1 s.

### PERF-9 · Every screen loads 10 scripts and the whole global sheet — medium · M · cost reproduced, gain not measured

`src/_lab/screen/chrome.html:9-22` and the hotspots toggle add 10 `<script src>` to a screen (17.2 KB), and each
screen takes the one 45 KB sheet and uses 34 to 43% of it; it also carries the canvas, shell and Design System
document CSS. A 300-frame canvas makes 3,612 requests and spends 1.9 s running those scripts. Fix: emit the screen
scripts as one file (a concatenation in the build script) and split the sheet into lab-page CSS and screen CSS.
Verify: `node bench/screen-weight.mjs` shows 1 to 3 scripts; `page-load` shows the script seconds.

### PERF-10 · Source maps are built and shipped — low · S · reproduced

331 KB of the template's 624 KB `dist/`, 22 MB of Fork B's. Fix: `--no-source-maps` in `build`
(`package.json:21`). The template's `dist/` goes from 50 files to 32 and to 248 KB; build time does not change.

### PERF-11 · Nothing limits media size — low · S · by measurement of the forks

Fork B carries 597 MB of images and video in 654 files, 127 of them over 1 MB; the build copies them into the cache
and into `dist/` unchanged. Fix: have `yarn links` list media over a budget (say 500 KB for an image) with the
screens that use it.

### PERF-12 · A big canvas cannot be fitted — low · S · reproduced

`src/_lab/canvas/view-math.js:12` stops zooming out at 5%. A canvas of six stacked groups of 50 screens opens at 5%
with the lower groups outside the view. Fix: let fit go below `MIN_K`.

## Checked and fine

- A warm build with nothing changed stays between 0.4 and 1.8 s from 14 to 2,400 pages.
- The global sheet grows with distinct classes, not with screens: 45.4 KB at 5 screens, 52.7 KB at 300 and at 600.
- Sheet pages load lazily: the 100-frame Fork B sheet opens with 6 frames in 0.49 s.
- The gotcha in `CLAUDE.md:157` did not reproduce: a new Tailwind class reached the dev stylesheet in 24 of 24 edits.
- Icons inlined at build time cost nothing visible: posthtml takes 0.7 ms a page.
- A change to `theme.css` hot-swaps in dev with no reload.
- `_headers` caching of hashed `.js` and `.css` suits a canvas that asks for the same files once per frame (by
  reading).

## Not covered

- Frame times on a real GPU, and Safari or Firefox: headless Chromium composites in software, so the pan figures
  are upper bounds.
- Vite, Astro and 11ty were not spiked; only the custom script was built.
- A canvas of 300 real screens was not measured; the memory figure for real screens comes from a 100-frame sheet.
- Fork A's dev server, and Linux or Windows file watching.
- The spike's dev server has no tests and was run on two labs only.
