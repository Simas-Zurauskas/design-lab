/* ============================================================
   LAB CHROME — screen: walking through the screens of the page a
   screen was opened from, for the full-screen viewer (viewer.js
   calls Lab.steps once its bar is there):
     ← →      the previous and the next screen, in the page's order
              ("3 of 14" in the bar; canvas/gallery.js stored it)
     Escape   back to that page
     Present  ?present in the address: only the screen — no bar, no
              name, no hotspots. It stays while you step and click
              through, and in a link you share.
   The keys work with focus inside the screen too: screen/bridge.js
   passes them up, except where a field or a control has use for them.
   On a phone-sized window, where the screen fills the page, the bar
   is one button in the strip the phone's own status bar takes: there
   it covers nothing of the design.
   ============================================================ */

(() => {
  if (Lab.hosted || Lab.bare) return;

  const el = (tag, className, props = {}) => Object.assign(document.createElement(tag), { className, ...props });
  const arrow = (d) =>
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;

  let presenting = !!new URLSearchParams(location.search).has('present');
  /** a screen's address as this viewing shows it: with ?present or without */
  const address = (href) => {
    const url = new URL(href, location.href);
    url.searchParams.delete('present');
    if (presenting) url.search += url.search ? '&present' : '?present';
    return url.href;
  };
  const show = () => {
    document.documentElement.classList.toggle('lab-presenting', presenting);
    document.dispatchEvent(new CustomEvent('lab:presenting')); // hotspots/host.js turns them off
  };

  /**
   * @param {object} viewing
   * @param {Element | null} viewing.bar
   * @param {string} viewing.gallery the page the screens are walked through on, and gone back to
   * @param {string} viewing.entry the screen that was opened
   * @param {(url: string) => void} viewing.open shows a screen of that page
   */
  Lab.steps = ({ bar, gallery, entry, open }) => {
    /** @type {string[]} the screens' addresses */
    let order = [];
    try {
      order = JSON.parse(Lab.session.get(`lab:order:${Lab.path(gallery)}`) ?? '[]');
    } catch {
      // cut off, or not ours: no steps
    }
    const indexOf = (url) => order.findIndex((s) => Lab.path(s) === Lab.path(url));
    let at = indexOf(location.href);
    if (at < 0) at = indexOf(entry); // clicked through to a screen that isn't on that page: steps go on from the one that is
    let going = ''; // asked for, not loaded yet: a load that was still on its way must not take the count back

    const steps = el('div', 'lab-seg lab-steps');
    steps.setAttribute('role', 'group');
    steps.setAttribute('aria-label', 'Screens');
    const button = (label, key, d) => {
      const b = el('button', '', { type: 'button', title: `${label} (${key})`, innerHTML: arrow(d) });
      b.setAttribute('aria-label', label);
      return b;
    };
    const previous = button('Previous screen', '←', 'M19 12H5m7 7-7-7 7-7');
    const next = button('Next screen', '→', 'M5 12h14m-7-7 7 7-7 7');
    const count = el('span', 'lab-steps-count');
    count.setAttribute('role', 'status');
    steps.append(previous, count, next);

    const render = () => {
      count.textContent = `${at + 1} of ${order.length}`;
      previous.setAttribute('aria-disabled', String(at === 0)); // not `disabled`: that would drop the keyboard's focus
      next.setAttribute('aria-disabled', String(at === order.length - 1));
    };
    const step = (by) => {
      const to = at < 0 ? undefined : order[at + by];
      if (!to) return;
      at += by;
      going = to;
      render();
      open(address(to));
    };
    previous.addEventListener('click', () => step(-1));
    next.addEventListener('click', () => step(1));

    const present = el('button', 'lab-btn', { type: 'button', textContent: 'Present', title: 'Only the screen. ← → step through the screens, Esc goes back' });
    present.addEventListener('click', () => {
      presenting = true;
      show();
      try {
        history.replaceState(history.state, '', address(location.href));
      } catch {
        // file://: the address can't change; a reload brings the bar back
      }
    });

    if (at >= 0 && order.length > 1) {
      bar?.querySelector('[data-lab-gallery]')?.after(steps);
      render();
    }
    bar?.append(present);
    show();

    const press = (key) => {
      if (key === 'Escape') location.href = gallery;
      else step(key === 'ArrowRight' ? 1 : -1);
    };
    addEventListener('keydown', (e) => {
      if (!Lab.isViewerKey(e)) return;
      e.preventDefault();
      press(e.key);
    });

    return {
      address,
      press,
      /** a screen has loaded: clicked through to, stepped to, or reset */
      arrived(url) {
        if (going && Lab.path(going) !== Lab.path(url)) return;
        going = '';
        const now = indexOf(url);
        if (now < 0 || at < 0) return;
        at = now;
        render();
      },
      /** the page is the screen (a phone-sized window): the bar folds into one button, and ?present goes along with links */
      onPhone() {
        addEventListener('click', carry, true);
        if (!bar) return;
        const more = el('button', 'lab-bar-more', { type: 'button', innerHTML: arrow('M5 12h.01M12 12h.01M19 12h.01') });
        more.setAttribute('aria-label', 'Lab controls');
        const fold = (folded) => {
          bar.classList.toggle('lab-bar--folded', folded);
          more.setAttribute('aria-expanded', String(!folded));
        };
        bar.classList.add('lab-bar--phone');
        bar.prepend(more);
        fold(true);
        more.addEventListener('click', () => fold(!bar.classList.contains('lab-bar--folded')));
        addEventListener('pointerdown', (e) => e.target instanceof Node && !bar.contains(e.target) && fold(true), true);
      },
    };
  };

  // on the way down, before the link is followed
  const carry = (e) => {
    const a = presenting && e.target instanceof Element && e.target.closest('a[href]');
    if (a instanceof HTMLAnchorElement && /\/screen-[^/]*$/.test(Lab.path(a.href) ?? '')) a.href = address(a.href);
  };
})();
