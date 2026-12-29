// SYSTEM — last step of `yarn build`: what the releases in releases/ say, put into dist/. Each screen's status goes
// above its name on every canvas and sheet; each release's frozen copy is unpacked to dist/releases/<id>/; the Review
// page (src/review/index.html) is filled: the release waiting for an answer beside the one approved before it, why
// each screen differs in plain words, a form that turns notes into one message. With no releases it changes nothing.
// It never fails the build: a damaged record is reported and shown as "Record damaged". Plain files only, so the
// result works from file:// and any static host. What is compared: scripts/release-state.mjs.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import {
  LABEL,
  answerOf,
  canvasPages,
  changesIn,
  count,
  day,
  esc,
  readFrames,
  readReleases,
  reader,
  reasons,
  screenIn,
  showCode,
  statusOf,
  leftOut,
  tally,
  unpack,
} from './release-state.mjs';

/** @typedef {import('./release-state.mjs').Release} Release */
/** @typedef {import('./release-state.mjs').Screen} Screen */
/** @typedef {import('./release-state.mjs').Status} Status */
/** @typedef {{ key: string, page: string, state: Screen, status: Status, release: Release | null, why: string[] }} Row */

/**
 * Every screen a canvas or sheet of the build shows, with its status and — where it differs from its newest release —
 * why. Reads nothing but `releases/` when there is no release.
 * @param {string} root
 * @param {string} dist a build of `<root>/src`
 */
export function survey(root, dist) {
  const releases = readReleases(root);
  /** @type {Row[]} */
  const screens = [];
  if (!releases.length) return { releases, screens };
  const read = reader(dist, join(root, 'src'));
  const seen = new Set();
  for (const frame of canvasPages(dist).flatMap((page) => readFrames(dist, page))) {
    const state = seen.has(frame.key) ? undefined : read.screen(frame.key);
    if (!state) continue;
    seen.add(frame.key);
    const { status, release } = statusOf(state, releases);
    const before = release && !release.damage ? screenIn(release, frame.key) : undefined;
    const why = before ? reasons(before, /** @type {any} */ (release?.record), state, read) : [];
    screens.push({ key: frame.key, page: frame.page, state, status, release, why });
  }
  return { releases, screens };
}

/** the newest release that holds a screen of this one, if it is a newer one */
const newerWith = (/** @type {Release} */ release, /** @type {Release[]} */ releases, /** @type {string} */ path) =>
  releases.find((r) => r.record && r.date > release.date && screenIn(r, path));
/** the release that took this one's place: only once every screen of it is in a newer one */
const newerThan = (/** @type {Release} */ release, /** @type {Release[]} */ releases) => {
  const newer = (release.record?.screens ?? []).map((/** @type {Screen} */ s) => newerWith(release, releases, s.path));
  return newer.length && newer.every(Boolean) ? newer.reduce((a, b) => (/** @type {Release} */ (a).date > /** @type {Release} */ (b).date ? a : b)) : undefined;
};

const said = (/** @type {Release} */ release) => {
  const a = answerOf(release);
  if (!a) return '';
  const left = a.except.map((key) => screenIn(release, key)?.title ?? key);
  return `${a.answer === 'approved' ? 'Approved' : 'Changes asked'} by ${a.by} on ${day(a.date)} (${a.how})${left.length ? `, except ${left.join(', ')}` : ''}`;
};

/** what the status mark says when pointed at: which release it is about */
const about = (/** @type {Row} */ row) =>
  row.status === 'damaged'
    ? `${row.release?.name}: ${row.release?.damage?.why}`
    : !row.release
      ? 'In no release yet'
      : row.status === 'review'
        ? `${row.release.name}: waiting for an answer`
        : row.status === 'approved' || row.status === 'asked'
          ? `${row.release.name}: ${said(row.release)}`
          : `Differs from ${row.release.name}`;

const chip = (/** @type {Row} */ row) => `<span class="lab-status" data-status="${row.status}" title="${esc(about(row))}">${LABEL[row.status]}</span>`;

/** the status of each screen above its name: `<figcaption>` then the link to the screen, whatever the minifier's quoting */
export function markCanvas(/** @type {string} */ html, /** @type {string} */ page, /** @type {Map<string, Row>} */ rows) {
  return html.replace(/(<figcaption\b[^>]*>)(\s*<a\b[^>]*?\shref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))/gi, (m, open, link, a, b, c) => {
    const row = rows.get(posix.normalize(posix.join(posix.dirname(page), String(a ?? b ?? c).split(/[?#]/)[0])));
    return row ? open + chip(row) + link : m;
  });
}

// ---------------------------------------------------------------------------------------------------------- the page

/** a screen as it was released; one drawn for several devices stands there on each: what is approved is never behind a switch */
const frame = (/** @type {Release} */ release, /** @type {Screen} */ screen, /** @type {string} */ id) => {
  const several = screen.device?.['data-lab-devices']?.split(' ');
  return several
    ? several.map((d) => frameOn(release, screen, `${id}-${d}`, { 'data-lab-device': d }, `, ${d.replace('-', ', ')}`)).join('')
    : frameOn(release, screen, id, screen.device ?? {});
};
const frameOn = (
  /** @type {Release} */ release,
  /** @type {Screen} */ screen,
  /** @type {string} */ id,
  /** @type {Record<string, string>} */ says,
  on = '',
) => {
  const url = esc(`../releases/${release.id}/${encodeURI(screen.path)}`);
  const device = Object.entries(says).map(([name, value]) => ` ${name}="${esc(value)}"`);
  return `<figure class="lab-screen"${device.join('')}><figcaption id="${id}"><a href="${url}">${esc(release.name)}${on}</a></figcaption><div class="phone-frame"><iframe src="${url}" title="${esc(`${screen.title}, ${release.name}${on}`)}" class="phone-screen" loading="lazy"></iframe></div></figure>`;
};

/**
 * The inside of the Review page.
 * @param {ReturnType<typeof survey>} lab
 * @param {Set<string>} open the releases whose frozen copy is in the build
 */
export function reviewPage({ releases, screens }, open) {
  let n = 0;
  const link = (/** @type {Release} */ r, /** @type {string} */ path, /** @type {string} */ text) =>
    open.has(r.id) ? `<a href="${esc(`../releases/${r.id}/${encodeURI(path)}`)}">${esc(text)}</a>` : esc(text);
  const damaged = releases.filter((r) => r.damage);
  // a record that cannot be read may hide what was approved: nothing is offered for an answer until it is back
  const trusted = !damaged.some((r) => r.damage?.level === 'record');
  const alert = damaged.length
    ? `<div class="lab-review-alert" role="alert"><p><strong>${damaged.length === 1 ? 'A release record is damaged' : 'Release records are damaged'}.</strong> ${
        trusted ? 'Its screens show no status until it is restored' : 'No status can be trusted, and no release can be answered, until it is restored'
      }: ask your designer to restore it from git.</p><ul>${damaged.map((r) => `<li>${esc(r.name)}: ${esc(r.damage?.why)}</li>`).join('')}</ul></div>`
    : '';

  // waiting: unanswered, intact, and not replaced by a newer release of the same screens
  const waiting = releases.filter((r) => trusted && !r.damage && !answerOf(r) && !newerThan(r, releases));
  const sections = waiting.map((release) => {
    const changes = changesIn(release, releases);
    const by = (/** @type {string} */ state) => changes.filter((c) => c.state === state);
    const bases = [...new Set(changes.map((c) => c.base).filter(Boolean))].map((b) => /** @type {Release} */ (b).name);
    const later = screens.filter((s) => s.release === release && s.why.length).length;
    const elsewhere = changes.flatMap((c) => {
      const newer = newerWith(release, releases, c.screen.path);
      return newer ? [`${c.screen.title} (${newer.name})`] : [];
    });
    const items = changes
      .filter((c) => c.state !== 'same')
      .map((c) => {
        const id = `lab-review-${++n}`;
        const before = c.base && open.has(c.base.id) ? frame(c.base, /** @type {Screen} */ (screenIn(c.base, c.screen.path)), `${id}-a`) : '';
        const why =
          c.state === 'new'
            ? `<p>${c.shown ? 'Not approved in any release before.' : 'New in this release.'}</p>`
            : `<ul>${c.why.map((w) => `<li>${esc(w)}</li>`).join('')}</ul>`;
        return `<article class="lab-review-item"><div class="lab-review-words"><h3>${esc(c.screen.title)}</h3>${/** @type {any} */ (c.screen).group ? `<p class="lab-review-where">${esc(/** @type {any} */ (c.screen).group)}</p>` : ''}${why}<label for="${id}">Note on this screen</label><textarea id="${id}" rows="3" data-screen="${esc(c.screen.title)}"></textarea></div><div class="lab-review-frames">${before}${open.has(release.id) ? frame(release, c.screen, `${id}-b`) : ''}</div></article>`;
      });
    const same = by('same').length
      ? `<p class="lab-review-same">The same as before: ${by('same')
          .map((c) => link(release, c.screen.path, c.screen.title))
          .join(', ')}.</p>`
      : '';
    const id = `lab-review-${++n}`;
    const summary = bases.length
      ? `${count(changes.length, 'screen')}. Compared with ${esc(bases.join(' and '))}: ${tally(changes)}. ${esc(leftOut(changes))}`
      : `${count(changes.length, 'screen')}, none approved before.`;
    return `<section class="lab-review-release" aria-labelledby="${id}"><h2 id="${id}">${esc(release.name)} is waiting for an answer</h2><p>Frozen on ${day(release.date)}. Release code <span class="lab-review-code">${showCode(release.record?.code)}</span>. ${summary}${
      open.has(release.id) ? ` <a href="../releases/${release.id}/index.html">Open the frozen pages</a>` : ''
    }</p>${elsewhere.length ? `<p>In a newer release too, whose answer counts for ${elsewhere.length === 1 ? 'it' : 'them'}: ${esc(elsewhere.join(', '))}.</p>` : ''}${later ? `<p>${count(later, 'screen')} changed after this release was made. ${later === 1 ? 'That change is' : 'Those changes are'} not part of it.</p>` : ''}<form data-lab-answer data-release="${esc(release.name)}" data-code="${showCode(release.record?.code)}">${items.join('')}${same}<div class="lab-review-answer"><fieldset><legend>Your answer</legend><label><input type="radio" name="answer" value="approve" required> Approve</label><label><input type="radio" name="answer" value="change"> Ask for changes</label><p>A screen with a note is left out of an approval.</p></fieldset><label for="${id}-more">Anything else</label><textarea id="${id}-more" rows="3" data-screen=""></textarea><button type="submit" class="lab-review-submit">Copy my answer</button><p data-lab-answer-status role="status"></p><output aria-label="Your answer as a message"></output></div></form></section>`;
  });

  // work since: screens that differ from their newest release — what the next release would show
  const since = screens.filter((s) => s.release && !s.release.damage && s.why.length);
  const work = since.length
    ? `<section aria-labelledby="lab-review-since"><h2 id="lab-review-since">Changed since the last release</h2><p>${count(since.length, 'screen differs', 'screens differ')} from the newest release that holds ${since.length === 1 ? 'it' : 'them'}. ${since.length === 1 ? 'It is' : 'They are'} not in a release yet.</p><ul class="lab-review-list">${since
        .map(
          (s) =>
            `<li><p><a href="../${esc(encodeURI(s.key))}">${esc(s.state.title)}</a> <span>${LABEL[s.status]}, compared with ${link(/** @type {Release} */ (s.release), s.key, /** @type {Release} */ (s.release).name)}</span></p><ul>${s.why.map((w) => `<li>${esc(w)}</li>`).join('')}</ul></li>`,
        )
        .join('')}</ul></section>`
    : '';
  const nothing =
    waiting.length || !releases.length || !trusted
      ? ''
      : `<section><h2>Nothing is waiting for an answer</h2><p>${since.length ? 'The changes below are not in a release yet.' : 'Every screen is as its newest release shows it.'}</p></section>`;

  const rows = releases.map((r) => {
    const newer = newerThan(r, releases);
    const answer = r.damage
      ? `Record damaged: ${r.damage.why}`
      : (said(r) || (newer ? 'No answer' : 'Waiting for an answer')) + (newer ? `. Replaced by ${newer.name}` : '');
    return `<tr><th scope="row">${r.damage ? esc(r.name) : link(r, 'index.html', r.name)}</th><td data-label="Frozen on">${r.date ? day(r.date) : ''}</td><td data-label="Screens">${r.record?.screens.length ?? ''}</td><td data-label="Answer">${esc(answer)}</td><td data-label="Code"><span class="lab-review-code">${r.record ? showCode(r.record.code) : ''}</span></td></tr>`;
  });
  const history = `<section aria-labelledby="lab-review-all"><h2 id="lab-review-all">Releases</h2><table class="lab-review-table"><thead><tr><th scope="col">Release</th><th scope="col">Frozen on</th><th scope="col">Screens</th><th scope="col">Answer</th><th scope="col">Code</th></tr></thead><tbody>${rows.join('')}</tbody></table></section>`;

  // where each page with released screens stands today
  const pages = [...new Set(screens.filter((s) => s.release).map((s) => s.page))];
  const stand = pages.length
    ? `<section aria-labelledby="lab-review-stand"><h2 id="lab-review-stand">Where the screens stand</h2><ul class="lab-review-list">${pages
        .map((page) => {
          const on = screens.filter((s) => s.page === page);
          const counts = /** @type {Status[]} */ (Object.keys(LABEL))
            .map((status) => [on.filter((s) => s.status === status).length, LABEL[status]])
            .filter(([c]) => c);
          return `<li><p><a href="../${esc(encodeURI(page))}">${esc(
            page
              .replace(/\.html$/, '')
              .replace(/\/index$/, '')
              .replace('/round-', ' / '),
          )}</a> <span>${counts.map(([c, label]) => `${c} ${label}`).join(' · ')}</span></p></li>`;
        })
        .join('')}</ul></section>`
    : '';
  return alert + sections.join('') + nothing + work + history + stand;
}

// ---------------------------------------------------------------------------------------------------------- the step

/**
 * Writes the statuses, the frozen copies and the Review page into `dist`. Returns what to print.
 * @param {string} root
 * @param {string} dist
 */
export function review(root, dist) {
  /** @type {string[]} */
  const log = [];
  const lab = survey(root, dist);
  if (!lab.releases.length) return { log };
  for (const r of lab.releases.filter((r) => r.damage))
    log.push(`✗ Release "${r.name}" is damaged: ${r.damage?.why}. Its screens show "Record damaged". Restore releases/${r.id} from git.`);

  const rows = new Map(lab.screens.map((row) => [row.key, row]));
  for (const page of canvasPages(dist)) {
    const html = readFileSync(join(dist, page), 'utf8');
    const marked = markCanvas(html, page, rows);
    if (marked !== html) writeFileSync(join(dist, page), marked);
  }

  const open = new Set();
  for (const release of lab.releases) {
    if (release.damage) continue;
    try {
      unpack(release, join(dist, 'releases', release.id));
      open.add(release.id);
    } catch (e) {
      log.push(`✗ Release "${release.name}" could not be unpacked: ${e instanceof Error ? e.message : e}`);
    }
  }

  const file = join(dist, 'review', 'index.html');
  const html = existsSync(file) ? readFileSync(file, 'utf8') : '';
  const slot = /(<div\b[^>]*\sdata-lab-review\b[^>]*>)[\s\S]*?<\/div>/i;
  if (slot.test(html))
    writeFileSync(
      file,
      html.replace(slot, (m, start) => `${start}${reviewPage(lab, open)}</div>`),
    );

  const tally = /** @type {Status[]} */ (Object.keys(LABEL)).map((s) => [lab.screens.filter((row) => row.status === s).length, LABEL[s]]).filter(([c]) => c);
  log.push(`releases: ${lab.releases.length} · ${tally.map(([c, label]) => `${c} ${label}`).join(' · ') || 'no screens on a canvas'}`);
  return { log };
}
