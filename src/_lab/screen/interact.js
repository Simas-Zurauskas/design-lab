/* ============================================================
   LAB CHROME — screen: in-screen interactions, declared in plain
   HTML — no per-screen script, ever. Clicking flips the control's
   own state attribute; the design styles both states with Tailwind:
     <button aria-pressed="false" class="… aria-pressed:bg-gray-900">
       on/off — chips, switches, likes
     <div role="radiogroup" aria-label="Time">
       <button role="radio" aria-checked="false" class="… aria-checked:…">
       one of many — day, time, plan. One Tab stop, the arrow
       keys choose; a group whose radios have a tabindex of their
       own is left to the design
     <button popovertarget="ID"> with <div id="ID" popover>, and
     <button commandfor="ID" command="show-modal"> with <dialog id="ID">
       a menu, a sheet, a dialog — the browser opens it, not this file
   Children follow their control with group-aria-pressed: /
   group-aria-checked: (add `group` on the control). Disabled
   controls don't change, and a control the design's own script has
   just changed is left as it is. A placeholder link (href="#") does
   nothing at all. A change — a field, a checkbox, <details>, an overlay too —
   tells whatever shows the screen, so its ↺ reset lights up
   ('screen:changed' → canvas/gallery.js, screen/viewer.js).
   ============================================================ */

(() => {
  const changed = () => Lab.hosted && Lab.post(window.parent, 'screen:changed'); // no longer as it opened; a reset reloads it

  const control = (t) => (t instanceof Element ? t.closest('[aria-pressed], [role="radio"]') : null);
  const disabled = (el) => el.matches(':disabled') || el.getAttribute('aria-disabled') === 'true';
  const stateOf = (el) => `${el?.getAttribute('aria-pressed')} ${el?.getAttribute('aria-checked')}`;
  let before = ''; // the clicked control's state before any handler of the design's
  addEventListener('click', (e) => (before = stateOf(control(e.target))), true);

  document.addEventListener('click', (e) => {
    if (!(e.target instanceof Element)) return;
    if (e.target.closest('a[href="#"]')) return e.preventDefault();
    const el = control(e.target);
    if (!el || disabled(el)) return;
    if (el.closest('[data-lab-bar]')) return; // the lab's own toggles drive themselves
    if (stateOf(el) !== before) {
      // the design changed it itself
    } else if (el.hasAttribute('aria-pressed')) {
      el.setAttribute('aria-pressed', String(el.getAttribute('aria-pressed') !== 'true'));
    } else {
      const group = el.closest('[role="radiogroup"]');
      for (const r of group ? group.querySelectorAll('[role="radio"]') : [el]) r.setAttribute('aria-checked', String(r === el));
    }
    changed();
  });

  /* ---- a radio group with the keyboard ---- */

  const radiosOf = (group) => [...group.querySelectorAll('[role="radio"]')];
  const groups = new Set([...document.querySelectorAll('[role="radiogroup"]')].filter((g) => !g.querySelector('[role="radio"][tabindex]')));
  // Tab stops at the chosen one, or at the first while none is
  const setStop = (group) => {
    const radios = radiosOf(group);
    const stop = radios.find((r) => r.getAttribute('aria-checked') === 'true') ?? radios.find((r) => !disabled(r));
    for (const r of radios) r.tabIndex = r === stop ? 0 : -1;
  };
  groups.forEach(setStop);
  // also when a script or a reload (core/keep.js) chooses
  new MutationObserver((changes) => {
    const changed = new Set(changes.map((c) => c.target instanceof Element && c.target.closest('[role="radiogroup"]')));
    for (const group of changed) if (groups.has(group)) setStop(group);
  }).observe(document.body, { attributeFilter: ['aria-checked'], subtree: true });

  const STEPS = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };
  document.addEventListener('keydown', (e) => {
    const by = STEPS[e.key];
    const from = e.target instanceof Element && e.target.closest('[role="radio"]');
    const group = from && from.closest('[role="radiogroup"]');
    if (!by || !groups.has(group) || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    const free = radiosOf(group).filter((r) => r === from || !disabled(r));
    const to = free[(free.indexOf(from) + by + free.length) % free.length];
    if (to === from) return;
    to.focus();
    to.click(); // the same choice as the pointer's
  });

  // native controls change by themselves. Only once the user has touched the screen: a <details open> says `toggle` on load
  let used = false;
  for (const type of ['pointerdown', 'keydown']) addEventListener(type, () => (used = true), true);
  for (const type of ['input', 'change', 'toggle']) addEventListener(type, () => used && changed(), true);
})();
