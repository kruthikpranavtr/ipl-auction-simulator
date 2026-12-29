import { useState } from 'react';
import { ROLE_LABELS, formatMoney } from '@ipl/shared';
import PlayerAvatar from '../components/PlayerAvatar.jsx';
import { AUCTION_POOL, DATA_DATE, SQUADS } from '../lib/browserServer.js';
import { DEFAULT_TEAMS } from '@ipl/shared';
import { chooseTeam, currentTeam } from '../lib/kits.js';
import { inkOn } from '../lib/color.js';

const COLUMNS = [['name', 'Player'], ['status', 'Status'], ['role', 'Role'], ['basePrice', 'Base'], ['lastPrice', 'Price']];

/** The ten real 2027 squads after the auction, and everybody who was sold in it. */
export default function Squads() {
  const [code, setCode] = useState(() => SQUADS[DEFAULT_TEAMS.findIndex((t) => t.shortName === currentTeam()?.shortName)]?.code || 'MI');
  const [sort, setSort] = useState({ by: 'lastPrice', dir: -1 });
  const team = SQUADS.find((s) => s.code === code);
  const rows = (team ? team.players : AUCTION_POOL.map((p) => ({ ...p, isNew: true })))
    .map((p) => ({ ...p, status: team ? (p.outReason ? 'Out' : p.replaces ? 'Replacement' : p.isNew ? 'New' : 'Kept') : p.previousTeam }))
    .sort((a, b) => sort.dir * (typeof a[sort.by] === 'number' ? a[sort.by] - b[sort.by] : a[sort.by].localeCompare(b[sort.by])) || b.lastPrice - a.lastPrice);
  const facts = team
    ? [['Spent', formatMoney(team.spent)], ['Left', formatMoney(team.remaining)], ['Players', team.players.length], ['Overseas', team.overseas]]
    : [['Spent', formatMoney(AUCTION_POOL.reduce((s, p) => s + p.lastPrice, 0))], ['Sold', AUCTION_POOL.length], ['Overseas', AUCTION_POOL.filter((p) => p.overseas).length]];
  const tab = (key, label, color) => (
    <button key={key} aria-pressed={code === key} onClick={() => { setCode(key); const i = SQUADS.findIndex((s) => s.code === key); if (i >= 0) chooseTeam(DEFAULT_TEAMS[i]); }} className={`flex min-h-11 shrink-0 items-center gap-2 rounded-full px-4 font-semibold ${code === key ? 'bg-slate-100 text-night-950' : 'bg-white/[0.06] hover:bg-white/10'}`}>
      {color && <span className="h-3 w-3 rounded-full" style={{ background: color }} />}{label}
    </button>
  );
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-2"><h1 className="font-display text-4xl font-semibold">IPL 2027 squads</h1><p className="text-slate-300">Data checked {new Date(DATA_DATE).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })}</p></div>
      <div className="flex gap-2 overflow-x-auto pb-2 scrollbar-thin">{tab('all', 'All 68 sold')}{SQUADS.map((s) => tab(s.code, s.code, s.color))}</div>
      <section className="overflow-hidden rounded-2xl bg-night-900">
        <header className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4 p-5" style={team && { background: team.color, color: inkOn(team.color) }}>
          <h2 className="font-display text-3xl font-semibold">{team ? team.name : 'Sold on 16 December 2026'}</h2>
          <dl className="flex flex-wrap gap-x-7 gap-y-2">{facts.map(([k, v]) => <div key={k}><dt className="text-sm">{k}</dt><dd className="font-display text-2xl font-semibold">{v}</dd></div>)}</dl>
        </header>
        <table className="w-full text-[13px] sm:text-base">
          <thead>
            <tr className="border-b border-white/15 text-left">
              {COLUMNS.map(([k, l]) => (
                <th key={k} aria-sort={sort.by === k ? (sort.dir > 0 ? 'ascending' : 'descending') : undefined} className={`px-2 sm:px-4 ${k.endsWith('rice') ? 'text-right' : ''} ${k === 'basePrice' ? 'hidden sm:table-cell' : ''}`}>
                  <button className="min-h-11 font-semibold" onClick={() => setSort((s) => ({ by: k, dir: s.by === k ? -s.dir : k.endsWith('rice') ? -1 : 1 }))}>{k === 'status' && !team ? 'Team' : l}{sort.by === k && (sort.dir > 0 ? ' ↑' : ' ↓')}</button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => (
              <tr key={p.id} className="border-b border-white/[0.07]">
                <td className="px-2 py-3 font-medium sm:px-4"><span className="flex items-center gap-3"><span className="hidden sm:block"><PlayerAvatar player={p} size={44} rounded="rounded-xl" /></span><span>{p.name}{p.overseas && <span className="ml-1.5 text-slate-400" title={p.nationality}>✈<span className="sr-only"> overseas</span></span>}{(p.outReason || p.replaces) && <span className="block text-[13px] font-normal text-slate-300">{p.outReason || `for ${p.replaces}`}</span>}</span></span></td>
                <td className="px-2 sm:px-4"><span className={team && p.isNew ? 'rounded-md bg-gold-300 px-2 py-0.5 text-[13px] font-semibold text-night-950' : 'text-slate-300'}>{p.status}</span></td>
                <td className="px-2 text-slate-300 sm:px-4">{ROLE_LABELS[p.role]}</td>
                <td className="hidden px-4 text-right text-slate-300 sm:table-cell">{p.isNew ? formatMoney(p.basePrice) : '—'}</td>
                <td className="whitespace-nowrap px-2 text-right font-display text-gold-300 sm:px-4 sm:text-lg">{p.lastPrice ? formatMoney(p.lastPrice) : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <p className="text-sm text-slate-400">Sold list and team purses: iplt20.com, read on 29 December 2026. Kept players and their prices, injuries and replacements: Wikipedia. For some teams the player prices do not add up exactly to the official purse.</p>
    </div>
  );
}
