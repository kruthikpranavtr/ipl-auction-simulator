export default function TimerRing({ remainingMs, totalMs, size = 120, paused }) {
  const r = (size - 12) / 2;
  const c = 2 * Math.PI * r;
  const frac = totalMs > 0 ? Math.max(0, Math.min(1, remainingMs / totalMs)) : 0;
  const secs = Math.ceil(Math.max(0, remainingMs) / 1000);
  const danger = secs <= 3;
  const warn = secs <= 6;
  const color = paused ? '#94a3b8' : danger ? '#ef4444' : warn ? '#ff9f43' : 'var(--color-gold-400)';
  return (
    <div className={`relative ${danger && !paused && secs > 0 ? 'animate-pulse' : ''}`} style={{ width: size, height: size }} role="timer" aria-label={`${secs} seconds remaining`}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} stroke="rgba(255,255,255,0.08)" strokeWidth="8" fill="none" />
        <circle cx={size / 2} cy={size / 2} r={r} stroke={color} strokeWidth="8" fill="none" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - frac)} style={{ transition: 'stroke-dashoffset 0.1s linear, stroke 0.3s' }} />
      </svg>
      <div className="absolute inset-0 grid place-items-center">
        <div className="text-center">
          <div className="font-display font-bold tabular-nums leading-none" style={{ color, fontSize: size * 0.32 }}>{paused ? '⏸' : secs}</div>
          <div className="mt-0.5 text-[10px] uppercase tracking-widest text-slate-500">{paused ? 'paused' : 'sec'}</div>
        </div>
      </div>
    </div>
  );
}
