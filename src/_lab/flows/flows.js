/* ============================================================
   LAB CHROME — flows: on a canvas, pointing at a link in a screen
   draws a line to the screen it opens — like Figma's prototype
   connections. It shows while hotspots do (the header's Hotspots
   switch on Hover or Always — Lab.hotspots, hotspots/host.js):
   a flow is where a hotspot goes. No switch of its own.
   A screen reports the link pointed at from the inside
   (screen/bridge.js), so the line follows scrolling and clicking
   through, and it works from file:// too. It lives in an SVG inside the world — world
   units, so pan and zoom move it for free — while stroke width,
   start dot and arrowhead stay screen-sized.
   Classic script (not a module) so it also runs from file://.
   ============================================================ */

(() => {
  const canvas = document.querySelector('[data-canvas]');
  const world = canvas?.querySelector('[data-canvas-world]');
  if (!(canvas instanceof HTMLElement) || !(world instanceof HTMLElement)) return;
  const figures = [...world.querySelectorAll('.lab-screen')].filter((f) => f.querySelector('iframe'));
  if (!figures.length) return;

  const EDGE = 64; // world units kept between an arrival and the target's corners

  const pathOf = Lab.path;
  const screens = figures.map((fig) => {
    const frame = fig.querySelector('iframe');
    return { fig, frame, bezel: /** @type {HTMLElement} */ (fig.querySelector('.phone-frame') || frame), path: pathOf(frame.getAttribute('src')) };
  });
  // a screen shown in two devices: the one like the frame the link is in
  const deviceOf = (s) => s.fig.closest('[data-lab-device]')?.getAttribute('data-lab-device'); // asked anew: the switch in the header turns them
  const showing = (path, device) => {
    const shown = screens.filter((s) => s.path === path && s.bezel.offsetWidth); // a twin is hidden until Both is chosen
    return shown.find((s) => deviceOf(s) === device) ?? shown[0];
  };

  // shown on both its devices, a step is the pair: a line leaves it at its edge and arrives at the next one's
  const placeOf = (s) => {
    const pair = /** @type {HTMLElement | null} */ (s.fig.closest('.lab-pair'));
    return pair?.offsetWidth ? pair : s.bezel;
  };

  const make = (tag, attrs = {}) => {
    const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, value);
    return el;
  };
  const svg = make('svg', { class: 'lab-flows', 'aria-hidden': 'true' });
  world.append(svg);

  /* ---- geometry: layout boxes in world units (untouched by the canvas transform) ---- */

  const boxOf = (el) => {
    let x = 0;
    let y = 0;
    for (let n = el; n && n !== world;) {
      x += n.offsetLeft;
      y += n.offsetTop;
      const p = n.offsetParent;
      if (p && p !== world) {
        x += p.clientLeft;
        y += p.clientTop;
      }
      n = p;
    }
    return { x, y, w: el.offsetWidth, h: el.offsetHeight };
  };
  const clamp = (v, lo, hi) => (lo > hi ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, v)));
  const f = (n) => Math.round(n * 10) / 10;

  // One link → one curve. Target beside the screen: leave the link on the side facing it and enter
  // its nearest edge, level with the link when it can, so lines stay as straight as possible.
  // Target above / below: leave sideways past the screen's nearer edge, then arc into the target's
  // top / bottom — never straight through the screen's own content.
  const curve = (frameBox, from, to, l, ends) => {
    const L = { x: frameBox.x + l.x, y: frameBox.y + l.y, w: l.w, h: l.h };
    const cx = L.x + L.w / 2;
    const cy = L.y + L.h / 2;
    const span = (d) => Math.min(Math.max(d * 0.5, 48), 360);
    let sx, sy, ex, ey, c1, c2;
    if (to.x >= from.x + from.w || to.x + to.w <= from.x) {
      const dir = to.x >= from.x + from.w ? 1 : -1; // right / left
      sx = dir > 0 ? L.x + L.w : L.x;
      sy = cy;
      ex = dir > 0 ? to.x : to.x + to.w;
      ey = clamp(cy, to.y + EDGE, to.y + to.h - EDGE);
      const reach = span(Math.abs(ex - sx));
      c1 = [sx + dir * reach, sy];
      c2 = [ex - dir * reach, ey];
    } else {
      const down = to.y >= from.y + from.h ? 1 : -1; // below / above
      const side = cx >= from.x + from.w / 2 ? 1 : -1; // the screen's nearer vertical edge
      sx = side > 0 ? L.x + L.w : L.x;
      sy = cy;
      const edge = side > 0 ? from.x + from.w : from.x;
      ex = clamp(edge, to.x + EDGE, to.x + to.w - EDGE);
      ey = down > 0 ? to.y : to.y + to.h;
      c1 = [edge + side * 72, sy]; // clear the edge before turning
      c2 = [ex, ey - down * span(Math.abs(ey - sy))];
    }
    const angle = (Math.atan2(ey - c2[1], ex - c2[0]) * 180) / Math.PI;
    const g = make('g', { class: 'lab-flow', ...ends });
    g.append(
      make('path', { d: `M${f(sx)} ${f(sy)}C${f(c1[0])} ${f(c1[1])} ${f(c2[0])} ${f(c2[1])} ${f(ex)} ${f(ey)}` }),
      make('circle', { r: '3.5', style: `transform:translate(${f(sx)}px,${f(sy)}px) scale(var(--flow-s))` }),
      make('path', {
        class: 'lab-flow-arrow',
        d: 'M0 0L-9 -5L-9 5Z',
        style: `transform:translate(${f(ex)}px,${f(ey)}px) rotate(${f(angle)}deg) scale(var(--flow-s))`,
      }),
    );
    return g;
  };

  /* ---- render (once per frame at most) ---- */

  let focus = null; // { s, page, link } — the link under the pointer, in screen s while it shows `page`
  let queued = false;
  const draw = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(render);
  };
  const render = () => {
    queued = false;
    const { s, page, link } = focus ?? {};
    const target = link ? pathOf(link.href) : null;
    const t = target ? showing(target, deviceOf(s)) : null;
    // nothing pointed at, a link off this canvas or to itself, or hotspots Off: no line
    if (!t || t === s || target === page || Lab.hotspots?.get() === 'off') return svg.replaceChildren();
    svg.setAttribute('width', world.offsetWidth);
    svg.setAttribute('height', world.offsetHeight);
    const ends = { 'data-from': page, 'data-to': target }; // for inspection / tests
    svg.replaceChildren(curve(boxOf(s.frame), boxOf(placeOf(s)), boxOf(placeOf(t)), link, ends));
  };

  /* ---- the link pointed at, reported by its screen (screen/bridge.js) ---- */

  Lab.on('canvas:hover', (d, e) => {
    const s = screens.find((x) => x.frame.contentWindow === e.source); // only our own screens
    if (!s) return;
    const [x, y, w, h] = [d.x, d.y, d.w, d.h].map(Number);
    if (typeof d.href === 'string' && [x, y, w, h].every(Number.isFinite)) focus = { s, page: pathOf(d.page), link: { href: d.href, x, y, w, h } };
    else if (focus?.s === s) focus = null;
    draw();
  });
  // a screen navigating inside its frame takes the pointed-at link with it
  for (const s of screens) {
    s.frame.addEventListener('load', () => {
      if (focus?.s === s) focus = null;
      draw();
    });
  }
  new ResizeObserver(draw).observe(world);
  document.addEventListener('lab:hotspots', draw); // the Hotspots switch turns the line on and off
})();
