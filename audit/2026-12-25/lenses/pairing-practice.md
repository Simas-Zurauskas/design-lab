# Pairing lab components with product code: what works elsewhere

Yes to a small link, no to a map. When an agent builds a product component from a lab part, it writes one line in that component's file: `lab: hifi/button`. A check finds lines that point at nothing. Do not copy Project M's generated map: it exists because agents cannot cheaply read a Figma file, and here the design is already text in git.

More important than the link: the product ships the lab's token file instead of retyping it, and developers build from the lab's source at the approved commit, because the built pages no longer say which parts they are made of (PRC-1).

No source measures how fast such links go stale, and none compares a mapping with a plain "search and reuse" instruction. Try it on one product before making it a rule.

## Who does what

| Question | Answer |
| --- | --- |
| What is paired | Hi-fi parts with product components. Tokens are shared as a file, not paired |
| Where the record lives | In the product component's own file. Nothing is typed in the lab |
| Who writes it | The agent that builds or changes the component, in the same change |
| Who reads it | The next building agent (by search); the reviewer, when a part changes; designers and product owners, only through a generated "built / not built" list |
| When it starts | With the first component built from an approved release |
| When not to | Wireframes, Explorations, throwaway prototypes, a lab with no product, or a client's own developers who have not agreed to it |

## Findings

### PRC-1 · Built pages lose the names of their parts
High · S · agent workflow · reproduced

- **What happens:** the source of `src/wireframes/screen-item.html` includes six named parts. The built page has none of those names, and neither do the other three sample screens, which have 8, 3 and 2 includes. An agent given a deployed address or a frozen release sees plain HTML.
- **Why it matters:** Figma saw the effect in its own tests. From raw markup, agents rebuilt tabs and buttons by hand; with the component named, they imported the real one ([Figma](https://www.figma.com/blog/the-benefits-of-code-connect-in-mcp/)).
- **Conflict to settle:** GOV-9 says development starts from an approved release and can click through it without Node. That is right for looking and wrong for building.
- **Fix:** the hand-off names the release's commit, and the building agent reads `src/` at that commit. The frozen pages are the picture to compare with. If a developer will only ever get built files, have the build stamp each part's name on its root element, which MKT-3 needs too.
- **Check:** `grep -c 'components/' dist/wireframes/screen-item.html` prints 0 today. Give a fresh agent the hand-off text only: it must list the parts of a screen correctly.

### PRC-2 · Nothing records which product component a part became
High · S · agent workflow · measured in Project M

- **What happens:** Project M's build agent is told to reuse the app's component for each design component, and has to find it again every time. Of 67 design components that are not icons, 26 share a name with a code component, and one of those is a false match. The companion lens (code-pairing) read the code for the other 41. Of those, 17 are drawn inside a larger component, 15 have another name, 3 are split over several places, 2 are a variant of a wider component and 4 are not components at all.
- **So:** matching by name can suggest a pair but cannot decide it, and one path per part is too simple.
- **Fix:** one comment in the product file, `lab: hifi/button`. A component that covers several parts lists them; a split part appears in several files. Give an existing component its line when someone next works on it.
- **Why in the code, not the lab:** the line moves with the file. In Project M's first 16 days two component files changed path, one of them three times. A path stored in the lab would have been wrong after each move. Code Connect's command-line templates and the Storybook addon's design links live in the code repository too.
- **This differs from LIB-7,** which puts a `code:` path in the lab part's header. Choose one, never both.
- **Check:** search the product for `lab: hifi/<part>`; the result must be the component a developer would edit.

### PRC-3 · Tokens should be one file, not a mapping
High · S · by reading, measured in Project M

- **What happens in Project M:** the design file holds 96 variables, and the app's stylesheet repeats the ones it uses. 42 names exist on both sides and all 42 have the same value; 11 exist only in the app. It holds up, but the project is 17 days old, and each later change has to be made in both places.
- **Here:** `src/theme.css` is already the CSS an app can import. No mapping is needed.
- **Fix:** the product imports the file, or keeps an unedited copy with the release name at the top and a check that it still matches the release. Product-only values go in a second file. Generate other formats (CAP-9) only for an app that is not CSS.
- **Check:** change a token in the product's copy; the check must fail.

### PRC-4 · A link nobody checks will go stale
Medium · M · tooling · by reading

- **Evidence:** Coinbase had Code Connect and found its mappings "out of date", with "many new components" missing, until an agent rebuilt them in about four hours ([Figma](https://www.figma.com/blog/how-coinbase-used-code-connect-to-shrink-token-costs/)). Figma's advice is to update the connection yourself [when a component's API changes](https://developers.figma.com/docs/figma-mcp-server/code-connect-integration/). Thoughtworks publishes mappings from its main branch and uses CI to detect drift, and still calls the upkeep ["ongoing effort"](https://www.thoughtworks.com/radar/tools/figma-code-connect).
- **Fix:** one command, given both folders. It fails only when a `lab:` line names a part that does not exist. It reports, without failing: parts used in approved screens that no code names, and paired parts that changed since the release the product was built from. The last list is the useful one: it is the developer's work list after a new approval.
- **Do not add** a coverage target or a score. A product component without a lab part is normal.
- **Check:** rename a part: the command fails and names the file. Change a part in a new release: it lists the paired component.
- **Depends on:** releases (GOV-2).

### PRC-5 · The ticket should name the release and the screen
Medium · S · agent workflow · measured in Project M

- **Evidence:** this is the link Project M actually relies on. 16 of its 32 written tickets came from a design, and all 16 link the exact place in the file. The build agent also lists each deliberate difference under a fixed phrase; six records have one.
- **Fix:** a build ticket says "Release sprint-1, screen `basket`". The pull request adds "Differs from the design: … because …". This record cannot go stale, because it says what was true that day.
- **Check:** from a shipped screen, reach the approved release in two steps.

### PRC-6 · Tell agents to reuse, in a few lines they always see
Medium · S · agent workflow · by reading

- **Evidence:** in a small independent test on Figma's example design system, component reuse went from 32% to 99% when the agent got a rules file. No mapping was changed. It was six pages, one run each ([benchmark](https://github.com/almira-halkina/figma-mcp-design-system-benchmark)). A separate study found that agents follow instructions in such files, that repository overviews do not help, and that the files raise cost by over 20% on average ([arXiv 2602.11988](https://arxiv.org/abs/2602.11988)).
- **Fix:** put this in the product's `AGENTS.md`, and no component list:

  > Design: `<lab repository>`, release `<name>`. Read the screen's source there to see which parts it includes. For each part, search this repository for `lab: <part>` and use that component. If there is none, search for one that already does the job before writing a new one. Add the `lab:` line to what you build or reuse.

- **Check:** PRC-8.

### PRC-7 · Compare the look side by side, without a pixel gate
Low · M · tooling · by reading

- **Why:** a pixel comparison with Figma starts with noise; one tool's author reports 2 to 3% difference on a visually perfect build ([uiMatch](https://dev.to/kosaki08/uimatch-figma-to-implementation-visual-diff-with-playwright-and-ci-1819)). The lab and a web product can be drawn by the same browser, so most of that cause disappears. Real content, states and product logic still differ.
- **Fix:** reuse LIB-1's before/after page with the approved screen on one side and the product on the other, for a person to judge in review. Compare computed colours, type and spacing only for basic parts such as buttons and fields.
- **When:** after PRC-2 has been used on one product.
- **Check:** a wrong radius on a paired button is visible on the page, and different sample text is not reported as a fault.

### PRC-8 · Measure it once before making it a rule
Medium · S · tooling

- **Why:** the published gains are mostly from vendors (below), and all start from a Figma file.
- **Fix:** take six approved screens and one product. Build each three times with the `AGENTS.md` lines alone, and three times with the `lab:` lines as well. Count components reused, components rebuilt and hard-coded values. If the second set is no better, keep PRC-3, PRC-5 and PRC-6 and drop the comment and its check.
- **Check:** the counts come from a script, not from the agent that built the screens.

## How others do it

| Approach | Truth flows | Who writes the link | What keeps it fresh | Who reads it | Reported experience |
| --- | --- | --- | --- | --- | --- |
| Code Connect, command line ([docs](https://developers.figma.com/docs/code-connect/)) | Code to Figma | Developer or agent, in a template file in the repository, then published | A publish step; CI if the team adds it | Dev Mode and agents through Figma's MCP server | Works best with high coverage; upkeep per variant. [Firefox](https://source.firefox.dev/docs/browser/components/storybook/docs/README.figma-code-connect.stories.html) publishes by hand after a dry run |
| Code Connect, in Figma ([comparison](https://developers.figma.com/docs/code-connect/comparing-cc)) | A path typed or picked in Figma | Designer or developer | Nothing automatic is described | The same | Simpler, but no property mapping |
| Figma MCP server ([guide](https://github.com/figma/mcp-server-guide)) | Figma to code, as a reference to adapt | Nobody; it reads | Reads the live file | Coding agents | Figma says that without Code Connect "the model is guessing" |
| Storybook design links ([docs](https://storybook.js.org/docs/sharing/design-integrations)) | None; a pointer each way | Developer, in the story | The plugin follows a branch; the Figma address in a story is not checked | People | No report on staleness found |
| Storybook manifests and MCP ([docs](https://storybook.js.org/docs/ai/manifests)) | Code to agents | Nobody; generated from stories and types | Made from source | Coding agents | Storybook now recommends its [skills over MCP](https://storybook.js.org/docs/ai/mcp/overview) for most setups |
| shadcn registry and MCP ([docs](https://ui.shadcn.com/docs/mcp)) | Registry to a copy in the product | The install command | Nothing by itself: the copy belongs to the product | Agents and developers | Public registries are now [monitored](https://ui.shadcn.com/docs/registry/health), because they "can change or go offline" |
| Custom Elements Manifest ([site](https://custom-elements-manifest.open-wc.org/)) | Code to tools | Nobody; generated | Regenerated from source | Tools and editors | Web components only |
| Knapsack, Supernova, zeroheight ([1](https://docs.knapsack.cloud/intelligent-tools/mcp-server), [2](https://www.supernova.io/design-system-management), [3](https://zeroheight.com/mcp/)) | Design and code into a platform | The platform's team or an agent | Syncs, and agents that update pages | Whole organisations, through docs and MCP | Vendor claims only |
| Design tokens format and Style Dictionary ([format](https://www.designtokens.org/tr/2025.10/format/), [support](https://styledictionary.com/info/dtcg/)) | One token file to each platform | Nobody after setup | Generated at build | Builds | Style Dictionary does not fully support the 2025.10 format yet |
| Index in `AGENTS.md` ([Vercel](https://vercel.com/blog/agents-md-outperforms-skills-in-our-agent-evals)) | Docs to agents | A generator | Regenerated per version | Coding agents | 100% of tasks passed against 53% without; framework docs, not components |
| Visual parity ([UI Parity](https://storybook.js.org/addons/@uicopilot/storybook-addon)) | Figma checked against code | Matched by the tool, confirmed by a person | Runs on demand; a CI check is planned | Developers | Its own example could check 161 of 462 stories, and 96 of those matched |

Code Connect needs a Full or Dev seat. Figma's pages disagree on the plan: the [help page](https://help.figma.com/hc/en-us/articles/23920389749655-Code-Connect) allows Professional with one library and one framework, while the Coinbase article names Organization and Enterprise. In October support confirmed that Professional teams can use it but [cannot create connections through MCP](https://forum.figma.com/ask-the-community-7/code-connect-on-the-professional-plan-docs-say-it-s-supported-but-there-s-no-code-connect-token-scope-and-mappings-are-rejected-59258).

Two patterns repeat. What is generated from source stays true, and what is typed by hand goes stale unless something fails. And the more precise links are written in the code, beside the component they describe.

## Does a mapping make agents reuse components?

Probably, mostly by saving them a search. The evidence is thin.

| Test | Result | Weight |
| --- | --- | --- |
| Figma, 27 cases, two design systems ([source](https://www.figma.com/blog/the-benefits-of-code-connect-in-mcp/)) | Median quality 2 to 3 of 4, tokens down 29.5%, time down 19.6%; more gain with more coverage | Vendor; scored by AI judges |
| Coinbase, one design, three runs ([source](https://www.figma.com/blog/how-coinbase-used-code-connect-to-shrink-token-costs/)) | Tokens down 11.5%, cost down 22.5%; the right components chosen | Published by the vendor |
| Storybook ([source](https://storybook.js.org/blog/storybook-mcp-for-react/)) | 12.8% better "code usage", 27% fewer tokens | Vendor; the post gives no run count |
| Independent, six pages, one run each ([source](https://github.com/almira-halkina/figma-mcp-design-system-benchmark)) | Reuse 32% to 99% from a rules file | Small; does not isolate a mapping |
| RepoReuse, 3,000 turns ([source](https://arxiv.org/abs/2609.35357)) | Agents look at existing code less as work goes on; duplicated logic in 50.8% of task chains by the fifth turn | Academic; not about UI |

An author who ran about 1,000 agent checks on design system docs found missing answers, above all component properties, to be [the most common failure](https://smashingmagazine.com/2026/12/how-make-design-system-documentation-ai-ready/). Here the wireframe kit already does well: all 15 parts list every local they read in their header. Hold hi-fi parts to the same standard.

## Project M as a field case

**What makes the map hold up**

- It is generated, and nobody edits it. The same design file always gives the same pages, so an unchanged design makes no commit.
- One agent owns the refresh, as a fixed last step of each design card, and must say so if it fails.
- A checksum proves that the agent wrote the page exactly as the script returned it.
- It says where it stops: edits outside a card appear only after the next one, and where the map and the code differ, CSS names and values come from the code.
- Approved parts move into the library before the next design starts.

**What it costs:** two scripts of 247 lines, four pages of about 63 KB, at least four calls per refresh, and 20 refresh commits in 16 days.

**What it lacks:** any link to code, any notice that a built component's design has changed, and any proof of use. The build agent is told to read it, but no task record mentions it, which does not show that it went unread.

| Part of the map | Here |
| --- | --- |
| List of pages and frames | Not needed. Files and folders are the list, and `yarn links` prints it |
| List of components, variants and descriptions | Not needed. It is the part's file and header; `yarn uses` (LIB-4) can print it |
| Token table | Not needed. `theme.css` |
| Checksum, paging and the refresh routine | Not needed. They work around Figma's call limits |
| Hygiene check for detached and hard-coded values | Carries over as `yarn check` (AGT-2) and `yarn detached` (LIB-2) |
| Exact design link on each ticket, and listed differences | Carries over (PRC-5) |
| "Generated, never edited", one owner, stated limits | Carries over to anything generated here |

If a product has a codebase map made by the owner's `wiki-system` skill, leave it as it is. It reads the code, so it can pick up `lab:` lines when it next describes a component. Do not add a second map for the lab.

## Principles

1. Share the file when you can, link when you cannot, and copy only with a check.
2. One link, stored once, on the side that moves.
3. The one who builds writes the link, in the same change.
4. Generate every list. Never keep one by hand.
5. Fail on a broken link; only report a missing one.
6. Pair with an approved release, not with whatever the lab shows today.
7. When design and code disagree, say so and stop. A person decides which is right.

**Failure modes to avoid:** links kept in both places; an agent guessing pairs by name and recording them as fact; a list that is refreshed "when someone remembers"; a coverage score that invites meaningless links; an old pair that points an agent at a retired component; code changes flowing back into an approved design on their own.

## Checked and rejected

- **A map of the lab in the product's repository.** A second copy of files the agent can open.
- **An MCP server, a manifest file or an `llms.txt` for the lab.** They serve designs or docs an agent cannot read directly. MKT reached the same answer.
- **Code Connect, or a design system platform.** Both need a design file in Figma or a team to run them.
- **Storybook, only to get pairing.** If a product already has one, its agents should use it for the code side.
- **Two-way sync.** No source read shows it working for components.
- **Pairing every screen with a route.** The ticket already records it.

## Not covered

- No agent was tested with and without `lab:` lines, and the check in PRC-4 was not built. The companion lens covers the design.
- Project M is 17 days old and one team's work. It shows how a map is kept, not how it ages.
- The count of name matches is mine. The reading of the other 41 comes from the companion lens, by one reader, while that lens was still running.
- Supernova's MCP documentation, zeroheight's help pages and one Medium article did not open. Those rows rest on product pages.
- Native apps, where a comment works the same way but tokens need exporting.
