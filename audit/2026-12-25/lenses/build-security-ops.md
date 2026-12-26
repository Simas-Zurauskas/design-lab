# Build, tooling, dependencies, CI, security and deployment

The build is fast and its scripts are well written, but it ships broken images from a green run: `srcset`, `poster` and
CSS `url()` in a page are not repaired after the build. Two real forks have 114 pages with 495 such refs. The gates cannot see
a broken canvas: five deliberate bugs in lab scripts passed all six. The password screen does not protect anything, and the
repo has no better protection configured. No critical or high advisory is reachable in normal use, and all 31 can be cleared
today. The bigger dependency risk is that a regenerated `yarn.lock` currently breaks the build.

Repro scripts are in `prototypes/build/`. Machine load was 5 to 25 during the
runs, so timings are rough.

## Findings

### OPS-1 · Images in `srcset`, `poster`, `style=""`, `<style>` and `<object data>` break in the build, silently

High · S · bug · reproduced

Parcel writes every ref relative to the root of `dist/`. `scripts/fix-nested-urls.mjs:13` repairs only `href` and `src`, so the
others stay wrong on every page in a section folder. The script does not report them either. `yarn dev` serves absolute URLs, so
the images look right until someone builds.

- A test screen with one of each gave six broken files (HTTP 404) from one page: two `srcset` images, a poster, a
  `style="background-image"` image, a `<style>` image and an `<object>`. The script never mentioned them.
- Clean builds of private copies of two forks, both exit 0: Fork B has 63 of 630 pages affected (324 refs), Fork C 51 of 687 (171 refs).
- In Chromium at 2x, 12 affected screens per fork: 44 of 58 images broken in Fork B, 10 of 42 in Fork C. The browser picks the
  `srcset` file and does not fall back to `src`.

**Fix.** Make the script work on tags instead of the whole text. Inside each tag, rewrite `href`, `xlink:href`, `src`, `poster`,
`object[data]`, every `srcset` / `imagesrcset` candidate, and `url()` in `style=""`; also `url()` in `<style>` bodies. Leave comments,
script bodies and text alone. Decode `%20` and `&amp;` before checking that a file exists. This also fixes OPS-10. A 45-line
prototype (`fix-proto.mjs`) does this: the test page went from seven 404s (the seventh is OPS-10's space in a file name) to none, and
every other page of the template came out byte-identical.

**Check.** Add one test per attribute to `test/fix-nested-urls.test.mjs`. Rebuild a fork that uses `srcset` and count images with
`naturalWidth === 0`: it must be 0.

### OPS-2 · A broken canvas passes every gate

High · M · tooling · reproduced

`yarn test` loads two of the lab's 17 scripts: `core/lab.js` and `canvas/view-math.js`, 297 of 2,064 lines (14 %). There is no
browser test. I planted five bugs, one at a time, and ran lint, typecheck, format:check, test, build and links:

| Planted bug | Six gates | Browser smoke test |
| --- | --- | --- |
| Toggles never toggle (`interact.js`) | all pass | caught |
| Scroll direction reversed (`canvas.js`) | all pass | caught |
| The full-screen viewer has no frame (`viewer.js`) | all pass | caught |
| Reset lights the wrong screen (`gallery.js`) | all pass | missed |
| The current section is not marked (`sidebar.js`) | all pass | missed |

Agents write nearly all of this code, so this is the most useful gate to add.

**Fix.** Add `yarn smoke` with Playwright as a dev dependency (1.66.1 is current). Serve `dist/`, open every section page, and fail on
any page error or 404. Then zoom, pan, follow a link, toggle a control, open the full-screen view, use reset, and check the sidebar
mark. Run the last group from `file://` too, because the README promises it. A 30-line prototype (`smoke.mjs`) plus a build and a
server took about 5 seconds. The two misses need an assertion on *which* reset lights up and on `aria-current`.

**Check.** Replant the five bugs; each must fail the smoke test.

### OPS-3 · The password screen can be skipped by anyone, and nothing better is set up

High · S · security · reproduced

`src/_lab/gate/gate.js` hides the page in the browser after the server has already sent it. The file and the README say so, but forks
use the same gate for unpublished work. I tested these ways past it on the built template, under a non-localhost name:

- The server sends the full page to anyone who asks for it, so the content can be read without the browser script.
- The check runs entirely in the browser, so the visitor controls it.
- Any website can frame the lab; the gate steps aside in every frame, not only in Notion.

Projects inherit the template's password until someone changes it. A stronger hash would not help, because the check itself runs in the browser.

**Fix.** For a lab that must be private, use Cloudflare Access. Since August 2026 it attaches to the Worker itself and covers routes,
custom domains, `workers.dev` and previews: Workers & Pages → the Worker → Access → Protect this Worker behind Access → All traffic
([docs](https://developers.cloudflare.com/workers/configuration/cloudflare-access/)). The docs say it also protects static assets.
The free plan covers up to [50 users](https://www.cloudflare.com/plans/sase-zero-trust.md). Then remove the gate, or keep it with the
README saying it is only a curtain.

**Open question.** I could not verify that an Access login works inside a Notion embed. Access depends on a cookie, and
[some browsers block it as third-party](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/).
Test one embed first. If it fails, the choice is a private lab opened by link, or an embeddable lab that is public.

**Check.** `curl -I` on a screen URL and on a preview URL must return a redirect to the login, not 200.

### OPS-4 · A hosted lab can be indexed and framed by any site

Medium · S · security · reproduced

`_headers` sets only `Cache-Control`. There is no `noindex`, no `frame-ancestors` and no content policy. The page text is in the HTML,
so a crawler can read it whatever the gate shows.

**Fix.** Append to `_headers`:

```
/*
  X-Robots-Tag: noindex, nofollow
  X-Content-Type-Options: nosniff
  Referrer-Policy: same-origin
  Content-Security-Policy: frame-ancestors 'self' https://app.notion.com https://*.notion.com https://*.notion.so https://*.notion.site
```

I ran these headers under `wrangler dev` 4.177 with a stricter policy added (`script-src 'self'`, styles and fonts from self and Google
Fonts). Five page types loaded in Chromium and WebKit with no console errors, and a page on another origin could no longer frame the
lab. The stricter policy is optional: a fork that loads images from other hosts would need them listed. The Notion hosts are not
confirmed by Notion's docs; `www.notion.so` now redirects to `www.notion.com`. Test a real embed, including the desktop app.

**Check.** `curl -I` shows the headers; the Notion embed still opens.

### OPS-5 · Regenerating `yarn.lock` breaks the build today

High · S · bug · reproduced

`@lezer/lr` 1.4.14 (published 2026-12-14) breaks every Parcel 2 build with `Undefined dialect json specified`
([Parcel issue 10422](https://github.com/parcel-bundler/parcel/issues/10422), open). The committed lockfile holds 1.4.10, so the lab
works now. `yarn upgrade parcel`, a deleted lockfile or a fork that starts without one gets the broken version. `yarn upgrade parcel`
reproduced it.

**Fix.** Add `"resolutions": { "@lezer/lr": "1.4.13" }` to `package.json`, in the template and the forks. Remove it when the issue closes.

**Check.** With the resolution, `yarn upgrade parcel` (2.15.4 → 2.16.4) builds and all gates pass. I ran this.

### OPS-6 · CI lost four gates, and the docs still claim them

Medium · S · tooling · reproduced

Commit 0c56538 removed `yarn lint`, `yarn format:check`, the dependency audit and the secret sweep from `check.yml`. The commit message
does not mention it. The step "scripts exist" still checks that lint and format:check exist, but nothing runs them. Both pass
today, so nothing stands in the way of restoring them.

CI also has no `permissions:` block; the token is read-only today, but the file does not guarantee it. Its actions are pinned to tags,
not commits. `checkout@v4`
and `setup-node@v4` target Node 20, which [GitHub has removed](https://blog.github.com/changelog/2026-09-24-node-20-is-no-longer-available-in-github-actions/);
the last run warns that they are being forced onto Node 24. `master` has no branch protection.

**Fix.** Restore the two `run` lines and add the smoke test. Add `permissions: { contents: read }` and `persist-credentials: false`. Move to
`checkout` v7 and `setup-node` v7, pinned by commit. For secrets, GitHub already blocks
known key formats that a user pushes to a public repo, [by default](https://docs.github.com/en/code-security/concepts/secret-security/push-protection);
restore the old regex step as a second check, since it also looks for passwords. For advisories, do not restore `yarn audit`: [JFrog reports](https://jfrog.com/help/r/artifactory-npm-legacy-audit-api-endpoints-retired)
that npm retired the endpoint it calls on 2026-07-15. It still answered me today, so it may stop without notice. Use Dependabot,
which [supports Yarn 1](https://docs.github.com/en/code-security/reference/supply-chain-security/supported-ecosystems-and-repositories), and block only on reachable advisories.

**Check.** `uvx zizmor .github/workflows/check.yml` reports no findings (two high and two medium now). A commit with a lint error fails CI.

### OPS-7 · 31 advisories: none matters in normal use, and all can go

Medium · S · security · reproduced

| Package | Worst | Reachable here? | Cleared by |
| --- | --- | --- | --- |
| cross-spawn 7.0.6 | critical | No. Windows only; ESLint loads it only for side commands such as `--init` | `yarn upgrade eslint` |
| source-map-js 1.2.1 | high | Only through a hostile source map in the project's own CSS | `yarn upgrade tailwindcss @tailwindcss/postcss` |
| domutils 2.8.0 | high | No. `posthtml-parser` uses only the `Parser` of `htmlparser2`, which does not call it | `posthtml-parser` 1.0.0 |
| minimatch 10.2.6 | moderate | Only through the project's own ESLint patterns | `yarn upgrade eslint` |
| semver 7.8.5 | moderate | Only through the project's own version ranges | a refreshed lockfile entry |

**Fix, step 1 (now).** Upgrade `eslint`, `tailwindcss`, `@tailwindcss/postcss`, `prettier`, `globals`, `lucide` and `@types/node` within
their ranges. This leaves 23 advisories, no critical, and all 14 pages identical apart from hashes.

**Fix, step 2 (in a few weeks).** Set `posthtml-parser` to `^1.0.0` as a dev dependency and as a resolution. With step 1, a refreshed
`semver` entry, Parcel 2.16.4 and OPS-5's resolution this leaves zero advisories. All gates pass and the HTML is identical to the same
build without it. The package is two days old, so let it settle.

Do not force `posthtml` to 1.0: Parcel requires `^0.16.5` and the build stops. I tried it.

### OPS-8 · Deleted and renamed screens stay in `dist/`

Medium · S · bug · reproduced

`yarn build` never empties `dist/`. After building, deleting a screen and building again, the old page is still there. A deploy from a
laptop would publish it. An old page can also fail a good build, because `fix-nested-urls` checks it too; that happened to me during
this audit. Old bundles pile up: Fork B's `dist/` holds 4,278 files against 1,812 from a clean build, Fork C's 3,248 against 1,691.
Cloudflare allows [20,000 files per version](https://developers.cloudflare.com/workers/platform/limits/) on the free plan; Fork A's is at 6,395.

**Fix.** Start the build script with `node -e "fs.rmSync('dist',{recursive:true,force:true})" &&`.

**Check.** Build, delete a screen, build again: the page is gone.

### OPS-9 · One `<img>` can make a build install a package and edit `package.json`

Medium · S · tooling · reproduced

`<img src="photo.png?width=20&as=webp">` is Parcel's image syntax, which an agent may well write. A plain `yarn build` then installed `sharp`,
and rewrote `package.json` and `yarn.lock`, without asking. That breaks the rule that content edits never touch system files. With `CI` set,
the same build fails instead.

**Fix.** Add `--no-autoinstall` to both `dev` and `build`. Parcel then stops with a clear message and changes nothing (tested on the
build). If image resizing is wanted, add `sharp` on purpose.

### OPS-10 · Ordinary text and file names fail the build

Medium · S · bug · reproduced

`fix-nested-urls` matches anywhere in the page, not only in tags.

- The sentence "Write href=foo in your code" fails the build with "1 ref(s) resolve nowhere".
- "Add src=_headers to the page" is changed to `src=../_headers` in the visible text.
- An image named `my photo.png` fails, because `%20` is not decoded before the file check.

The Design System document explains markup, so the first two will come up. OPS-1's fix covers all three; add a test for each.

### OPS-11 · A link with a query string breaks the build with a misleading error

Medium · S · ux · reproduced

`<a href="screen-home.html?state=2">` stops Parcel with "Bundles must have unique names. Conflicting names: dist/wireframes/screen-home.html".
Nothing names the page that holds the link, and `yarn links` passes it (`links.mjs:155` drops the query). Prototypes that pass state in a URL need
this, and the lab itself uses `?bare`.

**Fix.** Report it in `yarn links` with the page and label, and add one line to the gotchas in `CLAUDE.md`. If state in URLs is wanted, use the hash:
`screen-home.html#x` builds and keeps its hash.

### OPS-12 · `yarn links` rejects valid names and misses real gaps

Medium · M · tooling · reproduced

- **Wrong failures:** `<a><img alt="Home"></a>` and `<a title="Home"></a>` are reported as having no accessible name. Both have one.
- **Not checked for a name:** `<input>`, `<select>`, `role="button"`, `role="switch"`.
- **Missing targets not seen:** `<area href>`, `<form action>`, `<iframe src>` inside a screen, a hash that matches no `id`, and links on
  canvas pages. The build catches a missing page behind a canvas link.
- **Not reported:** a screen that is on no canvas. It is listed as "only reachable from the gallery", where it is not.
- **Never built or checked:** screens in a subfolder. The entry globs go one level deep.

**Fix.** Count `alt` and `title` as names, add the four control types, and list screens on no canvas. Fail on a `screen-*.html` below the first
level, with a message that says where to put it. The rest can wait.

### OPS-13 · Deploy config: wrong branch name, shared Worker name

Low · S · docs · reproduced (branch), by reading (name)

`wrangler.jsonc:2` and `README.md:76` say deploys run on `main`; the branch is `master`. Deploys still work: Workers Builds uses
[the repo's default branch](https://developers.cloudflare.com/workers/ci-cd/builds/build-branches/) unless told otherwise. Only the text is wrong.

Several forks keep `"name": "design-lab"`. Workers Builds overrides the name, but a manual `wrangler deploy` from two such forks in one
account would replace one lab with the other.

**Fix.** Write "the default branch" in both places. Add "set a unique `name`" to the steps for starting a new lab. Set
`"preview_urls": false` unless Access covers previews: they are
[public, and on by default with `workers.dev`](https://developers.cloudflare.com/workers/configuration/previews/).

### OPS-14 · Null checks are off in the typecheck

Low · M · tooling · reproduced

`jsconfig.json:9` turns off `strict`, for a fair reason: full strict gives 343 errors, mostly missing parameter types. Strict without
`noImplicitAny` gives 51 (46 in the lab, 5 in scripts and tests), mostly possible nulls, which is the kind of bug the viewer row in OPS-2 shows.

**Fix.** Set `strict: true, noImplicitAny: false` and work through the 51. TypeScript 7.1.2 already passes the current typecheck.

### OPS-15 · Tool versions: nothing urgent, one decision to plan

Low · M · tooling · by reading

- **Yarn 1:** maintenance only [since January 2020](https://endoflife.date/yarn); last release March 2024. Move to Yarn 4 (4.19.0) or npm at a
  quiet moment. The `resolutions` field and the `link:` icon package are the parts to test.
- **Node 22:** supported until [2027-04-30](https://github.com/nodejs/Release). Node 24 runs until 2028-04-30. Not tested here.
- **Parcel 2:** last release 2.16.4, 2026-02-02. Work has moved to version 3, now at `3.0.0-alpha.5`. Stay on 2 and retest when 3 is stable.
- **posthtml-include:** last release February 2024, and it holds the old `posthtml` packages in place. It works; watch it.

## False claims in the docs

| Where | Claim | Fact |
| --- | --- | --- |
| `README.md:35` | CI runs lint and format:check on every push | It runs neither, and only on `master` and pull requests |
| `CLAUDE.md:151-152` | CI runs lint, format:check, a dependency audit and a secret sweep | All four were removed in 0c56538 |
| `README.md:76`, `wrangler.jsonc:2` | Deploys on every push to `main` | The branch is `master` |
| `README.md:65`, `CLAUDE.md:21` | `EXPLORATIONS-PROMPT.md` exists | Deleted in 0c56538 |
| `CLAUDE.md`, Commands | `yarn build` "fails on a ref that resolves nowhere" | Only for `href` and `src` (OPS-1) |
| `_lab/README.md`, Conventions | `yarn test` covers "`Lab` core" and view maths | True, but the other 15 lab scripts have no test (OPS-2) |

## Checked and fine

- The `src` and `href` rewrite, including `<use href>`, file links and hash links. CSS files keep working because they and their images sit at the same level.
- A missing file in `src` or `url()` fails the build with a clear message.
- The icon plugin: 100 % of lines tested, unknown names fail.
- `wrangler deploy --dry-run` builds and reads `dist/` as configured. The one-year cache rule reaches the scripts.
- CI installs with `--frozen-lockfile`.
- A pattern search of the whole git history for common key formats found nothing.
- Message handlers check `event.source`.

## Not covered

- A real Cloudflare deployment, Access inside Notion, and whether any fork is live.
- Windows and Linux beyond the existing CI run.
- A trial move to Yarn 4, npm, Node 24 or Parcel 3.
- GitHub's security settings for the repo, which need owner access.
