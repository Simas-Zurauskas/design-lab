# The lab as a workplace for agents

An agent can add screens here quickly, but it works nearly blind. Of 31 typical mistakes, 21 pass every gate, and no command shows the agent what it drew. `yarn build` can also exit 0 while `dist/` holds the previous version of a page, and it stays wrong on every rebuild until the cache is bypassed. Three commands cover most of the gap: `yarn check` (design rules), `yarn shot` (pictures and a diff against HEAD) and `yarn new` (scaffolds). I built and tried all three in a clone. Fix the build flag and `?bare` first, because the other tools depend on both.

The prototypes are in `prototypes/agent-tools/`. They are working drafts, not finished code. Forks are called Fork A to H, as in the other reports.

## Findings

### AGT-1 · A green build can contain the old page (high, S, reproduced)

After git restores a file and an agent edits it again, Parcel sometimes misses the edit. `yarn build` exits 0 and `dist/` still shows the earlier version. In all nine cases I followed up, two more builds were still wrong and `--no-cache` was right.

| Sequence (edit, build, restore, wait 1 s, edit, build) | Stale builds |
| --- | --- |
| Restored with `git checkout` | 9 of 33 |
| Restored by unlink and create, which is how git writes a file | 4 of 95 |
| The same, with `--watch-backend brute-force` | 0 of 95 |
| Restored by writing in place | 0 of 30 |
| Plain edits, nothing restored | 0 of 25 |

It also corrupted this audit's own mistake test. A missing include file and broken include JSON both "passed" the build there, and both failed it when run again.

- **Cause:** not found. A direct test of `@parcel/watcher` 2.6.0 reported the change every time (60 of 60), so the loss is probably later, in Parcel 2.16.4's cache.
- **Reproduce:** `stale5.py` (git) and `stale6.py` (no git), on macOS.
- **Fix:** in `package.json:21`, use `parcel build --public-url ./ --watch-backend brute-force`. On a clone of Fork B (587 screens) a cached build took 1.1 to 1.4 s with the flag and 1.9 s without. `--no-cache` is the certain fix, but takes about 46 to 49 s there against 1.3 s on the template. Use it for releases.
- **Verify:** run `stale5.py` with the new command, 60 rounds, zero stale. I did not run the flag against the real `git checkout` trigger, and 4 against 0 in 95 is suggestive, not proof.
- **Seen once:** after many restores, a build failed with 54 unresolved script refs in untouched pages, and `--no-cache` cured it. Sixteen later builds after adding pages did not reproduce it.

### AGT-2 · 21 of 31 typical mistakes pass every gate (high, M, reproduced)

I made one mistake at a time in a clone and ran the gates. Lint, typecheck and test do not read designs, so only `links` and `build` can catch these.

| Mistake | Caught today by | Prototype `yarn check` |
| --- | --- | --- |
| Hex, or `text-red-500`, in hi-fi | only the grep in `CLAUDE.md:54`, which no script runs | yes |
| `text-orange-500`, `bg-black`, `oklch(…)` or an inline `style` colour in hi-fi | nothing (the grep lists 9 of Tailwind's hues) | yes |
| A colour or a theme token in a wireframe | nothing | yes |
| `<script>` or `onclick` in a design | nothing | yes |
| No lab chrome include | nothing | yes |
| No `<title>` | `links`, only if the screen is on a canvas | yes |
| Screen on no canvas | nothing | yes |
| Misspelled include local | `links`, by luck: the row lost its name | yes, lists the locals the part reads |
| Broken include JSON, missing include file | `build` (`links` also catches the JSON), with misleading or long errors | yes, with file and line |
| Unknown class (`bg-surfce-raised`), missing token (`text-warning`) | nothing | yes, suggests the near name |
| Duplicate id, `aria-labelledby` to nothing | nothing | yes |
| Radio outside a radiogroup, `div role="button"` | nothing | yes |
| `md:` in a board, a page name the build ignores | nothing | yes |
| Unknown icon | `build` | yes |
| Link to a missing screen | `links`, `build` | yes |
| Frame title out of step, icon link without a name | `links` | yes |
| `data-page` copied from another screen | nothing | no |
| System file edited | nothing | no, see AGT-5 |

The prototype is 166 lines and runs in about 0.3 s on the template. It asks Tailwind's own design system what each class compiles to, so it finds a non-token colour in any utility. That API is exported as `__unstable__loadDesignSystem`, so pin Tailwind and cover the call with a test.

I then ran it read-only on six forks it was not written from. The first version reported over a thousand problems, most of them false (class names used as hooks, values inside `{{ }}`). After tightening, two forks were clean and the rest reported between 5 and about 30 each. No palette colour was reported in any of them, so agents already follow that rule. What slips through is include locals the part ignores (42 reports in two forks), missing chrome includes and unframed screens.

- **Fix:** add `scripts/check.mjs` as `yarn check`, with `yarn links` problems included, and tests that hold one case per rule. Print one line per problem: `file:line  rule  what is wrong and what to use`. Accept file arguments. Replace the grep in `CLAUDE.md:54` with the command. Call it from `yarn build` too: two forks have no CI workflow left, so CI alone will not enforce it.
- **Verify:** `mistakes.py` reports a catch for 29 of the 31 cases, and the unmodified template prints no problems.

### AGT-3 · No command shows an agent what it drew (high, M, reproduced)

None of the five tasks below could be confirmed from the docs alone: they never say how to look at a result. Forks filled the gap themselves. In five of the seven larger forks, 76 files drive or mention a headless browser, and 41 scripts import a browser driver by an absolute path in one user's home folder, so they fail for the second user.

- **Fix:** `yarn shot <section>/<slug> …` for a screen (390 × 844 at 2x, `--full` for its scroll height) and `yarn shot <section>/<round> "Group title"` for a canvas zoomed to a group. It should build first, write PNGs to a git-ignored folder, and print the paths with page errors, sideways overflow and targets under 24 px. The prototype is 78 lines and took 5 s for four pictures, build included.
- **Cost:** one dev dependency, `playwright-core`, plus a browser. A browser-regression suite could share both.
- **Verify:** break a layout, run the command and see it in the PNG. An unknown page name lists the near ones.
- **Depends on:** AGT-1 and AGT-4.

### AGT-4 · `?bare` is not bare (medium, S, reproduced)

`CLAUDE.md:140` says `?bare` shows the raw page. At 390 px the lab bar (Gallery, Reset, Hotspots) covers the status bar and the screen's title, so every direct screenshot of a screen is spoiled. The `mood-board-creator` skill already injects CSS to hide it. `src/_lab/screen/viewer.js:22` always reveals the bar, and that file's header says this is intended, so the two docs disagree.

- **Fix:** in the `!viewing` branch (`viewer.js:47`), hide the bar when the URL has `bare`. One line, tried in the clone. Update the header comment with it.
- **Verify:** `yarn shot hifi/screen-01` shows the status bar with nothing over it. Without `?bare`, the bar is still there.

### AGT-5 · The system and content boundary is only a sentence (medium, S, by reading and partly run)

The rule not to edit system files is prose, and an edit to `src/_lab/` passes every gate. Anthropic's docs say CLAUDE.md is context, not enforced configuration, and point to hooks for what must hold ([memory](https://code.claude.com/docs/en/memory)).

- **Fix, Claude Code:** commit `.claude/settings.json` with `ask` rules, not `deny`, because workbench changes are legitimate when requested: `Edit(/src/_lab/**)`, `Edit(/scripts/**)`, `Edit(/test/**)`, `Edit(/package.json)`, `Edit(/.github/**)`. Ask rules still prompt in auto mode ([permission modes](https://code.claude.com/docs/en/permission-modes)). The rules cover the file tools. The docs say `deny` rules can also reach recognised shell commands such as `sed`, and do not say so for `ask`, so treat this as a reminder and not a lock ([permissions](https://code.claude.com/docs/en/permissions)).
- **Fix, any agent:** have `yarn check` print a notice, not a failure, listing system files changed since HEAD. At least two forks also carry an `AGENTS.md` for other tools.
- **Add a hook:** a `PostToolUse` hook on `Edit|Write` that runs `yarn check <that file>` and exits 2, which shows the problems to Claude ([hooks](https://code.claude.com/docs/en/hooks)). Fed sample input, the 10-line prototype returned exit 2 with the message for a bad hi-fi file, and exit 0 for a clean file and a lab file, in about 0.3 s.
- **Verify:** in a live session, ask for an edit to `src/_lab/lab.css` and expect a prompt. I did not test the settings in a live session.

### AGT-6 · A shared part changes many screens and nothing says which (medium, M, reproduced)

One edit to a part or token can move every screen that uses it, and the git diff shows only the part.

- **Fix:** `yarn shot --diff [section]`. It builds HEAD from `git archive` in a temporary folder, compares screens and writes before, after and changed-pixels images. With two parts edited, the prototype named the 3 changed screens and called the other 16 identical, in 12 s. With no edits it reported 0 changes.
- **Limit:** it re-shoots every screen when the shared CSS changes. On a lab with hundreds of screens it needs a section argument, and the HEAD build alone takes most of a minute.
- **Verify:** the two runs above.
- **Depends on:** AGT-3.

### AGT-7 · Every new page is copied by hand across several files (medium, M, reproduced)

| Task, following only the docs | Files touched | Friction |
| --- | --- | --- |
| Wireframe on a canvas | 3 | Title typed four times and slug seven. No way to see it |
| Hi-fi component and screen | 5 | No markup example for a component board. The scaffold is numbered (`01 · Screen`) while wireframes use slugs |
| Round variant | 6 | The recipe never says to link the variant's CSS in the round page. Only a comment at `round-01.html:8` does, through a head part the recipe does not name. Without it the board is silently unstyled |
| New package | 3 | The page skeleton is copied whole, then emptied |
| New token | 2 | Smooth. The swatch is hand-kept, as documented |

- **Fix:** `yarn new screen | package | round | variant | component`. The prototype (87 lines) refuses to overwrite, lists the valid canvases or groups when one is wrong, and prints what it wrote. Seven scaffolds in a row passed `check` and `links`, and built in three fresh copies.
- **Verify:** a test that runs each kind on a copy of `src/` and expects `yarn check` to pass.
- Then cut the matching recipes from CLAUDE.md to one line each (AGT-9).

### AGT-8 · `yarn links` floods the agent when all is well (medium, S, reproduced)

It prints the whole map on every run. That is 494 KB on Fork B, 493 KB on Fork C and 162 KB on Fork D, with any problems buried inside. It also labels a Back link in a nav bar "(tab bar)", because any `<nav>` counts (`links.mjs:102`, `:200`).

- **Fix:** print problems and one summary line by default. Print the map for `yarn links <section or screen>`, and add `--json`. That JSON can also serve as the machine-readable index. I would not add a separate index file: it would go stale, and folder names, part headers and `theme.css` already answer those questions.
- **Verify:** a clean run on a large lab prints under 10 lines.

### AGT-9 · CLAUDE.md is a fair size here but grows without limit in forks (medium, M, by reading)

The template's file is 160 lines and 15.8 KB, inside Anthropic's target of under 200 lines ([memory](https://code.claude.com/docs/en/memory)). In use it swells: 52 KB in Fork G, with one line of 19,541 characters, 29.5 KB in Fork C and 25 KB in Fork A. In Fork G, 42 KB sits under "Where the designs are": component inventories and a history of past editions. All of it loads into every session. One study found that repository overviews in such files did not help agents and that context files raised cost by over 20% on average ([arXiv 2602.11988](https://arxiv.org/abs/2602.11988)).

- **Fix:** keep the boundary, the section table, the rules and the commands. Move "What the user sees" out, since README covers most of it. Drop "Current state" (`CLAUDE.md:36`) and say that component notes belong in each part's header comment. Shorten a rule once `yarn check` enforces it.
- **Other agents:** Fork C's CLAUDE.md is the sentence "See AGENTS.md". Anthropic's docs say Claude then sees that file only if it decides to open it, and that `@AGENTS.md` imports it. If the lab supports both, use the import.
- **Verify:** repeat the five tasks above with the shorter file. I have not tested a shorter version.

### AGT-10 · Six statements in the docs are wrong (medium, S, reproduced)

| Where | Says | Actually |
| --- | --- | --- |
| `CLAUDE.md:21`, `README.md:65`, `round-01.html:25` | `EXPLORATIONS-PROMPT.md` starts a round | Deleted in 0c56538 |
| `CLAUDE.md:152` | CI also runs lint, format check, a dependency audit and a secret sweep | `check.yml` runs none of the four |
| `CLAUDE.md:49` | Change layout sizes in `theme.css` too | It holds no layout sizes, and `styles.css:26` says "only here" |
| `CLAUDE.md:80` | Caption and frame title match `<title>` | The frame title must drop everything before the first `·` (AGT-11) |
| `CLAUDE.md:112` | A round page needs the variant's fonts | It also needs the variant's stylesheet |
| `CLAUDE.md:140` | `?bare` is the raw page | The lab bar covers it (AGT-4) |

- **Fix:** correct them, and add a test that every path the three docs name exists. The draft (`docpaths.mjs`) found the deleted file. Its other hits were folders created on first use, which need a short allow-list.
- **Verify:** the test fails on today's docs and passes after the fix.

### AGT-11 · A title with a middle dot fails even when everything matches (low, S, reproduced)

`links.mjs:183` strips any text before the first `·`, not only a number. A screen titled `Camera · front`, with the same caption and frame title, fails with `frame title "Camera · front" ≠ "front"`. The template's checker reports six of these in Fork D.

- **Fix:** strip only a leading number, `/^\d+\s*·\s*/`, or accept both forms, since rounds use `R1 V01 · …`. Add a case to `test/links.test.mjs`.
- **Verify:** the example above passes, and so does `05 · Settings` with the frame title `Settings`.

### AGT-12 · "Never a script" contradicts what the lab is for (low, S, by reading)

`CLAUDE.md:67` bans scripts in every design, while the lab is also used for motion tests and complex prototypes. Scripts appear in screens in four forks, including 59 of 451 screens in Fork C.

- **Fix:** keep the ban in wireframes, hi-fi screens and shared parts, where `yarn check` enforces it. Allow a script in Explorations, and say so in the rule. This narrows a stated principle, so it is the owners' decision.
- **Verify:** `yarn check` flags a script in `hifi/` and not in `explorations/`.

### AGT-13 · Deleted screens stay in `dist/` (low, S, reproduced)

I built a screen, deleted its source and built again. The build passed and `dist/wireframes/screen-gone.html` was still there, along with old CSS bundles. An agent checking `dist/` sees pages that no longer exist, and a manual upload would publish them.

- **Fix:** empty `dist/` at the start of `yarn build`.
- **Verify:** the same steps leave no `screen-gone.html`.

## Suggested order

1. AGT-1, AGT-4, AGT-10, AGT-11 and AGT-13: small and independent.
2. AGT-2 and AGT-8, then the settings and hook in AGT-5.
3. AGT-3 and AGT-6, then AGT-7.
4. AGT-9 last, once the commands can replace prose.

## Checked and fine

- Missing link targets, unknown icons and unnamed controls fail with messages that name the cause.
- The five tasks, done from the docs, passed `links` and `build` first time.
- Every file in `src/_lab/` except its README carries the `LAB CHROME` header.
- `src/_lab/README.md` matched the code wherever I used it, and every file path it names exists.
- Part header comments listing locals were enough to use the kit without reading its markup.

## Not covered

- The permission rules and hook in a live agent session.
- The brute-force flag against a real `git checkout`, on Linux, or in `yarn dev`.
- The cause of the stale cache inside Parcel.
- Whether a shorter CLAUDE.md or the new commands make agents more accurate. That needs repeated runs with fresh agents. I did the five tasks myself, once, after reading the code.
- `yarn check` on Fork A, the largest lab.
- A manual check of every problem the prototype reported in the forks.
