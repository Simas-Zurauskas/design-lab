# Design Lab

An HTML design workbench — our Figma replacement for producing app designs.

Everything is plain HTML + Tailwind, so AI edits it natively (no design-tool round-trips), every change is a
reviewable diff, prototypes are actually clickable, and the design tokens you approve are the exact CSS the
real app ships with. The design-to-dev handoff step disappears.

## The workflow

Each step is a page in the sidebar. They all scroll and share one layout; Wireframes and High fidelity also have a
**Flow** view, the same screens on a pan/zoom canvas, like a Figma page:

1. **Explorations** — drastically different visual directions, a round at a time: each direction a description
   board (a style tile) above its live screens. The menu beside the title switches rounds; keep what fits.
2. **Design System** — the rules of the chosen look: its colours, with their contrast measured, type, layout, principles and
   accessibility. The values are design tokens in one file, `src/theme.css`, and the page reads them from there.
3. **Wireframes** — grayscale flows, so feedback stays about structure, not colors: one page per *package* of
   journeys, a row of screens for each, and under a screen the states it can be in, drawn or not yet. All built from a
   shared gray kit drawn on the design system's geometry.
4. **Components** — the building blocks, made only from those tokens.
5. **High fidelity** — screens composed from the components; re-skinning for the next app = swapping `theme.css`.

After them, in the sidebar, come the **features in the works** (a change to an app that exists: today's screens beside the
new ones) and the pages for **brand and launch**: logo and app icon, emails, the store listing, the website.

**What is in it now:** a small finished project to look at and copy from, *Skerry*, an app that tells sea swimmers when to go
in: four screens in gray and in colour, on phone and desktop, light and dark, with the parts, the rules, a feature and the pages for
launch around them. `yarn new project "Name"` takes it out and leaves a blank lab.

## Start a project

The template is a public repository, and a copy keeps pushing to it until you change that. Before the first commit:

1. **Private remote** — in the copy: `git remote rename origin template`, then
   `git remote set-url --push template no-push`, then `git remote add origin <the project's private repository>`.
   `git remote -v` must show the private address on the `origin (push)` line.
2. **Empty it** — `yarn new project "Name"` lists what of the sample would go and which files of yours stay; the same with `--yes` does it.
   The rounds under Explorations stay too. The name goes in `src/theme.css` (`--project`): the lab shows it over the sidebar and
   in the browser's tab, so several labs open at once are easy to tell apart.

For client work, do the next section before the first client file goes in.

## Before client work

- **A login in front of the lab** — if you put the lab online, it is public until the host asks for a login. Turn that on
  for every address it has, branch previews too, and remove a person when they leave. Check it signed out:
  `curl -I <address>` must answer with a redirect to the login.
- **A protected default branch** — in the repository's settings on GitHub, under Branches: changes arrive by pull
  request, administrators included. Agents work through their own account, which can open a pull request and cannot
  approve or merge one.
- **A commercial AI account** — client material is not worked on from a personal plan. Write the account type, and
  every other service that sees the material (image tools too), in this file. Designs use invented people and data.
- **Accessibility target** — designs aim at WCAG 2.2 AA.
- **Who merges an approval** — in `.github/CODEOWNERS`, replace `@REPLACE-WITH-OWNER` with the people who may merge one,
  and switch on "Require review from Code Owners" for the default branch. Until then anyone who can push can.

## Quick start

Needs Node 22 or later and Yarn 1.

```sh
yarn            # install
yarn dev        # http://localhost:1234 — opens into Explorations (--host: also for a phone on the same network)
yarn new        # start a project, a screen, a package, a feature, a part, a round or a page for launch, with its place in the lab
yarn verify     # the design rules and broken links: one line per problem, nothing when all is well
yarn links      # print what links to what, per section
yarn uses       # what there is to build with: every part in a line (yarn uses button: how to use it, and where it is used)
yarn shot       # a PNG of a screen or a page in process/shots/, with its layout problems (yarn shot hifi/today)
yarn shot --diff  # which screens changed since the last commit, before and after (--base <commit>: since that one)
yarn export     # icons, logos, favicon, app icon and share image as files in exports/ (--screens <section>: store screenshots)
yarn build      # dist/ — fully static, works from file:// or any host
yarn smoke      # the workbench tested in a browser (once per machine: npx playwright-core install --only-shell chromium)
yarn test       # + yarn typecheck, yarn smoke: the workbench's own tests. CI runs them when the workbench changed; build and verify always
yarn release "Checkout, round 2" --scope hifi/round-shop.html   # freeze one feature (see Releases and approval)
```

## Using it

- **Screens | Flow** (header, on Wireframes and High fidelity) — the screens in rows to read, or all of them on the canvas to
  see how they connect.
- **The canvas** (Flow) — scroll to pan, pinch or ⌘/Ctrl+scroll to zoom, drag empty space (or Space+drag, or
  middle-drag anywhere) to pan. `+` / `−`, Shift+1 fit, Shift+0 real size, `?` for all shortcuts. Screens show
  at real device size at 100%; click a group's title — or its name in the **Groups** list, top-left (switch it
  Off / On in the header) — to zoom to it. It opens showing everything; one with too many screens to read their
  names, at its first group. Coming back to it shows the screen you left.
- **The sidebar** — the standard pages, with how much is in each, then every feature in the works until it is in the app. A blue
  dot: it waits for your look.
- **A feature's page** — the step it is at, how much is drawn, today's screens beside the new ones, and its new parts.
- **Components, and the Kit under Wireframes** — every part with its states, when to use it and the screens it is on: press *Used on*
  for the list.
- **Screens are live** — click through them right on the page; drag to scroll inside one. Chips, switches and
  choices really toggle, menus and dialogs really open. ↺ on a screen (or ↺ Reset all) brings it back to how it opened; it lights up once
  something changed.
- **Find** — `/` or ⌘/Ctrl+K (or the header's button), part of a name, Enter: goes to a screen, a group or a board of this
  page, or to a screen on any other page.
- **Link to a screen in its place** — point at a screen and press the link button above its right corner: the copied
  address opens this page at that screen.
- **Point an agent at something** — Alt-click (⌥-click) it, in a screen or on a board, and paste: a reference with the
  file, the element, its text, size and place.
- **Hotspots** (header) — outline what can be clicked: solid goes to another screen, dotted changes the screen
  in place. Off / Hover / Always. While they show, pointing at a link draws a line to the screen it opens, like
  Figma's prototype view.
- **Motion** (header) — run every animation at 0.5×, 0.25× or 0.1×, or
  replay them. Full screen adds play / pause, a scrubber, Loop and Copy
  timings (durations, delays, easing and keyframes as JSON). It covers CSS animations and transitions, not ones that follow scrolling and
  not what a script draws itself; the menu says when a screen has those. The button is greyed out, and says why, while there is
  nothing it could slow or replay.
- **Scrolling** — scroll over a screen scrolls the page. A small mouse sign beside its name says a screen scrolls: click it,
  then scroll, or drag the screen itself; a desktop also has a scrollbar.
- **Explorations rounds** — a page that scrolls like a document. Screens are real size, scaled down together when the window is narrow. The menu next
  to the title switches rounds; **Groups** lists the round's sections beside it.
- **Phone, Desktop, Both** (header) — a project says once which devices it is designed for, and its wireframes and finished screens
  are drawn for all of them. The switch shows every screen on one device, or on both beside each other; it holds for all pages and full
  screen, where a click on one device takes the other along. Every device has the same frame. A single screen can be drawn for
  another size: small and large phone, tablet, a small desktop, or any size you name.
- **Theme modes** — a design with a dark mode (or any other second mode) gets a **Mode** switch in the header and in full
  screen. It turns every screen on the page; *As set* leaves each one in the mode its place on the canvas asks for.
- **Full screen** — click a screen's name: it opens in its device's frame with ‹ Gallery, ↺ Reset, Hotspots and Motion, and
  the address bar follows you as you click through. `←` and `→` step through the screens of the page you opened it
  from ("3 of 14"), also a feature's page with screens of another section; ‹ Gallery or Escape goes back to it.
- **Present** — in full screen: hides the lab's controls and the screen's name. Step with the arrow keys, leave with Escape.
  The address then ends in `?present`. Opened as a link, it shows that one screen, without steps, and Escape leads to the lab:
  send it to the team only. A client gets a release (see Releases and approval).
- **Light / Dark** — bottom of the sidebar; it themes the workbench, never the designs.

## Releases and approval

A release is a frozen copy of one feature: the screens of one page, or of one row of it, kept as they were built.
Later work on the designs does not change it.

- **Make one** — commit the designs, then `yarn release "Checkout, round 2" --scope hifi/round-shop.html` (one row:
  `--scope "hifi/round-shop.html#Checkout"`; single screens: `--scope hifi/screen-cart.html,hifi/screen-pay.html`). It writes
  `releases/checkout-round-2/` and tags the commit `release/checkout-round-2`. Commit the folder and push it with the tag.
- **Show it** — to the team, on a lab that is online, send the link the Review page gives for the release. To a client, send
  `site.zip` from that folder, not a link to the live lab, where unfinished work shows. Unzipped, `index.html` opens in any browser with
  nothing installed. A frozen page shows the release's name, date
  and code, and nothing of the lab around it. A link to a screen outside the release does nothing there. The copy holds
  only the styles, pictures and fonts its screens use, so it says nothing of unreleased ones.
- **Record the answer** — the person answers by email or chat and quotes the release code. Then
  `yarn release approve "Checkout, round 2" --code 7F3A-91C2 --by "Name, role" --how "email of 2 May"`; add
  `--except cart,pay` for screens they did not approve. `yarn release refuse "…" --by … --how …` records that changes
  were asked. The command only writes the record: it counts once a person merges it.
- **Statuses** — once a release exists, `yarn build` writes one above each screen's name. It follows from the records
  and is never typed in:
  - *Draft*: in no release, or changed and never approved.
  - *In review*: in a release that has no answer yet.
  - *Changes asked*: the release was refused, or the screen was left out of its approval.
  - *Approved*: still what was approved.
  - *Changed since approval*: no longer what was approved. Going back to the look of an older release counts too.
  - *Record damaged*: a file in `releases/` was edited or lost. Restore it from git.

  `yarn release status` lists the approved screens that changed, and why. `yarn dev` shows no statuses.
- **Review** — the Review page (sidebar) shows the release that waits for an answer beside the one approved before it,
  says what differs in each screen, and turns the reviewer's notes into one message with the release code. A note
  arrives as the person's words: read it and write the task yourself, do not paste it into an agent.

## Building from a release

The build ticket names the release and the screen: "Release *Checkout, round 2*, screen `hifi/screen-cart.html`".

- **The source** is `src/` in this repository at the release's git tag, `release/checkout-round-2`. The screen's file shows
  which parts it includes. **The picture** to compare with is the frozen page.
- **Differences on purpose** go in the pull request, one per line: "Differs from the design: … because …".
- **The product's agent instructions** need only this:

  > Design: `<lab repository>`, release `<name>`. Read the screen's source at the tag `release/<id>` to see which parts it
  > includes. For each part, search this repository for a component that already does the job, and use it. Shared
  > components are in `<folder>`. Write a new one only when there is none.

- **Which side leads** is decided once per project and written in this file.
  - *Lab first*: the product imports `src/theme.css` if it uses Tailwind v4. A component built from a part may say so in a
    comment, `@lab hifi/button`, one part per line.
  - *Code first*: the product's tokens and components are the source. `theme.css` holds the same light and dark values,
    and each lab part a feature uses says `mirrors: <package> <Component>` in its header comment. A person checks those
    lines at each release. For the first feature, draw the product's navigation and header once, as a lab part with a
    `mirrors:` line. Screens still in the old design tool are linked from the ticket, not redrawn.
- A map of the product's code points here for the design and does not copy it.

## Layout

| Where | What |
| --- | --- |
| `src/explorations/` · `src/design-system/` · `src/wireframes/` · `src/components/` · `src/hifi/` · `src/feature-<slug>/` · `src/brand/` · `src/emails/` · `src/store/` · `src/website/` | The sections; screens are `screen-*.html`. Explorations has a page per round (`round-NN.html`), Wireframes and High fidelity a page per package (`round-<package>.html`, its flow in `round-<package>-flow.html`); their `index.html` opens the latest round or the first package. |
| `src/theme.css` | All design tokens — the single source of truth for hi-fi. |
| `src/components/` | Shared design parts via `<include>` with JSON props — edit once, changes everywhere (the gray wireframe kit in `components/wf/`, themed ones in `components/hifi/`). |
| `releases/` | One folder per release: `release.json` (what was frozen), `site.zip` (the frozen pages), `answers.json` (the approvals and refusals). Written by `yarn release`, never by hand: CI fails on an edited record or a missing archive. |
| `src/_lab/` + `scripts/` | **The workbench itself** — map in [`src/_lab/README.md`](src/_lab/README.md). Only changed on purpose; day-to-day design work never touches it. |
| `process/` | Working files: briefs, logs, screenshots. Not in git. |
| `AGENTS.md` | How AI agents work in this repo — rules, where things go, recipes. Codex and most other tools read it directly; `CLAUDE.md` loads it into Claude Code. |
| `.claude/settings.json` | Makes Claude Code run `yarn verify` on each design file it edits, so a broken rule comes straight back to it. |

Icons are [Lucide](https://lucide.dev), inlined at build time — `<i data-lucide="name" class="h-5 w-5"></i>` works in
any screen (a misspelled name fails the build).

## Sharing

`yarn build` writes a self-contained `dist/`: open it from the filesystem, or put it on any static host.

The lab has no password of its own. Anyone with the address can open it online until the host asks for a login ("Before
client work"). On a host that reads a `_headers` file (Cloudflare, Netlify), that file tells search engines not to index the
lab, stops other sites from framing it, and lets browsers cache scripts and styles.

## Gotchas

- Links to screens that don't exist yet **fail the build** — use `href="#"` until the target exists.
