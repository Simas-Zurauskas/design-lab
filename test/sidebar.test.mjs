// src/_lab/shell/sidebar.html — the only way to a section: a folder without a link is a section nobody finds.
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { parser } from 'posthtml-parser';
import { elements } from '../scripts/links.mjs';

const src = fileURLToPath(new URL('../src', import.meta.url));

test('every section has one sidebar link, and every link opens its section', () => {
  const nav = [...elements(parser(readFileSync(join(src, '_lab', 'shell', 'sidebar.html'), 'utf8')))].filter(({ node }) => node.attrs?.['data-side']);
  const links = nav.map(({ node }) => `${node.attrs['data-side']} → ${node.attrs.href}`);
  const sections = readdirSync(src).filter((name) => !name.startsWith('_') && existsSync(join(src, name, 'index.html')));
  assert.deepEqual(links.sort(), sections.map((name) => `${name} → ../${name}/index.html`).sort());
});
