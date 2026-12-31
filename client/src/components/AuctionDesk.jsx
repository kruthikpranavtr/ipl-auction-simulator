import { useState } from 'react';
import { formatMoney, roleText } from '@ipl/shared';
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
    <section className="panel flex min-w-0 flex-col p-4 lg:order-3 lg:min-h-0" aria-label="Host desk">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        {lot?.rtm ? (
          <p className="flex min-h-12 flex-1 items-center font-semibold">Wait for the right-to-match decision</p>
        ) : lot ? (
          <>
            <button className="btn-primary min-h-12 flex-1 whitespace-nowrap px-3 text-base xl:text-lg" disabled={paused} onClick={() => control('hammer')}>{lot.highestBidder ? `Sold for ${formatMoney(lot.currentBid)}` : 'Unsold'}</button>
            <button className="btn-ghost min-h-12 whitespace-nowrap px-3" disabled={paused} onClick={() => control('time')}>+10 sec</button>
          </>
        ) : (
          <button className="btn-primary min-h-12 flex-1 text-lg" disabled={paused} onClick={() => control('next')}>{next ? `Bring in ${next.name}` : state.unsold.length && !again ? 'Start the unsold round' : 'Finish the auction'}</button>
        )}
        <label className="flex min-h-12 cursor-pointer items-center gap-2 text-sm lg:w-full lg:min-h-9"><input type="checkbox" className="h-5 w-5 accent-[var(--color-gold-400)]" checked={auto} onChange={(e) => control('auto', { on: e.target.checked })} />Next player by itself</label>
      </div>

      {queue.length > 0 && (
        <>
          <div className="mt-3 flex items-center gap-2">
            <select className="input min-h-11 min-w-0 flex-1" aria-label="Set" value={shown?.name} onChange={(e) => { setOpen(e.target.value); setQuery(''); }}>
              {sets.map((s) => <option key={s.name} value={s.name}>{s.name} ({s.ids.length})</option>)}
            </select>
            {!q && shown !== sets[0] && <button className="btn-ghost min-h-11 whitespace-nowrap px-3 text-sm" onClick={() => control('set', { set: shown.name })}>Play this set next</button>}
          </div>
          <div className="mt-2 flex">
            <input className="input min-h-11 min-w-0 flex-1" placeholder="Search a player" aria-label="Search a player" value={query} onChange={(e) => setQuery(e.target.value)} />
          </div>
          <ul className="mt-2 max-h-96 space-y-1 overflow-y-auto scrollbar-thin lg:max-h-none lg:min-h-0 lg:flex-1">
            {list.map((p) => (
              <li key={p.id} className="flex items-center gap-3 rounded-xl p-2 hover:bg-white/5">
                <PlayerAvatar player={p} size={40} rounded="rounded-lg" />
                <span className="min-w-0 flex-1"><span className="block truncate font-medium">{p.name}</span><span className="block truncate text-sm text-slate-300">{roleText(p)}, {formatMoney(p.basePrice)}</span></span>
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
