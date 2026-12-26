import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { formatMoney } from '@ipl/shared';
import { api, BROWSER_MODE } from '../lib/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import PlayerAvatar from '../components/PlayerAvatar.jsx';

const tiles = [
  { to: '/new?mode=solo', title: 'Solo Mode', text: 'You against up to nine AI franchises. Easy, medium or ruthless hard AI.', icon: '🎯' },
  { to: '/new?mode=friends', title: 'Friends Mode', text: 'Create a room, share the code, bid live against your mates.', icon: '👥' },
  { to: '/join', title: 'Join a Room', text: 'Got a 6-letter code? Jump straight into the lobby.', icon: '🔑' },
  { to: '/players', title: 'Player Database', text: 'Search and filter every player in the auction pool.', icon: '📋' },
  { to: '/history', title: 'Previous Results', text: 'Revisit finished auctions, rankings and squads.', icon: '🏆' },
  { to: '/how-to-play', title: 'How to Play', text: 'Purses, increments, squad rules and strategy tips.', icon: '📖' },
].filter((t) => !BROWSER_MODE || !['/new?mode=friends', '/join'].includes(t.to)); // friends need the server

export default function Home() {
  const { user } = useAuth();
  const [stars, setStars] = useState([]);
  useEffect(() => {
    api('/players', { query: { limit: 12, sort: '-rating' } }).then((d) => setStars(d.items)).catch(() => {});
  }, []);
  return (
    <div className="-mt-8 space-y-14">
      <section className="stadium-lights relative -mx-4 overflow-hidden px-4 pb-16 pt-16 sm:rounded-b-[2.5rem]">
        <div className="pitch-lines absolute inset-0 opacity-60" />
        <div className="absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-night-950 to-transparent" />
        <div className="relative mx-auto max-w-5xl text-center">
          <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} className="mx-auto mb-5 inline-flex items-center gap-2 rounded-full border border-gold-400/30 bg-night-950/60 px-4 py-1.5 text-xs font-semibold uppercase tracking-[0.25em] text-gold-300">
            <span className="h-2 w-2 animate-pulse rounded-full bg-red-500" /> Live auction floor
          </motion.div>
          <motion.h1 initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 }} className="font-display text-5xl font-bold uppercase leading-[0.95] sm:text-7xl md:text-8xl">
            Build your<br /><span className="text-gold-grad">dream XI</span>
          </motion.h1>
          <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.15 }} className="mx-auto mt-6 max-w-2xl text-base text-slate-300 sm:text-lg">
            Ten franchises. One purse each. Every bid against the clock. {BROWSER_MODE ? 'Run a T20 player auction against smart AI owners, right here in your browser.' : 'Run a T20 player auction against smart AI owners or your friends — in real time.'}
          </motion.p>
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.25 }} className="mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Link to="/new" className="btn-primary px-8 py-3.5 text-base">Start New Auction</Link>
            {!BROWSER_MODE && <Link to="/join" className="btn-ghost px-8 py-3.5 text-base">Join with Code</Link>}
          </motion.div>
          <div className="mx-auto mt-12 grid max-w-3xl grid-cols-3 gap-3 text-left">
            {[['10', 'Franchises'], [formatMoney(10000), 'Default purse'], ['3', 'AI difficulty levels']].map(([v, l]) => (
              <div key={l} className="rounded-2xl border border-white/10 bg-night-950/50 p-4 backdrop-blur">
                <div className="font-display text-2xl font-semibold text-gold-300 sm:text-3xl">{v}</div>
                <div className="text-xs uppercase tracking-wider text-slate-400">{l}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {stars.length > 0 && (
        <section className="-mx-4 overflow-hidden border-y border-white/5 bg-night-900/60 py-4">
          <div className="flex w-max animate-ticker gap-3">
            {[...stars, ...stars].map((p, i) => (
              <div key={`${p.id}-${i}`} className="flex items-center gap-3 rounded-xl border border-white/5 bg-night-950/70 px-3 py-2">
                <PlayerAvatar player={p} size={34} />
                <div>
                  <div className="text-sm font-semibold">{p.name}</div>
                  <div className="text-[11px] text-slate-400">{p.role} · Base {formatMoney(p.basePrice)}</div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <section>
        <div className="mb-6 flex items-end justify-between">
          <h2 className="font-display text-3xl uppercase">Choose your <span className="text-gold-grad">arena</span></h2>
          {user && <Link to="/profile" className="text-sm text-slate-400 hover:text-white">Signed in as {user.name} →</Link>}
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {tiles.map((t, i) => (
            <motion.div key={t.to} initial={{ opacity: 0, y: 16 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ delay: i * 0.05 }}>
              <Link to={t.to} className="panel group block h-full p-6 transition hover:-translate-y-1 hover:border-flame-500/40">
                <div className="mb-4 grid h-12 w-12 place-items-center rounded-xl bg-gradient-to-br from-flame-500/20 to-gold-400/10 text-2xl">{t.icon}</div>
                <h3 className="font-display text-xl uppercase tracking-wide group-hover:text-gold-300">{t.title}</h3>
                <p className="mt-1.5 text-sm text-slate-400">{t.text}</p>
              </Link>
            </motion.div>
          ))}
        </div>
      </section>
    </div>
  );
}
