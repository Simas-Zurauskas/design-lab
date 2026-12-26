// scripts/review.mjs — the Review page the build writes: what is waiting, beside what was approved, and why it differs.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { readFileSync, writeFileSync } from 'node:fs';
import { recordAnswer } from '../scripts/release.mjs';
import { readReleases } from '../scripts/release-state.mjs';
import { reviewPage } from '../scripts/review.mjs';
import { FILES, built, cleanup, commit, lab, next, release, write } from './support/release-lab.mjs';

after(cleanup);

test('the page shows the waiting release beside the approved one, and says so when nothing waits', async () => {
  const root = lab();
  assert.match(built(root).page, /No release yet/);
  await release(root, 'Sprint 1');
  commit(root);
  let page = built(root).page;
  assert.match(page, /Sprint 1 is waiting for an answer/);
  assert.match(page, /2 screens, none approved before\./);
  recordAnswer({ root, answer: 'approved', name: 'Sprint 1', code: readReleases(root)[0].record?.code, by: 'Ona', how: 'email', now: next() });
  commit(root);

  write(root, { 'app/screen-a.html': FILES['app/screen-a.html'].replace('Continue', 'Reserve') });
  page = built(root).page;
  assert.match(page, /Nothing is waiting for an answer/);
  assert.match(page, /Changed since the last release.*Text “Continue” is now “Reserve”/);

  commit(root);
  await release(root, 'Sprint 2');
  page = built(root).page;
  assert.match(page, /Sprint 2 is waiting for an answer/);
  assert.match(page, /2 screens\. Compared with Sprint 1: 1 changed, 1 the same\./);
  assert.match(page, /<iframe src="..\/releases\/sprint-1\/app\/screen-a.html"[^>]*>.*<iframe src="..\/releases\/sprint-2\/app\/screen-a.html"/);
  assert.match(page, /The same as before: <a href="..\/releases\/sprint-2\/app\/screen-b.html">B<\/a>\./);
  assert.match(page, /Approved by Ona on 3 January 2026 \(email\)\. Replaced by Sprint 2/);

  const record = join(root, 'releases/sprint-1/release.json');
  writeFileSync(record, readFileSync(record, 'utf8').replace('"Continue"', '"Reserve"'));
  page = built(root).page;
  assert.match(page, /role="alert".*A release record is damaged.*sprint-1: release.json was changed after the release was made/);
  assert.doesNotMatch(page, /is waiting for an answer/, 'nothing can be answered while a record cannot be trusted');
});

test('the Review page lists every screen a changed part is in, and no other, and writes names as text', () => {
  const part = 'components/wf/nav-bar.html';
  const at = (/** @type {string} */ path, /** @type {string} */ look, parts = [part]) =>
    /** @type {any} */ ({
      path,
      title: path === 'app/screen-c.html' ? '<i>C</i> & "co"' : path,
      group: 'Flow',
      fingerprint: { markup: look, styles: 's', scripts: 'none', files: 'none' },
      text: [],
      links: [],
      parts,
      tokens: [],
    });
  const made = (/** @type {string} */ id, /** @type {string} */ date, /** @type {string} */ look, /** @type {any[]} */ answers) =>
    /** @type {any} */ ({
      id,
      dir: '',
      name: id === 'r2' ? 'Round <2>' : id,
      date,
      damage: null,
      answers,
      record: {
        code: 'ABCD1234',
        // a and b include the part; c does not, and its own markup changed; d includes nothing and is as it was
        screens: [at('app/screen-a.html', look), at('app/screen-b.html', look), at('app/screen-c.html', look, []), at('app/screen-d.html', 'same', [])],
        parts: { [part]: look },
        tokens: {},
      },
    });
  const yes = { answer: 'approved', code: 'ABCD-1234', by: 'Ona', how: 'email', date: '2026-01-03', except: [] };
  const page = reviewPage({ releases: [made('r2', '2026-01-04', 'v2', []), made('r1', '2026-01-02', 'v1', [yes])], screens: [] }, new Set(['r1', 'r2']));
  const items = [...page.matchAll(/<article class="lab-review-item">.*?<\/article>/g)].map((m) => m[0]);
  assert.deepEqual(
    items.map((i) => [/<h3>(.*?)<\/h3>/.exec(i)?.[1], i.includes('Shared part changed: nav bar')]),
    [
      ['app/screen-a.html', true],
      ['app/screen-b.html', true],
      ['&lt;i&gt;C&lt;/i&gt; &amp; &quot;co&quot;', false],
    ],
  );
  assert.match(page, /The same as before: <a[^>]*>app\/screen-d.html<\/a>\./);
  assert.match(page, /<h2 id="[^"]*">Round &lt;2&gt; is waiting for an answer<\/h2>/);
  assert.match(page, /data-release="Round &lt;2&gt;" data-code="ABCD-1234"/);
  assert.doesNotMatch(page, /<i>C<\/i>|Round <2>/);
});

test('a small newer release does not take a bigger one off the page; one that holds all its screens does', async () => {
  const root = lab();
  await release(root, 'Big');
  commit(root);
  await release(root, 'Small', 'app/screen-b.html');
  let { page } = built(root);
  assert.match(page, /Small is waiting for an answer/);
  assert.match(page, /Big is waiting for an answer.*In a newer release too, whose answer counts for it: B \(Small\)\./);
  commit(root);
  await release(root, 'All of it', 'app/index.html');
  ({ page } = built(root));
  assert.doesNotMatch(page, /(?:Big|Small) is waiting/);
  assert.match(page, /No answer\. Replaced by All of it/);
});

test('a screen that was approved and is not in the new release is named', async () => {
  const root = lab();
  const { record } = await release(root, 'One');
  recordAnswer({ root, answer: 'approved', name: 'One', code: record.code, by: 'Ona', how: 'email', now: next() });
  commit(root);
  await release(root, 'Two', 'app/screen-a.html');
  assert.match(built(root).page, /Compared with One: 1 the same\. Not in this release any more: B\./);
});
