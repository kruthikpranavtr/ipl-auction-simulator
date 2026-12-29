/** Colour sets of the site. The colours themselves are in index.css. */
export const KITS = [
  { id: 'royal', name: 'Royal blue', swatch: ['#16267f', '#ff7433', '#ffe66d'] },
  { id: 'maroon', name: 'Maroon and gold', swatch: ['#5a1935', '#f8c451', '#f3dbe2'] },
  { id: 'green', name: 'Outfield green', swatch: ['#103b2a', '#c8202f', '#ffe28a'] },
];
let current = 'royal';
try { current = localStorage.getItem('ipl_kit') || current; } catch { /* storage blocked */ }
export const currentKit = () => current;
export function applyKit(id = current) {
  current = KITS.some((k) => k.id === id) ? id : 'royal';
  document.documentElement.dataset.kit = current;
  try { localStorage.setItem('ipl_kit', current); } catch { /* storage blocked */ }
  window.dispatchEvent(new Event('kit')); // the team card is a canvas and must be drawn again
}
