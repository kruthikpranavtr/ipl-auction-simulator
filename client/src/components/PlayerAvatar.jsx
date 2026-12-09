import { useState } from 'react';

const ROLE_GRAD = {
  BAT: 'from-sky-500 to-blue-700',
  BOWL: 'from-emerald-500 to-teal-700',
  AR: 'from-amber-400 to-orange-600',
  WK: 'from-fuchsia-500 to-purple-700',
};

/** Shows a licensed photo when an admin has provided one; otherwise a generated initials badge. */
export default function PlayerAvatar({ player, size = 56, className = '' }) {
  const [broken, setBroken] = useState(false);
  const initials = (player?.name || '?').split(' ').filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
  const style = { width: size, height: size, fontSize: size * 0.36 };
  if (player?.photoUrl && !broken) {
    return <img src={player.photoUrl} alt={player.name} title={player.photoCredit || undefined} onError={() => setBroken(true)} style={style} className={`rounded-2xl object-cover ${className}`} />;
  }
  return (
    <div style={style} className={`relative grid shrink-0 place-items-center overflow-hidden rounded-2xl bg-gradient-to-br font-display font-bold text-white shadow-inner ${ROLE_GRAD[player?.role] || 'from-slate-500 to-slate-700'} ${className}`} aria-hidden>
      <span className="absolute -right-3 -top-3 h-1/2 w-1/2 rounded-full bg-white/15" />
      {initials}
    </div>
  );
}
