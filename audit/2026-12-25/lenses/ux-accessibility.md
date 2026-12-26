# UX and accessibility

The canvas, the live screens and the full-screen viewer work well for a handful of screens. They stop working at the size the forks have reached. There is no way to find a screen by name, no link that lands on a screen on its canvas, and big canvases open at 5% with the names hidden. 192 of the 224 section pages in the four largest forks are scrolling sheets, which have no navigation at all. Fix finding, linking and opening first (UX-1, UX-2, UX-5, UX-6), then the password screen that cannot be passed on a phone over the local network (UX-3).

I prototyped UX-1, UX-2, UX-3, UX-4, UX-12 and parts of UX-5 and UX-8 in a clone and re-ran the same checks against the result. In the findings, "prototype" means that clone. "By reading" means I did not run it.

## Findings

### UX-1 No way to find a screen by name
Feature · high · M · reproduced

The Groups list holds group names only, and only for the page you are on. To reach a screen you must already know its section, its tab and its group. The four largest forks place 1,047, 1,306, 779 and 616 screens on section pages, on up to 83 pages each. The Figma equivalent is its layer list and search.

- Evidence: `src/_lab/toc/toc.js:30-43` lists `.lab-group-title` only. There is no text input in any lab file except the password screen.
- Fix: ⌘/Ctrl+K opens a dialog that searches screen name, slug, group and page across the whole lab. The result opens the page at that screen (needs UX-2). Build the index after `parcel build` by reading `figure.lab-screen` and `.lab-group-title` from the built pages. Write it as a classic script (`window.LAB_INDEX = …`), because `fetch` of a JSON file fails on `file://`. Load it when the dialog first opens. No design needs wiring.
- Prototype: works from the canvas and with focus inside a screen; axe finds no violations in the dialog. The index is 76–178 KB uncompressed for the four forks. Not solved: `yarn dev` does not run the post-build step, so dev needs the index generated another way, or a fallback to the current page. Sheets must also handle the key, since `sheet.js` drops `canvas:key`.
- Check: on a page with 100 screens, ⌘K, part of a name and Enter lands on the screen. Repeat from `file://`, from a sheet and with focus in a screen.

### UX-2 A link to a screen on its canvas is ignored
Bug · high · S · reproduced

The documented markup gives each frame an id (`id="frame-settings"`), but `round-sample.html#frame-done` opens exactly like the page without the hash: 40% zoom, with the target 410 px from the centre. You can share the full-screen view of one screen. You cannot share "this screen, here, next to its neighbours, with its note", which is what a review needs. Figma copies a link straight to the selected frame ([help page](https://help.figma.com/hc/en-us/articles/360040531773-Share-files-and-prototypes)).

- Evidence: `src/_lab/canvas/canvas.js:681-691` (`start`) never reads `location.hash`; nothing listens for `hashchange`.
- Fix: on start and on `hashchange`, fit the element with that id, or the screen whose file is `screen-<hash>.html`. The second form matters: in the four forks only 122 of 3,748 screen figures have an id. Add a "Copy link" button beside ↺ in the screen's caption.
- Prototype: about 20 lines in `canvas.js`; both forms zoom to the screen at 70%. In one of the runs the screen was centred as if the Groups list were not there, probably because `toc.js` loads after `canvas.js` can start. Apply the hash after the list exists.
- Check: open `#frame-done` and `#done` fresh, after a reload and from `file://`.

### UX-3 The password screen cannot be passed over plain http, so a phone cannot open the dev server
Bug · high · S · reproduced

`yarn dev` listens on every network interface, so a phone on the same Wi-Fi can load it. The password screen appears there, because only `localhost`, `127.0.0.1` and `[::1]` count as local. Submitting does nothing, with no message. The browser offers `crypto.subtle` only on secure addresses, so the check throws before it can compare. The right password fails the same way. Trying a design on a real phone is a basic need for a lab that draws phone screens.

- Evidence: `src/_lab/gate/gate.js:20` and `:28`. On the dev server at the machine's LAN address: `isSecureContext` is false, the error is "Cannot read properties of undefined (reading 'digest')", and the message area stays empty.
- Fix: treat private addresses (`10.*`, `192.168.*`, `172.16–31.*`, `*.local`) as local. When `crypto.subtle` is missing, say so instead of failing silently. The lock is client-side and documented as such, so this weakens nothing that was protected.
- Prototype: the message shows on an http host name. The private-address rule is by reading.
- Check: open the LAN address on a phone and get the lab with no password. Open an http host name, submit, and see the message.

### UX-4 Header tabs slide under the header controls
Bug · medium · S · reproduced

At 1440 px, 9 of the 12 wireframe pages in Fork C (11 tabs) draw the last tabs underneath "Groups", and the page title is squeezed to nothing. In the template the overlap starts at the tenth tab at 1440 px, and with the three shipped tabs at 900 px. At 1024 px the title already reads "W.". Fork A avoids it by putting its tabs on their own row.

- Evidence: `src/_lab/shell/shell.css:91-119`. The title block has `min-width: 0` with no wrap or scroll, and the controls have `flex-shrink: 0`.
- Fix: let the header wrap, and let the tab strip scroll sideways when it is wider than the row.
- Prototype: 11 tabs at 1440, 1024 and 900 px, no overlap, full title. The header grows from 57 px to 97 px (1440) and 133 px (1024 and 900).
- Check: the same three widths with 11 tabs; assert that the tab and control rectangles do not intersect.

### UX-5 Big canvases open unreadable, and Fit leaves content out
Bug · high · M · reproduced

Opening a section always fits everything. In the forks, 9 of the 12 canvases that hold screens open below 12%, where screen names are hidden. Two things go wrong:

- **Fit does not fit.** Zoom stops at 5%. In Fork D one canvas opens with 100 of 251 boards outside the window, and another with 5 of 48 screens outside.
- **Nothing is legible.** At 5% a phone frame is 20 px wide. The first action on every visit is to zoom in.

- Evidence: `src/_lab/canvas/view-math.js:12` (`MIN_K = 0.05`), `src/_lab/canvas/canvas.js:20` (`FAR_K`) and `:687`.
- Fix: lower the minimum zoom to 2% so Fit is always true. When the fit would be under 12%, open on the first group instead, and keep Shift+1 for the whole canvas. Put long rows of groups on several lines in the recipe in CLAUDE.md; one fork canvas is 24,888 × 2,424 units.
- Prototype: with 60 screens in one row, the screens outside the window go from 16 to 0 at 3%. Two tests in `test/` assert the 5% limit and must change. Opening on the first group is not prototyped.
- Check: a generated canvas of 60 screens; no screen outside after Shift+1, and names visible on open.

### UX-6 Sheets have no navigation, and most real pages are sheets
UX · high · M · reproduced

The Groups list exists on canvases only. In the four largest forks 192 of 224 section pages are sheets, 45 of them taller than 20,000 px, and the tallest is 259,729 px. A sheet holds up to 100 screens. The only way through is scrolling. Fork A types "On this page" links by hand into its boards.

- Evidence: `src/_lab/sheet/sheet.html` loads no list; `src/_lab/README.md` says "no Groups list" by design. That was reasonable for one round of three variants.
- Fix: build the same list on sheets from `.lab-sheet-section[id]`, named by the section's `.lab-sheet-title` or first heading. Mark the section in view, scroll to it on click, and put its id in the address. Reuse `toc.js` and its switch.
- Check: on a sheet with 11 sections, the list has 11 rows, a click lands on the section, and the current row follows the scroll.

### UX-7 One device size
Feature · high · M · reproduced

A screen is 390 × 844 everywhere: canvas, sheet and viewer. There is no way to see a design on a small phone, a large phone, a tablet or a desktop. `?bare` in a resized browser is the only route, and the wireframe frame is capped at 390 px. Three forks each built their own desktop frame, in two incompatible sizes (1280 × 800 and 1440 × 900), and one of them uses it in about 390 files.

- Evidence: `src/_lab/core/tokens.css:16-19`, `src/_lab/screen/viewer.js:55-59`, `src/styles.css` (`.wf-frame`, `max-width: 390px`). Forks B, E and G: `data-lab-device="desktop"` in `screen/viewer.js`, `core/tokens.css` or `screen/desktop.css`.
- Fix: bring the forks' `data-lab-device` attribute into the template as the device a screen is designed for: phone (default), tablet, desktop. Then add a size switch to the viewer bar (320, 390, 430, 768, 1280) that only changes the size of the iframe. Use one set of numbers so the forks can drop theirs.
- Check: the viewer's iframe reports the chosen `innerWidth`; a desktop screen on a canvas and in the viewer has the same size.

### UX-8 On a phone the lab is unusable and its bar covers the design
Bug · medium · M · reproduced

- The sidebar keeps 224 px, so at 390 px the content gets 166 px. The Design System's title breaks into one letter per line, and the zoom toolbar starts outside the canvas.
- A screen opened on a phone is the real page, which is right. The lab bar then lies over its status and navigation bars. In the Item sample 58% of the Back button and 53% of Remove can still be tapped. The bar is also 24 px wider than the window, so "Always" is cut off. `?bare` does not hide it; Fork A changed it so that it does.

- Evidence: `src/_lab/shell/shell.css:34-45`; `src/_lab/screen/screen.css:62-70`; `src/_lab/screen/viewer.js:47-53`.
- Fix: below 768 px turn the sidebar into one scrolling row on top. In a screen, collapse the bar to a single 44 px button at the bottom that opens it, and hide it completely with `?bare`.
- Prototype: the sidebar part gives the content the full 390 px. The bar part is not prototyped.
- Check: at 390 × 844 every link in the sample screens is 100% reachable.

### UX-9 Presenting is a dead end after one screen
UX · medium · M · reproduced

The viewer has ‹ Gallery, ↺ Reset and Hotspots. There is no next or previous, and Escape and the arrow keys do nothing. To show three screens that do not link to each other you go back to the canvas between each. Figma's prototype view steps with the arrow keys and has F for full screen ([help page](https://help.figma.com/hc/en-us/articles/360040318013-Play-your-prototypes)).

- Evidence: `src/_lab/screen/viewer.js` has no key handling; four keys tried, no effect.
- Fix: when a screen is opened from a canvas or sheet, store that page's screen order in session storage. Add ‹ › with a "3 of 14" label, ← and → keys, and Escape for ‹ Gallery. Add `?present`, which hides the bar and the title and turns hotspots off, as the link to send a client. Keys pressed inside the screen must be passed up as the canvas already does, and must stay with a focused control or field.
- Check: open the first of four screens, press → three times and Escape; you are back at the same canvas view.

### UX-10 Feedback has no path from the screen to the agent
Feature · high · L · reproduced (absence)

The daily loop is: look, notice something, tell an agent, look again. The lab helps with the first step only. To say "this button, 4 px too high" you describe it in words, or dig through nested iframes in the browser's inspector. There is also no way to read a size, colour, spacing or token. Figma has pinned comments ([help page](https://help.figma.com/hc/en-us/articles/360039825314-Guide-to-comments-in-Figma)) and an inspect panel ([help page](https://help.figma.com/hc/en-us/articles/15023124644247-Guide-to-Dev-Mode)).

- Fix, first step (M): an Inspect mode, off by default. Hovering an element in a screen outlines it and shows its size, padding, gap, font, and colour with its token name. A click copies a reference for an agent: source file, a short selector, the element's text, and the measured values. It works on `file://`, needs no server, and matches how these two people work.
- Fix, second step (L): notes. Type a note on the clicked element, keep it in the browser, and export all notes as one Markdown block. Shared comments need a server and break the static rule, so leave them out until the copy step has proven too little.
- Check: click a kit button; the copied text names the right source file and an agent finds the element from it alone.

### UX-11 No way to compare two screens or see what changed
Feature · medium · L · reproduced (absence)

Two screens can be compared only if they already sit side by side; a sheet's compare grid is written by hand. "Every change is a diff" is true of the HTML and not of what you see, and agents make most of the changes.

- Fix: first, a "Changed" filter in the UX-1 index: the build marks screens whose files changed since a git ref, and the dialog lists them. That covers "what did the agent touch?". Later, a compare page that shows two addresses side by side with linked scrolling. Pixel comparison belongs with the testing work, not in the lab's interface.
- Check: edit one kit part; the list names every screen that includes it and no other.
- Depends on UX-1.

### UX-12 Lab text below the contrast minimum
Accessibility · medium · S · reproduced

| Where | Now | Needed |
| --- | --- | --- |
| Labels "Groups", "Hotspots", list heading, counts (light) | 2.54 | 4.5 |
| The same (dark) | 3.57 | 4.5 |
| "Nothing here yet" on an empty canvas (light) | 2.31 | 4.5 |
| Screen names on the canvas; on a group (light) | 4.39; 4.13 | 4.5 |
| "Wrong password." (light) | 2.15 | 4.5 |

axe reports the first two and misses most of the rest, because the text sits over a drawn background. I computed those from the tokens.

- Evidence: `src/_lab/core/tokens.css:27-28,34` and the dark `--lab-faint`; `src/_lab/gate/gate.css:91`.
- Fix: light `--lab-muted: #4b5563` and `--lab-faint: #656c79`; dark `--lab-faint: #8b93a1`. Give the password error the normal text colour in bold.
- Prototype: axe contrast violations in the lab chrome drop to none on the four pages checked, light and dark.
- Check: a test that computes these pairs from `tokens.css`.

### UX-13 Keyboard and screen-reader use breaks down with the number of screens
Accessibility · medium · M · reproduced

- Tab goes through every control of every screen. With four sample screens the zoom toolbar is the 52nd stop. With 100 screens it is far out of reach.
- Below 12% zoom the screen names are invisible but still take focus.
- Every reset button is called "↺", so a list of buttons is "↺, ↺, ↺".
- Group titles are `<h2>` with `role="button"`, which removes them as headings.
- ⌘/Ctrl and + is taken for canvas zoom, so the 11–12 px lab text cannot be enlarged that way on a canvas. The browser's menu still works.

- Evidence: `src/_lab/canvas/canvas.css:195-198`, `src/_lab/canvas/canvas.js:627-631`, `src/_lab/core/lab.js:137-141`.
- Fix: `canvas.js` sets `tabindex="-1"` on its screens' iframes; the viewer keeps full keyboard access. In Chromium and Firefox this moves the toolbar from stop 52 to 30 and clicking in screens still works. Put the toolbar and the Groups list before the world in tab order. Add `visibility: hidden` to the names when far. Set `aria-label="Reset <screen name>"` in `gallery.js`. Put a `<button>` inside the group title. Raise the lab's labels to 12–13 px.
- Check: count tab stops to the toolbar on a 60-screen canvas. Safari is not tested.

### UX-14 The wireframe kit misses the floor its own Design System sets
Accessibility · medium · S · reproduced

`src/design-system/parts/accessibility.html` asks for 44 × 44 targets "for every link and control" and 3 : 1 for control edges. The parts every wireframe is copied from:

- Targets: segments and chips are 36 px high, the small button 40, the "See all" link 23.
- Edges: field and chip outlines are 1.47 : 1, a switch that is off 1.24 : 1. Placeholder text is 2.60 : 1.
- `text-field.html` is a paragraph and a `div`. It has no input, no label link and no error link, so nobody can type in a prototype, and an agent that turns the wireframe into hi-fi inherits a field with no semantics.
- The pushed screen's title in `nav-bar.html` is a `span`, so a screen that relies on it has no heading.

- Fix: keep the drawn sizes and extend the touch area to 44 px with a pseudo-element. Use gray-500 for field, chip and switch edges and for placeholders. Make the field a real `<label>` and `<input>` with `aria-invalid` and `aria-describedby`. Make the nav title an `<h1>` when it is set. Lab scripts already leave typing alone (`Lab.editable`).
- Check: axe on `round-kit.html`, plus a test that measures every control on it.

### UX-15 Small things
Polish · low · S · reproduced

- An unlit ↺ Reset in the viewer looks like a button and does nothing. Disable it until it has something to do. ↺ Reset all reloads every screen even when nothing changed.
- The Components and High fidelity empty states say "add a figure.lab-screen (or a .lab-board) to a group". Say what belongs in the section and what to ask an agent for.
- The kit canvas opens at 11% because its four groups sit in one row. Stack them in two rows.
- The Design System cover's labels are 4.24 : 1, and at phone width its five tables scroll sideways but cannot be reached by keyboard (axe: `scrollable-region-focusable`).

## The tasks, against Figma

| Task | In the lab today | Finding |
| --- | --- | --- |
| Find a screen among hundreds | Only by knowing its page and group | UX-1 |
| Jump to one | Section, tab, group, then pan | UX-1, UX-5, UX-6 |
| Share a link to one | Full screen: yes. In place on the canvas: no | UX-2 |
| Compare two | Only if already side by side | UX-11 |
| Leave feedback | Not possible | UX-10 |
| Present to a client | One screen at a time; no keys | UX-9 |
| Read a size, colour or spacing | Browser inspector only | UX-10 |
| Another device size | Not possible | UX-7 |
| See what changed | `git diff` only | UX-11 |

## Checked and fine

- Clicking through a prototype full screen: the address, the title and the Back button stayed in step over three screens and back.
- No page scrolls sideways at 1440, 1024 or 390 px.
- axe finds nothing on the overview, Components and High fidelity pages at 1440 px, or on the password screen (its error message never appeared in that run).
- The dialog, tab bar, radio group, toggles and lists in the kit have correct roles and names.
- Light and dark both read as one design. The chrome is quiet and stays out of the designs' way; it needs no restyle.
- Every page has one `h1`, a language and a useful title. Focus rings are present on the lab's controls.

## Not covered

- Screen readers with a person listening; only roles and names were checked.
- Real phones and Safari. Phone results are Chromium emulation, plus the dev server opened at the LAN address in Chromium.
- Fork pages: layout only, from their existing builds, with screens replaced by blanks for the counts. No fork design was reviewed.
- Performance at scale, and shared comments with a server.
- UX-6, UX-7, UX-9, UX-10 and UX-11 are designs, not prototypes.
