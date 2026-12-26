/* the first screen of the fixture's flow (screen-flow-1.html) */
/* global Lab, document, localStorage */
function countRun() {
  const runs = Number(localStorage.getItem('fixture:runs')) + 1;
  localStorage.setItem('fixture:runs', String(runs));
  return runs;
}
document.querySelector('[data-runs]').textContent = `runs ${countRun()}`;
const field = document.querySelector('input');
field.value = Lab.state.get('name') ?? '';
field.addEventListener('input', () => Lab.state.set('name', field.value));
field.disabled = false; // what is typed before this line would be lost
