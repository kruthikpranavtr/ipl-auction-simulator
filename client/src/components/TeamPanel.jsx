import { ROLES, ROLE_LABELS, computeTeamStats, formatMoney } from '@ipl/shared';
import PlayerAvatar from './PlayerAvatar.jsx';
import RoleBadge from './RoleBadge.jsx';
import { inkOn } from '../lib/color.js';

/** Team dashboard: purse, role counts, strength, squad list. `players` maps id -> catalog player. */
export function TeamDashboard({ team, players, rules }) {
  const st = computeTeamStats(team, players, rules);
  const squad = team.squad.map((s) => ({ ...players[s.playerId], price: s.price, retained: s.retained, id: s.playerId })).sort((a, b) => b.price - a.price);
  const best = new Set(st.bestXI);
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <span className="grid h-12 w-12 place-items-center rounded-xl font-display text-lg font-bold" style={{ background: team.color, color: inkOn(team.color) }}>{team.shortName}</span>
        <div>
          <div className="font-display text-2xl uppercase">{team.name}</div>
          <div className="text-sm text-slate-400">Owner: {team.ownerName}{team.ownerType === 'ai' ? ` · AI ${team.aiDifficulty}` : ''}</div>
        </div>
      </div>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(112px,1fr))] gap-2">
        {[
          ['Purse left', formatMoney(team.purse)],
          ['Spent', formatMoney(st.spent)],
          ['Players', `${st.players} / ${rules.maxSquad}`],
          ['Overseas', `${st.overseas} / ${rules.maxOverseas}`],
          ['Avg rating', st.avgRating || '—'],
          ['Strength', st.strength],
          ['Balance', `${st.balance}%`],
          ['Squad status', st.requirementsMet ? 'Complete ✓' : st.squadComplete ? 'Roles short' : `Need ${Math.max(0, rules.minSquad - st.players)}`],
        ].map(([k, v]) => (
          <div key={k} className="rounded-xl bg-white/[0.03] p-3">
            <div className="text-[10px] uppercase tracking-wider text-slate-500">{k}</div>
            <div className="font-display text-lg">{v}</div>
          </div>
        ))}
      </div>
      <div className="grid grid-cols-4 gap-2">
        {ROLES.map((r) => (
          <div key={r} className={`rounded-xl border p-2 text-center ${st.counts[r] >= (rules.roleMin[r] || 0) ? 'border-emerald-500/30 bg-emerald-500/5' : 'border-red-500/30 bg-red-500/5'}`}>
            <div className="font-display text-xl">{st.counts[r]}<span className="text-sm text-slate-500">/{rules.roleMin[r]}</span></div>
            <div className="text-[10px] uppercase text-slate-400">{r === 'WK' ? 'Keeper' : ROLE_LABELS[r]}</div>
          </div>
        ))}
      </div>
      <div className="divide-y divide-white/5 rounded-xl border border-white/5">
        {squad.length === 0 && <p className="p-4 text-center text-sm text-slate-500">No players bought yet.</p>}
        {squad.map((p) => (
          <div key={p.id} className="flex items-center gap-3 p-2.5">
            <PlayerAvatar player={p} size={34} />
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-semibold">{p.name} {best.has(p.id) && <span className="ml-1 text-[10px] text-gold-300">XI</span>}</div>
              <div className="text-[11px] text-slate-500">{p.nationality} · rating {p.rating}{p.retained && ' · kept'}</div>
            </div>
            <RoleBadge role={p.role} short />
            <div className="w-20 text-right font-display text-gold-300">{formatMoney(p.price)}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Side-by-side comparison of all teams. */
export function TeamComparison({ teams, players, rules, onSelect, highlight }) {
  const rows = teams.map((t) => ({ team: t, st: computeTeamStats(t, players, rules) })).sort((a, b) => b.st.strength - a.st.strength);
  return (
    <div className="overflow-x-auto scrollbar-thin">
      <table className="w-full min-w-[640px] text-sm">
        <thead>
          <tr className="text-left text-[11px] uppercase tracking-wider text-slate-500">
            <th className="p-2">#</th><th className="p-2">Team</th><th className="p-2 text-right">Purse</th><th className="p-2 text-center">Squad</th>
            {ROLES.map((r) => <th key={r} className="p-2 text-center">{r}</th>)}
            <th className="p-2 text-center">OS</th><th className="p-2 text-right">Avg</th><th className="p-2 text-right">Strength</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ team, st }, i) => (
            <tr key={team.id} onClick={() => onSelect?.(team.id)} className={`cursor-pointer border-t border-white/5 hover:bg-white/[0.03] ${highlight === team.id ? 'bg-gold-400/5' : ''}`}>
              <td className="p-2 font-display text-slate-500">{i + 1}</td>
              <td className="p-2"><span className="mr-2 inline-block h-2.5 w-2.5 rounded-full" style={{ background: team.color }} />{team.name}</td>
              <td className="p-2 text-right font-display text-gold-300">{formatMoney(team.purse)}</td>
              <td className="p-2 text-center">{st.players}</td>
              {ROLES.map((r) => <td key={r} className={`p-2 text-center ${st.counts[r] < (rules.roleMin[r] || 0) ? 'text-red-300' : ''}`}>{st.counts[r]}</td>)}
              <td className="p-2 text-center">{st.overseas}</td>
              <td className="p-2 text-right">{st.avgRating || '—'}</td>
              <td className="p-2 text-right font-display text-lg">{st.strength}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
