/* ============================================================
   LAB CHROME — frame: which screens of a page are live. A screen is
   a page of its own, some 5 MB and a thousand elements with its
   scripts, so a page of a hundred of them is held up here, not by
   splitting it. The rule, the same on a sheet and on a canvas:
     - within a view's height of what is shown, a screen starts, the
       nearest first, a few at once;
     - further than FAR it rests: its frame is emptied, and opens
       again where it was left when it comes near (core/keep.js);
     - one somebody has changed (its ↺ is lit), is in, or scrolls with
       the wheel never rests: a script's own state could not be put back;
     - no more than LIVE are live at once, and none starts on a canvas
       zoomed out until it can't be read. There a picture stands for it.
   `yarn dev` makes the pictures (scripts/lib/pictures.mjs). Where there
   are none (a built lab, a computer without the browser they need)
   every screen in view is live, whatever the zoom.
   A frame at rest has data-lab-resting. The address the page gave a
   frame is read with Lab.srcOf(frame), not from its src.
   Loaded last by sheet/sheet.html and canvas/canvas.html.
   ============================================================ */

(() => {
  const host = document.querySelector('[data-canvas], [data-lab-sheet]');
  if (!(host instanceof HTMLElement)) return;
  const world = host.querySelector('[data-canvas-world]');
  const LIVE = 24; // screens live at once, but for those in use and, without pictures, those in view
  const AT_ONCE = 4; // screens starting at the same time
  const READ = 0.25; // a canvas smaller than this shows pictures
  const FAR = 2; // heights of the view: further away a screen rests; it starts within one
  const PAUSE = 120; // ms between two looks while the page moves
  const SLOW = 8000; // ms after which a screen that is still loading no longer holds up the others
  const PAINT = 900; // ms a screen that has loaded still has its picture behind it: it is not painted at once
  const QUIET = 3000; // ms without an edit before the pictures it changed are taken anew
  const LAST = '&last'; // asks for the picture taken last, there at once, also when the screen has changed since
  const pictures = document.querySelector('script[data-lab-pictures]')?.getAttribute('data-lab-pictures');

  /** @typedef {{ figure: Element, frame: HTMLIFrameElement, box: HTMLElement, state: 'resting' | 'starting' | 'live', slow: number,
      img: HTMLImageElement | null, asked: string, seen: boolean, broken: boolean, edits: number, stale: boolean, since: number, away: number, small: boolean }} Screen */
  /** @type {Screen[]} */
  const screens = [...host.querySelectorAll('.lab-screen')].flatMap((figure) => {
    const frame = figure.querySelector('iframe');
    const box = figure.querySelector('.phone-frame') ?? frame;
    if (!frame || !(box instanceof HTMLElement)) return [];
    return [
      {
        figure,
        frame,
        box,
        state: 'resting',
        slow: 0,
        img: null,
        asked: '',
        seen: false,
        broken: false,
        edits: 0,
        stale: false,
        since: -Infinity,
        away: 0,
        small: false,
      },
    ];
  });
  if (!screens.length) return;

  /* ---- a screen starts and rests ---- */

  const blank = (/** @type {HTMLIFrameElement} */ frame) => {
    try {
      return frame.contentWindow.location.href === 'about:blank';
    } catch {
      return false; // file://: somebody is there
    }
  };
  const inUse = (/** @type {Screen} */ s) =>
    s.state === 'live' &&
    (!!s.figure.querySelector('[data-reset].lab-btn-alert') || s.figure.hasAttribute('data-lab-inside') || document.activeElement === s.frame);

  /** those that wait for their turn, the nearest first @type {Screen[]} */
  let queue = [];
  const next = () => {
    for (let free = AT_ONCE - screens.filter((s) => s.state === 'starting').length; free > 0 && queue.length; free--) start(queue.shift());
  };
  const start = (/** @type {Screen} */ s) => {
    const { frame } = s;
    s.state = 'starting';
    s.slow = setTimeout(() => arrived(s), SLOW);
    frame.removeAttribute('data-lab-resting');
    // neither way is a step in the browser's history: Back leaves the page
    const src = Lab.srcOf(frame);
    if (frame.dataset.labSrc === undefined) return frame.contentWindow.location.replace(new URL(src, location.href).href);
    delete frame.dataset.labSrc;
    frame.src = src;
  };
  const rest = (/** @type {Screen} */ s) => {
    clearTimeout(s.slow);
    s.frame.dispatchEvent(new Event('lab:rest')); // canvas/gallery.js keeps how it is
    s.state = 'resting';
    s.frame.setAttribute('data-lab-resting', '');
    s.frame.contentWindow.location.replace('about:blank');
  };
  const arrived = (/** @type {Screen} */ s) => {
    clearTimeout(s.slow);
    if (s.state === 'resting') return;
    s.state = 'live';
    s.since = performance.now();
    if (s.seen) setTimeout(look, PAINT);
    next();
    look();
  };
  for (const s of screens) {
    s.frame.addEventListener('load', () => !blank(s.frame) && arrived(s));
    if (!blank(s.frame)) s.state = 'live';
    else {
      // before the browser starts it by its own rule for lazy frames. Put in anew without an address: the first one it gets
      // then is no step in the browser's history, in Safari too
      const { frame } = s;
      const { parentNode, nextSibling } = frame;
      frame.setAttribute('data-lab-resting', '');
      frame.dataset.labSrc = frame.getAttribute('src');
      frame.remove();
      frame.removeAttribute('src');
      frame.loading = 'eager'; // when it starts is decided here
      parentNode.insertBefore(frame, nextSibling);
    }
  }

  /* ---- its picture ---- */

  const deviceOf = (/** @type {Screen} */ s) => s.figure.closest('[data-lab-device]')?.getAttribute('data-lab-device') ?? '';
  const canPicture = (/** @type {Screen} */ s) => !!pictures && !s.broken && deviceOf(s) !== 'free' && Lab.sameLab(Lab.srcOf(s.frame));
  const addressOf = (/** @type {Screen} */ s) => {
    const page = new URL(Lab.srcOf(s.frame), location.href);
    const about = {
      page: page.pathname + page.search,
      device: deviceOf(s),
      mode: s.frame.dataset.labWears ?? '',
      w: s.frame.clientWidth,
      h: s.frame.clientHeight,
    };
    return `${pictures}?${new URLSearchParams({ ...about, w: String(about.w), h: String(about.h), edits: String(s.edits) })}`;
  };
  const picture = (/** @type {Screen} */ s) => {
    if (!s.img) {
      s.img = Object.assign(new Image(), { className: 'lab-picture', alt: '', draggable: false, decoding: 'async' });
      s.img.addEventListener('load', () => {
        s.seen = true;
        if (s.img.src.endsWith(LAST)) s.img.src = s.asked;
        look();
      });
      s.img.addEventListener('error', () => {
        if (s.img?.src.endsWith(LAST)) return void (s.img.src = s.asked); // there was none yet
        if (!s.img) return;
        s.img.remove();
        Object.assign(s, { img: null, asked: '', seen: false, broken: true }); // it is live in view then, as everywhere without pictures
        look();
      });
      s.frame.before(s.img);
    }
    const src = addressOf(s);
    if (s.asked === src) return;
    s.asked = src;
    s.img.src = s.seen ? src : src + LAST; // the one before stays until this one is there
  };
  let quiet = 0;
  addEventListener('lab:news', (e) => {
    const { pages, styles, all } = /** @type {CustomEvent} */ (e).detail;
    const everyone = all || Object.keys(styles).length > 0;
    for (const s of screens)
      if (everyone || pages.some((/** @type {string} */ p) => new URL(Lab.srcOf(s.frame), location.href).pathname.endsWith(`/${p}`))) s.stale = true;
    clearTimeout(quiet);
    quiet = setTimeout(() => {
      for (const s of screens) if (s.stale) Object.assign(s, { stale: false, broken: false, edits: s.edits + 1 });
      look();
    }, QUIET);
  });

  /* ---- who is live: looked at again whenever the page moves ---- */

  const see = () => {
    const view = host.getBoundingClientRect();
    if (!view.height) return;
    const centre = { x: (view.left + view.right) / 2, y: (view.top + view.bottom) / 2 };
    const middle = new Map();
    for (const s of screens) {
      const r = s.box.getBoundingClientRect(); // a twin that is not shown has none
      const [dx, dy] = [Math.max(r.left - view.right, view.left - r.right, 0), Math.max(r.top - view.bottom, view.top - r.bottom, 0)];
      s.away = r.width ? Math.hypot(dx, dy) / view.height : Infinity;
      s.small = !!world && r.width / s.box.offsetWidth < READ;
      middle.set(s, Math.hypot((r.left + r.right) / 2 - centre.x, (r.top + r.bottom) / 2 - centre.y));
    }
    const near = [...screens].sort((a, b) => Number(inUse(b)) - Number(inUse(a)) || a.away - b.away || middle.get(a) - middle.get(b));
    queue = [];
    let live = 0;
    for (const s of near) {
      const shown = s.away === 0;
      const drawn = canPicture(s);
      const full = live >= LIVE && (!shown || drawn);
      const wanted = !full && s.away <= 1 && !(s.small && drawn);
      const stays = inUse(s) || (!full && s.away <= FAR);
      if (s.state === 'resting' ? wanted : stays) live++;
      if (s.state === 'resting' && wanted) queue.push(s);
      if (s.state !== 'resting' && !stays) rest(s);
      if (shown && drawn && !inUse(s) && (s.small || full)) picture(s);
      const pictured =
        !s.seen || inUse(s) ? '' : s.small || s.state === 'resting' ? 'only' : s.state === 'starting' || performance.now() - s.since < PAINT ? 'behind' : '';
      if (pictured) s.figure.setAttribute('data-lab-pictured', pictured);
      else s.figure.removeAttribute('data-lab-pictured');
    }
    next();
  };
  let soon = 0;
  const look = () => {
    soon ||= setTimeout(() => {
      soon = 0;
      see();
    }, PAUSE);
  };
  if (world)
    new MutationObserver(look).observe(world, { attributeFilter: ['style'] }); // canvas.js moves it
  else host.addEventListener('scroll', look, { passive: true });
  new MutationObserver(look).observe(host, { subtree: true, attributeFilter: ['data-lab-wears', 'data-lab-device'] });
  new ResizeObserver(look).observe(host);
  document.addEventListener('lab:device', look);
  look();
})();
