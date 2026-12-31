import { ROLE_LABELS, roleText } from '@ipl/shared';

const CLS = {
  BAT: 'border-orange-400/30 bg-orange-400/10 text-orange-300',
  BOWL: 'border-emerald-400/30 bg-emerald-400/10 text-emerald-300',
  AR: 'border-blue-400/30 bg-blue-400/10 text-blue-300',
  WK: 'border-cyan-400/30 bg-cyan-400/10 text-cyan-300',
};

export default function RoleBadge({ role, player, short }) {
  return <span className={`chip ${CLS[role] || ''}`}>{short ? role : player ? roleText(player) : ROLE_LABELS[role]}</span>;
}

export function OverseasBadge() {
  return <span className="chip border-rose-400/30 bg-rose-400/10 text-rose-300" title="Overseas player">✈ Overseas</span>;
}
