# Design Lab audit: report

The lab is worth keeping and building on, and it is not yet ready for client work. Its core holds: real HTML on a canvas you can pan and zoom, screens that link to each other for real, and a result that opens as plain files anywhere.

Four gaps matter most:

1. **A build can report success and still produce wrong pages.**
2. **Agents cannot see what they drew**, and the automatic checks miss most kinds of design-rule mistake.
3. **The lab draws one phone size in one theme.** Desktop, tablet, dark mode and motion testing need workarounds.
4. **Only the person running the agent can tell what is approved or what changed**, and the password screen protects nothing.

Twelve audits produced 152 findings, and six independent verifiers checked them: 101 held as written, 49 in part, 2 could not be checked. Most have a small fix. `ROADMAP.md`, written for the agents that will do the work, turns them into 41 items in eight phases.

## Do first

Check every project copied from the template. A copy keeps the public template as the place its work is pushed to until someone changes it, so a push can publish project work. Changing it takes a minute per project (roadmap 0.1).

## Decisions the plan needs from you

D1, D3, D4 and D8 are needed before the first phases start.

| | Question | Recommended |
| --- | --- | --- |
| D1 | May the lab install a browser for testing and screenshots? | Yes, on work machines and in the automatic checks, never for publishing |
| D2 | May designs contain scripts? | Yes, when the page declares it, and never in wireframes |
| D3 | Should labs be embeddable in Notion? | Not by default. Nobody has tested an embed behind a login |
| D4 | Keep the password screen? | Remove it. It hides a page the visitor's browser already has |
| D5 | Where does a client open a design? | At a separate address with its own login, never in the working lab |
| D6 | Should the lab stop agents from editing the workbench itself? | A notice in the template, an "ask first" rule in each project |
| D7 | Who can record an approval? | A person. Agents get an account that cannot approve |
| D8 | Replace the build tool (Parcel)? | Not yet. Add guards now and decide after the first real review round |
| D9 | How does a prototype carry a value from one screen to the next? | With a declared script, not with a new set of markup attributes |

## What is good and must be kept

- The canvas. Panning, zooming and returning to the same view behaved the same in the engines behind Chrome, Safari and Firefox.
- Plain HTML as the design, with links read from the page itself and nothing to wire up. The newest design tools now make the same bet: HTML on a canvas, edited by agents.
- Shared parts. A screen that uses a part always shows the current part, with no syncing.
- Speed at normal size. The template builds in about 1.6 seconds.
- Explorations in rounds, and drawing a new frame only when the layout really differs.
- Projects built on the lab changed little of it. Several added the same few things (a desktop frame, screenshots, a safer preview server), which shows what is missing.

## The problems that matter

The codes in brackets lead to the evidence in `lenses/`. Where a figure differs there, the one here was corrected by a verifier; see `VERIFICATION.md`.

### Wrong pages and lost work

- Some images work while designing and are broken in the published version. In one existing project this affected 63 of 630 pages. [OPS-1, OPS-10]
- Animations that follow scrolling are silently removed. Some icons lose their line thickness. [FLD-2, MKT-1, CAP-6]
- The published version can contain an old page, a deleted screen or raw template code. [AGT-1, OPS-8, FLD-6]
- Previewing and publishing at the same time damages both. [FLD-4, PERF-2]
- A colour or style change does not show in the preview until someone reloads. [CAN-1]
- Any other edit by the agent reloads every open screen and undoes what the reviewer had clicked, typed or scrolled to. [CAN-2, PERF-5]
- On a lab of 600 screens the preview server stopped right after starting in 3 of 6 tries. [PERF-1]
- Swipeable carousels do not follow a drag, Reset misses ordinary form fields, and a screen opened full size runs its scripts twice. [CAN-7, CAN-10, CAN-9]
- Nothing would notice if the workbench itself broke. Five faults planted in it passed all six automatic checks. [OPS-2]

### Agents working blind

- Of 31 mistakes planted one at a time, 21 passed every check. In six real projects agents already followed the colour rules. What slipped through was settings a part ignores, and screens missing from every canvas. [AGT-2]
- Renaming a colour or a part's setting changes screens without any warning. [LIB-3]
- No command shows an agent what it drew, so projects built their own screenshot tools. [AGT-3, FLD-7]
- Editing a shared part changes many screens and nothing lists them. [AGT-6, MKT-4]
- The agent instructions contain six wrong statements, and in one project they grew to 52 KB. [AGT-10, FLD-10]

### Designs the lab cannot make

- Anything but a 390×844 phone. [CAP-1, UX-7, FLD-5, MKT-6]
- One screen in two themes without copying it. [CAP-4, MKT-10]
- Motion that can be slowed, paused or replayed. [CAP-3, MKT-2]
- Pop-ups and dialogs built into the browser: they work, but the lab does not mark them as clickable. [CAP-7, MKT-7]
- Exported icons, logos and store screenshots. [CAP-5, MKT-5]
- Complex prototypes within the rules. The rules forbid scripts, and real projects use them anyway. [AGT-12, CAP-13, CAP-2]

### Finding and presenting

- There is no search, and a link to one screen on its canvas is ignored. [UX-1, UX-2, CAN-4]
- Big canvases open at 5% zoom with names hidden and part of the content outside the window. [UX-5]
- In the four largest projects 128 of 160 section pages are long scrolling pages, which have no navigation and forget their position. [UX-6]
- Presenting stops after one screen: no next, no keys. On a phone the sidebar leaves 166 of 390 pixels for the design. [UX-9, UX-8]
- You cannot point at something in a design and hand it to the agent. [UX-10, MKT-3]
- Some lab text is too faint, and keyboard use gets worse with every screen added. [UX-12, UX-13]

### Review, approval and client safety

- No page shows a version, a date or a status, and an address always shows the latest work, so a client cannot reopen what they approved. [GOV-1, GOV-2]
- An approved screen changes when a shared part or colour changes, with no notice. [LIB-1]
- Anyone who can push can record an approval. [GOV-4]
- The password screen is a curtain, not a lock. A published lab can also be found by search engines and shown inside other sites. [GOV-7, OPS-3, OPS-4]
- Text from clients can carry hidden instructions to an agent, and the type of AI account decides what happens to client material. [GOV-5, GOV-8]

### Size

Every screen on a page stays loaded. A page of 100 real screens grew from 831 MB to 2,355 MB of memory while scrolling [PERF-3]. A project of 587 screens took 52 seconds to build from scratch [PERF-4]. In another, screenshots and generated files kept in git reached 5.5 GB [FLD-9].

## Answers to your questions

### Should components be kept in sync and versioned?

Keep one live library, do not version components, and freeze named releases. Screens already follow the library, because they use the part itself and not a copy. What is missing is a record of what was approved and a notice when it changes; phase 3 adds both.

A release should cover one feature, not the whole lab. Features designed at the same time can then ship separately, and a ticket can name the release it was built from.

Two limits. A copied block does not follow its original. And a redesign next to an approved design needs its own file, or its own branch when a whole flow changes. Versions per component become right only for a design system that serves many different applications. [LIB-1, LIB-2, LIB-6]

### Should lab components be paired with product code?

Lightly, without a map to maintain. A ticket names the release and the screen, and the agent that builds it reads the lab's source for that release. The product's own agent instructions get a few lines telling it to reuse existing components. [PRC-5, PRC-1, PRC-6]

The evidence does not support more. In 25 test runs agents reused the right components with and without a pairing, though the test app was small. An automatic matcher paired a design component with the wrong code component of the same name. [PAIR-6, PAIR-3]

When the product already exists, its code leads and the lab mirrors it. Each project states its direction once. This is the least tested case. [PAIR-8, PRC-3]

### How would designers, product owners and clients work with it?

| Role | Does | Uses |
| --- | --- | --- |
| Designer | Directs the agent, asks it for a release, turns each request into a task in their own words | Agent, browser |
| Product owner | Opens the Review page, sees what changed in plain words, approves | Browser |
| Client | Opens a frozen release behind a login and answers by message. Never sees the working lab | Browser |
| Developer or building agent | Builds from the release named in the ticket and lists deliberate differences | Repository |
| Administrator | Sets up the repository, hosting and access list, and removes people | Hosting and git settings |

Designers, product owners and clients should not need a terminal: the agent runs the commands. No real person has tried this yet.

### Does it cover icons, branding, assets and motion?

Icons, branding and assets: they can be drawn today but not exported. Phase 5 adds one export command for icons, logos, app icons and store screenshots; video is left out. Motion: phase 1 repairs scroll-driven animation, and phase 5 adds slow, pause, replay and a reduced-motion preview. Motion drawn by a script stays outside those controls.

### Is it ready for client work?

No. A first client round needs:

- the settings of phase 0: a real login, a private repository, a commercial AI account;
- the build fixes of phase 1;
- the browser tests and interaction fixes of phase 2;
- the release and review loop of phase 3.

A desktop product also needs device sizes and themes (5.1 and 5.2) first. Wireframes stay phone-only in this plan, so a desktop project starts at high fidelity.

## The plan

| Phase | What you get |
| --- | --- |
| 0. Settings | Client material cannot leave by accident |
| 1. Trustworthy builds | A successful build means the pages are right |
| 2. Tested workbench | A broken canvas is caught, and an agent's edit no longer wipes what you had open |
| 3. Release and approval | Frozen versions, what changed in plain words, recorded approvals, a safe address for the client |
| 4. Agents that can see | Checks, screenshots, before-and-after pictures, and pointing at an element to tell the agent about it |
| 5. New design abilities | Desktop and tablet, themes, declared scripts, motion controls, export |
| 6. Finding and presenting | Search, navigation on long pages, presenting from the keyboard |
| 7. Scale | A faster build, if the first real round shows it is needed |

Run one real review round after phase 3, with a designer, a product owner and a client. Its result should decide the order of the rest.

## How sure this is

**Reproduced:** nearly all the faults under "Wrong pages and lost work" and "Agents working blind", most of them a second time by a verifier. An agent that had not seen the audit carried out four of the first roadmap items from the text alone, one of them in part, and every check passed. Its work is saved as a patch.

**Prototypes with known faults:** releases and the Review page (it showed Approved on screens that had changed), device sizes, themes, motion and export (they slowed a large canvas by about 45%), the agent commands, search, and a replacement build script that has no tests. The roadmap says what each needs.

**Designed but not built:** keeping your clicks through an agent's edit, and the client's release address.

**Not tested by anyone:** a real designer, product owner or client; the login and a Notion embed behind it; real phones, Safari itself, trackpads and Windows; whether shorter agent instructions work better; pairing on a large product.

Of the 152 proposed fixes, verifiers found 33 wrong as written. The roadmap uses their corrections, and some of those have not been run. Build times were measured with other work running on the machine, so they are approximate.
