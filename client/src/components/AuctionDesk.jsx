import { useState } from 'react';
import { ROLE_LABELS, formatMoney } from '@ipl/shared';
import PlayerAvatar from './PlayerAvatar.jsx';

/** The auctioneer's desk, for a host without a team (10+1): sets, next player, hammer. */
export default function AuctionDesk({ state, catalog, control }) {
  const [open, setOpen] = useState(null);
  const [query, setQuery] = useState('');
  const { lot, queue } = state;
  const paused = state.status === 'paused';
  const again = state.phase === 'reauction';
  const sets = [];
  for (const id of queue) {
    const name = catalog[id]?.set;
    const found = sets.find((s) => s.name === name);
    if (found) found.ids.push(id); else sets.push({ name, ids: [id] });
  }
  const shown = sets.find((s) => s.name === open) || sets[0];
  const q = query.trim().toLowerCase();
  const list = (q ? queue.filter((id) => catalog[id].name.toLowerCase().includes(q)) : shown?.ids || []).map((id) => catalog[id]);
  const next = catalog[queue[0]];
  const auto = !state.rules.hostPicks;

  return (
    <section className="panel p-4 sm:p-5" aria-label="Host desk">
      <div className="flex flex-wrap items-center gap-3">
        {lot?.rtm ? (
          <p className="flex min-h-12 flex-1 items-center font-semibold">Wait for the right-to-match decision</p>
        ) : lot ? (
          <>
            <button className="btn-primary min-h-12 flex-1 text-lg" disabled={paused} onClick={() => control('hammer')}>{lot.highestBidder ? `Sold for ${formatMoney(lot.currentBid)}` : 'Unsold'}</button>
            <button className="btn-ghost min-h-12" disabled={paused} onClick={() => control('time')}>+10 seconds</button>
          </>
        ) : (
          <button className="btn-primary min-h-12 flex-1 text-lg" disabled={paused} onClick={() => control('next')}>{next ? `Bring in ${next.name}` : state.unsold.length && !again ? 'Start the unsold round' : 'Finish the auction'}</button>
        )}
        <label className="flex min-h-12 cursor-pointer items-center gap-2 text-sm"><input type="checkbox" className="h-5 w-5 accent-[var(--color-gold-400)]" checked={auto} onChange={(e) => control('auto', { on: e.target.checked })} />Next player by itself</label>
      </div>
      <p className="mt-3 text-sm text-slate-300">{lot ? `Bidding also closes when the clock runs out. ${next ? `Next: ${next.name}.` : 'This is the last player.'}` : 'Or choose another set or player below.'}</p>

      {queue.length > 0 && (
        <>
          <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Sets">
            {sets.map((s) => (
              <button key={s.name} aria-pressed={!q && s === shown} onClick={() => { setOpen(s.name); setQuery(''); }} className={`min-h-10 rounded-xl px-3 text-sm font-semibold ${!q && s === shown ? 'bg-slate-100 text-night-950' : 'bg-white/[0.06] hover:bg-white/10'}`}>{s.name} <span className="font-normal">({s.ids.length})</span></button>
            ))}
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <input className="input min-h-11 min-w-0 flex-1" placeholder="Search a player" aria-label="Search a player" value={query} onChange={(e) => setQuery(e.target.value)} />
            {!q && shown !== sets[0] && <button className="btn-ghost min-h-11" onClick={() => control('set', { set: shown.name })}>Play this set next</button>}
          </div>
          <ul className="mt-3 max-h-96 space-y-1 overflow-y-auto scrollbar-thin">
            {list.map((p) => (
              <li key={p.id} className="flex items-center gap-3 rounded-xl p-2 hover:bg-white/5">
                <PlayerAvatar player={p} size={40} rounded="rounded-lg" />
                <span className="min-w-0 flex-1"><span className="block truncate font-medium">{p.name}</span><span className="block text-sm text-slate-300">{ROLE_LABELS[p.role]}, base {formatMoney(p.basePrice)}</span></span>
                {p === next && lot ? <span className="px-3 text-sm text-gold-300">Next</span> : <button className="btn-ghost min-h-10 px-3 text-sm" disabled={paused && !lot} onClick={() => control(lot ? 'nominate' : 'next', { playerId: p.id })}>{lot ? 'Make next' : 'Bring in'}</button>}
              </li>
            ))}
            {!list.length && <li className="p-3 text-sm text-slate-300">No waiting player with this name.</li>}
          </ul>
        </>
      )}
    </section>
  );
}
