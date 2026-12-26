# Library sync: keeping components and screens together

Keep one live library and do not version components. What is missing is a record of what was approved and a notice when it changes. Today one edit to a part or a token changes approved screens while `build` and `links` stay green, and nothing names the screens. A 378-line prototype adds that record as frozen built pages, lists the approved screens that no longer match, shows each one before and after, and lets a person accept or reject it. It also answers "where is this part used" and finds copied parts. On a real project with 49 hi-fi screens the check took 0.2 s and the before/after page 3 to 10 s.

Forks are called A–H. The prototype is `prototypes/library/library.mjs`. The counts of how far existing projects drifted are not used as evidence in the report or the roadmap: that drift was intentional.

## The model in short

| Question | Answer |
| --- | --- |
| How do screens follow the library? | As now: a screen includes the part, so it always shows the current one. One library, no version numbers on parts. |
| How does an approved design stay as approved? | Approving a screen freezes its built page in `approved/`. Clients are sent a frozen release, never the working lab. |
| How is a change noticed? | `status` lists approved screens that no longer match and the part, token or style rule that caused it. |
| Who decides? | A person, on a page that shows approved, now and the difference for each screen. Accept freezes the new state. Reject goes back to the designer or agent with a note. |
| A redesign beside the approved design? | A branch with its own preview address for a whole flow. For one part, a second file (`button-next.html`) until the screens have moved, then delete the old one. |
| Retiring a part? | `status: deprecated` in its header, the list of screens still using it, removal at zero uses. |
| One screen needs an exception? | A local on the part if it will recur. Otherwise local markup marked `data-lab-detached="reason"`, so it is listed as a known copy. |
| Several brands? | One library, one token block per brand, and an approval per screen and brand. |
| Production code? | Code is the truth for what ships, the lab for what was approved. A `code:` line in each part's header names the code file, and a check reports parts whose code file changed. |

## Findings

### LIB-1 · Approved screens change with no notice and no record
High · M · reproduced

- In a template copy with 6 hi-fi parts and 8 screens, I made the button taller and rounder. `yarn build` and `yarn links` exited 0. Four screens changed. The diff shows one file.
- With the blank scaffold that makes 9 approved screens. A token value changed 7 of them. A new utility class on one screen changed the stylesheet that all 9 link and the look of 1.
- In a copy of Fork D (49 hi-fi screens, 70 parts) one edit to a row part changed 14 screens, and doubling one radius token changed 22.
- Parts change often. Edits to existing hi-fi parts in git history: Fork G 401 in 46 of 66 commits (one part 19 times), Fork C 165 in 46 of 250, Fork D 60 in 5 of 11. In Fork D each of those commits touched a median of 9 screen files while its parts reach all 49 screens. Commits bundle too much work to count screens per change exactly.
- Nothing records what a product owner approved. Forks keep screenshots in git instead (FLD-9), and those go stale the same way.

**Fix.** Ship the prototype's three commands (details under "The prototype"):
- `yarn approve <screen…>` copies the built page and the files it links into `approved/site/` and writes its fingerprints to `approved/index.json`.
- `yarn status` compares every approved screen with `dist/` and prints the cause. No browser.
- `yarn review` renders the frozen and the current page of each mismatch on the same machine, compares pixels and writes `review/index.html`.

Frozen HTML has three advantages over stored screenshots. It is text: 1.4 MB for 49 screens. Both sides are rendered in the same browser at review time, so the machine differences Playwright warns about do not arise ([snapshots](https://playwright.dev/docs/test-snapshots)). And the frozen pages are a working copy of the approved design that opens from `file://`.

This is the baseline model visual testing tools use for components: "Baselines only update when changes are accepted by you or your team" ([Chromatic](https://www.chromatic.com/docs/branching-and-baselines/)). Figma's branch review offers the same two views, side by side and overlay, before an approval ([branching](https://help.figma.com/hc/en-us/articles/360063144053-Guide-to-branching)).

**What it catches that nothing else does:** an approved screen that changed without anyone accepting it. **Cost:** 0.2 s per run for 49 screens, plus a build. **If it never fires:** with nothing approved it prints nothing.
**Check.** Repeat the button edit: `status` must name the four screens and exit 1; after `approve` it must exit 0.
**Depends on** AGT-1 (a green build can hold an old page; `status` reads `dist/`). Builds on AGT-6 and MKT-4, which show what changed since a git commit. This finding adds the approved state, the decision, and a baseline that needs no git.

### LIB-2 · "The library and the screens can't drift" is true only where screens include parts
High · M · measured

`CLAUDE.md` and the Design System's Components part both say it. Measured on hi-fi work in the forks:

| Fork | Hi-fi screens | Elements that arrive through includes | Screens with half or more from includes | Own markup that sits in repeated blocks |
| --- | --- | --- | --- | --- |
| D | 49 | 96.7% | 49 | 0% |
| E | 4 | 92.4% | 4 | 0% |
| A (hand-built flow) | 69 | 78.1% | 59 | 12.3% |
| F | 23 | 13.1% | 1 | 29.8% |
| C | 89 | 0% | 0 | 78.0% |

- Fork C has 118 hi-fi parts and none reaches a screen; they appear only on component canvases. Its 89 screens repeat 178 distinct blocks, 145 of them in three or more screens, the widest in 18.
- Fork F has 4 parts. It shares style through recipe classes written straight into screens, so a restyle arrives and a change of structure does not.
- Wireframes are built from the kit everywhere: 94.1%, 92.5% and 88.7% in D, C and F.
- In the test library a copied button did not follow the button edit, and no gate mentions it.

Method: a static count of elements written in a screen file against elements in the parts it includes, each include counted once. A repeated block is a subtree of 8 or more elements with the same tags and classes in two or more screens, counted at its outermost level. Script: `work/library-sync/measure.mjs`.

**Fix.** `yarn detached` lists markup that copies a part (prototype, below). Add a second report, repeated blocks that are not yet a part, from `measure.mjs`. Both report and never fail, because a copy is sometimes right. Figma counts detached instances for the same purpose and says "a high detachment rate isn't always negative" ([metrics](https://www.figma.com/blog/design-systems-104-making-metrics-matter/)). Reword the two "can't drift" sentences to "a screen that includes a part cannot drift from it". Add `data-lab-detached="reason"` for a deliberate copy.
**Check.** The copied card and button in the test library are both listed; marking one moves it to "declared".

### LIB-3 · A renamed local or token passes every gate
High · S · reproduced

- I renamed the button's `variant` local to `kind` inside the part only. Build and links exited 0. Three screens lost the filled primary button.
- I renamed the token `--color-line` to `--color-border`. Build and links exited 0. Seventeen `border-line` classes compiled to nothing and all 9 screens changed.
- A deleted part that screens still include fails the build and names the file. That case is fine.

**Fix.** The two rules belong in the `yarn check` that AGT-2 proposes: an include that passes a local its part does not read is an error, and so is a token class with no token. AGT-2 lists both from the screen's side; these runs show a rename on the library side causes the same failures.
**Check.** Both renames above must fail `yarn check` with the file and line.
**Depends on** AGT-2.

### LIB-4 · Nothing answers "where is this part used"
Medium · S · reproduced (absence), prototype tested

- Parts pile up unused. Fork D: 10 of 70 hi-fi parts are in no screen and 12 in exactly one. Fork A: 89 of 105 hand-built hi-fi parts are in no screen, after a library generated from the app's code replaced them. Fork G: 9 of 100 are included nowhere.
- Before changing a part, an agent has to grep, and a grep misses a part reached through another part.

**Fix.** `yarn uses` prints each part with its status and the screens, boards and parts that include it, direct or through another part. `yarn uses button` lists the files and lines. Print the count on the Components canvas beside each group title.
**Check.** In the test library `uses button` lists 4 screens and 1 board.

### LIB-5 · Parts have no status, and the library's index is kept by hand
Medium · S · by reading

- A part is either in the folder or not. There is no way to mark one as a draft or as retired, so an agent cannot tell which button to use during a redesign.
- The Design System's Components table is typed by hand (`src/design-system/parts/components.html`, one placeholder row). Nothing fails when a part is added without a row.
- Established systems use two or three labels. GOV.UK has trial and stable ([statuses](https://design-system.service.gov.uk/community/component-lifecycle-statuses/)). Primer has experimental, ready and deprecated ([status](https://primer.style/status)).

**Fix.** One word in the header comment that every part already has: `status: draft | ready | deprecated`, with the replacement named for a deprecated part. `uses` prints it and flags "deprecated, still used in N screens". Generate the Components table from the headers at build time and stop keeping it by hand.
**Check.** Mark a part deprecated: `uses` flags it while any screen includes it.

### LIB-6 · Do not version components; write the policy down
Medium · S · decision, with evidence

- Nobody versions by file name: 0 of 1,002 component files in six forks carry a version number, "old", "new", "alt", "copy" or "legacy" in their name.
- Pinning cannot work here. A lab has one stylesheet and one token file for every page, so a screen pinned to an old part file is still restyled by a token or recipe change. Nathan Curtis ties versioning by component to encapsulated styles; with plain HTML and one CSS file "every component on that page must use" the same library version ([Versioning design systems](https://nathanacurtis.substack.com/p/versioning-design-systems-48cceb5ace4d)).
- Brad Frost: "we favor versioning the library as a whole rather than individual components", because "it is impossible to test against all the version combinations" ([post](https://bradfrost.com/blog/post/design-system-versioning-single-library-or-individual-components/)).
- Figma works the same way. A library is published per file, users "review and accept the updates" per component or all at once, and the two help pages describe no way to stay on an old version ([publish](https://help.figma.com/hc/en-us/articles/360025508373-Publish-a-library), [updates](https://help.figma.com/hc/en-us/articles/360039234193-Review-and-accept-library-updates)).

**Fix.** Five rules in `CLAUDE.md` under "New component":
- One live file per part.
- A change that alters approved screens goes through review (LIB-1).
- A redesign of one part lives in `<name>-next.html` with `status: draft` until the screens have moved.
- A redesign of a flow lives on a branch.
- A release is a frozen copy of the whole lab with a name and a date.
**Check.** Give a fresh agent "redesign the card without changing approved screens" and see that it creates the second file.

### LIB-7 · No link between a part and the production component
Medium · M · by reading

- Fork A needed this enough to write 25 scripts and 3,701 lines. They generate 1,585 library screens from the app's source, record a hash of every source file, and report which library items a code change affects.
- That generator fits one app's stack. The part worth taking is small: Fork A's change report is 49 lines.
- Figma's Code Connect maps a component to its code file; its documentation does not mention detecting drift ([docs](https://developers.figma.com/docs/code-connect/)).

**Fix.** A `code:` line in the part's header with the path of the production file. `yarn library code --app <path>` stores a hash per mapped file and reports parts whose code file changed since. It reports and changes nothing.
**Check.** Edit a mapped file in a sample app folder: the part is listed.

### LIB-8 · A part that links to a screen breaks the Components canvas
Medium · S · reproduced

A hi-fi tab bar with `href="screen-home.html"` built on the screens and failed on the Components canvas: `Cannot load file './screen-home.html' in './src/components'`. A link in a part resolves from the page that includes it. The wireframe kit avoids this by taking every href as a local, so each screen repeats the same three hrefs.

**Fix.** State the rule under "New component": a link inside a part is a local with `#` as its default. Have `yarn check` flag a literal screen href in a part.
**Check.** The tab bar above fails `yarn check` before the build.

### LIB-9 · Product owners have no view of what is approved
Medium · M · not prototyped

The prototype's page is static, so it can be published next to the lab, but a person without a terminal still needs someone to run `approve`. The canvas shows nothing about approval.

**Fix.** At build time, mark each frame from `approved/index.json`: "Approved 12 Jan" or "Changed since approval", with a filter in the header. Publish `review/` with the lab. The page's "Copy decisions" gives the text to send. Who may accept, and whether a click can record it, belongs to the roles and approval lens.
**Check.** After the button edit, four frames show "Changed since approval".

### LIB-10 · Locals grow until one file is several components
Low · S · measured

| Fork | Hi-fi parts | Median locals | Parts with 10 or more locals | Most branches in one part |
| --- | --- | --- | --- | --- |
| D | 70 | 5 | 9 | 23 |
| C | 118 | 7 | 37 | 30 |
| A | 105 | 2 | 14 | 42 |

I found growth, not a failure caused by it, so no rule and no gate. **Fix.** `uses` prints the locals and branch counts, and reviewers split a part when one local chooses between two root elements.

## How it works today

| When this changes | What follows by itself | What does not | Who is told |
| --- | --- | --- | --- |
| A part's markup | Every screen and board that includes it, at the next build | Copies of its markup; screenshots and exports | Nobody |
| A part's locals | Nothing | Every include that still passes the old name | Nobody (LIB-3) |
| A token value | Every hi-fi screen and the Design System's swatches | Wireframes (grey by rule); hex values typed in a screen | Nobody |
| A token name | Nothing | Every class that used it | Nobody (LIB-3) |
| A new part | Nothing | The Components canvas, the Design System table | Nobody |
| A wireframe kit part | Wireframes | The hi-fi part of the same name; they are separate files | Nobody |
| A deleted part | The build fails and names it | | The build |

## Options compared

| Option | For | Against | Verdict |
| --- | --- | --- | --- |
| Live includes only (today) | No drift where parts are included; least to maintain | Approved screens change silently | Keep, add the record |
| Pinned versions side by side | A screen keeps its markup | Shared CSS still changes it; files multiply; agents must pick | No, except `-next` during a redesign |
| Whole-library releases | One number, tested together | In one repository there is nobody to upgrade | Yes, as a named frozen copy for the client |
| Frozen approved screens, live library | Approved state fixed and comparable; text, small | A store and a build step | Yes |
| Git branches | Isolates a redesign; preview address | Not for people without git; says nothing about approval | Yes, for redesigns only |

## The prototype

`scripts/library.mjs`, 378 lines, uses the parser the build already has. `review` also needs a browser. It is not ready to merge: it fails lint and typecheck on browser globals, is unformatted and has no tests.

| Command | Template copy (9 screens) | Fork D copy (49 hi-fi screens) |
| --- | --- | --- |
| `uses` | 13 ms | 0.24 s (311 parts); Fork A 6.5 s (7,899 parts) |
| `detached` | 21 ms | 0.36 s |
| `approve --all hifi` | 39 ms, 164 KB | 0.38 s, 1.4 MB in 62 files |
| `status` | 10 ms | 0.16–0.24 s |
| `review` | 1.0 s for 4 screens | 3.3–3.7 s for 14; 10.1 s for all 49 |

Timings were taken with load averages between 10 and 17.

- **Accept and reject.** In Chromium I accepted two screens, rejected one with a note and reloaded; the choices were kept. "Copy decisions" gave a `yarn approve …` line and the rejection with its note. After running it, `status` listed the two screens left.
- **False positives, `status`.** A clean rebuild of unchanged source flagged 0 of 49, although bundle names change between builds (CAP-15). A changed recipe rule flagged exactly the 13 screens whose markup carries that class. A token change flags every screen by design; pixels then cleared 27 of 49.
- **False positives, pixels.** Two renders of the same pages differed by one pixel on 2 of 14 screens. The page now ignores a colour step below 16 and up to 4 pixels; two further runs agreed.
- **False positives, `detached`.** Both planted copies were found, the button only after a fix. On six fork copies the first version reported 1,409 hits, nearly all wrong, because one shared recipe class matched everywhere. After two rules it reports 96: D 64, A 18, C 11, F 3, E 0, G 0. The 18 in Fork A are false: that part's own header tells screens to write its class. 36 in Fork D are a card surface used with other content, correct by the rule and probably intended. I tightened the rules on these same forks, so 96 is not an independent measurement.
- **Failure on first contact.** `approve` crashed on Fork D because a screen links a web font stylesheet. Fixed.
- **Limits.** `uses` counts an include inside a branch that is never taken: 15 screens listed, 14 actually changed. Screens only: a board cannot be approved yet. A token change re-renders every approved screen; at 0.2 s each, 2,136 screens would take about 7 minutes in one browser page (extrapolated, not run).

## Checked and fine

- Including a part works as promised. Forks D and E have no repeated block in any hi-fi screen.
- A deleted part fails the build and names the file.
- The frozen pages open from `file://` and survive a clean rebuild.
- No reviewer agent is proposed. The decision belongs to a person, and `status` gives the agent a result it can check.

## Not covered

- The production-code check (LIB-7) and the canvas marks (LIB-9) were designed, not built.
- Approval per brand or theme, boards as approvable units, and motion: the page compares still images with animation off.
- WebKit and Firefox: the comparison ran in Chromium only.
- Whether `status` should stop a deploy. That is the owner's call; my default is to block only the client-facing address.
- Fork B (no hi-fi parts) and Fork H (4 screens) were not measured. Fork G has one hi-fi screen, so its include share means little.
- The eightshapes.com addresses of Curtis's articles now serve unrelated content, so I used the Substack copy and could not read his article on visual breaking change. Chromatic and Storybook were read, not run ([review](https://www.chromatic.com/docs/review/), [visual tests](https://storybook.js.org/docs/writing-tests/visual-testing)).
- Seen in passing: a build in a lab copied together with its `.parcel-cache` hung at 0% CPU until the cache was deleted. It may belong with AGT-1.
