import { ROLE_LABELS } from './constants.js';

/** 'spin', 'fast', 'medium' or '' from a style such as "Left-arm wrist-spin" or "Right-arm fast-medium". */
export function bowlingType(style = '') {
  if (/spin|orthodox|break|googly|chinaman/i.test(style)) return 'spin';
  if (/fast/i.test(style)) return 'fast';
  return /medium|seam|pace/i.test(style) ? 'medium' : '';
}
const BOWLER = { spin: 'Spinner', fast: 'Fast bowler', medium: 'Medium pacer' };
const ALSO = { spin: 'spin', fast: 'fast', medium: 'medium pace' };
/** The role with the kind of bowling: "Spinner", "Fast bowler", "All-rounder (spin)", "Batter". */
export function roleText({ role, bowlingStyle }) {
  const type = bowlingType(bowlingStyle);
  if (role === 'BOWL') return BOWLER[type] || ROLE_LABELS.BOWL;
  return role === 'AR' && type ? `${ROLE_LABELS.AR} (${ALSO[type]})` : ROLE_LABELS[role];
}
