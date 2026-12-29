/* ============================================================
   LAB CHROME — mode: the design's own theme modes (light / dark /
   any name) in the screens a page shows. theme.css names them,
   :root { --theme-modes: light dark }, and gives each its values
   under [data-theme="NAME"]; a screen wears one as
   <html data-theme="NAME">, set here by message ('mode:set' →
   core/lab.js). A frame's mode is the Mode switch's, else that of
   the nearest data-lab-mode around it (its figure, its group),
   else none: the page as written. The boards of the Components
   canvas, the themed parts of a standard page and the pictures of a store listing turn the same way. The switch is built here, on a page
   that shows screens or such boards in a design with two modes or
   more, and remembered per page for the tab. A screen opened from a page opens in the mode its frame
   had there.
   A round's variant has a look of its own: there the modes are
   those its stylesheet names, .r1-v01 { --theme-modes: day night },
   read from its board and from the body of its screens.
   Wireframes are gray and have none.
   On the Design System page a block marked data-lab-each-mode
   is shown once per mode.
   Loaded by shell/controls.html and, on a screen opened on its
   own only, by screen/chrome.html. The lab's Light / Dark is
   another thing: shell/theme.js.
   ============================================================ */

(() => {
  const me = document.currentScript;
  const dir = Lab.dir(location.href);
  const section = document.body.dataset.section ?? dir.split('/').at(-2);
  const fullScreen = !!document.querySelector('[data-lab-bar]');
  const AS_SET = 'as-set';

  const declared = (el) => getComputedStyle(el).getPropertyValue('--theme-modes').trim().split(/\s+/).filter(Boolean);
  const modesHere = () => {
    if (section === 'wireframes') return [];
    const variants = [...new Set([document.body, ...document.querySelectorAll('.lab-board')].flatMap(declared))];
    return variants.length || section === 'explorations' ? variants : declared(document.documentElement);
  };
  const label = (mode) => mode[0].toUpperCase() + mode.slice(1);

  let modes = [];
  let chosen = AS_SET;
  const frames = () => [...document.querySelectorAll('iframe')];
  const boards = () =>
    /** @type {HTMLElement[]} */ ([
      ...(section === 'components' ? document.querySelectorAll('[data-canvas] .lab-board') : []),
      ...document.querySelectorAll('[data-lab-themed] .kt-ground, .kt-shot .lab-artboard'),
    ]);
  const modeOf = (shown) => (chosen === AS_SET ? (shown.closest('[data-lab-mode]')?.getAttribute('data-lab-mode') ?? '') : chosen);
  const send = (frame) => {
    const mode = modeOf(frame);
    frame.dataset.labWears = mode; // for Lab.renew
    if (mode || modes.length > 1) Lab.post(frame.contentWindow, 'mode:set', { mode });
  };
  const turn = () => {
    frames().forEach(send);
    for (const board of boards()) {
      const mode = modeOf(board);
      if (mode) board.dataset.theme = mode;
      else delete board.dataset.theme;
    }
  };
  Lab.on('canvas:hello', (d, e) => {
    const frame = frames().find((f) => f.contentWindow === e.source); // only our own screens
    if (frame) send(frame);
  });

  // a screen opened from here is a page of its own: it starts in the mode it had in its frame
  const FULL = `lab:mode:${dir}(full screen)`;
  document.addEventListener('click', (e) => {
    const frame = e.target instanceof Element && e.target.closest('.lab-screen > figcaption a')?.closest('.lab-screen').querySelector('iframe');
    if (frame) Lab.session.set(FULL, modeOf(frame));
  });

  const start = () => {
    modes = modesHere();
    if (modes.length < 2) return turn();

    for (const block of document.querySelectorAll('[data-lab-each-mode]')) {
      const shown = modes.map((mode) => {
        const box = document.createElement('div');
        box.className = 'kt-mode';
        box.dataset.theme = mode;
        const name = document.createElement('p');
        name.className = 'kt-mode-name';
        name.textContent = label(mode);
        box.append(name, block.cloneNode(true));
        return box;
      });
      block.replaceWith(...shown);
    }

    if (!fullScreen && !frames().length && !boards().length) return;
    const field = document.createElement('div');
    field.className = 'lab-seg-field lab-mode-field';
    field.title = fullScreen ? 'The theme mode of this screen' : 'The theme mode of everything here. As set: the one a screen or its group asks for';
    field.innerHTML = '<span class="lab-seg-label">Mode</span><div data-lab-toggle="mode" class="lab-seg" role="group" aria-label="Theme mode"></div>';
    for (const mode of fullScreen ? modes : [AS_SET, ...modes]) {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.mode = mode;
      button.textContent = mode === AS_SET ? 'As set' : label(mode);
      field.querySelector('.lab-seg').append(button);
    }
    me.before(field);
    const own = document.documentElement.dataset.theme ?? '';
    Lab.toggle('mode', {
      key: fullScreen ? FULL : `lab:mode:${Lab.path(location.href)}`,
      fallback: !fullScreen ? AS_SET : modes.includes(own) ? own : modes[0],
      onChange: (mode) => {
        chosen = mode;
        turn();
        // on a phone-sized window this page is the screen
        if (fullScreen && !document.querySelector('.lab-viewer')) document.documentElement.dataset.theme = mode;
      },
    });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
