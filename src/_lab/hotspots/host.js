/* ============================================================
   LAB CHROME — hotspots, host side: runs on the page that SHOWS
   screens (a gallery canvas, or a screen opened full screen) and
   hands its Hotspots switch's mode to them — pushed on every
   change, answered when a screen asks on load (so frame timing
   never matters). Starts on Hover; remembered per page for the tab
   — a section's full-screen views share one setting. The page's
   own scripts read it as Lab.hotspots ('lab:hotspots' on change):
   a canvas's flow line shows only while hotspots do.
   Loaded by hotspots/toggle.html.
   ============================================================ */

(() => {
  if (Lab.hosted || Lab.bare) return; // inside a canvas frame the gallery is the host; a raw page has no switch
  const fullScreen = !!document.querySelector('[data-lab-bar]'); // a screen opened on its own
  const key = fullScreen ? `lab:hotspots:${Lab.dir(location.href)}(full screen)` : `lab:hotspots:${Lab.path(location.href)}`;
  const frames = () => [...document.querySelectorAll('iframe')];

  let mode = 'hover';
  const shown = () => (document.documentElement.classList.contains('lab-presenting') ? 'off' : mode); // ?present shows none
  const push = () => {
    for (const f of frames()) Lab.post(f.contentWindow, 'hotspots:mode', { mode: shown() });
    if (fullScreen) document.documentElement.dataset.labHotspots = shown(); // on a phone-sized window this page is the screen
  };
  Lab.hotspots = { get: () => mode };
  Lab.toggle('hotspots', {
    key,
    fallback: 'hover',
    onChange: (m) => {
      mode = m;
      push();
      document.dispatchEvent(new CustomEvent('lab:hotspots', { detail: m })); // the flow line follows (flows/flows.js)
    },
  });
  // only our own screens are answered
  Lab.on('hotspots:ask', (d, e) => {
    const frame = frames().find((f) => f.contentWindow === e.source);
    if (frame) Lab.post(frame.contentWindow, 'hotspots:mode', { mode: shown() });
  });
  document.addEventListener('lab:presenting', push);
})();
