// scripts/lib/launch.mjs — the texts of a store listing against their limits, and what a mail says in the inbox.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parser } from 'posthtml-parser';
import { mailOf, storeTexts } from '../scripts/lib/launch.mjs';

const listing = (/** @type {string} */ inside, store = 'App Store') => storeTexts(parser(`<dl data-lab-store="${store}">${inside}</dl>`));
const text = (/** @type {string} */ key, /** @type {string} */ html) => `<div data-lab-text="${key}">${html}</div>`;

test('a text is counted as it is pasted: one space for any, a paragraph break for two, an entity and an emoji as one', () => {
  const { stores, problems } = listing(text('name', ' Tea\n  &amp; toast 🍵 ') + text('description', '<p>One</p>\n<p>Two</p>') + text('keywords', 'tė,é'));
  assert.deepEqual(problems, []);
  assert.deepEqual(
    stores[0].texts.map((t) => [t.key, t.used, t.limit]),
    [
      ['name', 13, 30],
      ['subtitle', 0, 30],
      ['promo', 0, 170],
      ['description', 8, 4000],
      ['keywords', 6, 100],
    ],
  );
});

test('a text at its limit passes, one over says by how much; keywords are counted in bytes', () => {
  assert.deepEqual(listing(text('subtitle', 'x'.repeat(30)) + text('keywords', 'ė'.repeat(50))).problems, []);
  assert.deepEqual(listing(text('subtitle', 'x'.repeat(32)) + text('keywords', 'ė'.repeat(51))).problems, [
    'data-lab-text="subtitle": 32 characters, App Store takes 30: 2 too many',
    'data-lab-text="keywords": 102 bytes, App Store takes 100: 2 too many',
  ]);
  assert.deepEqual(listing(text('short', 'x'.repeat(81)), 'Google Play').problems, ['data-lab-text="short": 81 characters, Google Play takes 80: 1 too many']);
});

test('a store or a text nobody asks for is named, with what there is', () => {
  assert.match(listing('', 'Play Store').problems[0], /"Play Store" is no store: there is App Store, Google Play/);
  assert.match(listing(text('short', 'x')).problems[0], /"short" is not asked for by App Store: there is name, subtitle/);
});

test('a mail says who it is from; a screen without the window is no mail', () => {
  const window = (/** @type {string} */ locals) => `<include src="_lab/kit/mail.html">${locals}</include>`;
  assert.deepEqual(mailOf(`<!-- ${window('{"sender": "Old"}')} -->${window('{"sender": "Tern",\n"subject": "Hello"}')}`), { sender: 'Tern', subject: 'Hello' });
  assert.deepEqual(mailOf(window('{"sender": }')), {});
  assert.equal(mailOf('<main></main>'), null);
});
