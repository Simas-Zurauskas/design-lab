/* ============================================================
   LAB CHROME — motion, on the page that shows screens: the Motion
   control. In a section header (shell/controls.html): one button,
   its options in a menu — speed, Replay — for
   every screen of the page at once. In the full-screen view
   (loaded by motion/screen.js): the transport, right in the row of
   the lab bar — play / pause, replay, a scrubber — with the same
   menu, plus Loop and Copy timings. All of it is built here, so no
   screen carries it. While nothing moves that it can slow or replay,
   the button is greyed out and says so; it wakes when something does.
   Speed and the rest are remembered per page for the tab; a section's
   full-screen views share theirs.
   <body data-lab-replay> replays each screen's opening when it comes
   into view.
   ============================================================ */

(() => {
  const bar = document.querySelector('[data-lab-bar]');
  const field = document.querySelector('[data-lab-motion]') ?? bar?.appendChild(document.createElement('div'));
  if (!(field instanceof HTMLElement)) return;
  const full = !!bar;

  const icon = (/** @type {string} */ path) =>
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
  const REPLAY = icon('<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>');
  const options = (/** @type {string} */ name, /** @type {string} */ label, /** @type {Record<string, string>} */ modes) =>
    `<div class="lab-motion-row"><span id="lab-${name}">${label}</span><div data-lab-toggle="${name}" class="lab-seg" role="group" aria-labelledby="lab-${name}">` +
    Object.entries(modes)
      .map(([mode, text]) => `<button type="button" data-mode="${mode}">${text}</button>`)
      .join('') +
    '</div></div>';

  field.className = 'lab-motion';
  field.dataset.labMotion = '';
  field.hidden = false;
  field.toggleAttribute('data-nothing-timed', full);
  field.innerHTML =
    (full
      ? `<div class="lab-motion-transport" role="group" aria-label="Motion">
          <button type="button" class="lab-motion-icon" data-motion="toggle">
            ${icon('<g data-pause><path d="M9 6v12M15 6v12"/></g><path data-play d="M8 5.5v13l10.5-6.5z"/>')}</button>
          <button type="button" class="lab-motion-icon" data-motion="replay" aria-label="Replay" title="Replay what moved last">${REPLAY}</button>
          <input type="range" min="0" max="0" step="10" value="0" aria-label="Time"><output></output>
        </div>`
      : '') +
    `<button type="button" class="lab-btn lab-motion-button" popovertarget="lab-motion-menu" disabled><span>Motion</span>${icon('<path d="m6 9 6 6 6-6"/>')}</button>
    <div id="lab-motion-menu" class="lab-menu lab-motion-menu" popover role="group" aria-label="Motion">
      ${options('motion-rate', 'Speed', { 1: '1×', 0.5: '0.5×', 0.25: '0.25×', 0.1: '0.1×' })}
      ${full ? options('motion-loop', 'At the end', { off: 'Stop', on: 'Loop' }) : ''}
      <div class="lab-motion-notes" role="status"></div>
      <button type="button" class="lab-btn" data-motion="${full ? 'timings' : 'replay'}">${full ? 'Copy timings' : `${REPLAY}Replay all screens`}</button>
    </div>`;
  const $ = (/** @type {string} */ q) => /** @type {HTMLElement | null} */ (field.querySelector(q));
  const button = /** @type {HTMLButtonElement} */ ($('.lab-motion-button'));
  const notes = $('.lab-motion-notes');

  /* ---- the screens ---- */

  const frames = () => [...document.querySelectorAll('iframe')];
  const frameOf = (/** @type {MessageEventSource} */ source) => frames().find((f) => f.contentWindow === source);
  /** @type {Map<HTMLIFrameElement, any>} what each screen last said (motion:state) */
  const said = new Map();
  const ask = (/** @type {string} */ op, /** @type {any} */ value = undefined, to = frames()) => {
    for (const f of to) Lab.post(f.contentWindow, 'motion:do', { op, value });
  };

  /* ---- settings ---- */

  const set = { rate: 1, loop: false, watch: full };
  const isDefault = () => set.rate === 1 && !full;
  const share = (to = frames()) => {
    for (const f of to) Lab.post(f.contentWindow, 'motion:set', set);
  };
  const setting = (/** @type {string} */ name, /** @type {string} */ fallback, /** @type {(mode: string) => void} */ onChange) =>
    Lab.toggle(name, {
      key: `lab:${name}:${full ? `${Lab.dir(location.href)}(full screen)` : Lab.path(location.href)}`,
      fallback,
      onChange: (mode) => {
        onChange(mode);
        share();
        render();
      },
    });

  const count = (/** @type {string} */ flag) => [...said.values()].filter((s) => s[flag]).length;
  const screens = (/** @type {number} */ n) => (full ? 'This screen' : n === 1 ? '1 screen' : `${n} screens`);
  const render = () => {
    const [moves, follows, scripted] = ['moves', 'follows', 'scripted'].map(count);
    if (moves) name(set.rate === 1 ? 'Motion' : `Motion · ${set.rate}×`);
    else {
      clearTimeout(quiet);
      if (opened) quiet = setTimeout(still, WAIT);
    }
    const lines = [
      follows && `${screens(follows)} ${follows > 1 ? 'have' : 'has'} animations that follow scrolling. They are not slowed.`,
      scripted &&
        `${screens(scripted)} ${scripted > 1 ? 'are' : 'is'} moved by a script of ${scripted > 1 ? 'their' : 'its'} own. That motion is not slowed or replayed.`,
    ].filter(Boolean);
    if (notes.textContent !== lines.join('')) notes.replaceChildren(...lines.map((text) => Object.assign(document.createElement('p'), { textContent: text })));
  };
  const WAIT = 600; // ms a screen has to start moving before the button says it does not
  let quiet = 0;
  let opened = false;
  const name = (/** @type {string} */ says, why = '') => {
    clearTimeout(quiet);
    button.firstElementChild.textContent = says;
    button.title = why;
    button.disabled = !!why;
    if (why && $('#lab-motion-menu').matches(':popover-open')) $('#lab-motion-menu').hidePopover();
  };
  const still = () => {
    if (count('moves')) return;
    if (count('scripted')) name('Moved by a script', 'A script of its own moves it: there is nothing to slow or replay');
    else if (count('follows')) name('Follows scrolling', 'What moves here follows scrolling: there is nothing to slow or replay');
    else name('No motion', full ? 'Nothing moves on this screen' : 'Nothing moves on these screens');
  };
  addEventListener('load', () => {
    opened = true;
    render();
  });
  setting('motion-rate', '1', (mode) => (set.rate = Number(mode)));
  if (full) setting('motion-loop', 'off', (mode) => (set.loop = mode === 'on'));

  // every screen says hello when it opens (screen/bridge.js); one that has nothing to follow isn't answered
  Lab.on('canvas:hello', (d, e) => {
    const frame = frameOf(e.source);
    if (!frame) return;
    if (said.delete(frame)) render();
    if (!isDefault()) share([frame]);
  });
  Lab.on('motion:state', (d, e) => {
    const frame = frameOf(e.source);
    if (!frame) return;
    const was = said.get(frame);
    said.set(frame, d);
    if (!was || ['moves', 'follows', 'scripted'].some((flag) => !was[flag] !== !d[flag])) render();
    if (full && 'total' in d) time(d);
    if (d.timings) copy(d.timings);
  });
  field.addEventListener('click', (e) => {
    const op = e.target instanceof Element && e.target.closest('[data-motion]')?.getAttribute('data-motion');
    if (op === 'toggle') ask(field.hasAttribute('data-playing') ? 'pause' : 'play');
    else if (op === 'replay')
      ask('replay', null, document.querySelector('[data-canvas]') ? frames().filter((f) => !f.hasAttribute('data-lab-culled')) : frames());
    else if (op) ask(op);
  });

  /* ---- full screen: the transport ---- */

  const scrubber = /** @type {HTMLInputElement | null} */ ($('input'));
  let scrubbing = false;
  const seconds = (/** @type {number} */ ms) => (ms / 1000).toFixed(2);
  const time = (/** @type {{ time: number, total: number, playing: boolean }} */ s) => {
    if (scrubber.max !== String(Math.ceil(s.total / 10) * 10)) scrubber.max = String(Math.ceil(s.total / 10) * 10);
    if (!scrubbing) scrubber.value = String(s.time);
    $('output').textContent = `${seconds(s.time)} / ${seconds(s.total)} s`;
    field.toggleAttribute('data-nothing-timed', !s.total);
    field.toggleAttribute('data-playing', s.playing);
    const label = s.playing ? 'Pause' : 'Play';
    const toggle = $('[data-motion="toggle"]');
    if (toggle.title !== label) toggle.setAttribute('aria-label', (toggle.title = label));
  };
  // how long the bar is depends on the screen (steps, Mode, its devices), so whether there is room beside it is measured
  const BUTTON = 136; // px of "Motion · 0.25×": choosing a speed must not move the menu away from the pointer
  const place = () => {
    const width = field.offsetWidth + Math.max(0, BUTTON - button.offsetWidth);
    const end = Math.max(0, ...[...bar.children].filter((e) => e !== field).map((e) => e.getBoundingClientRect().right));
    const under = end + 16 + width + 16 > innerWidth;
    if (field.hasAttribute('data-lab-under') === under) return;
    field.toggleAttribute('data-lab-under', under);
    dispatchEvent(new Event('resize')); // the device makes room for it, or takes it back (screen/viewer.js)
  };
  if (full) {
    addEventListener('resize', place);
    const sizes = new ResizeObserver(place);
    for (const e of [bar, field]) sizes.observe(e);
  }
  scrubber?.addEventListener('input', () => ask('seek', Number(scrubber.value)));
  scrubber?.addEventListener('pointerdown', () => (scrubbing = true));
  for (const type of ['pointerup', 'pointercancel']) addEventListener(type, () => (scrubbing = false));

  const copy = async (/** @type {any[]} */ timings) => {
    const said = $('[data-motion="timings"]');
    const text = JSON.stringify({ screen: Lab.path(location.href)?.split('/').slice(-2).join('/'), animations: timings }, null, 2);
    try {
      await navigator.clipboard.writeText(text);
      said.textContent = 'Copied';
    } catch {
      // no clipboard here (plain http on a local network, a browser that wants a fresh click): the old way
      const area = Object.assign(document.createElement('textarea'), { value: text });
      said.after(area);
      area.select();
      said.textContent = document.execCommand('copy') ? 'Copied' : 'Copying is blocked here';
      area.remove();
    }
    setTimeout(() => (said.textContent = 'Copy timings'), 1600);
  };

  /* ---- <body data-lab-replay>: a screen plays its opening when it comes into view ---- */

  if (full || !document.body.hasAttribute('data-lab-replay')) return;
  const REST = 350; // ms the page has stood still
  const SCALE = 0.25; // smaller than this a screen can't be read: zooming in on it is what brings it into view
  const PART = 0.6; // of the screen, or of the room for screens
  /** @type {Set<HTMLIFrameElement> | null} null until the page first stands still: what is in view then plays as it opens */
  let present = null;
  const inView = () => {
    const room = document.querySelector('[data-canvas], [data-lab-sheet]').getBoundingClientRect();
    return frames().filter((frame) => {
      const r = frame.getBoundingClientRect();
      const w = Math.min(r.right, room.right) - Math.max(r.left, room.left);
      const h = Math.min(r.bottom, room.bottom) - Math.max(r.top, room.top);
      return w > 0 && h > 0 && r.width / frame.clientWidth >= SCALE && w * h >= PART * Math.min(r.width * r.height, room.width * room.height);
    });
  };
  const arrive = () => {
    const now = inView();
    for (const frame of present ? now : []) {
      if (present.has(frame)) continue;
      const reset = frame.closest('.lab-screen')?.querySelector('[data-reset]');
      if (reset?.classList.contains('lab-btn-alert')) continue; // somebody is in the middle of using it
      // a script's motion can only be had again by opening the screen again
      if (said.get(frame)?.scripted && reset instanceof HTMLElement) reset.click();
      else if (said.get(frame)?.moves) ask('replay', null, [frame]);
    }
    present = new Set(now);
  };
  let timer = 0;
  const moved = () => {
    clearTimeout(timer);
    timer = setTimeout(arrive, REST);
  };
  addEventListener('load', () => {
    moved();
    const canvas = document.querySelector('[data-canvas]');
    if (canvas) new MutationObserver(moved).observe(canvas, { attributeFilter: ['data-gesture'] }); // canvas.js: there while it moves
    addEventListener('scroll', moved, { capture: true, passive: true });
    addEventListener('resize', moved);
  });
})();
