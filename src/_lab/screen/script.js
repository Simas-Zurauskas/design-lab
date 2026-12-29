/* ============================================================
   LAB CHROME — screen: what a design's own script needs, only on a
   screen that has one (<script data-lab-script>, AGENTS.md rule 3).
   The build (scripts/lib/screens.mjs) puts this file and
   core/lab.js first in that screen's <head> and holds each script
   of the design in a <template>, followed by a call of Lab.run.
     Lab.run    starts the held script in its place — but not on the
                page the full-screen viewer is about to replace with
                a frame of itself: there it would run twice.
     Lab.state  values that go with a flow from screen to screen:
                  Lab.state.set('name', value)   what JSON can hold
                  Lab.state.get('name')          undefined if never set
                Every frame has its own, so two frames of one flow
                on a canvas stay apart. ↺ clears them, and so does a
                reload of the page around the frame.
   ============================================================ */

(() => {
  Lab.run = (call) => {
    const held = call.previousElementSibling;
    const script = held.content.firstElementChild;
    held.remove();
    call.remove();
    if (!Lab.viewed()) document.write(script.outerHTML); // as the parser would: in order, each one done before the next
  };

  // what a script sets as the screen opens is how it opens, not a change of the user's
  let used = false;
  for (const type of ['pointerdown', 'keydown']) addEventListener(type, () => (used = true), true);

  Lab.state = {
    get: (name) => Lab.memory.get('state')?.[name],
    set(name, value) {
      Lab.memory.set('state', { ...Lab.memory.get('state'), [name]: value });
      if (!used) return;
      Lab.memory.set('changed', true);
      if (Lab.hosted) Lab.post(window.parent, 'screen:changed');
    },
  };
  // back on the first screen of a flow with a value of the user's still kept: not how it opened
  if (Lab.hosted && Lab.memory.get('changed')) addEventListener('load', () => setTimeout(() => Lab.post(window.parent, 'screen:changed')));
})();
