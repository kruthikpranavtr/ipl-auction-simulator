import { useMemo, useState } from 'react';
import { FORMATS, RETENTION, ROLE_LABELS, formatMoney, priceRetentions } from '@ipl/shared';
import { squadOf } from '../lib/browserServer.js';
import { useToast } from './Toast.jsx';
import PlayerAvatar from './PlayerAvatar.jsx';
import TeamCrest from './TeamCrest.jsx';

const Kind = ({ player }) => <>{player.overseas ? 'Overseas' : player.capped ? 'Capped' : 'Uncapped'}</>;

/** Before a mega auction: every owner chooses who stays. */
export default function RetentionDesk({ meta, myTeamId, isHost, retain, start }) {
  const toast = useToast();
  const team = myTeamId ? meta.team : null;
  const squad = useMemo(() => (team ? squadOf(team).sort((a, b) => b.rating - a.rating) : []), [team?.shortName]); // eslint-disable-line react-hooks/exhaustive-deps
  const [picks, setPicks] = useState(() => (meta.kept || []).map((id) => squad.find((p) => p.id === id)).filter(Boolean));
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(Boolean(meta.kept));
  const { kept, cost } = priceRetentions(picks);
  const solo = meta.mode === 'solo';
  const { teams } = meta.retention;
  const waiting = teams.filter((t) => t.human && !t.done && t.id !== myTeamId);
  const { budget } = FORMATS.mega.rules;

  const toggle = (p) => {
    const next = picks.includes(p) ? picks.filter((x) => x !== p) : [...picks, p];
    const r = priceRetentions(next);
    if (!r.ok) { toast(r.error, 'error'); return; }
    setPicks(next);
    setSaved(false);
  };
  const confirm = async () => {
    const r = await retain(picks.map((p) => p.id));
    if (r.ok) setSaved(true); else toast(r.message, 'error');
    return r.ok;
  };
  const go = async () => {
    setBusy(true);
    if (!team || saved || await confirm()) await start();
    setBusy(false);
  };
  const others = teams.filter((t) => t.human);

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 pb-40 lg:pb-8">
      <h1 className="font-display text-4xl font-semibold">{team ? 'Who stays?' : 'Retentions'}</h1>
      <p className="mt-1 max-w-3xl text-slate-300">
        {team ? `Keep up to ${RETENTION.max} players: at most ${RETENTION.maxCapped} capped and ${RETENTION.maxUncapped} uncapped. All the others go into the auction. Every free place is an RTM card: with it you can match the final price for one of your own players. ` : 'The owners now choose who they keep. '}
        Capped players cost {RETENTION.slabs.map((s) => s / 100).join(', ')} crore in the order you pick them, an uncapped player costs {RETENTION.uncappedPrice / 100} crore.
      </p>

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        {team && (
          <ul className="grid h-fit gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {squad.map((p) => {
              const place = picks.indexOf(p);
              return (
                <li key={p.id}>
                  <button type="button" aria-pressed={place >= 0} onClick={() => toggle(p)} className={`flex w-full items-center gap-3 rounded-2xl p-3 text-left ${place >= 0 ? 'bg-white/15 ring-2 ring-white' : 'bg-white/[0.05] hover:bg-white/10'}`}>
                    <PlayerAvatar player={p} size={52} rounded="rounded-xl" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold">{p.name}</span>
                      <span className="block text-sm text-slate-300">{ROLE_LABELS[p.role]}, <Kind player={p} /></span>
                    </span>
                    {place >= 0 ? <span className="whitespace-nowrap font-display text-lg text-gold-300">{formatMoney(kept[place].price)}</span> : <span className="font-display text-lg text-slate-300" title="Simulator rating">{p.rating}</span>}
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        <aside className={`space-y-4 ${team ? '' : 'lg:col-span-2 lg:max-w-xl'}`}>
          {team && (
            <div className="panel fixed inset-x-0 bottom-0 z-30 rounded-b-none p-4 lg:static lg:rounded-2xl lg:p-5">
              <div className="flex items-center gap-3">
                <TeamCrest team={team} size={44} className="hidden lg:block" />
                <div className="min-w-0 flex-1">
                  <div className="font-display text-2xl font-semibold">{formatMoney(budget - cost)} left</div>
                  <div className="text-sm text-slate-300">{picks.length} kept for {formatMoney(cost)}, {RETENTION.max - picks.length} RTM card{RETENTION.max - picks.length === 1 ? '' : 's'}</div>
                </div>
                <div className="lg:hidden">{solo ? <button className="btn-primary min-h-12" disabled={busy} onClick={go}>Start auction</button> : <button className="btn-primary min-h-12" disabled={saved} onClick={confirm}>{saved ? 'Confirmed' : 'Confirm'}</button>}</div>
              </div>
              <div className="hidden lg:block">
                <ol className="mt-4 space-y-2">
                  {kept.map(({ player, price }) => <li key={player.id} className="flex justify-between gap-3"><span className="truncate">{player.name}</span><span className="whitespace-nowrap text-gold-300">{formatMoney(price)}</span></li>)}
                </ol>
                {solo ? <button className="btn-primary mt-5 min-h-12 w-full text-lg" disabled={busy} onClick={go}>Start auction</button> : <button className="btn-primary mt-5 min-h-12 w-full text-lg" disabled={saved} onClick={confirm}>{saved ? 'Confirmed' : picks.length ? 'Confirm' : 'Keep nobody'}</button>}
                {saved && !solo && <p className="mt-2 text-sm text-slate-300">You can change it until the host starts.</p>}
              </div>
            </div>
          )}
          {!solo && (
            <div className="panel p-5">
              <h2 className="font-display text-2xl font-semibold">Owners</h2>
              <ul className="mt-3 space-y-3">
                {others.map((t) => (
                  <li key={t.id} className="flex items-center gap-3"><TeamCrest team={t} size={30} /><span className="min-w-0 flex-1 truncate">{t.ownerName}</span><span className={`text-sm ${t.done ? 'text-emerald-300' : 'text-slate-300'}`}>{t.done ? 'Confirmed' : 'Choosing'}</span></li>
                ))}
              </ul>
              {isHost ? (
                <>
                  <button className="btn-primary mt-5 min-h-12 w-full text-lg" disabled={busy} onClick={go}>Start auction</button>
                  {waiting.length > 0 && <p className="mt-2 text-sm text-slate-300">If you start now, the AI chooses for {waiting.map((t) => t.ownerName).join(', ')}.</p>}
                </>
              ) : <p className="mt-4 text-sm text-slate-300">The host starts the auction when everybody has confirmed.</p>}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}

/** Who every team kept, shown during the auction. */
export function KeptPlayers({ teams, players }) {
  return (
    <div className="grid gap-x-8 gap-y-6 sm:grid-cols-2">
      {teams.map((t) => {
        const kept = t.squad.filter((s) => s.retained || s.rtm);
        return (
          <section key={t.id}>
            <h4 className="flex items-center gap-2 font-semibold"><TeamCrest team={t} size={28} />{t.name}<span className="ml-auto font-display text-gold-300">{formatMoney(kept.reduce((sum, s) => sum + s.price, 0))}</span></h4>
            <ul className="mt-2 space-y-1.5">
              {kept.map((s) => <li key={s.playerId} className="flex items-center gap-2 text-sm"><PlayerAvatar player={players[s.playerId]} size={32} rounded="rounded-lg" /><span className="min-w-0 flex-1 truncate">{players[s.playerId]?.name}</span>{s.rtm && <span className="font-semibold text-gold-300">RTM</span>}<span>{formatMoney(s.price)}</span></li>)}
              {!kept.length && <li className="text-sm text-slate-300">Kept nobody</li>}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
