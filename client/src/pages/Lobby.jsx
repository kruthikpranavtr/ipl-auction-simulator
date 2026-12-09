import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { formatMoney } from '@ipl/shared';
import { emitAck, getSocket } from '../lib/socket.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../components/Toast.jsx';
import Spinner from '../components/Spinner.jsx';

export default function Lobby() {
  const { code } = useParams();
  const { user } = useAuth();
  const nav = useNavigate();
  const toast = useToast();
  const [room, setRoom] = useState(null);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  const join = useCallback(async () => {
    const r = await emitAck('room:join', { code });
    if (!r.ok) return setError(r.message || 'Could not join room');
    setError('');
    setRoom(r.room);
    if (r.room.status !== 'lobby') nav(`/auction/${r.room.auctionId}`, { replace: true });
  }, [code, nav]);

  useEffect(() => {
    const s = getSocket();
    const onState = (st) => st.code === code.toUpperCase() && setRoom(st);
    const onStarted = ({ auctionId }) => nav(`/auction/${auctionId}`);
    s.on('connect', join);
    s.on('room:state', onState);
    s.on('room:started', onStarted);
    if (s.connected) join();
    return () => {
      s.off('connect', join);
      s.off('room:state', onState);
      s.off('room:started', onStarted);
    };
  }, [code, join, nav]);

  const act = async (event, payload) => {
    const r = await emitAck(event, { code, ...payload });
    if (!r.ok) toast(r.message || 'Action failed', 'error');
    return r;
  };

  if (error) return <div className="panel mx-auto max-w-md p-8 text-center"><p className="text-red-300">{error}</p><button className="btn-ghost mt-4" onClick={() => nav('/join')}>Try another code</button></div>;
  if (!room) return <div className="grid place-items-center py-24"><Spinner label="Joining lobby…" /></div>;

  const me = room.participants.find((p) => p.userId === user.id);
  const isHost = room.hostId === user.id;
  const myTeam = room.teams.find((t) => t.ownerId === user.id);
  const notReady = room.participants.filter((p) => p.teamId && !p.ready && p.userId !== room.hostId);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(room.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch { /* clipboard blocked */ }
  };

  const start = async () => {
    const r = await emitAck('room:start', { code });
    if (!r.ok && r.error === 'NOT_READY') {
      if (window.confirm(`${r.message}. Start anyway?`)) await act('room:start', { force: true });
    } else if (!r.ok) toast(r.message, 'error');
  };

  return (
    <div className="space-y-6">
      <div className="panel-hi flex flex-col items-center justify-between gap-6 p-6 md:flex-row">
        <div>
          <div className="text-xs uppercase tracking-[0.3em] text-slate-400">Friends lobby</div>
          <h1 className="font-display text-4xl uppercase">{room.name}</h1>
          <p className="text-sm text-slate-400">Purse {formatMoney(room.rules.budget)} · Squad {room.rules.minSquad}–{room.rules.maxSquad} · AI: {room.aiDifficulty}</p>
        </div>
        <div className="text-center">
          <div className="text-xs uppercase tracking-widest text-slate-400">Room code</div>
          <button onClick={copy} className="mt-1 rounded-2xl border border-gold-400/40 bg-night-950 px-6 py-3 font-display text-4xl tracking-[0.35em] text-gold-300 hover:bg-gold-400/10" title="Copy code">
            {room.code}
          </button>
          <div className="mt-1 h-4 text-xs text-emerald-400">{copied ? 'Copied!' : ''}</div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <section className="panel p-5">
          <h2 className="font-display text-xl uppercase">Pick your franchise</h2>
          <p className="text-sm text-slate-400">Unclaimed teams will be run by AI owners.</p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {room.teams.map((t) => {
              const mine = t.ownerId === user.id;
              const taken = t.ownerType === 'human' && !mine;
              return (
                <motion.div layout key={t.id} className={`rounded-xl border p-3 ${mine ? 'border-gold-400/60 bg-gold-400/5' : 'border-white/5 bg-white/[0.02]'}`}>
                  <div className="flex items-center gap-3">
                    <span className="grid h-11 w-11 place-items-center rounded-lg font-display font-bold" style={{ background: t.color }}>{t.shortName}</span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-semibold">{t.name}</div>
                      <div className="text-xs text-slate-400">{t.ownerType === 'human' ? `👤 ${t.ownerName}` : `🤖 AI · ${t.aiDifficulty}`}</div>
                    </div>
                    {mine ? (
                      <span className="chip border-gold-400/40 text-gold-300">Yours</span>
                    ) : (
                      <button disabled={taken} onClick={() => act('room:claimTeam', { teamId: t.id })} className="btn-ghost px-3 py-1.5 text-xs">{taken ? 'Taken' : 'Claim'}</button>
                    )}
                  </div>
                  {isHost && t.ownerType === 'ai' && (
                    <select aria-label={`AI difficulty for ${t.name}`} className="input mt-2 py-1.5 text-xs" value={t.aiDifficulty} onChange={(e) => act('room:updateTeam', { teamId: t.id, patch: { aiDifficulty: e.target.value } })}>
                      <option value="easy">AI easy</option>
                      <option value="medium">AI medium</option>
                      <option value="hard">AI hard</option>
                    </select>
                  )}
                </motion.div>
              );
            })}
          </div>
        </section>

        <aside className="space-y-4">
          <div className="panel p-5">
            <h2 className="font-display text-xl uppercase">Owners ({room.participants.length}/{room.maxParticipants})</h2>
            <ul className="mt-3 space-y-2">
              {room.participants.map((p) => {
                const team = room.teams.find((t) => t.id === p.teamId);
                return (
                  <li key={p.userId} className="flex items-center gap-2 rounded-lg bg-white/[0.02] px-3 py-2 text-sm">
                    <span className={`h-2 w-2 rounded-full ${p.connected ? 'bg-emerald-400' : 'bg-slate-600'}`} title={p.connected ? 'Online' : 'Offline'} />
                    <span className="flex-1 truncate">{p.name}{p.userId === room.hostId && <span className="ml-1 text-[10px] text-gold-300">HOST</span>}</span>
                    <span className="text-xs text-slate-400">{team ? team.shortName : 'no team'}</span>
                    <span className={`text-xs ${p.ready || p.userId === room.hostId ? 'text-emerald-400' : 'text-slate-500'}`}>{p.userId === room.hostId ? '★' : p.ready ? 'Ready' : '…'}</span>
                  </li>
                );
              })}
            </ul>
          </div>
          <div className="panel space-y-3 p-5">
            {!isHost && (
              <button disabled={!myTeam} onClick={() => act('room:ready', { ready: !me?.ready })} className={me?.ready ? 'btn-ghost w-full' : 'btn-primary w-full'}>
                {!myTeam ? 'Claim a team first' : me?.ready ? 'Not ready' : "I'm ready"}
              </button>
            )}
            {isHost ? (
              <>
                <button onClick={start} disabled={!myTeam} className="btn-primary w-full py-3">🔨 Start auction</button>
                <p className="text-xs text-slate-400">{!myTeam ? 'Claim your own team first.' : notReady.length ? `Waiting for: ${notReady.map((p) => p.name).join(', ')}` : 'Everyone is ready.'}</p>
              </>
            ) : (
              <>
                <p className="text-xs text-slate-400">The host will start the auction when everyone is ready.</p>
                <button onClick={async () => { const r = await act('room:leave'); if (r.ok) nav('/'); }} className="btn-ghost w-full text-xs">Leave lobby</button>
              </>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
