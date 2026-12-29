/* ============================================================
   LAB CHROME — screen: Alt-click copies a reference to what was
   clicked, to paste to an agent: the page's file, the element with
   its classes, its text, its size and place, and what it sits in.
     src/wireframes/screen-item.html › <button class="wf-segment"
     role="radio"> "Medium" · 116×36 at 137,466 · in <div
     class="wf-segmented" role="radiogroup" aria-label="Size">
   The page's file and the classes are enough to find a shared part:
   pages are built without a trace of which file a piece came from.
   Works in a screen, and on a board of a canvas or a sheet. The
   click then does nothing else. A text field keeps it (it places
   the caret), a drag stays a drag. The page around a screen says
   what was copied: there it reads at any zoom ('screen:cited').
   Loaded by screen/chrome.html, canvas/canvas.html, sheet/sheet.html.
   Classic script (not a module) so it also runs from file://.
   ============================================================ */

(() => {
  const MOVED = 4; // px: from here a press is a drag (drag-scroll.js, canvas.js)
  const SHOWN = 2400; // ms the message stays
  const isScreen = !!document.querySelector('[data-lab-bar]');

  const short = (text, max) => {
    const t = text.replace(/\s+/g, ' ').trim();
    return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
  };
  /** the start tag, as far as it helps to find it: <button class="wf-segment" role="radio"> */
  const tagOf = (el) => {
    const shown = ['id', 'class', 'role', 'aria-label', 'alt', 'placeholder'].filter((name) => el.getAttribute(name));
    return `<${el.localName}${shown.map((name) => ` ${name}="${el.getAttribute(name)}"`).join('')}>`;
  };
  /** the page's file in the repository. Hosts drop .html; the folder and the name are the last two steps of any address */
  const fileOf = () => {
    const [folder, name] = (Lab.path(location.href) ?? '').split('/').slice(-2);
    return `src/${folder}/${name || 'index'}.html`;
  };

  const cite = (el, root) => {
    const r = el.getBoundingClientRect();
    const from = root.getBoundingClientRect();
    const scale = root instanceof HTMLElement && root !== document.documentElement ? from.width / root.offsetWidth || 1 : 1; // a board, zoomed
    const px = (n) => Math.round(n / scale);
    const at = root === document.documentElement ? { left: 0, top: 0 } : from; // a screen: its place on the device
    const text = short(el instanceof HTMLElement ? el.innerText : '', 60);
    const around = el.parentElement?.closest('[id], [role], [aria-label], a, button, label, li, nav, header, footer, form, section, main');
    return [
      `${fileOf()} › ${tagOf(el)}${text && ` "${text}"`}`,
      `${px(r.width)}×${px(r.height)} at ${px(r.left - at.left)},${px(r.top - at.top)}`,
      ...(around && root.contains(around) && around !== root ? [`in ${tagOf(around)}`] : []),
    ].join(' · ');
  };

  /* ---- the message, and the outline that shows what was meant ---- */

  let timer = 0;
  const say = (text) => {
    let box = document.querySelector('.lab-cited');
    if (!box) {
      box = document.createElement('p');
      box.className = 'lab-cited';
      box.setAttribute('role', 'status');
      document.body.append(box);
    }
    box.textContent = text;
    box.classList.toggle('lab-cited--done', text.startsWith('Copied')); // on one line: all of it is in the clipboard
    clearTimeout(timer);
    timer = setTimeout(() => box.remove(), SHOWN);
  };
  const outline = (el) => {
    const r = el.getBoundingClientRect();
    const mark = document.createElement('div');
    mark.className = 'lab-cite-mark';
    Object.assign(mark.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
    document.body.append(mark);
    setTimeout(() => mark.remove(), 900);
  };
  Lab.on('screen:cited', (d, e) => {
    if ([...document.querySelectorAll('iframe')].some((f) => f.contentWindow === e.source)) say(String(d.text));
  });

  /* ---- Alt-click ---- */

  let press = null; // where an Alt-press began
  addEventListener('pointerdown', (e) => (press = e.altKey && e.button === 0 ? { x: e.clientX, y: e.clientY } : null), true);
  addEventListener(
    'click',
    async (e) => {
      const target = e.composedPath()[0];
      if (!e.altKey || !press || !(target instanceof Element) || Lab.editable(e) || target.closest('[data-lab-bar], .lab-viewer')) return;
      const root = isScreen ? document.documentElement : target.closest('.lab-board, .kt-ground');
      if (!root) return;
      if (Math.hypot(e.clientX - press.x, e.clientY - press.y) > MOVED) return;
      // before the design hears it: an Alt-click opens, toggles and downloads nothing
      e.preventDefault();
      e.stopImmediatePropagation();
      const el = target.closest('svg') ?? target; // an icon, not one of its lines
      outline(el);
      const text = cite(el, root);
      const said = (await Lab.copy(text)) ? `Copied: ${text}` : `Could not copy: ${text}`;
      if (Lab.hosted) Lab.post(window.parent, 'screen:cited', { text: said });
      else say(said);
    },
    true,
  );
})();
