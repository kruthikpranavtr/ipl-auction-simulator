import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ROLES, ROLE_LABELS, formatMoney } from '@ipl/shared';
import { api } from '../lib/api.js';
import Spinner from '../components/Spinner.jsx';
import Modal from '../components/Modal.jsx';
import { TeamComparison, TeamDashboard } from '../components/TeamPanel.jsx';
import PlayerAvatar from '../components/PlayerAvatar.jsx';
import { useTeamColours } from '../lib/useTeamColours.js';
import TeamCrest from '../components/TeamCrest.jsx';
import PlayingTwelve from '../components/PlayingTwelve.jsx';

const ROLE_COLOR = { BAT: 'bg-orange-400', BOWL: 'bg-emerald-400', AR: 'bg-blue-400', WK: 'bg-cyan-400' };

export default function Results() {
  const { id } = useParams();
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const [team, setTeam] = useState(null);
  useEffect(() => {
    api(`/auctions/${id}/results`).then(setData).catch((e) => setErr(e.message));
  }, [id]);
  useTeamColours(data?.teams.find((t) => t.teamId === data.myTeamId || (!data.myTeamId && t.ownerType === 'human')));
  if (err) return <p className="text-red-300">{err}</p>;
  if (!data) return <div className="grid place-items-center py-24"><Spinner label="Crunching the numbers…" /></div>;

  const { results, teams, catalog } = data;
  const teamsById = Object.fromEntries(teams.map((t) => [t.teamId, { ...t, id: t.teamId, squad: t.squad }]));
  const podium = results.rankings.slice(0, 3);
  const maxStrength = Math.max(...results.rankings.map((r) => r.strength), 1);
  const maxSpent = Math.max(...results.rankings.map((r) => r.spent + r.purse), 1);
  const totalDist = Object.values(results.distribution).reduce((a, b) => a + b, 0) || 1;
  const Hi = ({ label, value, sub }) => (
    <div className="panel p-4">
      <div className="text-[11px] uppercase tracking-wider text-slate-500">{label}</div>
      <div className="mt-1 font-display text-2xl text-gold-300">{value}</div>
      {sub && <div className="truncate text-sm text-slate-300">{sub}</div>}
    </div>
  );
  const teamRules = data.rules;
  const mine = teamsById[data.myTeamId] || (data.auction.mode === 'friends' ? undefined : Object.values(teamsById).find((t) => t.ownerType === 'human'));

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="text-xs uppercase tracking-[0.3em] text-slate-400">{data.final ? 'Final results' : 'Live standings'}</div>
          <h1 className="font-display text-4xl uppercase">{data.auction.name}</h1>
        </div>
        <div className="flex gap-2">
          {!data.final && <Link to={`/auction/${id}`} className="btn-primary">Back to auction</Link>}
          <Link to="/" className="btn-ghost">New auction</Link>
        </div>
      </div>

      <section className="grid items-end gap-4 sm:grid-cols-3">
        {[podium[1], podium[0], podium[2]].filter(Boolean).map((r) => (
          <motion.button key={r.teamId} onClick={() => setTeam(r.teamId)} initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: r.rank * 0.12 }} className={`panel relative overflow-hidden p-5 text-center ${r.rank === 1 ? 'order-first border-gold-400/50 pb-10 pt-8 sm:order-none' : ''}`}>
            <div className="absolute inset-x-0 top-0 h-1" style={{ background: r.color }} />
            <TeamCrest team={r} size={72} />
            <div className="font-display text-4xl text-gold-grad">#{r.rank}</div>
            <div className="mt-1 font-display text-2xl uppercase">{r.name}</div>
            <div className="text-xs text-slate-400">{r.ownerName}</div>
            <div className="mt-3 font-display text-3xl">{r.strength}</div>
            <div className="text-[10px] uppercase tracking-wider text-slate-500">Team strength</div>
          </motion.button>
        ))}
      </section>

      {data.final && mine?.squad.length >= 12 && <PlayingTwelve team={mine} players={catalog} rank={results.rankings.find((r) => r.teamId === mine.teamId)?.rank} auctionName={data.auction.name} />}

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Hi label="Highest-priced player" value={results.highestPriced ? formatMoney(results.highestPriced.price) : '—'} sub={results.highestPriced && `${results.highestPriced.playerName} → ${results.highestPriced.teamName}`} />
        <Hi label="Lowest-priced player" value={results.lowestPriced ? formatMoney(results.lowestPriced.price) : '—'} sub={results.lowestPriced && `${results.lowestPriced.playerName} → ${results.lowestPriced.teamName}`} />
        <Hi label="Best balanced squad" value={results.bestBalanced?.name || '—'} sub={results.bestBalanced && `${results.bestBalanced.balance}% role requirements met`} />
        <Hi label="Total spent" value={formatMoney(results.totalSpent)} sub={`${results.playersSold} sold · ${results.playersUnsold} unsold`} />
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <div className="panel p-5">
          <h2 className="font-display text-xl uppercase">Team strength</h2>
          <div className="mt-4 space-y-2.5">
            {results.rankings.map((r) => (
              <button key={r.teamId} onClick={() => setTeam(r.teamId)} className="block w-full text-left">
                <div className="flex justify-between text-xs"><span>{r.rank}. {r.name}</span><span className="font-display">{r.strength}</span></div>
                <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-white/5">
                  <motion.div initial={{ width: 0 }} animate={{ width: `${(r.strength / maxStrength) * 100}%` }} transition={{ duration: 0.8 }} className="h-full rounded-full" style={{ background: `linear-gradient(90deg, ${r.color}, var(--color-gold-300))` }} />
                </div>
              </button>
            ))}
          </div>
        </div>
        <div className="panel p-5">
          <h2 className="font-display text-xl uppercase">Spending vs purse left</h2>
          <div className="mt-4 space-y-2.5">
            {results.rankings.map((r) => (
              <div key={r.teamId}>
                <div className="flex justify-between text-xs"><span>{r.shortName}</span><span><span className="text-flame-400">{formatMoney(r.spent)}</span> / <span className="text-slate-400">{formatMoney(r.purse)} left</span></span></div>
                <div className="mt-1 flex h-2.5 overflow-hidden rounded-full bg-white/5">
                  <div className="h-full bg-gradient-to-r from-flame-600 to-flame-400" style={{ width: `${(r.spent / maxSpent) * 100}%` }} />
                  <div className="h-full bg-white/15" style={{ width: `${(r.purse / maxSpent) * 100}%` }} />
                </div>
              </div>
            ))}
          </div>
          <h3 className="mt-6 font-display text-sm uppercase tracking-widest text-slate-400">Player distribution</h3>
          <div className="mt-2 flex h-4 overflow-hidden rounded-full">
            {ROLES.map((r) => <div key={r} className={ROLE_COLOR[r]} style={{ width: `${(results.distribution[r] / totalDist) * 100}%` }} title={`${ROLE_LABELS[r]}: ${results.distribution[r]}`} />)}
          </div>
          <div className="mt-2 flex flex-wrap gap-3 text-xs text-slate-400">
            {ROLES.map((r) => <span key={r}><span className={`mr-1 inline-block h-2 w-2 rounded-full ${ROLE_COLOR[r]}`} />{ROLE_LABELS[r]} {results.distribution[r]}</span>)}
          </div>
        </div>
      </section>

      <section className="panel p-5">
        <h2 className="mb-3 font-display text-xl uppercase">Squad comparison</h2>
        <TeamComparison teams={Object.values(teamsById)} players={catalog} rules={teamRules} onSelect={setTeam} />
      </section>

      <section className="panel p-5">
        <h2 className="mb-3 font-display text-xl uppercase">Top buys</h2>
        <div className="grid gap-2 sm:grid-cols-2">
          {results.topBuys.map((b, i) => (
            <div key={b.playerId} className="flex min-w-0 items-center justify-between gap-3 rounded-lg bg-white/[0.02] px-3 py-2 text-sm">
              <span className="flex min-w-0 items-center gap-2"><span className="font-display text-slate-500">{i + 1}</span><PlayerAvatar player={catalog?.[b.playerId] || { name: b.playerName }} size={32} rounded="rounded-lg" /><span className="truncate">{b.playerName} <span className="text-slate-500">→ {b.teamName}</span></span></span>
              <span className="shrink-0 whitespace-nowrap font-display text-gold-300">{formatMoney(b.price)}</span>
            </div>
          ))}
        </div>
      </section>

      <Modal open={Boolean(team)} onClose={() => setTeam(null)} title="Team dashboard">
        {team && <TeamDashboard team={teamsById[team]} players={catalog} rules={teamRules} />}
      </Modal>
    </div>
  );
}
