// All currency is stored as INTEGER LAKHS (₹1 Crore = 100 lakhs).
// Never store floating-point rupee/crore values.

export const LAKHS_PER_CRORE = 100;

export function isMoney(n) {
  return Number.isSafeInteger(n) && n >= 0;
}

export function croreToLakhs(crore) {
  return Math.round(Number(crore) * LAKHS_PER_CRORE);
}

export function lakhsToCrore(lakhs) {
  return lakhs / LAKHS_PER_CRORE;
}

/** Human formatting: 250 -> "₹2.5 Cr", 75 -> "₹75 L" */
export function formatMoney(lakhs, { short = false } = {}) {
  if (lakhs === null || lakhs === undefined || Number.isNaN(lakhs)) return '—';
  const sign = lakhs < 0 ? '-' : '';
  const v = Math.abs(lakhs);
  if (v >= LAKHS_PER_CRORE) {
    const cr = v / LAKHS_PER_CRORE;
    const txt = Number.isInteger(cr) ? String(cr) : cr.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
    return `${sign}₹${txt}${short ? 'Cr' : ' Cr'}`;
  }
  return `${sign}₹${v}${short ? 'L' : ' L'}`;
}
