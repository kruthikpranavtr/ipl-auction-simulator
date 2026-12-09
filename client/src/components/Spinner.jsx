export default function Spinner({ label }) {
  return (
    <div className="flex flex-col items-center gap-3 text-slate-400">
      <div className="h-9 w-9 animate-spin rounded-full border-2 border-white/10 border-t-gold-400" />
      {label && <span className="text-sm">{label}</span>}
    </div>
  );
}
