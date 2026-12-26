# Design Lab roadmap

41 items in eight phases, made from the 152 findings of the audit. Phases 0 to 2 are settings and fixes. The problems behind them were almost all confirmed by a second, independent run; nobody has tried the settings of phase 0. New features start in phase 3 with the review loop. Run one real review round after it, and let the result order what is left (see "Prove on a real project").

The reasons are in `REPORT.md`. The evidence for each id is in `lenses/<lens>.md`, as its author wrote it. Six verifiers then corrected some figures and found 33 of the 152 proposed fixes wrong as written; their notes are in `VERIFICATION.md`. Where a lens report and this file disagree, this file wins. The lenses: CAN canvas-engine, UX ux-accessibility, PERF performance-scale, OPS build-security-ops, FLD field-evidence, AGT agent-workflow, MKT market-research, CAP new-capabilities, LIB library-sync, GOV roles-governance, PRC pairing-practice, PAIR code-pairing. Prototypes are in `prototypes.tar.gz` next to this file; a path such as `prototypes/canvas/fixes.patch` is a path inside it. Patches apply to commit 29572c6 with `git apply -p1 <file>` from the lab's root. Only the rehearsal patch for the first items (see phase 1) is close to ready. For the others, each item says what to change first.

Sizes: S is one file or under 40 lines, M is several files, L is a new subsystem.

## How to work through it

- Decide D1 to D9 first; D8 also sets how much of phase 1 is worth building.
- Take phases 0 to 3 in order. After the first real round, phases 4 to 6 can be reordered by what it showed. When the first feature is a desktop or two-theme design, take 5.1 and 5.2 before phase 3. Inside a phase, items without a dependency on each other can run in any order.
- One agent writes in one working copy. Items in a phase often touch the same files (`canvas.js`, `core/lab.js`, `package.json`), so parallel work needs a worktree per agent and the gates run again after each merge.
- After any workbench change run `yarn lint`, `yarn format:check`, `yarn typecheck`, `yarn test`, `yarn build`, `yarn links`, from 2.1 on `yarn smoke` and from 4.1 on `yarn verify`.
- A "Done when" proves the change. Keep as tests only the lines that assert behaviour. A line with a count, a time or a pixel value is checked once and not kept, unless the value is the requirement itself (a device size, a 44 px touch area), because such tests break on the next unrelated change. Lines that use Axe or a third browser engine are also checked once.
- When an item changes `CLAUDE.md`, it replaces text. It does not append a rule. The budget is in 4.6.
- A changed instruction or check is tried by a fresh agent on a task it was not written from. A running session keeps the instructions it started with.

## One model where the lenses proposed two

| Subject | Built | Not built |
| --- | --- | --- |
| Library | One live file per part, no version numbers. A screen includes the part. A redesign of one part lives in `<name>-next.html` until the screens have moved; a redesign of a flow lives on a branch. | Versions per component, a pinned copy of a part |
| Release | `yarn release "<name>"` freezes the built pages of one feature: its screens and every file they load. One record per release holds the name, a short code, the git tag of the source, the screens and one fingerprint per screen and part. | A release of the whole lab as the only kind, a second folder of approved screens |
| Approval | A release is approved, with exceptions, or refused. The record names who, how and when. An agent prepares it; a person merges it. | Approval per screen, an approve command that takes no evidence |
| Screen status | Derived at build time by comparing each screen's built output with the newest release that contains it: Draft, In review, Changes asked (a refused release), Approved, Changed since approval. | A status typed into markup or a part header |
| Comparison | Built output against the unpacked release (`prototypes/library/onemodel.mjs`), with reasons in plain words read from the markup. Pictures come from `yarn shot --diff` when a person wants to look. | Source hashes of `styles.css` and `theme.css`, a pixel gate |
| Fingerprints | One store: the release record. Part hashes ignore comments, whitespace and class order. | `approved/index.json`, `lab.lock.json`, `lab-index.json` |
| Commands | `yarn verify` (problems only), `yarn links` (the map), `yarn smoke`, `yarn shot` and `yarn shot --diff`, `yarn new`, `yarn uses`, `yarn export`, `yarn release` with `approve`, `refuse` and `status`. | `yarn approve <screen>`, `yarn changes`, `yarn detached`, `yarn library`, `yarn review`, `yarn pairs`, `yarn tokens`, `yarn lab:init`, `yarn lab:update` |
| Links to a screen | `page.html#<id>` or `#<slug>`. The hash wins only on a fresh navigation; a reload or Back restores the saved view. Works on canvases and sheets. | A hash that wins on every load, a hash ignored when a view is saved |
| Motion | Controls in the lab for time-based animations, driven by the Web Animations API. Scroll-driven animations are shown as following scroll and left alone. Replay on arrival is set once per page. | A keyframe editor, a replay attribute on every figure, MP4 export for now |
| Export | One browser launcher shared by `yarn smoke`, `yarn shot` and `yarn export`. `yarn shot` is for agents to look; `yarn export` writes assets a person asked for. | A browser inside `yarn build` |
| Theme | `theme.css` declares its modes; the lab sets `data-theme` on a screen by message. A figure or group asks for a mode; a header switch overrides. Explorations use the same message. | A theme in the URL, a second script per section |
| Find | Find on the current page first (`/` and Cmd/Ctrl+K), then across the lab from an index that `yarn links --json` produces. | A separate index format |
| Inspect | Alt-click copies a reference an agent can use: screen file, class, text, size. | Stored notes, pins, a comment service, hover measurement for now |

## Phase 0: settings before any client work

Goal: client material cannot leave by accident. No lab code changes; the owner or an administrator does these. The template's README gets the same list in 1.7.

### 0.1 Every project made from the template has its own private remote
- What: in each project copied from the template, rename the template remote and disable pushing to it, then add the project's private remote. A copy keeps the public template as its push target until someone changes it.
- Why: FLD-1
- Size: S. Depends on: nothing.
- Done when: `git remote get-url --push origin` in each project prints a private address.

### 0.2 A real login in front of each client lab
- What: turn on the host's access control for all traffic (production, previews, the workers.dev address) with one private repository, one neutrally named Worker and one access list per client. Remove a person from the list when they leave. Protect the default branch: changes arrive by pull request, no bypass for administrators, and agents work through an account that can open pull requests but not approve or merge. Require an approval through code owners only for `releases/`, `.github/` and `CLAUDE.md`. An approval on every design change would be asked for many times a day, and people who approve everything stop reading. Turn on branch previews only after access control covers them.
- Why: GOV-7, OPS-3, GOV-4, GOV-6, FLD-8
- Size: S (settings). Depends on: nothing. Needs decision D3 for the embed question.
- Done when:
  - Signed out, `curl -I` on a screen and on a preview address redirects to a login.
  - A person on one client's list cannot open another client's lab.
  - A push to the default branch from the agent's account is refused, and so is its attempt to merge a change to `releases/`.

### 0.3 Client work runs on a commercial AI account
- What: no client project is worked on from a personal plan. The project README names the account type and every provider that sees the material, image tools included. Designs use invented people and data.
- Why: GOV-8
- Size: S. Depends on: nothing.
- Done when: the README line exists in each client project.

## Phase 1: a green build means the pages are right

Goal: a person can trust `yarn dev` and `yarn build`. Three of the seven items are M, the rest S; the problems are confirmed twice. An agent that had not seen the audit carried out 1.1, 1.2, 1.3 and parts (a) and (b) of 2.2 from this file, and all six gates passed. Its work is `prototypes/rehearsal/items-1.1-1.2-1.3-2.2ab.patch`: start from it. It was run on macOS only.

### 1.1 Dev and build stop sharing files
- What: dev writes to `.dev/dist` with its cache in `.dev/cache`, watches only `src`, and clears `.dev/cache` when `.dev/dist` is missing or a config file changed since the last start. With `--watch-dir src` Parcel does not notice an edit outside `src`, not even after a restart, so `scripts/dev.mjs` keeps a hash of `package.json`, `yarn.lock`, `.posthtmlrc`, `.postcssrc`, `.htmlnanorc` and the icon plugin in `.dev/` and compares it at start. It passes extra arguments and stop signals on to Parcel. Build becomes a Node script that empties `dist/`, runs `parcel build --public-url ./ --no-source-maps --no-autoinstall --watch-backend brute-force`, runs `fix-nested-urls` and copies `_headers`. A failed build therefore leaves no `dist/`. No shell `cp`, so it does not depend on a Unix shell. Dev also gets `--no-autoinstall`. In the docs, remove the "never run both" warnings and change `.parcel-cache` to `.dev`.
- Where: `package.json`, new `scripts/dev.mjs` and `scripts/build.mjs`, `.gitignore`, `.prettierignore`, `eslint.config.mjs`, `CLAUDE.md`, `README.md`, `src/_lab/README.md`
- Why: PERF-1, PERF-2, FLD-4, OPS-8, AGT-13, AGT-1, OPS-9, PERF-10
- Size: M. Depends on: nothing.
- Done when:
  - `yarn build` beside a running `yarn dev` exits 0 and `grep -l HMR_PORT dist/*.js` prints nothing.
  - Build, delete a screen, build: the page is gone.
  - `find dist -name '*.map'` is empty.
  - With the test page committed and `CI` unset, a page with `img.png?as=webp` fails the build with a clear message and `git status` stays clean.
  - `.dev/dist` deleted, then `yarn dev`: pages answer 200.
  - Stop dev, remove the icon plugin from `.posthtmlrc`, start dev: the pages have no inline icons.
  - `yarn lint` is clean after a dev session.
  - Once: `python3 stale5.py 60 1` (from `prototypes/agent-tools/`, run in the lab's root) prints `stale 0 / 60`. Commit first: it runs `git checkout -q .` every round. The rehearsal ran 20 rounds with none stale.

### 1.2 Build settings that drop or add CSS and SVG
- What: (a) Tailwind reads only the designs: `@import "tailwindcss" source(none); @source "./**/*.html"; @source "./**/*.js"; @source not "./_lab";` (b) `"browserslist": ["chrome >= 126", "safari >= 26", "firefox >= 150"]`, so the build keeps `animation-timeline` as its own property. Use versions the installed browser database knows: one it does not know is ignored without a warning, so check that `npx browserslist` lists all three. (c) `.htmlnanorc` with `{ "minifySvg": false }`, so inline SVG keeps `stroke-width` and `stroke-linecap`. (d) One line in `CLAUDE.md`: with a scroll or view timeline, write the animation's properties separately. The dev server ignores browser targets and still drops the shorthand form; 4.1 turns the line into a check.
- Where: `src/styles.css`, `package.json`, new `.htmlnanorc`, new `test/build-output.test.mjs`, `CLAUDE.md`
- Why: PERF-6, FLD-2, MKT-1, CAP-6
- Size: S. Depends on: nothing.
- Done when: a test builds a rule with `animation` plus `animation-timeline: scroll()` and one with `view()` and finds neither inside an `animation:` value in `dist/`; a shape with `class="stroke-surface" stroke-width="4"` keeps the attribute in `dist/`. The test's page must sit inside the project, for example under `.dev/`, or the build does not read these settings. Once: the built stylesheet loses the 14 selectors listed under PERF-6 and six unused `@property --tw-…` rules, nothing else, and a class added to a screen in dev still reaches the stylesheet.

### 1.3 The URL fixer reads tags, not text
- What: rewrite `fix-nested-urls` to work on tags: `href`, `xlink:href`, `src`, `poster`, `object[data]`, every `srcset` and `imagesrcset` candidate, and `url()` in `style` attributes and `<style>` bodies. Leave comments, scripts and text alone. Decode `%20` and `&amp;` before the file check. Compare names against the real directory listing so a wrong letter case fails. Fail on `{{`, `<each>` or `<if>` left in a built page, in text or in a tag, but not inside comments, `<script>`, `<style>`, `<code>` or `<pre>`. Name the cause: an expression placed between attributes; otherwise an include without a body, or template code typed straight into a page, which belongs in `<code>`. Split the page into tags, comments and script or style bodies in one pass. Do not skip pages by modification time. Tests build a small page and assert on the output, so 7.1 can run them unchanged.
- Where: `scripts/fix-nested-urls.mjs`, `test/fix-nested-urls.test.mjs`. Prototype: the rehearsal patch. The earlier `prototypes/build/fix-proto.mjs` lacks the letter-case and template-code checks and breaks on a `data:` address in `srcset`.
- Why: OPS-1, OPS-10, PERF-8, FLD-6
- Size: M. Depends on: 1.1.
- Done when:
  - One unit test per attribute passes.
  - The texts `Write href=foo` and `src=_headers` in a paragraph build unchanged.
  - `my photo.png` builds.
  - The script exits 0 on a `parcel build --no-optimize` output of the template.
  - A link to `Screen-Home.html` when the file is `screen-home.html` fails.
  - A part with `<h1 class="a" {{ … }}>` fails and the message names the expression between attributes. `{{ }}` shown in `<code>` builds.
  - `srcset="data:image/png;base64,AA== 1x"` builds.

### 1.4 The lock file can be refreshed
- What: add `"resolutions": { "@lezer/lr": "1.4.13" }` and upgrade eslint, tailwindcss, @tailwindcss/postcss, prettier, globals, lucide and @types/node inside their ranges. Remove the pin when the upstream issue named under OPS-5 closes. Do not force posthtml 1.0.
- Where: `package.json`, `yarn.lock`
- Why: OPS-5, OPS-7
- Size: S. Depends on: nothing.
- Done when: `yarn upgrade parcel` followed by the gates passes; the built HTML is the same apart from hashes.

### 1.5 CI and the docs say the same thing
- What: `check.yml` runs lint, `format:check` and the secret sweep again, with `permissions: contents: read`, `persist-credentials: false` and actions pinned by commit. Use Dependabot for advisories. Correct the six wrong statements listed under AGT-10 and the same claim at `README.md:35`; drop the references to the deleted `EXPLORATIONS-PROMPT.md`; write "the default branch" where the docs say `main`. With the setup of 1.1 a new section no longer needs a dev restart; correct that too. No permanent test of the paths named in the docs: it hits 17 times on today's files and most hits are legitimate.
- Where: `.github/workflows/check.yml`, new `.github/dependabot.yml`, `CLAUDE.md`, `README.md`, `wrangler.jsonc`, `src/explorations/round-01.html`.
- Why: OPS-6, AGT-10, OPS-13
- Size: M. Depends on: nothing.
- Done when: a commit with a lint error fails CI. Once: `prototypes/agent-tools/docpaths.mjs` lists only folders that are created on first use.

### 1.6 A hosted lab is not indexed or framed, and the password screen is honest
- What: add to `_headers` for every path: `X-Robots-Tag: noindex`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: same-origin` and `Content-Security-Policy: frame-ancestors 'self'`. An embed host is added per project after a real embed has been tested (D3). For the password screen follow D4. If it stays: treat full private IPv4 addresses and `*.local` as local, show a message when the browser cannot hash on plain http, replace "Open it from Notion" in its text, and describe it in the README as a curtain, not protection.
- Where: `_headers`, `src/_lab/gate/gate.js`, `gate.css`, `README.md`, `src/_lab/README.md`
- Why: OPS-4, OPS-3, CAN-12, UX-3, FLD-8
- Size: S. Depends on: D3, D4.
- Done when:
  - `curl -I` shows the headers.
  - A page on another origin cannot frame the lab while the lab's own canvas loads its frames with no console error.
  - With the screen kept, a phone on the local network address opens the dev server.

### 1.7 README: start a project, and before client work
- What: two short sections. "Start a project": a private remote before the first commit, a unique Worker name and package name, previews off until access control covers them, no reliance on the template's password. "Before client work": the three settings of phase 0, the access list as the place where people are removed, and WCAG 2.2 AA as the design target.
- Where: `README.md`
- Why: FLD-1, FLD-8, OPS-13, GOV-7, GOV-8, GOV-10
- Size: S. Depends on: nothing.
- Done when: both sections are there and each of their steps names the place where it is done. Whether a person can follow them is tested in "Prove on a real project".

## Phase 2: a net under the workbench, then the interaction fixes

Goal: a broken canvas fails a gate, and the canvas behaves as the docs say. The fixes were tested in Chromium, WebKit and Firefox, except these parts, which are not built yet: in 2.3 the return to the round page from `file://`; in 2.4 leaving browser keys alone on a sheet, keeping `?bare` from screen to screen, and lighting Reset on `input` and `change`; in 2.5 the empty-state text and the two-row kit canvas; all of 2.7.

### 2.1 `yarn smoke`: the workbench is tested in a browser
- What: a browser test that serves `dist/`, opens every section page, fails on page errors and 404s, then checks zoom, pan, a link, a toggle, full screen, which reset lights up and the current section mark. It repeats the interactions from `file://`. It runs in CI. The browser comes from one launcher that starts one browser and always closes it; 4.2 and 5.6 reuse it. Adds `playwright-core` as a dev dependency (D1). It downloads no browser: run `npx playwright-core install chromium` in CI and once per machine, and print that line when the browser is missing. CI runs Chromium and stays under a minute; run WebKit and Firefox before merging an item of this phase.
- Where: new `scripts/smoke.mjs`, `scripts/lib/browser.mjs`, `package.json`, `check.yml`. Prototype: `prototypes/build/smoke.mjs` (caught 3 of 5 planted bugs).
- Why: OPS-2
- Size: M. Depends on: 1.1, D1.
- Done when: each of the five planted bugs listed under OPS-2 fails it, and so do three more planted the same way: toggles never toggle, the pan direction is reversed, the sidebar never marks the section.

### 2.2 Opening and editing a canvas
- What: (a) at the top of `core/lab.js`, `if (!('global' in window)) Object.assign(window, { global: window });`, so CSS edits reach open pages in dev; add the line about this to `src/_lab/README.md`. (b) Load `toc/toc.js` before `canvas.js` and correct the order in the header comment of `canvas/canvas.html`. Over http the bug shows in WebKit only, so a Chromium check proves nothing. (a) and (b) are eight lines together, need nothing else and can ship first; they are in the rehearsal patch. (c) `.lab-canvas[data-ready] { overflow: clip; }`, shipped together with `tabindex="-1"` on canvas frames. (d) Lowest zoom 0.02 with one more zoom step; update the two view-math tests.
- Where: `src/_lab/core/lab.js`, `canvas/canvas.html`, `canvas.css`, `canvas.js`, `view-math.js`, `test/view-math.test.mjs`. Prototype: `prototypes/canvas/fixes.patch`.
- Why: CAN-1, CAN-5, CAP-10, CAN-6, UX-13, PERF-12, UX-5
- Size: M. Depends on: 2.1.
- Done when:
  - (a) A token edited in `theme.css` reaches an open canvas and its screens without a reload.
  - (b) 15 loads per engine of the sample canvas open with the first group clear of the Groups list.
  - (c) `focus()` and `scrollIntoView()` in an off-view screen move the view 0 px.
  - (d) Shift+1 on a canvas of six stacked groups of 50 screens shows all six.
  - (c) The tab stop of the zoom toolbar on the sample canvas drops from 52 to 30.
  - (c) `src/_lab/README.md` says that a keyboard user reaches a screen's controls in full screen.

### 2.3 The lab lands where you were, or where the link points
- What: read `location.hash` on canvases and sheets. Use it only when the navigation type is `navigate`; on reload and Back use the saved view. Look up an element id first, then the screen whose file is `screen-<hash>.html`. React to `hashchange`. Add a copy-link control to each screen caption. Sheets save their scroll position on `pagehide` and restore it under the canvas's own rule. Section pages save their address in session storage so that Gallery returns to the right page from `file://`.
- Where: `src/_lab/canvas/canvas.js`, `canvas.css`, `sheet/sheet.js`, `screen/viewer.js`
- Why: CAN-4, UX-2, CAP-8, CAN-16
- Size: M. Depends on: 2.2.
- Done when:
  - `#frame-x` and `#<slug>` open zoomed to the target on a fresh load and on `hashchange`, over http and `file://`.
  - After panning away a reload stays where the user was.
  - A second jump to a page already seen in the tab lands on its target.
  - A sheet scrolled to 4000 px is at 4000 px after a reload, Gallery and Back.
  - Gallery from `file://` returns to the round page.

### 2.4 Lab scripts yield to the design
- What: drag-scroll saves and restores a scroller's inline `scroll-snap-type` and `scroll-behavior` around a drag, returns when the design cancelled `pointerdown`, and allows `dragstart` from `[draggable="true"]`. `interact.js` flips a toggle only if the design's own handler left it unchanged. Reset works when unlit, and `input`, `change` and `toggle` events light it after the first user input. Space pans after a mouse click on a control. Keys reach shadow-DOM and `plaintext-only` fields, and on a sheet the lab leaves browser keys alone. Flow lines are measured when the pointer enters a link, and the MutationObserver goes. `?bare` returns before the bar is built and survives navigation inside the screen.
- Where: `src/_lab/screen/drag-scroll.js`, `interact.js`, `viewer.js`, `bridge.js`, `core/lab.js`, `canvas/gallery.js`, `sheet/sheet.js`, `CLAUDE.md`. Prototypes: `prototypes/canvas/fixes.patch`, `prototypes/ports/upstream.patch`.
- Why: CAN-7, FLD-11, CAN-8, CAN-10, CAN-3, CAN-15, CAN-14, FLD-12, AGT-4
- Size: M. Depends on: 2.1.
- Done when:
  - Drags of 100, 180 and 250 px on a snap carousel scroll 100, 180 and 250 px and the carousel snaps again after release, also when the snap is an inline style.
  - One click changes a self-driven toggle once.
  - After opening `details`, ticking a checkbox and typing in a field, Reset is lit and returns all three.
  - Click a toggle then hold Space and drag: the canvas pans.
  - A button reached with Tab still reacts to Space.
  - `a b+c` typed in a shadow-DOM input arrives whole.
  - A link inside an opened `details` gets a flow line.
  - The bar's computed `display` is `none` on `?bare` and on the next screen clicked from it.

### 2.5 Lab chrome is readable at any width
- What: contrast values from UX-12 for `--lab-muted`, `--lab-faint` and the password error. The header wraps and its tab strip scrolls sideways. Below 768 px the sidebar becomes one scrolling row. Empty states say what belongs in the section and what to ask an agent for; the kit canvas stacks its groups in two rows; the Design System cover label colour and its five table wrappers are fixed.
- Where: `src/_lab/core/tokens.css`, `gate/gate.css`, `shell/shell.css`, `canvas/canvas.html`, `src/wireframes/round-kit.html`, `src/design-system/`. Prototype: `prototypes/ux/prototype.patch`.
- Why: UX-12, UX-4, UX-8, UX-15
- Size: M. Depends on: 2.1.
- Done when:
  - Axe reports no contrast violation in the lab chrome on the sample canvas, the round page, the Design System and one full-screen view, light and dark.
  - With 11 tabs the tab and control rectangles do not intersect at 1440, 1024 and 900 px and the title is whole.
  - At 390 px the content column is 390 px wide.

### 2.6 `yarn links` accepts what is valid and sees what is missing
- What: strip `?query` and `#hash` before looking up a frame, and accept a frame named by its whole title or by the part after the middle dot. Count `alt` and `title` as names. Check `input`, `select`, `role="button"` and a switch that is not a `<button>` for a name. Fail on a `<form action>` to a missing page, on a link whose letter case differs from the file, and on `screen-*.html` below the first folder level. List screens that are on no canvas. Expand and check the Components canvas, the kit page and boards, not only screens. Fail on a link with a query string and name the page and the label; this rule goes when 7.1 lands. Stop labelling every link in a `<nav>` as a tab bar. `yarn links --json` prints the map as JSON (6.1 uses it).
- Where: `scripts/links.mjs`, `test/links.test.mjs`. Prototypes: `prototypes/agent-tools/links.patch`, `prototypes/ports/upstream.patch`.
- Why: FLD-13, AGT-11, OPS-12, OPS-11, FLD-6
- Size: M. Depends on: nothing.
- Done when: one unit test per case passes, including `Camera · front` with a matching frame title, `05 · Settings` with frame title `Settings`, and `R1 V01 · Home` with frame title `Home`.

### 2.7 An edit does not drop what is open
- What: an edit by the agent reloads every open page. Before that reload the host page (canvas, sheet or viewer) saves on `pagehide`, for each frame, the address it is on, its `aria-pressed` and `aria-checked` values, field values, open `details` and scroll positions, in session storage. It restores them only when its own navigation type is `reload`, after the frame has loaded, and skips a control it can no longer find. Reset clears the entry. State kept by a design's own script is not restored; 5.4 says so in rule 3. Not built. A verifier confirmed in three engines that the host page can read its frames at `pagehide`.
- Where: `src/_lab/canvas/gallery.js`, `sheet/sheet.js`, `screen/viewer.js`, `core/lab.js`
- Why: CAN-2, PERF-5
- Size: M. Depends on: 2.3, 2.4.
- Done when, in `yarn dev`, in Chromium and WebKit:
  - After a toggle, a click through to a second screen, a typed field and a scrolled list, an edit to another page leaves all four as they were, with Reset lit. So does an edit to the open screen.
  - Reset returns the screen to its start.
  - A fresh open restores nothing.

## Phase 3: release, approval and hand-off

Goal: a product owner or client can open a frozen version, see what changed in plain words, and answer; the answer is recorded; a developer builds from that version. This is the smallest loop. Build no more review features until it has been used once for real. Before building it, rehearse one round by hand: tag a commit, put its built pages on a second address behind the login, and collect the answer by message. That tests the access list and the people without any new code. Previous and next (6.4) can come forward if a client is to click through a long flow.

### 3.1 `yarn release`: a frozen copy of one feature
- What: `yarn release "<name>" --scope <canvas page | group | screens>` builds without the cache, then stores the built pages of the scoped screens with every file they load as one checksummed archive, plus a record: name, short code, a git tag of the source, screens, a fingerprint of each screen's built output, a hash per part (comments, whitespace and class order ignored) and the token values. The tag matters because a squash merge leaves the recorded commit on no branch. Files from other hosts, such as web fonts, are copied into the archive (not built yet); otherwise a frozen page can still change and calls a third party from a client's browser. It refuses to run with uncommitted changes and says so in words a designer can act on. The frozen pages carry the release name and date, and no sidebar, no link to the live lab and no link to the Review page. A link to a screen outside the scope is listed in the record and does nothing in the copy. `yarn release` and CI (when `releases/` changes) verify each record, its code and its archive. The live build shows "Record damaged" in place of a status and does not stop: design state must not block a deploy. `releases/` is excluded from Tailwind, Prettier and ESLint. Publishing it is 3.5.
- Where: new `scripts/release.mjs`, `test/release.test.mjs`, `src/styles.css`, `.prettierignore`, `eslint.config.mjs`, `scripts/build.mjs`, `package.json`. Prototype: `prototypes/releases/patch/review.patch`, part hash from `prototypes/pairing/fp.mjs`.
- Why: GOV-2, GOV-9, PAIR-5, PAIR-9, CAP-15
- Size: L. Depends on: 1.1, 1.2.
- Done when:
  - After the live screen's button text changes, the frozen screen keeps the old text in three engines over http and `file://`.
  - An edited record, and a missing archive, each fail CI and name the release (the prototype exits 0 when the archive is gone); `yarn build` still succeeds and shows "Record damaged".
  - In a fresh clone after a squash merge, `git show <tag>:src/…` prints the screen's source.
  - A frozen page with a web font makes no request to another host.
  - A release of one feature contains no page of another section.
  - The archive opens and clicks through on a computer without Node.

### 3.2 Approval, refusal and the status that follows
- What: `yarn release approve <name> --code … --by … --how … [--except <screens>]` and `yarn release refuse <name> --by … --how …` write the approval record. The agent prepares it on request and opens a pull request; a person merges it; `releases/` is under code owners. At build time each screen's built output is compared with the newest release that contains it, and the status is written above the screen name on the canvas and into the Review page. Only the latest approval counts. With no `releases/` folder nothing is shown. The comparison reads parsed markup, scripts and the content of the files a page loads, not the text of the built file or its file names. The prototype drops every script and compares text, so a changed script would stay Approved and a new build tool would mark every screen. `yarn release status` prints approved screens that changed, with the cause. It is not wired into the build or CI: the canvas already shows the status, and a design change must not stop a deploy.
- Where: `scripts/release.mjs`, new `scripts/release-state.mjs`, `test/release-state.test.mjs`, `src/_lab/canvas/canvas.css`, `.github/CODEOWNERS`. Prototypes: `prototypes/library/onemodel.mjs` for the comparison, `prototypes/releases/patch/review.patch` for the statuses.
- Why: GOV-1, LIB-1, LIB-9, GOV-4, LIB-11
- Size: M. Depends on: 3.1, 0.2. Needs D7.
- Done when, on a test library:
  - A button edit marks exactly the screens that include it.
  - An edit to a CSS file in `components/hifi/css/` marks the one affected screen.
  - An unrelated rule in `styles.css` marks none.
  - An image replaced under the same name marks the screens that show it.
  - Returning to the look of a superseded release does not show Approved.
  - An edit to a script, inline or in its own file, marks the screens that load it.
  - A clean rebuild of unchanged source marks none, and neither does the dependency upgrade of 1.4 or a change to the HTML minifier's settings.
  - A refused release shows Changes asked, not In review.

### 3.3 The Review page
- What: a page that puts the release waiting for an answer beside the last approved one, with reasons read from the markup ("Text 'Continue' is now 'Reserve'", "Shared part changed: nav bar") and "Layout or styling changed" where it can say no more. The reviewer's notes become one text message that quotes the release code, to send by email or the team's usual tool. The designer reads it and writes the task in their own words. The page works at 390 px.
- Where: new `src/_lab/review/`, `src/review/index.html`, `scripts/review.mjs`, `src/_lab/shell/sidebar.html`. Prototype: `prototypes/releases/patch/review.patch`.
- Why: GOV-3, GOV-5, LIB-9
- Size: M. Depends on: 3.2, 2.5.
- Done when:
  - One kit part changed lists every screen that includes it and no other.
  - A note with a hidden instruction reaches the designer as plain text.
  - The main column is usable at 390 px.
  - Axe reports nothing at 1440 px, light and dark.

### 3.4 Hand-off: the ticket names the release
- What: documentation only. In `README.md`, "Building from a release": a build ticket names the release and the screen. The building agent reads `src/` at the release's git tag, and the frozen pages are the picture to compare with. The pull request lists deliberate differences as "Differs from the design: … because …". The product's agent instructions get a few lines: where the lab is, which release, read the screen's source for its parts, reuse before writing, where the shared components are. Each project states its direction once. Lab first: the product imports `theme.css` if it uses Tailwind v4, and a built component may carry `@lab hifi/<part>`, one per line, many-to-one allowed. Code first: the product's tokens and components are the source, `theme.css` holds the same light and dark values, and a lab part the feature uses carries `mirrors: <package> <Component>` in its header, checked by a person at each release. For the first feature, the product's existing shell (navigation, header) is drawn once as a lab part with a `mirrors:` line; screens still in the old design tool are linked from the ticket and not redrawn. A codebase map points at the lab as the design authority and does not copy it. In `CLAUDE.md` under "New component": one live file per part; `<name>-next.html` or a branch for a redesign; a release is the only frozen copy; separate versions are for a design system serving many applications of different technology and age, which this is not.
- Where: `README.md`, `CLAUDE.md`
- Why: PRC-5, PRC-1, PRC-6, PRC-2, PRC-3, PAIR-2, PAIR-6, PAIR-7, PAIR-8, PAIR-10, LIB-6, LIB-7, GOV-9
- Size: S. Depends on: 3.1.
- Done when: a fresh agent given only the hand-off text and a release lists the parts of a screen correctly.

### 3.5 A client opens the release, and nothing else
- What: a publishing step for one release. It unpacks the archive to its own address, served by a different Worker from the live lab's, behind that client's access list (D5). A generated entry page lists the release's screens in flow order and, in plain words, what changed since the last approved release, because the client cannot open the Review page. The README says how to publish a release, how to take it down and how to remove a person. Not built; no host setting was tried in the audit.
- Where: `scripts/release.mjs`, a second Worker configuration, `README.md`
- Why: GOV-2, GOV-7
- Size: M. Depends on: 3.1, 3.3, 0.2, D5.
- Done when:
  - Signed out, `curl -I` on the release address redirects to a login.
  - A person on the client's list opens the release and is refused at the live lab's address.
  - A release of one group opens on its entry page and every screen in it is reachable from there.
  - After take-down the address answers 404.

## Phase 4: agents stop working blind

Goal: an agent learns in seconds whether its change broke a rule, and can look at what it drew.

### 4.1 `yarn verify`: one command that prints only problems
- What: design rules plus the `yarn links` problems, one line per problem with file, line, rule and what to use instead. It takes file arguments and has `--json`. `yarn links` keeps the map for when someone asks for it. Start with rules `CLAUDE.md` already states: tokens only in hi-fi, grey only in wireframes, no script without the marker of 5.4, the lab line in every screen, no duplicate id, no viewport breakpoint in a board. The colour rules replace today's grep; on six real projects they found nothing. The larger catch is the four silent breaks: an include passing a local its part does not read, a token class with no token (allowing Tailwind defaults and the project's recipe classes), `animation` and `animation-timeline` in one rule, and raw template code. It reads classes, `style` attributes, CSS files, `<style>` blocks and SVG paint. It prints a notice listing system files changed since HEAD. It fails when `CLAUDE.md` is over 20 KB. It runs in CI and in a `PostToolUse` hook on edits to `.html` and `.css` (the hook skips the "on no canvas" rule). It does not run inside `yarn build`: a style rule must not stop a deploy. Pin the Tailwind version and test the one unstable call it uses.
- Where: new `scripts/check.mjs`, `test/check.test.mjs`, `.claude/settings.json`, `package.json`, `check.yml`, `CLAUDE.md` rule 2. Prototype: `prototypes/agent-tools/check.mjs`, `mistakes.py`.
- Why: AGT-2, MKT-8, LIB-3, AGT-8, AGT-5, FLD-6, MKT-1, FLD-10
- Size: M. Depends on: 2.6, 1.2. Needs D6 for the permission rules.
- Done when:
  - `mistakes.py` reports at least 29 of 31 caught.
  - A hex colour in `components/hifi/css/`, in a `<style>` block and in an SVG `fill` each fail.
  - Both renames under LIB-3 fail with file and line.
  - The unmodified template prints nothing.
  - A clean run on a large lab prints under 10 lines, and a run on one file takes under half a second.
  - In a fresh agent session, an edit that breaks a rule comes back to the agent as the problem line, and an unattended run is not blocked. The hook has only been fed sample input so far.
  - Only then replace the grep in `CLAUDE.md` rule 2. Try it on one real project before trusting the token rule: false alarms are expected there.

### 4.2 `yarn shot`: an agent can look at what it drew
- What: `yarn shot <section>/<slug>…` for screens and `yarn shot <section>/<page> "Group title"` for a canvas zoomed to a group. It builds with the cached build of 1.1, opens pages with `?bare`, uses each screen's device size, writes PNGs to `process/shots/` (git-ignored) and prints the paths, page errors, sideways overflow including inside scroll containers, broken images and targets under 24 px. `process/` is the one folder for briefs, logs and working files; say so in `CLAUDE.md`.
- Where: new `scripts/shot.mjs`, `scripts/lib/browser.mjs`, `.gitignore`, `package.json`, `CLAUDE.md`. Prototype: `prototypes/agent-tools/shot.mjs`.
- Why: AGT-3, FLD-7, FLD-9
- Size: M. Depends on: 2.1, 2.4.
- Done when:
  - A 600 px wide block inside `.wf-main` is reported.
  - A broken layout is visible in the PNG.
  - An unknown page name lists near ones.
  - Killing the command mid-run leaves no browser process.
  - `git check-ignore process/shots/a.png` prints the path.

### 4.3 `yarn shot --diff`: which screens a change touched
- What: build a base (HEAD by default) in a temporary folder, find the changed screens with the built-output comparison of 3.2, shoot only those in both versions, compare pixels with a small tolerance, name the changed screens and write a static before-and-after page outside `dist/`. Take a section argument for large labs. Never compare raw HTML or file names: two clean builds name the shared bundles differently.
- Where: `scripts/shot.mjs`. Prototype: `prototypes/agent-tools/shot.mjs --diff`, tolerance from `prototypes/library/library.mjs`.
- Why: AGT-6, MKT-4, UX-11, LIB-11
- Size: M. Depends on: 4.2, 3.2.
- Done when:
  - With no edits it reports 0 changed.
  - With one icon size changed in a kit part it names exactly the screens that include it.
  - Two runs on an unchanged lab agree.

### 4.4 `yarn new`: pages are scaffolded, not copied by hand
- What: `yarn new screen|package|round|variant`, the kinds that touch several files. Components and sections keep their written recipe. It resolves the target canvas or group before it writes anything, refuses to overwrite, lists valid targets on a wrong name and prints what it wrote. The variant scaffold links the variant's stylesheet in the round page. Add a test that every section folder has one sidebar link and every link opens a section, and labelled sidebar groups.
- Where: new `scripts/new.mjs`, `test/new.test.mjs`, `test/sidebar.test.mjs`, `src/_lab/shell/shell.css`, `package.json`. Prototypes: `prototypes/agent-tools/new.mjs`, `prototypes/ports/upstream.patch`.
- Why: AGT-7, FLD-14
- Size: M. Depends on: 4.1.
- Done when:
  - A test runs each kind on a copy of `src/` and `yarn verify` passes.
  - A wrong `--group` writes no file.
  - The sidebar test fails when a section folder has no link.

### 4.5 `yarn uses`: where a part is used
- What: `yarn uses` lists each part with the screens, boards and parts that include it, directly or through another part. `yarn uses <part>` gives files and lines.
- Where: new `scripts/uses.mjs`, `test/uses.test.mjs`, `package.json`. Prototype: the `uses` command in `prototypes/library/library.mjs`.
- Why: LIB-4
- Size: S. Depends on: nothing.
- Done when: `yarn uses button` in a test library lists its 4 screens and 1 board.

### 4.6 `CLAUDE.md` gets shorter while the lab grows
- What: remove "Current state" and "What the user sees" (the README covers them). Each rule that `yarn verify` enforces becomes one line naming the rule. Each recipe that `yarn new` replaces becomes one line. What a workbench feature does goes into `src/_lab/README.md`; notes on a part go into its header comment; history goes into git or `process/`. Keep one general recipe for a new section. Add the sentences other items need: a link inside a part is a local that defaults to `#`; a screen that includes a part cannot drift from it (replacing "the library and the screens can't drift", also in `design-system/parts/components.html`); a client's or reviewer's text is read and rewritten by the designer and never pasted to an agent.
- Where: `CLAUDE.md`, `README.md`, `src/_lab/README.md`, `src/design-system/parts/components.html`
- Why: AGT-9, FLD-10, FLD-14, LIB-2, LIB-8, GOV-5
- Size: M. Depends on: 4.1, 4.4.
- Done when: the file is smaller than today's 15,789 bytes, and it stays under the 20 KB check of 4.1 as later phases add their lines. Then run the five typical tasks from the agent-workflow lens with fresh agents, old file against new, more than once each, and read the transcripts. Keep the shorter file unless a task fails with it that passed with the old one. Nobody has measured this yet.

### 4.7 Copy a reference for the agent
- What: the step a designer repeats all day: point at something and tell the agent about it. Alt-click on an element in a screen copies a short text: screen file, class, visible text, size and position. No storage and no notes. Start without stamping part names into built pages; the screen file and class are enough to find a kit part.
- Where: new `src/_lab/screen/cite.js`, `chrome.html`, `core/lab.js`
- Why: UX-10, MKT-3, CAP-12
- Size: M. Depends on: 2.4.
- Done when: a fresh agent given only the copied text for ten elements opens the right file each time; Alt-click inside a field still places the caret.

## Phase 5: designs the lab cannot make today

Goal: a desktop feature in light and dark, with overlays, motion and a declared script, can be drawn, tested and exported.

Rules for every item in this phase, from the capability prototype's own review (CAP-11):

- No control markup is inlined into screens, so a built screen stays near its present size.
- A per-frame script loads only when its feature is used.
- The page title still fits at 1280 px.
- The load time of a 200-frame canvas stays within 10% of the template's over alternating runs. The prototype was about 45% slower.

Prototype for all of it: `prototypes/capabilities/system.patch`, probe in `prototypes/capabilities/tools/probe.mjs`.

### 5.1 Device frames
- What: one frame with a size attribute. A screen declares `<html data-lab-device="…">` and its figure uses that unless it names its own. Presets: phone 390×844 (default), phone-small 375×667, phone-large 440×956, tablet 820×1180, desktop 1440×900, desktop-small 1280×800; any size with `data-lab-device="free"` and `--lab-device-w` / `--lab-device-h`. A figure may name another device than its screen, so one responsive screen can stand at two widths side by side; `yarn links` fails only on a device that does not exist. Flow lines look up the frame in a way that covers every device. Choose sheet zoom steps that keep a phone screen's viewport at 390 px: at window widths 1440 and 1500 it measures 389 today. Wireframes stay phone-width; a desktop wireframe kit is not designed.
- Where: `src/_lab/core/tokens.css`, `canvas/canvas.css`, `sheet/sheet.css`, `screen/screen.css`, `screen/viewer.js`, `flows/flows.js`, `scripts/links.mjs`, `CLAUDE.md`
- Why: CAP-1, UX-7, FLD-5, MKT-6
- Size: M. Depends on: 2.6.
- Done when:
  - A desktop screen measures 1440×900 on a canvas, on a sheet and in the viewer, and a free frame 1200×630, over http and `file://`.
  - A phone and a desktop screen in one row fit, open full screen and return.
  - A flow line to a desktop frame ends at its edge.
  - One screen shown in a phone and in a desktop figure lays out at each width. A figure with an unknown device fails `yarn links`.

### 5.2 Theme modes
- What: `theme.css` declares `--theme-modes` and holds each mode's values under `[data-theme="…"]`. A figure or group asks for a mode with `data-lab-mode`. A Mode switch in the header and the viewer overrides it; it is built by script and hidden when fewer than two modes are declared. The lab sets `data-theme` on the screen by message. Explorations variants use the same message for their own themes. The Design System document shows swatches per mode.
- Where: new `src/_lab/mode/`, `core/lab.js`, `screen/chrome.html`, `shell/controls.html`, `src/theme.css`, `src/design-system/parts/`, `CLAUDE.md`
- Why: CAP-4, MKT-10, FLD-15
- Size: M. Depends on: 2.5.
- Done when:
  - A group marked dark renders dark beside a light one.
  - The switch turns every frame and the viewer.
  - The lab's own Light / Dark still never changes a design.
  - A single-mode project shows no switch.

### 5.3 Native overlays count as interactions
- What: treat `[popovertarget]` and `[commandfor]` as "changes the UI" in hotspots, in `yarn links` and in rule 3; light Reset on the `toggle` event; fail when the target id is missing; offer the pattern in the kit's dialog part.
- Where: `src/_lab/hotspots/hotspots.css`, `screen/screen.css`, `screen/interact.js`, `scripts/links.mjs`, `src/components/wf/dialog.html`, `CLAUDE.md`
- Why: CAP-7, MKT-7
- Size: S. Depends on: 2.4.
- Done when: a screen with a popover and a dialog shows dotted hotspots, lights Reset and is listed under "changes the UI"; a missing target fails `yarn links`.

### 5.4 A design may carry a script when it says so
- What: rule 3 becomes: no script in a design unless the page declares it with a marker attribute on the `<script>`. Allowed in every section except wireframes and shared kit parts. `yarn verify` fails on an unmarked script; `yarn links` lists the pages that have one. Links between screens stay `href`, so flow lines and the link map stay true. A screen's scripts run once in full screen: the lab line is the last thing in `<body>`, too late to decide that, so the build inserts one small script at the top of each screen's `<head>`. Rule 3 also says where a script keeps state: under a key of its own frame, because frames of one flow on a canvas share session storage (the parked prototype used `window.name` to tell them apart), and in a way that Reset clears. An edit by the agent resets it. None of this is built, and the run-once part is not confirmed on `file://`.
- Where: `CLAUDE.md` rule 3, `src/_lab/README.md`, `scripts/check.mjs`, `scripts/links.mjs`, `src/_lab/screen/viewer.js`, `chrome.html`, `.posthtmlrc` with a small plugin in `scripts/`
- Why: AGT-12, CAP-13, CAN-9
- Size: M. Depends on: 4.1, D2.
- Done when:
  - An unmarked script in `hifi/` and any script in `wireframes/` fail `yarn verify`; a marked one in `hifi/` passes.
  - A counter in local storage goes up by 1, not 2, per full-screen open.
  - In a sample of two screens, a value typed on the first shows on the second, two frames of the flow on one canvas stay independent, and Reset returns it to the start.

### 5.5 Motion can be slowed, scrubbed and replayed
- What: a Motion control in the header (replay, speed, Full / Reduced) reaching every frame, and a transport in full screen (play, pause, scrubber, speed, loop, copy timings as JSON). It skips animations whose timeline is not a document timeline and labels them as following scroll. Motion drawn by a design's own script (`requestAnimationFrame`) is not slowed or scrubbed; label those screens too. It shows a notice when the reduced-motion preview is partial on `file://`. Replay on arrival is one attribute on the page, not on each figure, and never reloads a screen whose reset is lit. Document cross-document view transitions in `CLAUDE.md` as content CSS, with unique names, a reduced-motion rule and the WebKit `file://` limit.
- Where: new `src/_lab/motion/`, `screen/chrome.html`, `shell/controls.html`, `lab.css`, `CLAUDE.md`
- Why: CAP-3, MKT-2, CAN-13, FLD-15, CAP-14, MKT-9
- Size: L. Depends on: 2.4, 1.2.
- Done when:
  - 0.25× slows every time-based animation in a frame.
  - Scrubbing to 300 ms holds them at the right values.
  - A screen with one scroll-driven and one 400 ms animation shows a total of 400 ms and the scroll-driven one still follows scroll.
  - Panning to a page marked for replay plays its entrance from the start.

### 5.6 `yarn export`: assets leave the lab
- What: specimen boards for icons, logos and app icons, and `yarn export` for SVG, PNG at set scales, favicon, app icon set and Open Graph image; `yarn export --screens <section> [--mode] [--scale]` for store screenshots. It uses the launcher of 2.1 and skips pages that redirect. No MP4.
- Where: new `src/_lab/assets/assets.css`, `scripts/export.mjs`, `test/export.test.mjs`, `package.json`, `CLAUDE.md`
- Why: CAP-5, MKT-5
- Size: M. Depends on: 2.1, 5.1, 5.2.
- Done when:
  - Eight full runs in a row finish without error (2 of 8 failed in the prototype).
  - Each PNG's size read from its header equals element size times scale.
  - A transparent icon has an alpha channel.
  - The `.ico` holds 3 images.

## Phase 6: finding and presenting

Goal: any screen is two keystrokes away, a sheet can be navigated, and a flow can be presented from the keyboard. Wait for the real round after phase 3 before starting; its results may reorder this phase.

### 6.1 Find
- What: step 1, `/` and Cmd/Ctrl+K open a find box over the groups, screens and boards of the current page, on canvases and sheets; a choice sets `location.hash`. Step 2, the build writes the output of `yarn links --json` as a classic script loaded when the box first opens, and results from other pages open that page at the screen. In dev the box searches the current page only.
- Where: new `src/_lab/canvas/find.js`, `canvas.html`, `sheet/sheet.html`, `canvas.css`, `core/lab.js`, `scripts/build.mjs`. Prototypes: `prototypes/capabilities/system.patch`, `prototypes/ux/mkindex.mjs`.
- Why: UX-1, MKT-11, CAP-8
- Size: M. Depends on: 2.3, 2.6.
- Done when:
  - On a page with 100 screens, the key, part of a name and Enter land on the screen, from `file://`, from a sheet and with focus inside a screen.
  - A second jump to a page already visited lands on its target.
  - Typing in a field of a screen does not open the box.

### 6.2 Sheets get the Groups list
- What: build the list on sheets from `.lab-sheet-section[id]`, reuse `toc.js` and its switch, mark the section in view and put its id in the address.
- Where: `src/_lab/toc/toc.js`, `sheet/sheet.html`, `sheet.js`, `sheet.css`
- Why: UX-6
- Size: M. Depends on: 2.3.
- Done when: a sheet with 11 sections lists 11 rows, a click lands on the section and the current row follows the scroll.

### 6.3 Big canvases open readable and stay on the same screen
- What: when the fit would be under 12%, open on the first group and keep Shift+1 for the whole canvas; update the three places that say "opening a section fits it". Save the screen nearest the centre by its file name (group title second, id third) with an offset, and restore from it when it still exists.
- Where: `src/_lab/canvas/canvas.js`, `CLAUDE.md`, `README.md`
- Why: UX-5, CAN-11, PERF-3
- Size: M. Depends on: 2.2.
- Done when:
  - A 60-screen canvas opens with names visible.
  - After a group is added above and the page reloaded, the same screen is at the centre.
  - Once: measure with `prototypes/build/bench/page-load.mjs` whether opening on one group loads fewer frames; that is expected and not yet measured.

### 6.4 Presenting
- What: the opening page's screen order goes to session storage; the viewer gets previous and next with "3 of 14", arrow keys and Escape back to the gallery; `?present` hides the bar, the title and hotspots. Keys pressed inside the screen are passed up, except in fields and focused controls. On a phone the bar collapses to one 44 px button.
- Where: `src/_lab/screen/viewer.js`, `bridge.js`, `screen.css`, `core/lab.js`
- Why: UX-9, UX-8
- Size: M. Depends on: 2.3, 2.4.
- Done when: open the first of four screens, press right three times, then Escape: the canvas shows the same view as before; at 390×844 every link in the sample screens is fully reachable.

### 6.5 Keyboard and kit accessibility
- What: toolbar and Groups list before the canvas world in tab order; far-zoom names hidden from focus; reset buttons named "Reset <screen>"; a real button inside the group title; radios in a radiogroup move with arrow keys and are one tab stop, fixed once in `interact.js`. In the kit: 44 px touch areas by pseudo-element, darker edges and placeholders, the nav title as a heading. The kit field stays drawn and gets its semantics fixed.
- Where: `src/_lab/canvas/canvas.js`, `canvas.css`, `toc/toc.js`, `screen/interact.js`, `src/components/wf/`, `src/styles.css`
- Why: UX-13, UX-14
- Size: M. Depends on: 2.2, 2.4.
- Done when:
  - Axe passes on `round-kit.html`.
  - A test measures every control on it at 44 px or more.
  - Arrow keys move the kit's segmented control.

## Phase 7: scale

Goal: a lab of several hundred screens builds and reloads quickly, and an edit reloads only what it changed. Start when the first real round shows the need (D8), or when a project's cold build passes 30 s; one existing project is at 52 s. It may run before phase 6.

### 7.1 The lab owns its build and dev server
- What: replace `parcel build` and `parcel serve` with the lab's own script: the same posthtml plugins and `@tailwindcss/postcss`, `dist/` mirrors `src/`, hashed CSS and JS, media copied, a failure on any reference that resolves nowhere. The dev server keeps one event stream per top page and relays changes to its frames, so only the edited page, and the pages that include an edited part, reload, and stylesheets are swapped in place. 2.7 stays: the edited screen still reloads. Decide module scripts first: a classic-scripts rule, or esbuild as one dev dependency. Before starting, run the same comparison with a maintained tool (Vite, 11ty or Astro); none was tried. Then remove `fix-nested-urls`, the `@lezer/lr` pin, the `global` shim and the query-string rule of 2.6.
- Where: rewrite `scripts/build.mjs` and `scripts/dev.mjs`, tests, `package.json`, all three docs. Prototype: `prototypes/build/spike/`.
- Why: PERF-4, PERF-5, CAN-2, CAP-15, OPS-15
- Size: L. Depends on: 2.1, D8.
- Done when:
  - `prototypes/build/spike/equiv.mjs` exits 0 on the template.
  - `yarn smoke` passes on its output.
  - The tests of 1.2 and 1.3 pass on its output.
  - A link with `?state=2` builds.
  - Two clean builds give identical file lists.
  - A release frozen from the Parcel build still shows its screens as Approved.
  - `prototypes/build/bench/dev-rebuild.mjs` shows one document reloaded after one screen edit.

## Decisions for the owner

| | Decision | Recommended default | Blocks |
| --- | --- | --- | --- |
| D1 | A browser as a dev dependency | Yes: `playwright-core`, used by smoke, shot and export, with Chromium installed by one command per machine. Never inside `yarn build`, so a deploy needs no browser. | 2.1, 4.2, 4.3, 5.6 |
| D2 | Scripts in designs | Allowed with a marker, everywhere except wireframes and kit parts. Real prototypes already use scripts, and the lab's motion and prototyping uses need them. | 5.4, one rule of 4.1 |
| D3 | Embedding in Notion | Off by default. Real access control comes first; an embed is added per project after one has been tested behind the login. Nobody has tested that yet. | 1.6, 0.2 |
| D4 | The password screen | Remove it from the template once 1.7 is in the README. It hides a page the server has already sent, and removing it also removes CAN-12 and UX-3. Keep it only as a labelled curtain for personal projects. | 1.6 |
| D5 | Where a client opens releases | At their own address with their own access list, never under the live lab. A client who can open the live lab can open unfinished work. | 3.5 |
| D6 | Permission rules for system files | Ship the hook and the notice of 4.1 in the template. Add "ask before editing `src/_lab`" rules in each project, not in the template: unattended runs deny such prompts, and workbench work happens in the template. | part of 4.1 |
| D7 | Who can merge an approval | A person, on a protected branch, with agents on a separate account. A one-person project needs that account or a second person. Protected private branches need a paid plan. | 3.2 |
| D8 | The build tool | Keep Parcel 2 with the guards of phase 1 and add 2.7. Decide on replacing it after the first real round, from two things noted in that round: how often an agent's edit interrupted the designer with 2.7 in place, and how long `yarn dev` took to start. Known so far: the lab's own script built the template to the same pages, fixed three Parcel-only bugs on a test page and reloaded one document instead of about 55. It has no tests, its dev server ran on two labs, it copies module scripts unbundled, and no maintained tool was compared. Do not wait for Parcel 3, which is an alpha. | the scope of 1.3, the query rule of 2.6, 7.1; decide before phase 1 |
| D9 | Values carried between screens in a prototype | Marked scripts with the state rules of 5.4, not the prototype's own attributes: those add a small language to the markup. Choose the attributes if designers are to build stateful flows without any script. | 5.4 |

## Judgements made in this plan

- Release and review before agent tools and new design abilities. They depend only on phases 0 to 2, and readiness for client work depends on them. A desktop or two-theme first feature pulls 5.1 and 5.2 forward.
- Parcel now and later. The verifier lists eight findings that exist only because of Parcel (OPS-1, OPS-5, OPS-9, OPS-10, OPS-11, PERF-7, PERF-8, PERF-10); CAN-1, CAN-2, PERF-5, AGT-1 and CAP-15 are Parcel's too. Each has a small guard except two: every HTML edit reloads every open frame (2.7 softens it), and two clean builds name shared files differently (CAP-15), which the comparison of 3.2 has to tolerate. In the re-run, with other work on the machine (load 11 to 17), 2,400 synthetic screens built in 31.4 s and 1,770 MB with Parcel and in 3.1 s and 248 MB with the spike. On the verifier's kit-built wireframe labs the gain was 1.8 to 3.8 times. The spike has no tests and copies module scripts unbundled. So: guards now, replacement as its own phase behind the smoke test.
- State shared between screens (CAP-2). Parked, and the owner's call (D9). It works apart from one bug, but it adds a small language to the markup. Existing projects carry no state between screens, which proves little, since the lab's rules forbid scripts. A marked script (5.4) covers complex prototypes. Revive the attributes when two prototypes each hand-write state code in a marked script.
- Scripts in designs. Rule 3 as written bans what the lab is used for. A marker keeps the default strict and makes every script visible to `yarn verify` and `yarn links`.
- Browser dependency. Accepted for tools a person or agent runs, refused for the build.
- Stills on the canvas (PERF-3). Rejected: below the zoom where a fitted canvas opens, clicks, hotspots and flow lines would disappear, and the build would need a browser. Unloading far frames saved 15 to 25% in the verifier's run and lit the reset button on every unloaded screen, so it waits for a test on real screens.
- Notion embedding against access control. Access control wins. Until one embed is tested behind a login, a lab is either private or embeddable.
- Review and approval before a real round. Phase 3 and no more: release, approve or refuse, derived status, one Review page, one address for the client. Pictures, pins, filters and a comment service wait for what the first round shows.
- Keeping `CLAUDE.md` short. A rule a check enforces shrinks to one line, a recipe a command replaces shrinks to one line, feature documentation goes to the workbench map, and a size check holds the line (4.6).

## Rejected

- A template-to-project update command, version file and changelog (FLD-3). The owner does not want sync.
- A second approval store with approval per screen (the `approved/` folder of LIB-1, the canvas marks of LIB-9). An agent could clear its own alarm with one command.
- Source-hash comparison for status (the GOV-1 prototype's method). It showed Approved on screens that had changed.
- Stills on the canvas (PERF-3 step 2) and joining screen scripts into one file (PERF-9: 2,700 fewer requests changed load time by 0.1 to 0.3 s of 5.4 s).
- Skipping unmodified pages in the URL fixer (PERF-8). It would turn a failed build green.
- Disabling Reset while unlit (part of UX-15). It contradicts CAN-10.
- `yarn verify` inside `yarn build` (part of AGT-2).
- Counting a part's locals (LIB-10). No failure was traced to parts with many of them.
- One `logic.js` per section (CAP-13 as proposed). Scripts in real use are per screen or per variant.
- An automatic matcher between lab parts and code (PAIR-3), a pairs lock file (PAIR-5), a generated lab index (PAIR-9), a file-hash drift report (LIB-7), and the six-screen trial (PRC-8), which would hit the same ceiling as the 25 runs already done.
- A real `<input>` in the kit's text field (part of UX-14). The part is drawn on purpose.
- From the market lens: drawing tools, a built-in agent, an MCP server for the lab, a keyframe editor, branching inside the tool, a move to a component workshop tool, animation runtimes in the template, a second token file.
- From the governance lens: accounts or roles inside the lab, a comment service, approval per screen, an agent that acts on client comments, AI-written change summaries, electronic signatures.

## Deferred, with what would bring each back

| Finding | Deferred part | Bring back when |
| --- | --- | --- |
| PERF-3 | Unloading far frames | A page passes 2 GB or scrolls badly after 6.3 (one existing sheet reaches 2.4 GB); prototype on real screens with the `gallery.js` change first |
| PERF-7 | Stack-size flags and a warning for deep link chains | A build fails with `internalBundleGraph != null`; it needs a chain of over 700 links and the deepest real one is 45 |
| PERF-11 | A media size limit | The host refuses a file (its limit is 25 MiB) or a page loads slowly because of one |
| CAP-2 | Prototype state attributes | D9 is decided for attributes, or two prototypes each hand-write state code; fix the Back-after-Reset bug first |
| CAP-9, PAIR-4 | Token export, token join per theme | A native app, or a code-first product whose tokens must be compared by tool |
| MKT-5 | MP4 export | Someone asks; frames are not repeatable enough to test by bytes |
| MKT-8, GOV-10 | Contrast and reduced-motion rules in `yarn verify`, contrast shown beside a release | `CLAUDE.md` states the rule; a pass must not be presented as conformance |
| MKT-12 | Live token tuning | A designer asks for it |
| UX-7 | A size switch in the viewer | After 5.1 has been used |
| UX-10, CAP-12, MKT-3 | Stored notes, pins, hover measurement | 4.7 has been used and proved too little |
| UX-11 | A compare page for two addresses | After 4.3 and 3.3 have been used |
| LIB-2 | Reports of copied and repeated markup | A new project shows copies; 18 of the 96 hits in the tuning set were false |
| LIB-5 | A `deprecated` mark on a part, a Components table generated from part headers | A replaced part stays in use because nobody noticed; parts carry a "use it for" line |
| PAIR-1, PRC-4 | A script that lists pairs and checks them | A second release of a built feature exists and someone asks which components it affects. It must fail on a comment it cannot parse and say "no link recorded", never "not built" |
| PRC-7 | Lab screen beside product screen | Two screenshots in the pull request are not enough |
| GOV-2 | Large archives stored outside the repository | A release is too large to commit |
| FLD-9 | A limit on the total size of files added in one change | The owner sets the limit |
| OPS-7 | posthtml-parser 1.0 | The release of 2026-12-23 has settled |
| OPS-14 | Null checks in the typecheck (51 errors) | A null error reaches a user, or with 7.1 |
| OPS-15 | The move off Yarn 1 | Its audit endpoint stops answering, or with 7.1 |

## Prove on a real project before building more

1. One review round with a designer who does not use git, a product owner and one client reviewer: release, Review page, message, approval merged by a person. Record whether each could finish without a terminal, whether every status mark was true, and whether the plain-word reasons were enough without pictures. Also note how the designer starts the agent and sees its work, how often an edit interrupted them, and whether the approved release can be reached from the shipped screen in two steps. No real person has used any of this.
2. The host's access control on a real deploy, and one embed behind it if embedding is wanted.
3. One new desktop feature of an existing product, in light and dark, code first: how many edits by hand `theme.css` needed to stay equal to the product's tokens (that number decides whether an import is worth building), and how often a `mirrors:` line was checked.
4. `yarn verify` on a real project: count false alarms, the token rule first.
5. Fresh agents on five typical tasks with the short `CLAUDE.md` and the new commands, against today's, several runs each.
6. Memory on a canvas of real screens before any frame unloading. The 100-screen figure comes from one sheet of one project.
7. A person who has not seen the audit sets up a client project from the README alone (1.7).
8. A real trackpad, Safari, a phone and Windows. Every browser result in the audit is headless with synthetic input, on macOS.

## Where each finding went

Item numbers refer to this file. "D" is the deferred table, "R" the rejected list.

- CAN: 1→2.2 · 2→2.7, 7.1 · 3→2.4 · 4→2.3 · 5→2.2 · 6→2.2 · 7→2.4 · 8→2.4 · 9→5.4 · 10→2.4 · 11→6.3 · 12→1.6 · 13→5.5 · 14→2.4 · 15→2.4 · 16→2.3
- UX: 1→6.1 · 2→2.3 · 3→1.6 · 4→2.5 · 5→2.2, 6.3 · 6→6.2 · 7→5.1, D · 8→2.5, 6.4 · 9→6.4 · 10→4.7, D · 11→4.3, D · 12→2.5 · 13→2.2, 6.5 · 14→6.5, R · 15→2.5, R
- PERF: 1→1.1 · 2→1.1 · 3→6.3, D, R · 4→7.1 · 5→2.7, 7.1 · 6→1.2 · 7→D · 8→1.3, R · 9→R · 10→1.1 · 11→D · 12→2.2
- OPS: 1→1.3 · 2→2.1 · 3→0.2, 1.6 · 4→1.6 · 5→1.4 · 6→1.5 · 7→1.4, D · 8→1.1 · 9→1.1 · 10→1.3 · 11→2.6 · 12→2.6 · 13→1.5, 1.7 · 14→D · 15→7.1, D
- FLD: 1→0.1, 1.7 · 2→1.2 · 3→R · 4→1.1 · 5→5.1 · 6→1.3, 2.6, 4.1 · 7→4.2 · 8→0.2, 1.6, 1.7 · 9→4.2, D · 10→4.1, 4.6 · 11→2.4 · 12→2.4 · 13→2.6 · 14→4.4, 4.6 · 15→5.2, 5.5
- AGT: 1→1.1 · 2→4.1, R · 3→4.2 · 4→2.4 · 5→4.1 · 6→4.3 · 7→4.4 · 8→4.1 · 9→4.6 · 10→1.5 · 11→2.6 · 12→5.4 · 13→1.1
- MKT: 1→1.2, 4.1 · 2→5.5 · 3→4.7, D · 4→4.3 · 5→5.6, D · 6→5.1 · 7→5.3 · 8→4.1, D · 9→5.5 · 10→5.2 · 11→6.1 · 12→D
- CAP: 1→5.1 · 2→D · 3→5.5 · 4→5.2 · 5→5.6 · 6→1.2 · 7→5.3 · 8→2.3, 6.1 · 9→D · 10→2.2 · 11→phase 5 rules · 12→4.7, D · 13→5.4, R · 14→5.5 · 15→3.1, 7.1
- LIB: 1→3.2, R · 2→4.6, D · 3→4.1 · 4→4.5 · 5→D · 6→3.4 · 7→3.4, R · 8→4.6 · 9→3.2, 3.3, R · 10→R · 11→4.3, 3.2
- GOV: 1→3.2, R · 2→3.1, 3.5, D · 3→3.3 · 4→0.2, 3.2 · 5→4.6, 3.3 · 6→0.2 · 7→0.2, 1.7, 3.5 · 8→0.3, 1.7 · 9→3.1, 3.4 · 10→1.7, D
- PRC: 1→3.4 · 2→3.4 · 3→3.4 · 4→D · 5→3.4 · 6→3.4 · 7→D · 8→R
- PAIR: 1→D · 2→3.4 · 3→R · 4→D · 5→3.1, R · 6→3.4 · 7→3.4 · 8→3.4 · 9→3.1, R · 10→3.4
