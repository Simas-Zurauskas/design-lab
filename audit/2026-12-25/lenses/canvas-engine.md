# Canvas engine

The pan/zoom engine itself is solid: input, culling, view restore, damaged storage and `file://` behaved the same in Chromium, WebKit and Firefox. The problems are around it. In `yarn dev` a CSS-only edit never reaches an open page, and any HTML edit reloads every screen and drops its state. Several lab scripts also assume a screen has no behavior of its own, which breaks snap carousels, native controls and scripted prototypes. Most fixes are under 40 lines.

Findings marked "fix tested" were patched in a clone and rerun in all three engines, unless the finding says otherwise. In that clone, lint and the 36 tests passed. Typecheck failed on two lines of the drag-scroll patch, which need an `instanceof HTMLElement` check.

## Findings

### CAN-1. In `yarn dev`, CSS edits never show until a manual reload
High, S, bug, reproduced in all three engines, fix tested.

- **What happens:** the page stays as it was after a CSS-only edit. The test edited `styles.css`. `theme.css`, `design-system/system.css` and a round's variant CSS go through the same update path.
- **Cause:** Parcel 2.16.4's dev runtime starts each update with `global.parcelHotUpdate = …`. The lab's scripts are classic, so `global` does not exist. The canvas and every screen throw `global is not defined`, and the stylesheet is never swapped.
- **Reproduce:** open a canvas in `yarn dev`, add `body{--probe:hot}` to `src/styles.css`, wait 4 s, read `--probe`. It is empty until a reload.
- **Fix:** at the top of `src/_lab/core/lab.js`, before `var Lab`:
  ```js
  // Parcel's dev runtime names Node's `global`, which it only provides to modules; without it a CSS edit never lands
  if (!('global' in window)) Object.assign(window, { global: window });
  ```
- **Verify:** the same steps update the canvas and all four screens without a reload. None of the eight forks has this fix.

### CAN-2. Any HTML edit reloads the canvas and resets every screen
High, M, agent-workflow, reproduced in Chromium.

- **What happens:** editing `components/index.html` reloaded the open Wireframes canvas and its four screens. The pan and zoom came back. A toggled switch and a clicked-through screen did not. With agents editing while someone tests a flow, this happens on every save.
- **Cause:** Parcel sends each update to every connected page, and the runtime calls `location.reload()` for any HTML asset. It offers no event to cancel this for HTML.
- **Fix (not built):** on `pagehide`, save each frame's URL, its `aria-pressed` / `aria-checked` values, field values, open `<details>` and scroll positions to `sessionStorage`. Restore them only when `Lab.navType()` is `reload`. ↺ Reset clears the entry. Frames can be read directly over http; `file://` has no dev reload, so it needs nothing.
- **Verify:** toggle a control and click through a screen, edit an unrelated page, and check that both survive and ↺ is still lit.

### CAN-3. In Chromium, Space presses the last clicked control instead of panning
Medium, S, bug, reproduced, fix tested.

- **What happens:** click a toggle in a screen, then hold Space to pan. The toggle flips back and the hand tool does not appear. After clicking ↺ Reset all, Space resets all the screens again. WebKit and Firefox are fine.
- **Cause:** `Lab.keyboardFocused()` (`core/lab.js:125-128`) asks for `:focus-visible` during the key press. Chromium turns it on at that same key press, even when focus came from the mouse.
- **Fix:** record it when focus arrives, and return that flag:
  ```js
  let keyboardFocus = false;
  addEventListener('focusin', (e) => (keyboardFocus = e.target instanceof Element && e.target.matches(':focus-visible')), true);
  ```
- **Verify:** click a toggle, hold Space, drag. The view pans and the toggle keeps its state. Also check that a button reached with Tab still reacts to Space.

### CAN-4. A link to a screen or group on a canvas is ignored
Medium, S, bug, reproduced in all three engines, fix tested.

- **What happens:** `round-x.html#frame-item` opens fitted to everything, as if there were no `#`. If the canvas is already zoomed in, changing the hash pans without zooming.
- **Why it matters:** `CLAUDE.md` calls the screen's slug the ID that notes and tickets cite. Fork C has 155 links of the form `round…html#j…`, and the five target pages found by name are all canvases.
- **Cause:** nothing in `canvas.js` reads `location.hash`. `start()` (`canvas.js:681-691`) sets the view from storage or a fit.
- **Fix:** in `start()`, use the hash first: find the element by id inside the world and take `fitRect(worldRect(el))`. Do the same on `hashchange`. It needs `overflow: clip` from CAN-6; without that, the browser's own scroll shifts the result.
- **Verify:** `#frame-x` and `#j1` open zoomed to the target, on load and on an in-page change.

### CAN-5. On some opens the first group sits under the Groups list
Medium, S, bug, reproduced, fix tested.

- **What happens:** the Sample canvas opened with its group under the list in 13 of 20 loads in WebKit and 4 of 20 in Firefox (0 of 20 in Chromium). The overlap was about 40 px. In Chromium the fit position also varied between loads on a larger test canvas.
- **Cause:** a race. `canvas/canvas.html:36-37` loads `canvas.js` before `toc/toc.js`. When the first fit runs before the list exists, `tocRoom()` (`canvas.js:69-72`) returns 0, and nothing fits again.
- **Fix:** load `toc/toc.js` before `canvas.js`.
- **Verify:** 0 of 20 in every engine.

### CAN-6. Focus or `scrollIntoView` inside a screen moves the canvas
Medium, S, bug, reproduced in all three engines, fix tested.

- **What happens:** `focus()` on a field in an off-view screen moved the canvas by 734 px, and `scrollIntoView()` by 563 px. A screen with `autofocus` also breaks "a reload restores the view" in WebKit and Firefox: y went from −52 to −785.
- **Cause:** the canvas is `overflow: hidden`, which scripts can still scroll. `canvas.js:659-667` turns that scroll into a pan.
- **Fix:** `.lab-canvas[data-ready] { overflow: clip; }` in `canvas.css`. The scroll listener then has nothing left to do (the test kept it).
- **Trade-off:** tabbing to a field in the off-view part of a screen no longer moves the canvas to it. Tabbing to screen names and group titles still does, through the `focusin` handler (by reading).
- **Verify:** the view stays the same after `focus()`, `scrollIntoView()` and a reload.

An `autofocus` field still takes the keyboard when the canvas opens, so `+` and `?` are typed into it. Lint could flag `autofocus` in screens.

### CAN-7. Snap carousels and smooth scrollers don't follow the drag
Medium, S, bug, reproduced in all three engines, fix tested.

- **What happens:** in a `scroll-snap-type: x mandatory` carousel, dragging 100 and 180 px moved nothing. At 250 px it jumped a whole slide. With `scroll-behavior: smooth`, a 150 px drag had scrolled 0–3 px at the end of the drag in WebKit and Chromium, and caught up later.
- **Cause:** `screen/drag-scroll.js:44-45` sets `scrollLeft` / `scrollTop` on every move, and the browser snaps or animates each one. Fork C already patched the smooth case.
- **Fix:** when a drag starts, set `scrollSnapType: 'none'` and `scrollBehavior: 'auto'` inline on the scrollers. Clear both on release, so the browser snaps then.
- **Verify:** 100, 180 and 250 px drags scroll 100, 180 and 250 px.

### CAN-8. The lab's scripts fight a prototype that has its own
Medium, S, bug, reproduced in all three engines, fix tested except drag and drop.

- **What happens:**
  - A button whose own script flips `aria-pressed` ends up unchanged, because `interact.js:24-25` flips it back.
  - Dragging a card also scrolls the page (135 px in the test), even when the design cancels `pointerdown`.
  - HTML drag and drop is always cancelled (`drag-scroll.js:17`), so a kanban prototype cannot work. Confirmed in Chromium and Firefox; the WebKit run gave no result.
- **Why it matters:** `CLAUDE.md` forbids scripts in designs, but Forks A–E have them in pages outside `_lab`. Complex prototypes need them.
- **Fix:** in `interact.js`, note the control's state in a capture listener and flip only if it is still the same. In `drag-scroll.js`, return when `e.defaultPrevented`. Allow `dragstart` from `[draggable="true"]` (not tested). Document these in `CLAUDE.md` as the way a scripted prototype opts out.
- **Verify:** one click changes a self-driven toggle once, and dragging the card leaves `scrollY` at 0.

### CAN-9. Opening a screen full screen runs its scripts twice
Medium, M, bug, reproduced in all three engines.

- **What happens:** a screen that adds 1 to a `localStorage` counter adds 2 per open. The first copy's timers and listeners keep running behind the viewer.
- **Cause:** `viewer.js` is the last thing on the page. By the time it removes the page's own copy (`viewer.js:70`), the design's scripts have run. The iframe then runs them again.
- **Fix (not built):** decide before the design is parsed. The build could insert a small boot script at the start of `<body>` in screens, since the lab already has its own posthtml plugin. The alternative, a separate viewer page, would change shared URLs.
- **Verify:** the counter goes up by 1 per open.

### CAN-10. Full-screen ↺ Reset does nothing after a native control changes
Medium, S, bug, reproduced in all three engines, fix tested.

- **What happens:** open a `<details>`, tick a checkbox or type in a field, then press ↺ Reset. Nothing resets. On a canvas ↺ works, but does not light up.
- **Cause:** only `interact.js` sends `screen:changed`, and `viewer.js:96` ignores clicks while the button is unlit. In Fork C, 372 HTML files use `<details>` and 213 have form fields.
- **Fix:** drop the check in `viewer.js`, so Reset always works. Send `screen:changed` on `input`, `change` and `toggle` (capture) too. Only the first part was tested. `toggle` also fires on load for a `<details open>`, so ignore events before the first user input.
- **Verify:** all three controls return to their opening state, and ↺ lights up on both views.

### CAN-11. After a reload, the view can land on a different screen
Medium, M, ux, reproduced in all three engines.

- **What happens:** the view was centered on one screen. A new group was added above it and the page reloaded. The center was now a different screen. Agents add screens often, and each save reloads the page (CAN-2).
- **Cause:** `save()` (`canvas.js:216-218`) stores a point on the canvas, not what was there.
- **Fix (not built):** also store the id of the `.lab-screen` or `.lab-group` nearest the center, with the offset from its corner. Restore from it when it still exists, otherwise from the point.
- **Verify:** repeat the test; the same screen stays at the center.

### CAN-12. The password gate cannot be passed on a plain-http address
Medium, S, bug, reproduced in Chromium, fix tested in Chromium.

- **What happens:** opened at a non-localhost `http://` address, such as the dev server's LAN address on a phone, the gate appears. Submitting does nothing and shows no message.
- **Cause:** `gate.js:20` exempts only localhost and `file://`. On plain http `crypto.subtle` is undefined, so `gate.js:28` throws.
- **Fix:** treat private addresses (`10.*`, `172.16–31.*`, `192.168.*`, `*.local`) as local, and show an error if `crypto.subtle` is missing. The tested version was `!isSecureContext`. It is shorter, but would also skip the gate on a hosted lab that still answers over http.
- **Verify:** the lab opens on a phone through the LAN address, and the hosted lab still asks.

### CAN-13. Entrance motion plays before anyone sees it
Medium, M, feature, reproduced in all three engines.

- **What happens:** on a screen away from the view, `requestAnimationFrame` stops but CSS animations keep their clock. In one second a culled screen's CSS animation advanced 75 px while its frame counter stood still. An entrance animation can be over before you pan to it, and motion that mixes CSS and script goes out of step.
- **Fix (not built):** a per-screen opt-in, such as `data-lab-replay` on the figure, that reloads the screen when it comes into view, unless its ↺ is lit. Fork C built this for its sheets: at least 60 % visible, a 350 ms pause, no replay within 1.5 s of loading. That is a good base.
- **Verify:** pan to a marked screen; its entrance plays from the start.

### CAN-14. Flow lines miss links that appear later, and measuring them costs frames
Low, S, bug and performance, reproduced in all three engines, fix tested.

- **What happens:** pointing at a link inside an opened `<details>`, a popover or a sheet that slid in draws no line. Meanwhile, a script animating one `style` made a screen with 400 links re-measure 61 times in 2 s, with 300 hit tests each. The median was 6 ms per report in Chromium, on a busy machine.
- **Cause:** `bridge.js:125-132` watches a fixed list of attributes and re-measures on every match. It does not see `open`, popovers or the end of a transition.
- **Fix:** call `reportLinks()` when the pointer enters a link (`bridge.js:112-115`) and remove the `MutationObserver`.
- **Verify:** all three cases draw a line, and the same animation sends 0 reports.

### CAN-15. Some keys are swallowed inside screens
Low, S, bug, reproduced in all three engines, first fix tested.

- **Web components and `contenteditable="plaintext-only"`:** typing `a b+c` gives `abc`, because Space and `+` go to the canvas. Fix: use `e.composedPath()[0]` in `bridge.js:208`, and add `plaintext-only` to `Lab.editable` (`core/lab.js:123`).
- **Sheets (Explorations):** once a screen has focus, ⌘+, ⌘−, Space and `?` do nothing. `bridge.js` cancels them and `sheet.js` drops them. Fix (not built): tell screens which host they are on in `canvas:host`, and leave keys alone on a sheet.
- **Verify:** both fields hold the full text, and ⌘+ zooms the browser on a round page.

### CAN-16. On `file://`, ‹ Gallery opens the section's index
Low, S, bug, reproduced in all three engines.

- **What happens:** open a screen from `round-x.html`, press ‹ Gallery, and you land on `index.html`. The view you left is lost.
- **Cause:** `viewer.js:31-40` and `canvas.js:676` rely on `document.referrer`, which is empty on `file://`.
- **Fix (not built):** section pages save their URL in `sessionStorage` on `pagehide`; both places use it when there is no referrer. `sessionStorage` does carry between files in all three engines.
- **Verify:** ‹ Gallery returns to the round page with the same view.

## Limits of the design, not bugs

- **Other pages in a frame:** scrolling over an external site, or over an iframe inside a screen, does not pan the canvas. A lab screen framed inside another screen shows its own bar over http. No fork nests frames in screens.
- **Touch:** a finger scrolls inside screens and pans empty canvas, and pinch works on empty canvas. Pinch over a screen does nothing in Chromium.
- **Back:** each click-through in a screen adds a browser history step, so Back on a canvas first undoes clicks inside screens.
- **The same screen twice on one canvas:** flow lines go to the last copy. No canvas in Forks A–E does this.
- **WebKit, ↺ Reset all:** a screen far from the view resets only when you pan back to it, and the button stays lit until then.
- **Full screen:** the device or raw page is chosen once at load. Resizing from a phone-sized window does not switch it.
- **Keyboard in full screen:** Page Down does nothing until you click the screen, because it does not get focus.

## Checked and fine

- Space + drag, wheel pan and drag released during a wheel gesture. Middle-drag was checked by reading.
- Damaged or extreme stored views: a fit or a clamped view, never a blank canvas.
- Culled screens keep their size, scroll position, field values and toggles.
- View restore through ‹ Gallery, Back and reload over http.
- External links: ↺ lights up and brings the screen back, on a canvas and full screen.
- Message handlers check that the sender is one of their own frames, in both directions (by reading).
- `file://`: handshake, wheel, flow lines, reset and viewer work. No ↺ is lit on opening.

## Not covered

- Real trackpads, Safari pinch, real phones and tablets, and headed browsers. Everything ran headless with synthetic input.
- The back/forward cache: it never engaged in the test browsers. By reading, a page restored from it could keep an old light / dark theme.
- Hidden tabs, and moving a window between displays of different density.
- Video playing in a culled screen.
- Behavior with hundreds of screens (the performance report).
