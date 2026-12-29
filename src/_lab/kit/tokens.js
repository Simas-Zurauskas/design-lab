/* ============================================================
   LAB CHROME — kit: what the Design System page reads off the
   running design, so no value is typed on it:
     <code data-lab-value="--color-ink">   what the token holds here
     <tr> … <span data-lab-pair="4.5">     words on a ground, and the
       … <td data-lab-contrast>            contrast they need; measured
   Each in the theme mode of the block it sits in (mode/mode.js,
   loaded before this, has made one block per mode by then), and
   again when a stylesheet changes. Loaded by the page itself.
   ============================================================ */

(() => {
  const dot = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  /** the colour seen when these are laid over each other, whatever notation they are in */
  const seen = (...colors) => {
    dot.clearRect(0, 0, 1, 1);
    for (const color of colors) {
      dot.fillStyle = color;
      dot.fillRect(0, 0, 1, 1);
    }
    return [...dot.getImageData(0, 0, 1, 1).data].slice(0, 3);
  };
  const light = (rgb) => {
    const [r, g, b] = rgb.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const measure = () => {
    for (const el of document.querySelectorAll('[data-lab-value]'))
      el.textContent = getComputedStyle(el).getPropertyValue(el.getAttribute('data-lab-value')).trim();
    for (const el of document.querySelectorAll('[data-lab-pair]')) {
      const cell = el.closest('tr')?.querySelector('[data-lab-contrast]');
      if (!cell) continue;
      const { color, backgroundColor } = getComputedStyle(el);
      const [a, b] = [light(seen(backgroundColor, color)), light(seen(backgroundColor))].sort((x, y) => y - x);
      const ratio = (a + 0.05) / (b + 0.05);
      const enough = ratio >= Number(el.getAttribute('data-lab-pair'));
      cell.setAttribute('data-lab-contrast', enough ? 'enough' : 'low');
      const says = document.createElement('small');
      says.textContent = enough ? 'Passes' : `Needs ${el.getAttribute('data-lab-pair')}`;
      cell.replaceChildren(`${(Math.floor(ratio * 10) / 10).toFixed(1)} : 1`, says);
    }
  };
  document.addEventListener('load', (e) => e.target instanceof HTMLLinkElement && measure(), true); // the dev server swaps styles in place
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', measure);
  else measure();
})();
