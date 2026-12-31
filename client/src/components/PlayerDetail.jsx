import { formatMoney, roleText } from '@ipl/shared';
import PlayerAvatar from './PlayerAvatar.jsx';
import RoleBadge, { OverseasBadge } from './RoleBadge.jsx';
import RatingBar from './RatingBar.jsx';

const STAT_LABELS = { matches: 'Matches', runs: 'Runs', battingAverage: 'Bat Avg', strikeRate: 'Strike Rate', wickets: 'Wickets', economy: 'Economy', bowlingAverage: 'Bowl Avg' };

export default function PlayerDetail({ player }) {
  if (!player) return null;
  const stats = Object.entries(STAT_LABELS).filter(([k]) => player.stats?.[k] !== undefined && player.stats?.[k] !== null);
  return (
    <div className="space-y-5">
      <div className="flex items-center gap-4">
        <PlayerAvatar player={player} size={112} />
        <div className="min-w-0">
          <h4 className="font-display text-3xl font-semibold uppercase leading-tight">{player.name}</h4>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <RoleBadge role={player.role} player={player} />
            {player.overseas && <OverseasBadge />}
            {!player.available && <span className="chip border-red-400/30 bg-red-400/10 text-red-300">Unavailable</span>}
          </div>
        </div>
      </div>
      <dl className="grid grid-cols-2 gap-3 text-sm">
        {[
          ['Nationality', player.nationality],
          ['Role', roleText(player) || player.role],
          ['Base price', formatMoney(player.basePrice)],
          ['Batting', player.battingStyle || '—'],
          ['Bowling', player.bowlingStyle || '—'],
          [`IPL team${player.season ? ` (${player.season})` : ''}`, player.previousTeam || '—'],
          [`Real price${player.season ? ` (${player.season})` : ''}`, player.lastPrice ? formatMoney(player.lastPrice) : '—'],
          ['Data', player.isDemo ? 'Demo ratings/prices' : 'Verified'],
        ].map(([k, v]) => (
          <div key={k} className="rounded-xl border border-white/5 bg-white/[0.02] p-3">
            <dt className="text-[11px] uppercase tracking-wider text-slate-500">{k}</dt>
            <dd className="mt-0.5 font-medium">{v}</dd>
          </div>
        ))}
      </dl>
      <div>
        <div className="label">Simulator rating{player.isDemo ? ' (not official)' : ''}</div>
        <RatingBar value={player.rating} />
      </div>
      <div>
        <div className="label">IPL statistics</div>
        {stats.length ? (
          <>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
              {stats.map(([k, label]) => (
                <div key={k} className="rounded-xl bg-white/[0.03] p-2 text-center">
                  <div className="font-display text-xl">{player.stats[k]}</div>
                  <div className="text-[10px] uppercase text-slate-500">{label}</div>
                </div>
              ))}
            </div>
            {player.stats.source && <p className="mt-2 text-xs text-slate-500">Source: {player.stats.source}</p>}
          </>
        ) : (
          <p className="rounded-xl border border-dashed border-white/10 p-3 text-sm text-slate-400">No verified statistics have been imported for this player. Admins can add them via a CSV/JSON import from a licensed source.</p>
        )}
      </div>
      {player.photoUrl && player.photoCredit && (
        <p className="text-xs text-slate-500">
          Photo: {player.photoCredit}
          {/^https:\/\//.test(player.photoSourceUrl || '') && <> (<a className="underline hover:text-gold-300" href={player.photoSourceUrl} target="_blank" rel="noopener noreferrer">licence &amp; source</a>)</>}
        </p>
      )}
      {player.dataSource && (
        <p className="text-xs text-slate-500">
          {player.dataSource.replace(/https?:\/\/\S+/, '').trim()}{' '}
          {/https:\/\/\S+/.test(player.dataSource) && <a className="underline hover:text-gold-300" href={player.dataSource.match(/https:\/\/\S+/)[0]} target="_blank" rel="noopener noreferrer">source</a>}
        </p>
      )}
    </div>
  );
}
