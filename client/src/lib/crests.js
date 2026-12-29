/**
 * Our own crests for the simulator's ten fictional teams. They are original drawings on purpose:
 * the real franchises' logos are trademarks and must not be used here.
 * a = shield, b = second colour, c = emblem.
 */
const star = 'M50 22l7 17 18 1-14 12 5 18-16-10-16 10 5-18-14-12 18-1z';
const EMBLEMS = {
  // anchor
  MUM: ['#1557c9', '#0a2a78', '#ffd15c', '<circle cx="50" cy="27" r="6" fill="none" stroke="C" stroke-width="5"/><path d="M50 33v38M38 42h24M27 54c2 13 12 18 23 18s21-5 23-18" fill="none" stroke="C" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/><path d="M21 58l6-10 8 8zM79 58l-6-10-8 8z" fill="C"/>'],
  // bolt
  CHE: ['#ffd21f', '#f5a800', '#173a8c', '<path d="M57 17L30 50h16l-5 27 29-36H53z" fill="C"/>'],
  // flame
  BLR: ['#c9182b', '#6b0a14', '#f3cd6b', '<path d="M52 16c3 14 21 21 21 40 0 13-10 21-23 21S27 69 27 56c0-9 5-14 9-20 1 6 3 9 7 11 0-11 2-22 9-31z" fill="C"/><path d="M51 47c2 7 10 10 10 19 0 6-5 10-11 10s-11-4-11-10c0-8 9-10 12-19z" fill="B"/>'],
  // castle tower
  KOL: ['#5b2bb0', '#2c1263', '#f6cc5a', '<path d="M31 22h9v7h6v-7h8v7h6v-7h9v17l-6 5v31H37V44l-6-5z" fill="C"/><path d="M44 75V62a6 6 0 0112 0v13z" fill="B"/><path d="M47 46h6v8h-6z" fill="B"/>'],
  // spinning rotor
  DEL: ['#1f5fe0', '#0c2c86', '#ff7466', '<g fill="C"><path d="M50 47C41 38 42 25 53 18c1 9 5 14 2 26z"/><path d="M50 47C41 38 42 25 53 18c1 9 5 14 2 26z" transform="rotate(120 50 49)"/><path d="M50 47C41 38 42 25 53 18c1 9 5 14 2 26z" transform="rotate(240 50 49)"/></g><circle cx="50" cy="49" r="7" fill="#fff"/>'],
  // claw marks
  PUN: ['#d81f3c', '#7d0a1f', '#ffffff', '<path d="M30 25c7 14 7 30 1 45 11-14 11-32-1-45zM45 20c8 17 8 37 0 56 14-17 14-39 0-56zM61 22c8 15 8 33 1 50 13-15 13-35-1-50z" fill="C"/>'],
  // compass
  RAJ: ['#e0317f', '#8c1450', '#ffe3ef', '<circle cx="50" cy="47" r="27" fill="none" stroke="C" stroke-width="4"/><path d="M50 15l8 24 24 8-24 8-8 24-8-24-24-8 24-8z" fill="C"/><path d="M50 15v64l-8-24-24-8z" fill="B" opacity=".45"/>'],
  // feather
  HYD: ['#fb7a1e', '#c24a06', '#33130a', '<path d="M70 18C44 20 31 38 34 62l-6 14 5 2 6-11c22 1 34-18 31-49z" fill="C"/><path d="M62 28L38 64M48 34l1 12 13-1M41 45l1 11 12 0" fill="none" stroke="A" stroke-width="3"/>'],
  // crossed swords
  GUJ: ['#12606d', '#0a2f38', '#ecca85', '<g fill="C"><path id="s" d="M71 16l2 13-31 35-6-6z"/><path d="M32 53l15 14-4 4-15-14z"/><path d="M33 64l4 4-8 9-5-5z"/><g transform="matrix(-1 0 0 1 100 0)"><path d="M71 16l2 13-31 35-6-6z"/><path d="M32 53l15 14-4 4-15-14z"/><path d="M33 64l4 4-8 9-5-5z"/></g></g>'],
  // paw
  LKO: ['#0b8fb8', '#064a66', '#ffb056', '<g fill="C"><ellipse cx="30" cy="42" rx="6.5" ry="9" transform="rotate(-24 30 42)"/><ellipse cx="43" cy="29" rx="7" ry="10" transform="rotate(-8 43 29)"/><ellipse cx="58" cy="29" rx="7" ry="10" transform="rotate(8 58 29)"/><ellipse cx="71" cy="42" rx="6.5" ry="9" transform="rotate(24 71 42)"/><path d="M50 44c11 0 21 13 20 23-1 9-12 9-20 7-8 2-19 2-20-7-1-10 9-23 20-23z"/></g>'],
};

export function crestSvg({ shortName, color }) {
  const [a, b, c, art] = EMBLEMS[shortName] || [color || '#475569', '#0f172a', '#ffffff', `<path d="${star}" fill="C"/>`];
  const paint = art.replace(/"A"/g, `"${a}"`).replace(/"B"/g, `"${b}"`).replace(/"C"/g, `"${c}"`).replace(' id="s"', '');
  const shield = 'M50 3C63 10 78 12 93 12V52C93 79 73 97 50 108C27 97 7 79 7 52V12C22 12 37 10 50 3z';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 112" width="100%" height="100%"><path d="${shield}" fill="#fff"/><path d="M50 3C63 10 78 12 93 12V52C93 79 73 97 50 108z" fill="#b9c2d6"/><g transform="translate(5 5.600) scale(.9)"><path d="${shield}" fill="${a}"/><path d="M50 3C63 10 78 12 93 12V52C93 79 73 97 50 108z" fill="${b}" opacity=".38"/>${paint}<path d="M27 84Q50 94 73 84L69 91Q50 101 31 91z" fill="${c}"/><path d="M50 3C37 10 22 12 7 12V46Q42 40 66 8Q57 7 50 3z" fill="#fff" opacity=".16"/></g></svg>`.replace('5.600', '5.6');
}
