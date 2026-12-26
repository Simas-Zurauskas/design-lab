# Roles, review and governance

The lab works for the person who runs the agent. Everyone else can look and click, and nothing more: no page says which version it is, what is approved, what changed, or how to answer. Client work also needs three things that are settings, not features: a real login, a private repository, and the right AI account.

Add named releases and approvals. A release is a frozen copy with a short code. The client approves the code, and every status on the canvas follows from that. A prototype does this with plain files, works from `file://`, and needs no server. Do not build comments, accounts or an approval service now.

## How each job goes today

Walked in Chromium on the built template: seven section pages and one screen, looking for a version, a date, a status, or a way to answer. "Stuck" means a person without git or a terminal cannot do it.

| Job | Who | Today | See |
| --- | --- | --- | --- |
| Open the right version | everyone | Stuck. No page shows a version or date, and an address always shows the latest deploy | GOV-2 |
| Tell approved from draft | everyone | Stuck. No status on any page | GOV-1 |
| Comment on a spot | product owner, client | Stuck. `C`, a double click and a search for any text field found nothing | GOV-5, UX-10 |
| Ask for a change and see it done | product owner, client | Outside the lab, in words. The result shows only after it is live for everyone | GOV-5, GOV-6 |
| Approve | product owner, client | Outside the lab, and tied to no version | GOV-1, GOV-4 |
| Compare with last time | everyone | Stuck. `git diff` only | GOV-3 |
| Present | designer | One screen at a time. The arrow keys, Page Down, Escape and `f` do nothing | UX-9 |
| Build from it | developer | Has the HTML and tokens, but not which version was approved | GOV-9 |
| Decide who can see it | administrator | A shared password that protects nothing | GOV-7 |

## Findings

### GOV-1 · Nothing says what is approved
High · M · feature · reproduced (absence), prototype tested

A status somebody types into a file goes stale at the next edit, and here agents make the edits. So no status should be typed. It should follow from two records: a release, and an approval of that release.

| Status | When |
| --- | --- |
| Draft | In no release, or changed since the last one, and never approved |
| In review | Same as in the newest release, which has no answer yet |
| Changes asked | The newest release was approved, except this screen |
| Approved | Same as in an approved release |
| Changed since approval | Was approved, and is different now |

"Superseded" belongs to a release, not a screen: a newer one exists. A package's status is a count of its screens. Shared parts are fingerprinted the same way; showing their status on the Components canvas is not built.

- **Prototype:** `yarn release "Sprint 1"` and `yarn approve sprint-1 --code … --by … --how …`. The build then writes the status above each screen's name. Changing one button's text turned that screen to "Changed since approval" and left the others approved. Editing a comment changed nothing.
- **Limit:** any edit to `styles.css` marks every screen as changed, because the script cannot tell which screens a rule affects. This happened during testing. The before-and-after pictures of AGT-6 can clear the ones that look the same. Do that before using it on a large lab, or people will learn to ignore the mark.
- **Limit:** only screens in a `figure.lab-screen` are counted. Fork A shows its screens another way and got none.
- **Check:** `test/review-state.test.mjs` in the prototype, five tests.

### GOV-2 · A client cannot reopen what they approved
High · M · feature · prototype tested, Cloudflare part by reading

Cloudflare's own version links do not solve this. Versions older than 30 days are deleted unless they are deployed or among the 100 most recent, and [their links stop working](https://developers.cloudflare.com/workers/versions-and-deployments/). Rebuilding from a git tag is not safe either, because a regenerated `yarn.lock` breaks the build (OPS-5).

- **Fix:** a release keeps the built site as one archive with a checksum. The build checks it and serves it at `/releases/<name>/`, with a line at the top giving its name and date. One archive, not a folder: agents, search and the formatter do not reach into it.
- **Size decides where it lives.** The template's archive is 43 KB, so it can be committed. Fork D's `dist/` as it is on disk compresses to 65 MB, so it cannot. Attach large ones to a GitHub release with [immutable releases](https://docs.github.com/en/code-security/concepts/supply-chain-security/immutable-releases) on, which locks the file and its tag. The record stays in the repository. Fetching the archive back at deploy time is not built.
- **What the check catches that nothing else does:** a repo-wide replace of one word also rewrote a release's record, and the build stopped and named the release. The whole review step took 0.2 s on the template with two releases.
- **Two traps found:** Tailwind reads `releases/` and builds CSS for old class names, so `styles.css` needs `@source not "../releases"`. Prettier needs it ignored too. Both are in the patch.
- **Check:** the frozen screen still says "Continue" after the live one says "Reserve", in Chromium, WebKit and Firefox, over http and `file://`.

### GOV-3 · Nobody can see what changed since last time
High · M · feature · reproduced (absence), prototype tested

The prototype adds a Review page. It compares the release waiting for an answer with the last approved one, shows both live side by side, and gives reasons in plain words taken from the markup, not written by a model:

> Text "Continue" is now "Reserve"
> "Reserve" now opens Remove item? instead of Done
> Shared part changed: nav bar

When no release is waiting, it shows the work since the last one. It needs no screenshots and no browser dependency. It is a cheaper first step than MKT-4; the picture comparison can come later as a filter.

- **Limit:** "Layout or styling changed" is all it can say about appearance. The reader has to look at the two frames.
- **Cost:** reading and comparing took about 1.8 s on Fork D (355 screens) and 2.5 s on Fork B (586), on a busy machine.
- **Check:** change one kit part. The page lists every screen that includes it and no other.

### GOV-4 · Anyone who can push can approve
High · S · security · reproduced

The approval is a file in the repository, and agents write files. A forged approval was accepted by the build. The prototype now rejects one that quotes the wrong code, but a forger can copy the right code. The public repo's `master` has no protection: GitHub reports `protected: false` and no rules. A push there also deploys.

**Fix.**
1. Protect the main branch, and require a pull request with one approval from a person.
2. Make `releases/`, `.github/` and `CLAUDE.md` owned by a named person in `CODEOWNERS`, with owner review required.
3. Give agents an account that can open a pull request but cannot approve or merge one.

This is one human decision per pull request, and one client decision per release. Do not add an approval per screen or per edit: people who are asked about everything approve everything. The message or email in which the client quoted the code stays the original evidence, so keep it.

Protected branches and code owners work on private repositories only with a paid plan ([branches](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches), [code owners](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/about-code-owners)). Team is [$4 per user per month](https://github.com/pricing). Making a repository private on the free plan therefore removes this protection.

**Check.** With the agent's account, try to push to the main branch and to merge a change to `releases/`. Both must be refused.

### GOV-5 · Requests need a person between the comment and the agent
High · S to start · agent workflow · prototype tested for the sending half

Comment text is written by someone else and read by an agent that can change files and, today, deploy. In April 2026 researchers showed that text in pull request titles, issues and comments made three vendors' agents [hand over their keys](https://labs.cloudsecurityalliance.org/research/csa-research-note-comment-control-github-prompt-injection-20/). In one case the text sat in an HTML comment no person could see.

The path to use:

1. The reviewer writes notes on the Review page and presses "Copy my answer". The message carries the release name and code. Nothing is sent by itself.
2. It arrives in the tool the client already uses: email, Notion or Jira.
3. **The designer reads it and writes the task in their own words.** This is the barrier. It costs a few minutes per round. It catches hostile text, and also requests that contradict each other or the agreed scope, which no filter catches.
4. The agent works on a branch, without deploy rights or client secrets.
5. The designer looks at the preview, merges, and makes the next release. The client sees the result under "what changed".

Never start an agent directly from a comment. The Claude GitHub Action [requires write access](https://code.claude.com/docs/en/github-actions#who-can-trigger-runs) from whoever triggers it; do not loosen that with `allowed_non_write_users`.

Pointing at a spot is missing here. It is UX-10 and MKT-3, and its output should go into the same message.

**Check.** Send a note containing a hidden instruction. It must reach the designer as text and never reach an agent unread.

### GOV-6 · A change can only be seen after it is live
Medium · S · by reading

The documented setup deploys every push, so a product owner sees a change at the same moment as the client does.

**Fix.** Use Cloudflare [Previews](https://developers.cloudflare.com/workers/previews/): each branch gets its own address. The free plan allows 100 per Worker, and the oldest is removed first, so a preview is never a release. They are public by default, so turn on Access for all traffic first (GOV-7).
**Check.** Open a branch's preview address signed out. It must ask for a login.

### GOV-7 · Client work is not protected yet
Critical before any client work · S · security · reproduced

The password screen hides a page the server has already sent. A plain request under a public host name returned a screen's text without the password. OPS-3 has the other ways past it.

**Fix: Cloudflare Access, one Worker and one policy per client.**

- It checks every request before the Worker runs, and [covers production and previews](https://developers.cloudflare.com/workers/configuration/cloudflare-access/).
- Free for [up to 50 users, then $7 per user per month](https://www.cloudflare.com/plans/sase-zero-trust.md). An account can connect [50 identity providers](https://developers.cloudflare.com/cloudflare-one/account-limits/), so a client's own SSO can be used.
- Clients without SSO can get a [code by email](https://developers.cloudflare.com/cloudflare-one/integrations/identity-providers/one-time-pin/). New accounts must switch this on. List named addresses for a client; an email-domain rule lets in the whole company.
- Everyone who logs in [holds a seat until removed](https://developers.cloudflare.com/cloudflare-one/team-and-resources/users/seat-management/), and when seats run out new people are blocked. Turn on seat expiry.
- Login records last [24 hours on the free plan, 30 days on pay-as-you-go, 180 on Enterprise](https://developers.cloudflare.com/cloudflare-one/insights/logs/). If a contract asks who opened the work, the free plan is not enough.
- Give the Worker a neutral name. The address is visible before login.

**Separate clients completely:** one private repository, one Worker and one access list each. The template can stay public if it never holds client material. FLD-1 is part of this: three forks still point at the public repository.

Remove the password screen once Access is on. It looks like protection and is not.

**Check.** `curl -I` on a screen, a release and a preview, signed out: each redirects to a login. A person from client A cannot open client B.

### GOV-8 · Which AI account is used decides what happens to client data
High · S · by reading

Every screen an agent reads goes to the model provider. For Claude, as published today:

| Account | Used for training | Kept |
| --- | --- | --- |
| Free, Pro, Max, Ultra | [Yes, when the setting is on](https://code.claude.com/docs/en/data-usage) | 30 days with the setting off |
| Team, Enterprise, API | [No, unless the customer opts in](https://privacy.claude.com/en/articles/7996868-is-my-data-used-for-model-training) | 30 days as standard |
| Zero retention | No | Enterprise, by agreement. [Some newer models still keep 30 days](https://privacy.claude.com/en/articles/15425996-data-retention-practices-for-covered-models), with exceptions |

Claude Code also keeps [readable transcripts on the designer's computer for 30 days](https://code.claude.com/docs/en/data-usage). A `/feedback` report is kept for five years.

**Fix.** Client work runs on a commercial account. Before a project starts, tell the client which providers see the material, including any used for images. Use invented people and data in designs, never real ones. If real personal data is processed for a client, [GDPR Article 28](https://gdpr-info.eu/art-28-gdpr/) requires a contract and the client's permission for each further processor.
**Check.** The project's README names the account type and the providers, and nobody works on it from a personal plan.

### GOV-9 · Development and handover have no fixed point
Medium · S · by reading

A developer can read the HTML and tokens, which is better than most handovers. What is missing is "build this one".

**Fix.** Development starts from an approved release, never from the live lab. The release record already holds the commit, every screen with its links, and the theme values. The Review page gives the developer the list of changes since the version they built. At the end of a project the client gets the repository, the release archives, and the approvals. The archives open without the build tools.
**Check.** Unpack a release on a computer without Node and click through it.

### GOV-10 · Accessibility has to be part of the approval
Medium · M · by reading

The European Accessibility Act has [applied since 28 June 2025](https://accessible-eu-centre.ec.europa.eu/content-corner/news/eaa-comes-effect-june-2025-are-you-ready-2025-01-31_en) to many consumer products and services. It binds the product, not the design file, but contrast, target size and labels are decided here. EN 301 549 v4.1.1, published on 2 September 2026, [moves to WCAG 2.2 AA](https://www.dwt.com/insights/2026/09/european-accessibility-act-ict-standards-update). It takes legal effect once cited in the Official Journal; no citation was found.

**Fix.** Design to WCAG 2.2 AA now. Let the contrast check of MKT-8 cover it, and show its result on the Review page next to the release. Not a separate gate.
**Check.** A theme with a failing text colour shows the failure on the Review page.

## What a corporate client needs

| | Required for client work | Nice, or only if the contract says so |
| --- | --- | --- |
| Access | A login on the server, named people, removal when someone leaves | The client's own SSO |
| Separation | A repository, Worker and access list per client | A Cloudflare account per client |
| Audit trail | Who approved which release, and when | Who opened which page (paid Access plan) |
| Confidentiality | Private repository, no indexing (OPS-4) | Watermarks |
| AI | Commercial account, providers disclosed | Zero retention, a region |
| Accessibility | WCAG 2.2 AA in the designs | A formal conformance report |
| Handover | Repository, archives and approvals; an agreed deletion date | Automatic deletion |
| Uptime | None beyond the host's. The archive opens offline | An agreement. Cloudflare's [100% one](https://www.cloudflare.com/enterprise-support-sla/) is Enterprise only |

The middle column is a recommendation from the sources above, not legal advice on any contract.

## How other tools do it

| Tool | What it does | What to take |
| --- | --- | --- |
| Figma | Free viewers can [comment and inspect](https://www.figma.com/pricing/); branches are [reviewed, compared side by side and approved](https://help.figma.com/hc/en-us/articles/360063144053-Guide-to-branching); frames are [marked ready for development](https://help.figma.com/hc/en-us/articles/15023124644247-Guide-to-Dev-Mode); a [version can be shared by link](https://help.figma.com/hc/en-us/articles/360038006754-View-a-file-s-version-history) | A named version with a link, and side by side |
| Storybook with Chromatic | [Review tied to a pull request](https://www.chromatic.com/docs/review/): changes, comments, reviewers who must all approve. [Free, then $179 a month](https://www.chromatic.com/pricing) | Approve a set of changes, not single screens |
| Zeplin | Screens for handover, with approvals. [$12 per seat a month](https://zeplin.io/pricing) | Development works from published screens |
| Penpot | Open source, can be self-hosted. [7 days of saved versions free, 90 on Enterprise](https://penpot.app/pricing) | Nothing new |
| Vercel previews | [Comments on the page](https://vercel.com/docs/comments); outside reviewers [need a Vercel login](https://vercel.com/docs/deployments/sharing-deployments) to comment. Password protection is [$20 per project a month](https://vercel.com/docs/deployment-protection) | Worth a trial if page comments become essential |
| Netlify previews | [Unlimited free reviewers](https://docs.netlify.com/deploy/review-deploys/netlify-drawer-for-feedback/overview/), with feedback sent to Jira, Linear or GitHub | The same |

## Where reviews should live

| Model | For | Against | Verdict |
| --- | --- | --- | --- |
| Static site only | Nothing to run or secure; works offline | Answers travel by email or chat | **Start here** |
| Plus an existing tool (Notion, Jira) | Clients know it; it has accounts, history and notifications | Notes are not tied to a spot until UX-10 exists | **Use for the conversation** |
| Plus a small Worker with storage | One place, with the login identity on each approval. Fits the [free or $5 plan](https://developers.cloudflare.com/workers/platform/pricing/) | A writable service to secure, back up, moderate and delete from; it must check the Access token itself | Later, if the trigger below is met |
| Pull request previews | See a change before it is live | A client should not need GitHub | **For the team only** |

Build the Worker only when answers have been lost or misfiled more than once, or a client contract asks for a verified identity on each approval. It would write the same `approvals.json`, so the static build keeps working without it.

## How to run it

| Role | Does | Uses |
| --- | --- | --- |
| Designer | Directs the agent, reads every request, makes releases, records approvals | Agent, GitHub |
| Product owner | Reviews previews and releases, decides what goes to the client | Browser |
| Client reviewer | Opens the release, answers with its code | Browser |
| Developer | Builds from an approved release | Repository |
| Administrator | Creates the repository, Worker and access list; removes people | GitHub, Cloudflare |

First three steps:

1. **Lock it (settings only).** Private repository per client, branch protection, Access on all traffic, commercial AI account. GOV-4, GOV-7, GOV-8.
2. **Merge releases, approvals and the Review page.** GOV-1 to GOV-3.
3. **Run one real round with one client** by email or Notion, then decide on pointing at a spot (UX-10) from what was hard.

## Do not build

- **Accounts, roles or permissions in the lab.** Access and GitHub do this, and a page in the browser cannot enforce it.
- **A comment service.** See the trigger above.
- **A status field in the markup.** An agent would copy it along with the screen.
- **Approval per screen or per edit.** Approve releases, with exceptions.
- **An agent that acts on client comments,** or an AI filter in place of the designer reading them. A filter lowers the rate of attacks and does not stop them.
- **AI-written change summaries.** The markup gives the facts. A designer can add a sentence of intent.
- **Electronic signatures.** A quoted code in an email is enough unless a contract says otherwise.

## The prototype

Patch: `prototypes/releases/patch/review.patch`, against commit 29572c6. It holds only the feature, without the test edits.

About 675 added lines: `scripts/release.mjs`, `scripts/review-state.mjs`, `scripts/review.mjs`, `src/_lab/review/`, `src/review/index.html`, and five tests. Applied to a fresh copy of the template, lint, typecheck, 41 tests, links, format check and build pass. With no `releases/` folder the build adds no statuses or releases, only the empty Review page.

It drives one answer from the Review page to a copied message in three browsers, over http and `file://`. In Chromium the copy was refused in the test, and the page showed the text to select instead.

Before merging:

- The page is unusable at phone width, because the lab's sidebar takes 224 px (UX-8). Clients open links on phones, so fix this first.
- `yarn dev` shows no statuses; only the build writes them.
- The commit is stored only when git is present. The test folder had no git, so that path and the refusal to release with uncommitted changes were not run.
- A release of Fork B's size makes a 2.6 MB record. Compress it.

## Checked and fine

- Plain HTML and tokens in git are a better base for approval than a design tool: every version can be fingerprinted.
- Names and notes typed by people are escaped on the Review page; a planted image tag stayed text.
- axe finds nothing on the Review page, light or dark, at 1440 px.

## Not covered

- No Cloudflare, GitHub or Notion setting was changed or tried. Access, Previews and immutable releases are from their documentation.
- No real product owner or client used the prototype.
- Contracts, security questionnaires and national accessibility laws. A corporate client will have its own list.
- Versions of single components: that belongs to the library lens.
- Prices are list prices on 25 December 2026, without tax.
