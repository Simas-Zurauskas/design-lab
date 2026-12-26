// SYSTEM — the `yarn verify` rules on the file an agent just wrote. Claude Code runs this after each edit (.claude/settings.json,
// PostToolUse) with the call as JSON on stdin; exit code 2 hands stderr to the agent, and the edit stays. One file only, so
// it does not see what the edit broke elsewhere, nor a new screen that is on no canvas yet: `yarn verify` does.
// Tests: test/check-hook.test.mjs.
import { existsSync } from 'node:fs';
import { dirname, isAbsolute, join, relative } from 'node:path';
import { text } from 'node:stream/consumers';
import { check, format } from './check.mjs';

const file = JSON.parse(await text(process.stdin)).tool_input?.file_path ?? '';
// the lab the file is in, which is not this one when the agent works in another worktree
let root = dirname(file);
while (!existsSync(join(root, 'src', '_lab')) && root !== dirname(root)) root = dirname(root);
const inside = relative(join(root, 'src'), file);
if (/\.(html|css)$/.test(file) && existsSync(file) && !inside.startsWith('..') && !isAbsolute(inside)) {
  const problems = await check(root, { only: [file] });
  if (problems.length) {
    console.error(`The edit is saved, and breaks design rules (CLAUDE.md, "Rules"):\n${problems.slice(0, 20).map(format).join('\n')}`);
    process.exitCode = 2;
  }
}
