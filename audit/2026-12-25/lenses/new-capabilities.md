# New capabilities

The lab draws phone screens that link to each other, and little else. A desktop page, a dark variant, a basket count, a slowed animation, a logo export and a link to one frame all needed workbench changes, and the forks made those changes themselves, each differently. A prototype in a clone adds devices, theme modes, prototype state, a motion stage, asset boards with `yarn export`, deep links with find, and `yarn tokens`. It behaves the same in Chromium, WebKit and Firefox, from `file://` and over http, and every gate passes. It is not ready to merge as it stands (CAP-11), and it turned up two template bugs on the way (CAP-6, CAP-10).

## How it was tested

The prototype is one patch on commit 29572c6: about 1,990 lines added and 20 removed, 224 of them tests. Applied to a fresh clone it passes lint, typecheck, format check, 48 tests (36 old, 12 new), build and `yarn links`.

A probe script drove a five-screen shop flow, a dark group, a desktop page and a brand board in Chromium 161, WebKit 27.2 and Firefox 162 (Playwright 1.66.1). It ran against the unmodified workbench first, then against the prototype. "Baseline" below means the unmodified workbench with the same probe designs.

Everything is in the audit scratch folder, which a reboot can clear. Copy the patch out before relying on it.

- Patch: `prototypes/capabilities/system.patch`
- Probe designs: `prototypes/capabilities/probe-content.patch`
- Probe and results: `prototypes/capabilities/tools/probe.mjs`, `prototypes/capabilities/probe-file.txt`, `prototypes/capabilities/probe-http.txt`
- Screenshots: `(audit scratch folder, not kept) work/new-capabilities/shots/`

## What blocks each job today

| Job | Tried on the baseline | Result |
| --- | --- | --- |
| Wireframes | The Sample package | Nothing missing. Not probed further. |
| Hi-fi, concepting | A 1440-wide web page on the canvas and full screen | Shown in a 390×844 phone frame |
| Hi-fi | The same screens in dark next to light | No theme reaches a frame; needs duplicated screens |
| Prototyping | Add to basket twice, open the basket | Badge stays hidden, basket says empty |
| Prototyping | A "paying" screen that moves on by itself | Stays there |
| Prototyping | A filter sheet with `popover` | Opens, but no hotspot, ↺ not lit, `yarn links` says "does nothing" |
| Motion | Slow, scrub, replay, reduced motion | No controls |
| Icons, branding | A mark on light, dark and transparent grounds, exported | No boards, no export; the build drops stroke attributes |
| Review | A link to one frame; find a screen by name | Hash ignored; no search |
| Hand-off | Tokens as JSON or native code | None |

## Findings

### CAP-1. Screens come in one size
High, M, feature. Blocker reproduced; prototype tested in all three engines.

- **What happens:** every frame is 390×844. A desktop page is squeezed into a phone, on the canvas and full screen.
- **Evidence:** `src/_lab/core/tokens.css:16-19` holds one device. Forks B, E and G each added `<html data-lab-device="desktop">` with their own lab CSS (365, 16 and 7 uses). Forks A, C and F carry other `--lab-device-w` values. Six of eight forks solved this alone.
- **Contract:** the screen says what it is drawn for, `<html data-lab-device="desktop">`. Its figure repeats it, `<figure class="lab-screen" data-lab-device="desktop">`. Presets: `phone-small` 375×667, `phone-large` 440×956, `tablet` 820×1180, `desktop`. Any other size: `data-lab-device="free" style="--lab-device-w: 1200px; --lab-device-h: 630px"`. No attribute means the phone. `yarn links` fails when the figure and the screen disagree.
- **Files:** `core/tokens.css` and `scripts/links.mjs`, about 35 lines. No script in the workbench changed: the viewer already reads the two variables.
- **Tested:** desktop frame 1440×900 on the canvas; full screen 1440×900 scaled to 0.95; free frame 1200×630.
- **Remains:** make `desktop` 1280×800, the size the three forks already use, and add `desktop-large` 1440×900. Add 393×852 and 402×874 for store screenshots (CAP-5). Wide frames on an Explorations sheet were not tested. No browser-bar chrome.
- **Risk to forks:** B, E and G use the same attribute with their own CSS. Their rules win until they drop them, then the template's size applies.

### CAP-2. A prototype cannot remember anything between screens
High, M, feature. Blocker reproduced; prototype tested in all three engines.

- **What happens:** a control can flip `aria-pressed`, and a link can open a screen. A count, a typed name or a choice cannot travel to the next screen, and nothing happens after a delay.
- **Evidence:** rule 3 forbids scripts in a design, yet HTML files with `<script` outside `_lab`: Fork A 2,120, C 198, E 6, B 5, D 1. Baseline: two taps on Add leave the badge hidden and the basket empty.
- **Contract:** five attributes, no script.
  - `data-proto-set="basket+=1"`: also `key=value`, `key-=n`, `key=!key`, several joined with `;`.
  - `data-proto-text="basket"`: the element shows the value.
  - `data-proto-show="basket>0"`: `key`, `!key`, `== != > >= < <=`, joined with `&&`. No `||`.
  - `data-proto-bind="name"`: on a field, an `aria-pressed` button or a radiogroup.
  - `data-proto-delay="1600"` on `<a href>`: follows the link by itself.

  Until a key has a value, the markup shows as written, so the static design stays the source. State belongs to one frame and is kept in `window.name`, which survives navigation inside the frame and works from `file://`. ↺ Reset loads the screen with `?lab-reset`, which clears it. There is no `eval`.
- **`yarn links`:** validates the grammar with the same parser the screens run, fails on a key that is read but never set in the section, and prints `⇄ state: sets … · shows …` and `(by itself after N ms)`.
- **Files:** new `screen/proto.js` (181 lines); `core/lab.js`, `canvas/gallery.js`, `screen/viewer.js`, `hotspots/hotspots.css`, `screen/screen.css`, `scripts/links.mjs`. About 300 lines plus about 100 of tests.
- **Tested:** Add twice shows "2"; the basket says "2 items in your basket"; a typed name appears on the last screen after the delay; ↺ returns the badge to hidden. The unit tests caught two grammar bugs, both fixed: `basket-=1` read as a key named `basket-`, and `||` was accepted.
- **Remains:** lists (add this item, not just a count) are out of scope; a state screen covers them. By reading: a link to an outside site would carry `window.name` with it, so clear it on such links.
- **Risk to forks:** none unless a fork's own script uses `window.name`. The lab leaves a foreign value alone, and state is then not kept.

### CAP-3. Motion can only be watched at full speed, once
High, M, feature. Blocker reproduced; prototype tested in all three engines.

- **What happens:** an animation plays when a frame loads. To see it again you reset the frame. You cannot slow it, step through it, loop it or see the reduced-motion version without changing the OS setting.
- **Evidence:** CSS files with `@keyframes` outside `_lab`: Fork B 158, C 109, D 62, A 36. Files that mention reduced motion: C 248, B 179, D 59, A 19.
- **What it adds:** a Motion control in the header (replay, 1× / 0.5× / 0.25× / 0.1×, Full / Reduced) that reaches every frame. Full screen gets a transport once the screen reports an animation: play / pause, replay, scrubber, time, speed, Once / Loop, Full / Reduced, and Copy timing, which copies each animation's target, delay, duration, easing, fill and keyframes as JSON. It drives what the design already has through the Web Animations API. A design needs no markup.
- **Files:** new `screen/motion.js` (205), `motion/host.js` (99), `motion/toggle.html`, `motion/motion.css`; `lab.css`, `core/lab.js`, `screen/viewer.js`. About 450 lines.
- **Tested:** 0.25× reached all four animations in a frame; a scrub to 300 ms held them paused at the right values; Loop restarts; the export listed four animations, the first 420 ms with `cubic-bezier(0.2, 1.4, 0.4, 1)`.
- **Limit:** the reduced preview rewrites `@media (prefers-reduced-motion)` rules. Over http that works everywhere. From `file://`, Chromium and WebKit refuse to expose the stylesheet rules, so only Tailwind's `motion-reduce:` and `motion-safe:` classes follow the switch; a hand-written media query keeps animating. Firefox handles both. The control should say so when it happens.
- **Remains:** scroll-driven animations were not tested (FLD-2 and MKT-1 say the build removes them). No side-by-side compare, no video export.
- **Risk to forks:** `lab.css` redefines Tailwind's `motion-reduce` and `motion-safe` variants so they also follow the preview. That adds a selector to every such class. Tailwind 4 accepted it.

### CAP-4. A frame cannot be shown in another theme mode
High, M, feature. Blocker reproduced; prototype tested in all three engines.

- **What happens:** a dark version of a flow means copying its screens.
- **Evidence:** Fork G added a script, a message and a URL form for theme variants. Fork A switches four themes from a shared script in 1,925 screens. Files that mention dark or theme: D 89, A 18, C 8, G 8.
- **Contract:** `theme.css` declares the modes, `:root { --theme-modes: light dark; }`, and their values under `[data-theme="dark"] { … }`. A figure or a whole group asks for one with `data-lab-mode="dark"`. A Mode switch in the header (As set, then each mode) overrides all frames; full screen has the same switch. The lab sets `<html data-theme>` on the screen.
- **Files:** new `mode/host.js`, `mode/screen.js`, `mode/toggle.html`; `core/lab.js`. About 105 lines.
- **Tested:** the dark group renders `rgb(18, 18, 20)` while the light one stays `rgb(247, 247, 248)`; Dark turned all eight frames dark; full screen too.
- **Remains:** an Explorations variant has its own palette, so it needs a mode list per variant. The Design System document should show each mode's swatches.
- **Risk to forks:** A and G have their own mechanisms. Both can run beside this one until they move.

### CAP-5. No asset boards and no export
High, M, feature. Blocker reproduced; export run in Chromium only.

- **What happens:** icons, logos and store images can be drawn but not judged on grounds or under platform masks, and nothing leaves the lab as a file.
- **Evidence:** SVG files in forks: G 222, C 36, A 11. FLD-7 found every fork that takes screenshots built its own browser tooling.
- **Contract, boards:** `.lab-specimen` with `data-lab-ground="light | dark | checker"`; `.lab-artboard` sized with `--w` and `--h`; guides with `data-lab-overlay="grid ios android maskable safe"`.
- **Contract, export:** `data-export="mark" data-export-as="svg png@1,2,3"` on any element; presets `favicon` (`favicon.ico` with 16, 32 and 48, `apple-touch-icon.png`, `icon-192.png`, `icon-512.png`) and `app-icon` (1024 opaque, 512). `yarn export [section…]` writes `exports/<section>/`. `yarn export --screens hifi --mode dark --scale 3 --size 440x956` writes one PNG per screen.
- **Files:** new `assets/assets.css` (95), `scripts/export.mjs` (317), `test/export.test.mjs`; `core/tokens.css`, `package.json`. About 460 lines. One new dev dependency, `playwright-core` (14 MB, downloads no browser; it uses an installed Chromium, Chrome or Edge).
- **Tested:** 12 files in 3.9 to 5.1 s on a loaded machine. The script reads each PNG's size back from the file: 256, 512 and 768 px with alpha; 1024 px without; an `.ico` holding three images; 1200×630. Six dark screens at 3× in 1.7 s.
- **Store sizes:** the default frame at 3× is 1170×2532, which is not in Apple's list. 440×956 at 3× gives 1320×2868, which is. https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications
- **Remains:** Android adaptive layers (the guide uses the 66 of 108 dp safe zone from https://developer.android.com/develop/ui/views/launch/icon_design_adaptive; the two-layer export is not written). The `maskable` guide's 10% inset has no checked source. `exports/` is git-ignored in the prototype; decide whether it is committed. Export through an installed Chrome or Edge is written but was not run.
- **Risk to forks:** none; all of it is new.

### CAP-6. The build drops stroke attributes from inline SVG
Medium, S, bug, reproduced, fix tested.

- **What happens:** a shape whose stroke colour comes from a class loses `stroke-width` and `stroke-linecap` in `yarn build`. `<path class="stroke-surface" stroke-width="4" stroke-linecap="round">` becomes `<path fill=none class=stroke-surface>` and renders 1 px wide with butt ends. `yarn dev` keeps the attributes, so the bug shows only in `dist/`. The build also removes valueless `data-*` attributes from inline `<svg>`.
- **Cause:** Parcel's HTML minifier runs SVGO on inline SVG. It sees no `stroke` attribute and treats the rest as useless. Naming the plugin (`removeUselessStrokeAndFill`) is my inference; its page does not mention classes. https://svgo.dev/docs/plugins/removeUselessStrokeAndFill/
- **Reproduce:** put the path above in any page, build, and search `dist/` for `stroke-width`.
- **Fix:** add `.htmlnanorc` with `{ "minifySvg": false }` (https://parceljs.org/languages/html/). The built brand page then keeps 18 `stroke-width` attributes instead of 7.
- **Cost:** 1,719 bytes more HTML over 20 pages (179,166 to 180,885).
- **Reach:** a strict search found one such shape in Fork E and none elsewhere. It matters most for icon and logo work, where token-coloured strokes are the normal way to draw.

### CAP-7. The lab does not understand native overlays
Medium, S, agent-workflow, reproduced, fix tested in all three engines. Same subject as MKT-7.

- **What happens:** `<button popovertarget="filters">` opens a sheet with no script in all three engines. The lab draws no hotspot, does not light ↺, and `yarn links` lists the button under "does nothing".
- **Evidence:** files using details, dialog, popover or checkbox tricks: Fork C 387, B 83, A 53, G 23, D 15.
- **Fix:** treat `[popovertarget]` and `[commandfor]` as "changes the UI" in `hotspots/hotspots.css`, `screen/screen.css` and `scripts/links.mjs`; post `screen:changed` on the `toggle` event in `screen/interact.js`; fail when the target id is missing. About 30 lines. It does not need CAP-2.
- **Verify:** the probe reports `open=true resetLit=true` and a dotted outline; `yarn links` prints `changes the UI: 2 toggles, overlays ("Filters", "Show results")`.
- **Docs:** rule 3 should name both. `popover` has been in all browsers since January 2025 and `commandfor` since December 2025. https://developer.mozilla.org/en-US/docs/Web/API/Popover_API, https://developer.mozilla.org/en-US/docs/Web/API/Invoker_Commands_API

### CAP-8. No link to one frame, no find
Medium, M, feature. Blocker reproduced; prototype tested in all three engines. Same subject as CAN-4 and MKT-11.

- **What happens:** `round-x.html#frame-paid` opens fitted to everything. There is no way to find a screen by name.
- **What it adds:** any id in the canvas world is a deep link, zoomed to on load and on hash change. Each frame caption gets a small `#` link to copy. `/` or ⌘K opens a find box over the groups, screens and boards of the page; choosing one sets the hash, so Back works. Sheets load the same find.
- **Files:** new `canvas/find.js` (115); `canvas/canvas.js`, `canvas/canvas.css`, `canvas/canvas.html`, `sheet/sheet.html`, `core/lab.js`. About 250 lines.
- **Tested:** `#frame-paid` opens with the frame in view at zoom 0.91; "bask" finds one match and sets `#frame-basket`.
- **Remains:** find covers one page. A search across sections needs a generated index, which the `yarn links --json` output proposed in AGT-8 could supply.

### CAP-9. Tokens stay inside `theme.css`
Medium, S, feature. Prototype tested with unit tests and one run.

- **What it adds:** `yarn tokens` reads the `@theme` block and each `[data-theme]` block and writes `exports/tokens/`: `tokens.tokens.json` in the Design Tokens format 2025.10, one file per mode, `tokens.css`, `tokens.ts` and `Tokens.swift`. A value it cannot type is exported as a string and listed.
- **Standard:** https://www.designtokens.org/tr/2025.10/format/. Colours are written as `{ colorSpace, components, hex }` and dimensions as `{ value, unit }`.
- **Files:** `scripts/tokens.mjs` (180), `test/tokens.test.mjs` (55). No dependency.
- **Tested:** 16 tokens and one extra mode gave five files; its four unit tests pass.
- **Remains:** shadows and type styles as composite tokens; Kotlin; themes split over several files, which some forks have.

### CAP-10. Over http the first fit can ignore the Groups list
Medium, S, bug, reproduced in Chromium, fix tested. Same bug as CAN-5.

- **What happens:** the unmodified Sample canvas served over http opens with the first group's left edge at 412 px, under the Groups list, whose right edge is at 480. Pressing Fit moves it to 540. From `file://` it opened at 540.
- **Cause:** `src/_lab/canvas/canvas.html:36-37` loads `canvas.js` before `toc/toc.js`, and the first fit can run before the list exists.
- **Fix:** swap the two lines. With the swap it opens at 540, also with `toc.js` delayed by 300 ms.

### CAP-11. The prototype is not ready to merge as it stands
Medium, S, performance and ux, measured.

- **Screen weight:** the Mode and Motion controls are markup in `screen/chrome.html`, so they are copied into every screen. One screen grew from 3,599 to 6,249 bytes (1,355 to 1,985 gzipped). On a fork with 2,136 screens that is about 5.7 MB of extra HTML (2,650 bytes × 2,136, derived). Build the controls in script instead.
- **Header:** at 1500 px wide the five header controls cut the page title to "Hi…". The prototype hides 0.5× and Reduced below 1700 px, which is a patch. The header needs an overflow menu.
- **Script weight:** lab script went from 35,191 to 51,830 bytes (17 to 23 files) and CSS from 50,155 to 56,394.
- **Not measured:** the cost of `proto.js` and `motion.js` on a canvas with hundreds of frames. Each frame runs both.
- **Order:** CAP-6, CAP-10 and CAP-7 first; they are small and independent. Then CAP-1, CAP-4, CAP-2, CAP-3, CAP-8, CAP-5 and CAP-9. Each can land alone, except that Mode and Motion share the header fix above.

### CAP-12. Review notes as files
Medium, M, feature, design only, by reading. Related to MKT-3.

- **Need:** two people and several agents review designs. A comment has to name the element exactly, and an agent has to be able to read it.
- **Design:** Alt-click an element to copy a citation of this form: `hifi/screen-basket.html › button "Pay" (358×48 at 16, 712)`. A note is a pin stored in `localStorage` and exported as `review/<section>.json`, which is committed. `yarn review` lists open notes and fails on a note whose element no longer exists. No server, so `dist/` stays static.
- **Not built.** The citation copy is the smaller half and is useful alone.

### CAP-13. One declared place for prototype script
Low, M, agent-workflow, design only, by reading.

- **Need:** CAP-2 covers counts, text, conditions and delays. Some prototypes need more, and five forks already have scripts that no check sees (AGT-12 raises the same contradiction).
- **Design:** allow one file per section, `src/<section>/logic.js`, loaded with a marked `<script>`. `yarn links` lists the screens that use it and fails on any other script in a design. Decide after CAP-2 has been used on a real project.

### CAP-14. Transitions between screens need a doc line, not a feature
Low, S, docs, tested.

- **What happens:** `@view-transition { navigation: auto; }` in a design's CSS animates a link between two screens with no workbench change. A test page inside an iframe got a view transition in Chromium and Firefox from `file://` and http, and in WebKit over http only.
- **Fix:** document it in CLAUDE.md under rule 3 as content CSS, with the WebKit `file://` limit. https://developer.mozilla.org/en-US/docs/Web/CSS/@view-transition
- **Not tested:** how the Motion stage (CAP-3) treats these.

### CAP-15. Two clean builds name the shared bundles differently
Low, S, tooling, reproduced in the prototype clone only.

- **What happens:** three clean builds of the same source gave `components.6ce3a8b2.css` twice and `brand.f2f5833d.css` once. Every page then links different file names, so a deploy can replace every cached asset with no change in the source.
- **Not checked** on the unmodified template, which has fewer sections. It adds to AGT-13 and the build lens's note that old files pile up in `dist/`.

## Rejected

| Idea | Why not |
| --- | --- |
| An expression language or an Alpine-style library in markup | A script under another name; `yarn links` could not check it |
| State shared by all frames, or kept in session or local storage | Two frames of one flow would change each other, and a canvas would open differently each time |
| `<meta http-equiv="refresh">` for delays | `yarn links` cannot see it; by reading, it would also fire on the viewer's own page |
| A JavaScript animation library or a timeline editor | The browser's animation API already drives what designs contain |
| A comments service | `dist/` must stay static and work from `file://` |
| Editing designs in the browser | The markup is the source and agents edit it |
| A live device switcher on every frame | The device is a property of the design; resizing a phone layout to desktop shows nothing true |
| Figma import or export | A different product |
| Video or GIF export | Wait until the Motion stage is in use |
| Style Dictionary as a dependency | 180 lines cover the token types the lab has |

## Checked and fine

- `window.name` survives navigation inside an iframe in all three engines, from `file://` and http.
- `popover`, `commandfor` and `document.getAnimations()` work in all three, also from `file://`.
- The 36 existing tests pass unchanged with the patch.
- With the patch, the only console message is WebKit's "Blocked a frame with origin null" on `file://`. The unmodified build logs the same one.
- The wireframe kit needed nothing new for the probe flow.

## Not covered

- No fork was built with the patch. Forks were counted, read-only.
- Wide frames on an Explorations sheet.
- Touch and real devices; browser builds other than Playwright's.
- Export through an installed Chrome or Edge; an upload to either store.
- Scroll-driven animations and view transitions under the Motion stage.
- Speed of the new screen scripts on a large canvas.
- CAP-12 and CAP-13 are designs; nothing was built.
- The `maskable` guide's inset has no checked source.
