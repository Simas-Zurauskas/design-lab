/* ============================================================
   LAB CHROME — motion, inside every screen: notices what moves and
   tells whatever shows the screen (motion/host.js), so the Motion
   control appears only where there is something to control. The part
   that drives the animations (driver.js) is loaded the first time
   something is asked of it: a canvas of hundreds of screens nobody
   slows down never runs it. In a full-screen view this loads the
   transport instead. Both are <link data-lab-lazy> in
   screen/chrome.html — addresses the browser itself doesn't fetch.
   Messages (core/lab.js) → parent: motion:state; ← parent:
   motion:set | motion:do.
   ============================================================ */

(() => {
  /** @param {string} name */
  const load = (name) => {
    const link = document.querySelector(`link[data-lab-lazy="${name}"]`);
    if (!(link instanceof HTMLLinkElement)) return;
    const script = document.createElement('script');
    script.src = link.href;
    document.body.append(script);
  };
  if (!Lab.hosted) {
    if (document.documentElement.classList.contains('lab-viewing')) load('motion-host'); // not on ?bare, nor on a phone, where no frame holds the screen
    return;
  }

  const frame = window.requestAnimationFrame.bind(window);
  const LAB = '[data-lab-bar], .lab-scroll-layer'; // the lab's own elements in a screen
  /** @param {Animation} a @returns {'time' | 'scroll' | null} what drives a design's animation; null — the lab's own */
  const kind = (a) => {
    const target = a.effect instanceof KeyframeEffect ? a.effect.target : null;
    if (!target || target.closest(LAB) || (a instanceof CSSAnimation && a.animationName.startsWith('lab-'))) return null;
    return a.timeline instanceof DocumentTimeline ? 'time' : a.timeline ? 'scroll' : null;
  };
  const found = { moves: false, follows: false, scripted: false };
  const tell = () => Lab.post(window.parent, 'motion:state', found);
  const look = () => {
    const kinds = document.getAnimations().map(kind);
    const [moves, follows] = [found.moves || kinds.includes('time'), found.follows || kinds.includes('scroll')];
    if (moves === found.moves && follows === found.follows) return;
    Object.assign(found, { moves, follows });
    tell();
  };
  const STARTS = ['animationstart', 'transitionrun'];
  const started = (/** @type {Event} */ e) => {
    if (e.target instanceof Element && e.target.closest(LAB)) return;
    look();
    if (found.moves) for (const type of STARTS) document.removeEventListener(type, started, true);
  };
  for (const type of STARTS) document.addEventListener(type, started, true);
  addEventListener('load', look);

  // A design's script that draws every frame itself is out of reach: say so. A loop asks for its next frame from
  // inside the one being drawn.
  const LOOP = 10; // frames in a row
  if (document.querySelector('script[data-lab-script]')) {
    let inside = false;
    let turns = 0;
    window.requestAnimationFrame = (draw) => {
      if (inside && ++turns === LOOP) {
        window.requestAnimationFrame = frame;
        found.scripted = true;
        tell();
      }
      return frame((now) => {
        inside = true;
        try {
          draw(now);
        } finally {
          inside = false;
        }
      });
    };
  }

  let ended = false; // something has finished: the browser no longer lists it
  addEventListener('animationend', () => (ended = true), { capture: true, once: true });

  /** @type {[string, any][]} */
  const asked = [];
  Lab.motion = { kind, found, frame, handle: null, ended: () => ended };
  for (const type of /** @type {const} */ (['motion:set', 'motion:do']))
    Lab.on(type, (d, e) => {
      if (e.source !== window.parent) return;
      if (Lab.motion.handle) return Lab.motion.handle(type, d);
      if (asked.push([type, d]) === 1) load('motion-driver');
    });
  /** driver.js is here: what was asked while it loaded */
  Lab.motion.ready = (/** @type {(type: string, d: any) => void} */ handle) => {
    Lab.motion.handle = handle;
    for (const [type, d] of asked) handle(type, d);
  };
})();
