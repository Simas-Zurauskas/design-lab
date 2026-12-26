/* ============================================================
   LAB CHROME — sheet: the host side of the screens framed on a
   sheet page. The same bargain as the canvas: scroll over a screen
   moves the page (no scroll traps), dragging scrolls inside it
   (screen/drag-scroll.js), ⌥/Alt + scroll scrolls it natively, a
   middle-drag scrolls the page. Answers a screen's canvas:hello
   with canvas:host so its bridge (screen/bridge.js) passes those
   gestures up; pinch, ⌘-Ctrl + scroll and every key but find's
   stay the browser's.
   Opens at its top, or at the section or screen its #link names;
   coming back to it (a screen's "‹ Gallery", Back, a reload) lands
   where it was left, like the canvas.
   Loaded by sheet/sheet.html.
   ============================================================ */

(() => {
  const sheet = document.querySelector('[data-lab-sheet]');
  if (!(sheet instanceof HTMLElement)) return;
  const frames = () => [...sheet.querySelectorAll('iframe')];

  /** @param {'canvas:hello' | 'canvas:wheel' | 'canvas:pan' | 'canvas:key'} type @param {(data: any, frame: HTMLIFrameElement) => void} handle */
  const fromScreen = (type, handle) =>
    Lab.on(type, (d, e) => {
      const frame = frames().find((f) => f.contentWindow === e.source); // only our own screens
      if (frame) handle(d, frame);
    });

  fromScreen('canvas:hello', (d, frame) => Lab.post(frame.contentWindow, 'canvas:host', { host: 'sheet' }));

  /* ---- where the page opens ---- */

  const STORE = `lab:sheet:${Lab.path(location.href)}`;
  const left = Lab.cameBack() || (Lab.returning() && !Lab.linked(sheet)) ? Lab.session.get(STORE) : null;
  let moved = false; // the user is already somewhere: leave them there
  for (const type of ['wheel', 'pointerdown', 'keydown']) addEventListener(type, () => (moved = true), { capture: true, passive: true });
  const show = () => Lab.linked(sheet)?.scrollIntoView({ behavior: 'instant' });
  const place = () => {
    if (moved) return;
    if (left === null) show();
    else sheet.scrollTo({ top: Number(left), behavior: 'instant' });
  };
  place();
  // again once everything has its size, and after the browser's own jump to the #link (Firefox: also on a reload)
  addEventListener('load', () => requestAnimationFrame(place));
  addEventListener('hashchange', show); // the browser itself knows ids only, not slugs
  addEventListener('pagehide', () => Lab.session.set(STORE, String(sheet.scrollTop)));

  /* ---- gestures over a screen ---- */

  const LINE = 16; // px per line for a wheel that counts in lines (deltaMode 1)
  const native = 'GestureEvent' in window; // Safari
  fromScreen('canvas:wheel', (d, frame) => {
    moved = true;
    // in a frame the sheet has scaled down, every browser but Safari gives the wheel in the frame's own, larger numbers
    const zoom = native ? 1 : (frame['currentCSSZoom'] ?? 1);
    const unit = zoom * (Number(d.deltaMode) === 1 ? LINE : Number(d.deltaMode) === 2 ? sheet.clientHeight : 1);
    const dx = (+d.deltaX || 0) * unit;
    const dy = (+d.deltaY || 0) * unit;
    sheet.scrollBy({ left: d.shiftKey && !dx ? dy : dx, top: d.shiftKey && !dx ? 0 : dy, behavior: 'instant' });
  });

  /* ---- keys: a sheet has one of its own, find. The rest stay the browser's ---- */

  addEventListener('keydown', (e) => {
    if (e.defaultPrevented || Lab.editable(e) || Lab.canvasKey(e) !== 'find') return;
    e.preventDefault();
    Lab.find?.open();
  });
  fromScreen('canvas:key', (d) => d.type === 'keydown' && Lab.find?.open());

  // middle-drag: streamed in screen coordinates, so the page follows the mouse wherever it goes
  let last = null;
  fromScreen('canvas:pan', (d) => {
    if (d.phase === 'start') last = { x: Number(d.sx), y: Number(d.sy) };
    else if (d.phase === 'move' && last) {
      sheet.scrollBy({ left: last.x - Number(d.sx), top: last.y - Number(d.sy), behavior: 'instant' });
      last = { x: Number(d.sx), y: Number(d.sy) };
    } else last = null;
  });
})();
