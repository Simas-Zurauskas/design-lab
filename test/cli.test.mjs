// scripts/lib/cli.mjs — every command tells what it does, and refuses what it does not know, before it touches a file.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
/** what `yarn <name>` runs, for each command that is a script of this lab */
const COMMANDS = Object.values(JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).scripts).flatMap(
  (/** @type {any} */ run) => run.match(/^node (scripts\/[\w-]+\.mjs)$/)?.[1] ?? [],
);

test('every command answers --help with its usage and refuses an unknown option; neither makes a file', async (t) => {
  const empty = mkdtempSync(join(tmpdir(), 'lab-cli-'));
  t.after(() => rmSync(empty, { recursive: true, force: true }));
  const run = (/** @type {string} */ script, /** @type {string[]} */ ...args) =>
    new Promise((done) =>
      execFile(process.execPath, [join(root, script), ...args], { cwd: empty }, (e, stdout, stderr) => done({ code: e?.code ?? 0, stdout, stderr })),
    );
  assert.ok(COMMANDS.length >= 10);
  await Promise.all(
    COMMANDS.map(async (script) => {
      const help = await run(script, '--help');
      assert.equal(help.code, 0, script);
      assert.match(help.stdout, /yarn [a-z]/, script);
      const wrong = await run(script, '--nope');
      assert.notEqual(wrong.code, 0, script);
      assert.match(wrong.stderr, /--nope/, script);
    }),
  );
  assert.deepEqual(readdirSync(empty), []);
});

test('yarn dev refuses a port that is none, in a line', async () => {
  for (const port of ['abc', '99999', '1e3']) {
    const said = await new Promise((done) =>
      execFile(process.execPath, [join(root, 'scripts/dev.mjs'), '--port', port], (e, _, stderr) => done([e?.code, stderr])),
    );
    assert.deepEqual(said, [2, `✗ --port ${port}: a number up to 65535\n`]);
  }
});

test('yarn shot --diff refuses --device, which it would not follow', async () => {
  const said = await new Promise((done) =>
    execFile(process.execPath, [join(root, 'scripts/shot.mjs'), '--diff', '--device', 'desktop'], (e, _, stderr) => done([e?.code, stderr])),
  );
  assert.deepEqual(said, [2, '✗ --device does not go with --diff: a screen drawn for several devices is compared on each\n']);
});
