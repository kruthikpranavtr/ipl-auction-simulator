import { useEffect, useRef, useState } from 'react';
import { KITS, applyKit, currentKit } from '../lib/kits.js';

const Swatch = ({ colors }) => <span className="flex overflow-hidden rounded-full ring-1 ring-white/50" aria-hidden>{colors.map((c) => <span key={c} className="h-4 w-2.5" style={{ background: c }} />)}</span>;

export default function ColourPicker() {
  const [kit, setKit] = useState(currentKit());
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (e.key === 'Escape' || (e.type === 'pointerdown' && !box.current?.contains(e.target))) setOpen(false); };
    window.addEventListener('pointerdown', close);
    window.addEventListener('keydown', close);
    return () => { window.removeEventListener('pointerdown', close); window.removeEventListener('keydown', close); };
  }, [open]);
  return (
    <div className="relative" ref={box}>
      <button className="btn-ghost min-h-10 px-3 py-1.5" aria-expanded={open} onClick={() => setOpen(!open)}><Swatch colors={KITS.find((k) => k.id === kit).swatch} />Colours</button>
      {open && (
        <div className="absolute right-0 top-12 z-50 w-56 rounded-2xl bg-night-800 p-2 shadow-2xl ring-1 ring-white/20">
          {KITS.map((k) => (
            <button key={k.id} aria-pressed={kit === k.id} onClick={() => { applyKit(k.id); setKit(k.id); setOpen(false); }} className={`flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-left text-sm font-semibold ${kit === k.id ? 'bg-white/15' : 'hover:bg-white/10'}`}><Swatch colors={k.swatch} />{k.name}</button>
          ))}
        </div>
      )}
    </div>
  );
}
