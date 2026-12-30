/* ============================================================
   LAB CHROME — canvas: what a screen's name label can do besides
   opening it: ↺ reset (and ↺ Reset all in the header), and copying
   a link to the screen in its place on this page (the button is
   added here, so a page's markup has none).
   A reset lights up (.lab-btn-alert) while its screen is away from
   how it opened: navigated inside its frame, or changed in place
   ('screen:changed' from screen/interact.js). Resetting loads the
   frame's original page anew (Lab.renew). A reload of this page keeps the screens as they
   were, resets lit (core/keep.js). Loaded by canvas/canvas.html and
   sheet/sheet.html.
   ============================================================ */

(() => {
  const resetAll = document.querySelector('[data-reset-all]');
  const figures = [...document.querySelectorAll('.lab-screen')].filter((f) => f.querySelector('iframe') && f.querySelector('[data-reset]'));
  const refreshAll = () =>
    resetAll?.classList.toggle(
      'lab-btn-alert',
      figures.some((f) => f.querySelector('[data-reset]').classList.contains('lab-btn-alert')),
    );
  const srcOf = (figure) => Lab.path(Lab.srcOf(figure.querySelector('iframe')));
  // a screen keeps its key when an edit adds or moves others; shown twice, it's the first, the second…
  const kept = Lab.keepScreens(
    figures.map((f, i) => [`${srcOf(f)} ${figures.slice(0, i).filter((g) => srcOf(g) === srcOf(f)).length}`, f.querySelector('iframe')]),
  );
  const loaded = new Set();
  const reset = (figure) => {
    const frame = figure.querySelector('iframe');
    kept.drop(frame);
    if (!loaded.has(frame) || frame.hasAttribute('data-lab-resting')) return; // still on its way to how it opens, or out of sight (frame/rest.js)
    frame.dataset.resetting = '1';
    Lab.renew(frame, Lab.srcOf(frame));
  };

  for (const figure of figures) {
    const frame = figure.querySelector('iframe');
    const button = figure.querySelector('[data-reset]');
    const original = srcOf(figure);
    button.setAttribute('aria-label', `Reset ${Lab.titleOf(figure)}`);
    const arrived = () => {
      if (frame.hasAttribute('data-lab-resting')) return; // emptied
      let away;
      if (frame.dataset.resetting) {
        delete frame.dataset.resetting;
        away = false;
      } else {
        try {
          away = Lab.path(frame.contentWindow.location.href) !== original; // Lab.path: a host's redirect to /screen-03 is still screen-03.html
        } catch {
          away = loaded.has(frame); // file://: frames are opaque — any later load means it moved on
        }
      }
      loaded.add(frame);
      if (kept.arrive(frame)) away = true;
      button.classList.toggle('lab-btn-alert', away);
      refreshAll();
    };
    frame.addEventListener('load', arrived);
    frame.addEventListener('lab:rest', () => {
      kept.rest(frame);
      loaded.delete(frame); // the next load is how it opens, not a step in it
    });
    if (kept.loaded(frame)) arrived();
    button.addEventListener('click', () => reset(figure));
  }

  // a screen changed its own state in place — away from how it opened, too
  Lab.on('screen:changed', (d, e) => {
    const figure = figures.find((f) => f.querySelector('iframe').contentWindow === e.source);
    if (!figure) return;
    figure.querySelector('[data-reset]').classList.add('lab-btn-alert');
    refreshAll();
  });

  resetAll?.addEventListener('click', () => figures.forEach(reset));

  // the order the full-screen viewer steps through (screen/steps.js): each screen once, those of another section too (a
  // feature's page has today's beside the new ones)
  const order = figures.map((f) => new URL(Lab.srcOf(f.querySelector('iframe')), location.href).href);
  const own = order.filter((url, i) => Lab.sameLab(url) && order.findIndex((u) => Lab.path(u) === Lab.path(url)) === i);
  Lab.session.set(`lab:order:${Lab.path(location.href)}`, JSON.stringify(own));

  /* ---- copy a link ---- */

  const COPIED = 1600; // ms the button says what happened
  for (const figure of document.querySelectorAll('.lab-screen:not([data-lab-twin])')) {
    const caption = figure.querySelector('figcaption');
    const name = figure.id || Lab.slug(figure); // what Lab.linked finds
    if (!caption || !name) continue;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'lab-btn';
    button.dataset.copyLink = '';
    button.title = 'Copy a link to this screen on this page';
    button.setAttribute('aria-label', `Copy link to ${caption.querySelector('a')?.textContent.trim() || name}`);
    button.innerHTML =
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg><span role="status"></span>';
    const said = button.querySelector('span');
    let timer = 0;
    button.addEventListener('click', async () => {
      const link = new URL(location.href);
      link.hash = name;
      if (await Lab.copy(link.href)) said.textContent = 'Copied';
      else {
        // the browser refuses: the address bar holds the link
        history.replaceState(history.state, '', link);
        said.textContent = 'In the address bar';
      }
      clearTimeout(timer);
      timer = setTimeout(() => (said.textContent = ''), COPIED);
    });
    caption.append(button);
  }
})();
