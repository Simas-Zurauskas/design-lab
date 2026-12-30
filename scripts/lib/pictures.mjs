// Small pictures of screens, for a canvas zoomed out until its screens can't be read (src/_lab/frame/rest.js): there a
// hundred live pages cost a gigabyte. `yarn dev` makes one when a canvas asks for it, half the device's size, and keeps it in
// .dev/pictures/, the last one of each, under a name that changes with the screen. Needs the browser of `yarn shot`; without one there are none.
import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import playwright from 'playwright-core';
import { INSTALL } from './browser.mjs';
import { atRest, NO_BARS, still } from '../shot.mjs';

/** @typedef {{ of: string, version: string, url: string, width: number, height: number, device: string, mode: string }} Wanted */

const AT_ONCE = 3;
const IDLE = 15000; // ms after the last picture the browser is closed
const KEPT = 14 * 24 * 3600 * 1000; // ms a picture nobody asked for stays on the disk

/** @param {string} dir where they are kept @param {(line: string) => void} log */
export function pictures(dir, log) {
  mkdirSync(dir, { recursive: true });
  for (const file of readdirSync(dir)) if (Date.now() - statSync(join(dir, file)).mtimeMs > KEPT) rmSync(join(dir, file));

  /** @type {Promise<import('playwright-core').Browser> | null} */
  let browser = null;
  let none = false;
  /** @type {NodeJS.Timeout | undefined} */
  let idle;
  const stop = () => {
    clearTimeout(idle);
    browser?.then((b) => b.close()).catch(() => {});
    browser = null;
  };

  /** the pictures there are of this screen, on this device, in this mode */
  const taken = (/** @type {string} */ of) => readdirSync(dir).filter((f) => f.startsWith(`${of}-`) && f.endsWith('.png'));

  const take = async (/** @type {Wanted} */ { of, version, url, width, height, device, mode }) => {
    clearTimeout(idle);
    const context = await (await (browser ??= playwright.chromium.launch())).newContext({ viewport: { width, height }, deviceScaleFactor: 0.5 });
    try {
      const tab = await context.newPage();
      tab.setDefaultTimeout(10000);
      await tab.goto(url);
      await tab.evaluate(
        ([device, mode]) => {
          const { dataset } = globalThis.document.documentElement;
          if (device) dataset.labDevice = device;
          if (mode) dataset.theme = mode;
        },
        [device, mode],
      );
      await tab.addStyleTag({ content: NO_BARS });
      await still(tab);
      await tab.evaluate(atRest);
      const png = await tab.screenshot({ animations: 'disabled' });
      const file = `${of}-${version}.png`;
      writeFileSync(join(dir, `${file}.part`), png);
      renameSync(join(dir, `${file}.part`), join(dir, file));
      for (const old of taken(of)) if (old !== file) rmSync(join(dir, old), { force: true });
      return png;
    } finally {
      await context.close();
    }
  };

  /** @type {(() => void)[]} */
  const line = [];
  let busy = 0;
  /** @type {Map<string, Promise<Buffer | null>>} */
  const making = new Map();

  return {
    /** the one taken last, whatever has changed since @param {string} of */
    last(of) {
      const [file] = taken(of);
      return file ? readFileSync(join(dir, file)) : null;
    },
    /** the picture, null when there is none. `wanted`: asked again when its turn comes @param {Wanted} what @param {() => boolean} wanted */
    async get(what, wanted) {
      const file = join(dir, `${what.of}-${what.version}.png`);
      const key = what.of + what.version;
      try {
        const png = readFileSync(file);
        utimesSync(file, new Date(), new Date());
        return png;
      } catch {
        // not made yet
      }
      if (busy >= AT_ONCE) await new Promise((/** @type {(v?: any) => void} */ turn) => line.push(turn));
      busy++;
      try {
        if (none || !wanted()) return null;
        if (!making.has(key))
          making.set(
            key,
            take(what).finally(() => making.delete(key)),
          );
        return await /** @type {Promise<Buffer | null>} */ (making.get(key));
      } catch (e) {
        if (!none && /Executable doesn't exist/.test(String(e))) {
          none = true;
          log(`A canvas zoomed out shows every screen live, which is slow with many. For pictures instead, run once: ${INSTALL}`);
        } else if (!none) log(`✗ no picture of ${what.url}: ${e instanceof Error ? e.message.split('\n')[0] : e}`);
        return null;
      } finally {
        busy--;
        line.shift()?.();
        if (!busy) {
          clearTimeout(idle);
          idle = setTimeout(stop, IDLE);
          idle.unref();
        }
      }
    },
    close: stop,
  };
}
