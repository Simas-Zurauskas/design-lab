# Market research: what other design tools do now, and what to take

The lab's basic bet has become the market's: Paper, Onlook and Figma's code layers all put running HTML or code on a canvas that agents edit. So the gap is not the canvas. It is the tools around it: judging motion, pointing at a thing and telling the agent, seeing what an agent changed, and getting files out. Those are worth building. A drawing editor, a built-in agent and an MCP server are not.

The research also turned up one real bug to fix first: the build and the dev server silently remove scroll-driven animations.

Sources were opened on 25 December 2026. Browser support comes from the `web-features` 3.51.0 and `browser-compat-data` 8.1.14 packages (current: Chrome 159, Safari 27.3, Firefox 162). "Tested" means run in a copy of the lab with Playwright's Chromium 161, Firefox 162 and WebKit 27.2. Forks are the eight real projects made from this lab.

## Ranked shortlist

| # | What | Value | Effort | Basis |
| --- | --- | --- | --- | --- |
| MKT-1 | Fix: scroll-driven animations vanish in dev and build | high | S | reproduced |
| MKT-2 | Motion controls: pause, scrub, slow down, replay | high | M | mechanism tested |
| MKT-3 | Point at an element, leave a note the agent can use | high | M | by reading |
| MKT-4 | A page of what changed, before and after | high | L | by reading |
| MKT-5 | Export a screen or board to PNG and MP4 | high | M | mechanism tested |
| MKT-6 | Desktop and tablet frames in the template | high | M | by reading |
| MKT-7 | Native sheets and dialogs the lab understands | medium | S | gap reproduced |
| MKT-8 | A design check that names the broken rule | medium | M | by reading |
| MKT-9 | Real transitions between screens | medium | S | mechanism tested |
| MKT-10 | A theme switch per screen (light, dark, brand) | medium | M | by reading |
| MKT-11 | Quick open: jump to any screen by name | medium | M | by reading |
| MKT-12 | Tune tokens live, copy the change back | medium | M | mechanism tested |

## Findings

### MKT-1 Scroll-driven animations are removed

High · S · reproduced

`animation: fade linear both; animation-timeline: scroll()` is written out as `animation: linear both fade scroll()`. No browser accepts a timeline inside the shorthand, so the whole declaration is dropped and the element does not animate. It happens in `yarn dev` and `yarn build`, in CSS files and in a screen's `<style>`. Nothing warns.

- **Cause:** Lightning CSS 1.33.0, the newest version, does this when no browser targets are set ([issue 1369](https://github.com/parcel-bundler/lightningcss/issues/1369), open). `package.json` sets none. MDN confirms the timeline [cannot be set through `animation`](https://developer.mozilla.org/en-US/docs/Web/CSS/animation-timeline).
- **Reach:** the last builds of three forks contain the broken form in 49 CSS files (B 2, C 43, E 4). They were not checked on screen.
- **Reproduce:** put `h1{animation:fade linear both;animation-timeline:scroll()}` with its `@keyframes` in a screen and build. The computed `animation` is `none` in all three engines.
- **Fix, both parts:**
  1. Add `"browserslist": ["chrome >= 126", "safari >= 26", "firefox >= 159"]` to `package.json`. Tested: the build keeps the timeline, and the `h1` fades from 1 to 0.2 on scroll in all three engines. CSS grew by 97 bytes. Bundled JS changed slightly too, so run all the gates.
  2. This does not repair `yarn dev`, which ignored the targets in every form tried. Add a rule to `CLAUDE.md`: with a timeline, write `animation-name`, `animation-timing-function` and so on, never the shorthand. That form survived both dev and build. Have `yarn links` or the check in MKT-8 fail on `animation:` and `animation-timeline:` in one rule.
- **Check:** a test that fails if built CSS has `scroll(` or `view(` inside `animation:`, and the same screen scrolled in `yarn dev`.

### MKT-2 Motion controls on every screen

High · M · mechanism tested

- **What and why:** play, pause, scrub, 100 / 25 / 10 % speed and replay, plus a list of what is animating. Motion testing is a stated use of the lab, and it has no tool for it; a 300 ms transition cannot be judged at full speed.
- **Evidence:** six of eight forks hold animations, in 377 CSS and HTML files. Figma shipped [Motion](https://www.figma.com/blog/introducing-figma-motion/) with a timeline this year. [DialKit](https://github.com/joshpuckett/dialkit) offers 100 / 25 / 5 % speed and had 489,213 npm downloads in the week to 23 December.
- **In this lab:** a script in `src/_lab/screen/` uses `document.getAnimations()`, which already sees every CSS animation and transition, including pseudo-elements. Controls sit in the full-screen bar and talk through `Lab.post`, so designs need no wiring. Tested: seeking to 250 ms, 750 ms and back gave the same positions in all three engines, on http and `file://`. "Copy" gives the agent name, element, duration, easing and delay.
- **Why it may be wrong:** Chrome's [Animations panel](https://developer.chrome.com/docs/devtools/css/animations) already scrubs, though it is hidden in DevTools and does not follow the lab's frames. `requestAnimationFrame` motion is not covered. Do not build a keyframe editor; the agent edits the CSS.
- **Check:** scrub a looping, a one-shot and a scroll-driven animation; the last must show progress, not milliseconds.

### MKT-3 Point at an element and leave a note

High · M · by reading

- **What and why:** press `C`, click an element on the canvas, type a note, copy. The agent gets the source file, screen name, selector, visible text, size and the note. Today the user has to describe the place in words.
- **Evidence:** [Agentation](https://github.com/benjitaylor/agentation) does only this and had 2,017,126 npm downloads in the week to 23 December. [Paper](https://paper.design/build-log) added comments for teammates and agents; [Figma](https://www.figma.com/release-notes/) is rolling out comments that call its agent.
- **In this lab:** a built page has the same path as its source (`wireframes/screen-item.html`), so the file is known without a map. Selection runs inside the screen and reports by message, like `bridge.js` does for links. Notes live in `localStorage` with "Copy all as Markdown". Build it; Agentation needs React 18 and its licence is PolyForm Shield, not open source.
- **Why it may be wrong:** notes stay in one browser. A shared list needs a server, which the lab avoids. An element from an `<include>` resolves to the screen, not the part, unless the build stamps the part's name.
- **Check:** give a fresh agent only the copied text for ten notes; it must open the right file each time.

### MKT-4 A page of what changed

High · L · by reading

- **What and why:** one page with each screen an agent's work affected, before and after, grouped from the changed part up to the screens that use it. Agents make most edits, and a diff of shared HTML does not show what moved.
- **Evidence:** among commits that touch screens, the median touches 14, 17, 9 and 21 screens in Forks A, C, D and G. Storybook 11's [UI review](https://storybook.js.org/docs/ai/skills/ui-review) groups an agent's changes this way for components. Fork A built its own comparison pages with side-by-side, overlay and difference views.
- **In this lab:** `yarn changes [base]` builds the base in a temporary git worktree, follows `<include>` and CSS to list affected screens, screenshots both and writes a static page outside `dist/`. In a small test, seven template screens took about half a second to capture and gave identical images twice.
- **Why it may be wrong:** `theme.css` affects everything, so large labs need a cap and pixel comparison to drop unchanged screens. It needs a browser as a dev dependency. Playwright warns that [rendering differs between machines](https://playwright.dev/docs/test-snapshots), so compare on one machine and do not commit the images.
- **Check:** change one kit part; the page must list every screen that includes it and nothing else.

### MKT-5 Export to PNG and MP4

High · M · mechanism tested

- **What and why:** `yarn export <screen or board> [--scale 3] [--transparent] [--mp4]`. Icons, branding, store images and motion clips all have to leave the lab as files.
- **Evidence:** 24 scripts in Forks B, C, E and G drive a browser or take screenshots. Figma's MCP has [`download_assets` and `export_video`](https://developers.figma.com/docs/figma-mcp-server/tools-and-prompts/); [Onlook](https://github.com/onlook-dev/onlook) exports HTML, PNG, JPEG and PDF.
- **In this lab:** one script that opens the built page and seeks its animations frame by frame. Tested: one second at 30 fps gave 30 distinct frames and a valid MP4, with capture taking about a second. Two runs matched on 23 of 30 frames byte for byte; the cause of the other seven was not found, so exact repeatability is still to be solved.
- **Why it may be wrong:** it adds a browser and, for video, `ffmpeg`. Keep both optional and share the browser with MKT-4. SVG sources should be copied, not re-exported.
- **Check:** exported size equals the element's size times the scale; a transparent icon has an alpha channel.

### MKT-6 Desktop and tablet frames

High · M · by reading

- **What and why:** a screen says which device it is, and the canvas, sheet and viewer draw it that way. The lab replaces Figma for "whatever suits the need", but only knows a 390 × 844 phone.
- **Evidence:** Forks A, B and E each carry their own desktop frame, two at 1280 × 800 and one at 1440 × 900. [Onlook](https://github.com/onlook-dev/onlook) shows mobile, tablet and desktop frames side by side.
- **In this lab:** take Fork E's approach, `data-lab-device="desktop"` on `<html>`, with sizes in `core/tokens.css`. One attribute describes the design; nothing else is wired. The same file can be framed twice to compare widths.
- **Why it may be wrong:** each size adds cases to fit, culling and the viewer. Ship three sizes, not a device catalogue.
- **Check:** a phone and a desktop screen in one row fit, open full screen and return correctly.

### MKT-7 Native sheets and dialogs the lab understands

Medium · S · gap reproduced

- **What happens:** `popover`, `<dialog>` and `command` / `commandfor` already open sheets and dialogs in a screen with no script, in all three engines. The lab does not notice. There is no hotspot outline, ↺ Reset stays unlit, and `yarn links` lists the working buttons under "does nothing". `CLAUDE.md` rule 3 does not allow for them, so a confirm dialog becomes a separate screen with a hand-drawn background.
- **Evidence:** all three features are in every current browser. Overlays are common: 115 and 89 screens in Forks C and D match a dialog or sheet name or part.
- **Fix:** treat `[popovertarget]` and `[commandfor]` as "changes the UI" in `hotspots.css`, `scripts/links.mjs` and rule 3, and send `screen:changed` on the `toggle` event. Update `components/wf/dialog.html` to offer it.
- **Why it may be wrong:** a separate screen is still better when the overlay needs its own note and place on the canvas. Allow both.
- **Check:** a sample screen with both controls shows dotted hotspots, lights ↺ and appears as "changes the UI" in `yarn links`.

### MKT-8 A check that names the broken rule

Medium · M · by reading

- **What and why:** `yarn check` reports `screen-x: hex colour in class` or `ink-muted on surface: contrast 3.9`. The token rule is a grep an agent has to remember, and nothing checks contrast.
- **Evidence:** [Claude Design](https://claude.com/blog/claude-design-stays-on-brand-for-daily-work) checks its output against the design system before showing it. Google's [DESIGN.md linter](https://github.com/google-labs-code/design.md) (30,245 stars) checks token references and WCAG contrast and returns JSON. In a [160-run test](https://www.braintrust.dev/evals/paper-vs-figma-mcp) of agents recreating web pages, how often they looked at their own screenshots had almost no correlation with quality, which favours fixed rules over "look again". Fork D wrote its own design-system check.
- **In this lab:** extend the parsing in `scripts/links.mjs`: palette classes and hex in hi-fi, colour in wireframes, contrast of declared token pairs, a missing reduced-motion rule. Add a JSON output and run it in CI.
- **Why it may be wrong:** false alarms teach agents to ignore it. Start with rules `CLAUDE.md` already states, and leave taste out.
- **Check:** one fixture per rule fails with that rule's name; the template passes.

### MKT-9 Real transitions between screens

Medium · S · mechanism tested

- **What and why:** a card that grows into the detail page, or a push from the right, when a link is clicked. This is Figma's Smart Animate in plain CSS.
- **Evidence:** cross-document view transitions reached every major browser on 8 December 2026 with [Firefox 162](https://developer.mozilla.org/en-US/docs/Mozilla/Firefox/Releases/162). Figma's agent now [edits transition timing and easing](https://www.figma.com/blog/9-figma-agent-updates/).
- **In this lab:** add `@view-transition { navigation: auto }` and give the shared element the same `view-transition-name` in both screens. Tested: it runs inside canvas frames and the full-screen viewer in all three engines over http. From `file://` it worked in Chromium, not in WebKit, and only on the canvas in Firefox; the link still opens. Add two or three named transitions to `styles.css` and an example pair to the sample flow.
- **Why it may be wrong:** names must be unique in a page, and it must switch off for reduced motion. Leave it opt-in per screen.
- **Check:** `pagereveal` reports a transition in the viewer; reduced motion shows none.

### MKT-10 A theme switch per screen

Medium · M · by reading

- **What and why:** see one screen in light, dark or another brand without copying it. The lab's own Light / Dark deliberately leaves designs alone, so designs have no equivalent.
- **Evidence:** Figma's [variable modes](https://help.figma.com/hc/en-us/articles/15343816063383-Modes-for-variables) exist to avoid duplicate designs. Fork G already built this for exploration rounds, with up to four palettes per variant.
- **In this lab:** bring Fork G's idea into the template: the host sends a theme name, the screen sets one attribute on `<html>`, and `theme.css` holds the overrides. The switch appears only when more than one theme exists. Use a hash for the initial theme: `screen-x.html#…` builds, but a link to `screen-x.html?…` failed the build in testing.
- **Why it may be wrong:** single-theme projects gain nothing, so it must stay invisible for them.
- **Check:** switching changes the screens and not the lab around them.

### MKT-11 Quick open

Medium · M · by reading

- **What and why:** ⌘K, type a few letters, land on that screen in any section. The Groups list covers one canvas only, and Fork A has 2,136 screens.
- **Evidence:** tldraw's latest release, [5.7](https://tldraw.dev/releases/v5.7.0), added a ⌘K command palette.
- **In this lab:** the build writes a small classic script with every screen's title, section and page, because `fetch` of a JSON file fails on `file://`. The palette is a `<dialog>`; a result opens the canvas at that frame.
- **Why it may be wrong:** labs under about 50 screens will not need it, and agents search files directly.
- **Check:** find a screen in another section from `file://` using only the keyboard.

### MKT-12 Tune tokens live

Medium · M · mechanism tested

- **What and why:** sliders and colour fields for the tokens in `theme.css`, applied to every screen in view, with "Copy changes" for the agent. Finding a radius or a tint by eye takes many prompts.
- **Evidence:** [DialKit](https://github.com/joshpuckett/dialkit) does this for running interfaces and copies a prompt with the final values. Claude Design and v0 also offer direct adjustments.
- **In this lab:** `computedStyleMap()` listed the page's 23 `--color-*` variables on `file://` in all three engines, so the panel can build itself. Tailwind's own colours are among them and must be filtered out. Changes go to frames by message and vanish on reload; `theme.css` stays the only source.
- **Why it may be wrong:** it invites endless adjusting, and saving from the page would need a server. Copy only. Build it after MKT-2, which can share the panel.
- **Check:** a changed radius shows on all visible screens, and the copied lines paste into `theme.css` unchanged.

## Web standards a plain-HTML lab gets for free

| Feature | Support today | Use |
| --- | --- | --- |
| Web Animations, container queries, `<dialog>`, `:has()` | widely available | freely |
| `popover`, `command` / `commandfor`, `@starting-style` | all browsers | freely; see MKT-7 |
| Cross-document view transitions, anchor positioning | all browsers since 8 December 2026 | designs; see MKT-9 |
| Scroll-driven animations | all browsers since 27 October 2026 | after MKT-1 |
| Container style queries, `sibling-index()` | all browsers since May and August 2026 | designs |
| CSS `if()`, `@function`, customizable `<select>` | not Firefox | not in shared kit parts |
| Speculation Rules | not Firefox | skip; local pages load fast already |
| `interpolate-size`, scroll buttons and markers | Chromium only | experiments only |
| Design tokens format (DTCG) | [stable since October 2025](https://www.w3.org/community/design-tokens/2025/10/28/design-tokens-specification-reaches-first-stable-version/) | export only, when an app or tool needs it |

New features work in the lab before they work for a product's users. If a design is meant for older phones, the support date matters more than the lab.

## Popular, and not worth copying

- **Drawing tools, drag-to-edit and multiplayer cursors** (Figma Draw, Paper, Penpot). They serve people who draw by hand. Here agents write the HTML and git carries the collaboration.
- **A built-in agent or chat** (Figma, Framer, v0). The team already works in one, with its own skills and memory.
- **An MCP server for the lab** (Paper, pen.dev, Storybook, ProtoPie, Rive). Those tools need one because the design sits behind an app. Here it is files an agent can already read and write. Commands with JSON output are enough.
- **A keyframe timeline editor** (Figma Motion, Motion Studio). It would be a second way to edit CSS. Scrubbing gives most of the benefit.
- **Branching inside the tool** (Figma, Framer). Git branches and worktrees do this. What is missing is the visual comparison, MKT-4.
- **Prototype variables and conditions** (Figma, ProtoPie). Within a screen, `aria-*` with `:has()` covers simple cases. Carrying values between screens would add a small programming language to the markup.
- **Moving to Storybook, Ladle or Histoire.** They expect a component framework and would end the no-wiring rule.
- **A Rive or Lottie runtime in the template.** No fork has a file of either kind. Add one in the project that needs it.
- **Shaders, generative plugins, Sites, CMS and backends** (Figma, Framer, v0). They are different products.
- **A specs document type** (Figma Specs). Canvas notes and the existing docs do this job; the lab's rule is few docs.
- **`DESIGN.md` as a second token file.** `theme.css` is the source. Two copies drift.

## Checked and fine

- Real HTML on the canvas, tokens as CSS variables, and designs in git next to the code: the same choices the newest tools make, without their call limits.
- Three directions side by side, then pick and repeat, is how a [published Paper workflow](https://tympanus.net/codrops/2026/11/24/designing-agents-paper/) runs. Explorations rounds already do it.
- That author also found that a state needs its own artboard only when the layout changes. `CLAUDE.md` rule 1 already says so. The guess that forks copy whole screens to show states did not hold: only 3 of the state screens compared were at least 70 % the same as their base screen.

## Not covered

- Figma's release notes before 14 December 2026 did not load; older items come from its blog and help pages. Its Sites help page and Framer's branching guide did not load either, and only the product page was read for Make.
- Play: its site is gone. Search results say Apple bought it in 2026, but the articles would not open, so this is unconfirmed. Rive's changelog also failed to load; its documentation was read instead.
- No tool was tried hands-on. Download counts include automated installs, so they show use, not satisfaction.
- The shortlist was not tested with the two users. Whether they want live tuning (MKT-12) or a theme switch (MKT-10) is a question for them.
