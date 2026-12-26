# Field evidence: what eight forks teach

The forks prove the template's design: they changed little of `src/_lab`, and those changes merge back cleanly. Two problems need action before anything else. A project copied from the template keeps the public template as its git push target, so a push can publish project work. And `yarn build` silently breaks scroll-driven animations in every browser, which one line in `package.json` fixes. Forks also keep solving the same needs separately (desktop frames, screenshots, a safe dev server) because there is no way to send a fix back or receive one. A copy-based `lab:update` script, prototyped here, fits seven of the eight forks well.

Forks are called A–H. All ports below were applied together in a clone of the template: lint, typecheck, 44 tests, links, format check and build pass. The prototype is `prototypes/ports/upstream.patch` (23 files, all ports and the update script). `lab-update.mjs` and `lab.json` in it still need `yarn format`.

## Findings

### FLD-1 · A copied project would push its work to the public template repo
High (verifier) · S · remotes checked, push not tried

A project made by cloning the template keeps the template's public address as its `origin`. Nothing warns before a push publishes project work. No leak was found.

**Fix.** In each project: `git remote rename origin template`, then `git remote set-url --push template DISABLED`, then add the project's own private remote. In the template: a "Start a project" recipe in README.
**Check.** `git remote get-url --push origin` in each project is not the template's URL.

### FLD-2 · The production build removes scroll-driven animations
High · S · reproduced

- With no `browserslist`, the build folds `animation: in linear both; animation-timeline: scroll()` into `animation: linear both in scroll()`. That is invalid CSS, so the whole animation is dropped. [MDN](https://developer.mozilla.org/en-US/docs/Web/CSS/animation-timeline): a timeline "cannot be set via `animation`".
- Computed `animation-name` for the source CSS is `in` in Chromium 161, WebKit 27.2 and Firefox 162. For the built CSS it is `none` in all three.
- Six forks use `animation-timeline`: 1,029 declarations in 143 CSS files. Builds already on disk hold 61 broken shorthands (C 50, E 8, B 3). E found it and worked around it by moving the timeline into a second, more specific rule.

**Fix.** Add to `package.json`: `"browserslist": ["last 2 Chrome versions", "last 2 Safari versions", "last 2 Firefox versions"]`. The build then keeps the two properties apart, and the animation runs in all three browsers.
**Check.** Add a test that builds one such rule and asserts no `animation:` value in `dist` contains `scroll(` or `view(`.

### FLD-3 · There is no way to update a fork
High · M · prototyped

There is no version, changelog or update command. D shows the result: its `scripts/` match a newer template than its `src/_lab/`, so someone copied part of an update by hand.

| Option | Measured or known | Verdict |
| --- | --- | --- |
| `git merge` from the template | Three share history, with 0, 0 and 4 conflicting files. The other five (unrelated histories): 19–35 conflicting files each, and 40 of the template's placeholder design files come in | Works for three forks, and needs the remote that causes FLD-1 |
| `git subtree` | By reading: it syncs one folder. The system is `src/_lab` plus `scripts`, `test` and root configs | No |
| Published package | By reading: pages use `../_lab/…` script paths and `<include src="_lab/…">` resolved from `src/`. Forks also edit system files (A, C, D and G added sections to `sidebar.html`) | No |
| Copy-based script with a version stamp | Conflicting files: F 0, H 0, B 1, E 2, D 3, C 4, G 4, A 8 | **Yes** |

The prototype, `scripts/lab-update.mjs` (under 70 lines, no dependencies), compares three versions of each system file: the template this lab started from, the template now, and the file here. Unchanged files are replaced, fork-only changes are kept, and the rest go through `git merge-file`. The stamp and the list of system files are in `lab.json`. For a fork with no stamp it picks the closest template commit. [Copier](https://copier.readthedocs.io/en/stable/updating/) updates projects on the same principle.

End-to-end on a scratch copy of D (356 screens): 18 files updated, 4 added, 3 conflicts resolved, design files byte-identical. Lint, typecheck, tests, links and build pass. The format check fails on the unformatted prototype script and on design CSS outside the update.

**Fix.** Ship the script, `lab.json` and a `CHANGELOG.md` (one entry per version, with any manual step). Tag releases. Leave `CLAUDE.md`, `README.md` and `src/styles.css` out of the file list, because every project edits them; the changelog names what to copy. The changelog is a new doc file, so the "three files" rule needs that exception.
**Check.** Run without `--write` in each fork, then `--write` on a branch and run the gates.
**Depends on** FLD-1.

### FLD-4 · `yarn build` breaks a running `yarn dev`
High · S · reproduced

- Both write `dist/`. In the test the build exited 1, and the dev server then served two of three probed pages without a stylesheet. An edited page recovered; an untouched one stayed broken.
- Three forks built workarounds. E: a restart loop with a separate output and cache folder. B: the same separation in a start script. C: `--watch-dir src`, after file events from `dist` crashed the dev server.

**Fix.** `"dev": "parcel --watch-dir src --dist-dir .dev/dist --cache-dir .dev/cache"`, with `.dev/` in `.gitignore`, `.prettierignore` and the ESLint ignores. Then remove the "never run both" warnings.
**Check.** Done in the clone: with dev running, the build exits 0, all three pages keep their CSS, and HTML and CSS edits are still served.

### FLD-5 · Desktop frames were solved four different ways
High · M · ported and tested

B and G share one solution (1280 × 800 `.desktop-frame`). E has another (1440 × 900, set by a message from the screen), F overrides the phone's size variables, and C has its own 1440 × 960 kit classes.

**Fix.** Port B's version: `canvas/canvas.css`, `core/tokens.css`, `screen/screen.css`, `screen/viewer.js`, `sheet/sheet.css`. The screen declares `<html data-lab-device="desktop">` and its figure uses `.desktop-frame > iframe.desktop-screen`. The frame has its size before the page loads, unlike E's. The port adds a `yarn links` check that fails when a desktop screen sits in a phone frame. Make the size a named set (1280, 1440, tablet), because forks need all three.
**Check.** Tested over http and `file://`: the page inside measures 1280 × 800 on the sheet and in the viewer.

### FLD-6 · Unrendered template code ships with every gate green
Medium · S · reproduced

A part that contains `{{ }}` or `<each>`, included with no body, is never evaluated, so the page shows the raw code. Build and `yarn links` both pass. Built pages on disk contain it in F (1 page) and C (6 pages).

**Fix.** `scripts/fix-nested-urls.mjs` fails the build when a page still has `{{`, `<each>` or `<if>` outside code, scripts and comments. `yarn links` reports it per screen. Add the rule to CLAUDE.md: give such an include `{}` as its body.
**Check.** Two new tests pass. Across 4,642 built fork pages the check flags only those 7.

### FLD-7 · Every fork that takes screenshots built its own browser tooling
High · L · by reading

- B, C, E and G each have capture scripts. Most import a browser helper from a personal skill folder by absolute path. B's and E's also have session-specific temp paths written in, so they stop working when that session ends.
- B and G each added a lock after the same crash, when leftover headless browsers piled up. They wrote two different locks.
- B also wrote a motion proof tool: it pauses every animation, steps through it, and checks the loop seam and reduced motion.

**Fix.** One `yarn shot <screen|section>` in the template: whole page or first viewport, phone or desktop, with overflow and broken-image facts, one browser at a time, and guaranteed cleanup. Then `yarn shot --motion`, based on B's `motion.mjs`. Both need a browser dependency, which is the owner's decision.
**Check.** Kill the command mid-run: no browser process is left.

### FLD-8 · A copied project inherits the gate password and the Worker name
Medium · S · by reading

- The template ships a working password hash (`src/_lab/gate/gate.js:16`) and a fixed Worker name. Nothing asks a new project to change either.
- Deploying two projects with the same Worker name to one account would overwrite the first.

**Fix.** `yarn lab:init` sets both. The template ships no working password: with an empty hash the gate says it is not set up. For real protection use the host's access control, because the gate runs in the page.
**Check.** A test fails when the Worker has a project name but the hash is still the template's.

### FLD-9 · Captures and generated files make repositories huge
High · S · measured

| Fork | Tracked process and proof images or video | Note |
| --- | --- | --- |
| B | 21,139 files, 5.5 GB | `.git` is 4.5 GB after 3 commits |
| A | 667 files, 286 MB | plus a 34 MB generated JSON file in `src/` |
| G | 633 files, 94 MB | `.git` is 1.1 GB |
| E | 84 files, 39 MB | |

The template never says where working files go, so each fork chose a place and committed everything.

**Fix.** Name one folder, `process/`, for briefs, logs and tools, and ignore `process/**/shots/` and `.dev/`. Add a CI step that fails on a new tracked file over 5 MB. Shrinking B's history needs a history rewrite, which is the owner's decision.
**Check.** `git check-ignore process/x/shots/a.png` prints the path.

### FLD-10 · CLAUDE.md turns into a project diary
High · S · measured

The template's file is 15.8 KB. It has grown to 52.2 KB in G, 29.6 KB in C (as `AGENTS.md`) and 25.5 KB in A. Most of the growth is round-by-round history under "Current state", and every agent session loads it. The rule against new doc files leaves the history nowhere else to go.

**Fix.** Limit "Current state" to about ten lines: what is chosen, and where to continue. Allow one `process/LOG.md` for history, which agents read only when asked. Add a test that fails above 20 KB.
**Check.** The test passes in the template and fails on G's file.

### FLD-11 · Dragging lags in a design with smooth scrolling
Medium · S · reproduced, fixed

With `scroll-behavior: smooth` in a design, a 300 px drag ended 164 px behind the pointer. C's fix turns smooth scrolling off during the drag, and the lag drops to 0 px.

**Fix.** Port C's `src/_lab/screen/drag-scroll.js` (4 lines).
**Check.** `repro.mjs` in the prototype folder.

### FLD-12 · `?bare` still shows the lab's bar
Medium · S · reproduced, fixed

`?bare` is described as the raw page, but the 420 × 32 px bar stays on top of the design. Capture tools in B, E and G hide it with their own CSS.

**Fix.** Port A's change to `screen/viewer.js`: no viewer and no bar with `?bare`.
**Check.** The bar's computed `display` is `none`.

### FLD-13 · `yarn links` rejects valid frames
Low · S · reproduced, fixed

A frame that opens a screen in a state (`screen-home.html#vt=2`) fails as "not a screen of this section". A frame named by its whole title fails when the title contains "·".

**Fix.** Port G's and D's one-line changes to `scripts/links.mjs`. One new test covers both.

### FLD-14 · Projects outgrow the five sections
Medium · M · part ported

- A has had 40 sections over its life and edited `sidebar.html` in 42 of its 212 commits. G has 10 sections.
- The same kinds return: branding or logo (C, D, G), emails (A, G), splash (A, G), store images (A, G), websites (A, B, G).

**Fix.** Port A's labelled sidebar groups (`shell/shell.css`) and a general form of its test: every section has one link, and every link opens a section. Then write one recipe each for branding, emails, store images and websites in CLAUDE.md. Do not add empty sections to the template.
**Check.** The test fails when a section folder has no link.

### FLD-15 · Theme switching and motion replay belong in the lab
Medium · M · ported and tested

- **Themes.** G has a switch per variant and D a Day / Night switch; A has a four-theme switch in its library. G's version is general: one message, one small script, `#vt=2` in a link.
- **Motion.** On a sheet, entrance animations play when a frame loads, before it scrolls into view. C replays a screen when it arrives.

**Fix.** Port G's `variant-theme.js` with its `sheet.js`, `viewer.js`, `lab.js`, `chrome.html` and `sheet.css` changes. Port C's replay as an opt-in, `data-lab-replay` on the sheet, because each replay reloads a frame.
**Check.** Tested over http and `file://`: the theme reaches the screen, and a screen reloads once on arrival without lighting its ↺.

## Gotchas to add to CLAUDE.md

- `url(x.svg)` inside a CSS custom property fails the build (reproduced). C records that in dev it takes down every page, and that `url(/src/…)` works. That form failed here with a minimal SVG file, so test it with a real image before writing it down.
- An include whose part has expressions needs `{}` as its body (FLD-6).

## Checked and fine

- The system and content split holds. F changed no system files, H and D almost none, and the update left D's design files untouched.
- A's change that skips HTML comments in `fix-nested-urls.mjs` is not needed: the template's build strips comments.
- CI: A and C removed the workflow, C to save Actions minutes. Local gates must stay enough on their own.

## Incident during this audit

One command ran against a real project instead of a copy and changed five system files. They were restored from that project's last commit at once and checked: nothing was lost.

## Not covered

- A's 25 inventory and library scripts were listed, not reviewed. They tie the lab to one app's source.
- The update was run end to end on D only. The other forks were tested on their system files.
- No fork's canvas was opened in a browser, and no push or deploy was tried.
