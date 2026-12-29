/* ============================================================
   LAB CHROME — shell: the page menu. A section with several pages
   (Explorations' rounds, Wireframes' packages) lists them once, as
   plain links in <nav data-lab-pages aria-label="Rounds">, beside
   its title. This makes the list a menu under one button that names
   the page you are on. Tab or ↑ ↓ goes through it, Escape closes it.
   Loaded by shell/controls.html, right after the list, so the plain
   links are never painted.
   ============================================================ */

(() => {
  const nav = document.querySelector('[data-lab-pages]');
  if (!(nav instanceof HTMLElement)) return;
  const links = /** @type {HTMLAnchorElement[]} */ ([...nav.querySelectorAll('a[href]')]);
  const at = Lab.path(location.href);
  const leads = (to) => links.find((a) => Lab.path(a.getAttribute('href')) === to);
  const here = leads(at) ?? leads(at.replace(/-flow$/, '')); // a flow is its page's screens on the canvas
  here?.setAttribute('aria-current', 'page');

  const list = nav.getAttribute('aria-label') ?? 'Pages';
  const name = here?.textContent?.trim() ?? list; // a page that is not in the list, e.g. a preview
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'lab-btn lab-pages-button';
  button.setAttribute('aria-label', here ? `${list}: ${name}` : list);
  button.innerHTML =
    '<span></span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
  /** @type {HTMLElement} */ (button.firstElementChild).textContent = name;

  nav.id ||= 'lab-pages';
  nav.className = 'lab-menu lab-pages';
  nav.setAttribute('popover', '');
  button.setAttribute('popovertarget', nav.id);
  nav.before(button);

  nav.addEventListener('toggle', (e) => {
    if (/** @type {ToggleEvent} */ (e).newState === 'open') (here ?? links[0])?.focus();
  });
  nav.addEventListener('keydown', (e) => {
    const now = links.indexOf(/** @type {HTMLAnchorElement} */ (document.activeElement));
    const to = { ArrowDown: now + 1, ArrowUp: now - 1, Home: 0, End: links.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault(); // not the canvas's or the page's to scroll with
    links.at(to % links.length)?.focus();
  });
  addEventListener('pagehide', () => nav.hidePopover()); // Back must not find it open
})();
