/* ============================================================
   LAB CHROME — core: what a reload must not drop. In `yarn dev`
   an edit of a canvas or of a part its screens share reloads screens
   somebody is in the middle of using. The page that shows screens
   (a canvas, a sheet, the full-screen viewer) keeps, for each one:
   the screen it was clicked to, the controls that differ from how
   they opened, and what was scrolled. It puts them back after a
   reload — never on a fresh open — and a reset forgets them.
     const kept = Lab.keepScreens([[key, frame], …]);
     kept.arrive(frame)  on the frame's load → true: it is away
                         from how it opened again
     kept.drop(frame)    on its ↺ reset
     kept.rest(frame)    before its page is unloaded to save memory
                         (frame/rest.js): put back when it opens again
   Only differences are kept, so an edit that changes how a screen
   opens still shows. State inside a design's own script is out of
   reach. On file:// frames are opaque: nothing is kept there.
   Classic script (not a module) so it also runs from file://.
   ============================================================ */

(() => {
  // the controls a screen can have: how to read one and how to put it back (`one` — one of many: only the chosen one
  // is kept, and choosing it clears the others)
  const attribute = (name) => ({
    match: `[${name}]:not([role="radio"])`,
    read: (el) => el.getAttribute(name),
    write: (el, value) => el.setAttribute(name, value),
  });
  const KINDS = {
    pressed: attribute('aria-pressed'),
    checked: attribute('aria-checked'),
    choice: {
      match: '[role="radio"]',
      one: true,
      read: (el) => el.getAttribute('aria-checked') === 'true',
      write: (el) => {
        for (const r of el.closest('[role="radiogroup"]')?.querySelectorAll('[role="radio"]') ?? [el]) r.setAttribute('aria-checked', String(r === el));
      },
    },
    radio: { match: 'input[type="radio"]', one: true, read: (el) => el.checked, write: (el) => (el.checked = true) },
    checkbox: { match: 'input[type="checkbox"]', read: (el) => el.checked, write: (el, value) => (el.checked = value) },
    select: {
      match: 'select',
      read: (el) => [...el.selectedOptions].map((o) => o.value).join('\n'),
      write: (el, value) => [...el.options].forEach((o) => (o.selected = value.split('\n').includes(o.value))),
    },
    field: {
      match: 'textarea, input:not([type="radio"], [type="checkbox"], [type="file"], [type="password"], [type="hidden"])',
      read: (el) => el.value,
      write: (el, value) => (el.value = value),
    },
    // before the popovers: a menu may stand in a dialog
    dialog: {
      match: 'dialog:not([popover])',
      read: (el) => (!el.open ? '' : el.matches(':modal') ? 'modal' : 'open'),
      write: (el, value) => (value === 'modal' ? el.showModal() : value ? el.show() : el.close()),
    },
    popover: { match: '[popover]', read: (el) => el.matches(':popover-open'), write: (el, value) => el.togglePopover(value) },
    details: { match: 'details', read: (el) => el.open, write: (el, value) => (el.open = value) },
  };

  // A control is found again by what it is called, not by its place: an edit may add another one before it
  const nameOf = (el) => {
    const text = (el.querySelector('summary') ?? el.labels?.[0] ?? el).textContent.replace(/\s+/g, ' ').trim().slice(0, 80);
    return el.id || [el.getAttribute('aria-label') || text, el.getAttribute('name'), el.type === 'radio' ? el.value : ''].filter(Boolean).join(' ');
  };
  /** every control of a freshly loaded page, with the value it opened with */
  const controlsOf = (doc) => {
    const seen = new Map();
    return Object.entries(KINDS).flatMap(([kind, { match, read }]) =>
      [...doc.querySelectorAll(match)]
        .filter((el) => !el.closest('[data-lab-bar]'))
        .map((el) => {
          const name = `${kind} ${nameOf(el)}`;
          seen.set(name, (seen.get(name) ?? 0) + 1);
          return { el, kind: KINDS[kind], id: `${name} ${seen.get(name)}`, opened: read(el) };
        }),
    );
  };

  // a scrolled area has no name: it's the nth of its kind (tag and classes), so an edit around it doesn't lose it
  const alike = (doc, tag, classes) => [...doc.getElementsByTagName(tag)].filter((el) => (el.getAttribute('class') ?? '') === classes);
  const placeOf = (el) => {
    const kind = [el.localName, el.getAttribute('class') ?? ''];
    return [...kind, alike(el.ownerDocument, ...kind).indexOf(el)];
  };

  const reloaded = (win) => win?.performance.getEntriesByType('navigation')[0]?.type === 'reload';
  const store = () => `lab:screens:${Lab.path(location.href)}`; // asked anew: the viewer's address follows its screen

  /** @param {[string, HTMLIFrameElement][]} screens */
  Lab.keepScreens = (screens) => {
    let saved = {};
    if (Lab.navType() === 'reload') {
      try {
        saved = JSON.parse(Lab.session.get(store()) || '{}');
      } catch {
        // not ours, or cut off: nothing to put back
      }
    }
    // doc — the page last seen loaded in the frame, `controls` and `scrolled` belong to it; pending — a state still to
    // put back; left — the state of the page that was just unloaded; dropped — reset, and not loaded again yet
    const all = new Map(
      screens.map(([key, frame]) => [
        frame,
        { key, frame, doc: null, controls: [], scrolled: new Set(), pending: saved[key] ?? null, left: null, dropped: false, away: false },
      ]),
    );

    const stateOf = (r) => {
      const controls = r.controls
        .filter(({ el, kind, opened }) => el.isConnected && kind.read(el) !== opened && !(kind.one && !kind.read(el)))
        .map(({ el, kind, id }) => [id, kind.read(el)]);
      const scrolled = [...r.scrolled]
        .map((target) => (target === r.doc ? r.doc.scrollingElement : target))
        .filter((el) => el?.isConnected && (el.scrollTop || el.scrollLeft))
        .map((el) => [placeOf(el), el.scrollTop, el.scrollLeft]);
      return { url: r.doc.URL, controls, scrolled };
    };

    /** puts a state back; true if the screen is then away from how it opened */
    const restore = (r, state) => {
      if (Lab.path(state.url) !== Lab.path(r.doc.URL)) {
        if (state.sent) return false; // that screen is gone, or leads somewhere else now
        r.pending = { ...state, sent: true };
        r.frame.contentWindow.location.replace(state.url); // no step in the browser's history; the rest once it's there
        return true;
      }
      let away = false;
      for (const [id, value] of state.controls) {
        const c = r.controls.find((x) => x.id === id);
        if (!c || c.kind.read(c.el) === value) continue; // edited away, or how it opens now
        c.kind.write(c.el, value);
        away = true;
      }
      for (const [[tag, classes, n], top, left] of state.scrolled) alike(r.doc, tag, classes)[n]?.scrollTo({ top, left, behavior: 'instant' });
      return away;
    };

    addEventListener('pagehide', () => {
      const states = {};
      for (const r of all.values()) {
        const doc = r.frame.contentDocument;
        let state = null;
        if (r.dropped || (!doc && !r.pending)) continue;
        if (r.pending) state = { ...r.pending, sent: false };
        else if (doc === r.doc) state = stateOf(r);
        else if (reloaded(doc.defaultView))
          state = r.left; // the frame's own reload got ahead of this page's
        else if (doc.URL !== 'about:blank') state = { url: doc.URL, controls: [], scrolled: [] }; // on its way to a screen
        if (state) states[r.key] = state;
      }
      Lab.session.set(store(), JSON.stringify(states));
    });

    return {
      arrive(frame) {
        const r = all.get(frame);
        const doc = frame.contentDocument; // null: file://, or somebody else's page
        if (!r || doc?.URL === 'about:blank') return false; // a lazy frame that hasn't started
        if (doc && doc === r.doc) return r.away;
        const state = r.dropped ? null : (r.pending ?? (reloaded(doc?.defaultView) ? r.left : null));
        Object.assign(r, { doc, controls: [], scrolled: new Set([doc]), pending: null, left: null, dropped: false, away: false });
        if (!doc) return false;
        r.controls = controlsOf(doc);
        doc.addEventListener('scroll', (e) => r.scrolled.add(e.target), { capture: true, passive: true });
        // in dev the frames reload themselves too, each at its own time: keep what this one had for its next page
        doc.defaultView.addEventListener('pagehide', () => {
          if (r.doc === doc) r.left = stateOf(r);
        });
        if (state) r.away = restore(r, state);
        return r.away;
      },
      drop(frame) {
        const r = all.get(frame);
        if (r) Object.assign(r, { pending: null, left: null, dropped: true });
      },
      rest(frame) {
        const r = all.get(frame);
        if (!r?.doc || r.doc !== frame.contentDocument) return; // file://, or never loaded: what waits to be put back still does
        const state = stateOf(r);
        const same = Lab.path(state.url) === Lab.path(new URL(Lab.srcOf(frame), location.href).href);
        // nothing of the page is held, or it would stay in memory
        Object.assign(r, {
          doc: null,
          controls: [],
          scrolled: new Set(),
          left: null,
          pending: same && !state.controls.length && !state.scrolled.length ? null : state,
        });
      },
      /** a frame that loaded before anyone listened: its load event is gone */
      loaded: (frame) => frame.contentDocument?.readyState === 'complete' && frame.contentDocument.URL !== 'about:blank',
    };
  };
})();
