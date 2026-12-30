/* ============================================================
   LAB CHROME — core: window.Lab, the helpers every lab script
   shares, so each one exists exactly once. Loaded first on every
   page — shell/sidebar.html (section pages) and screen/chrome.html
   (screens) include it before any other lab script.
   Classic script (not a module) so it also runs from file://; its
   top-level `var Lab` is window.Lab — the one global the lab adds,
   typed from this file (yarn typecheck).
   ============================================================ */

/* exported Lab */
var Lab = (() => {
  // storage that never throws (private windows / blocked storage just forget — even reaching it can throw)
  /** @param {() => Storage} area */
  const storage = (area) => ({
    /** @param {string} key */
    get(key) {
      try {
        return area().getItem(key);
      } catch {
        return null;
      }
    },
    /** @param {string} key @param {string} value */
    set(key, value) {
      try {
        area().setItem(key, value);
      } catch {
        // blocked storage: the choice is simply not remembered
      }
    },
  });
  /** @typedef {ReturnType<typeof storage>} LabStorage */
  const local = storage(() => localStorage);
  const session = storage(() => sessionStorage);
  const page = () => document.scrollingElement || document.documentElement;
  const hash = () => {
    try {
      return decodeURIComponent(location.hash.slice(1));
    } catch {
      return ''; // a malformed % escape names nothing
    }
  };
  const url = (u) => {
    if (u === null) return null;
    try {
      return new URL(u, location.href);
    } catch {
      return null;
    }
  };

  // Shown BY THE LAB — a screen inside a canvas, a sheet or the full-screen viewer — which is not the same as framed:
  // a lab page embedded somewhere else (a Notion embed) is framed but is its own host. Same-origin parent: ask the
  // frame element. Cross-origin parent: over http(s) it is someone else's page (the lab and its screens always share
  // an origin); on file:// every file is its own origin and only the lab frames a screen.
  const hostedByLab = () => {
    if (window.self === window.top) return false;
    let frame = null;
    try {
      frame = window.frameElement;
    } catch {
      // older browsers throw for a cross-origin parent instead of returning null — same answer
    }
    return frame ? !!frame.closest('[data-canvas], [data-lab-sheet], .lab-viewer') : location.protocol === 'file:';
  };

  const hosted = hostedByLab();

  // The lab page this tab showed last — on file:// the only trace of where a page was opened from (no referrer there).
  // Kept without its #hash: going back to it lands where it was left, not on what a link once named.
  const LAST = 'lab:last';
  const last = session.get(LAST);
  const here = () => session.set(LAST, location.href.replace(/#.*$/, ''));
  if (!hosted) {
    here();
    addEventListener('pageshow', here); // Back can show a kept page without running it again
  }

  // Every message between frames is { lab: TYPE, …fields }. The types are listed once, here: posting or listening
  // for a type that isn't on the list throws, so a typo fails loudly instead of being ignored by the other side.
  const MESSAGES = /** @type {const} */ ([
    'canvas:hello', // screen → host: here I am, this page with this title, drawn for this device (the handshake — the only way to know on file://)
    'canvas:host', // host → screen: you are on a canvas, on a sheet or in the full-screen viewer ({ host: 'canvas' | 'sheet' | 'viewer' })
    'canvas:wheel', // screen → canvas: scroll / zoom over a screen moves the canvas
    'canvas:gesture', // screen → canvas: Safari pinch
    'canvas:pan', // screen → canvas: a middle-drag that started on a screen
    'canvas:key', // screen → host: one of the host's shortcuts pressed while focus is inside
    'canvas:hover', // screen → canvas: the link pointed at, where it is and goes (the flow line) — no href: none
    'frame:extent', // screen → host: how far it scrolls and where it stands ({ top, view, full }; full = view: it fits)
    'frame:press', // screen → host: pressed — it gets the wheel
    'frame:inside', // host → screen: the wheel is yours, or no longer ({ on })
    'frame:to', // host → screen: scroll there ({ top }), the frame's scrollbar is dragged
    'hotspots:ask', // screen → host: what's the hotspot mode?
    'hotspots:mode', // host → screen: the hotspot mode (on load and on every change)
    'motion:state', // screen → host: what moves in the screen, and where its timeline stands
    'motion:set', // host → screen: speed, loop ({ rate, loop, watch })
    'motion:do', // host → screen: play, pause, replay, seek or list the timings ({ op, value })
    'mode:set', // host → screen: the theme mode to wear, '' for the page as written
    'screen:changed', // screen → host: a control changed state — light the screen's ↺ reset
    'screen:cited', // screen → host: a reference was copied by Alt-click — say so ({ text })
  ]);
  /** @typedef {typeof MESSAGES[number]} LabMessage */
  /** @param {string} type */
  const known = (type) => {
    // the typecheck catches a typo at a typed call site; this catches it at runtime everywhere else
    if (!(/** @type {readonly string[]} */ (MESSAGES).includes(type))) throw new Error(`Lab: unknown message type "${type}"`);
    return type;
  };

  // What a frame keeps while screen after screen is opened in it: window.name, which stays with the frame, is its own, and
  // works on file:// too. It starts empty when the page around it loads, and when a reset renews the frame. A screen that
  // is the page itself (a phone, ?bare) keeps it for the tab: a browser may drop a page's own name on the way.
  const MEMORY = 'lab:memory';
  const remembered = () => {
    try {
      return JSON.parse((hosted ? window.name : session.get(MEMORY)) || '{}') ?? {};
    } catch {
      return {}; // somebody else's name
    }
  };
  const remember = (values) => (hosted ? (window.name = JSON.stringify(values)) : session.set(MEMORY, JSON.stringify(values)));
  const memory = {
    /** @param {string} key */
    get: (key) => remembered()[key],
    /** @param {string} key @param {unknown} value — anything JSON holds */
    set: (key, value) => void remember({ ...remembered(), [key]: value }),
    clear: () => void remember({}),
  };

  // Did focus arrive by keyboard? Noted when it arrives: asked at a key press, Chromium answers yes for a clicked control
  let keyboardFocus = false;
  addEventListener('pointerdown', () => (keyboardFocus = false), true);
  addEventListener('focusin', (e) => (keyboardFocus = e.target instanceof Element && e.target.matches(':focus-visible')), true);

  const Lab = {
    local, // lasts: UI preferences (the lab theme)
    session, // this tab: canvas views, per-page toggles
    memory, // this frame: the theme mode it wears, the state of a design's script

    hosted,
    /** the raw screen (?bare in its address): no bar, no device, no hotspots — for screenshots and debugging */
    bare: !hosted && !!url(location.href)?.searchParams.has('bare'),
    /** is this screen shown by the full-screen viewer (screen/viewer.js), in a frame of itself, instead of as it is? Not on a
        phone-sized window */
    viewed: () => !hosted && !Lab.bare && matchMedia('(min-width: 600px) and (min-height: 480px)').matches,
    /** loads `url` in a frame of ours as if the frame were new: only then is what it kept for itself (memory) gone.
        @param {HTMLIFrameElement} frame @param {string} url */
    renew(frame, url) {
      const { parentNode, nextSibling } = frame;
      frame.remove();
      frame.loading = 'eager'; // it was loaded: out of sight it must not wait
      frame.name = JSON.stringify({ mode: frame.dataset.labWears }); // its memory (above) starts with the theme mode
      frame.src = url;
      parentNode.insertBefore(frame, nextSibling);
    },

    /** URL (relative to this page) → the page it shows, and the folder it's in. Hosts spell a page differently —
        Cloudflare redirects /a/screen-03.html to /a/screen-03 and /a/index.html to /a/ — so the page is its
        pathname without `.html` / `index.html`: every spelling of one page compares equal */
    path: (u) => url(u)?.pathname.replace(/(?:(^|\/)index)?\.html$/, '$1') ?? null,
    dir: (u) => url(u)?.pathname.replace(/[^/]*$/, '') ?? null,
    /** a page of this lab: in this section or in the one beside it. A frozen release is a lab of its own */
    sameLab(u) {
      const there = url(u);
      const up = (/** @type {string} */ href) => new URL('../', href).pathname;
      return !!there && there.origin === location.origin && up(there.href) === up(location.href);
    },
    /** the element that scrolls the page */
    page,
    /** how this page was reached: 'navigate' | 'reload' | 'back_forward' (undefined if the browser can't say) */
    navType: () => /** @type {PerformanceNavigationTiming | undefined} */ (performance.getEntriesByType?.('navigation')[0])?.type, // 'navigation' entries are this type

    /** the page this one was opened from, null when nothing says (a typed address) */
    cameFrom: () => url((location.protocol === 'file:' ? last : document.referrer) || null),
    /** shown again by the browser itself: a reload (incl. the dev server's after an edit), Back / Forward */
    cameBack: () => ['reload', 'back_forward'].includes(Lab.navType() ?? ''),
    /** coming back to this section page rather than opening it: the above, from another page of its section, or from a
        screen of any section ("‹ Gallery") — it shows what it showed when it was left */
    returning() {
      if (Lab.cameBack()) return true;
      const from = Lab.cameFrom();
      if (!from || !Lab.sameLab(from.href) || Lab.path(from.href) === Lab.path(location.href)) return false;
      return Lab.dir(from.href) === Lab.dir(location.href) || /\/screen-[^/]*$/.test(Lab.path(from.href) ?? '');
    },

    /** Links to a place on a section page: #<id> of anything in `root`, #<slug> of the screen in screen-<slug>.html, or
        #<title> of a group or a board */
    linked(root, name = hash()) {
      if (!name) return null;
      const el = document.getElementById(name);
      if (el && el !== root && root.contains(el)) return el;
      return (
        [...root.querySelectorAll('.lab-screen')].find((figure) => Lab.slug(figure) === name) ??
        [...root.querySelectorAll('.lab-group, .lab-board')].find((place) => Lab.titleOf(place) === name) ??
        null
      );
    },
    /** goes to a place of this page by its name in a #link (linked) — also when the address says so already */
    goTo(name) {
      const to = `#${encodeURIComponent(name)}`;
      if (location.hash === to) dispatchEvent(new Event('hashchange'));
      else location.hash = to;
    },
    /** what a group, a sheet's section, a screen or a board on a section page is called: its title; a board's, its first words */
    titleOf(place) {
      let title = place.querySelector(place.matches('.lab-screen') ? 'figcaption a' : ':scope > .lab-group-title, .lab-sheet-title, h1, h2, h3, h4');
      if (place.matches('.lab-board')) {
        const texts = document.createTreeWalker(place, NodeFilter.SHOW_TEXT);
        while (texts.nextNode()) if (texts.currentNode.nodeValue.trim()) break;
        title = texts.currentNode.parentElement;
      }
      return title?.textContent.replace(/\s+/g, ' ').trim() ?? '';
    },
    /** the address a page gives a frame, also while the frame waits for its turn (frame/rest.js) @param {HTMLIFrameElement} frame */
    srcOf: (frame) => frame.dataset.labSrc ?? frame.getAttribute('src') ?? '',
    /** the slug of a .lab-screen's file (screen-<slug>.html), '' when it shows something else */
    slug(figure) {
      const frame = figure.querySelector('iframe');
      return /\/screen-([^/]+)$/.exec((frame && Lab.path(Lab.srcOf(frame))) ?? '')?.[1] ?? '';
    },

    /**
     * send a lab message to another window (a frame, the parent)
     * @param {Window | null | undefined} target
     * @param {LabMessage} type
     * @param {object} [fields]
     */
    post(target, type, fields = {}) {
      target?.postMessage({ ...fields, lab: known(type) }, '*');
    },
    /**
     * handle one lab message type — handler(data, event). Check event.source: messages can come from anywhere
     * @param {LabMessage} type
     * @param {(data: any, event: MessageEvent) => void} handler
     */
    on(type, handler) {
      known(type);
      addEventListener('message', (e) => {
        if (e.data?.lab === type) handler(e.data, e);
      });
    },
    /** text → the clipboard; false when the browser refuses. The older way is the only one in a frame on file://, and on
        plain http
        @param {string} text */
    async copy(text) {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch {
        const put = (e) => {
          e.preventDefault();
          e.stopImmediatePropagation();
          e.clipboardData?.setData('text/plain', text);
        };
        addEventListener('copy', put, true);
        const done = document.execCommand('copy');
        removeEventListener('copy', put, true);
        return done;
      }
    },
    /** an event in a field — typing, selecting: it belongs to the field, not to the lab. Asked of the event, whose
        path reaches into a web component, where its target does not. A checkbox or a button takes no text: not a field */
    editable: (e) => {
      const t = e.composedPath()[0];
      return (
        t instanceof Element &&
        !!t.closest(
          'input:not([type="checkbox"], [type="radio"], [type="button"], [type="submit"], [type="reset"]), textarea, select, [contenteditable]:not([contenteditable="false"])',
        )
      );
    },
    /** a control reached with the keyboard keeps Space / Enter for itself; one that was clicked doesn't */
    keyboardFocused: () => keyboardFocus && !!document.activeElement?.matches('button, a[href], [role="button"], summary, input'),
    isSpace: (e) => e.code === 'Space' || e.key === ' ',
    /**
     * The canvas's keyboard shortcuts — the one list, read by the canvas (canvas.js) and by screens, which pass these
     * keys up instead of keeping them (screen/bridge.js). Returns the action (the toolbar's data-canvas-action names)
     * or null. Space, the hand tool, is separate (isSpace).
     * @param {Pick<KeyboardEvent, 'key' | 'code' | 'altKey' | 'ctrlKey' | 'metaKey' | 'shiftKey'>} e
     * A sheet has only 'find'.
     * @returns {'in' | 'out' | 'fit' | 'actual' | 'help' | 'find' | null}
     */
    canvasKey(e) {
      if (e.altKey) return null;
      if (e.key === '/' ? !e.ctrlKey && !e.metaKey : (e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'k') return 'find';
      if (e.key === '+' || e.key === '=' || e.code === 'NumpadAdd') return 'in'; // ⌘/Ctrl too: beats browser zoom
      if (e.key === '-' || e.key === '_' || e.code === 'NumpadSubtract') return 'out';
      if (e.ctrlKey || e.metaKey) return null;
      if (e.shiftKey && e.code === 'Digit1') return 'fit';
      if (e.shiftKey && e.code === 'Digit0') return 'actual';
      if (e.key === '?') return 'help';
      return null;
    },
    /** ← → and Escape in the full-screen viewer (screen/steps.js) — not where they already mean something: in a field, on
        a control that was reached with the keyboard or moves with arrows, and Escape while a dialog or a menu is open */
    isViewerKey(e) {
      if (e.defaultPrevented || e.repeat || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return false;
      const on = e.composedPath()[0];
      const inBar = on instanceof Element && !!on.closest('[data-lab-bar]');
      if (Lab.editable(e) && !(inBar && e.key === 'Escape')) return false; // the scrubber moves with arrows, and has no use for Escape
      if (e.key === 'Escape') return !document.querySelector(CSS.supports('selector(:popover-open)') ? 'dialog[open], :popover-open' : 'dialog[open]');
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return false;
      if (!(on instanceof Element) || inBar) return true;
      return !Lab.keyboardFocused() && !on.closest('input, audio, video, [role="radio"], [role="tab"], [role="slider"], [role="option"], [role^="menuitem"]');
    },
    /** A drag must not also click (or middle-click: open in new tab) whatever it ends on. Armed for this task only:
        a drag released outside the window sends no click, and the user's next real click must go through. */
    swallowNext(...types) {
      const swallow = (e) => {
        e.preventDefault();
        e.stopPropagation();
      };
      for (const type of types) {
        addEventListener(type, swallow, { capture: true, once: true });
        setTimeout(() => removeEventListener(type, swallow, { capture: true }), 0);
      }
    },

    /** which axes an element scrolls on its own (the page root scrolls with overflow: visible) */
    scrollAxes(el) {
      const isPage = el === Lab.page();
      const style = isPage ? null : getComputedStyle(el);
      const scrollable = (v) => v === 'auto' || v === 'scroll';
      return {
        x: (isPage || scrollable(style.overflowX)) && el.scrollWidth > el.clientWidth,
        y: (isPage || scrollable(style.overflowY)) && el.scrollHeight > el.clientHeight,
      };
    },
    /** nearest scrollable ancestor PER AXIS, falling back to the page — a horizontal rail inside a
        scrolling page gives { x: rail, y: page } */
    scrollersAt(start) {
      let x = null;
      let y = null;
      for (let el = start; el instanceof Element && !(x && y); el = el.parentElement) {
        const can = Lab.scrollAxes(el);
        if (!x && can.x) x = el;
        if (!y && can.y) y = el;
      }
      const root = Lab.page();
      const can = Lab.scrollAxes(root);
      return { x: x || (can.x ? root : null), y: y || (can.y ? root : null) };
    },

    /**
     * A remembered segmented setting — Hotspots, Groups, the lab theme. Markup (optional — a setting can
     * live without a visible switch):
     *   <div data-lab-toggle="NAME"> … <button data-mode="off">…</button> <button data-mode="on">…</button> </div>
     * Lab.toggle(NAME, { modes, fallback, store: Lab.session | Lab.local, key, onChange })
     * reads the stored choice (else fallback), marks the pressed button, stores + reports every change.
     * Returns { get(), set(mode) }.
     * @param {string} name
     * @param {{ modes?: string[], fallback?: string, store?: LabStorage, key?: string, onChange?: (mode: string) => void }} [options]
     */
    toggle(name, { modes, fallback, store = session, key = `lab:${name}:${Lab.path(location.href)}`, onChange = () => {} } = {}) {
      const el = document.querySelector(`[data-lab-toggle="${name}"]`);
      const all = modes || (el ? [...el.querySelectorAll('[data-mode]')].map((b) => b.getAttribute('data-mode')) : []);
      const saved = store.get(key);
      let mode = all.includes(saved) ? saved : (fallback ?? all[0]);
      const render = () => el?.querySelectorAll('[data-mode]').forEach((b) => b.setAttribute('aria-pressed', String(b.getAttribute('data-mode') === mode)));
      const set = (m, remember = true) => {
        if (!all.includes(m)) return;
        mode = m;
        if (remember) store.set(key, m);
        render();
        onChange(m);
      };
      el?.addEventListener('click', (e) => {
        const b = e.target instanceof Element && e.target.closest('[data-mode]');
        if (b) set(b.getAttribute('data-mode'));
      });
      // kept for the whole lab, not for this tab: chosen in another tab, it changes here too
      if (store === local) addEventListener('storage', (e) => e.key === key && e.newValue && set(e.newValue, false));
      render();
      onChange(mode);
      return { get: () => mode, set };
    },

    /** Lab.toggle('device', …): one choice of Phone / Desktop for every page (device/device.js) and the full-screen viewer */
    device: { store: local, key: 'lab:device' }, // a device's name, or 'both'

    /** light / dark for the lab UI — set by shell/theme.js on pages that theme it */
    theme: undefined,
    /** the Hotspots switch's mode on a page that shows screens — set by hotspots/host.js, which fires 'lab:hotspots'
        on document when it changes (flow lines follow it) */
    hotspots: undefined,
    /** what a reload must not drop: the state of the screens a page shows — set by core/keep.js on pages that show some */
    keepScreens: undefined,
    /** inside a screen: what it scrolls by, when the frame around it draws that scrollbar — set by screen/extent.js */
    framed: /** @type {Element | null} */ (null),
    /** inside a screen: what motion/screen.js hands to motion/driver.js */
    motion: undefined,
    /** a design's own script, and the values it hands from screen to screen — set by screen/script.js on screens that have one */
    run: undefined,
    state: undefined,
    /** previous / next, Escape and ?present in the full-screen viewer — set by screen/steps.js on a screen opened on its own */
    steps: undefined,
    /** the find box — set by find/find.js on canvases and sheets, whose scripts open it on its keys */
    find: /** @type {{ open(): void } | undefined} */ (undefined),
    /** the canvas's view maths — set by canvas/view-math.js on section pages */
    viewMath: undefined,
  };

  // the theme mode the host asks for (mode/mode.js); remembered, so the next screen in this frame starts in it
  if (hosted) {
    const html = document.documentElement;
    const own = html.dataset.theme;
    const wear = (mode = '') => {
      if (mode || own) html.dataset.theme = mode || own;
      else delete html.dataset.theme;
    };
    if (memory.get('mode')) wear(memory.get('mode'));
    Lab.on('mode:set', (d, e) => {
      if (e.source !== window.parent) return;
      memory.set('mode', d.mode);
      wear(d.mode);
    });
  }

  // In JS, TypeScript leaves an object literal open-ended — any member name reads fine. This mapped copy of its
  // type closes it, so a misspelled Lab.member is a typecheck error. (No runtime effect.)
  /** @template T @param {T} object @returns {{ [K in keyof T]: T[K] }} */
  const closed = (object) => object;
  return closed(Lab);
})();
