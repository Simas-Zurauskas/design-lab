/* ============================================================
   LAB CHROME — screen: the canvas bridge — the screen side of
   canvas/canvas.js and flows/flows.js. Inside a canvas frame:
   scroll and pinch over a screen move the canvas (no scroll traps),
   a middle-drag that starts on a screen pans it, canvas shortcuts
   pressed while focus is inside are passed up, and the screen
   reports the link being pointed at (the flow line). On a sheet
   only scroll, middle-drag and find's keys are passed up: it
   doesn't zoom, so other keys and pinch stay the browser's. Dragging still scrolls screen
   content (drag-scroll.js); ⌥/Alt + scroll scrolls it natively.
   In the full-screen view it says hello, and its only keys are ← → and Escape (steps.js).
   Messages (core/lab.js) → parent: canvas:hello | canvas:wheel |
   canvas:gesture | canvas:pan | canvas:key | canvas:hover; ← parent: canvas:host.
   ============================================================ */

(() => {
  if (!Lab.hosted) return;

  let host = ''; // 'canvas' | 'sheet' | 'viewer' — what the screen sits on
  try {
    const on = window.frameElement?.closest('[data-canvas], [data-lab-sheet], .lab-viewer');
    if (on) host = on.matches('[data-canvas]') ? 'canvas' : on.matches('.lab-viewer') ? 'viewer' : 'sheet';
  } catch {
    // cross-origin (file://) — the page announces itself instead (canvas:host)
  }
  Lab.on('canvas:host', (d, e) => {
    if (e.source !== window.parent) return;
    host = d.host;
    if (link) reportLink();
  });

  const moves = () => host === 'canvas' || host === 'sheet'; // the page around it scrolls or pans
  const send = (type, fields) => Lab.post(window.parent, type, fields);
  // with the device it is drawn for: the full-screen viewer takes that size (a canvas or a sheet has it from the build)
  const { dataset, style } = document.documentElement;
  send('canvas:hello', {
    page: location.href,
    title: document.title,
    device: dataset.labDevice,
    devices: dataset.labDevices,
    w: style.getPropertyValue('--lab-device-w'),
    h: style.getPropertyValue('--lab-device-h'),
  });

  // The link under the pointer, for the flow line (flows.js): where it goes and its VISIBLE box in this screen's own px.
  // Measured when the pointer enters it, so it's where the link is now however it got there (an opened <details>, a
  // sheet that slid in) and nothing has to watch the screen; again while it's pointed at, when it may have moved.
  let link = null;
  let queued = false;
  // what the pointer would actually land on at (x, y)
  const hits = (a, x, y) => {
    const el = document.elementFromPoint(x, y);
    return !!el && (el === a || a.contains(el));
  };
  const visibleBox = (a) => {
    let { left: l, top: t, right: r, bottom: b } = a.getBoundingClientRect();
    const cutTo = (c) => {
      l = Math.max(l, c.left);
      t = Math.max(t, c.top);
      r = Math.min(r, c.right);
      b = Math.min(b, c.bottom);
    };
    cutTo({ left: 0, top: 0, right: innerWidth, bottom: innerHeight });
    for (let el = a.parentElement; el && el !== document.body && el !== document.documentElement; el = el.parentElement) {
      const cs = getComputedStyle(el);
      if (cs.overflowX !== 'visible' || cs.overflowY !== 'visible') cutTo(el.getBoundingClientRect());
    }
    if (r <= l || b <= t) return null; // scrolled away or cut off
    if (hits(a, (l + r) / 2, (t + b) / 2)) return { x: l, y: t, w: r - l, h: b - t };
    // Covered at its middle (a full-screen backdrop under a sheet): only the part that can be clicked, found by
    // sampling a grid
    const N = 6;
    const cw = (r - l) / N;
    const ch = (b - t) / N;
    const free = [];
    for (let i = 0; i < N * N; i++) {
      const x = l + (i % N) * cw;
      const y = t + Math.floor(i / N) * ch;
      if (hits(a, x + cw / 2, y + ch / 2)) free.push({ x, y });
    }
    if (!free.length) return null;
    const x = Math.min(...free.map((c) => c.x));
    const y = Math.min(...free.map((c) => c.y));
    return { x, y, w: Math.max(...free.map((c) => c.x)) + cw - x, h: Math.max(...free.map((c) => c.y)) + ch - y };
  };
  const reportLink = () => {
    if (host !== 'canvas' || queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      const box = link?.isConnected ? visibleBox(link) : null;
      send('canvas:hover', box ? { page: location.href, href: link.href, ...box } : {});
    });
  };
  const point = (a) => {
    if (a === link) return;
    link = a;
    reportLink();
  };
  addEventListener('pointerover', (e) => {
    const a = e.target instanceof Element && e.target.closest('a[href]');
    point(a instanceof HTMLAnchorElement ? a : null); // an SVG <a> has no string href — not a screen link
  });
  document.documentElement.addEventListener('pointerleave', () => point(null));
  for (const type of ['scroll', 'resize', 'transitionend', 'animationend'])
    addEventListener(type, () => link && reportLink(), { capture: true, passive: true });

  addEventListener(
    'wheel',
    (e) => {
      if (!moves() || e.altKey || (host === 'sheet' && (e.ctrlKey || e.metaKey))) return;
      e.preventDefault();
      send('canvas:wheel', {
        x: e.clientX,
        y: e.clientY,
        deltaX: e.deltaX,
        deltaY: e.deltaY,
        deltaMode: e.deltaMode,
        wheelDeltaY: ('wheelDeltaY' in e && e.wheelDeltaY) || 0, // non-standard (Chromium / WebKit): tells a mouse wheel from a trackpad
        ctrlKey: e.ctrlKey,
        metaKey: e.metaKey,
        shiftKey: e.shiftKey,
      });
    },
    { passive: false },
  );

  // middle-drag pans the canvas from anywhere — over a screen too. Streamed in screen
  // coordinates: this screen moves with the canvas under the mouse while it pans.
  let mid = null; // { x, y, moved }
  // this screen owns the pointer for the whole drag, so it has to show the grab cursor itself
  const grabbing = document.createElement('style');
  grabbing.textContent = '* { cursor: grabbing !important; }';
  const endMid = () => {
    if (!mid) return;
    const moved = mid.moved;
    mid = null;
    grabbing.remove();
    send('canvas:pan', { phase: 'end' });
    if (moved) Lab.swallowNext('auxclick'); // a drag must not also middle-click (open in new tab) what it ended on
  };
  addEventListener(
    'pointerdown',
    (e) => {
      if (!moves() || e.button !== 1) return;
      e.preventDefault(); // no autoscroll
      mid = { x: e.screenX, y: e.screenY, moved: false };
      document.head.append(grabbing);
      send('canvas:pan', { phase: 'start', sx: e.screenX, sy: e.screenY });
    },
    true,
  );
  addEventListener('mousedown', (e) => moves() && e.button === 1 && e.preventDefault(), true);
  addEventListener(
    'pointermove',
    (e) => {
      if (!mid) return;
      if (!(e.buttons & 4)) return endMid(); // released where we couldn't see it
      if (Math.hypot(e.screenX - mid.x, e.screenY - mid.y) > 3) mid.moved = true;
      send('canvas:pan', { phase: 'move', sx: e.screenX, sy: e.screenY });
    },
    true,
  );
  addEventListener('pointerup', (e) => e.button === 1 && endMid(), true);
  addEventListener('pointercancel', endMid, true);

  // Safari pinch — GestureEvent is Safari-only, so it isn't in the DOM typings
  /** @param {Event & { scale: number, clientX: number, clientY: number }} e */
  const onGesture = (e) => {
    if (host !== 'canvas') return;
    e.preventDefault();
    send('canvas:gesture', { phase: e.type.slice(7), scale: e.scale, x: e.clientX, y: e.clientY });
  };
  for (const type of ['gesturestart', 'gesturechange', 'gestureend']) addEventListener(type, onGesture, { passive: false });

  // the host's shortcuts: one list, core/lab.js
  const isHostKey = (e) => {
    if (host === 'canvas') return Lab.isSpace(e) || !!Lab.canvasKey(e);
    if (host === 'sheet') return Lab.canvasKey(e) === 'find';
    return host === 'viewer' && e.type === 'keydown' && Lab.isViewerKey(e);
  };
  let spaceUp = false; // a Space we took on keydown — its keyup is ours too
  /** @param {KeyboardEvent} e */
  const onKey = (e) => {
    const { type } = e;
    if (Lab.editable(e) || !isHostKey(e)) return;
    if (Lab.isSpace(e)) {
      // a control reached with the keyboard keeps Space for itself
      if (type === 'keydown' && !spaceUp && Lab.keyboardFocused()) return;
      if (type === 'keyup' && !spaceUp) return;
      spaceUp = type === 'keydown';
    }
    e.preventDefault();
    send('canvas:key', { type, key: e.key, code: e.code, shiftKey: e.shiftKey, ctrlKey: e.ctrlKey, metaKey: e.metaKey, altKey: e.altKey });
  };
  addEventListener('keydown', onKey);
  addEventListener('keyup', onKey);
  // focus left the screen with Space still down: its keyup will never arrive here
  addEventListener('blur', () => {
    endMid();
    if (!spaceUp) return;
    spaceUp = false;
    send('canvas:key', { type: 'keyup', key: ' ', code: 'Space' });
  });
})();
