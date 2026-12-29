// What plain HTML and CSS cannot do for Skerry's parts: the day's tide (components/hifi/tide.html), the stepper, words that change, a list that moves.
// The controls say what they are set to with an event on the document; the screen writes its own words from it with say().
// Lab.state (the value goes with the flow) is there on a screen, not on the Components page.
//   tide     { minutes, clock: '14:10', depth: '3.4', good: 'before' | 'now' | 'after' }
//   stepper  { name, value, by }
const clock = (minutes) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(Math.round(minutes) % 60).padStart(2, '0')}`;
const tell = (type, detail) => document.dispatchEvent(new CustomEvent(type, { detail }));

/** Writes `text` into the element. When `key` is another one than last time, the new words rise into their place (.sk-new); otherwise only the
 *  letters change, as while a time is dragged. `by`: -1 comes in from above. */
function say(target, text, key = text, by = 1) {
  const el = typeof target === 'string' ? document.querySelector(target) : target;
  if (!el) return;
  if (el.dataset.key === String(key)) {
    (el.firstElementChild ?? el).textContent = text;
    return;
  }
  const first = !('key' in el.dataset); // what the screen opens with is only written
  el.dataset.key = key;
  if (first) {
    el.textContent = text;
    return;
  }
  const words = document.createElement('span');
  words.className = 'sk-new';
  words.dataset.by = by;
  words.textContent = text;
  el.replaceChildren(words);
}

addEventListener('DOMContentLoaded', () => {
  for (const tide of document.querySelectorAll('[data-tide]')) {
    const input = tide.querySelector('input');
    if (!input) continue;
    const host = tide.closest('.sk-hour') ?? tide;
    const { high, low, top, from, to } = Object.fromEntries(Object.entries(tide.dataset).map(([name, value]) => [name, Number(value)]));
    const show = () => {
      const hour = input.value / 60;
      const drop = 0.5 - 0.5 * Math.cos((2 * Math.PI * (hour - high)) / 12.42); // 0 at high water, 1 at low
      host.style.setProperty('--hour', String(hour));
      input.setAttribute('aria-valuetext', clock(input.value));
      const good = hour < from ? 'before' : hour > to ? 'after' : 'now';
      tell('tide', { minutes: Number(input.value), clock: clock(input.value), depth: (top - (top - low) * drop).toFixed(1), good });
    };
    const kept = Lab.state?.get('start'); // the time chosen on another screen of the flow
    if (kept) input.value = kept;
    input.addEventListener('input', () => {
      host.classList.remove('sk-hour--in'); // a hand on it ends the opening
      Lab.state?.set('start', Number(input.value));
      show();
    });
    show();
  }

  for (const stepper of document.querySelectorAll('[data-stepper]')) {
    const { stepper: name, min, max, step } = stepper.dataset;
    const out = stepper.querySelector('output');
    let value = Number(Lab.state?.get(name) ?? out.textContent);
    const show = (by) => {
      say(out, String(value), value, by);
      tell('stepper', { name, value, by });
    };
    stepper.addEventListener('click', (event) => {
      const by = Number(event.target.closest('button')?.dataset.by);
      if (!by) return;
      value = Math.min(Number(max), Math.max(Number(min), value + by * step));
      Lab.state?.set(name, value);
      show(by);
    });
    show(1);
  }

  // a list that a filter narrows: what stays moves to its new place, what goes fades. The lab switches the filter; this only lets the browser watch
  let through = false;
  addEventListener(
    'click',
    (event) => {
      const filter = event.target.closest?.('[data-keep]');
      if (!filter || through || !document.startViewTransition || !document.querySelector('[data-kept]')) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      const move = document.startViewTransition(() => {
        through = true;
        filter.click();
        through = false;
        tell('filter');
      });
      move.finished.catch(() => {});
    },
    true,
  );
});
