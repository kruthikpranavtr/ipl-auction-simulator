import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ERR_MESSAGES, ROLE_LABELS, formatMoney, validateBid, rtmCards, rtmProblem, roleText } from '@ipl/shared';
import { useAuction, useTicker } from '../hooks/useAuction.js';
import { useToast } from '../components/Toast.jsx';
import PlayerAvatar from '../components/PlayerAvatar.jsx';
import RoleBadge, { OverseasBadge } from '../components/RoleBadge.jsx';
import RatingBar from '../components/RatingBar.jsx';
import TimerRing from '../components/TimerRing.jsx';
import Modal, { Confirm } from '../components/Modal.jsx';
import Spinner from '../components/Spinner.jsx';
import { useTeamColours } from '../lib/useTeamColours.js';
import TeamCrest from '../components/TeamCrest.jsx';
import { hammer, tick as tickSound } from '../lib/sound.js';
import RtmPanel from '../components/RtmPanel.jsx';
import AuctionDesk from '../components/AuctionDesk.jsx';
import RetentionDesk, { KeptPlayers } from '../components/RetentionDesk.jsx';
import { Confetti, TeamIntro } from '../components/Celebration.jsx';
import { TeamComparison, TeamDashboard } from '../components/TeamPanel.jsx';

/** "Still needed: 2 batters, 1 wicketkeeper. This player fits." */
function squadNeeds(team, catalog, rules) {
  const have = { BAT: 0, BOWL: 0, AR: 0, WK: 0 };
  for (const s of team.squad) if (catalog[s.playerId]) have[catalog[s.playerId].role] += 1;
  const short = Object.keys(have).map((r) => [r, (rules.roleMin[r] || 0) - have[r]]).filter(([, n]) => n > 0).map(([r, n]) => `${n} ${ROLE_LABELS[r].toLowerCase()}${n > 1 ? 's' : ''}`);
  const places = rules.minSquad - team.squad.length;
  if (short.length) return `Still needed: ${short.join(', ')}`;
  return places > 0 ? `All roles covered. Buy ${places} more` : 'Squad complete. Only bid if he makes you stronger';
}

function TeamChip({ team, small }) {
  if (!team) return null;
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-lg font-display font-semibold uppercase ${small ? 'px-1.5 py-0.5 text-xs' : 'px-2.5 py-1 text-sm'}`} style={{ background: `${team.color}33`, color: '#fff', boxShadow: `inset 0 0 0 1px ${team.color}88` }}>
      <TeamCrest team={team} size={small ? 16 : 22} />
      {team.shortName}
    </span>
  );
}

function ResultOverlay({ result, teams, catalog }) {
  if (!result) return null;
  const p = catalog?.[result.playerId];
  const team = teams?.[result.teamId];
  const sold = result.type === 'sold';
  return (
    <motion.div className="pointer-events-none absolute inset-0 z-30 grid place-items-center bg-night-950/70 backdrop-blur-[2px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <motion.div initial={{ scale: 2.2, rotate: -14, opacity: 0 }} animate={{ scale: 1, rotate: -6, opacity: 1 }} transition={{ type: 'spring', stiffness: 260, damping: 16 }} className="text-center">
        <div className={`inline-block rounded-2xl border-[6px] px-10 py-3 font-display text-7xl font-bold uppercase tracking-widest sm:text-8xl ${sold ? 'border-emerald-400 text-emerald-400 shadow-[0_0_80px_rgba(16,157,185,0.4)]' : 'border-red-500 text-red-500 shadow-[0_0_80px_rgba(239,68,68,0.35)]'}`}>
          {sold ? 'Sold!' : 'Unsold'}
        </div>
        {result.rtm && <div className="mt-3 font-display text-2xl font-semibold text-gold-300">Right to match used</div>}
        <div className="mt-5 rotate-6 space-y-1">
          <div className="font-display text-3xl uppercase text-white">{p?.name}</div>
          {sold && (
            <div className="flex items-center justify-center gap-3 text-lg">
              <TeamChip team={team} />
              <span className="font-display text-3xl text-gold-300">{formatMoney(result.price)}</span>
            </div>
          )}
        </div>
      </motion.div>
    </motion.div>
  );
}

export default function Auction() {
  const { id } = useParams();
  const nav = useNavigate();
  const toast = useToast();
  const { meta, state, catalog, myTeamId, isHost, online, connected, error, event, bid, retain, rtm, control, serverNow } = useAuction(id);
  const tick = useTicker(100);
  const [overlay, setOverlay] = useState(null);
  const [tab, setTab] = useState('squad');
  const [teamModal, setTeamModal] = useState(null);
  const [compareOpen, setCompareOpen] = useState(false);
  const [sound, setSound] = useState(false);
  const [ask, setAsk] = useState(null);
  const [rtmLot, setRtmLot] = useState(null); // the lot on which my RTM card is already played
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState(null);
  const [keptOpen, setKeptOpen] = useState(false);
  const [won, setWon] = useState(null);
  const [intro, setIntro] = useState(null);
  const [nomQuery, setNomQuery] = useState('');
  const [isMobile, setIsMobile] = useState(() => window.matchMedia('(max-width: 640px)').matches);
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 640px)');
    const on = () => setIsMobile(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);

  // animations driven by server events
  useEffect(() => {
    if (!event) return;
    if (event.type === 'sold' || event.type === 'unsold') {
      setOverlay(event);
      if (event.type === 'sold' && event.teamId === myTeamId) setWon(event.key);
      if (sound) hammer(event.type === 'sold');
    }
    if (event.type === 'bid') {
      setFlash(event.key);
      if (sound) tickSound(event.teamId === myTeamId);
    }
    if (event.type === 'autopilot' && event.teamId === myTeamId) {
      toast(event.on ? 'You were away — AI autopilot is bidding for your team.' : 'Welcome back — autopilot off.', 'info');
    }
    if (event.type === 'completed') toast('Auction complete', 'success');
    // The sound switch must not replay the last event
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [event, myTeamId, toast]);

  // The "SOLD" stamp goes away by itself, and at once when the next player is up
  useEffect(() => {
    if (!overlay) return undefined;
    const t = setTimeout(() => setOverlay(null), 2600);
    return () => clearTimeout(t);
  }, [overlay]);
  const started = Boolean(state);
  useEffect(() => { if (started) window.scrollTo(0, 0); }, [started]); // the retention list can be long
  const lotNumber = state?.lot?.number;
  useEffect(() => { if (lotNumber) setOverlay(null); }, [lotNumber]);

  useTeamColours((myTeamId && state?.teams?.[myTeamId]) || meta?.team);

  // Your team walks in with the first player
  const opening = state?.status === 'running' && state.lotNumber === 1 && !state.sold.length && myTeamId;
  useEffect(() => {
    if (!opening) return undefined;
    setIntro(state.teams[myTeamId]);
    const t = setTimeout(() => setIntro(null), 1700);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opening]);

  const now = serverNow();
  void tick;
  const lot = state?.lot;
  const solo = isHost && meta?.mode === 'solo';
  const player = lot && catalog ? catalog[lot.playerId] : null;
  const teams = state?.teams;
  const myTeam = myTeamId && teams ? teams[myTeamId] : null;
  const leader = lot?.highestBidder ? teams[lot.highestBidder] : null;
  const remaining = lot ? (state.status === 'paused' ? state.pausedRemainingMs ?? 0 : lot.endsAt - now) : 0;
  const totalMs = lot ? Math.max(state.rules.bidTimerSec * 1000, remaining) : 1;

  // Client-side pre-check using the same shared engine logic the server uses (server stays authoritative).
  const engineView = useMemo(() => (state && catalog ? { ...state, players: catalog } : null), [state, catalog]);
  const nextBid = state?.minNextBid || 0;
  const check = (amount) => (engineView && myTeamId && lot ? validateBid(engineView, myTeamId, amount, now) : { ok: false });
  const primaryCheck = nextBid ? check(nextBid) : { ok: false };

  const placeBid = useCallback(
    async (amount) => {
      if (busy) return;
      setBusy(true);
      const r = await bid(amount);
      setBusy(false);
      if (!r.ok) toast(r.message || 'Bid rejected', 'error');
    },
    [bid, busy, toast],
  );

  // keyboard: B or Space = minimum bid
  useEffect(() => {
    const onKey = (e) => {
      if (e.repeat || ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName)) return;
      if (e.code === 'Space' && e.target.tagName === 'BUTTON') return; // Space presses the focused button
      if ((e.code === 'Space' || e.key === 'b') && nextBid && primaryCheck.ok) {
        e.preventDefault();
        placeBid(nextBid);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [nextBid, primaryCheck.ok, placeBid]);

  const rtmOn = Boolean(lot) && rtmLot === lot.number;
  const rtmWhy = engineView && myTeamId && lot ? rtmProblem(engineView, myTeamId) : '';
  const playRtm = async () => {
    if (rtmWhy && !rtmOn) { toast(rtmWhy, 'info'); return; }
    const r = await rtm({ plan: !rtmOn });
    if (!r.ok) { toast(r.message || 'Action failed', 'error'); return; }
    setRtmLot(r.planned ? lot.number : null);
  };
  const doControl = async (action, extra) => {
    const r = await control(action, extra);
    if (!r.ok) toast(r.message || 'Action failed', 'error');
  };

  if (error && !state) {
    return (
      <div className="mx-auto max-w-md px-4 py-24 text-center">
        <p className="text-red-300">{error}</p>
        <Link to="/history" className="btn-ghost mt-6">Back to my auctions</Link>
      </div>
    );
  }
  if (!meta) return <div className="grid min-h-[60vh] place-items-center"><Spinner label="Connecting to the auction floor…" /></div>;

  // ---------- pre-start ----------
  if (!state && meta.retention) return <RetentionDesk key={meta.id} meta={meta} myTeamId={myTeamId} isHost={isHost} retain={retain} start={() => doControl('start')} />;
  if (!state) {
    return (
      <div className="stadium-lights grid min-h-[calc(100vh-4rem)] place-items-center px-4">
        <div className="panel max-w-lg p-8 text-center">
          {meta.team && <TeamCrest team={meta.team} size={120} className="mb-4 block mx-auto" />}
          <div className="chip mx-auto border-gold-400/40 bg-gold-400/10 text-gold-300">{meta.mode === 'solo' ? 'Solo vs AI' : 'Friends'}</div>
          <h1 className="mt-3 font-display text-4xl uppercase">{meta.name}</h1>
          <p className="mt-2 text-slate-400">{isHost ? meta.team?.squad.length ? `You start with ${meta.team.squad.length} players already in your squad and ${formatMoney(meta.team.purse)} to spend. Fill the gaps before your rivals do.` : 'Your franchise is ready. Your rival owners are waiting with their paddles.' : 'Waiting for the host to start the auction…'}</p>
          {isHost ? (
            <button className="btn-primary mt-6 px-10 py-3.5 text-lg" onClick={() => doControl('start')}>Start auction</button>
          ) : (
            <div className="mt-6"><Spinner /></div>
          )}
        </div>
      </div>
    );
  }

  const completed = state.status === 'completed';
  const paused = state.status === 'paused';
  const desk = isHost && meta.hostOnly;
  const anyKept = Boolean(state.rules.rtm) || (meta.format === 'mega' && state.teamOrder.some((t) => teams[t].squad.some((x) => x.retained)));
  const cards = myTeam && engineView && state.rules.rtm ? rtmCards(engineView, myTeamId) : null;
  const nextPlayer = state.upcoming?.[0] && catalog?.[state.upcoming[0]];
  const recentSales = state.sold.slice(-12).reverse();
  const bids = lot ? [...lot.bids].reverse() : [];
  const reason = !myTeamId ? 'Spectating — you do not own a team' : !primaryCheck.ok && primaryCheck.error ? ERR_MESSAGES[primaryCheck.error] : null;
  const needs = myTeam && catalog ? squadNeeds(myTeam, catalog, state.rules) : '';
  const nominatable = isHost && catalog ? state.queue.map((pid) => catalog[pid]).filter((p) => p && p.name.toLowerCase().includes(nomQuery.toLowerCase())).slice(0, 30) : [];

  const bidFeed = (
    <>
      <div className="mb-2 flex items-center justify-between">
        <h3 className="font-display text-sm uppercase tracking-widest text-slate-400">Bid history</h3>
        <span className="text-xs text-slate-500">{bids.length} bid{bids.length === 1 ? '' : 's'}</span>
      </div>
      <div className={`space-y-1.5 overflow-y-auto scrollbar-thin ${desk ? '' : 'max-h-52'}`}>
        <AnimatePresence initial={false}>
          {bids.map((b, i) => (
            <motion.div key={`${b.at}-${b.amount}`} initial={{ opacity: 0, x: -20, height: 0 }} animate={{ opacity: 1, x: 0, height: 'auto' }} className={`flex items-center justify-between rounded-lg px-3 py-1.5 ${i === 0 ? 'bg-gold-400/10' : 'bg-white/[0.02]'}`}>
              <div className="flex items-center gap-2">
                <TeamChip team={teams[b.teamId]} small />
                <span className="text-xs text-slate-400">{b.isAI ? 'AI' : teams[b.teamId]?.ownerName}</span>
              </div>
              <span className="font-display tabular-nums text-gold-300">{formatMoney(b.amount)}</span>
            </motion.div>
          ))}
        </AnimatePresence>
        {!bids.length && <p className="py-3 text-center text-xs text-slate-500">Waiting for the first paddle…</p>}
      </div>
    </>
  );
  // The host's desk fills the screen: sales on the left, the player in the middle, the waiting players on the right
  const shownTab = desk ? (tab === 'bids' ? 'bids' : 'sales') : tab;
  const wide = desk && !completed;
  const tight = wide && window.innerWidth < 1280;

  return (
    <div className={`stadium-lights min-h-[calc(100vh-4rem)] pb-36 ${wide ? 'lg:flex lg:h-[calc(100dvh-65px)] lg:min-h-0 lg:flex-col lg:pb-[112px]' : ''}`}>
      <TeamIntro team={intro} />
      <Confetti burst={won} colours={[myTeam?.color || '#ffffff', '#ffffff', '#ffd15c']} />
      {/* top bar */}
      <div className="border-b border-white/5 bg-night-950">
        <div className={`mx-auto flex flex-wrap items-center justify-between gap-3 px-4 py-3 ${wide ? 'max-w-[1800px]' : 'max-w-7xl'}`}>
          <div className="flex items-center gap-3">
            <span className={`flex items-center gap-1.5 rounded-md px-2 py-1 text-[11px] font-bold uppercase tracking-wider ${completed ? 'bg-emerald-500/20 text-emerald-300' : paused ? 'bg-blue-500/20 text-blue-300' : 'bg-red-600 text-white'}`}>
              {!completed && !paused && <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white" />}
              {completed ? 'Final' : paused ? 'Paused' : 'Live'}
            </span>
            {myTeam && <TeamCrest team={myTeam} size={34} />}
            <div>
              <div className="font-display text-lg uppercase leading-tight">{meta.name}</div>
              <div className="text-[11px] text-slate-400">
                Lot {state.lotNumber} · {state.queueLength} left {state.phase === 'reauction' && <span className="ml-1 text-blue-300">· Re-auction round</span>}
                {meta.roomCode && <> · Room <span className="font-mono text-slate-300">{meta.roomCode}</span></>}
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            {!connected && <span className="text-xs text-red-300">Reconnecting…</span>}
            <button className="btn-ghost min-h-10 px-2.5 py-1.5 text-xs sm:px-3" onClick={() => setSound(!sound)} aria-pressed={sound}>{sound ? 'Sound on' : 'Sound off'}</button>
            <button className="btn-ghost min-h-10 px-2.5 py-1.5 text-xs sm:px-3" onClick={() => setCompareOpen(true)}>Compare</button>
            {anyKept && <button className="btn-ghost min-h-10 px-2.5 py-1.5 text-xs sm:px-3" onClick={() => setKeptOpen(true)}>{state.rules.rtm ? 'Retentions, RTM' : 'Retentions'}</button>}
            {isHost && !completed && (
              <>
                {paused ? <button className="btn-primary min-h-10 px-3 py-1.5 text-xs" onClick={() => doControl('resume')}>Resume</button> : <button className="btn-ghost min-h-10 px-2.5 py-1.5 text-xs sm:px-3" onClick={() => doControl('pause')}>Pause</button>}
                {solo && !paused && <button className="btn-ghost min-h-10 px-2.5 py-1.5 text-xs sm:px-3" onClick={() => setAsk({ action: 'playout', title: 'Finish with AI', text: 'The AI also bids for your team, and all remaining players are sold at once.', yes: 'Finish auction' })}><span>Finish<span className="hidden sm:inline"> with AI</span></span></button>}
                <button className="btn-danger min-h-10 px-2.5 py-1.5 text-xs sm:px-3" onClick={() => setAsk({ action: 'end', title: 'End auction', text: 'The players who are left will not be auctioned.', yes: 'End now' })}>End</button>
              </>
            )}
            {completed && <button className="btn-primary min-h-10 px-3 py-1.5 text-xs" onClick={() => nav(`/results/${id}`)}>View results →</button>}
          </div>
        </div>
      </div>

      <div className={`mx-auto grid w-full gap-4 grid-cols-[minmax(0,1fr)] px-4 pt-5 ${wide ? 'max-w-[1800px] lg:min-h-0 lg:flex-1 lg:grid-cols-[220px_minmax(0,1fr)_320px] lg:grid-rows-[minmax(0,1fr)] xl:grid-cols-[260px_minmax(0,1fr)_380px]' : 'max-w-7xl lg:grid-cols-[minmax(0,1fr)_340px]'}`}>
        {/* stage */}
        <div className={wide ? 'flex min-w-0 flex-col gap-4 lg:order-2 lg:min-h-0 lg:overflow-y-auto' : 'space-y-4'}>
          <div className={`panel-hi relative overflow-hidden p-5 sm:p-7 ${wide ? 'lg:flex lg:flex-1 lg:flex-col lg:justify-center' : ''} ${overlay ? 'min-h-80 sm:min-h-96' : ''}`}>
            <div className="pointer-events-none absolute -right-16 -top-16 h-64 w-64 rounded-full bg-flame-500/10 blur-3xl" />
            <AnimatePresence>{overlay && <ResultOverlay result={overlay} teams={teams} catalog={catalog} />}</AnimatePresence>
            {paused && !overlay && (
              <div className="absolute inset-0 z-20 grid place-items-center bg-night-950/75 backdrop-blur-sm">
                <div className="text-center">
                  <div className="font-display text-5xl uppercase text-blue-300">Auction paused</div>
                  <p className="mt-2 text-slate-400">{isHost ? 'Resume when everyone is ready.' : 'Waiting for the host to resume.'}</p>
                  {isHost && <button className="btn-primary mt-4" onClick={() => doControl('resume')}>▶ Resume</button>}
                </div>
              </div>
            )}
            {completed ? (
              <div className="py-10 text-center">
                <div className="font-display text-5xl uppercase text-gold-grad">Hammer down!</div>
                <p className="mt-2 text-slate-400">{state.completionReason}. {state.sold.length} players sold.</p>
                <button className="btn-primary mt-6 px-8 py-3" onClick={() => nav(`/results/${id}`)}>See final rankings</button>
              </div>
            ) : player ? (
              <AnimatePresence mode="wait">
                <motion.div key={lot.playerId} initial={{ opacity: 0, x: 40 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -40 }} transition={{ duration: 0.35 }} className="relative grid grid-cols-[auto_1fr_auto] items-center gap-3 sm:gap-6">
                  <div className="relative mx-auto">
                    <PlayerAvatar player={player} size={isMobile ? 72 : tight ? 84 : desk ? 120 : 150} className="ring-4 ring-gold-400/30" />
                    <span className="absolute -bottom-3 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-night-950 px-2 py-0.5 font-display text-[10px] sm:px-3 sm:py-1 sm:text-xs uppercase tracking-widest text-gold-300 ring-1 ring-gold-400/40">Lot #{lot.number}</span>
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap gap-1.5">
                      <RoleBadge role={player.role} player={player} />
                      {player.overseas && <OverseasBadge />}
                      {lot.phase === 'reauction' && <span className="chip border-blue-400/30 bg-blue-400/10 text-blue-300">Re-auction</span>}
                    </div>
                    <h2 className={`mt-2 font-display text-2xl font-bold uppercase leading-none ${desk ? 'sm:text-3xl 2xl:text-5xl' : 'sm:text-5xl'}`}>{player.name}</h2>
                    <p className="mt-2 text-xs text-slate-400 sm:text-sm">{player.nationality}<span className={tight ? 'hidden' : 'hidden sm:inline'}> · {player.battingStyle || '—'} · {player.bowlingStyle || '—'}</span></p>
                    <p className="text-xs text-slate-500">{player.season || 'IPL'}: {player.previousTeam || '—'}{player.lastPrice ? ` · ${formatMoney(player.lastPrice)}` : ''}</p>
                    <div className="mt-3 max-w-xs"><RatingBar value={player.rating} /></div>
                    <div className="mt-2 text-sm text-slate-400">Base price <span className="font-display text-lg text-white">{formatMoney(lot.basePrice)}</span></div>
                  </div>
                  <div className="flex items-center justify-center">
                    <TimerRing remainingMs={remaining} totalMs={totalMs} paused={paused} size={isMobile ? 76 : tight ? 76 : desk ? 96 : 120} />
                  </div>
                </motion.div>
              </AnimatePresence>
            ) : (
              <div className="py-12 text-center">
                <div className="font-display text-2xl text-slate-300">{desk ? 'Bring in the next player' : state.rules.hostPicks ? 'The host is choosing the next player' : 'Next player coming up'}</div>
                {nextPlayer && !state.rules.hostPicks && <div className="mt-2 text-lg">{nextPlayer.name}</div>}
              </div>
            )}

            {/* current bid bar */}
            {lot && !completed && !(wide && lot.rtm) && (
              <div className="relative mt-6 hidden sm:grid grid-cols-2 items-center gap-3 rounded-2xl bg-night-950/70 p-4">
                <div>
                  <div className="text-[13px] text-slate-400">{lot.currentBid ? 'Current bid' : 'Opening at base price'}</div>
                  <motion.div key={flash || 'x'} initial={{ scale: 1.25 }} animate={{ scale: 1 }} className={`origin-left whitespace-nowrap font-display text-3xl text-gold-300 font-bold tabular-nums ${tight ? 'sm:text-4xl' : 'sm:text-6xl'}`}>
                    {formatMoney(lot.currentBid ?? lot.basePrice)}
                  </motion.div>
                </div>
                <div className="min-w-0 text-right">
                  <div className="text-[13px] text-slate-400">Highest bidder</div>
                  {leader ? (
                    <div className="mt-1 flex flex-wrap items-center justify-end gap-x-2 gap-y-1">
                      <TeamChip team={leader} />
                      <span className="truncate text-sm text-slate-300">{leader.name}{leader.id === myTeamId && <span className="ml-1 text-gold-300">(you)</span>}</span>
                    </div>
                  ) : (
                    <div className="mt-1 text-slate-500">No bids yet</div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* bid controls */}
          {lot?.rtm && !completed && catalog && <RtmPanel key={`${lot.number}-${lot.rtm.step}`} view={engineView} player={player} myTeamId={myTeamId} paused={paused} still={wide} answer={async (x) => { const r = await rtm(x); if (!r.ok) toast(r.message || 'Action failed', 'error'); }} />}
          {!desk && lot && !lot.rtm && !completed && (
            <div className="panel sticky bottom-[88px] z-20 p-3 sm:p-4 lg:static">
              {myTeam ? (
                <>
                  <div className="mb-2.5 flex items-center justify-between gap-3 sm:hidden">
                    <span className="font-display text-3xl font-bold tabular-nums text-gold-300">{formatMoney(lot.currentBid ?? lot.basePrice)}</span>
                    {leader ? <span className="flex items-center gap-2 text-sm">{leader.id === myTeamId ? 'Your bid' : 'Leading'}<TeamChip team={leader} small /></span> : <span className="text-sm text-slate-300">Opening price</span>}
                  </div>
                  <div className="flex items-stretch gap-2 sm:gap-3">
                    <button disabled={!primaryCheck.ok || busy || paused} onClick={() => placeBid(nextBid)} className={`btn-primary flex-1 whitespace-nowrap px-3 py-3 text-base sm:py-4 sm:text-lg ${primaryCheck.ok && !paused ? 'pulse-gold' : ''}`} title={primaryCheck.ok ? '' : ERR_MESSAGES[primaryCheck.error]}>
                      Bid <span className="font-display tracking-wide">{formatMoney(nextBid)}</span>
                    </button>
                    <button onClick={playRtm} disabled={paused} aria-pressed={rtmOn} aria-disabled={Boolean(rtmWhy) && !rtmOn} title={rtmWhy || 'Match the price if another team wins him'} className={`${rtmOn ? 'btn-primary' : 'btn-ghost'} whitespace-nowrap px-3 py-3 text-base sm:px-6 sm:py-4 sm:text-lg ${rtmOn ? '' : rtmWhy ? 'opacity-50' : 'ring-2 ring-gold-400 text-gold-300'}`}>
                      {rtmOn ? 'RTM on' : 'RTM'}{cards && !rtmOn ? <span className="font-display">{cards.total}</span> : null}
                    </button>
                    {solo && !paused && <button className="btn-ghost whitespace-nowrap px-3 py-3 sm:px-5 sm:py-4" onClick={() => doControl('skip')} title="The other teams finish the bidding at once">Skip</button>}
                  </div>
                  <div className="mt-3 hidden flex-wrap items-center justify-between gap-2 text-xs text-slate-400 sm:flex">
                    <span>
                      Your purse <span className="font-display text-base text-gold-300">{formatMoney(myTeam.purse)}</span> · Squad {myTeam.squad.length}/{state.rules.maxSquad}
                      {myTeam.autoPilot && <span className="ml-2 chip border-orange-400/30 bg-orange-400/10 text-orange-300">Autopilot</span>}
                    </span>
                    <span className={reason ? 'text-blue-300' : ''}>{lot.highestBidder === myTeamId ? 'You hold the highest bid' : reason || <span className="hidden sm:inline">Press B or Space to bid</span>}</span>
                  </div>
                  {(rtmOn || (cards && !rtmWhy)) && <p className="mt-2 text-sm font-semibold text-gold-300">{rtmOn ? 'RTM card played. If another team wins him, you match the price.' : 'He was in your squad. Press RTM to match the price if another team wins him.'}</p>}
                  {needs && <p className="mt-2 text-sm text-slate-200">{lot.highestBidder !== myTeamId && reason ? <span className="text-gold-300 sm:hidden">{reason}. </span> : null}{needs}{cards ? `. RTM cards: ${cards.total}` : ''}</p>}
                </>
              ) : (
                <p className="text-center text-sm text-slate-400">Spectating — you don't own a team in this auction.</p>
              )}
            </div>
          )}

          {!desk && <div className="panel p-4">{bidFeed}</div>}
        </div>

        {wide && catalog && <AuctionDesk state={state} catalog={catalog} control={doControl} />}

        {/* side panel */}
        <aside className={`panel p-4 ${wide ? 'lg:order-1 lg:min-h-0 lg:overflow-y-auto scrollbar-thin' : 'h-fit'}`}>
          <div className="mb-3 grid auto-cols-fr grid-flow-col gap-1 rounded-xl bg-night-950 p-1 text-xs">
            {(desk ? [['sales', 'Sales'], ['bids', 'Bids']] : [['squad', 'My squad'], ['sales', 'Sales'], ['next', isHost ? 'Queue' : 'Up next']]).map(([k, l]) => (
              <button key={k} onClick={() => setTab(k)} className={`rounded-lg py-1.5 font-semibold ${shownTab === k ? 'bg-night-700 text-white' : 'text-slate-400'}`}>{l}</button>
            ))}
          </div>
          {tab === 'squad' && !desk && (myTeam && catalog ? <TeamDashboard team={myTeam} players={catalog} rules={state.rules} /> : <p className="p-4 text-sm text-slate-500">You are spectating.</p>)}
          {shownTab === 'bids' && bidFeed}
          {shownTab === 'sales' && (
            <div className="space-y-1.5">
              {!recentSales.length && <p className="p-4 text-center text-sm text-slate-500">No sales yet.</p>}
              {recentSales.map((s) => (
                <div key={s.lotNumber} className="flex items-center justify-between gap-2 rounded-lg bg-white/[0.02] px-2.5 py-2 text-sm">
                  <div className="min-w-0">
                    <div className="truncate font-medium">{catalog?.[s.playerId]?.name}</div>
                    <TeamChip team={teams[s.teamId]} small />{s.rtm && <span className="ml-1.5 text-xs font-semibold text-gold-300">RTM</span>}
                  </div>
                  <span className="font-display text-gold-300">{formatMoney(s.price)}</span>
                </div>
              ))}
            </div>
          )}
          {tab === 'next' && (
            <div className="space-y-2">
              {isHost && <input className="input py-2" placeholder="Search queue to nominate…" value={nomQuery} onChange={(e) => setNomQuery(e.target.value)} aria-label="Search queue" />}
              {(isHost ? nominatable : state.upcoming.map((pid) => catalog?.[pid]).filter(Boolean)).map((p) => (
                <div key={p.id} className="flex items-center gap-2 rounded-lg bg-white/[0.02] p-2">
                  <PlayerAvatar player={p} size={30} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm">{p.name}</div>
                    <div className="text-[11px] text-slate-500">{roleText(p)} · {formatMoney(p.basePrice)} · {p.rating}</div>
                  </div>
                  {isHost && p.id !== state.queue[0] && <button className="rounded-md border border-white/10 px-2 py-1 text-[11px] text-slate-300 hover:bg-white/10" onClick={() => doControl('nominate', { playerId: p.id })}>Next</button>}
                  {isHost && p.id === state.queue[0] && <span className="text-[10px] uppercase text-gold-300">next</span>}
                </div>
              ))}
            </div>
          )}
        </aside>
      </div>

      {/* team purse strip */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-white/10 bg-night-950">
        <div className={`mx-auto flex gap-2 overflow-x-auto px-4 py-2.5 scrollbar-thin ${wide ? 'max-w-[1800px]' : 'max-w-7xl'}`}>
          {state.teamOrder.map((tid) => {
            const t = teams[tid];
            const isLeader = lot?.highestBidder === tid;
            const isOnline = t.ownerType === 'human' && online.includes(t.ownerId);
            return (
              <button key={tid} onClick={() => setTeamModal(tid)} className={`relative min-w-[118px] shrink-0 rounded-xl border px-3 py-2 text-left transition ${isLeader ? 'border-gold-400 bg-gold-400/10' : 'border-white/10 bg-white/[0.02] hover:bg-white/[0.06]'} ${tid === myTeamId ? 'ring-2 ring-flame-500/60' : ''}`}>
                <div className="flex items-center justify-between gap-2">
                  <TeamChip team={t} small />
                  {t.ownerType === 'human' ? <span className={`h-2 w-2 rounded-full ${isOnline ? 'bg-emerald-400' : 'bg-slate-600'}`} title={isOnline ? 'Online' : 'Offline'} /> : <span className="text-[9px] uppercase text-slate-500">AI</span>}
                </div>
                <div className="mt-1 font-display text-base tabular-nums text-gold-300">{formatMoney(t.purse)}</div>
                <div className="text-[10px] text-slate-500">{t.squad.length} players{t.autoPilot ? ' · auto' : ''}</div>
                {isLeader && <motion.span layoutId="leader" className="absolute -top-2 right-2 rounded bg-gold-400 px-1.5 text-[9px] font-bold uppercase text-night-950">Top bid</motion.span>}
              </button>
            );
          })}
        </div>
      </div>

      <Confirm ask={ask} onClose={() => setAsk(null)} onYes={() => doControl(ask.action)} />
      <Modal open={Boolean(teamModal)} onClose={() => setTeamModal(null)} title="Team dashboard">
        {teamModal && catalog && <TeamDashboard team={teams[teamModal]} players={catalog} rules={state.rules} />}
      </Modal>
      <Modal open={keptOpen} onClose={() => setKeptOpen(false)} title="Retentions and RTM" wide>
        {catalog && <KeptPlayers teams={state.teamOrder.map((t) => teams[t])} players={catalog} />}
      </Modal>
      <Modal open={compareOpen} onClose={() => setCompareOpen(false)} title="Squad comparison" wide>
        {catalog && <TeamComparison teams={state.teamOrder.map((t) => teams[t])} players={catalog} rules={state.rules} highlight={myTeamId} onSelect={(tid) => { setCompareOpen(false); setTeamModal(tid); }} />}
      </Modal>
    </div>
  );
}
