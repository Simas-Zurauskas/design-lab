// A lab of a few files in the system's temp folder, for tests of commands that read one: the least every lab has, plus
// the files a test gives. Removed when the test ends.
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

export const LAB_LINE = '<include src="_lab/screen/chrome.html"></include>';

const BASE = {
  'package.json': '{ "source": ["src/*/index.html", "src/*/round-*.html", "src/*/screen-*.html"] }',
  'src/_lab/screen/chrome.html': '<script src="../_lab/core/lab.js"></script>',
  'src/theme.css': '@theme static {\n  --color-primary: #3b5bdb;\n  --color-line: #e3e3e7;\n  --color-ink: #1a1a1c;\n  --radius-card: 0.75rem;\n}\n',
  'src/styles.css': '@import "tailwindcss" source(none);\n@import "./theme.css";\n.wf-btn { color: var(--color-ink); }\n',
};

/** @param {import('node:test').TestContext} t @param {Record<string, string>} files path from the lab's root → text */
export function smallLab(t, files) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'lab-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const [path, content] of Object.entries({ ...BASE, ...files })) {
    mkdirSync(join(root, dirname(path)), { recursive: true });
    writeFileSync(join(root, path), content);
  }
  return root;
}
