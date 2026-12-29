// The one place that starts a browser: `yarn smoke` and every other command that looks at a page. Nothing in
// `yarn build` uses it. playwright-core brings no browser of its own; INSTALL is the one-time command per machine.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import playwright from 'playwright-core';
import { decode } from './refs.mjs';
import { TYPES } from './types.mjs';

/** @typedef {import('playwright-core').Browser} Browser */
/** @typedef {'chromium' | 'webkit' | 'firefox'} Engine */

export const INSTALL = 'npx playwright-core install --only-shell chromium';

/** no browser on this machine: its message says what to run */
export class NoBrowser extends Error {}

/**
 * Starts a browser, runs `use`, and closes it whatever happens — also on Ctrl+C.
 * @template T
 * @param {(browser: Browser) => Promise<T>} use
 * @param {Engine} [engine]
 */
export async function withBrowser(use, engine = 'chromium') {
  let browser;
  try {
    browser = await playwright[engine].launch();
  } catch (e) {
    if (!/Executable doesn't exist/.test(String(e))) throw e;
    const install = engine === 'chromium' ? INSTALL : `npx playwright-core install ${engine}`;
    throw new NoBrowser(`No browser installed for this command. Run once on this machine:\n  ${install}`, { cause: e });
  }
  try {
    return await use(browser);
  } finally {
    await browser.close();
  }
}

/**
 * Serves a folder on a free local port the way the hosted lab is served: /a/page.html redirects to /a/page, and
 * /a/index.html to /a/. Scripts and styles named after their content are cached for good, as `_headers` says.
 * @param {string} dir
 * @returns {Promise<{ url: string, close: () => void }>}
 */
export async function serve(dir) {
  const isFile = (/** @type {string} */ p) =>
    stat(p).then(
      (s) => s.isFile(),
      () => false,
    );
  const server = createServer(async (req, res) => {
    const { pathname, search } = new URL(req.url ?? '/', 'http://localhost');
    const short = pathname.replace(/(?:(^|\/)index)?\.html$/, '$1');
    if (short !== pathname) return void res.writeHead(307, { location: short + search }).end();
    const path = join(dir, normalize(decode(pathname)));
    for (const file of [path, `${path}.html`, join(path, 'index.html')]) {
      if (!(await isFile(file))) continue;
      const cached = /\.[\da-f]{8}\.(js|css)$/.test(file) && { 'cache-control': 'public, max-age=31536000, immutable' };
      return void res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', ...cached }).end(await readFile(file));
    }
    res.writeHead(404).end('not found');
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', () => done(undefined)));
  const address = /** @type {import('node:net').AddressInfo} */ (server.address());
  return {
    url: `http://127.0.0.1:${address.port}`,
    close: () => {
      server.closeAllConnections();
      server.close();
    },
  };
}
