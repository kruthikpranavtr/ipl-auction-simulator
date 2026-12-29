/** Black or white text, whichever reads better on this team colour. */
export function inkOn(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return (r * 299 + g * 587 + b * 114) / 1000 > 150 ? '#051a12' : '#ffffff';
}

/** Kit colours for the drawn players (same as the simulator's teams). */
export const KIT = { MI: '#1d4ed8', CSK: '#eab308', RCB: '#dc2626', KKR: '#7c3aed', DC: '#2563eb', PBKS: '#e11d48', RR: '#db2777', SRH: '#f97316', GT: '#0f766e', LSG: '#0891b2' };
