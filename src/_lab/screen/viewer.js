/* ============================================================
   LAB CHROME — screen: the full-screen viewer + its bar. A screen
   opened on its own (its name clicked on a canvas, a typed URL) is
   presented as a device: centered on the lab background, true size
   (scaled down only to fit the window), named above. The screen
   runs inside at exactly the size of the device it is drawn for
   (core/tokens.css), so it never meets the window edges. Clicking through
   keeps the address bar and title on the current screen (a reload
   or a shared link lands there). ↺ Reset works like the gallery's:
   it lights up once you've left the screen you opened or changed it
   (interact.js), and brings that screen back in place — lit or not:
   a change made by a design's script may go unseen.
   No device on a phone-sized window (there the screen IS the
   device): the bar works there too, navigating the page itself.
   Its bar also steps through the screens of the page it was opened
   from, and hides for ?present (steps.js).
   ?bare in the address is the raw page — none of this — and stays
   while you click from screen to screen.
   ============================================================ */

(() => {
  if (Lab.hosted) return; // on a canvas: no bar, no viewer
  if (Lab.bare) {
    // on the way down, before the link is followed: the next screen opens bare too
    const carry = (e) => {
      const a = e.target instanceof Element && e.target.closest('a[href]');
      if (!(a instanceof HTMLAnchorElement) || !/\/screen-[^/]*$/.test(Lab.path(a.href) ?? '')) return;
      if (!new URLSearchParams(a.search).has('bare')) a.search += a.search ? '&bare' : '?bare';
    };
    for (const type of ['click', 'auxclick']) addEventListener(type, carry, true);
    return;
  }

  const bar = document.querySelector('[data-lab-bar]');
  const reset = bar?.querySelector('[data-lab-reset]');
  if (bar instanceof HTMLElement) bar.hidden = false;
  for (const t of document.querySelectorAll('template[data-lab-alone]'))
    t.replaceWith(document.importNode(/** @type {HTMLTemplateElement} */ (t).content, true));

  const KEY = 'lab:entry';
  const GALLERY = 'lab:gallery';
  const samePage = (a, b) => Lab.path(a) === Lab.path(b);

  // Entry = the screen this viewing started on. A fresh open (from a gallery, a typed URL) arms it;
  // a reload, Back/Forward, or clicking from one screen to the next (raw page) keeps it.
  const nav = Lab.navType();
  const from = Lab.cameFrom();
  const inSection = !!from && from.origin === location.origin && Lab.dir(from.href) === Lab.dir(location.href);
  const fromScreen = inSection && !!from && /(^|\/)screen-[^/]*$/.test(Lab.path(from.href) ?? '');
  let entry = Lab.session.get(KEY);
  if (!entry || Lab.dir(entry) !== Lab.dir(location.href) || (nav === 'navigate' && !fromScreen)) {
    entry = location.href.replace(/#.*$/, ''); // going back to an address that only differs by its #hash loads nothing
    Lab.session.set(KEY, entry);
    // ‹ Gallery returns to the section page this viewing was opened from (a section can have several — Explorations'
    // rounds); opened any other way (a typed URL, a shared link), to the section's index.html
    Lab.session.set(GALLERY, inSection && from ? from.href : '');
  }
  const gallery = Lab.session.get(GALLERY);
  const back = bar?.querySelector('[data-lab-gallery]');
  if (back instanceof HTMLAnchorElement && gallery && Lab.dir(gallery) === Lab.dir(location.href)) back.href = gallery;
  const home = back instanceof HTMLAnchorElement ? back.href : 'index.html';
  const go = (url) => {
    // that screen is the opened one now: ↺ Reset brings back what is shown
    entry = url;
    Lab.session.set(KEY, url);
  };
  const light = (away) => reset?.classList.toggle('lab-btn-alert', away);

  if (!Lab.viewed()) {
    // raw page: the address bar is the screen
    const steps = Lab.steps({ bar, gallery: home, entry, open: (url) => (go(url), Lab.memory.clear(), location.replace(url)) });
    steps.onPhone();
    light(!samePage(location.href, entry));
    reset?.addEventListener('click', () => {
      Lab.memory.clear();
      location.href = steps.address(entry);
    });
    return;
  }

  const ROOM_X = 64; // px of window kept free across
  const ROOM_Y = 136; // px kept free down: lab bar, name, breathing room

  const viewer = document.createElement('div');
  viewer.className = 'lab-viewer';
  viewer.innerHTML =
    '<div class="lab-viewer-stage"><p class="lab-viewer-title"></p>' +
    '<div class="lab-viewer-device"><div class="lab-viewer-bezel"><iframe></iframe></div></div></div>';
  // it starts in the mode it was opened in (mode/mode.js), before it paints
  const mode = Lab.session.get(`lab:mode:${Lab.dir(location.href)}(full screen)`);
  if (mode) viewer.querySelector('iframe').name = JSON.stringify({ mode });
  // the screen renders inside the device instead — drop this page's own copy (the lab bar and the
  // scripts stay; nothing after this point has been parsed yet)
  for (const el of [...document.body.children]) if (!el.matches('[data-lab-bar], script, style')) el.remove();
  document.body.prepend(viewer);
  document.documentElement.classList.add('lab-viewing');

  const title = viewer.querySelector('.lab-viewer-title');
  const frame = viewer.querySelector('iframe');
  title.textContent = frame.title = document.title;
  frame.src = location.href;

  const kept = Lab.keepScreens([['screen', frame]]);
  let loaded = false;
  let resetting = false;
  const steps = Lab.steps({
    bar,
    gallery: home,
    entry,
    open(url) {
      go(url);
      resetting = true;
      kept.drop(frame);
      Lab.renew(frame, url); // a new frame: it opens as it would from the gallery, and adds no step to the browser's history
    },
  });
  frame.addEventListener('load', () => {
    let away;
    try {
      const url = frame.contentWindow.location.href;
      document.title = title.textContent = frame.title = frame.contentDocument.title;
      steps.arrived(url);
      if (steps.address(url) !== location.href) history.replaceState(history.state, '', steps.address(url));
      away = !samePage(url, entry);
    } catch {
      away = loaded && !resetting; // file://: frames are opaque — any later load means you moved on
    }
    if (kept.arrive(frame)) away = true;
    loaded = true;
    resetting = false;
    light(away);
  });
  reset?.addEventListener('click', () => {
    resetting = true;
    kept.drop(frame);
    Lab.renew(frame, entry);
  });
  // the screen says which one it is and what it is drawn for — on file:// nothing else can — and learns that the viewer takes its keys (bridge.js)
  Lab.on('canvas:hello', (d, e) => {
    if (e.source !== frame.contentWindow) return;
    document.title = title.textContent = frame.title = d.title;
    steps.arrived(d.page);
    Lab.post(frame.contentWindow, 'canvas:host', { host: 'viewer' });
    // it may be drawn for another device than the one before it
    viewer.dataset.labDevice = d.device ?? 'phone';
    for (const side of ['w', 'h']) viewer.style.setProperty(`--lab-device-${side}`, d[side] ?? '');
    fit();
  });
  Lab.on('canvas:key', (d, e) => e.source === frame.contentWindow && steps.press(d.key));
  // a chip / switch / choice changed inside (interact.js): the screen is away from how it opened
  Lab.on('screen:changed', (d, e) => e.source === frame.contentWindow && light(true));

  const fit = () => {
    // the device with its bezel — sizes from core/tokens.css (0 if unreadable: then it simply never scales down)
    const css = getComputedStyle(viewer);
    const px = (name) => parseFloat(css.getPropertyValue(name)) || 0;
    const w = px('--lab-device-w') + 2 * px('--lab-bezel-w');
    const h = px('--lab-device-h') + 2 * px('--lab-bezel-w');
    const s = Math.min(1, (innerWidth - ROOM_X) / w, (innerHeight - ROOM_Y - px('--lab-viewer-foot')) / h);
    viewer.style.setProperty('--s', String(Math.max(0.3, s)));
  };
  fit(); // the first screen's device is on this page's own <html>
  addEventListener('resize', fit);
})();
