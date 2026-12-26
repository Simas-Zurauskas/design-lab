// scripts/lib/screens.mjs — a page's figures take the device their screens name.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join, relative } from 'node:path';
import { parser } from 'posthtml-parser';
import { render } from 'posthtml-render';
import { figureDevices, holdScripts } from '../scripts/lib/screens.mjs';
import { smallLab } from './support/small-lab.mjs';

const figure = (/** @type {string} */ src, attrs = '') => `<figure class="lab-screen"${attrs}><iframe src="${src}"></iframe></figure>`;
/** a section page of `figures` with their devices: each figure's tag, and the files it depends on */
function build(/** @type {import('node:test').TestContext} */ t, /** @type {string} */ figures) {
  const root = smallLab(t, {
    'src/hifi/screen-web.html': '<!doctype html>\n<!-- <html data-lab-device="tablet"> -->\n<html lang="en" data-lab-device="desktop">',
    'src/hifi/screen-share.html': `<html data-lab-device='free' style="color: red; --lab-device-w: 1200px; --lab-device-h: 630px">`,
    'src/hifi/screen-app.html': '<html lang="en">',
    'src/other/screen-web.html': '<html data-lab-device="phone-large">',
  });
  const page = parser(`<body data-section="hifi">${figures}</body>`);
  const read = figureDevices(page, join(root, 'src'));
  return { figures: render(page).match(/<figure[^>]*>/g), files: [...read.keys()].map((file) => relative(join(root, 'src'), file)) };
}

test('a figure takes the device of its screen, with the size of a free one; a phone needs none', (t) => {
  const built = build(t, figure('screen-web.html') + figure('screen-share.html') + figure('screen-app.html') + figure('../other/screen-web.html#open'));
  assert.deepEqual(built.figures, [
    '<figure class="lab-screen" data-lab-device="desktop">',
    '<figure class="lab-screen" data-lab-device="free" style="--lab-device-w: 1200px; --lab-device-h: 630px">',
    '<figure class="lab-screen">',
    '<figure class="lab-screen" data-lab-device="phone-large">',
  ]);
  // in dev the page is built again when one of its screens changes, also one that names no device yet
  assert.deepEqual(
    built.files,
    ['hifi/screen-web.html', 'hifi/screen-share.html', 'hifi/screen-app.html', 'other/screen-web.html'].map((f) => join(f)),
  );
});

test('a device named on the figure or around it stays', (t) => {
  const { figures } = build(t, `${figure('screen-web.html', ' data-lab-device="phone"')}<div data-lab-device="tablet">${figure('screen-web.html')}</div>`);
  assert.deepEqual(figures, ['<figure class="lab-screen" data-lab-device="phone">', '<figure class="lab-screen">']);
});

test('a design’s own script waits in a template for the lab’s, which then come first; a page without one stays as it is', () => {
  const page = (/** @type {string} */ body) =>
    `<html><head><title>A</title></head><body data-page="a">${body}<script src="../_lab/core/lab.js"></script><div data-lab-bar></div></body></html>`;
  const built = (/** @type {string} */ html) => {
    const tree = parser(html);
    holdScripts(tree);
    return render(tree);
  };
  const run = '<script>Lab.run(document.currentScript)</script>';
  assert.equal(
    built(page('<p>1</p><div><script data-lab-script src="a.js"></script></div><script data-lab-script>b()</script>')),
    '<html><head><script src="../_lab/core/lab.js"></script><script src="../_lab/screen/script.js"></script><title>A</title></head><body data-page="a">' +
      `<p>1</p><div><template><script data-lab-script="" src="a.js"></script></template>${run}</div>` +
      `<template><script data-lab-script="">b()</script></template>${run}<div data-lab-bar=""></div></body></html>`,
  );
  const plain = page('<p>1</p><script>c()</script>');
  assert.match(built(plain), /^<html><head><title>/);
  // a section page has no viewer: its script runs once anyway
  const canvas = page('<script data-lab-script>d()</script>').replace('<div data-lab-bar></div>', '');
  assert.doesNotMatch(built(canvas), /<template>/);
});
