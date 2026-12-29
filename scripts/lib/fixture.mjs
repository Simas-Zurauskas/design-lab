// A small lab to test the workbench on, whatever the project's own designs are: this lab's src/_lab, wireframe kit and
// styles with the blank theme, plus the pages in test/lab/ as the section `fixture`. Built with the real `yarn build` into .dev/<name>/dist,
// with two releases made by the real `yarn release`.
import { execFile } from 'node:child_process';
import { appendFileSync, cpSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { STANDARD } from './pieces.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

/**
 * This lab without its designs, in `lab` (emptied first): the scripts, src/_lab, the wireframe kit, the styles and the
 * blank theme. Each standard section gets a page with the sidebar and nothing else, so every link resolves.
 * @param {string} lab
 * @param {string[]} source the pages to build, as package.json → source
 */
export function emptyLab(lab, source) {
  rmSync(lab, { recursive: true, force: true });
  mkdirSync(join(lab, 'src'), { recursive: true });
  for (const f of ['scripts', '_headers']) cpSync(join(root, f), join(lab, f), { recursive: true });
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  writeFileSync(join(lab, 'package.json'), JSON.stringify({ ...pkg, source }));
  symlinkSync(join(root, 'node_modules'), join(lab, 'node_modules'), 'junction');

  for (const f of ['_lab', 'components/wf', 'components/status-bar.html', 'index.html']) cpSync(join(root, 'src', f), join(lab, 'src', f), { recursive: true });
  writeFileSync(join(lab, 'src/theme.css'), readFileSync(join(root, 'src/_lab/blank/theme.css'), 'utf8').replaceAll('PROJECT_NAME', 'Fixture'));
  const styles = readFileSync(join(root, 'src/styles.css'), 'utf8');
  writeFileSync(join(lab, 'src/styles.css'), styles.replace(/^@import "\.\/(?!theme\.css|_lab\/).*\n/gm, '')); // not what the project's parts add
  for (const { side: section } of STANDARD) {
    mkdirSync(join(lab, 'src', section), { recursive: true });
    writeFileSync(
      join(lab, 'src', section, 'index.html'),
      `<!doctype html><html lang="en"><head><title>${section}</title><link rel="stylesheet" href="../styles.css"></head>` +
        `<body data-section="${section}" class="lab-page"><div class="lab-shell"><include src="_lab/shell/sidebar.html"></include><main></main></div></body></html>`,
    );
  }
  cpSync(join(root, 'src', 'review'), join(lab, 'src', 'review'), { recursive: true }); // the build fills this page
}

/**
 * Builds it from scratch and returns the folder: `src/` as written, `dist/` as built. It is a git repository of its
 * own with two releases, made by the real commands: "Round 1" (every screen; approved except Last) and, after the
 * button of Next was renamed from Continue to Reserve, "Round 2" (the group One; waiting for an answer).
 * @param {string} name its folder in .dev/. Two that run at once need two names
 * @param {string} fontHost the address of another host: Last loads `<fontHost>/font.css` from it
 */
export async function buildFixture(name, fontHost) {
  const lab = join(root, '.dev', name);
  emptyLab(lab, ['src/index.html', 'src/{fixture,brand,emails,store,website}/*.html']);
  cpSync(join(root, 'test', 'lab'), join(lab, 'src', 'fixture'), { recursive: true });
  // a canvas of 100 screens, in a row of ten groups: the test lab's canvas with other content
  const small = readFileSync(join(lab, 'src', 'fixture', 'index.html'), 'utf8');
  const group = (/** @type {number} */ g) =>
    `<section class="lab-group"><h2 class="lab-group-title">Group ${g + 1}</h2><div class="lab-row">${Array.from({ length: 10 }, (_, i) => figure(g * 10 + i + 1)).join('')}</div></section>`;
  const figure = (/** @type {number} */ n) =>
    `<figure class="lab-screen" id="frame-n${n}"><figcaption><a href="screen-last.html">Screen ${n}</a><button data-reset class="lab-btn">↺</button></figcaption>` +
    `<div class="phone-frame"><iframe src="screen-last.html" title="Screen ${n}" class="phone-screen" loading="lazy"></iframe></div></figure>`;
  const world = `<div data-canvas-world class="lab-canvas-world"><div class="lab-row">${Array.from({ length: 10 }, (_, g) => group(g)).join('')}</div></div>`;
  writeFileSync(
    join(lab, 'src', 'fixture', 'round-many.html'),
    small.replace(/<div data-canvas-world[\s\S]*?(?=\s*<include src="_lab\/canvas)/, () => world).replace('Fixture canvas', 'Many'),
  );
  // a sheet of 11 sections, named by a sheet title or by the first heading of their board
  const sheet = readFileSync(join(lab, 'src', 'fixture', 'round-sheet.html'), 'utf8');
  const section = (/** @type {number} */ n) =>
    `<section class="lab-sheet-section" id="s${n}">${n % 2 ? `<h2 class="lab-sheet-title">Part ${n}</h2>` : ''}<div class="lab-sheet-fit"><div class="lab-board h-[700px] w-[900px] bg-white">${n % 2 ? '' : `<h2>Part ${n}</h2>`}</div></div></section>`;
  const body = `<div class="lab-sheet-body">${Array.from({ length: 11 }, (_, i) => section(i + 1)).join('')}</div>`;
  writeFileSync(
    join(lab, 'src', 'fixture', 'round-long.html'),
    sheet.replace(/<div class="lab-sheet-body"[\s\S]*?(?=\s*<include src="_lab\/sheet)/, () => body).replace('Fixture sheet', 'Long'),
  );
  // the blank theme has one mode; the test lab has more
  appendFileSync(join(lab, 'src', 'theme.css'), readFileSync(join(root, 'test', 'lab', 'modes.css'), 'utf8'));
  const run = (/** @type {string} */ command, /** @type {string[]} */ ...args) =>
    promisify(execFile)(command, args, { cwd: lab }).catch((e) => {
      throw new Error(`the test lab: ${args.join(' ')} failed:\n${e.stdout}${e.stderr}`);
    });
  const node = (/** @type {string[]} */ ...args) => run(process.execPath, ...args);
  const edit = (/** @type {string} */ file, /** @type {string} */ from, /** @type {string} */ to) => {
    const text = readFileSync(join(lab, 'src', 'fixture', file), 'utf8');
    if (!text.includes(from)) throw new Error(`the test lab: ${file} has no ${from}`);
    writeFileSync(join(lab, 'src', 'fixture', file), text.replace(from, to));
  };
  const commit = async () => {
    await run('git', 'add', '-A');
    await run('git', '-c', 'user.name=Smoke', '-c', 'user.email=smoke@example.com', '-c', 'commit.gpgsign=false', 'commit', '-q', '-m', 'the test lab');
  };
  const release = join('scripts', 'release.mjs');

  // the pages for launch, as `yarn new` makes them, with two mails and a picture of a live screen
  for (const args of ['brand', 'emails', 'store', 'website', 'screen emails hello Hello', 'screen emails bye Bye'])
    await node(join('scripts', 'new.mjs'), ...args.split(' '));
  const listing = join(lab, 'src', 'store', 'index.html');
  const picture =
    '<figure data-lab-picture="iphone" id="first" class="bg-primary"><iframe src="../fixture/screen-moving.html" title="Moving" class="h-full w-full" loading="lazy"></iframe></figure>';
  writeFileSync(
    listing,
    readFileSync(listing, 'utf8').replace('<div class="kt-shots">', (row) => row + picture),
  );

  edit('screen-last.html', '</head>', `<link rel="stylesheet" href="${fontHost}/font.css"></head>`);
  writeFileSync(join(lab, '.gitignore'), 'node_modules\ndist\n.dev\n');
  await run('git', 'init', '-q', '-b', 'main');
  for (const [key, value] of [
    ['user.name', 'Smoke'],
    ['user.email', 'smoke@example.com'],
    ['tag.gpgsign', 'false'],
  ])
    await run('git', 'config', key, value);
  await commit();
  await node(release, 'Round 1', '--scope', 'fixture/index.html');
  const { code } = JSON.parse(readFileSync(join(lab, 'releases', 'round-1', 'release.json'), 'utf8'));
  await node(release, 'approve', 'Round 1', '--code', code, '--by', 'The smoke test', '--how', 'scripts/lib/fixture.mjs', '--except', 'Last');
  edit('screen-next.html', '>Continue<', '>Reserve<');
  await commit();
  await node(release, 'Round 2', '--scope', 'fixture/index.html#One');
  await node(join('scripts', 'build.mjs'));
  return lab;
}
