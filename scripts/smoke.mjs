// `yarn smoke` — the workbench, driven in a browser: a small test lab (scripts/lib/fixture.mjs, pages in test/lab/,
// two releases) over http and from file://, then every section page of dist/ opened once. Fails on a page error, a missing file or a
// broken interaction. `--engine webkit|firefox` runs it in another browser, `--only <text>` the checks whose name has it.
// Needs a build of dist/ (`yarn build`) and a browser (scripts/lib/browser.mjs says how to install one).
/* global Image, document, getComputedStyle -- inside page.evaluate, which runs in the page */
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { cpSync, existsSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { serveLab } from './dev.mjs';
import { serve, withBrowser } from './lib/browser.mjs';
import { readArgs } from './lib/cli.mjs';
import { exportAssets, pngInfo } from './export.mjs';
import { comparePictures } from './lib/diff.mjs';
import { buildFixture } from './lib/fixture.mjs';
import { shoot } from './shot.mjs';

/** @typedef {import('playwright-core').Page} Page */
/** @typedef {import('playwright-core').Frame} Frame */
/** @typedef {{ page: Page, base: string, lab: string, fonts: string, open: (path: string) => Promise<void>, screen: (name: string) => Promise<Frame> }} Ctx */

const { values: args } = readArgs(import.meta.url, {
  options: { engine: { type: 'string', default: 'chromium' }, only: { type: 'string', default: '' } },
});
const AT_ONCE = 4;

/** waits until `read` gives a value `is` accepts — the lab animates, so nothing here sleeps for a fixed time */
async function until(/** @type {string} */ what, /** @type {() => Promise<any>} */ read, /** @type {(value: any) => boolean} */ is = Boolean) {
  let value;
  for (const end = Date.now() + 6000; Date.now() < end; await new Promise((r) => setTimeout(r, 40))) {
    value = await read().catch(() => undefined); // a frame that is navigating cannot be read yet
    if (is(value)) return value;
  }
  throw new assert.AssertionError({ message: `${what} (last seen: ${JSON.stringify(value)})` });
}
/** the value once two reads in a row agree */
async function settled(/** @type {() => Promise<any>} */ read) {
  let last;
  return until('the view settles', async () => {
    const now = JSON.stringify(await read());
    const same = now === last;
    last = now;
    await new Promise((r) => setTimeout(r, 60));
    return same && { value: JSON.parse(now) };
  }).then((r) => r.value);
}

const zoom = (/** @type {Page} */ page) =>
  page
    .locator('[data-canvas-zoom-label]')
    .textContent()
    .then((t) => parseFloat(t ?? ''));
const box = (/** @type {Page} */ page, /** @type {string} */ slug) => page.locator(`#frame-${slug} iframe`).boundingBox();
const lit = (/** @type {Page} */ page) => page.locator('.lab-screen:has(.lab-btn-alert)').evaluateAll((all) => all.map((f) => f.id.replace('frame-', '')));
const screenAt = (/** @type {Page} */ page, /** @type {string} */ slug, /** @type {any} */ r) =>
  until(
    `${slug} is where it was left`,
    () => settled(() => box(page, slug)),
    (now) => Math.hypot(now.x - r.x, now.y - r.y) < 2 && Math.abs(now.width - r.width) < 2,
  );
const CANVAS = 'fixture/index.html';
/** presses a screen's ↺ and waits for the new page in its frame (the old one still answers for a moment) */
async function resetScreen(/** @type {Page} */ page, /** @type {string} */ slug) {
  const body = page.frameLocator(`#frame-${slug} iframe`).locator('body');
  await body.evaluate((b) => b.setAttribute('data-old', ''));
  await page.locator(`#frame-${slug} [data-reset]`).click();
  await until('the screen is loaded anew', () => body.evaluate((b) => !b.hasAttribute('data-old') && b.ownerDocument.readyState === 'complete'));
  // until the new page is painted, a click goes through the frame
  await until('the screen takes clicks', () =>
    page.locator(`#frame-${slug} iframe`).evaluate((frame) => {
      const r = frame.getBoundingClientRect();
      return frame.ownerDocument.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === frame;
    }),
  );
}
/** what a person can change in the start screen, as text */
const stateOf = (/** @type {import('playwright-core').FrameLocator} */ screen) =>
  screen.locator('body').evaluate((body) => {
    const all = (/** @type {string} */ q, /** @type {(el: any) => any} */ read) => [...body.querySelectorAll(q)].map(read).join();
    return [
      body.querySelector('h1')?.textContent,
      `toggle ${all('[aria-pressed]:not([data-mode])', (b) => b.ariaPressed)}`,
      `size ${all('[role="radio"][aria-checked="true"]', (b) => b.textContent)}`,
      `name ${all('input', (i) => i.value)}`,
      `details ${all('details', (d) => d.open)}`,
      `scroll ${body.ownerDocument.scrollingElement?.scrollTop} ${all('[data-rail]', (r) => Math.round(r.scrollLeft / 10) * 10)}`, // a zoomed page scrolls by parts of a pixel
    ].join(' · ');
  });
/** on the canvas of 100, zoomed out until nearly all are in view: waits until each of those is what `wanted` selects */
const everyScreenInView = (/** @type {Page} */ page, /** @type {string} */ wanted) =>
  page.waitForFunction(
    (wanted) => {
      const edge = document.querySelector('[data-canvas]')?.getBoundingClientRect().right ?? 0;
      const inView = [...document.querySelectorAll('.lab-screen iframe')].filter((f) => f.getBoundingClientRect().left < edge);
      return inView.length > 90 && inView.every((f) => f.matches(wanted));
    },
    wanted,
    { timeout: 25000 },
  );
const MOTION = 'fixture/round-motion.html';
/** sets one of the Motion menu's switches */
async function motionMenu(/** @type {Page} */ page, /** @type {string} */ name, /** @type {string} */ mode) {
  await page.locator('.lab-motion-button').click();
  await page.locator(`[data-lab-toggle="motion-${name}"] [data-mode="${mode}"]`).click();
  await page.locator('.lab-motion-button').click();
}
/** the design's animations in a screen and how fast each runs */
const ratesOf = (/** @type {Frame} */ screen) =>
  screen.evaluate(
    `[...new Set(document.getAnimations().filter((a) => !a.effect.target.closest('.lab-scroll-layer') && !/^lab-/.test(a.animationName)).map((a) => (a.animationName ?? a.transitionProperty) + ' ' + a.playbackRate))].sort().join(', ')`,
  );
const START = 'Start · toggle false · size Small · name  · details false · scroll 0 0';
const USED = 'Start · toggle true · size Large · name Ada · details true · scroll 90 120';
/** changes all of it: START → USED */
async function useStart(/** @type {import('playwright-core').FrameLocator} */ screen) {
  await screen.getByText('Toggle').click();
  await screen.getByText('Large').click();
  await screen.getByLabel('Name').fill('Ada');
  await screen.locator('summary').click();
  await screen.locator('[data-rail]').evaluate((rail) => {
    rail.scrollLeft = 120;
    const page = rail.ownerDocument.scrollingElement;
    if (page) page.scrollTop = 90;
    // a scroll is announced on the next frame
    const next = (/** @type {any} */ done) => rail.ownerDocument.defaultView?.requestAnimationFrame(done);
    return new Promise((done) => next(() => next(done)));
  });
  await until(
    'the screen is changed',
    () => stateOf(screen),
    (s) => s === USED,
  );
}
/** the links and buttons of a screen that a lab control lies on, at any of their corners or their middle */
const covered = (/** @type {Page} */ page) =>
  page.locator('body').evaluate((body) =>
    [...body.querySelectorAll('a[href], button')]
      .filter((el) => {
        if (el.closest('[data-lab-bar]')) return false;
        el.scrollIntoView({ block: 'nearest' });
        const { left, top, right, bottom } = el.getBoundingClientRect();
        return [
          [left + 1, top + 1],
          [right - 1, top + 1],
          [left + 1, bottom - 1],
          [right - 1, bottom - 1],
          [(left + right) / 2, (top + bottom) / 2],
        ].some(([x, y]) => body.ownerDocument.elementFromPoint(x, y)?.closest('[data-lab-bar]'));
      })
      .map((el) => el.outerHTML.slice(0, 80)),
  );
const TAB = args.engine === 'webkit' ? 'Alt+Tab' : 'Tab'; // Safari's plain Tab skips links

/** @type {Record<string, (ctx: Ctx) => Promise<void>>} */
const checks = {
  async 'the sidebar marks the section'({ page, open }) {
    await open('wireframes/index.html');
    assert.deepEqual(await page.locator('.lab-nav [aria-current="page"] > span').allTextContents(), ['Wireframes']);
  },
  async 'the page menu names this page, opens under its button, is worked by keys and goes to another page'({ page, open }) {
    await open(CANVAS);
    const button = page.getByRole('button', { name: 'Pages: Canvas' });
    const menu = page.locator('[data-lab-pages]');
    assert.equal(await button.innerText(), 'Canvas');
    assert.equal(await menu.isVisible(), false);
    await button.click();
    assert.deepEqual(await menu.locator('[aria-current="page"]').allTextContents(), ['Canvas']);
    const [b, m] = [/** @type {any} */ (await button.boundingBox()), /** @type {any} */ (await menu.boundingBox())];
    assert.ok(m.y >= b.y + b.height && Math.abs(m.x - b.x) < 2, `the menu at ${m.x},${m.y}, its button at ${b.x},${b.y}`);
    const focused = () => page.evaluate('document.activeElement.textContent.trim()');
    await until('focus is on this page', focused, (v) => v === 'Canvas');
    await page.keyboard.press('ArrowDown');
    assert.equal(await focused(), 'Sheet');
    await page.keyboard.press('ArrowDown');
    assert.equal(await focused(), 'Canvas', 'round to the first');
    await page.keyboard.press('Escape');
    assert.equal(await menu.isVisible(), false);
    await button.click();
    await menu.getByText('Sheet').click();
    await page.waitForURL(/round-sheet/);
    assert.equal(await page.locator('.lab-pages-button').innerText(), 'Sheet');
    await page.goBack();
    await until(
      'Back finds it closed',
      () => menu.isVisible(),
      (v) => v === false,
    );
  },
  async 'Ctrl+scroll over a screen zooms in, scroll pans the way the wheel turns'({ page, open, screen }) {
    await open(CANVAS);
    await screen('start');
    const z = await settled(() => zoom(page));
    const r = await settled(() => box(page, 'start'));
    await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2);
    await page.keyboard.down('Control');
    await page.mouse.wheel(0, -200);
    await page.keyboard.up('Control');
    await until(
      'the zoom goes up',
      () => zoom(page),
      (now) => now > z,
    );
    const before = await settled(() => box(page, 'start'));
    await page.mouse.wheel(0, 100);
    await until(
      'the screen moves up',
      () => box(page, 'start'),
      (now) => now.y < before.y - 20,
    );
  },
  async 'dragging empty canvas moves it with the pointer'({ page, open }) {
    await open(CANVAS);
    const before = await settled(() => box(page, 'start'));
    const field = /** @type {any} */ (await page.locator('[data-canvas]').boundingBox());
    const from = { x: field.x + field.width / 2, y: field.y + field.height - 24 };
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + 40, from.y - 60, { steps: 4 });
    await page.mouse.up();
    await until(
      'the screen follows',
      () => box(page, 'start'),
      (now) => now.x > before.x + 20 && now.y < before.y - 30,
    );
  },
  async 'focus() and scrollIntoView() in a screen out of view leave the canvas where it is'({ page, open, screen }) {
    await open(CANVAS);
    const start = await screen('start');
    await page.keyboard.press('Shift+Digit0'); // 100%: the other screens are out of view
    await until(
      'the canvas is at 100%',
      () => zoom(page),
      (z) => z === 100,
    );
    await page.locator('[data-canvas-toc] button').last().click(); // away from the first group
    const before = await settled(() => box(page, 'start'));
    await start.locator('input').focus();
    await start.locator('[data-rail]').evaluate((rail) => rail.scrollIntoView());
    await page.waitForTimeout(100);
    assert.deepEqual(await settled(() => box(page, 'start')), before);
  },
  async 'Tab goes from the header to the zoom toolbar, the groups and the names, past what is inside the screens'({ page, open, screen }) {
    await open(CANVAS);
    await screen('last');
    await settled(() => box(page, 'last'));
    await page.locator('[data-reset-all]').focus();
    /** the stops a Tab press after another makes, by where they are or what they are called */
    const stops = async (/** @type {number} */ n) => {
      const seen = [];
      for (let i = 0; i < n; i++) {
        await page.keyboard.press(TAB);
        seen.push(
          await page.locator('body').evaluate((body) => {
            const el = body.ownerDocument.activeElement;
            if (el?.closest('[data-canvas-tools]')) return 'tools';
            if (el?.closest('[data-canvas-toc]')) return 'groups';
            return el?.getAttribute('aria-label') ?? el?.textContent;
          }),
        );
      }
      return seen.filter((s, i) => s !== seen[i - 1]);
    };
    const names = ['One', 'Start', 'Copy link to Start', 'Next', 'Copy link to Next', 'Two', 'Last'];
    assert.deepEqual(await stops(5 + 2 + names.length), ['tools', 'groups', ...names]);
    assert.equal(await page.getByRole('heading', { name: 'One' }).getByRole('button').count(), 1);

    // too far out to read the names: Tab passes them too
    const z = await zoom(page);
    await page.locator('[data-canvas-tools] [data-canvas-action="out"]').click({ clickCount: 8 });
    await until(
      'zoomed far out',
      () => settled(() => zoom(page)),
      (now) => now < 12 && now < z,
    );
    await page.locator('[data-canvas-tools] button').last().focus();
    assert.deepEqual(await stops(4), ['groups', 'One', 'Two']);
  },
  async 'arrow keys move a segmented control: one Tab stop, and the screens do not step'({ page, open }) {
    await open('fixture/screen-kit.html');
    const inside = page.frameLocator('.lab-viewer iframe');
    const chosen = () => inside.locator('[role="radio"][aria-checked="true"]').allTextContents();
    const focused = () => inside.locator('body').evaluate((b) => b.ownerDocument.activeElement?.textContent?.trim());
    await inside.locator('.lab-scroll-layer').waitFor({ state: 'attached' });
    await inside.getByRole('link', { name: 'Remove' }).focus();
    await page.keyboard.press(TAB);
    assert.equal(await focused(), 'Medium');
    await page.keyboard.press('ArrowRight');
    assert.deepEqual([await focused(), await chosen()], ['Large', ['Large']]);
    await page.keyboard.press('ArrowDown'); // round to the first
    assert.deepEqual([await focused(), await chosen()], ['Small', ['Small']]);
    await page.keyboard.press('ArrowLeft');
    assert.deepEqual([await focused(), await chosen()], ['Large', ['Large']]);
    await page.locator('[data-lab-reset].lab-btn-alert').waitFor();
    await page.keyboard.press(TAB);
    assert.equal(await focused(), 'Continue');
    await page.keyboard.press(`Shift+${TAB}`);
    assert.equal(await focused(), 'Large');
  },
  async 'a link opens its screen in the frame and lights only that reset; reset brings it back'({ page, open, screen }) {
    await open(CANVAS);
    const start = await screen('start');
    await start.getByText('Next', { exact: true }).click();
    await until(
      'the frame shows Next',
      () => page.frameLocator('#frame-start iframe').locator('h1').textContent(),
      (t) => t === 'Next',
    );
    await until(
      'only its reset lights up',
      () => lit(page),
      (l) => l.join() === 'start',
    );
    await page.locator('#frame-start [data-reset]').click({ force: true });
    await until(
      'reset returns it',
      () => page.frameLocator('#frame-start iframe').locator('h1').textContent(),
      (t) => t === 'Start',
    );
    await until(
      'no reset is lit',
      () => lit(page),
      (l) => l.length === 0,
    );
  },
  async 'a toggle and a choice change in place and light only their screen'({ page, open, screen }) {
    await open(CANVAS);
    const start = await screen('start');
    await start.getByText('Toggle').click();
    assert.equal(await start.getByText('Toggle').getAttribute('aria-pressed'), 'true');
    await start.getByText('Large').click();
    assert.equal(await start.getByText('Large').getAttribute('aria-checked'), 'true');
    assert.equal(await start.getByText('Small').getAttribute('aria-checked'), 'false');
    await until(
      'only its reset lights up',
      () => lit(page),
      (l) => l.join() === 'start',
    );
  },
  async 'a control the design flips itself is flipped once'({ page, open, screen }) {
    await open(CANVAS);
    const scripted = await screen('scripted');
    await scripted.getByText('Self-driven').click();
    assert.equal(await scripted.getByText('Self-driven').getAttribute('aria-pressed'), 'true');
    await until(
      'its reset lights up',
      () => lit(page),
      (l) => l.join() === 'scripted',
    );
  },
  async 'dragging a carousel follows the pointer, and it snaps again after'({ page, open }) {
    await open('fixture/screen-scripted.html?bare');
    for (const kind of ['class', 'inline']) {
      const rail = page.locator(`[data-snap="${kind}"]`);
      const left = () => rail.evaluate((r) => Math.round(r.scrollLeft));
      const inline = () => rail.evaluate((r) => `${r.style.scrollSnapType} ${r.style.scrollBehavior}`);
      const style = await inline();
      const r = /** @type {any} */ (await rail.boundingBox());
      for (const by of [100, 180, 250]) {
        await page.mouse.move(r.x + 280, r.y + 20);
        await page.mouse.down();
        await page.mouse.move(r.x + 280 - by, r.y + 20, { steps: 5 });
        await until(`the ${kind} carousel followed ${by} px`, left, (x) => Math.abs(x - by) < 2);
        await page.mouse.up();
        await until(
          'it snaps',
          () => settled(left),
          (x) => x % 300 === 0,
        );
        assert.equal(await inline(), style); // the design's own inline style is back
        await rail.evaluate((s) => s.scrollTo({ left: 0, behavior: 'instant' }));
      }
    }
  },
  async 'a design keeps the drags it handles itself'({ page, open }) {
    await open('fixture/screen-scripted.html?bare');
    const scrolled = () => page.evaluate('document.scrollingElement.scrollTop');
    const drag = async (/** @type {string} */ what) => {
      const r = /** @type {any} */ (await page.locator(what).boundingBox());
      await page.mouse.move(r.x + 50, r.y + 60);
      await page.mouse.down();
      await page.mouse.move(r.x + 60, r.y - 60, { steps: 6 });
      await page.mouse.up();
    };
    await drag('h1 ~ a'); // the page scrolls under a drag
    assert.ok((await scrolled()) > 100);
    await page.evaluate('document.scrollingElement.scrollTop = 0');
    await drag('[data-card]');
    assert.equal(await scrolled(), 0);
    await drag('[data-native]');
    assert.equal(await scrolled(), 0);
    // WebKit's automation starts no native drag
    if (args.engine !== 'webkit') assert.equal(await page.evaluate('document.body.dataset.dragged'), 'yes');
  },
  async 'details, a checkbox and a field light the reset, and it returns them'({ page, open, screen }) {
    const change = async (/** @type {Frame} */ start, /** @type {Frame} */ scripted, /** @type {() => Promise<any>} */ isLit) => {
      await start.locator('summary').click();
      await until('details light it', isLit);
      await scripted.locator('input[type=checkbox]').check();
      await start.getByLabel('Name').fill('Ada');
    };
    await open(CANVAS);
    const [start, scripted] = [await screen('start'), await screen('scripted')];
    await change(start, scripted, async () => (await lit(page)).includes('start'));
    await until(
      'so does the checkbox',
      () => lit(page),
      (l) => l.join() === 'start,scripted',
    );
    await page.locator('[data-reset-all]').click();
    const clean = async (/** @type {Frame} */ s, /** @type {Frame} */ c) =>
      !(await s.locator('details').getAttribute('open')) &&
      (await s.getByLabel('Name').inputValue()) === '' &&
      !(await c.locator('input[type=checkbox]').isChecked());
    await until('all three are back', async () => clean(await screen('start'), await screen('scripted')));

    // full screen, where a change made by a script goes unseen and the reset still works
    await open('fixture/screen-start.html');
    const inside = page.frameLocator('.lab-viewer iframe');
    const resetIsLit = () => page.locator('[data-lab-reset].lab-btn-alert').count();
    await inside.getByLabel('Name').fill('Ada');
    await until('typing lights it', async () => (await inside.getByLabel('Name').press('b'), resetIsLit()));
    await page.locator('[data-lab-reset]').click();
    await until(
      'the field is empty',
      () => inside.getByLabel('Name').inputValue(),
      (v) => v === '',
    );
    await until('the reset is unlit', resetIsLit, (n) => n === 0);
    await inside.getByText('Toggle').evaluate((b) => b.setAttribute('aria-pressed', 'true'));
    await page.locator('[data-lab-reset]').click();
    await until(
      'an unlit reset works',
      () => inside.getByText('Toggle').getAttribute('aria-pressed'),
      (v) => v === 'false',
    );
  },
  async 'Space pans after a click on a control, and presses one reached with Tab'({ page, open, screen }) {
    await open(CANVAS);
    const start = await screen('start');
    const toggle = start.getByText('Toggle');
    await toggle.click();
    const before = await settled(() => box(page, 'start'));
    const field = /** @type {any} */ (await page.locator('[data-canvas]').boundingBox());
    await page.keyboard.down('Space');
    await until('the hand tool is up', () => page.locator('[data-canvas][data-space]').count());
    await page.mouse.move(field.x + field.width / 2, field.y + 200);
    await page.mouse.down();
    await page.mouse.move(field.x + field.width / 2 - 80, field.y + 160, { steps: 4 });
    await page.mouse.up();
    await page.keyboard.up('Space');
    await until(
      'the canvas panned',
      () => box(page, 'start'),
      (now) => now.x < before.x - 60,
    );
    assert.equal(await toggle.getAttribute('aria-pressed'), 'true');

    await start.locator('a').first().focus();
    await page.keyboard.press(TAB);
    await page.keyboard.press('Space');
    await until(
      'Space presses the toggle Tab reached',
      () => toggle.getAttribute('aria-pressed'),
      (v) => v === 'false',
    );
  },
  async 'typing in a web component or a plain-text editor arrives whole'({ page, open, screen }) {
    await open(CANVAS);
    const scripted = await screen('scripted');
    await scripted.locator('x-field input').click();
    await page.keyboard.type('a b+c');
    await until(
      'the web component has it',
      () => scripted.locator('x-field input').inputValue(),
      (v) => v === 'a b+c',
    );
    await scripted.getByLabel('Note').click();
    await page.keyboard.type('a b+c');
    await until(
      'the editor has it',
      () => scripted.getByLabel('Note').innerText(),
      (v) => v.trim() === 'a b+c',
    );
  },
  async 'on a sheet the browser keeps its keys, on a canvas the canvas takes them'({ page, open, screen }) {
    const kept = (/** @type {Frame} */ f) =>
      f.evaluate(`['=', ' ', '?'].map((key) => document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })))`);
    await open('fixture/round-sheet.html');
    const h = await page.locator('.lab-screen iframe').first().elementHandle();
    const onSheet = await h?.contentFrame();
    assert.ok(onSheet);
    await onSheet.locator('.lab-scroll-layer').waitFor({ state: 'attached' });
    await page.waitForTimeout(200); // the sheet has answered the screen
    assert.deepEqual(await kept(onSheet), [true, true, true]);
    await open(CANVAS);
    const start = await screen('start');
    await until(
      'the canvas takes them',
      () => kept(start),
      (k) => k.join() === 'false,false,false',
    );
  },
  async 'pointing at a link draws a line to its screen, also at one that has just appeared'({ page, open, screen }) {
    await open(CANVAS);
    const start = await screen('start');
    const line = () => page.locator('.lab-flow').evaluateAll((all) => all.map((g) => g.getAttribute('data-to')).join());
    await start.getByText('Next', { exact: true }).hover();
    await until('a line to Next', line, (to) => /screen-next$/.test(to));
    await start.locator('summary').click();
    await until('no line', line, (to) => to === '');
    await start.getByText('Last').hover();
    await until('a line to Last', line, (to) => /screen-last$/.test(to));
  },
  async '?bare is the screen alone, also after a click'({ page, open }) {
    await open('fixture/screen-start.html?bare');
    const alone = async (/** @type {string} */ title) => {
      await until(
        `${title} is open`,
        () => page.title(),
        (t) => t === title,
      );
      assert.equal(await page.locator('[data-lab-bar]').evaluate((b) => b.ownerDocument.defaultView?.getComputedStyle(b).display), 'none');
      assert.equal(await page.locator('.lab-viewer').count(), 0);
    };
    await alone('Start');
    await page.getByText('Next', { exact: true }).click();
    await alone('Next');
    await page.getByText('Back to start').click();
    await alone('Start');
  },
  async 'a reload keeps the screens as they were, a reset and a fresh open do not'({ page, open, screen }) {
    const frame = (/** @type {string} */ slug) => page.frameLocator(`#frame-${slug} iframe`);
    const expect = async (/** @type {string} */ when, /** @type {string} */ start, /** @type {string} */ last, /** @type {string} */ resets) => {
      await until(
        `Start ${when}`,
        () => stateOf(frame('start')),
        (s) => s === start,
      );
      await until(
        `the screen in the second frame ${when}`,
        () => frame('next').locator('h1').textContent(),
        (t) => t === last,
      );
      await until(
        `lit resets ${when}`,
        () => lit(page),
        (l) => l.join() === resets,
      );
    };
    await open(CANVAS);
    await screen('start');
    // on file:// a page can't see into its screens (Playwright's Firefox lets it): nothing comes back
    const readable = await page.evaluate(`!!document.querySelector('iframe').contentDocument`);
    await useStart(frame('start'));
    await frame('next').getByText('Back to start').click();
    await until(
      'clicked through',
      () => frame('next').locator('h1').textContent(),
      (t) => t === 'Start',
    );
    await frame('next').getByText('Toggle').click();
    for (const when of ['after a reload', 'after another']) {
      await page.reload();
      await expect(when, readable ? USED : START, readable ? 'Start' : 'Next', readable ? 'start,next' : '');
    }
    if (readable) assert.equal(await frame('next').getByText('Toggle').getAttribute('aria-pressed'), 'true');
    if (readable) {
      // in dev each screen also reloads itself
      await (await screen('start')).evaluate('location.reload()').catch(() => {});
      await expect('after its own reload', USED, 'Start', 'start,next');
    }
    await page.locator('[data-reset-all]').click();
    await expect('after a reset', START, 'Next', '');
    await page.reload();
    await expect('after a reset and a reload', START, 'Next', '');
    await useStart(frame('start'));
    await page.evaluate(`document.querySelector('[data-reset-all]').click(); location.reload()`).catch(() => {});
    await expect('after a reset cut short by a reload', START, 'Next', '');
    await useStart(frame('start'));
    await open('fixture/round-sheet.html');
    await open(CANVAS);
    await expect('on a fresh open', START, 'Next', '');
  },
  async 'a reload keeps a screen on a sheet and one shown full screen'({ page, base, open }) {
    if (!base.startsWith('http')) return;
    await page.setViewportSize({ width: 1800, height: 1100 }); // wide enough for the sheet not to zoom: Playwright misses then
    for (const [path, frame, reset] of [
      ['round-sheet.html', '#first .lab-screen:first-child iframe', '#first .lab-screen:first-child [data-reset]'],
      ['screen-start.html', '.lab-viewer iframe', '[data-lab-reset]'],
    ]) {
      await open(`fixture/${path}`);
      const screen = page.frameLocator(frame);
      await screen.locator('[data-lab-bar]').waitFor({ state: 'attached' });
      await useStart(screen);
      await page.reload();
      await until(
        `${path} after a reload`,
        () => stateOf(screen),
        (s) => s === USED,
      );
      await until('its reset is lit', () => page.locator(`${reset}.lab-btn-alert`).count());
      await page.locator(reset).click();
      await until(
        `${path} after a reset`,
        () => stateOf(screen),
        (s) => s === START,
      );
    }
  },
  async 'a screen opened on its own runs in the device, and its links follow'({ page, open }) {
    await open('fixture/screen-start.html');
    const inside = page.frameLocator('.lab-viewer iframe');
    await inside.getByText('Next', { exact: true }).click();
    await until(
      'the device shows Next',
      () => inside.locator('h1').textContent(),
      (t) => t === 'Next',
    );
    await until('reset lights up', () => page.locator('[data-lab-reset].lab-btn-alert').count());
    await page.locator('[data-lab-reset]').click();
    await until(
      'reset returns it',
      () => inside.locator('h1').textContent(),
      (t) => t === 'Start',
    );
  },
  async 'a frame has the size of the device its screen names, and of the one its figure names'({ page, open, screen }) {
    const size = async (/** @type {Frame} */ f) => f.evaluate('[innerWidth, innerHeight].join("×")');
    await open('fixture/round-devices.html');
    const wide = (/** @type {Frame} */ f) => f.locator('[data-wide]').isVisible();
    assert.equal(await size(await screen('start')), '390×844');
    assert.equal(await size(await screen('desktop')), '1440×900');
    assert.equal(await wide(await screen('desktop')), true);
    assert.equal(await size(await screen('narrow')), '390×844');
    assert.equal(await wide(await screen('narrow')), false);
    assert.equal(await size(await screen('share')), '1200×630');
    // on a sheet every zoom step gives a screen its whole width
    await open('fixture/round-sheet.html');
    await page.locator('.lab-screen iframe').evaluateAll((all) => all.forEach((f) => f.setAttribute('loading', 'eager')));
    for (const width of [1000, 1200, 1280, 1440, 1500, 1800]) {
      await page.setViewportSize({ width, height: 900 });
      await until(
        `the widths in a window of ${width} px`,
        async () => {
          const frames = await Promise.all((await page.locator('.lab-screen iframe').elementHandles()).map((h) => h.contentFrame()));
          return (await Promise.all(frames.map((f) => f?.evaluate('innerWidth')))).join();
        },
        (all) => all === '390,390,390,390,1440,1200',
      );
      assert.ok(await page.locator('[data-lab-sheet]').evaluate((s) => s.scrollWidth <= s.clientWidth), `nothing sticks out at ${width} px`);
      assert.equal(await page.evaluate('document.documentElement.scrollWidth'), width, `the page is as wide as the window at ${width} px`);
    }
  },
  async 'a sheet marks the screens that scroll, and only those; a click gives a screen the wheel, leaving it takes the wheel back'({ page, open }) {
    await page.setViewportSize({ width: 1800, height: 1100 });
    await open('fixture/round-sheet.html');
    const figure = page.locator('#first .lab-screen').first();
    const frame = await (await figure.locator('iframe').elementHandle())?.contentFrame();
    assert.ok(frame);
    const sign = figure.locator('.lab-extent');
    const whole = page.locator('#wide .lab-screen').last();
    await whole.scrollIntoViewIfNeeded();
    await until(
      'it fits its frame',
      () => whole.getAttribute('data-lab-extent'),
      (v) => v === 'fits',
    );
    assert.equal(await whole.locator('.lab-extent').isVisible(), false, 'a screen that fits has no sign');
    await page.locator('[data-lab-sheet]').evaluate((s) => s.scrollTo(0, 0));
    assert.equal(await figure.locator('[data-reset]').isVisible(), false, 'nothing to reset, no button');
    await frame.evaluate(`document.body.insertAdjacentHTML('beforeend', '<div style="height: 4000px"></div>')`);
    await until('its sign is there', () => sign.isVisible());
    assert.equal(await sign.textContent(), '', 'a sign, no words');
    const inside = () => /** @type {Promise<number>} */ (frame.evaluate('Lab.page().scrollTop'));
    const at = /** @type {any} */ (await figure.locator('iframe').boundingBox());
    const [x, y] = [at.x + at.width / 2, Math.min(at.y + at.height - 40, 900)];
    await page.mouse.move(x, y);
    await page.mouse.wheel(0, 40);
    await settled(() => page.locator('[data-lab-sheet]').evaluate((s) => s.scrollTop));
    assert.equal(await inside(), 0, 'not clicked: the wheel is the page’s');
    assert.equal(await figure.locator('.lab-rail').isVisible(), false, 'a phone has the thin scrollbar that shows while it scrolls');
    await frame.evaluate(`document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }))`);
    await until(
      'the screen has the wheel',
      () => figure.getAttribute('data-lab-inside'),
      (v) => v !== null,
    );
    await page.mouse.wheel(0, 300);
    await until('the screen scrolls', inside, (top) => top > 0);
    await page.mouse.move(5, 5);
    await until(
      'the page has it back',
      () => figure.getAttribute('data-lab-inside'),
      (v) => v === null,
    );
    // a desktop's scrollbar stays, and is dragged
    const desktop = page.locator('#wide .lab-screen').first();
    await desktop.scrollIntoViewIfNeeded();
    await desktop.locator('.lab-rail').waitFor();
    const web = await (await desktop.locator('iframe').elementHandle())?.contentFrame();
    const down = () => /** @type {Promise<number>} */ (web?.evaluate('Lab.page().scrollTop'));
    const rail = /** @type {any} */ (await settled(() => desktop.locator('.lab-rail').boundingBox()));
    await page.mouse.move(rail.x + rail.width / 2, rail.y + 20);
    await page.mouse.down();
    await page.mouse.move(rail.x + rail.width / 2, rail.y + 80, { steps: 4 });
    await page.mouse.up();
    await until('the scrollbar moves it', down, (top) => top > 40);
  },
  async 'a screen that has the wheel keeps it when a click opens another page in it'({ page, open }) {
    await open('fixture/round-both.html');
    const figure = page.locator('#frame-both-1');
    const handle = await figure.locator('iframe').elementHandle();
    const inside = async () => /** @type {number} */ (await (await handle?.contentFrame())?.evaluate('Lab.page().scrollTop'));
    await until(
      'it says that it scrolls',
      () => figure.getAttribute('data-lab-extent'),
      (v) => v === 'scrolls',
    );
    const at = /** @type {any} */ (await settled(() => figure.locator('iframe').boundingBox()));
    await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2);
    await until('it has the wheel', () => figure.evaluate((f) => f.hasAttribute('data-lab-inside')));
    await (await handle?.contentFrame())?.evaluate(`window.old = true; location.href = 'screen-both-1.html?again'`);
    await until('the new page is there', async () => (await handle?.contentFrame())?.evaluate('!window.old && document.readyState === "complete"'));
    await until(
      'and scrolls',
      async () => (await page.mouse.wheel(0, 100), inside()),
      (top) => top > 0,
    );
    assert.equal(await page.locator('[data-lab-sheet]').evaluate((s) => s.scrollTop), 0, 'the sheet stands still');
  },
  async 'screens for a phone and a desktop: one of them or both, on a sheet, on the canvas and full screen'({ page, open }) {
    await page.setViewportSize({ width: 1720, height: 1000 });
    const choose = (/** @type {string} */ mode) => page.locator(`[data-lab-toggle="device"] [data-mode="${mode}"]`).click();
    const first = page.locator('#frame-both-1');
    const twin = page.locator('[data-lab-twin="desktop"]').first();
    const wide = async (/** @type {import('playwright-core').Locator} */ figure) =>
      (await (await figure.locator('iframe').elementHandle())?.contentFrame())?.evaluate('innerWidth');
    // Firefox rounds the width inside a page that is scaled down
    const desktop = (/** @type {unknown} */ w) => Math.abs(Number(w) - 1440) <= 2;
    await open('fixture/round-both.html');
    await until(
      'a phone first',
      () => wide(first),
      (w) => w === 390,
    );
    assert.equal(await twin.isVisible(), false);
    // from disk a browser loads every frame at once, lazy or not
    if (page.url().startsWith('http'))
      await until(
        'the screen is loaded, the other device is not',
        async () => page.frames().filter((f) => f.url().includes('screen-both-1')).length,
        (n) => n === 1,
      );
    await choose('desktop');
    await until('the same screen, a desktop', () => wide(first), desktop);
    await first.locator('.lab-rail').waitFor();
    await choose('both');
    await until(
      'the phone again',
      () => wide(first),
      (w) => w === 390,
    );
    await until('the desktop beside it', () => wide(twin), desktop);
    const beside = async (/** @type {import('playwright-core').Locator} */ a) =>
      /** @type {any} */ (await settled(() => a.locator('.phone-frame').boundingBox()));
    const [left, right] = [await beside(first), await beside(twin)];
    assert.ok(Math.abs(left.y - right.y) < 1 && right.x > left.x + left.width, `on one line: ${JSON.stringify([left, right])}`);
    const column = /** @type {any} */ (await page.locator('#both').boundingBox());
    assert.ok(right.x + right.width <= column.x + column.width + 1, 'inside the column');

    await open('fixture/round-both-canvas.html'); // the choice is kept
    await until('the desktop is there too', () => twin.isVisible());
    const [a, b, next] = [await beside(first), await beside(twin), await beside(page.locator('#frame-both-2'))];
    assert.ok(Math.abs(a.y - b.y) < 1 && b.x > a.x + a.width, `a pair: ${JSON.stringify([a, b])}`);
    assert.ok(next.x - (b.x + b.width) > 3 * (b.x - (a.x + a.width)), `the next step stands apart: ${JSON.stringify([a, b, next])}`);
    assert.equal(await page.locator('.lab-pair').first().locator('figcaption > a:visible').count(), 1, 'one name for the two');
    await page.evaluate(`location.hash = 'frame-both-2'`);
    const second = page.locator('.lab-pair:has(#frame-both-2) [data-lab-twin]');
    const room = /** @type {any} */ (await page.locator('[data-canvas]').boundingBox());
    await until(
      'a #link shows both devices of its screen',
      () => beside(second),
      (r) => r.x >= room.x && r.x + r.width <= room.x + room.width && r.width > room.width / 2,
    );

    await open('fixture/screen-both-1.html');
    const frames = page.locator('.lab-viewer iframe');
    await until(
      'two devices',
      () => frames.count(),
      (n) => n === 2,
    );
    const boxes = [await settled(() => frames.first().boundingBox()), await settled(() => frames.last().boundingBox())];
    assert.ok(
      boxes.every((b) => b.x >= 0 && b.x + b.width <= 1720 && b.y + b.height <= 1000),
      `both fit: ${JSON.stringify(boxes)}`,
    );
    await page.frameLocator('.lab-viewer iframe >> nth=0').getByText('To 2').click();
    await page.frameLocator('.lab-viewer iframe >> nth=0').getByRole('heading', { name: 'Both 2' }).waitFor();
    await page.frameLocator('.lab-viewer iframe >> nth=1').getByRole('heading', { name: 'Both 2' }).waitFor();
    await choose('phone');
    await until(
      'one device',
      () => frames.count(),
      (n) => n === 1,
    );
  },
  async 'a device chosen in one tab turns the others'({ page, open }) {
    await open('fixture/round-both.html');
    const other = await page.context().newPage();
    await other.goto(page.url());
    await other.locator('[data-lab-toggle="device"] [data-mode="desktop"]').click();
    await until(
      'the first tab has turned',
      () => page.locator('#frame-both-1').getAttribute('data-lab-device'),
      (d) => d === 'desktop',
    );
    assert.equal(await page.locator('[data-lab-toggle="device"] [data-mode="desktop"]').getAttribute('aria-pressed'), 'true');
    await other.close();
  },
  async 'the device switch works full screen in a browser that blocks storage'({ page, open }) {
    await page.addInitScript(`Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('blocked', 'SecurityError'); } })`);
    await open('fixture/screen-both-1.html');
    await page.locator('[data-lab-toggle="device"] [data-mode="desktop"]').click();
    await until(
      'a desktop',
      () => page.locator('.lab-viewer-device').getAttribute('data-lab-device'),
      (d) => d === 'desktop',
    );
  },
  async 'the pages for launch stand in the sidebar; every mail is a line of the inbox and shows on both devices'({ page, open }) {
    await open('emails/index.html');
    assert.deepEqual(await page.locator('.lab-nav [data-side]').evaluateAll((all) => all.map((a) => a.getAttribute('data-side')).slice(-5, -1)), [
      'brand',
      'emails',
      'store',
      'website',
    ]);
    assert.deepEqual(await page.locator('.kt-inbox[data-on="phone"] span').allTextContents(), ['Hello', 'Bye']);
    const twin = page.locator('#frame-hello + [data-lab-twin="desktop"], .lab-pair:has(#frame-hello) [data-lab-twin="desktop"]');
    assert.equal(await twin.isVisible(), false);
    await page.locator('[data-lab-toggle="device"] [data-mode="both"]').click();
    await until('the desktop beside the phone', () => twin.isVisible());
  },
  async 'on a scaled-down sheet the wheel moves the page as far over a screen as beside it'({ page, open }) {
    await page.setViewportSize({ width: 1200, height: 900 });
    await open('fixture/round-sheet.html');
    const sheet = page.locator('[data-lab-sheet]');
    const frame = page.locator('.lab-screen iframe').first();
    await frame.scrollIntoViewIfNeeded();
    await until('the screen is there', async () =>
      (await (await frame.elementHandle())?.contentFrame())?.evaluate('!!window.Lab && document.readyState === "complete"'),
    );
    assert.ok(await frame.evaluate((f) => /** @type {any} */ (f).currentCSSZoom < 1), 'the sheet is scaled down');
    const moved = async (/** @type {number} */ x, /** @type {number} */ y) => {
      const from = await settled(() => sheet.evaluate((s) => s.scrollTop));
      await page.mouse.move(x, y);
      await page.mouse.wheel(0, 100);
      await until('the sheet scrolls', () => sheet.evaluate((s, was) => s.scrollTop !== was, from));
      const by = (await settled(() => sheet.evaluate((s) => s.scrollTop))) - from;
      await sheet.evaluate((s, was) => s.scrollTo({ top: was, behavior: 'instant' }), from);
      return Math.round(by);
    };
    const at = /** @type {any} */ (await frame.boundingBox());
    const y = Math.min(at.y + at.height / 2, 800);
    const [over, beside] = [await moved(at.x + at.width / 2, y), await moved(at.x - 12, y)];
    assert.ok(Math.abs(over - beside) <= 1, `${over} px over the screen, ${beside} px beside it`);
  },
  async 'a link from a phone to a desktop frame draws its line to the frame’s edge'({ page, open, screen }) {
    await open('fixture/round-devices.html');
    const start = await screen('start');
    await screen('desktop');
    await start.locator('summary').click();
    await settled(() => box(page, 'desktop'));
    await start.getByText('Desktop').hover();
    const tip = await until('the line', () => page.locator('.lab-flow-arrow').boundingBox());
    const target = /** @type {any} */ (await page.locator('#frame-desktop .phone-frame').boundingBox());
    assert.ok(Math.abs(tip.x + tip.width - target.x) < 3, `the line ends at ${tip.x + tip.width}, the frame starts at ${target.x}`);
    assert.ok(tip.y > target.y && tip.y < target.y + target.height);
  },
  async 'a desktop screen opens full screen at its size, hands over to a phone and returns'({ page, open }) {
    await open('fixture/round-devices.html#desktop');
    const before = await settled(() => box(page, 'desktop'));
    await page.locator('#frame-desktop figcaption a').click();
    const frame = page.locator('.lab-viewer iframe');
    const size = async () => (await (await frame.elementHandle())?.contentFrame())?.evaluate('[document.title, innerWidth, innerHeight].join(" ")');
    await until('the desktop', size, (s) => s === 'Desktop 1440 900');
    const shown = /** @type {any} */ (await frame.boundingBox());
    assert.ok(shown.x >= 0 && shown.y >= 56 && shown.x + shown.width <= 1440 && shown.y + shown.height <= 900, JSON.stringify(shown));
    await page.frameLocator('.lab-viewer iframe').getByText('Start').click();
    await until('the phone', size, (s) => s === 'Start 390 844');
    await page.locator('[data-lab-reset]').click();
    await until('the desktop again', size, (s) => s === 'Desktop 1440 900');
    await page.locator('[data-lab-gallery]').click();
    await page.locator('#frame-desktop').waitFor();
    await screenAt(page, 'desktop', before);
    await open('fixture/screen-share.html');
    await until('a free size', size, (s) => s === 'Share image 1200 630');
  },
  async 'a reload keeps a desktop screen as it was'({ page, base, open, screen }) {
    if (!base.startsWith('http')) return;
    await open('fixture/round-devices.html');
    for (const slug of ['desktop', 'narrow']) await screen(slug);
    const toggle = (/** @type {string} */ slug) => page.frameLocator(`#frame-${slug} iframe`).getByText('Toggle').getAttribute('aria-pressed');
    await page.frameLocator('#frame-narrow iframe').getByText('Toggle').click();
    await page.reload();
    await until(
      'only the one that was pressed is',
      async () => `${await toggle('desktop')} ${await toggle('narrow')}`,
      (s) => s === 'false true',
    );
    await until(
      'its reset is lit',
      () => lit(page),
      (l) => l.join() === 'narrow',
    );
  },
  async 'a figure or a group asks for a theme mode, the Mode switch turns every screen, the lab’s own Dark turns none'({ page, open, screen }) {
    await open('fixture/round-modes.html');
    const slugs = ['plain', 'dark', 'light'];
    for (const slug of slugs) await screen(slug);
    const grounds = async () => {
      const all = slugs.map((slug) =>
        page
          .frameLocator(`#frame-${slug} iframe`)
          .locator('body')
          .evaluate((b) => (b.ownerDocument.defaultView?.getComputedStyle(b).backgroundColor === 'rgb(20, 20, 22)' ? 'dark' : 'light')),
      );
      return (await Promise.all(all)).join();
    };
    const are = (/** @type {string} */ what) => until(what, grounds, (g) => g === what);
    await are('light,dark,light');
    await page.locator('.lab-theme-switch').getByText('Dark').click();
    await page.locator(':root[data-lab-theme="dark"]').waitFor();
    assert.equal(await grounds(), 'light,dark,light');
    const mode = page.locator('[data-lab-toggle="mode"]');
    await mode.getByText('Dark').click();
    await are('dark,dark,dark');
    await mode.getByText('Light').click();
    await are('light,light,light');
    await page.reload(); // the choice is remembered
    await are('light,light,light');
    await mode.getByText('As set').click();
    await are('light,dark,light');
  },
  async 'a screen opens full screen in the mode it had, keeps it from screen to screen, and has the switch'({ page, open, screen }) {
    await open('fixture/round-modes.html');
    await screen('dark');
    await page.locator('#frame-dark figcaption a').click();
    const seen = page.frameLocator('.lab-viewer iframe');
    const is = (/** @type {string} */ what) =>
      until(
        what,
        async () => `${await seen.locator('h1').textContent()} ${await seen.locator('html').getAttribute('data-theme')}`,
        (now) => now === what,
      );
    const pressed = page.locator('[data-lab-toggle="mode"] [aria-pressed="true"]');
    await is('Themed dark');
    assert.equal(await pressed.textContent(), 'Dark');
    await seen.getByText('Next').click();
    await is('Next dark');
    await page.locator('[data-lab-toggle="mode"]').getByText('Light').click();
    await is('Next light');
    await page.locator('[data-lab-gallery]').click();
    await page.locator('#frame-light figcaption a').click();
    await is('Themed light');
    assert.equal(await pressed.textContent(), 'Light');
  },
  async 'boards of the Components canvas, a document block and a round’s variant have their modes too; one mode is no switch'({ page, open, screen }) {
    const ground = (/** @type {import('playwright-core').Locator} */ at) =>
      at.evaluate((el) => el.ownerDocument.defaultView?.getComputedStyle(el).backgroundColor);
    const mode = page.locator('[data-lab-toggle="mode"]');
    await open('fixture/round-parts.html');
    const boards = async () => [await ground(page.locator('#board-plain')), await ground(page.locator('#board-dark'))].join(' ');
    const [light, dark] = ['rgb(247, 247, 248)', 'rgb(20, 20, 22)'];
    assert.equal(await boards(), `${light} ${dark}`);
    assert.deepEqual(await page.locator('[data-theme] > .kt-mode-name').allTextContents(), ['Light', 'Dark']);
    await mode.getByText('Dark').click();
    assert.equal(await boards(), `${dark} ${dark}`);

    await open('fixture/round-variant.html');
    const variant = page.frameLocator('#frame-variant iframe').locator('body');
    const [day, night] = ['rgb(255, 240, 200)', 'rgb(20, 10, 60)'];
    await screen('variant');
    assert.equal(await ground(variant), day);
    assert.deepEqual(await mode.locator('button').allTextContents(), ['As set', 'Day', 'Night']);
    await mode.getByText('Night').click();
    await until(
      'the variant at night',
      () => ground(variant),
      (g) => g === night,
    );
    await page.locator('#frame-variant figcaption a').click();
    await until(
      'the variant at night in full screen',
      () => ground(page.frameLocator('.lab-viewer iframe').locator('body')),
      (g) => g === night,
    );
    assert.deepEqual(await mode.locator('button').allTextContents(), ['Day', 'Night']);

    await open('fixture/round-devices.html');
    await screen('start');
    assert.equal(await mode.count(), 0);
  },
  async 'a popover and a dialog open in place: dotted, light the reset, close by themselves, and a reset closes them'({ page, open, screen }) {
    await open('fixture/round-behaviour.html');
    const at = page.frameLocator('#frame-overlays iframe');
    await screen('overlays');
    await page.locator('[data-lab-toggle="hotspots"]').getByText('Always').click();
    const [menu, remove, dialog] = [at.locator('#menu'), at.getByRole('button', { name: 'Remove', exact: true }), at.locator('dialog')];
    for (const button of [at.getByText('Menu'), remove])
      await until(
        'a dotted outline',
        () => button.evaluate((b) => b.ownerDocument.defaultView?.getComputedStyle(b).outlineStyle),
        (s) => s === 'dotted',
      );
    const isLit = (/** @type {string} */ what) =>
      until(
        `lit: ${what}`,
        () => lit(page),
        (l) => l.join() === what,
      );
    assert.deepEqual(await lit(page), []);
    await at.getByText('Menu').click();
    assert.equal(await menu.isVisible(), true);
    await isLit('overlays');
    await at.locator('h1').click(); // a click beside a popover closes it
    await until(
      'the menu is closed',
      () => menu.isVisible(),
      (v) => !v,
    );
    await remove.click();
    assert.equal(await dialog.evaluate((d) => d.matches(':modal')), true);
    await dialog.getByText('Cancel').click();
    assert.equal(await dialog.isVisible(), false);
    await remove.click();
    await resetScreen(page, 'overlays');
    assert.equal(await dialog.isVisible(), false);
    await isLit('');
    await remove.click();
    await dialog.getByText('Remove it').click();
    await until(
      'the dialog’s link opens its screen',
      () => at.locator('h1').textContent(),
      (t) => t === 'Start',
    );
  },
  async 'a reload keeps an open dialog and an open popover'({ page, base, open, screen }) {
    if (base.startsWith('file:')) return;
    await open('fixture/round-behaviour.html');
    const at = page.frameLocator('#frame-overlays iframe');
    for (const [button, overlay] of [
      ['Menu', '#menu'],
      ['Remove', 'dialog:modal'],
    ]) {
      await screen('overlays');
      await at.getByRole('button', { name: button, exact: true }).click();
      await at.locator(overlay).waitFor();
      await page.reload();
      await at.locator(overlay).waitFor();
      await resetScreen(page, 'overlays');
      assert.equal(await at.locator(overlay).isVisible(), false);
    }
  },
  async 'a design’s own scripts run once per open in full screen, in their order, and on a phone or bare too'({ page, open }) {
    const inViewer = page.frameLocator('.lab-viewer iframe').locator('[data-runs]');
    const raw = page.locator('[data-runs]');
    const runs = (/** @type {import('playwright-core').Locator} */ at, /** @type {number} */ n) =>
      until(
        `run ${n}`,
        () => at.textContent(),
        (t) => t === `runs ${n} function null`,
      );
    await open('fixture/screen-flow-1.html');
    await runs(inViewer, 1);
    await page.reload();
    await runs(inViewer, 2);
    await open('fixture/screen-flow-1.html?bare');
    await runs(raw, 3);
    await page.setViewportSize({ width: 390, height: 844 });
    await open('fixture/screen-flow-1.html');
    await runs(raw, 4);
  },
  async 'a value a script keeps goes along a flow, separately in each frame, and a reset or a new page forgets it'({ page, open, screen }) {
    await open('fixture/round-behaviour.html');
    const [one, two] = ['one', 'two'].map((slug) => page.frameLocator(`#frame-${slug} iframe`));
    const says = (/** @type {import('playwright-core').FrameLocator} */ at, /** @type {string} */ what) =>
      until(
        what,
        () => at.locator('[data-hello]').textContent(),
        (t) => t === what,
      );
    for (const slug of ['one', 'two']) await screen(slug);
    assert.deepEqual(await lit(page), [], 'what the script set as it opened is no change');
    await one.getByLabel('Your name').click();
    await one.getByLabel('Your name').fill('Ada');
    await until(
      'its reset is lit',
      () => lit(page),
      (l) => l.join() === 'one',
    );
    await one.getByText('Go on').click();
    await says(one, 'Hello Ada');
    await two.getByText('Go on').click();
    await says(two, 'Hello nobody');
    await one.getByText('Back').click();
    await until(
      'the field has it again',
      () => one.getByLabel('Your name').inputValue(),
      (v) => v === 'Ada',
    );
    await resetScreen(page, 'one');
    assert.equal(await one.getByLabel('Your name').inputValue(), '');
    await one.getByText('Go on').click();
    await says(one, 'Hello nobody');
  },
  async 'in full screen a flow keeps its values and its mode, and Reset forgets the values'({ page, open }) {
    const reset = async () => {
      const folded = page.locator('.lab-bar--folded .lab-bar-more'); // on a phone the bar is one button
      if (await folded.count()) await folded.click();
      await page.locator('[data-lab-reset]').click();
    };
    const uses = async (/** @type {import('playwright-core').FrameLocator | Page} */ at) => {
      const hello = (/** @type {string} */ what) =>
        until(
          what,
          () => at.locator('[data-hello]').textContent(),
          (t) => t === what,
        );
      const name = at.getByLabel('Your name');
      await until(
        'it starts empty',
        () => name.inputValue(),
        (v) => v === '',
      );
      await name.fill('Ada');
      await at.getByText('Go on').click();
      await hello('Hello Ada');
      await reset();
      await until(
        'empty again',
        () => name.inputValue(),
        (v) => v === '',
      );
      await until(
        'still dark',
        () => at.locator('html').getAttribute('data-theme'),
        (t) => t === 'dark',
      );
      await at.getByText('Go on').click();
      await hello('Hello nobody');
      await reset();
      await name.fill('Bo');
      await at.getByText('Go on').click();
      await hello('Hello Bo');
    };
    await open('fixture/screen-flow-1.html');
    await page.locator('[data-lab-toggle="mode"]').getByText('Dark').click();
    await uses(page.frameLocator('.lab-viewer iframe'));
    await page.setViewportSize({ width: 390, height: 844 }); // here the page is the screen
    await open('fixture/index.html');
    await open('fixture/screen-flow-1.html');
    await uses(page);
    await open('fixture/index.html'); // a section page: what was opened from here is over
    await open('fixture/screen-flow-1.html');
    await until(
      'it starts empty',
      () => page.getByLabel('Your name').inputValue(),
      (v) => v === '',
    );
  },
  async 'the header holds a long page name and more controls at any width, and the page keeps the full width of a phone'({ page, open }) {
    await open(CANVAS);
    const shell = page.locator('.lab-shell');
    await shell.evaluate((/** @type {any} */ el) => {
      const add = (/** @type {string} */ to, /** @type {string} */ html) => el.querySelector(to).insertAdjacentHTML('beforeend', html);
      el.querySelector('.lab-pages-button span').textContent = 'A package of journeys with a long name';
      add('.lab-header-controls', el.querySelector('.lab-header-controls').innerHTML);
    });
    for (const width of [1440, 1024, 900, 768, 390]) {
      await page.setViewportSize({ width, height: 800 });
      const seen = await shell.evaluate((/** @type {any} */ el) => {
        const rect = (/** @type {string} */ s) => el.querySelector(s).getBoundingClientRect();
        const title = el.querySelector('.lab-header h1');
        const boxes = [rect('.lab-header h1'), rect('.lab-pages-button'), rect('.lab-header-controls')];
        const header = rect('.lab-header');
        return {
          overlap: boxes.some((a, i) => boxes.some((b, j) => i < j && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom)),
          inside: boxes.every((b) => b.width > 0 && b.left >= header.left && b.right <= header.right && b.bottom <= header.bottom),
          controlsInside: [...el.querySelectorAll('.lab-header-controls > *')].every((c) => c.getBoundingClientRect().right <= header.right),
          titleCut: title.scrollWidth > title.clientWidth,
          main: rect('.lab-main').width,
          canvas: rect('[data-canvas]').bottom === el.getBoundingClientRect().bottom,
        };
      });
      const { main, controlsInside, ...rest } = seen;
      assert.deepEqual(rest, { overlap: false, inside: true, titleCut: false, canvas: true }, `at ${width} px`);
      if (width >= 768) assert.ok(controlsInside, `every control is in sight at ${width} px`);
      else assert.equal(main, width);
    }
  },
  async 'on a phone the current section is in sight and the Groups list starts closed'({ page, open }) {
    await page.setViewportSize({ width: 390, height: 844 });
    await open('hifi/index.html');
    const link = /** @type {any} */ (await page.locator('.lab-nav [aria-current="page"]').boundingBox());
    assert.ok(link.x >= 0 && link.x + link.width <= 390, `the link spans ${link.x} to ${link.x + link.width}`);
    await open(CANVAS);
    assert.equal(await page.locator('[data-canvas-toc]').isVisible(), false);
  },
  async 'a sheet section wider than the window starts inside it, so all of it can be scrolled to'({ page, open }) {
    await page.setViewportSize({ width: 390, height: 844 });
    await open('fixture/round-sheet.html');
    const sheet = /** @type {any} */ (await page.locator('[data-lab-sheet]').boundingBox());
    const first = /** @type {any} */ (await page.locator('.lab-screen').first().boundingBox());
    assert.ok(first.x >= sheet.x, `the first screen starts at ${first.x}, the sheet at ${sheet.x}`);
  },
  async '#id and #slug open a canvas at that screen; a reload stays where the user went; a second link works again'({ page, open }) {
    /** the screen fills the canvas's height and sits in its middle */
    const at = (/** @type {string} */ slug) =>
      until(`the canvas shows ${slug}`, async () => {
        const [r, c] = [await box(page, slug), await page.locator('[data-canvas]').boundingBox()];
        return r && c && r.height > c.height * 0.6 && Math.abs(r.y + r.height / 2 - c.y - c.height / 2) < 60 && r.x > c.x && r.x + r.width < c.x + c.width;
      });
    await open(`${CANVAS}#frame-last`);
    await at('last');
    await page.evaluate(`location.hash = 'next'`);
    await at('next');
    await page.locator('[data-canvas-tools] [data-canvas-action="out"]').click();
    const left = await settled(() => box(page, 'next'));
    await page.reload();
    await screenAt(page, 'next', left);
    await open('fixture/round-sheet.html');
    await open(`${CANVAS}#last`);
    await at('last');
  },
  async 'a canvas too big to read whole opens on its first group; Shift+1 still shows all of it'({ page, base }) {
    const named = () =>
      page.locator('[data-canvas]').evaluate((c) => {
        const r = c.getBoundingClientRect();
        return [...c.querySelectorAll('.lab-screen figcaption a')]
          .filter((/** @type {any} */ a) => {
            const b = a.getBoundingClientRect();
            return (
              a.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && b.left > r.left && b.left < r.right && b.top > r.top && b.bottom < r.bottom
            );
          })
          .map((a) => a.textContent);
      });
    for (const [width, height] of [
      [1440, 900],
      [390, 844], // not even the first group fits: it starts at its first screen
    ]) {
      await page.setViewportSize({ width, height });
      await page.goto('about:blank');
      await page.goto(`${base}/fixture/round-many.html`, { waitUntil: 'commit' });
      await page.locator('[data-canvas][data-ready]').waitFor();
      const names = await settled(named);
      assert.equal(names[0], 'Screen 1', `${width} px: the names in view are ${names}`);
      assert.ok(width < 1000 || names.length === 10, `${width} px: the names in view are ${names}`);
    }
    await page.keyboard.press('Shift+Digit1');
    await until(
      'all of it is shown',
      () => zoom(page),
      (z) => z < 5,
    );
  },
  async 'after an edit adds a group before it, a reload shows the same screen at the same place'({ page, base, open }) {
    const name = `round-edited-${base.startsWith('file:') ? 'file' : 'http'}.html`;
    const pages = join(root, '.dev', `fixture-${args.engine}`, 'dist', 'fixture');
    const file = join(pages, name);
    const html = readFileSync(join(pages, 'index.html'), 'utf8');
    writeFileSync(file, html);
    await open(`fixture/${name}#last`);
    await settled(() => box(page, 'last'));
    await page.locator('[data-canvas-tools] [data-canvas-action="out"]').click();
    const left = await settled(() => box(page, 'last'));
    const [group] = /<section class="?lab-group[\s\S]*?<\/section>/.exec(html) ?? [];
    assert.ok(group);
    const added = group.replace(/ id=("[^"]*"|[^\s>]+)/g, '').replace(/screen-(start|next)/g, 'screen-scripted');
    writeFileSync(
      file,
      html.replace(group, () => added + added + group),
    );
    await page.reload();
    assert.equal(await page.locator('.lab-group').count(), 4);
    await screenAt(page, 'last', left);
  },
  async 'a screen of another section, opened from a page, steps through that page and leads back to it'({ page, base, open }) {
    await open('fixture/round-beside.html');
    await page.locator('#frame-hello figcaption a').first().click();
    await page.waitForURL(/emails\/screen-hello/);
    const count = (/** @type {string} */ now) =>
      until(
        `it says ${now}`,
        () => page.locator('.lab-steps-count').textContent(),
        (s) => s === now,
      );
    await count('1 of 2');
    await page.keyboard.press('ArrowRight');
    await count('2 of 2');
    if (base.startsWith('http')) {
      // on file:// the address can't follow
      await page.waitForURL(/fixture\/screen-both-2/);
      await page.reload();
      await count('2 of 2');
    }
    await page.keyboard.press('Escape');
    await page.waitForURL(/fixture\/round-beside/);
  },
  async 'a sheet opens at its #link and comes back where it was left: reload, Gallery, Back'({ page, open }) {
    const top = () => page.locator('[data-lab-sheet]').evaluate((s) => Math.round(s.scrollTop));
    const titleAt = (/** @type {string} */ id) => page.locator(`#${id}`).evaluate((s) => Math.round(s.getBoundingClientRect().top));
    await open('fixture/round-sheet.html#second');
    await until(
      'the section is at the top',
      () => titleAt('second'),
      (y) => y > 50 && y < 150,
    );
    await page.evaluate(`document.querySelector('[data-lab-sheet]').scrollTop = 1500`);
    const back = (/** @type {string} */ how) =>
      until(
        `the sheet is where it was after ${how}`,
        () => settled(top),
        (y) => y === 1500,
      );
    await page.reload();
    await page.waitForLoadState();
    await back('a reload');
    const openScreen = async () => {
      await page.locator('#third .lab-screen figcaption a').evaluate((/** @type {any} */ a) => a.click());
      await page.locator('.lab-viewer').waitFor();
    };
    await openScreen();
    await page.locator('[data-lab-gallery]').click();
    await page.waitForURL(/round-sheet(\.html)?$/);
    await back('Gallery');
    await openScreen();
    await page.goBack();
    await back('Back');
    await open('fixture/round-sheet.html#last');
    await until(
      'a slug opens it at that screen',
      () => page.locator('#second iframe').boundingBox(),
      (r) => r.y > 50 && r.y < 250,
    );
  },
  async 'full screen steps through the page’s screens with → and ←, from inside a screen too; Escape goes back to the same view'({ page, base, open }) {
    await open(CANVAS);
    await page.locator('[data-canvas-tools] [data-canvas-action="in"]').click();
    const left = await settled(() => box(page, 'start'));
    await page.locator('#frame-start figcaption a').evaluate((/** @type {any} */ a) => a.click());
    const inside = page.frameLocator('.lab-viewer iframe');
    const shows = async (/** @type {string} */ name, /** @type {string} */ count) => {
      await until(`${name} is shown, ${count}`, async () => {
        const seen = [
          await inside.locator('h1').textContent(),
          await page.locator('.lab-viewer-title').textContent(),
          await page.locator('.lab-steps-count').textContent(),
        ];
        return seen.join() === [name, name, count].join();
      });
      await inside.locator('.lab-scroll-layer').waitFor({ state: 'attached' }); // its scripts have run
    };
    await shows('Start', '1 of 4');
    await page.keyboard.press('ArrowLeft'); // there is none before it
    await page.keyboard.press('ArrowRight');
    await shows('Next', '2 of 4');
    assert.equal(await page.locator('[data-lab-reset].lab-btn-alert').count(), 0);
    if (base.startsWith('http')) assert.match(page.url(), /screen-next(\.html)?$/);
    await inside.getByText('Not designed yet').click(); // focus goes into the screen
    await page.keyboard.press('ArrowLeft');
    await shows('Start', '1 of 4');
    // a field, and a control the keyboard reached, keep their keys
    await inside.getByLabel('Name').fill('Ada');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Escape');
    await inside.getByLabel('Name').press(`Shift+${TAB}`);
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(200);
    await shows('Start', '1 of 4');
    await inside.locator('h1').click();
    await page.keyboard.press('ArrowRight');
    await shows('Next', '2 of 4');
    await page.getByRole('button', { name: 'Previous screen' }).click();
    await shows('Start', '1 of 4');
    // three quick presses, the load of an earlier screen arriving among them
    await page.evaluate(`{
      const right = () => dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
      right();
      right();
      document.querySelector('.lab-viewer iframe').dispatchEvent(new Event('load'));
      right();
    }`);
    await shows('Scripted', '4 of 4');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Escape');
    await page.waitForURL(/fixture\/(index(\.html)?)?$/);
    await screenAt(page, 'start', left);
  },
  async '?present shows only the screen, and stays while stepping and clicking through'({ page, base, open }) {
    const inside = page.frameLocator('.lab-viewer iframe');
    const only = async (/** @type {string} */ name) => {
      await until(`${name} is shown`, async () => (await inside.locator('h1').textContent()) === name);
      assert.equal(await page.locator('.lab-bar').isVisible(), false);
      assert.equal(await page.locator('.lab-viewer-title').isVisible(), false);
      await until('no hotspots', async () => (await inside.locator('html').getAttribute('data-lab-hotspots')) === 'off');
      if (base.startsWith('http')) assert.match(page.url(), /\?present$/);
    };
    await open(CANVAS);
    await page.locator('#frame-start figcaption a').evaluate((/** @type {any} */ a) => a.click());
    await page.getByRole('button', { name: 'Present' }).click();
    await only('Start');
    await inside.getByText('Next').click();
    await only('Next');
    await page.keyboard.press('ArrowRight');
    await only('Last');
    if (base.startsWith('http')) {
      await page.reload();
      await only('Last');
    }
    // where the screen fills the page, a link carries it along
    await page.setViewportSize({ width: 390, height: 844 });
    await open('fixture/screen-start.html?present');
    assert.equal(await page.locator('.lab-bar').isVisible(), false);
    await page.getByText('Next').click();
    await page.waitForURL(/screen-next(\.html)?\?present$/);
    assert.equal(await page.locator('.lab-bar').isVisible(), false);
  },
  async 'on a phone the controls are one button that covers nothing of the screen, and step through too'({ page, open }) {
    await page.setViewportSize({ width: 390, height: 844 });
    await open('fixture/screen-kit.html');
    await page.locator('.lab-bar--folded').waitFor();
    assert.deepEqual(await covered(page), []);
    const more = page.getByRole('button', { name: 'Lab controls' });
    const [size, nav] = [await more.boundingBox(), await page.locator('nav').boundingBox()];
    assert.ok(size && size.width >= 44 && size.height >= 44, JSON.stringify(size));
    assert.ok(nav && size.y + size.height <= nav.y, 'it stays in the strip of the status bar');
    await open(CANVAS);
    await page.locator('#frame-last figcaption a').evaluate((/** @type {any} */ a) => a.click());
    await page.locator('.lab-bar--folded').waitFor();
    await more.click();
    const wide = await page
      .locator('.lab-bar, .lab-bar *')
      .evaluateAll((all) => all.filter((e) => e.getBoundingClientRect().right > 390 || e.getBoundingClientRect().left < 0).length);
    assert.equal(wide, 0, 'every control is inside the window');
    await page.getByRole('button', { name: 'Previous screen' }).click();
    await page.waitForURL(/screen-next(\.html)?$/);
    await page.locator('.lab-bar--folded').waitFor();
    await page.getByRole('button', { name: 'Lab controls' }).click();
    await page.getByText('‹ Gallery').click();
    await page.waitForURL(/fixture\/(index(\.html)?)?$/);
  },
  async 'a screen’s name label copies a link to it'({ page, open }) {
    await page.addInitScript(`Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t) => { window.copied = t; } } })`);
    await open(`${CANVAS}#last`);
    await settled(() => box(page, 'last'));
    await page.locator('#frame-last iframe').hover();
    await page.locator('#frame-last [data-copy-link]').click();
    await until('it says so', () => page.locator('#frame-last [data-copy-link]', { hasText: 'Copied' }).count());
    assert.match(await page.evaluate('window.copied'), /\/fixture\/(index\.html)?#frame-last$/);
    await open('fixture/round-sheet.html');
    await page.locator('#third .lab-screen iframe').hover();
    await page.locator('#third [data-copy-link]').click();
    assert.match(await until('copied', () => page.evaluate('window.copied')), /round-sheet(\.html)?#next$/);
  },
  async 'Alt-click copies a reference to the element and does nothing else; a field keeps it, a drag stays a drag'({ page, open, screen }) {
    await page.addInitScript(`Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t) => { window.copied = t; } } })`);
    await open(CANVAS);
    const start = await screen('start');
    const copied = () => start.evaluate('window.copied');
    await start.getByText('Toggle').click({ modifiers: ['Alt'] });
    assert.match(await until('copied', copied), /^src\/fixture\/screen-start\.html › <button class="block h-11"> "Toggle" · \d+×44 at \d+,\d+$/);
    await until('the canvas says so', () => page.locator('.lab-cited', { hasText: 'screen-start.html' }).count());
    assert.equal(await start.getByText('Toggle').getAttribute('aria-pressed'), 'false');
    await start.getByText('Large').click({ modifiers: ['Alt'] });
    assert.match(await until('copied', copied), /"Large" · .* in <div role="radiogroup" aria-label="Size">$/);
    await start.getByText('Next', { exact: true }).click({ modifiers: ['Alt'] });
    assert.match(await until('copied', copied), /<a class="block h-11"> "Next"/);
    assert.equal(await start.locator('h1').textContent(), 'Start');

    await start.evaluate(`window.copied = ''`);
    const name = start.getByLabel('Name');
    await name.click({ modifiers: ['Alt'] });
    await page.keyboard.type('Ada');
    assert.equal(await name.inputValue(), 'Ada');
    const r = /** @type {any} */ (await start.getByText('Toggle').boundingBox());
    await page.keyboard.down('Alt');
    await page.mouse.move(r.x + 5, r.y + r.height - 2);
    await page.mouse.down();
    await page.mouse.move(r.x + 5, r.y + 2, { steps: 4 });
    await page.mouse.up();
    await page.keyboard.up('Alt');
    assert.ok((await start.evaluate('document.scrollingElement.scrollTop')) > 5);
    assert.equal(await copied(), '');
  },
  async 'a page of 100 screens: those far away are unloaded, and come back as they were left'({ page, open }) {
    const live = () => page.locator('.lab-screen iframe:not([data-lab-resting])').count();
    const resting = (/** @type {string} */ slug) => page.locator(`#frame-${slug} iframe`).evaluate((f) => f.hasAttribute('data-lab-resting'));
    const body = (/** @type {string} */ slug) => page.frameLocator(`#frame-${slug} iframe`).locator('body');
    const go = async (/** @type {string} */ slug) => {
      await page.evaluate((hash) => (document.location.hash = hash), `frame-${slug}`);
      await until(`${slug} opens`, () => body(slug).locator('h1').textContent());
    };
    await open('fixture/round-many.html');
    await go('n1');
    const steps = await page.evaluate('history.length');
    await body('n1').evaluate((b) => b.setAttribute('data-old', ''));
    await until('the one beside it is there', () => body('n2').locator('h1').textContent());
    await page.locator('#frame-n2 [data-reset]').evaluate((b) => b.classList.add('lab-btn-alert')); // somebody has changed it
    await go('n60');
    await until('the first one is unloaded', () => resting('n1'));
    assert.equal(await resting('n2'), false, 'one that was changed is not');
    assert.ok((await live()) <= 26, `${await live()} live`);
    await go('n1');
    assert.equal(await body('n1').getAttribute('data-old'), null, 'it is loaded anew');
    assert.equal(await page.locator('#frame-n1 .lab-btn-alert').count(), 0, 'and its reset is not lit');
    assert.equal(await page.evaluate('history.length'), Number(steps) + 2, 'only the links are steps of the history');
    // where no pictures are made, a page zoomed out shows every screen itself
    await page.locator('[data-canvas-action="fit"]').click();
    await everyScreenInView(page, 'iframe:not([data-lab-resting])');
  },
  async 'find: a key, part of a name and Enter go to it, on a canvas of 100 screens, from inside a screen, from a sheet, and again'({
    page,
    base,
    open,
    screen,
  }) {
    const field = page.locator('.lab-find input');
    const inMiddle = (/** @type {string} */ slug) =>
      until(`${slug} is in the middle of the canvas`, async () => {
        const [r, c] = [await box(page, slug), await page.locator('[data-canvas]').boundingBox()];
        return r && c && r.height > c.height * 0.6 && Math.abs(r.x + r.width / 2 - c.x - c.width / 2) < 150;
      });
    const find = async (/** @type {string} */ key, /** @type {string} */ name) => {
      const focused = () => field.evaluate((i) => i.ownerDocument.activeElement === i);
      await page.keyboard.press(key);
      await until(`the box is open and has the keys, for ${name}`, focused);
      await page.keyboard.type(name);
      await page.locator('.lab-find [aria-selected="true"]', { hasText: new RegExp(name, 'i') }).waitFor();
      await page.keyboard.press('Enter');
    };
    await page.goto(`${base}/fixture/round-many.html`, { waitUntil: 'commit' }); // not until its 100 screens are in
    await page.locator('.lab-page:has(dialog.lab-find) [data-canvas][data-ready]').waitFor();
    await find('/', 'screen 87');
    await inMiddle('n87');
    // from there to a screen on another page, which opens at it
    await find('Control+k', 'scripted');
    await page.waitForURL(/#frame-scripted$/);
    await inMiddle('scripted');
    // with focus in a screen; and to a page seen before
    const scripted = await screen('scripted');
    await until('the screen hands its keys to the canvas', () =>
      scripted.evaluate(
        `!document.body.dispatchEvent(new KeyboardEvent('keydown', { key: '!', code: 'Digit1', shiftKey: true, bubbles: true, cancelable: true }))`,
      ),
    );
    await settled(() => box(page, 'scripted')); // a click while the canvas still glides lands beside the screen
    await scripted.locator('label').click();
    await find('/', 'screen 12');
    await page.waitForURL(/round-many(\.html)?#frame-n12$/, { waitUntil: 'commit' });
    await inMiddle('n12');
    // the same one again, after moving away
    await page.keyboard.press('Shift+Digit1');
    await until(
      'the canvas is fitted',
      () => settled(() => box(page, 'n12')),
      (r) => r.height < 100,
    );
    await find('/', 'screen 12');
    await inMiddle('n12');

    await page.setViewportSize({ width: 1800, height: 900 }); // wide enough for the sheet not to zoom: Playwright misses then
    await open('fixture/round-sheet.html');
    await page.frameLocator('.lab-screen iframe >> nth=0').locator('.lab-scroll-layer').waitFor({ state: 'attached' });
    await page.waitForTimeout(200); // the sheet has answered the screen
    await page.frameLocator('.lab-screen iframe >> nth=0').getByText('Toggle').click();
    await find('/', 'third');
    await until(
      'the sheet is at the section',
      () => page.locator('#third').boundingBox(),
      (r) => r.y > 40 && r.y < 160,
    );
    await find('/', 'screen 30');
    await page.waitForURL(/round-many(\.html)?#frame-n30$/, { waitUntil: 'commit' });
  },
  async 'the find box opens from the header at any width; typing in a screen’s field does not open it'({ page, open, screen }) {
    const isOpen = () => page.locator('dialog.lab-find[open]').count();
    await open(CANVAS);
    const start = await screen('start');
    await start.getByLabel('Name').click();
    await page.keyboard.type('a/b');
    assert.equal(await start.getByLabel('Name').inputValue(), 'a/b');
    assert.equal(await isOpen(), 0);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('[data-lab-find]').click();
    const r = /** @type {any} */ (await page.locator('.lab-find').boundingBox());
    assert.ok(r.x >= 0 && r.x + r.width <= 390, `the box spans ${r.x} to ${r.x + r.width}`);
    await page.locator('.lab-find [role="option"]', { hasText: 'Two' }).first().click();
    await page.waitForURL(/#Two$|#group-two$/);
    assert.equal(await isOpen(), 0);
  },
  async 'a sheet lists its sections; a click goes to one; the list and the address follow the scroll'({ page, open }) {
    await open('fixture/round-long.html');
    const rows = page.locator('[data-canvas-toc] button');
    assert.deepEqual(
      await rows.evaluateAll((all) => all.map((b) => b.firstElementChild?.textContent)),
      Array.from({ length: 11 }, (_, i) => `Part ${i + 1}`),
    );
    const at = (/** @type {number} */ n) =>
      until(
        `section ${n} is marked and in the address`,
        () => page.evaluate(`[document.querySelector('[data-canvas-toc] [aria-current]').textContent, location.hash].join()`),
        (now) => now === `Part ${n}1,#s${n}`,
      );
    const top = (/** @type {number} */ n) =>
      page.evaluate(`document.getElementById('s${n}').getBoundingClientRect().top - document.querySelector('[data-lab-sheet]').getBoundingClientRect().top`);
    await rows.nth(6).click();
    await until(
      'section 7 is at the top',
      () => top(7),
      (y) => y >= 0 && y < 60,
    );
    await at(7);
    await page.evaluate(`document.getElementById('s3').scrollIntoView()`);
    await at(3);
    // the same row again, after moving on inside its section: the address already says so
    await page.evaluate(`document.querySelector('[data-lab-sheet]').scrollTop += 200`);
    await rows.nth(2).click();
    await until(
      'section 3 is at the top again',
      () => top(3),
      (y) => y >= 0 && y < 60,
    );
    await page.evaluate(`document.querySelector('[data-lab-sheet]').scrollTop = 1e6`);
    await at(11);
    // several short sections in one window: the one asked for is the one marked, until somebody scrolls on
    await page.addStyleTag({ content: '.lab-board { height: 90px !important }' });
    for (const n of [10, 8, 9]) {
      await rows.nth(n - 1).click();
      await page.waitForTimeout(400); // the address follows a rest of 200 ms
      await at(n);
    }
    await page.evaluate(`document.querySelector('[data-lab-sheet]').scrollTop = 0`);
    await at(1);
    await open('fixture/round-sheet.html#last');
    await page.waitForTimeout(400);
    assert.match(page.url(), /#last$/); // a link to a screen stays what it was
  },
  async 'a sheet scrolls under a screen'({ page, open }) {
    await open('fixture/round-sheet.html');
    const frame = page.locator('.lab-screen iframe').first();
    const r = /** @type {any} */ (await settled(() => frame.boundingBox()));
    await page.frameLocator('.lab-screen iframe >> nth=0').locator('h1').waitFor();
    await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2);
    await page.mouse.wheel(0, 200);
    await until(
      'the sheet scrolls',
      () => page.locator('[data-lab-sheet]').evaluate((s) => s.scrollTop),
      (y) => y > 100,
    );
  },
  async 'the Motion control shows where something moves, and slows it: what runs, and what starts later'({ page, open, screen }) {
    const drivers = () => page.evaluate(`[...document.querySelectorAll('iframe')].filter((f) => f.contentWindow.Lab?.motion?.handle).length`);
    await open(CANVAS);
    await screen('start');
    await page.waitForLoadState();
    const none = page.getByRole('button', { name: 'No motion' });
    await none.waitFor();
    assert.equal(await none.isDisabled(), true, 'nothing moves, nothing to press');
    await open(MOTION);
    const moving = await screen('moving');
    await page.locator('.lab-motion-button:enabled').waitFor();
    const readable = await page.evaluate(`!!document.querySelector('iframe').contentDocument`);
    if (readable) assert.equal(await drivers(), 0, 'nothing is driven until it is asked for');
    await motionMenu(page, 'rate', '0.25');
    await moving.getByText('Toggle').click();
    await until(
      'all but the one that follows scrolling run at 0.25×',
      () => ratesOf(moving),
      (r) => r === 'enter 0.25, follow 1, translate 0.25',
    );
    await until('it says what it cannot slow', async () => {
      const said = await page.locator('.lab-motion-notes').textContent();
      return said?.includes('1 screen has animations that follow scrolling') && said.includes('1 screen is moved by a script');
    });
    // a screen that opens later gets the speed too, and so does the transition between the two
    await moving.locator('a').first().click();
    await until(
      'the next screen is slowed',
      async () => ratesOf(await screen('moving')),
      (r) => /^turn 0\.25/.test(r),
    );
    await page.reload();
    await until('the speed is remembered', () => page.getByRole('button', { name: 'Motion · 0.25×' }).count());
  },
  async 'the full-screen transport holds a screen at a moment, plays, replays, and leaves scrolling alone'({ page, open }) {
    await open('fixture/screen-moving.html');
    const inside = page.frameLocator('.lab-viewer iframe');
    const places = () =>
      inside.locator('body').evaluate((body) =>
        ['enter', 'late', 'held', 'follow']
          .map((name) => {
            const el = body.querySelector(`[data-${name}]`);
            return el && Math.round(parseFloat(body.ownerDocument.defaultView?.getComputedStyle(el).translate ?? '') || 0);
          })
          .join(),
      );
    const clock = () => page.locator('.lab-motion output').textContent();
    await until('the whole timeline is there', clock, (t) => t === '0.40 / 0.40 s');
    await page.getByLabel('Time').fill('300');
    await until('it is held at 300 ms', places, (p) => p === '50,100,200,0');
    await inside.locator('body').evaluate((b) => void (b.ownerDocument.scrollingElement ?? b).scrollTo(0, 10000));
    await until('the scroll-driven one still follows', places, (p) => p === '50,100,200,100');
    await page.getByRole('button', { name: 'Play', exact: true }).click();
    await until('it plays to the end', places, (p) => p === '0,0,200,100');

    // pointing at something is no new timeline, a toggle is
    await inside.locator('body').evaluate((b) => void (b.ownerDocument.scrollingElement ?? b).scrollTo(0, 0));
    await inside.getByText('Point at me').hover();
    await page.waitForTimeout(200);
    await page.getByRole('button', { name: 'Replay' }).click();
    await until('the opening replays', clock, (t) => /^0\.[0-3]\d \/ 0\.40 s$/.test(t));
    await until('to its end', clock, (t) => t === '0.40 / 0.40 s');
    await inside.getByText('Toggle').click();
    await page.getByLabel('Time').fill('100');
    const chip = () => inside.getByText('Toggle').evaluate((b) => b.ownerDocument.defaultView?.getComputedStyle(b).translate);
    await until('the toggle is held a quarter of its way', chip, (t) => t === '25px');

    await page.addInitScript(`Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t) => { window.copied = t; } } })`);
    await open('fixture/screen-moving.html');
    await until('the timeline is back', clock, (t) => t === '0.40 / 0.40 s');
    await page.locator('.lab-motion-button').click();
    await page.getByRole('button', { name: 'Copy timings' }).click();
    const copied = JSON.parse(await until('copied', () => page.evaluate('window.copied')));
    const late = copied.animations.find((/** @type {any} */ a) => a.delay === 200);
    assert.deepEqual([late.name, late.duration, late.easing, late.fill], ['enter', 200, 'linear', 'both']);

    for (const width of [1440, 800]) {
      await page.setViewportSize({ width, height: 800 });
      const [device, transport, back] = await settled(() =>
        Promise.all(['.lab-viewer-device', '.lab-motion-transport', '[data-lab-gallery]'].map((q) => page.locator(q).boundingBox())),
      );
      assert.ok(transport.y + transport.height <= device.y || transport.y >= device.y + device.height, `the transport covers the device at ${width} px`);
      assert.ok(transport.x > 0 && transport.x + transport.width < width && (transport.x > back.x + back.width || transport.y > back.y + back.height));
    }
    await open('fixture/screen-moving.html?bare');
    await page.waitForLoadState();
    assert.equal(await page.locator('.lab-motion').count(), 0);
  },
  async 'full screen, the controls and the transport never lie over each other'({ page, open }) {
    await open(MOTION);
    await page.locator('#frame-moving figcaption a').first().click();
    await page.locator('.lab-bar .lab-motion').waitFor();
    await page.locator('.lab-steps-count').waitFor();
    const color = await page.locator('[data-lab-gallery]').evaluate((a) => a.ownerDocument.defaultView?.getComputedStyle(a).color);
    assert.notEqual(color, 'rgb(200, 0, 0)', 'a design’s own link color stays out of the bar');
    for (const width of [1600, 1400, 1399, 1200, 1000, 760]) {
      await page.setViewportSize({ width, height: 860 });
      const crossed = () =>
        page.locator('.lab-bar').evaluate((bar) => {
          const boxes = [...bar.children].map((e) => e.getBoundingClientRect()).filter((r) => r.width);
          return boxes.some((a, i) => boxes.slice(i + 1).some((b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom));
        });
      // settled: the transport is placed on the window's resize event, which may come after the new size
      assert.equal(await settled(crossed), false, `${width} px`);
    }
  },
  async 'the transport keeps clear of a long bar: steps, Mode and the devices'({ page, open }) {
    await open('fixture/round-both.html');
    await page.locator('#frame-both-1 figcaption a').first().click();
    await page.locator('.lab-steps-count').waitFor();
    const inside = page.frameLocator('.lab-viewer iframe').locator('body');
    await inside.locator('h1').waitFor();
    await inside.evaluate((b) =>
      b.insertAdjacentHTML(
        'beforeend',
        '<style>@keyframes turn { to { rotate: 360deg; } }</style><i style="display: block; animation: turn 2s linear infinite">o</i>',
      ),
    );
    await page.locator('.lab-motion-transport').waitFor();
    for (const width of [1280, 1400, 1440, 1512, 1600, 1720, 2200]) {
      await page.setViewportSize({ width, height: 860 });
      const [bar, motion, device] = await settled(() =>
        page.evaluate(
          `['.lab-bar > button:last-of-type', '.lab-motion', '.lab-viewer-device'].map((q) => document.querySelector(q).getBoundingClientRect().toJSON())`,
        ),
      );
      assert.ok(motion.left > bar.right || motion.top > bar.bottom, `over the bar at ${width} px`);
      assert.ok(motion.bottom <= device.top || motion.top >= device.bottom, `over the device at ${width} px`);
    }
  },
  async 'Escape leaves full screen from the scrubber, whose arrows stay its own'({ page, open }) {
    await open(MOTION);
    await page.locator('#frame-moving figcaption a').first().click();
    const slider = page.getByLabel('Time');
    await until(
      'the timeline is there',
      () => page.locator('.lab-motion output').textContent(),
      (t) => t === '0.40 / 0.40 s',
    );
    await slider.focus();
    await page.keyboard.press('ArrowLeft');
    await until(
      'the slider moved',
      () => slider.inputValue(),
      (v) => Number(v) < 400,
    );
    assert.match(page.url(), /screen-moving/);
    await page.keyboard.press('Escape');
    await page.waitForURL(/round-motion/);
  },
  async 'a page marked for replay plays a screen’s opening when it comes into view, and leaves a screen in use alone'({ page, open, screen }) {
    await page.setViewportSize({ width: 700, height: 900 }); // one screen at a time
    await open(`${MOTION}#frame-looping`);
    await screen('looping');
    const moving = await screen('moving');
    await page.waitForLoadState();
    await page.waitForTimeout(2000); // what is in view counts once the page has stood still (motion/host.js)
    await until('the opening is over, unseen', () =>
      moving.evaluate(`document.getAnimations().every((a) => a.animationName !== 'enter' || a.currentTime >= 400 || a.playState === 'paused')`),
    );
    const starts = `window.starts = []; document.addEventListener('animationstart', (e) => e.animationName === 'enter' && window.starts.push(e.target.textContent), true)`;
    await moving.evaluate(starts);
    await page.evaluate(`location.hash = 'frame-moving'`);
    await until(
      'it plays from the start',
      () => moving.evaluate('window.starts.join()'),
      (s) => /Enters/.test(s) && /Later/.test(s),
    );
    // away and back, with its reset lit: nothing replays, nothing reloads
    await moving.getByText('Toggle').click();
    await until('its reset is lit', async () => (await lit(page)).includes('moving'));
    await moving.evaluate('window.starts = []');
    await (await screen('looping')).evaluate('window.here = true'); // the frame of now: it may have opened again already
    await page.evaluate(`location.hash = 'frame-looping'`);
    // the other one is drawn by a script, which only a reload replays
    await until('a scripted screen opens again', async () => !(await (await screen('looping')).evaluate('window.here').catch(() => true)));
    await page.evaluate(`location.hash = 'frame-moving'`);
    await page.waitForTimeout(1000);
    assert.deepEqual(await moving.evaluate('window.starts'), []);
    assert.equal(await moving.getByText('Toggle').getAttribute('aria-pressed'), 'true');
  },
  async 'a design’s own transition between two screens runs on a canvas and full screen'({ page, base, open }) {
    if (args.engine === 'webkit' && base.startsWith('file:')) return; // WebKit has none between two files
    await page.addInitScript(`addEventListener('pagereveal', (e) => { window.crossed = !!e.viewTransition; })`);
    for (const [path, frame] of [
      [MOTION, '#frame-moving iframe'],
      ['fixture/screen-moving.html', '.lab-viewer iframe'],
    ]) {
      await open(path);
      const inside = page.frameLocator(frame);
      await inside.locator('[data-hero]').click();
      await until(path, () => inside.locator('h1', { hasText: 'Looping' }).evaluate((h) => /** @type {any} */ (h.ownerDocument.defaultView).crossed));
    }
    await page.waitForTimeout(1000); // the transition is over
    await until(
      'the loop of the new screen is the timeline',
      () => page.locator('.lab-motion output').textContent(),
      (t) => / 2\.00 s$/.test(t),
    );
  },
  async 'shot measures and pictures a screen at the end of what moves'({ page, base }) {
    const browser = /** @type {import('playwright-core').Browser} */ (page.context().browser());
    const [a, b] = [await shoot(browser, base, { page: 'fixture/screen-moving.html' }), await shoot(browser, base, { page: 'fixture/screen-moving.html' })];
    assert.deepEqual(
      a.problems.filter((p) => /overflow/.test(p)),
      [],
      'an opening from 200 px beside is no overflow',
    );
    assert.equal((await comparePictures(page, a.png, b.png)).share, 0);
  },
  async 'shot reports what is broken on a screen, and nothing that is fine'({ page, base }) {
    const browser = /** @type {import('playwright-core').Browser} */ (page.context().browser());
    const { problems } = await shoot(browser, base, { page: 'fixture/screen-broken.html' });
    const expected = [
      /^page error: broken on purpose/,
      /^overflow: <div#wide.* 600px wide.*main/,
      /^overflow: the text "Donau/,
      /^broken image: .*"A picture"/,
      /^small target: .*"Close" is 20×20/,
    ];
    assert.equal(problems.length, expected.length, problems.join(' | '));
    expected.forEach((e, i) => assert.match(problems[i], e));
  },
  async 'shot takes the screen at the size its page gives, without the lab bar'({ page, base }) {
    const browser = /** @type {import('playwright-core').Browser} */ (page.context().browser());
    const size = (/** @type {Buffer} */ png) => [png.readUInt32BE(16), png.readUInt32BE(20)]; // a PNG's header
    const { png } = await shoot(browser, base, { page: 'fixture/screen-tablet.html' });
    assert.deepEqual(size(png), [820 * 2, 1180 * 2]);
    const { png: share } = await shoot(browser, base, { page: 'fixture/screen-share.html' });
    assert.deepEqual(size(share), [1200 * 2, 630 * 2]);
    const whole = await shoot(browser, base, { page: 'fixture/screen-start.html' }, { full: true });
    assert.ok(size(whole.png)[1] > 1200 * 2);
  },
  async 'diff sees a changed word, and no difference between two pictures of one screen'({ page, base }) {
    const browser = /** @type {import('playwright-core').Browser} */ (page.context().browser());
    const take = async (/** @type {string} */ key) => (await shoot(browser, base, { page: key })).png;
    const [now, again, before] = await Promise.all(
      ['fixture/screen-next.html', 'fixture/screen-next.html', 'releases/round-1/fixture/screen-next.html'].map(take),
    );
    const tab = await browser.newPage();
    try {
      assert.equal((await comparePictures(tab, now, again)).share, 0);
      const { share } = await comparePictures(tab, before, now);
      assert.ok(share > 0 && share < 0.1, `only the button's word differs: ${share}`);
    } finally {
      await tab.close();
    }
  },
  async 'shot takes a screen in a theme mode it has, and names the modes when it has no such one'({ page, base }) {
    const browser = /** @type {import('playwright-core').Browser} */ (page.context().browser());
    const themed = { page: 'fixture/screen-themed.html' };
    const { png: light } = await shoot(browser, base, themed, { mode: 'light' });
    const { png: dark } = await shoot(browser, base, themed, { mode: 'dark' });
    assert.notDeepEqual(dark, light);
    await assert.rejects(shoot(browser, base, themed, { mode: 'dusk' }), /no theme mode "dusk".*light, dark/);
    await assert.rejects(shoot(browser, base, { page: CANVAS }, { mode: 'dark' }), /--mode is for screens/);
  },
  async 'export writes the files the markup names, at their exact sizes'({ page, base, lab }) {
    if (args.engine !== 'chromium') return; // the command always runs in Chromium
    const out = join(lab, 'exports', base.startsWith('file:') ? 'file' : 'http');
    const written = await exportAssets(/** @type {import('playwright-core').Browser} */ (page.context().browser()), base, join(lab, 'dist'), out);
    assert.deepEqual(
      written.flatMap((w) => w.problems),
      [],
    );
    const read = (/** @type {string} */ file) => readFileSync(join(out, 'fixture', file));
    const info = (/** @type {string} */ file) => Object.values(pngInfo(read(file)));
    for (const [file, size] of /** @type {[string, number][]} */ ([
      ['heart.png', 96],
      ['heart@2x.png', 192],
      ['heart@3x.png', 288],
    ]))
      assert.deepEqual(info(file), [size, size, true], file);
    assert.deepEqual(info('app-1024.png'), [1024, 1024, false]); // the stores refuse an icon with transparency
    assert.deepEqual(info('share.png').slice(0, 2), [1200, 630]);
    const ico = read('favicon.ico');
    assert.deepEqual([ico.readUInt16LE(2), ico.readUInt16LE(4)], [1, 3]);
    const inside = [0, 1, 2].map((i) => ico.subarray(ico.readUInt32LE(6 + i * 16 + 12)));
    assert.deepEqual(
      inside.map((png) => pngInfo(png).width),
      [16, 32, 48],
    );
    const svg = read('heart.svg').toString();
    assert.doesNotMatch(svg, /class=|currentColor|var\(|data-/);
    assert.deepEqual(Object.values(pngInfo(readFileSync(join(out, 'brand', 'wordmark.png')))), [358, 88, true]); // as wide as it is drawn, not as its tile
    const picture = readFileSync(join(out, 'store', 'first.png'));
    assert.deepEqual(Object.values(pngInfo(picture)), [1320, 2868, false]);

    // what stands around it is not in it: no checker under the drawing, no guide over the artboard
    const corner = await page.evaluate(
      async ([heart, app, live]) => {
        const at = async (/** @type {string} */ data, /** @type {[number, number]} */ [x, y]) => {
          const image = new Image();
          image.src = `data:image/png;base64,${data}`;
          await image.decode();
          const canvas = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height });
          const context = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
          context.drawImage(image, 0, 0);
          return [...context.getImageData(x, y, 1, 1).data];
        };
        const rows = Array.from({ length: 28 }, (_, i) => i * 100);
        return {
          screen: await at(live, [30, 200]),
          edge: await Promise.all(rows.map((y) => at(live, [1311, y]))),
          heart: await at(heart, [95, 0]),
          corner: await at(app, [2, 2]),
          middle: await at(app, [512, 512]),
          beside: await at(app, [60, 300]),
        };
      },
      [read('heart.png'), read('app-1024.png'), picture].map((b) => b.toString('base64')),
    );
    assert.equal(corner.heart[3], 0);
    assert.deepEqual(corner.middle, [255, 255, 255, 255]);
    assert.deepEqual(corner.corner, corner.beside);
    // a live screen in a picture: loaded, what enters has entered, no scroll indicator at its edge
    assert.deepEqual(corner.edge, Array(28).fill(corner.edge[0]));
    assert.notDeepEqual(corner.screen, corner.edge[0]);
  },
  async 'shot zooms to a group, and names the groups when there is no such one'({ page, base }) {
    const browser = /** @type {import('playwright-core').Browser} */ (page.context().browser());
    const { png: all } = await shoot(browser, base, { page: CANVAS });
    const { png: one } = await shoot(browser, base, { page: CANVAS, group: 'Two' });
    assert.notDeepEqual(one, all);
    await assert.rejects(shoot(browser, base, { page: CANVAS, group: 'Nowhere' }), /no group "Nowhere".*"One", "Two"/);
  },

  // ---- releases: the test lab has Round 1 (approved except Last) and Round 2 (Next's button renamed; waiting)
  async 'each screen of a canvas says where it stands'({ page, open }) {
    await open(CANVAS);
    const said = (/** @type {string} */ slug) => page.locator(`#frame-${slug} .lab-status`).textContent();
    assert.deepEqual([await said('start'), await said('next'), await said('last')], ['In review', 'In review', 'Changes asked']);
  },
  async 'a frozen screen keeps its words after the live screen changed, and says which release it is'({ page, open }) {
    const button = () => page.frameLocator('.lab-viewer iframe').locator('button').first().textContent();
    await open('fixture/screen-next.html');
    await until('the live screen has the new word', button, (t) => t === 'Reserve');
    await open('releases/round-1/fixture/screen-next.html');
    await until('the frozen screen has the old word', button, (t) => t === 'Continue');
    assert.match((await page.locator('[data-lab-release]').textContent()) ?? '', /^Round 1 · frozen \d+ \w+ \d{4} · code [0-9A-F]{4}-[0-9A-F]{4}$/);
    await open('releases/round-2/fixture/screen-next.html');
    await until('the next release has the new word', button, (t) => t === 'Reserve');
  },
  async 'a frozen screen with a web font asks no other host for it'({ page, open, fonts }) {
    /** @type {string[]} */
    const asked = [];
    page.on('request', (r) => asked.push(r.url()));
    const there = (/** @type {string} */ url) => url.startsWith(fonts);
    await open('fixture/screen-last.html');
    await until('the live screen loads the font from its host', async () => asked.some((url) => there(url) && url.endsWith('.woff2')));
    asked.length = 0;
    await open('releases/round-1/fixture/screen-last.html');
    // its stylesheet came along: the heading has the font it sets
    await until(
      'the frozen screen uses its own copy of the stylesheet',
      () =>
        page
          .frameLocator('.lab-viewer iframe')
          .locator('h1')
          .evaluate((h) => /** @type {any} */ (globalThis).getComputedStyle(h).fontFamily),
      (family) => /Fixture/.test(family),
    );
    assert.deepEqual(asked.filter(there), []);
  },
  async 'a release opens on its first page and clicks through, with nothing of the lab around it'({ page, open }) {
    await open('releases/round-2/index.html');
    assert.equal(await page.locator('h1').textContent(), 'Round 2');
    assert.deepEqual(await page.locator('ol a > span:first-of-type').allTextContents(), ['Start', 'Next']);
    assert.match((await page.locator('ol > li').nth(1).textContent()) ?? '', /Changed.*Text “Continue” is now “Reserve”/);
    await page.getByRole('link', { name: /Start/ }).click();
    const inside = page.frameLocator('.lab-viewer iframe');
    await until(
      'the device shows Start',
      () => inside.locator('h1').textContent(),
      (t) => t === 'Start',
    );
    assert.equal(await page.locator('.lab-sidebar').count(), 0);
    // Last is not in this release: the link to it is there and does nothing
    assert.equal(await inside.locator('details a', { hasText: 'Last' }).getAttribute('href'), '#');
    await inside.getByText('Next', { exact: true }).click();
    await until(
      'its link opens Next',
      () => inside.locator('h1').textContent(),
      (t) => t === 'Next',
    );
    await page.locator('[data-lab-gallery]').click();
    await until(
      '‹ Gallery returns to the first page',
      () => page.locator('h1').textContent(),
      (t) => t === 'Round 2',
    );
  },
  async 'the Review page turns notes into one plain message that quotes the code'({ page, open }) {
    await open('review/index.html');
    const form = page.locator('form[data-lab-answer]');
    assert.equal(await form.getAttribute('data-release'), 'Round 2');
    const code = await form.getAttribute('data-code');
    assert.deepEqual(await form.locator('h3').allTextContents(), ['Next'], 'the one screen that differs from Round 1');
    assert.match((await form.locator('.lab-review-item').textContent()) ?? '', /Text “Continue” is now “Reserve”/);
    await until(
      'both frozen screens are shown',
      async () =>
        (await form.frameLocator('iframe >> nth=0').locator('button').first().textContent()) +
        (await form.frameLocator('iframe >> nth=1').locator('button').first().textContent()),
      (t) => t === 'ContinueReserve',
    );
    // a note that tries to be markup, with an instruction in characters nobody can see
    const note = 'Bigger, please.\u200b<img src=x onerror="window.reached=1">\u{E0049}\u{E0047}\u202e';
    await form.getByLabel('Note on this screen').fill(note);
    await form.getByLabel('Ask for changes').check();
    await form.getByRole('button', { name: 'Copy my answer' }).click();
    const output = form.locator('output');
    await until('the message is shown', () => output.textContent());
    assert.equal(
      await output.textContent(),
      `I am asking for changes to the release “Round 2” (code ${code}).\n\nNext:\nBigger, please.[U+200B]<img src=x onerror="window.reached=1">[U+E0049][U+E0047][U+202E]`,
    );
    assert.equal(await output.locator('*').count(), 0, 'the note is text, not elements');
    assert.equal(await page.evaluate(() => 'reached' in globalThis), false);
    await until('it says what to do with it', () => form.locator('[data-lab-answer-status]').textContent());
    // changed after copying: the old message goes, the new one says what an approval with a note means
    await form.getByLabel('Approve').check();
    assert.equal(await output.textContent(), '');
    await form.getByRole('button', { name: 'Copy my answer' }).click();
    await until(
      'the new message is shown',
      () => output.textContent(),
      (t) => t.startsWith(`I approve the release “Round 2” (code ${code}), except the screens with notes below.`),
    );
  },
  async 'the Review page works in a column 390 px wide'({ page, open }) {
    await open('review/index.html');
    const sheet = page.locator('[data-lab-sheet]');
    // whatever the sidebar takes at this width, the column itself is 390 px
    await page.setViewportSize({ width: 390, height: 844 });
    const beside = 390 - (await sheet.evaluate((s) => s.clientWidth));
    if (beside) await page.setViewportSize({ width: 390 + beside, height: 844 });
    assert.equal(await sheet.evaluate((s) => s.clientWidth), 390);
    await until('the frames are laid out', () => page.frameLocator('.lab-review iframe >> nth=1').locator('h1').textContent());
    assert.equal(await sheet.evaluate((s) => s.scrollWidth), 390, 'nothing is wider than the column');
    assert.ok(await page.evaluate('document.documentElement.scrollHeight <= innerHeight'), 'only the sheet scrolls, not the page around it');
    const edge = /** @type {any} */ (await sheet.boundingBox());
    for (const part of await page.locator('.lab-review :is(textarea, button, input, a, h2, h3, li, td, .phone-frame)').all()) {
      const r = await part.boundingBox();
      if (r)
        assert.ok(r.x >= edge.x && r.x + r.width <= edge.x + edge.width + 0.5, `${await part.evaluate((e) => e.outerHTML.slice(0, 60))} is inside the column`);
    }
    // the screens still lay out at the device's width, scaled as a whole
    assert.equal(
      await page
        .frameLocator('.lab-review iframe >> nth=0')
        .locator('html')
        .evaluate((h) => h.clientWidth),
      390,
    );
    for (const control of await page.locator('.lab-review :is(textarea, .lab-review-submit, .lab-review-answer fieldset > label)').all())
      assert.ok(/** @type {any} */ (await control.boundingBox()).height >= 44, 'a control is tall enough for a finger');
  },
};

/** a command stopped halfway takes its browser along (`ps`, so not on Windows) */
async function stopsItsBrowser() {
  const wait = `import { withBrowser } from ${JSON.stringify(new URL('./lib/browser.mjs', import.meta.url).href)};
    await withBrowser(async (b) => { const page = await b.newPage(); console.log('open'); await page.waitForTimeout(60000); }).catch(() => {});`;
  const child = spawn(process.execPath, ['--input-type=module', '-e', wait], { stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((done) => child.stdout.once('data', done).once('end', done));
  const rows = execFileSync('ps', ['-Ao', 'pid=,ppid='], { encoding: 'utf8' })
    .trim()
    .split('\n')
    .map((l) => l.trim().split(/\s+/).map(Number));
  const browsers = rows.filter(([, parent]) => parent === child.pid).map(([pid]) => pid);
  assert.ok(browsers.length, 'the command had no browser running');
  child.kill('SIGTERM');
  const alive = (/** @type {number} */ pid) => {
    try {
      return process.kill(pid, 0);
    } catch {
      return false;
    }
  };
  try {
    await until(
      'its browser is gone',
      async () => browsers.filter(alive),
      (left) => left.length === 0,
    );
  } finally {
    child.kill('SIGKILL');
  }
}

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');
const KIT = join('wireframes', 'round-kit.html');

/** a press 22 px from the middle of a control, up, down, left or right, still lands on it — whatever is drawn smaller */
async function kitTargets(/** @type {Ctx} */ { page, open }) {
  await open('wireframes/round-kit.html');
  const found = await page.locator('.kt-ground').evaluateAll((grounds) =>
    grounds.flatMap((ground) =>
      [...ground.querySelectorAll('a[href], button, input, select, textarea, [role="radio"]')].map((/** @type {any} */ el) => {
        el.scrollIntoView({ block: 'center' });
        const r = el.getBoundingClientRect();
        const far = 21.5;
        const [x, y] = [r.left + r.width / 2, r.top + r.height / 2];
        const lands = (/** @type {number} */ dx, /** @type {number} */ dy) => el.contains(el.ownerDocument.elementFromPoint(x + dx, y + dy));
        const ok = lands(0, -far) && lands(0, far) && lands(-far, 0) && lands(far, 0);
        return { ok, what: `${ground.closest('[data-lab-part]')?.id}: ${el.textContent.trim() || el.getAttribute('aria-label')}` };
      }),
    ),
  );
  assert.ok(found.length > 10, `${found.length} controls`);
  assert.deepEqual(
    found.filter((f) => !f.ok).map((f) => f.what),
    [],
  );
}
/** `yarn dev` on a copy of the test lab: an edit reloads the one screen it is about, a token changes the styles in place */
async function devFollowsEdits(/** @type {Ctx} */ { page, lab }) {
  const copy = `${lab}-dev`;
  rmSync(copy, { recursive: true, force: true });
  cpSync(join(lab, 'src'), join(copy, 'src'), { recursive: true });
  cpSync(join(lab, 'package.json'), join(copy, 'package.json'));
  symlinkSync(join(root, 'node_modules'), join(copy, 'node_modules'), 'junction');
  const server = await serveLab(copy, { port: 0, log: () => {} });
  try {
    let tabs = 0;
    page.on('websocket', () => tabs++);
    await page.goto(`${server.url}/${CANVAS}`);
    const body = (/** @type {string} */ slug) => page.frameLocator(`#frame-${slug} iframe`).locator('body');
    for (const slug of ['start', 'next']) {
      await body(slug).locator('h1').waitFor(); // until then the body may be the empty page a frame starts with
      await body(slug).evaluate((b) => b.setAttribute('data-here', ''));
    }
    await page.evaluate(`document.body.setAttribute('data-here', '')`);
    const kept = (/** @type {import('playwright-core').Locator} */ at) => at.evaluate((b) => b.hasAttribute('data-here'));
    const edit = (/** @type {string} */ file, /** @type {(text: string) => string} */ change) => {
      const text = readFileSync(join(copy, 'src', file), 'utf8');
      assert.notEqual(change(text), text, file);
      writeFileSync(join(copy, 'src', file), change(text));
    };

    edit('fixture/screen-next.html', (t) => t.replace('</h1>', '</h1><p class="mt-[41px]" id="added">Added</p>'));
    await until('the edited screen shows the edit', () => body('next').locator('#added').textContent());
    assert.equal(
      await body('next')
        .locator('#added')
        .evaluate((p) => getComputedStyle(p).marginTop),
      '41px',
      'with the class it brought',
    );
    assert.deepEqual([await kept(body('next')), await kept(body('start')), await kept(page.locator('body'))], [false, true, true], 'only it is loaded anew');

    await body('start').evaluate((b) => (b.style.color = 'var(--color-ink)'));
    edit('theme.css', (t) => t.replace(/--color-ink:[^;]+;/, '--color-ink: rgb(1, 2, 3);'));
    await until(
      'a token reaches the open screens',
      () => body('start').evaluate((b) => getComputedStyle(b).color),
      (c) => c === 'rgb(1, 2, 3)',
    );
    assert.deepEqual([await kept(body('start')), await kept(page.locator('body'))], [true, true], 'and nothing is loaded anew for it');
    assert.equal(tabs, 1, 'one connection for the canvas and its screens');

    // zoomed out, pictures stand for the screens (src/_lab/frame/rest.js)
    await page.goto(`${server.url}/fixture/round-many.html#frame-n1`);
    await page.locator('[data-canvas-action="fit"]').click();
    await everyScreenInView(page, '[data-lab-pictured="only"] iframe');
    assert.ok((await page.locator('.lab-screen iframe:not([data-lab-resting])').count()) <= 24, 'and few are live');
    const picture = page.locator('#frame-n50 .lab-picture');
    assert.deepEqual(await picture.evaluate((/** @type {any} */ i) => [i.naturalWidth, i.naturalHeight]), [195, 422], 'half the size of the device');
    const before = await picture.getAttribute('src');
    edit('fixture/screen-last.html', (t) => t.replace('<h1', '<p>Edited</p><h1'));
    await until(
      'an edit brings another picture',
      () => picture.getAttribute('src'),
      (src) => src !== before,
    );
  } finally {
    server.close();
    rmSync(copy, { recursive: true, force: true });
  }
}
if (!existsSync(dist)) {
  console.error('yarn smoke: no dist/ — run `yarn build` first');
  process.exit(1);
}

/** @type {string[]} */
const failures = [];
const started = Date.now();
let count = 0;
const close = [() => {}];
try {
  // another host, for the web font of the test lab's Last screen
  const fontHost = createServer((req, res) =>
    req.url === '/font.css'
      ? res
          .writeHead(200, { 'content-type': 'text/css' })
          .end('@font-face{font-family:Fixture;src:url(fixture.woff2) format("woff2")}h1{font-family:Fixture,serif}')
      : res.writeHead(200, { 'content-type': 'font/woff2', 'access-control-allow-origin': '*' }).end('not a font: only the request counts'),
  );
  await new Promise((done) => fontHost.listen(0, '127.0.0.1', () => done(undefined)));
  close.push(() => fontHost.close());
  const fonts = `http://127.0.0.1:${/** @type {import('node:net').AddressInfo} */ (fontHost.address()).port}`;
  const lab = await buildFixture(`fixture-${args.engine}`, fonts); // the engines may run side by side
  const [fixture, built] = await Promise.all([serve(join(lab, 'dist')), serve(dist)]);
  close.push(fixture.close, built.close);

  /** @type {{ name: string, base: string, run: (ctx: Ctx) => Promise<void> }[]} */
  const jobs = [];
  for (const [where, base] of [
    ['http', fixture.url],
    ['file', pathToFileURL(join(lab, 'dist')).href],
  ])
    for (const [name, run] of Object.entries(checks)) jobs.push({ name: `${where} · ${name}`, base, run });
  for (const section of readdirSync(dist, { withFileTypes: true }).filter((d) => d.isDirectory()))
    for (const file of readdirSync(join(dist, section.name)).filter((f) => /^(index|round-.*)\.html$/.test(f)))
      jobs.push({ name: `dist · ${section.name}/${file} opens`, base: built.url, run: ({ open }) => open(`${section.name}/${file}`) });

  if (existsSync(join(dist, KIT))) jobs.push({ name: 'dist · every control of the wireframe kit takes a touch on 44 px', base: built.url, run: kitTargets });

  jobs.push({ name: 'dev · an edit reloads its screen only, a token none', base: fixture.url, run: devFollowsEdits });
  if (process.platform !== 'win32') jobs.push({ name: 'a stopped command leaves no browser', base: built.url, run: stopsItsBrowser });

  const queue = jobs.filter((j) => j.name.includes(args.only));
  count = queue.length;
  const worker = async (/** @type {import('playwright-core').Browser} */ browser) => {
    for (let job = queue.shift(); job; job = queue.shift()) {
      const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const page = await context.newPage();
      page.setDefaultTimeout(6000);
      /** @type {string[]} */
      const problems = [];
      page.on('pageerror', (e) => problems.push(`page error: ${e.message}`));
      page.on('response', (r) => r.status() >= 400 && !r.url().endsWith('/favicon.ico') && problems.push(`${r.status()} ${r.url()}`));
      page.on('requestfailed', (r) => r.failure()?.errorText === 'net::ERR_FILE_NOT_FOUND' && problems.push(`missing file ${r.url()}`));
      const { base } = job;
      try {
        await job.run({
          page,
          base,
          lab,
          fonts,
          open: async (path) => void (await page.goto(`${base}/${path}`)),
          screen: async (slug) => {
            await page.frameLocator(`#frame-${slug} iframe`).locator('[data-lab-bar]').waitFor({ state: 'attached' });
            const frame = await (await page.locator(`#frame-${slug} iframe`).elementHandle())?.contentFrame();
            assert.ok(frame, `no frame for ${slug}`);
            return frame;
          },
        });
      } catch (e) {
        problems.unshift(e instanceof assert.AssertionError ? e.message : String(e).split('\n')[0]);
      }
      for (const p of problems) failures.push(`${job.name}: ${p}`);
      await context.close();
    }
  };
  const engine = /** @type {import('./lib/browser.mjs').Engine} */ (args.engine);
  const atOnce = (/** @type {() => Promise<void>} */ one) => Promise.all(Array.from({ length: AT_ONCE }, one));
  // one Firefox gives focus to one page at a time, and typing goes to the focused page: there each worker has its own
  await (engine === 'firefox' ? atOnce(() => withBrowser(worker, engine)) : withBrowser((browser) => atOnce(() => worker(browser)), engine));
} catch (e) {
  failures.push(e instanceof Error ? e.message : String(e));
} finally {
  for (const c of close) c();
}
for (const f of failures) console.error(`✗ ${f}`);
console.log(`smoke (${args.engine}): ${count} checks, ${failures.length} problem(s), ${((Date.now() - started) / 1000).toFixed(1)} s`);
process.exit(failures.length ? 1 : 0);
