// the lab's own text against the lab's own backgrounds, read from core/tokens.css: 4.5:1 in light and in dark
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const css = readFileSync(new URL('../src/_lab/core/tokens.css', import.meta.url), 'utf8');
const block = (/** @type {string} */ selector) => {
  const at = css.indexOf(`${selector} {`);
  return Object.fromEntries([...css.slice(at, css.indexOf('}', at)).matchAll(/--lab-([\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2]]));
};
const light = block(':root');
const themes = { light, dark: { ...light, ...block(':root[data-lab-theme="dark"]') } };

/** #rrggbb, or rgb(r g b / a) laid over `under` → [r, g, b] @param {string} value @param {number[]} [under] */
function rgb(value, under = []) {
  if (value.startsWith('#')) return [1, 3, 5].map((i) => parseInt(value.slice(i, i + 2), 16));
  const [r, g, b, a] = (value.match(/[\d.]+/g) ?? []).map(Number);
  return [r, g, b].map((c, i) => c * a + under[i] * (1 - a));
}
const luminance = (/** @type {number[]} */ c) => {
  const [r, g, b] = c.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (/** @type {number[]} */ a, /** @type {number[]} */ b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

for (const [name, t] of Object.entries(themes))
  test(`lab text reads on every lab background (${name})`, () => {
    const page = rgb(t.bg);
    const fields = { bg: page, surface: rgb(t.surface), hover: rgb(t.hover), group: rgb(t.group, page) };
    const pairs = ['text', 'muted', 'faint'].flatMap((ink) =>
      Object.entries(fields).map(([on, field]) => ({ pair: `${ink} on ${on}`, ratio: contrast(rgb(t[ink]), field) })),
    );
    for (const on of ['strong', 'chip']) pairs.push({ pair: `on-${on} on ${on}`, ratio: contrast(rgb(t[`on-${on}`]), rgb(t[on])) });
    pairs.push({ pair: 'done on surface', ratio: contrast(rgb(t.done), fields.surface) }); // the tick of a state in a note
    assert.deepEqual(
      pairs.filter((p) => !(p.ratio >= 4.5)),
      [],
    );
  });
