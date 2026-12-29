/* ============================================================
   LAB CHROME — find: a screen, a group or a board by its name.
   "/", ⌘/Ctrl K (also with focus inside a screen) or the header's
   button opens the box: first what is on this page, then, once
   something is typed, the screens of every other page. Choosing is
   a plain link: on this page it sets the #hash, which the canvas or
   sheet goes to (Lab.linked); elsewhere it opens that page at it.
   Other pages come from lab-index.js, the map of `yarn links --json`
   next to the sections (scripts/lib/find-index.mjs). It is a script
   because file:// can't fetch, and loads when the box first opens.
   Loaded by canvas/canvas.html and sheet/sheet.html, which hand it
   the keys (Lab.find).
   Classic script (not a module) so it also runs from file://.
   ============================================================ */

(() => {
  const root = document.querySelector('[data-canvas-world], [data-lab-sheet]');
  if (!(root instanceof HTMLElement)) return;
  const MOST = 60; // rows drawn at once

  const el = (tag, className, text = '') => {
    const e = document.createElement(tag);
    e.className = className;
    e.textContent = text;
    return e;
  };
  // letters without their accents: "zinute" finds "Žinutė"
  const plain = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  /** @param {string} name @param {string} where @param {() => void} go @param {boolean} [here] */
  const entry = (name, where, go, here = false) => ({ name, where, go, here, key: plain(name), all: plain(`${name} ${where}`) });

  /* ---- what can be found ---- */

  // what this page's #hash calls an element: its id, its screen's slug, or its title — whichever leads to it and not to
  // a namesake. With none of them it gets an id for this visit
  let given = 0;
  const addressOf = (target) => {
    const named = [target.id, Lab.slug(target), Lab.titleOf(target)].find((name) => name && Lab.linked(root, name) === target);
    return named || (target.id = `found-${++given}`);
  };
  const onThisPage = () => {
    const kinds = { Group: '.lab-group', Section: 'section[id]:not(.lab-group)', Screen: '.lab-screen:not([data-lab-twin])', Board: '.lab-board' };
    return Object.entries(kinds).flatMap(([kind, selector]) =>
      [...root.querySelectorAll(selector)].map((target) => {
        const around = target.parentElement?.closest('.lab-group, section[id]');
        const link = target.id && root.querySelector(`a[href="#${CSS.escape(target.id)}"]`)?.textContent.trim(); // a page's own contents may name it shorter
        return entry(Lab.titleOf(target), (around && Lab.titleOf(around)) || link || kind, () => Lab.goTo(addressOf(target)), true);
      }),
    );
  };

  let elsewhere = null; // null: not loaded yet; []: there is no index
  const fromIndex = (sections) => {
    const base = new URL('../', location.href);
    return sections
      .flatMap((s) => s.pages)
      .filter((page) => Lab.path(new URL(page.file, base).href) !== Lab.path(location.href))
      .flatMap((page) => {
        const title = page.title.replace(/ — [^—]*$/, ''); // "Wireframes · Kit — Design Lab"
        const go = (name) => () => (location.href = new URL(`${page.file}${name && `#${encodeURIComponent(name)}`}`, base).href);
        const screens = page.frames.map((f) =>
          entry(f.caption ?? '', [title, f.group].filter(Boolean).join(' › '), go(f.id || /screen-([^/]+)\.html$/.exec(f.src)?.[1] || '')),
        );
        return [entry(title, 'Page', go('')), ...screens];
      });
  };
  const load = () => {
    if (elsewhere) return;
    elsewhere = [];
    const script = document.createElement('script');
    script.src = '../lab-index.js';
    const pageOnly = () => {
      input.placeholder = 'Find on this page';
    };
    script.onload = () => {
      if (window['LAB_INDEX']) elsewhere = fromIndex(window['LAB_INDEX']);
      else pageOnly();
      draw();
    };
    script.onerror = pageOnly;
    document.head.append(script);
  };

  /* ---- the box: a combobox over a list (focus stays in the field) ---- */

  const box = document.createElement('dialog');
  box.className = 'lab-find';
  box.setAttribute('aria-label', 'Find');
  box.innerHTML =
    '<input type="text" class="lab-find-input" role="combobox" aria-expanded="true" aria-controls="lab-find-list" aria-autocomplete="list" ' +
    'aria-label="Name of a screen, a group or a board" placeholder="Find a screen, a group or a board" autocomplete="off" autocapitalize="off" spellcheck="false">' +
    '<ul id="lab-find-list" class="lab-find-list" role="listbox" aria-label="Found"></ul><p class="lab-find-none" role="status"></p>';
  document.body.append(box);
  const input = box.querySelector('input');
  const list = box.querySelector('ul');
  const none = box.querySelector('p');

  let here = [];
  let shown = [];
  let at = 0;
  // the start of the name, then the start of a word in it, then anywhere in it, then in what it sits in
  const rank = (e, q) => (e.key.startsWith(q) ? 0 : e.key.includes(` ${q}`) ? 1 : e.key.includes(q) ? 2 : 3);
  const mark = () => {
    [...list.querySelectorAll('[role="option"]')].forEach((row, i) => {
      row.setAttribute('aria-selected', String(i === at));
      if (i === at) row.scrollIntoView({ block: 'nearest' });
    });
    if (shown.length) input.setAttribute('aria-activedescendant', `lab-find-${at}`);
    else input.removeAttribute('aria-activedescendant');
  };
  const draw = () => {
    const q = plain(input.value.trim());
    const words = q.split(/\s+/);
    const found = (entries) =>
      entries
        .filter((e) => e.name && words.every((w) => e.all.includes(w)))
        .map((e) => ({ e, r: rank(e, q) }))
        .sort((a, b) => a.r - b.r)
        .map(({ e }) => e);
    shown = [...found(here), ...(q ? found(elsewhere ?? []) : [])].slice(0, MOST);
    at = 0;
    list.replaceChildren(
      ...shown.flatMap((e, i) => {
        const row = el('li', 'lab-find-row');
        row.id = `lab-find-${i}`;
        row.setAttribute('role', 'option');
        row.append(el('span', 'lab-find-name', e.name), el('span', 'lab-find-where', e.where));
        if (e.here || (i && !shown[i - 1].here)) return [row];
        const head = el('li', 'lab-find-head', 'Other pages');
        head.setAttribute('role', 'presentation');
        return [head, row];
      }),
    );
    list.hidden = !shown.length;
    none.textContent = shown.length ? '' : q ? 'Nothing has that name.' : 'This page is empty. Type to look on the others.';
    mark();
  };
  const choose = (e) => {
    if (!e) return;
    box.close();
    e.go();
  };
  const open = () => {
    if (box.open) return;
    load();
    here = onThisPage();
    input.value = '';
    draw();
    box.showModal();
    input.focus();
  };

  input.addEventListener('input', draw);
  box.addEventListener('keydown', (e) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (step && shown.length) {
      at = (at + step + shown.length) % shown.length;
      mark();
    } else if (e.key === 'Enter' && !e.isComposing) choose(shown[at]);
    else if ((e.metaKey || e.ctrlKey) && Lab.canvasKey(e) === 'find') input.select();
    else return;
    e.preventDefault();
  });
  box.addEventListener('click', (e) => {
    if (e.target === box) return box.close(); // the backdrop
    const row = e.target instanceof Element && e.target.closest('[role="option"]');
    if (row) choose(shown[Number(row.id.replace('lab-find-', ''))]);
  });
  document.querySelector('[data-lab-find]')?.addEventListener('click', open);
  Lab.find = { open };
})();
