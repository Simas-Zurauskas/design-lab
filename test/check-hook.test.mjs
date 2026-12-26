// scripts/check-hook.mjs — what Claude Code gets back after an agent's edit.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { LAB_LINE, smallLab } from './support/small-lab.mjs';

const hook = fileURLToPath(new URL('../scripts/check-hook.mjs', import.meta.url));
/** one file of a small lab, and the hook run on it the way Claude Code runs it */
const edit = (t, path, content) => {
  const lab = smallLab(t, { [path]: content });
  const input = JSON.stringify({ hook_event_name: 'PostToolUse', tool_name: 'Write', cwd: lab, tool_input: { file_path: join(lab, path), content } });
  const { status, stderr } = spawnSync(process.execPath, [hook], { input, encoding: 'utf8' });
  return { status, stderr };
};

test('a broken rule goes back to the agent with file and line, from HTML and from CSS', (t) => {
  const html = edit(t, 'src/hifi/screen-x.html', '<title>X</title>\n<p class="text-red-500">x</p>' + LAB_LINE);
  assert.equal(html.status, 2);
  assert.match(html.stderr, /^src\/hifi\/screen-x\.html:2 {2}token {2}text-red-500/m);
  const css = edit(t, 'src/hifi/x.css', '.x {\n  color: #f00;\n}');
  assert.equal(css.status, 2);
  assert.match(css.stderr, /^src\/hifi\/x\.css:2 {2}token {2}color: #f00/m);
});

test('a clean new screen passes though it is on no canvas yet; files that are not designs are not checked', (t) => {
  const clean = { status: 0, stderr: '' };
  assert.deepEqual(edit(t, 'src/hifi/screen-x.html', '<title>X</title>' + LAB_LINE), clean);
  assert.deepEqual(edit(t, 'src/_lab/x.css', '.x { color: #f00 }'), clean);
  assert.deepEqual(edit(t, 'notes.html', '<script></script>'), clean);
});
