import { useEffect, useRef } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import TeamCrest from './TeamCrest.jsx';

const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Paper in the team's colours when you win a player. burst: changes for each win. */
export function Confetti({ burst, colours }) {
  const ref = useRef(null);
  useEffect(() => {
    if (!burst || still()) return undefined;
    const canvas = ref.current;
    const ctx = canvas.getContext('2d');
    const w = (canvas.width = canvas.offsetWidth);
    const h = (canvas.height = canvas.offsetHeight);
    const bits = Array.from({ length: 130 }, (_, i) => ({ x: i % 2 ? 0 : w, y: h * 0.75, vx: (i % 2 ? 1 : -1) * (3 + Math.random() * w / 95), vy: -8 - Math.random() * h / 55, r: Math.random() * 6, s: 6 + Math.random() * 7, c: colours[i % colours.length] }));
    const start = performance.now();
    let frame = requestAnimationFrame(function draw(now) {
      ctx.clearRect(0, 0, w, h);
      for (const b of bits) {
        b.x += b.vx; b.y += b.vy; b.vy += 0.35; b.vx *= 0.985; b.r += 0.12;
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.rotate(b.r);
        ctx.fillStyle = b.c;
        ctx.fillRect(-b.s / 2, -b.s / 4, b.s, (b.s / 2) * Math.abs(Math.cos(b.r * 2)));
        ctx.restore();
      }
      if (now - start < 2600) frame = requestAnimationFrame(draw);
      else ctx.clearRect(0, 0, w, h);
    });
    return () => { cancelAnimationFrame(frame); ctx.clearRect(0, 0, w, h); };
    // colours belong to the burst
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [burst]);
  return <canvas ref={ref} className="pointer-events-none fixed inset-0 z-40 h-full w-full" aria-hidden />;
}

/** The team walks in when the auction starts. */
export function TeamIntro({ team }) {
  return (
    <AnimatePresence>
      {team && (
        <motion.div className="pointer-events-none fixed inset-0 z-50 grid place-items-center overflow-hidden" style={{ background: 'linear-gradient(160deg, var(--sky-top), var(--sky-low))', color: 'var(--hero-ink)' }} initial={{ opacity: 1 }} exit={{ y: '-100%' }} transition={{ duration: 0.45, ease: 'easeIn' }}>
          <div className="px-6 text-center">
            <motion.div initial={{ scale: 0.4, rotate: -12, opacity: 0 }} animate={{ scale: 1, rotate: 0, opacity: 1 }} transition={{ type: 'spring', stiffness: 170, damping: 14 }}><TeamCrest team={team} size={200} className="drop-shadow-2xl" /></motion.div>
            <motion.div initial={{ y: 30, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.25 }} className="mt-5 font-display text-4xl font-bold uppercase sm:text-6xl">{team.name}</motion.div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
