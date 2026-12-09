import { ROLE_LABELS } from '@ipl/shared';

const CLS = {
  BAT: 'border-sky-400/30 bg-sky-400/10 text-sky-300',
  BOWL: 'border-emerald-400/30 bg-emerald-400/10 text-emerald-300',
  AR: 'border-amber-400/30 bg-amber-400/10 text-amber-300',
  WK: 'border-fuchsia-400/30 bg-fuchsia-400/10 text-fuchsia-300',
};

export default function RoleBadge({ role, short }) {
  return <span className={`chip ${CLS[role] || ''}`}>{short ? role : ROLE_LABELS[role]}</span>;
}

export function OverseasBadge() {
  return <span className="chip border-rose-400/30 bg-rose-400/10 text-rose-300" title="Overseas player">✈ Overseas</span>;
}
