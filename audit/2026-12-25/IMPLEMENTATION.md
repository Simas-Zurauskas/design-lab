# What was built from the roadmap

Phases 1 to 7 are built. Phase 0 (accounts and host settings) is not started: it needs the owner.

## The owner's decisions

The owner accepted the recommendations: a test browser, no password screen, no Notion embed, and the recommended defaults
for the rest. D8 (the build tool) was decided later: replace Parcel now, because large projects compiled too slowly.

## Where the result differs from the roadmap

| Item | Difference |
| --- | --- |
| 4.1 | The command is `yarn verify`. Yarn 1 has a `check` of its own that always passes. |
| 3.1 | A frozen copy holds only the styles, pictures and fonts its screens use, so a client cannot read about other screens in its files. |
| 3.5 | Removed again at the owner's request, with both `wrangler` files: the lab does not deploy itself. A client gets a release as `site.zip`. |
| 5.4 | A design script needs `data-lab-script`. Wireframes and the wireframe kit may not have one. |
| 5.6 | Exports are drawn in Chromium only, whatever browser the tests use. |
| 6.1 | Find also works on sheets, so it lives in `src/_lab/find/`. |
| 6.3 | A big canvas opens at a readable size. Its frames load as they come near the view. |
| 7.1 | The dev server compiles a page when a browser asks for it, instead of building everything first. Scripts written as modules are bundled with esbuild, the one new dependency. |

## The new compiler

Parcel is replaced by the lab's own compiler, used by `yarn build` and `yarn dev`. The heavy parts are native code: Tailwind's scanner and
Lightning CSS are Rust, esbuild is Go. Measured on one laptop, on copies of real projects and on generated labs:

| Lab | `yarn build` with Parcel | `yarn build` now | An edit in `yarn dev` now |
| --- | --- | --- | --- |
| The template, 15 pages | about 2 s | 0.2 s | |
| Generated, 600 screens | 5.3 s | 0.9 s | |
| Generated, 2,400 screens | 35.7 s | 1.5 to 1.7 s | 0.07 s |
| Real project, 630 pages | 43 to 50 s | 2.9 s | 0.25 s |
| Real project, 687 pages | 24.5 s | 3.7 s | |
| Real project, 2,209 pages | 190 s | 7.2 s | 0.45 s |

- `yarn dev` starts in 0.13 s whatever the size. The first page then takes 0.2 s on the generated lab of 2,400 screens and about
  3 s on the project of 2,209 pages, where Tailwind first reads 944 MB of source files.
- A maintained Rust bundler was tried on the 2,400 screens: Vite 8 took 6.1 s, and it left out the lab's classic scripts, so
  the pages did not work.
- On the template all 15 pages have the same content as with Parcel, and 14 look the same pixel for pixel. The other one, a canvas, also differs between two Parcel builds.

## What was measured

| Check | Result |
| --- | --- |
| Canvas of 50 screens, before and after | Ready 5.7% later, 6.5% more main-thread time (limit: 10%) |
| Canvas of 200 screens, as it opens | Ready 60% sooner, 68% less main-thread time; 60 frames load instead of 200 |
| Which screens a part change touched (`yarn shot --diff`) | Exactly the two that include the part; no edit, no difference |
| Upgrading the workbench under an approved release | No approved screen marked as changed |
| A fresh agent given ten copied references (4.7) | Opened the right file ten times of ten |
| A fresh agent given only the hand-off text and a release (3.4) | Listed all seven parts of the screen |
| Frozen screens against the live ones, 20 screens on phone, tablet and desktop | The same picture, pixel for pixel |
| `yarn smoke` | 148 checks, no problems in Chromium, WebKit and Firefox |
| `CLAUDE.md` | 12553 bytes, from 15,789, with the new commands in it |

The short `CLAUDE.md` was compared with the long version on five design tasks, two fresh agents for each. All
four finished every task, edited no workbench files and named the same changed screens. Cost was about the same ($0.96
and $1.01 with the long file, $1.14 and $1.07 with the short one), so the short one stays. Two runs each cannot show a small difference.

A browser tab crashed once while a canvas with 200 loaded frames was measured. It did not happen again in 64 more loads
of the old and new versions, and the cause is not known.

Two fresh reviewers then went through the result, one looking for defects and one following the docs as a new user. The
first reproduced 12 defects, most of them in releases; the second found 10 faults in the tools and 6 in the docs. All were fixed
before this was finished, and the release defects have tests.

A third reviewer tried to break the new compiler and reproduced 15 defects, among them a crash of `yarn dev` and pages that
stayed old after an edit made while they loaded. All were fixed and nearly all have a test. A check that sometimes failed also led to an
older bug: on a slow load a screen was not replayed when it came into view. That is fixed too.

## Known limits

- The status of a screen (approved, changed) appears after `yarn build`, not in `yarn dev`.
- A change of the SVG minifier or of a Tailwind utility marks the screens that use it as changed.
- The theme mode a canvas gives a screen is recorded in a release and not compared: turning an approved group dark marks
  nothing.
- A release with a screen that runs a script from another site keeps the lab's whole stylesheet. The command says so.
- `yarn shot --diff` compares screens. It does not compare component boards or the Design System page.
- The project of 2,209 pages needs about 4.5 GB of memory to build, nearly all of it for Tailwind reading its source files. Parcel needed 4.8 GB.
- Two `yarn shot` runs in one folder at the same time disturb each other.
- Opened from a file, not a server: Present ends on a reload, and Reduced motion is only partly applied.
- After an edit reloads the page, a design script starts again and its values are lost. A frame in a theme mode other
  than the default may flash.
- `yarn export` warns about fonts and CSS transforms in an SVG but cannot embed them.
- On a phone the lab's button sits over the status strip of a full-screen design. `?present` in the address removes it.

## Not tried

- A lab online behind a login, and a client opening a release.
- Safari itself, Windows, a real phone, a trackpad. All browser results are headless Chromium, WebKit and Firefox on macOS.
- The CI workflow on GitHub.
- Any of it with a designer, a product owner or a client. "Prove on a real project" in `ROADMAP.md` lists what to watch.

## Left for the owner

1. Give each project made from the template its own private remote (0.1).
2. Put a login in front of each client lab (0.2).
3. Run client work on a commercial AI account (0.3).
4. Name the approver in `.github/CODEOWNERS`.
