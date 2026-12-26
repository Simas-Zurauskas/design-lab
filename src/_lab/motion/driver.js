/* ============================================================
   LAB CHROME — motion, inside a screen, once the Motion control is
   used (motion/screen.js loads it): drives the screen's CSS
   animations and transitions, and a script's element.animate(),
   through the browser's own Animation objects — nothing in the
   design.
     motion:set { rate, reduce, loop, watch }
        rate    the speed, also of what starts later
        reduce  preview "reduce motion"
        loop    start over when everything has finished
        watch   report every frame (a transport is showing)
     motion:do { op, value }
        play · pause · replay · seek (ms) · timings (the list to copy)
   Answered with motion:state. Animations that follow scrolling are
   left alone: they have no time to slow or seek.
   ============================================================ */

(() => {
  const { kind, found, frame, ended, ready } = Lab.motion;
  const html = document.documentElement;

  /* ---- the timeline: what started together, or while something of it was still moving. An animation that starts after
     all of it has finished (a toggle's transition, minutes later) begins a new one, so that is what replays and scrubs.
     A finished animation drops out of document.getAnimations(), so each is kept here.
       at    where on the timeline it starts; null — not on it: left from an earlier timeline
       base  the design's own playback rate
       aside started by pointing at something: it follows the speed, but must not replace the timeline (the pointer
             crosses the screen on its way to the transport)
       held  paused by the design (animation-play-state): its to start ---- */
  /** @type {Map<Animation, { at: number | null, base: number, aside: boolean, held: boolean }>} */
  const all = new Map();
  let known = !ended() && document.readyState !== 'complete'; // false: something may have finished before this script came
  let rate = 1;
  let loop = false;
  let watch = false;
  let paused = false;

  const timing = (a) => a.effect.getComputedTiming();
  const endless = (a) => Number(timing(a).endTime) === Infinity;
  /** an animation's length; one pass of an endless one */
  const span = (a) => (endless(a) ? Number(timing(a).delay) + Number(timing(a).duration) : Number(timing(a).endTime));
  const at = (a) => Number(a.currentTime) || 0;
  const finished = (a) => !endless(a) && at(a) >= span(a);
  const line = () => [...all].filter(([, e]) => e.at !== null && !e.aside && !e.held);
  const total = () => Math.max(0, ...line().map(([a, e]) => e.at + span(a)));
  const clock = () => Math.max(0, ...line().map(([a, e]) => e.at + (endless(a) ? at(a) : Math.min(at(a), span(a)))));
  const over = () => line().every(([a]) => finished(a) || endless(a));
  /** what play and pause act on: the timeline, and the loops beside it */
  const playable = (a, e) => !e.aside && !e.held && (e.at !== null || endless(a));
  const moving = () => !paused && [...all].some(([a, e]) => !e.aside && a.playState === 'running');
  const fading = (a) => a.effect.pseudoElement?.startsWith('::view-transition'); // between two screens: gone once it's over

  let crossed = -Infinity; // the pointer entered, left or pressed something
  let acted = 0; // a click, a key, a changed field, something asked by the host
  for (const type of ['pointerover', 'pointerout', 'pointerdown']) addEventListener(type, () => (crossed = performance.now()), true);

  // What starts while the page is still being read is the opening: how far apart is the browser's doing, not the design's
  const opens = (/** @type {Animation} */ a) => {
    const nav = /** @type {PerformanceNavigationTiming} */ (performance.getEntriesByType('navigation')[0]);
    return Number(a.startTime ?? document.timeline.currentTime) <= (nav.domContentLoadedEventEnd || Infinity);
  };
  const collect = () => {
    const aside = crossed > acted && performance.now() - crossed < 100;
    /** @type {[Animation, any][]} */
    const fresh = []; // to be put on the timeline
    for (const [a, e] of all) {
      if (a.playState === 'idle' || !(/** @type {KeyframeEffect} */ (a.effect).target?.isConnected) || (fading(a) && a.playState === 'finished')) all.delete(a);
      else if (e.held && a.playState !== 'paused') {
        e.held = false; // the design let it go
        if (!e.aside) fresh.push([a, e]);
      }
    }
    const listed = new Set(document.getAnimations());
    for (const a of listed) {
      if (all.has(a) || kind(a) !== 'time') continue;
      const e = { at: null, base: a.playbackRate, aside, held: a.playState === 'paused' };
      all.set(a, e);
      if (rate !== 1) a.playbackRate = e.base * rate;
      if (!aside && !e.held) fresh.push([a, e]);
    }
    if (!fresh.length) return;
    if (over()) {
      for (const [a, e] of line()) {
        if (fresh.some(([b]) => a === b)) continue;
        known = true; // from here on everything was seen
        e.at = null;
        if (!listed.has(a)) all.delete(a); // over, and nothing of it left on the page
      }
      for (const [, e] of fresh) e.at = 0; // whatever starts is seen within a frame
    } else {
      const now = clock();
      for (const [a, e] of fresh) e.at = opens(a) ? 0 : Math.max(0, now - at(a));
    }
    if (paused) for (const [a] of fresh) a.pause();
  };
  const started = () => {
    collect();
    queue();
  };
  for (const type of ['animationstart', 'transitionrun']) document.addEventListener(type, started, true);
  for (const type of ['click', 'keydown', 'input', 'change'])
    addEventListener(
      type,
      () => {
        acted = performance.now();
        queue(); // it may have let go of an animation the design held: no event says so
      },
      true,
    );
  // a script's own animations announce nothing
  const animate = Element.prototype.animate;
  Element.prototype.animate = function (...args) {
    const a = animate.apply(this, args);
    started();
    return a;
  };

  /* ---- what the transport asks ---- */

  /** starts every CSS animation of the page afresh, the finished ones too */
  const recreate = () => {
    const off = document.createElement('style');
    off.textContent = '*, ::before, ::after { animation: none !important; }';
    document.head.append(off);
    document.getAnimations(); // makes the browser apply it
    off.remove();
    for (const [a, e] of all) a.playbackRate = e.base; // a script's own outlive this
    all.clear();
    acted = performance.now();
    collect();
    known = true;
  };
  const place = (/** @type {number} */ ms) => {
    for (const [a, e] of line()) a.currentTime = ms - e.at;
  };
  const resume = () => {
    for (const [a, e] of all) {
      if (!playable(a, e)) continue;
      const now = at(a);
      a.play();
      a.currentTime = now; // play() starts over one that waits for its turn, and one that has finished
    }
  };
  const replay = () => {
    paused = false;
    if (!known) recreate();
    resume();
    place(0);
  };
  const pause = () => {
    paused = true;
    for (const [a, e] of all) if (playable(a, e)) a.pause();
  };
  const play = () => {
    if (over() && ![...all].some(([a, e]) => endless(a) && playable(a, e))) return replay();
    paused = false;
    resume();
  };

  /** enough to find an element in its file */
  const nameOf = (/** @type {Element} */ el) =>
    el.id
      ? `#${el.id}`
      : el.localName +
        [...el.classList]
          .filter((c) => /^[a-z][\w-]*$/i.test(c))
          .slice(0, 3)
          .map((c) => `.${c}`)
          .join('');
  const timings = () =>
    line().map(([a, e]) => {
      const t = timing(a);
      const effect = /** @type {KeyframeEffect} */ (a.effect);
      const keyframes = effect.getKeyframes().map((k) => {
        const { offset, computedOffset, composite, easing, ...props } = k;
        return { offset: computedOffset ?? offset, easing, ...(composite === 'auto' ? {} : { composite }), ...props };
      });
      return {
        kind: a instanceof CSSTransition ? 'transition' : 'animation',
        name: a instanceof CSSAnimation ? a.animationName : a instanceof CSSTransition ? a.transitionProperty : a.id,
        target: nameOf(effect.target) + (effect.pseudoElement ?? ''),
        start: Math.round(e.at),
        delay: t.delay,
        duration: t.duration,
        iterations: t.iterations === Infinity ? 'infinite' : t.iterations,
        direction: t.direction,
        fill: t.fill,
        easing: t.easing === 'linear' ? (keyframes[0]?.easing ?? 'linear') : t.easing, // CSS puts the curve on the keyframes
        keyframes,
      };
    });

  /* ---- reduced motion ---- */

  // <html data-lab-motion="reduce"> drives Tailwind's motion-reduce: / motion-safe: (motion.css). A hand-written media
  // query is rewritten, where the page may read its stylesheets: over http, and in Firefox from file:// too
  let partial = false;
  let reduced = false;
  /** @type {Map<MediaList, string>} */
  const rewritten = new Map();
  const rewrite = (/** @type {CSSRuleList} */ rules) => {
    for (const rule of rules) {
      if (rule instanceof CSSMediaRule && rule.media.mediaText.includes('prefers-reduced-motion')) {
        const text = rule.media.mediaText;
        rewritten.set(rule.media, text);
        // one condition is now always true, the other never; what else the query asks still counts
        rule.media.mediaText = text
          .replace(/\(\s*prefers-reduced-motion\s*:\s*no-preference\s*\)/g, '(max-width: 0px)')
          .replace(/\(\s*prefers-reduced-motion\s*(:\s*reduce\s*)?\)/g, '(min-width: 0px)');
      }
      if ('cssRules' in rule) rewrite(/** @type {CSSGroupingRule} */ (rule).cssRules);
    }
  };
  const reduce = (/** @type {boolean} */ on) => {
    reduced = on;
    for (const [media, text] of rewritten) media.mediaText = text;
    rewritten.clear();
    partial = false;
    if (!on) return void delete html.dataset.labMotion;
    html.dataset.labMotion = 'reduce';
    for (const sheet of document.styleSheets) {
      try {
        rewrite(sheet.cssRules);
      } catch {
        // someone else's stylesheet (a web font) holds nothing of the design's; the design's own, unreadable: say so
        const { protocol, host } = new URL(sheet.href ?? location.href);
        if (protocol === location.protocol && host === location.host) partial = true;
      }
    }
  };

  /* ---- reports ---- */

  const report = (extra = {}) => {
    const [length, now] = [total(), clock()];
    const loops = line().length > 0 && line().every(([a]) => endless(a));
    Object.assign(found, { moves: found.moves || all.size > 0 });
    Lab.post(window.parent, 'motion:state', {
      ...found,
      partial,
      total: length,
      time: loops && length ? now % length : Math.min(now, length),
      playing: moving(),
      ...extra,
    });
  };
  let queued = false;
  const queue = () => {
    if (queued || !(watch || loop)) return;
    queued = true;
    frame(() => {
      queued = false;
      collect();
      if (loop && !paused && line().some(([a]) => !endless(a)) && over() && clock() >= total()) replay();
      if (watch) report();
      if (moving()) queue();
    });
  };

  collect();
  ready((type, d) => {
    collect();
    if (type === 'motion:set') {
      if (d.watch && !watch && ended()) recreate(); // the transport needs the whole timeline
      ({ loop, watch } = d);
      if (d.rate !== rate) {
        rate = d.rate;
        for (const [a, e] of all) a.playbackRate = e.base * rate;
      }
      if (d.reduce !== reduced) {
        reduce(d.reduce);
        acted = performance.now();
        collect(); // some animations are gone, others began
      }
    } else if (d.op === 'play') play();
    else if (d.op === 'pause') pause();
    else if (d.op === 'replay') replay();
    else if (d.op === 'seek') {
      if (!known) recreate();
      pause();
      place(d.value);
    }
    report(d.op === 'timings' ? { timings: timings() } : {});
    queue();
  });
})();
