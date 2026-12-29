/* ============================================================
   LAB CHROME — toc: the page's groups in a list — a table of
   contents with how many screens (or boards) each holds.
   On a canvas: the group titles, in its top-left corner. A name
   zooms to its group exactly as clicking the title does
   (canvas/canvas.js), and fitting keeps clear of the list.
   On a sheet: its sections that have an id, in a column of their
   own beside it, once there are two. A name scrolls to its section;
   the one in view is marked and its id is in the address, so what
   is copied from there opens the page at it.
   Header switch (toc/toggle.html): Off / On — starts On, or Off
   where the page is too narrow for it; remembered per page for the
   tab. Loaded by canvas/canvas.html and sheet/sheet.html.
   Classic script (not a module) so it also runs from file://.
   ============================================================ */

(() => {
  const page = document.querySelector('[data-canvas], [data-lab-sheet]');
  if (!(page instanceof HTMLElement)) return;
  const sheet = page.matches('[data-lab-sheet]') ? page : null;
  // what each row stands for
  const places = /** @type {HTMLElement[]} */ (
    [...page.querySelectorAll(sheet ? '.lab-sheet-section[id]' : '.lab-group')].filter(
      (p) => p instanceof HTMLElement && !!Lab.titleOf(p) && (!!sheet || !!p.querySelector('.lab-group-title')),
    )
  );
  if (places.length < (sheet ? 2 : 1)) return; // nothing to list — the header switch hides itself too (toc.css)

  const el = (tag, className, text) => {
    const e = document.createElement(tag);
    if (className) e.className = className;
    if (text) e.textContent = text;
    return e;
  };
  const nav = el('nav', sheet ? 'lab-toc lab-toc--sheet' : 'lab-toc');
  nav.dataset.canvasToc = '';
  nav.setAttribute('aria-label', 'Groups');
  const list = el('ol');
  const rows = places.map((place) => {
    const name = Lab.titleOf(place);
    const count = place.querySelectorAll('.lab-screen:not([data-lab-twin])').length || place.querySelectorAll('.lab-board').length;
    const button = el('button');
    button.type = 'button';
    button.title = sheet ? name : `Zoom to ${name}`;
    button.append(el('span', '', name));
    if (count) button.append(el('span', 'lab-toc-count', String(count)));
    button.addEventListener('click', () => {
      if (sheet) Lab.goTo(place.id);
      else /** @type {HTMLElement} */ (place.querySelector('.lab-group-title')).click(); // the canvas's own zoom to the group (canvas.js)
    });
    const item = el('li');
    item.append(button);
    list.append(item);
    return button;
  });
  nav.append(el('p', 'lab-toc-head', 'Groups'), list);
  // on a narrow canvas the list would cover most of it; beside a narrow sheet it would leave the designs too little room
  const room = page.offsetWidth >= (sheet ? 1200 : 600);
  (sheet ?? page.querySelector('[data-canvas-world]')).before(nav);
  // mouse clicks don't park focus on the list, so Space stays the hand tool
  nav.addEventListener('pointerdown', (e) => e.target instanceof Element && e.target.closest('button') && e.preventDefault());

  Lab.toggle('toc', {
    modes: ['off', 'on'],
    fallback: room ? 'on' : 'off',
    onChange: (m) => {
      nav.hidden = m !== 'on';
    },
  });
  if (!sheet) return;

  /* ---- a sheet: the section in view ---- */

  let current = -1;
  // the section a click or a #link went to stays the marked one while the sheet rests there: short sections share a
  // window, and the last ones can't reach its top
  let asked = -1;
  let restedAt = -1; // where the sheet stopped for it; -1: still on its way
  const inView = () => {
    const { top, bottom } = sheet.getBoundingClientRect();
    const { top: from, bottom: to } = places[asked].getBoundingClientRect();
    return from < bottom && to > top;
  };
  const nowAt = () => {
    if (restedAt >= 0 && Math.abs(sheet.scrollTop - restedAt) > 4) asked = -1; // somebody scrolled on
    if (asked >= 0 && inView()) return asked;
    if (sheet.scrollTop <= 0) return 0;
    if (sheet.scrollTop + sheet.clientHeight >= sheet.scrollHeight - 2) return places.length - 1; // it may be too short to get further up
    // the last one that has reached the upper third
    const { top, height } = sheet.getBoundingClientRect();
    return Math.max(
      0,
      places.findLastIndex((p) => p.getBoundingClientRect().top <= top + height / 3),
    );
  };
  const mark = () => {
    const now = nowAt();
    if (now === current) return;
    rows[current]?.removeAttribute('aria-current');
    rows[now].setAttribute('aria-current', 'true');
    if (!nav.hidden) rows[now].scrollIntoView({ block: 'nearest' }); // a list longer than the window
    current = now;
  };
  let queued = false;
  let timer = 0;
  const rest = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      restedAt = sheet.scrollTop;
      // a #link to something in this section says more than its id
      const named = Lab.linked(sheet);
      if (!named || !places[current].contains(named)) history.replaceState(history.state, '', `#${encodeURIComponent(places[current].id)}`);
    }, 200);
  };
  const go = () => {
    const named = Lab.linked(sheet);
    asked = named ? places.findIndex((p) => p.contains(named)) : -1;
    restedAt = -1;
    mark();
    if (asked >= 0) rest();
  };
  addEventListener('hashchange', go);
  sheet.addEventListener(
    'scroll',
    () => {
      rest();
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => {
        queued = false;
        mark();
      });
    },
    { passive: true },
  );
  go();
})();
