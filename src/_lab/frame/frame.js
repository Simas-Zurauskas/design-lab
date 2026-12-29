/* ============================================================
   LAB CHROME — frame: which screens scroll, the same wherever a
   screen stands in its device (frame.css): on a sheet, on the
   canvas and in the full-screen view. Beside the name of one that
   does stands a small sign, a mouse in a chip, as the screen itself
   measures it (screen/extent.js); one that fits says nothing. A
   desktop that scrolls also has a scrollbar that is always there and
   can be dragged; a phone has the thin one that shows while it
   scrolls (screen/scroll-indicators.js). On a page of screens a click hands it the wheel,
   until the pointer leaves the frame; the chip is lit then. Opened
   full screen it has the wheel anyway.
   Loaded by sheet/sheet.html, canvas/canvas.html and
   screen/chrome.html, before the screens are answered.
   ============================================================ */

(() => {
  if (Lab.hosted) return; // a screen in a frame: its page draws this
  const frameOf = (holder) => holder.querySelector('iframe');
  const holderOf = (source) => [...document.querySelectorAll('.lab-screen, .lab-viewer-device')].find((f) => frameOf(f)?.contentWindow === source);
  const alone = (holder) => holder.matches('.lab-viewer-device');
  const SIGN = 'Scrolls: click the screen, then scroll';
  const MOUSE =
    '<svg viewBox="0 0 18 14" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="0.9" y="0.9" width="8" height="12.2" rx="4"/><path d="M4.9 3.6v2.2M12.6 5.4l2.2 2.4 2.2-2.4"/></svg>';

  /** what a figure shows of its scrolling @type {WeakMap<Element, { mark: HTMLElement, rail: HTMLElement, thumb: HTMLElement, top: number, view: number, full: number }>} */
  const parts = new WeakMap();
  const make = (tag, className, parent) => {
    const el = document.createElement(tag);
    el.className = className;
    parent.append(el);
    return el;
  };

  let live = null; // the figure whose screen has the wheel
  const setLive = (figure) => {
    if (live === figure) return;
    for (const [f, on] of [
      [live, false],
      [figure, true],
    ]) {
      if (!f) continue;
      f.toggleAttribute('data-lab-inside', on);
      Lab.post(frameOf(f)?.contentWindow, 'frame:inside', { on });
    }
    live = figure;
  };

  const dress = (figure) => {
    let p = parts.get(figure);
    if (p) return p;
    const device = figure.querySelector('.phone-frame');
    const mark = document.createElement('span');
    mark.className = 'lab-extent';
    mark.setAttribute('role', 'img');
    mark.setAttribute('aria-label', SIGN);
    mark.title = SIGN;
    mark.innerHTML = MOUSE;
    figure.querySelector('figcaption a')?.after(mark);
    const rail = make('div', 'lab-rail', device);
    p = { mark, rail, thumb: make('i', '', rail), top: 0, view: 1, full: 1 };
    rail.setAttribute('aria-hidden', 'true'); // the keyboard scrolls the screen itself
    parts.set(figure, p);
    device.addEventListener('pointerleave', () => live === figure && setLive(null));

    // the thumb is dragged; a press on the rail beside it goes there
    rail.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation(); // on the canvas a press beside a screen drags the canvas
      rail.setPointerCapture(e.pointerId);
      const box = rail.getBoundingClientRect();
      const thumb = p.thumb.getBoundingClientRect();
      const grip = e.clientY >= thumb.top && e.clientY <= thumb.bottom ? e.clientY - thumb.top : thumb.height / 2;
      const go = (ev) => {
        const share = (ev.clientY - grip - box.top) / Math.max(1, box.height - thumb.height);
        Lab.post(frameOf(figure)?.contentWindow, 'frame:to', { top: Math.min(1, Math.max(0, share)) * (p.full - p.view) });
      };
      go(e);
      rail.addEventListener('pointermove', go);
      const end = () => rail.removeEventListener('pointermove', go);
      for (const type of ['pointerup', 'pointercancel']) rail.addEventListener(type, end, { once: true });
    });
    return p;
  };

  Lab.on('frame:extent', (d, e) => {
    const figure = holderOf(e.source);
    if (!figure) return;
    const p = dress(figure);
    Object.assign(p, { top: +d.top || 0, view: +d.view || 1, full: +d.full || 1 });
    const scrolls = p.full > p.view;
    if (!scrolls && live === figure) setLive(null);
    figure.setAttribute('data-lab-extent', scrolls ? 'scrolls' : 'fits');
    const size = Math.max(0.08, p.view / p.full);
    p.thumb.style.height = `${size * 100}%`;
    p.thumb.style.top = `${(p.top / Math.max(1, p.full - p.view)) * (1 - size) * 100}%`;
  });
  // clicked through while it has the wheel: the new page in the frame hasn't been told
  Lab.on('canvas:hello', (d, e) => {
    if (live && holderOf(e.source) === live) Lab.post(/** @type {Window} */ (e.source), 'frame:inside', { on: true });
  });
  Lab.on('frame:press', (d, e) => {
    const figure = holderOf(e.source);
    if (figure && !alone(figure) && parts.get(figure)?.full > parts.get(figure)?.view) setLive(figure);
  });
})();
