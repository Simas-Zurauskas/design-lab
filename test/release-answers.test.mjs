// scripts/release.mjs — the answer to a release, and the status each screen gets from it (scripts/release-state.mjs).
// The lab each test makes: test/support/release-lab.mjs.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { main, recordAnswer } from '../scripts/release.mjs';
import { readReleases } from '../scripts/release-state.mjs';
import { survey } from '../scripts/review.mjs';
import { FILES, built, cleanup, commit, lab, next, release, stops, write } from './support/release-lab.mjs';

after(cleanup);

const approve = (/** @type {string} */ root, /** @type {string} */ name) =>
  recordAnswer({
    root,
    answer: 'approved',
    name,
    code: readReleases(root).find((r) => r.name === name)?.record?.code,
    by: 'Ona, product owner',
    how: 'email',
    now: next(),
  });

test('an approval is recorded only with its evidence: the code, who and where', async () => {
  const root = lab();
  const { record } = await release(root, 'Sprint 1');
  const base = { root, name: 'Sprint 1', by: 'Ona, product owner', how: 'email of 2 May' };
  await stops(() => recordAnswer({ ...base, answer: 'approved' }), /An approval quotes the release code/);
  await stops(() => recordAnswer({ ...base, answer: 'approved', code: '0000-0000' }), /is not the code of "Sprint 1"/);
  await stops(() => recordAnswer({ ...base, answer: 'approved', code: record.code, by: '' }), /who gave it and where/);
  await stops(() => recordAnswer({ ...base, answer: 'approved', code: record.code, how: undefined }), /who gave it and where/);
  await stops(() => recordAnswer({ ...base, answer: 'approved', code: record.code, except: 'c' }), /--except c: not a screen of this release/);
  await stops(() => recordAnswer({ ...base, answer: 'refused', except: 'b' }), /--except belongs to an approval/);
  await stops(() => recordAnswer({ ...base, answer: 'refused', name: 'Sprint 9' }), /No release is called "Sprint 9". There is: Sprint 1/);
  assert.ok(!existsSync(join(root, 'releases/sprint-1/answers.json')), 'nothing was recorded');

  const spoken = `${record.code.slice(0, 4).toLowerCase()} ${record.code.slice(4)}`; // as a person types it
  const { entry, notes } = recordAnswer({ ...base, answer: 'approved', code: spoken, except: 'B' });
  assert.deepEqual(entry.except, ['app/screen-b.html']);
  assert.match(notes.join(' '), /No owner is set in .github\/CODEOWNERS/);
  assert.equal(readReleases(root)[0].damage, null);
  assert.deepEqual(built(root).statuses, { a: 'approved', b: 'asked', c: 'draft' });
  recordAnswer({ ...base, answer: 'refused' });
  assert.deepEqual(built(root).statuses, { a: 'asked', b: 'asked', c: 'draft' }, 'the last answer counts');
});

test('each screen shows where it stands, and going back to a replaced look is not Approved', async () => {
  const root = lab();
  const first = FILES['app/screen-a.html'];
  assert.deepEqual(built(root).statuses, {}, 'no release: no status');
  await release(root, 'Sprint 1');
  commit(root);
  assert.deepEqual(built(root).statuses, { a: 'review', b: 'review', c: 'draft' });
  approve(root, 'Sprint 1');
  commit(root);
  assert.deepEqual(built(root).statuses, { a: 'approved', b: 'approved', c: 'draft' });

  write(root, { 'app/screen-a.html': first.replace('Continue', 'Reserve') });
  let now = built(root);
  assert.deepEqual(now.statuses, { a: 'changed', b: 'approved', c: 'draft' });
  assert.equal(readFileSync(join(now.dist, 'releases/sprint-1/app/screen-a.html'), 'utf8').includes('Continue'), true, 'the frozen copy keeps the old words');
  assert.equal(readFileSync(join(now.dist, 'app/screen-a.html'), 'utf8').includes('Reserve'), true);

  commit(root);
  await release(root, 'Sprint 2');
  commit(root);
  now = built(root);
  assert.deepEqual(now.statuses, { a: 'review', b: 'review', c: 'draft' });

  write(root, { 'app/screen-a.html': first });
  assert.deepEqual(built(root).statuses, { a: 'changed', b: 'review', c: 'draft' }, 'the look Sprint 1 approved, after Sprint 2 replaced it');
  approve(root, 'Sprint 2');
  assert.deepEqual(built(root).statuses, { a: 'changed', b: 'approved', c: 'draft' });

  // `yarn release status` reads the same survey
  const { screens } = survey(root, join(root, 'dist'));
  assert.deepEqual(
    screens.filter((s) => s.status === 'changed').map((s) => [s.key, s.release?.name, s.why]),
    [['app/screen-a.html', 'Sprint 2', ['Text “Reserve” is now “Continue”']]],
  );
});

test('an approval typed into the record for another code fails the check, and its screens show no status', async () => {
  const root = lab();
  await release(root, 'Sprint 1');
  approve(root, 'Sprint 1');
  assert.deepEqual(built(root).statuses, { a: 'approved', b: 'approved', c: 'draft' });
  const answers = join(root, 'releases/sprint-1/answers.json');
  writeFileSync(answers, readFileSync(answers, 'utf8').replace(/"code": "\w/, '"code": "Z'));
  /** @type {string[]} */
  const said = [];
  assert.equal(await main(['verify'], root, (line) => said.push(line)), 1);
  assert.match(said.join('\n'), /Release "Sprint 1" is damaged: an approval quotes the code Z/);
  assert.deepEqual(built(root).statuses, { a: 'damaged', b: 'damaged', c: 'draft' });
});
