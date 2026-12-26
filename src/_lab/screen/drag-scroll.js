/* ============================================================
   LAB CHROME — screen: drag-to-scroll. On a desktop browser a phone screen has no
   touch, so any scrollable area (horizontal rails, vertical
   lists, the screen itself) can be grabbed and dragged with the
   mouse — the way it would behave under a finger. Works on top
   of normal wheel/trackpad scrolling, never replaces it.
   A press never starts the browser's own drag-and-drop (a link
   or image picked up as a ghost): a phone has none, and it took
   the pointer away from the scroll mid-drag. Text doesn't select
   either (screen.css). A design that handles a drag itself keeps it:
   cancel its pointerdown, or mark it draggable="true".
   Classic script (not a module) so it also runs from file://.
   ============================================================ */

(() => {
  const DRAG_THRESHOLD = 4; // px before a press counts as a drag (not a click)

  /** @param {Event} e — on something the design made draggable */
  const draggable = (e) => e.target instanceof Element && !!e.target.closest('[draggable="true"]');
  document.addEventListener('dragstart', (e) => draggable(e) || e.preventDefault());

  // Snapping and smooth scrolling would each pull at a scroller that follows the pointer: off for the drag, inline
  // (over the design's CSS), then back to exactly what the design had inline
  const FREE = { 'scroll-snap-type': 'none', 'scroll-behavior': 'auto' };
  const free = (scrollers) => {
    const had = [...new Set(scrollers)]
      .filter((s) => s instanceof HTMLElement)
      .flatMap((s) => Object.keys(FREE).map((name) => ({ s, name, value: s.style.getPropertyValue(name), priority: s.style.getPropertyPriority(name) })));
    for (const { s, name } of had) s.style.setProperty(name, FREE[name], 'important');
    return () => had.forEach(({ s, name, value, priority }) => s.style.setProperty(name, value, priority)); // '' removes it
  };

  document.addEventListener('pointerdown', (e) => {
    // touch scrolls natively; leave secondary buttons and form controls alone
    if (e.pointerType === 'touch' || e.button !== 0) return;
    if (e.defaultPrevented || draggable(e) || Lab.editable(e)) return;

    // nearest scroller per axis, so a horizontal rail still lets the page scroll vertically under
    // the same drag — as a finger would
    const { x: scrollerX, y: scrollerY } = Lab.scrollersAt(e.target);
    if (!scrollerX && !scrollerY) return;

    const startX = e.clientX;
    const startY = e.clientY;
    const fromLeft = scrollerX ? scrollerX.scrollLeft : 0;
    const fromTop = scrollerY ? scrollerY.scrollTop : 0;
    let dragging = false;
    let restore = () => {};

    const onMove = (ev) => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      if (!dragging && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
      if (!dragging) {
        dragging = true;
        restore = free([scrollerX, scrollerY]);
        document.body.style.cursor = 'grabbing';
        document.body.style.userSelect = 'none';
      }
      if (scrollerX) scrollerX.scrollLeft = fromLeft - dx;
      if (scrollerY) scrollerY.scrollTop = fromTop - dy;
      ev.preventDefault(); // stop text/image selection mid-drag
    };

    // up or cancel, whichever comes first, ends the press — and takes all three listeners with it
    const onUp = () => {
      document.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerup', onUp);
      document.removeEventListener('pointercancel', onUp);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      restore();
      if (dragging) Lab.swallowNext('click'); // the drag must not also click the link / button underneath
    };

    document.addEventListener('pointermove', onMove);
    document.addEventListener('pointerup', onUp);
    document.addEventListener('pointercancel', onUp);
  });
})();
