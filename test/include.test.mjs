// scripts/lib/include.mjs — <include> with its locals, as the build, `yarn dev` and `yarn links` read it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { render } from 'posthtml-render';
import { includer } from '../scripts/lib/include.mjs';
import { smallLab } from './support/small-lab.mjs';

/** @param {import('node:test').TestContext} t @param {Record<string, string>} files */
const lab = (t, files) => {
  const src = join(smallLab(t, Object.fromEntries(Object.entries(files).map(([name, text]) => [`src/components/${name}.html`, text]))), 'src');
  const parts = includer(src);
  const say = (/** @type {string} */ html) => render(parts.expand(html).nodes);
  return { src, parts, say };
};
const put = (/** @type {string} */ name, body = '{}') => `<include src="components/${name}.html">${body}</include>`;

test('locals, conditions, loops and parts in parts', (t) => {
  const { say, parts, src } = lab(t, {
    row: `<li><if condition="this.href"><a href="{{ this.href || '' }}">{{ this.title || '' }}</a></if><else>{{ this.title || 'None' }}</else></li>`,
    list: `<ul><each loop="r in (this.rows || [])">${put('row', '{"title": "{{ r.title }}", "href": "{{ r.href || \'\' }}"}')}</each></ul>`,
  });
  assert.equal(
    say(`<main>${put('list', '{"rows": [{"title": "A"},\n {"title": "C", "href": "#"}]}')}</main>`),
    '<main><ul><li>A</li><li><a href="#">C</a></li></ul></main>',
  );
  assert.equal(say(put('row')), '<li>None</li>');
  assert.deepEqual([...parts.expand(put('list')).files], [join(src, 'components/list.html')]);
});

test('a part without a body has no locals, its fallbacks hold; every copy is one of its own', (t) => {
  const { say, parts } = lab(t, {
    raw: "<p>{{ this.x || 'none' }}</p>",
    shown: '<!-- {{ this.x }} --><script>a = "{{ b }}"</script>',
    plain: '<p class="a">1</p>',
  });
  assert.equal(say(put('raw', '')), '<p>none</p>');
  assert.equal(say(put('shown', '')), '<!-- {{ this.x }} --><script>a = "{{ b }}"</script>');
  for (let i = 0; i < 4; i++) {
    const { nodes } = parts.expand(put('plain'));
    assert.equal(nodes[0].attrs.class, 'a');
    nodes[0].attrs.class = 'changed';
    nodes[0].content.push('2');
  }
});

test('a changed part is read again once it is forgotten', (t) => {
  const { say, parts, src } = lab(t, { a: '<p>1</p>' });
  say(put('a') + put('a'));
  writeFileSync(join(src, 'components/a.html'), '<p>2</p>');
  parts.forget();
  assert.equal(say(put('a')), '<p>2</p>');
});

test('what is wrong is said with the part’s name', (t) => {
  const { say } = lab(t, { loop: put('loop'), throws: '<p>{{ this.a.b }}</p>' });
  assert.throws(() => say(put('gone')), /<include src="components\/gone\.html">: no such file/);
  assert.throws(() => say(put('loop')), /components\/loop\.html includes itself/);
  assert.throws(() => say(put('throws', '{"a": }')), /<include src="components\/throws\.html">: what is in it is not JSON/);
  assert.throws(() => say(put('throws')), /components\/throws\.html: /);
  assert.throws(() => say('<include></include>'), /without a src/);
});
