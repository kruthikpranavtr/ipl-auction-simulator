export default function RatingBar({ value, compact }) {
  const pct = Math.max(0, Math.min(100, value));
  const color = value >= 88 ? 'from-gold-300 to-gold-500' : value >= 78 ? 'from-emerald-300 to-emerald-500' : value >= 68 ? 'from-orange-400 to-orange-600' : 'from-slate-400 to-slate-600';
  return (
    <div className="flex items-center gap-2" title="Simulator rating (demo value)">
      <div className={`h-1.5 flex-1 overflow-hidden rounded-full bg-white/10 ${compact ? 'max-w-20' : ''}`}>
        <div className={`h-full rounded-full bg-gradient-to-r ${color}`} style={{ width: `${pct}%` }} />
      </div>
      <span className="w-7 text-right font-display text-sm font-semibold tabular-nums">{Math.round(value)}</span>
    </div>
  );
}
