export default function DemoNotice({ className = '' }) {
  return (
    <div className={`flex items-start gap-3 rounded-xl border border-gold-400/20 bg-gold-400/[0.06] p-3 text-xs text-gold-300/90 ${className}`}>
      <span className="text-base leading-none">ⓘ</span>
      <p>
        <strong className="font-semibold text-gold-300">Demo data.</strong> Names, roles, styles and 2027 squads and prices come from iplt20.com and Wikipedia. Ratings, and base prices of retained players, are simulator values, not official figures. No statistics are bundled — import verified data from the admin panel.
      </p>
    </div>
  );
}
