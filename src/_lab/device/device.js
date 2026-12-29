/* ============================================================
   LAB CHROME — device: Phone | Desktop | Both in the header of a
   page whose screens are drawn for both. Which devices a project
   has is one line in theme.css, :root { --devices: phone desktop };
   the build writes them on each figure (data-lab-devices), the
   switch beside the title and, for Both, a second figure of the
   screen for each other device (data-lab-twin, scripts/lib/pieces.mjs).
   One device: the figure itself turns, the same live screen at
   another size (core/tokens.css). Both: the figure is the first
   device, its twin beside it, and they are two live screens. A
   screen drawn for one device only stays as it is. The choice is
   one for the whole lab and lasts; the full-screen view has the same
   switch (screen/viewer.js). Fires 'lab:device' on document when
   somebody changes it. Loaded by shell/controls.html, before the
   screens are read.
   ============================================================ */

(() => {
  if (!document.querySelector('[data-lab-toggle="device"]')) return;
  const html = document.documentElement;
  let ready = false;
  const turn = (choice) => {
    const both = choice === 'both';
    for (const figure of document.querySelectorAll('.lab-screen[data-lab-devices]')) {
      const drawnFor = figure.getAttribute('data-lab-devices').split(' ');
      if (both || drawnFor.includes(choice)) figure.setAttribute('data-lab-device', both ? drawnFor[0] : choice);
    }
    // a hidden twin names no device: a row lays itself out by the devices in it (sheet/sheet.css)
    for (const twin of document.querySelectorAll('[data-lab-twin]'))
      if (both) twin.setAttribute('data-lab-device', twin.getAttribute('data-lab-twin'));
      else twin.removeAttribute('data-lab-device');
    html.toggleAttribute('data-lab-both', both);
    if (!ready) return;
    // how wide the devices of one screen are beside each other: the zoom of a row comes from it
    const pair = [...document.querySelectorAll('.lab-pair')].map((p) =>
      [...p.children].reduce((sum, figure) => {
        const css = getComputedStyle(figure);
        return sum + parseFloat(css.getPropertyValue('--lab-device-w')) + 2 * parseFloat(css.getPropertyValue('--lab-bezel-w')) + (sum && 40);
      }, 0),
    );
    if (both && pair.length) html.style.setProperty('--lab-pair', `${Math.max(...pair)}px`);
    // the note goes under both of them, so below the taller one (kit/kit.css): how much taller, in widths of the first, which holds at any zoom
    if (both)
      for (const p of document.querySelectorAll('.lab-pair')) {
        const [first, ...others] = [...p.children].map((figure) => figure.querySelector('.phone-frame').getBoundingClientRect());
        const more = Math.max(0, ...others.map((r) => r.height - first.height));
        /** @type {HTMLElement} */ (p).style.setProperty('--lab-taller', String(first.width ? more / first.width : 0));
      }
    document.dispatchEvent(new Event('lab:device'));
  };
  const choice = Lab.toggle('device', { ...Lab.device, onChange: turn });
  document.addEventListener('DOMContentLoaded', () => {
    ready = true;
    turn(choice.get());
  });
})();
