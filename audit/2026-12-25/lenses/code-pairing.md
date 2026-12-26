# Pairing lab parts with product code

Pair them, but do not copy Project M's map. That map exists because a Figma file cannot be read from a repository; the lab already is a repository of readable parts. The one thing missing is the join between a lab part and the code that implements it. Record it as a one-line comment on the code component (`@lab hifi/button`), written by the agent that builds the component and confirmed in its pull request, and generate everything else with a script. In 25 test runs the pairing did not help a coding agent build a screen, so its value is the status table and the change notice for people, not faster builds.

Everything ran in copies. The prototype is in `prototypes.tar.gz`: `prototypes/pairing/pairs.mjs` and `prototypes/pairing/fp.mjs` (77 dense lines together, no dependency).

## What Project M does, and what carries over

Project M keeps four generated pages in its repository: the pages, the 89 library components (22 icons, 67 others) and the 96 variables of its Figma file. A script reads the file, a checksum decides whether a page is rewritten, and the design agent refreshes it at the end of each card: 22 refresh commits in 16 days. No entry names a code component, and the code cites the map in two comments.

| Take | Leave |
| --- | --- |
| Generated, never edited by hand | A Markdown copy of the library: an agent can list and read `src/components/hifi/` directly |
| The same input always gives the same output, so a refresh with no change makes no commit | A refresh step that needs the design tool's own access |
| Refreshed by the agent that finishes the work, at the end of each ticket | A map with no link to code |

## Who needs a pair, and when

| Who | Moment | Without a pair | With one |
| --- | --- | --- | --- |
| Developer or coding agent | Building a lab screen in the product | Lists and reads the components folder. In the tests this was enough (PAIR-6) | Searches for `@lab hifi/…`. Same result, about the same cost |
| Designer, through an agent | Before drawing a new part | Asks a developer, or reads the product repo | `yarn pairs` lists which lab parts are built and where |
| Product owner | "Is this built, and from which design?" | Nobody can answer without reading both repositories | The same table: built, not built, design changed since it was built |
| Developer | A design changed after it was built | Finds out when someone notices on a screen | `pairs check` names the part and says whether its props or only its markup changed |
| Client whose design system is the source | The lab must follow their components | Parts are redrawn by eye and age silently | The lab part names the component and version it mirrors (PAIR-8) |

## The design in short

- **The record:** a comment directly above the code component, `// @lab hifi/icon-button — Button with variant="icon"`. The part id is the part's path under `src/components/` without `.html`. Text after the dash is a free note for names that differ. Nothing is added to the lab's parts.
- **Who writes it:** the agent that builds or changes the component, in the same pull request. **Who confirms:** the person who reviews that pull request.
- **The join:** `yarn pairs <path to the code>` in the lab reads both sides and prints, per part: built (file, line, component, note), not built, or a comment that names a part that does not exist. It also joins the tokens by name.
- **The change notice:** `pairs accept` writes `lab.lock.json` in the product repository, holding each paired part's fingerprint. `pairs check` lists the parts that changed since.

## Findings

### PAIR-1 · Nothing links a lab part to the code that implements it
Medium · M · feature · prototype tested

- **What happens:** "is this built?" and "what must change in code after this design edit?" cannot be answered. LIB-7 found the same gap by reading.
- **Prototype:** a lab library of 10 hi-fi parts and two screens, paired with a small React app (19 components: 10 shared, 3 features), then with the same app padded to 96 source files and 107 components. `pairs join` on the padded app takes 0.06 s.
- **Cases it handles, each run:** two parts on one component (button and icon button on `Button`); one part in two code places (a pill and the wrapper that gives each status its word); a part with no code (listed as not built); a comment naming a part that does not exist (exit 1).
- **Fix:** add the script as `scripts/pairs.mjs` with tests, one paragraph in `CLAUDE.md`, and one line for the product repository's agent instructions: "A component that implements a lab part has a `@lab <part>` comment above it. Search for it before building a part; add it when you build one."
- **Check:** in the test app, the join lists 9 hi-fi parts as built and 1 as not built, and `check` exits 1 after a comment is changed to `@lab hifi/notices`.

### PAIR-2 · The record belongs in the code, not in the lab
Medium · S · agent-workflow · tested. Changes the fix in LIB-7.

LIB-7 proposes a `code:` line in the part's header with the code file's path, and a hash of that file. Both were tested against the comment in code.

| Evidence | Record in the lab (path and component name) | Comment in the code |
| --- | --- | --- |
| 27 scripted edits, 13 of which a developer should hear about | 10 caught, 4 false alarms, 3 missed | 11 caught, 2 false alarms, 2 missed |
| Code file moved; component renamed | False alarm both times | Silent, and the pair still resolves |
| Project M's code history, 16 days | 4 component files renamed: 4 broken records | 0 |
| Agents refactoring by themselves, 6 runs | Not applicable | 6 of 6 pairs survived: 4 moved the component to a new file and took the comment along |

A hash of the code file is worse still: of 135 real edits to 46 component files in Project M, 57 changed neither a component's props nor its classes.

- **Why it works:** the comment moves, renames and dies with the component. Storybook records its design link in the story file ([docs](https://storybook.js.org/docs/sharing/design-integrations)), and a Code Connect file imports the code component and names the Figma address ([docs](https://developers.figma.com/docs/code-connect/react/)). Code Connect's pages describe no check for a component that changed, and its mapping is made by hand ([setup](https://developers.figma.com/docs/code-connect/code-connect-ui-setup/)).
- **Note on the table:** one of the lab record's three misses is a mistyped comment, which only the other home can have.
- **Upkeep, measured:** with one line of instruction, agents added the comment to the new component in 6 of 6 runs.
- **Reproduce:** `node tools/edits.mjs` in the work folder prints the table; results are in `edit-runs/table.json`.

### PAIR-3 · Automatic matching can propose a pair but must not write one
Medium · S · agent-workflow · measured

Project M's 67 non-icon design components were matched to its 162 code components against a truth list made by reading the code (one reader). 64 of the 67 have a place in code.

| Matcher | Right | Wrong | Ambiguous | Missed |
| --- | --- | --- | --- | --- |
| Same name, exported components | 17 | 0 | 0 | 47 |
| Same name, any component | 26 | 1 | 0 | 37 |
| Shared words in the name | 31 | 8 | 8 | 17 |
| Shared words, with the file name | 33 | 2 | 4 | 25 |
| The above, plus variant values found in the file | 30 | 2 | 0 | 32 |

- **Why names fail:** only 25 of 67 keep their name. 16 are renamed, 17 are drawn inside a larger component, 2 are a variant of another component, 3 are spread over several, 4 are not components at all.
- **The wrong match that matters:** a design component matched a local code component of the same name in another feature, which is a different thing. An exact name is not proof.
- **On the lab library (10 parts, 107 code components, both sides written for this test, so illustrative only):** same name 5 right and 1 wrong; shared props 4 right, 6 missed; shared classes 6 right, 4 missed. Rendered pixels: 9 right, 0 wrong, 1 missed, but only after 24 specimens were written by hand, one per component and state, and the missed one was a component that is not exported.
- **Fix:** no matcher in the first version. Pairs are written at build time, when the builder knows both sides. For an existing codebase, run a matcher once to make a list, and have a designer and a developer confirm each line. Rendered matching is worth trying only where the product already has a story per component.

### PAIR-4 · Tokens join by name, with no record to keep
Medium · S · feature · measured on Project M, prototype tested

- **Measured:** of Project M's 49 semantic colours, 42 have the same name in the code. A literal comparison of values reported 1 difference, which was one colour written two ways. 7 exist only in the design: work designed and not yet built. Matching by value alone was unique for 18 of the code's 42 colours and ambiguous for 23.
- **Limit:** the other 47 design variables (primitives and spacing) have no named counterpart, because the code uses its CSS framework's scale.
- **Prototype:** `pairs join` compares `theme.css` with the custom properties in the code's CSS after normalising colour notation: 14 same, 0 differ. A changed value and an added token were each reported.
- **Fix:** ship the token join with PAIR-1. For a product that does not use CSS custom properties, feed it the `yarn tokens` export of CAP-9 and a name map kept in the product repository.
- **Check:** change one colour in `theme.css`; the join names that token and no other.

### PAIR-5 · "The design changed since it was built" needs a release as its baseline
Medium · M · feature · tested

**Which fingerprint.** Four checks on the 27 scripted edits:

| Check | Caught (of 13) | False alarms (of 14) | Missed |
| --- | --- | --- | --- |
| Comment in code, fingerprint without comments, whitespace or class order | 11 | 2 | 2 |
| Same, raw file bytes | 11 | 5 | 2 |
| Same, props only (locals and their values) | 6 | 0 | 7 |
| Record in the lab | 10 | 4 | 3 |

- The two false alarms: an attribute added for the lab only, and `h-11 w-11` rewritten as `size-11`.
- The two misses: a rule changed in shared CSS, and a look changed only in the code. No file fingerprint can see either; the picture comparison of AGT-6 can.
- A changed token and an added token were reported by the token join, not as a component change, which is correct.

**How often it would fire.** Replaying the real history of part files in four forks (used only as a sample of what edits look like): 2,433 edits, of which 138 (6%) touched only comments, whitespace or class order, and 303 (12%) changed a local. Of 24 sampled markup edits, about 4 needed no code change (one reader's judgement). So a normalised fingerprint is mostly right when it fires; the problem is volume. Across 395 hi-fi parts, comparing at every commit gives 562 notices, once a day 404, once a week 175.

- **Fix:** `pairs accept` runs when a release is approved and built (GOV-1, GOV-9), so the baseline is "the release this code was built from". `pairs check` then compares with the newest approved release, never with work in progress. It prints `props: +loading` or `markup or classes`, and does not fail a build.
- **Who sees it:** the developer's agent, at the start of a ticket and in the product's CI log. The product owner sees the same list on the Review page of GOV-3.
- **Check:** add a local to a paired part and approve a release; `check` lists that part with `props: +<name>` and nothing else.

### PAIR-6 · A pairing does not make a coding agent build better at this size
Low · S · agent-workflow · tested, 25 runs

Fresh headless runs built one lab screen into the app, with and without the comments and the instruction line. Models as the CLI reported them: claude-sonnet-5-6 and claude-haiku-5-5. Read and edit tools only.

| App | Model | Runs without / with | Right components reused | Duplicates written | Tool calls without | Tool calls with |
| --- | --- | --- | --- | --- | --- | --- |
| 19 components | Sonnet | 4 / 3 | all / all | 0 / 0 | 35, 9, 33, 37 | 31, 31, 31 |
| 19 components | Haiku | 3 / 3 | all / all | 0 / 0 | 34, 38, 33 | 27, 29, 30 |
| 107 components | Sonnet | 3 / 3 | all / all | 0 / 0 | 36, 38, 35 | 36, 38, 39 |
| 107 components | Haiku | 3 / 3 | all / all | 0 / 0 | 32, 19, 40 | 33, 29, 37 |

- Every run typechecked. Cost per run was the same with and without ($0.23 to $0.32 on Sonnet and about $0.02 on Haiku, as the CLI reports it; $3.88 for all 25).
- One difference: 2 of 3 Haiku runs without the pairing chose the wrong value for one prop; none did with it. Three runs do not make that a result.
- **Limits:** the second task named the data that sits next to the hidden component, which made it easy to find. A 107-component app is still small enough to read a quarter of.
- **Decision:** do not justify the pairing by agent accuracy. **Test to run later** on a real product with several hundred components: the same two arms, five runs each, counting duplicates and wrong components; the scripts are `tools/run.sh` and `tools/score.mjs`.

### PAIR-7 · A third of a design library has no component of its own to pair with
Medium · S · docs · measured

In Project M, 26 of 67 design components are not one code component: 17 drawn inside a larger one, 2 a variant, 3 split, 4 not components. A scheme that expects one part to one file would leave them "not built" forever.

- **Fix, in the paragraph of PAIR-1:** several comments on one component and several components with the same part id are both allowed (tested). A part drawn inside a larger component is paired on that component, with a note: `@lab hifi/segment — drawn inside SegmentedControl`. A part that will never be code (the phone status bar, a specimen) gets `code: none` in its header, and the join leaves it out. The last rule is not built.
- **Check:** the join on the test app stops listing `status-bar` as not built.

### PAIR-8 · Where the product's code is the source, the direction reverses
Medium · M · feature · partly measured

For an existing product, or a client whose design system is the source of truth, the lab part is the copy.

- **If the team can write to the product repository:** the same comment works. The join is symmetric; only the question changes to "which lab parts follow code that has changed?". Use a signature of the component's props and classes as the signal, not a file hash: in Project M's history that cuts 135 notices to 78.
- **If it cannot (a client's package):** the record has to live in the lab. One header line, `mirrors: <package> <Component> <version>`, checked by a person when the client releases a version. Do not automate it before two such releases have happened.
- **Tokens:** the names will differ, so the token join needs the name map of PAIR-4.
- Nothing here was prototyped beyond the code-history count.

### PAIR-9 · When one repository cannot read the other
Low · S · feature · by reading

The join needs both sides on one disk. Where the product team cannot check out the lab, publish the lab's side as one generated file with each release: part ids, fingerprints and locals (`lab-index.json`, about 140 bytes a part for the test library). The product's CI runs the join against that file. This is the one place where Project M's generated, checksummed, one-way map is the right pattern.

### PAIR-10 · Point the codebase map at the lab; do not copy the lab into it
Low · S · docs · by reading

wiki-system writes its map from code and treats outside documents as authorities to link, not to copy (`LINKS.md`). A `@lab` comment is source the map can cite, so no new mechanism is needed. Add the lab to the product's `LINKS.md` as the design authority. A generated design page in the wiki would be a second home for facts the lab already holds.

## What to build first

1. **First version:** the comment convention, `pairs join` with the token join, and the two instruction lines (PAIR-1, PAIR-4, PAIR-7). No lock file, no matcher, no page in the lab. The coding agent posts the join's table on the ticket when it finishes, as Project M's agent refreshes its map.
2. **Add the change notice (PAIR-5)** when a second release has been approved for a product that already has built code, and someone has asked which components it affects.
3. **Add a "Built" mark on the Components canvas** only if product owners ask for it there; it needs the join's output inside the lab's build.
4. **Do not bother** when the lab is used for concepts, branding or prototypes with no product code; when one person owns both the lab and a product of a few dozen components; or when the product keeps a story per component and a link to the story is enough.

## Rejected

| Idea | Why not |
| --- | --- |
| A generated Markdown map of the lab in the product's wiki | The lab is already files an agent can read; see PAIR-10 |
| A pairing file in the lab | Same false alarms as a header field (PAIR-2), plus a second file to rename with every part |
| A stable id typed into each part's header | Agents copy a file with its id; the path is unique by construction. A rename is caught as an unknown part |
| A checked mapping of each local to each prop | Nothing can verify it; the note after the dash carries the two or three names that differ |
| An agent that pairs components by itself | Up to 8 wrong pairs in 67 (PAIR-3) |
| Failing the product's build when a paired part changed | A design change is not a code defect; one incident does not justify a gate |
| `data-lab` attributes in rendered markup | Ships design bookkeeping to users |

## Checked and fine

- The lab needs no change to any part: the part id is its path.
- The lab's gates pass with the test library: `yarn links` exits 0 and the build completes.
- A comment survives a move and a rename made by an agent, without being told to keep it.
- PAIR-6 suggests Project M loses little by not linking its 67 components to code.

## Not covered

- No real team used the pairing, and no product owner read its table.
- The agent test ran on a synthetic app of at most 107 components, 3 or 4 runs per arm.
- The truth list for Project M's 67 components was made by one reader and not reviewed.
- Rendered matching was tried on one synthetic pair written to match pixel for pixel; real code will differ more.
- `code: none`, `lab-index.json`, the release baseline and everything in PAIR-8 are designs, not code.
- Native apps (Swift, Kotlin): the comment scan covers their file types, untested.
