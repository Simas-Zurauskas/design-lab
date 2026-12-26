/// <reference lib="dom" />
/// <reference lib="dom.iterable" />
/* global document, innerWidth, innerHeight, getComputedStyle, NodeFilter */
// What a picture of a screen shows only to a careful eye, measured in the page. `inspect` runs inside the browser
// (page.evaluate), so it can use nothing from this file but itself. Used by `yarn shot`.

/** @returns {string[]} a line per problem */
export function inspect() {
  const px = (/** @type {number} */ n) => `${Math.round(n)}px`;
  const text = (/** @type {Element} */ e) => (e.getAttribute('aria-label') ?? e.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 32);
  const name = (/** @type {Element} */ e) => {
    const css = typeof e.className === 'string' ? e.className.trim().split(/\s+/).slice(0, 3).join('.') : '';
    return `<${e.localName}${e.id ? `#${e.id}` : ''}${css ? ` .${css}` : ''}>${text(e) ? ` "${text(e)}"` : ''}`;
  };
  const ours = (/** @type {Element} */ e) => !e.closest('[data-lab-bar], .lab-scroll-layer, script, style, template, svg *'); // the design, not the lab
  const seen = (/** @type {Element} */ e) => e.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  const some = (/** @type {string[]} */ lines) => (lines.length > 8 ? [...lines.slice(0, 8), `… and ${lines.length - 8} more like these`] : lines);
  const all = [...document.body.querySelectorAll('*')].filter(ours);

  /* sideways overflow: what sticks out of the nearest box that cuts it off or scrolls. Comparing scrollWidth with the
     window misses it: a screen's scroller (.wf-main) hides its own overflow. A row meant to scroll sideways is a low box
     or snaps, so only boxes at least half a screen high count. */
  /** @type {Map<Element, boolean>} */
  const wide = new Map(); // element → it sticks out
  /** @type {string[]} */
  const overflow = [];
  const holderOf = (/** @type {Element} */ start) => {
    for (let e = /** @type {Element | null} */ (start); e && e !== document.body && e !== document.documentElement; e = e.parentElement) {
      const s = getComputedStyle(e);
      if (s.overflowX !== 'visible') return { e, skip: e.clientHeight < innerHeight / 2 || s.scrollSnapType.startsWith('x') };
      if (s.position === 'fixed') break;
    }
    return { e: null, skip: false };
  };
  const out = (/** @type {DOMRect} */ r, /** @type {Element | null} */ holder) => {
    if (r.width < 1 || r.height < 1) return 0;
    const left = holder ? holder.getBoundingClientRect().left + holder.clientLeft - holder.scrollLeft : 0;
    const over = Math.max(r.right - left - (holder ? holder.clientWidth : innerWidth), left - r.left);
    return over > 2 ? over : 0;
  };
  for (const e of all) {
    if (!seen(e) || e.closest('[aria-hidden="true"]')) continue;
    if (e.parentElement && wide.get(e.parentElement)) {
      wide.set(e, true); // its parent is reported
      continue;
    }
    const style = getComputedStyle(e);
    const { e: holder, skip } = style.position === 'fixed' ? { e: null, skip: false } : holderOf(/** @type {Element} */ (e.parentElement));
    const over = skip ? 0 : out(e.getBoundingClientRect(), holder);
    const decoration = /absolute|fixed/.test(style.position) && !text(e) && !e.querySelector('img, svg') && !e.matches('img, svg');
    if (over && !decoration) {
      wide.set(e, true);
      overflow.push(
        `overflow: ${name(e)} is ${px(e.getBoundingClientRect().width)} wide, ${px(over)} outside ${holder ? name(holder).replace(/ ".*/, '') : 'the screen'}`,
      );
    }
  }
  // a word too long for its box sticks out without making any box wider
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const e = n.parentElement;
    if (!e || !n.textContent?.trim() || wide.get(e) || !ours(e) || !seen(e) || e.closest('[aria-hidden="true"]')) continue;
    const { e: holder, skip } = holderOf(e);
    const range = document.createRange();
    range.selectNodeContents(n);
    const over = skip ? 0 : Math.max(0, ...[...range.getClientRects()].map((r) => out(r, holder)));
    if (over)
      overflow.push(
        `overflow: the text "${n.textContent.trim().slice(0, 32)}" runs ${px(over)} outside ${holder ? name(holder).replace(/ ".*/, '') : 'the screen'}`,
      );
  }

  const broken = [...document.images]
    .filter((i) => ours(i) && i.complete && !i.naturalWidth && (i.currentSrc || i.getAttribute('src') !== null))
    .map((i) => `broken image: ${(i.getAttribute('src') ?? '').slice(0, 80) || '(no src)'}${i.alt ? ` "${i.alt}"` : ''}`);

  /* targets under 24 px (WCAG 2.2, 2.5.8). A link in a sentence is exempt; a field counts with its label. */
  const small = all
    .filter((e) =>
      e.matches(
        'a[href], button, select, textarea, input:not([type="hidden"]), summary, [role="button"], [role="switch"], [role="radio"], [role="checkbox"], [role="tab"]',
      ),
    )
    .flatMap((e) => {
      const labels = 'labels' in e && e.labels ? [.../** @type {NodeListOf<HTMLElement>} */ (e.labels)] : [];
      const boxes = [e, ...labels].filter((b) => seen(b)).map((b) => b.getBoundingClientRect());
      const w = Math.max(0, ...boxes.map((b) => b.width));
      const h = Math.max(0, ...boxes.map((b) => b.height));
      const inSentence =
        getComputedStyle(e).display === 'inline' && [...(e.parentElement?.childNodes ?? [])].some((n) => n.nodeType === 3 && n.textContent?.trim());
      return !w || !h || inSentence || (w >= 23.5 && h >= 23.5) ? [] : [`small target: ${name(e)} is ${Math.round(w)}×${Math.round(h)}`];
    });

  return [...some(overflow), ...some(broken), ...some(small)];
}
