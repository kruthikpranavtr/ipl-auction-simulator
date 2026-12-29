import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { formatMoney } from '@ipl/shared';
import { emitAck, getSocket } from '../lib/socket.js';
import { BROWSER_MODE } from '../lib/mode.js';
import { chooseTeam } from '../lib/kits.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../components/Toast.jsx';
import TeamCrest from '../components/TeamCrest.jsx';
import { Confirm } from '../components/Modal.jsx';
import Spinner from '../components/Spinner.jsx';

const inviteLink = ({ code, print }) => (BROWSER_MODE ? `${window.location.origin}${window.location.pathname}#/room/${code}?h=${print}` : `${window.location.origin}/room/${code}`);

export default function Lobby() {
  const { code } = useParams();
  const host = useSearchParams()[0].get('h');
  const { user } = useAuth();
  const nav = useNavigate();
  const toast = useToast();
  const [room, setRoom] = useState(null);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [offline, setOffline] = useState(false);
  const [ask, setAsk] = useState(null);

  const join = useCallback(async () => {
    const r = await emitAck('room:join', { code, ...(BROWSER_MODE && { host }) });
    if (!r.ok) return setError(r.message || 'Could not join the room');
    setError('');
    setOffline(false);
    setRoom(r.room);
    if (r.room.status !== 'lobby') nav(`/auction/${r.room.auctionId}`, { replace: true });
  }, [code, host, nav]);

  useEffect(() => {
    const s = getSocket();
    const onState = (st) => st.code === code.toUpperCase() && setRoom(st);
    const onStarted = ({ auctionId }) => nav(`/auction/${auctionId}`);
    const onLost = () => setOffline(true);
    s.on('connect', join);
    s.on('disconnect', onLost);
    s.on('room:state', onState);
    s.on('room:started', onStarted);
    if (s.connected) join();
    return () => {
      s.off('connect', join);
      s.off('disconnect', onLost);
      s.off('room:state', onState);
      s.off('room:started', onStarted);
    };
  }, [code, join, nav]);

  const act = async (event, payload) => {
    const r = await emitAck(event, { code, ...payload });
    if (!r.ok) toast(r.message || 'Action failed', 'error');
    return r;
  };

  if (error && !room) {
    return (
      <div className="panel mx-auto max-w-md p-8 text-center">
        <p className="text-red-300">{error}</p>
        <div className="mt-5 flex justify-center gap-2">
          <button className="btn-primary min-h-11" onClick={() => { setError(''); join(); }}>Try again</button>
          <button className="btn-ghost min-h-11" onClick={() => nav('/join')}>Another code</button>
        </div>
      </div>
    );
  }
  if (!room) return <div className="grid place-items-center py-24"><Spinner label="Joining the room…" /></div>;

  const me = room.participants.find((p) => p.userId === user.id);
  const isHost = room.hostId === user.id;
  const myTeam = room.teams.find((t) => t.ownerId === user.id);
  const notReady = room.participants.filter((p) => p.teamId && !p.ready && p.userId !== room.hostId);
  const link = inviteLink(room);
  const text = `Join my IPL auction! Room code ${room.code}`;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch { toast('Could not copy. Share the room code instead.', 'error'); }
  };
  const claim = async (t) => {
    const r = await act('room:claimTeam', { teamId: t.id });
    if (r.ok) chooseTeam(t);
  };
  const start = async () => {
    const r = await emitAck('room:start', { code });
    if (r.ok) return;
    if (r.error === 'NOT_READY') setAsk({ title: 'Start now?', text: `${r.message}. They can still bid when the auction is running.`, yes: 'Start auction' });
    else toast(r.message, 'error');
  };

  return (
    <div className="space-y-6">
      {offline && <p role="status" className="rounded-xl bg-red-500/20 px-4 py-3 text-red-200">Connection to the host is lost. Trying again…</p>}
      <div className="panel-hi grid gap-6 p-6 md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
        <div className="min-w-0">
          <h1 className="font-display text-4xl font-semibold">{room.name}</h1>
          <p className="mt-1 text-slate-300">{room.teams.length} teams, {formatMoney(room.rules.budget)} purse limit, squads of {room.rules.minSquad} to {room.rules.maxSquad}. Teams nobody takes are run by the AI.</p>
          {BROWSER_MODE && <p className="mt-3 text-sm text-gold-300">{isHost ? 'Your browser runs this room. Keep this page open until the auction ends.' : 'The auction runs in the host’s browser, so the host must stay on the page.'}</p>}
        </div>
        <div className="min-w-0 md:text-center">
          <div className="text-sm text-slate-300">Room code</div>
          <div className="font-display text-5xl font-semibold tracking-[0.18em] text-gold-300">{room.code}</div>
          <div className="mt-3 flex flex-wrap gap-2 md:justify-center">
            <a className="btn-primary min-h-11" href={`https://wa.me/?text=${encodeURIComponent(`${text}\n${link}`)}`} target="_blank" rel="noreferrer">Invite on WhatsApp</a>
            <button onClick={copy} className="btn-ghost min-h-11">{copied ? 'Link copied' : 'Copy link'}</button>
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <section>
          <h2 className="font-display text-2xl font-semibold">Pick your team</h2>
          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
            {room.teams.map((t) => {
              const mine = t.ownerId === user.id;
              const taken = t.ownerType === 'human' && !mine;
              return (
                <div key={t.id} className={`flex flex-col rounded-2xl ${mine ? 'bg-white/15 ring-2 ring-white' : 'bg-white/[0.05]'}`}>
                  <button disabled={taken || mine || (isHost && room.hostOnly)} aria-pressed={mine} onClick={() => claim(t)} className={`flex flex-1 flex-col items-center gap-2 rounded-2xl p-4 text-center ${taken ? 'opacity-60' : mine ? '' : 'hover:bg-white/10'}`}>
                    <TeamCrest team={t} size={64} />
                    <span className="font-semibold leading-tight">{t.name}</span>
                    <span className={`text-sm ${t.ownerType === 'human' ? 'text-gold-300' : 'text-slate-300'}`}>{mine ? 'Your team' : taken ? t.ownerName : 'Free'}</span>
                  </button>
                  {isHost && t.ownerType === 'ai' && (
                    <select aria-label={`AI level for ${t.name}`} className="input mx-3 mb-3 w-auto py-1.5 text-sm" value={t.aiDifficulty} onChange={(e) => act('room:updateTeam', { teamId: t.id, patch: { aiDifficulty: e.target.value } })}>
                      <option value="easy">Easy AI</option>
                      <option value="medium">Medium AI</option>
                      <option value="hard">Hard AI</option>
                    </select>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        <aside className="space-y-4">
          <div className="panel p-5">
            <h2 className="font-display text-2xl font-semibold">In the room ({room.participants.length} of {room.maxParticipants})</h2>
            <ul className="mt-3 space-y-3">
              {room.participants.map((p) => {
                const team = room.teams.find((t) => t.id === p.teamId);
                const state = !p.connected ? 'Offline' : p.userId === room.hostId ? 'Host' : p.ready ? 'Ready' : team ? 'Not ready' : 'Picking';
                return (
                  <li key={p.userId} className="flex items-center gap-3">
                    <span className="grid h-9 w-9 shrink-0 place-items-center">{team ? <TeamCrest team={team} size={32} /> : <span className="h-8 w-8 rounded-full bg-white/10" />}</span>
                    <span className="min-w-0 flex-1 truncate">{p.name}</span>
                    <span className={`text-sm ${state === 'Ready' || state === 'Host' ? 'text-emerald-300' : 'text-slate-300'}`}>{state}</span>
                  </li>
                );
              })}
            </ul>
          </div>
          <div className="panel space-y-3 p-5">
            {isHost ? (
              <>
                {BROWSER_MODE && (
                  <fieldset>
                    <legend className="mb-2 font-semibold">Your role</legend>
                    <div className="space-y-2">
                      {[[false, 'I also play', 'You own a team. Players come in by themselves.'], [true, `I only host (${room.teams.length}+1)`, `Up to ${room.teams.length} friends own the teams. You choose each set and player, and bring down the hammer.`]].map(([k, t, d]) => (
                        <button key={t} type="button" aria-pressed={Boolean(room.hostOnly) === k} onClick={() => act('room:settings', { hostOnly: k })} className={`block w-full rounded-xl px-4 py-3 text-left ${Boolean(room.hostOnly) === k ? 'bg-slate-100 text-night-950' : 'bg-white/[0.06] hover:bg-white/10'}`}>
                          <span className="block font-semibold">{t}</span>
                          <span className={`block text-sm ${Boolean(room.hostOnly) === k ? 'text-night-800' : 'text-slate-300'}`}>{d}</span>
                        </button>
                      ))}
                    </div>
                  </fieldset>
                )}
                <button onClick={start} disabled={!myTeam && !room.hostOnly} className="btn-primary min-h-12 w-full text-lg">{room.format === 'mega' ? 'Go to retentions' : 'Start auction'}</button>
                <p className="text-sm text-slate-300">{room.hostOnly && !room.teams.some((t) => t.ownerId) ? 'Wait until your friends pick their teams.' : !myTeam && !room.hostOnly ? 'Pick your own team first.' : room.participants.length === 1 ? 'Send the invite first, or start alone against the AI.' : notReady.length ? `Waiting for ${notReady.map((p) => p.name).join(', ')}` : 'Everyone with a team is ready.'}</p>
              </>
            ) : (
              <>
                <button disabled={!myTeam} onClick={() => act('room:ready', { ready: !me?.ready })} className={`min-h-12 w-full text-lg ${me?.ready ? 'btn-ghost' : 'btn-primary'}`}>{!myTeam ? 'Pick a team first' : me?.ready ? 'I am not ready' : 'I am ready'}</button>
                <p className="text-sm text-slate-300">The host starts the auction.</p>
                <button onClick={async () => { const r = await act('room:leave'); if (r.ok) nav('/'); }} className="btn-ghost min-h-11 w-full">Leave room</button>
              </>
            )}
          </div>
        </aside>
      </div>
      <Confirm ask={ask} onClose={() => setAsk(null)} onYes={() => act('room:start', { force: true })} no="Wait" />
    </div>
  );
}
