import { inkOn } from './color.js';

/** Colour sets of the site. Royal blue is the default; its colours, maroon and green are in index.css. */
export const KITS = [
  { id: 'team', name: 'My team’s colours' },
  { id: 'royal', name: 'Royal blue', swatch: ['#16267f', '#ff7433', '#ffe66d'] },
  { id: 'maroon', name: 'Maroon and gold', swatch: ['#5a1935', '#f8c451', '#f3dbe2'] },
  { id: 'green', name: 'Outfield green', swatch: ['#103b2a', '#c8202f', '#ffe28a'] },
];

// deep: page and panels, mid: lighter panels, sky: hero and auction stage, accent: buttons, money: prices
const TEAMS = {
  MUM: { deep: '#0a1f5c', mid: '#2f74e0', sky: ['#0b3aa0', '#2566d4'], accent: '#ffc83d', money: '#ffdc7a' },
  CHE: { deep: '#10224f', mid: '#3560c9', sky: ['#ffd21f', '#ffbe0b'], accent: '#ffd21f', money: '#ffe066' },
  BLR: { deep: '#25070b', mid: '#a32632', sky: ['#a80f1d', '#cf2331'], accent: '#ecc562', money: '#f6d98f' },
  KOL: { deep: '#1d0d3b', mid: '#6d3fc4', sky: ['#3a1a78', '#5f30b3'], accent: '#f6cc5a', money: '#ffe08a' },
  DEL: { deep: '#0b1c4d', mid: '#2f62d8', sky: ['#123fa8', '#2463de'], accent: '#ff7466', money: '#ffc2ba' },
  PUN: { deep: '#380712', mid: '#b52a42', sky: ['#b80f29', '#d62a42'], accent: '#ffffff', money: '#ffd9a0' },
  RAJ: { deep: '#3a0a29', mid: '#b83a7d', sky: ['#c01c6b', '#d33584'], accent: '#ff9ccb', money: '#ffd0e6' },
  HYD: { deep: '#331309', mid: '#b3541c', sky: ['#ff7a1a', '#ff9440'], accent: '#ff8a2b', money: '#ffc583' },
  GUJ: { deep: '#08232a', mid: '#237583', sky: ['#0a3a44', '#17606d'], accent: '#ecca85', money: '#f5dfae' },
  LKO: { deep: '#06283a', mid: '#1a7ea3', sky: ['#066487', '#0b7ba3'], accent: '#ffa445', money: '#ffcf96' },
};
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mix = (a, b, t) => `#${rgb(a).map((v, i) => Math.round(v + (rgb(b)[i] - v) * t).toString(16).padStart(2, '0')).join('')}`;
const paletteOf = (team) => TEAMS[team.shortName] || { deep: mix(team.color, '#05070f', 0.78), mid: team.color, sky: [mix(team.color, '#000000', 0.3), team.color], accent: '#ffffff', money: mix(team.color, '#ffffff', 0.75) };

export function teamVars(team) {
  const { deep, mid, sky, accent, money } = paletteOf(team);
  const n = (t) => mix(deep, mid, t);
  const grey = (t) => mix('#ffffff', mix(deep, mid, 0.5), t);
  return {
    '--color-night-950': deep, '--color-night-900': n(0.14), '--color-night-850': n(0.2), '--color-night-800': n(0.32), '--color-night-700': n(0.52), '--color-night-600': n(0.75),
    '--color-gold-300': money, '--color-gold-400': accent, '--color-gold-500': mix(accent, '#000000', 0.15), '--color-flame-400': mix(accent, '#ffffff', 0.3), '--color-flame-500': accent, '--color-flame-600': mix(accent, '#000000', 0.2),
    '--color-slate-300': grey(0.14), '--color-slate-400': grey(0.27), '--color-slate-500': grey(0.36),
    '--btn-ink': deep, '--sky-top': sky[0], '--sky-low': sky[1], '--hero-ink': inkOn(sky[0]) === '#ffffff' ? '#ffffff' : deep, '--stage-a': sky[1], '--stage-b': sky[0],
    '--crowd-a': mix(accent, mid, 0.25), '--crowd-b': n(0.7), '--ball-a': '#ffffff', '--ball-b': '#f4f5fb', '--ball-c': '#a9b0c8', '--seam': inkOn(accent) === '#ffffff' ? accent : mix(mid, '#d8232f', 0.4),
  };
}

const store = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* storage blocked */ } } };
let kit = KITS.some((k) => k.id === store.get('ipl_colours')) ? store.get('ipl_colours') : 'team';
let team = null;
try { team = JSON.parse(store.get('ipl_team')); } catch { /* nothing saved */ }
if (!/^#[0-9a-f]{6}$/i.test(team?.color || '')) team = null;

export const currentKit = () => kit;
export const currentTeam = () => team;
export function applyColours() {
  const root = document.documentElement;
  for (const name of Object.keys(teamVars({ shortName: 'MUM' }))) root.style.removeProperty(name);
  root.dataset.kit = kit === 'team' ? 'royal' : kit;
  if (kit === 'team' && team) for (const [name, value] of Object.entries(teamVars(team))) root.style.setProperty(name, value);
  window.dispatchEvent(new Event('kit')); // the team card is a canvas and must be drawn again
}
export function chooseKit(id) { kit = id; store.set('ipl_colours', id); applyColours(); }
/** The team the player picked, or owns in the open auction. The site takes its colours unless a fixed colour set is chosen. */
export function chooseTeam({ name, shortName, color }) {
  if (team?.shortName === shortName && team.color === color) return;
  team = { name, shortName, color };
  store.set('ipl_team', JSON.stringify(team));
  applyColours();
}
