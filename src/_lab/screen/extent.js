/* ============================================================
   LAB CHROME — screen: how far this screen scrolls, told to the
   page it stands on (frame/frame.js puts a sign beside its name and
   draws the scrollbar). A sheet and the canvas keep the wheel for
   themselves, so a screen that scrolls looks like one that doesn't;
   pressed, it gets the wheel until the pointer leaves it (frame:inside).
   Messages (core/lab.js) → page: frame:extent | frame:press;
   ← page: canvas:host | frame:inside | frame:to.
   ============================================================ */

(() => {
  if (!Lab.hosted) return;

  const SLACK = 8; // px over the frame that nobody would call scrolling
  let framed = false; // the page around it draws a frame that asks for this
  let inside = false; // the wheel is this screen's

  const over = (el) => el.scrollHeight - el.clientHeight;
  // the page, or the largest area that scrolls down inside an app screen: a small list in a corner is not "the screen
  // scrolls", and a page a few pixels too tall is not what scrolls when a long list stands in it
  const main = () => {
    const page = Lab.page();
    if (over(page) > innerHeight * 0.25) return page;
    let best = null;
    for (const el of document.body.querySelectorAll('*')) {
      if (over(el) <= SLACK || el.clientHeight < innerHeight * 0.4 || el.clientWidth < innerWidth * 0.35) continue;
      if (el.matches('textarea') || !Lab.scrollAxes(el).y) continue;
      if (!best || el.clientHeight * el.clientWidth > best.clientHeight * best.clientWidth) best = el;
    }
    return best && over(best) > over(page) ? best : over(page) > SLACK ? page : best;
  };

  let scroller = null;
  let queued = false;
  const tell = () => {
    queued = false;
    const el = scroller ?? Lab.page();
    Lab.post(window.parent, 'frame:extent', scroller ? { top: el.scrollTop, view: el.clientHeight, full: el.scrollHeight } : { top: 0, view: 1, full: 1 });
  };
  const measure = () => {
    if (!framed) return;
    scroller = main();
    Lab.framed = innerWidth >= 1024 ? scroller : null; // a desktop's frame has its scrollbar (scroll-indicators.js draws no second one)
    tell();
  };

  Lab.on('canvas:host', (d, e) => {
    if (e.source !== window.parent) return;
    framed = true;
    measure();
  });
  Lab.on('frame:inside', (d, e) => {
    if (e.source === window.parent) inside = !!d.on;
  });
  Lab.on('frame:to', (d, e) => {
    if (e.source === window.parent) scroller?.scrollTo({ top: Number(d.top) || 0, behavior: 'instant' });
  });

  addEventListener('load', measure);
  addEventListener('resize', measure);
  new ResizeObserver(measure).observe(document.body);
  let timer = 0;
  addEventListener('click', () => {
    clearTimeout(timer);
    timer = setTimeout(measure, 350); // what the click opened has its size
  });
  addEventListener(
    'scroll',
    () => {
      if (!framed || queued) return;
      queued = true;
      requestAnimationFrame(tell);
    },
    { capture: true, passive: true },
  );
  addEventListener('pointerdown', (e) => framed && e.button === 0 && Lab.post(window.parent, 'frame:press'), true);

  // before the bridge, which would pass the wheel up; at an end nothing moves, so the page doesn't run off with it
  addEventListener(
    'wheel',
    (e) => {
      if (!inside || e.ctrlKey || e.metaKey) return;
      e.stopImmediatePropagation();
      if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      const { y } = Lab.scrollersAt(e.composedPath()[0]);
      if (!y || (e.deltaY < 0 ? y.scrollTop <= 0 : y.scrollTop + y.clientHeight >= y.scrollHeight - 1)) e.preventDefault();
    },
    { capture: true, passive: false },
  );
})();
