/* ============================================================
   LAB CHROME — shell: the sidebar's behavior. Marks the current
   section (from <body data-section="…">, so adding a section needs
   no CSS) and the current page in a section's page tabs
   ([data-lab-pages] — Explorations' rounds), and runs the light /
   dark switch at the bottom.
   Loaded at the end of shell/sidebar.html.
   ============================================================ */

(() => {
  Lab.memory.clear(); // a screen opened from here in this tab starts anew
  /** @param {Element} link */
  const mark = (link) => {
    link.setAttribute('aria-current', 'page');
    link.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' }); // the row it sits in may be longer than the window (shell.css)
  };
  const section = document.body.dataset.section;
  for (const a of document.querySelectorAll('.lab-nav [data-side]')) {
    if (a.getAttribute('data-side') === section) mark(a);
  }
  // page tabs sit in the header, after this script: mark them once the page is parsed
  document.addEventListener('DOMContentLoaded', () => {
    for (const a of document.querySelectorAll('[data-lab-pages] a[href]')) {
      if (Lab.path(a.getAttribute('href')) === Lab.path(location.href)) mark(a);
    }
  });

  if (!Lab.theme) return; // theme.js stands down on a page the lab itself shows — nothing to switch there
  const theme = Lab.toggle('theme', { store: Lab.local, key: Lab.theme.key, fallback: Lab.theme.get(), onChange: Lab.theme.apply });
  // the system or another tab switched it — keep the switch in step (without saving a choice)
  document.addEventListener('lab:theme', (/** @type {CustomEvent<string>} */ e) => theme.get() !== e.detail && theme.set(e.detail, false));
})();
