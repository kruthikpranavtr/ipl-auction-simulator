import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { DEFAULT_TEAMS, FORMATS, formatMoney } from '@ipl/shared';
import { api, BROWSER_MODE } from '../lib/api.js';
import { AUCTION_POOL, PLAYER_COUNT, SQUADS } from '../lib/browserServer.js';
import TeamCrest from '../components/TeamCrest.jsx';
import { chooseTeam, currentTeam } from '../lib/kits.js';
import { useColours } from '../lib/useTeamColours.js';
import PlayerAvatar from '../components/PlayerAvatar.jsx';
import { FRIENDS } from '../lib/mode.js';
import { useAuth } from '../context/AuthContext.jsx';

const CHOICES = [
  { id: 'mini', title: 'Mini Auction 2027', text: `Real kept squads and real purses. ${AUCTION_POOL.length} players to fight for.` },
  { id: 'mega', title: 'Mega Auction', text: BROWSER_MODE ? 'Keep up to 6 of your players first, then bid for all the others. ₹120 Cr purse.' : 'Everyone starts empty with ₹120 Cr. All ' + PLAYER_COUNT + ' players go in.' },
  { id: 'quick', title: 'Quick Auction', text: 'Four teams, 60 top players, ₹100 Cr each.' },
].filter((c) => BROWSER_MODE || c.id !== 'mini'); // the server does not know kept squads yet
const LEVELS = [['easy', 'Easy'], ['medium', 'Medium'], ['hard', 'Hard']];
const TOP = AUCTION_POOL.slice().sort((a, b) => b.lastPrice - a.lastPrice).slice(0, 5);

/** Night match: stands, floodlights, mown outfield and a large ball. */
function Ground({ ball }) {
  return (
    <svg viewBox="0 0 1200 720" preserveAspectRatio="xMidYMax slice" className="absolute inset-0 h-full w-full" aria-hidden>
      <defs>
        <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style={{ stopColor: 'var(--sky-top)' }} /><stop offset="1" style={{ stopColor: 'var(--sky-low)' }} /></linearGradient>
        <linearGradient id="grass" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#1f7a4d" /><stop offset="1" stopColor="#0b3d28" /></linearGradient>
        <linearGradient id="beam" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff" stopOpacity=".28" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></linearGradient>
        <radialGradient id="ball" cx=".35" cy=".28" r=".8"><stop offset="0" style={{ stopColor: 'var(--ball-a)' }} /><stop offset=".55" style={{ stopColor: 'var(--ball-b)' }} /><stop offset="1" style={{ stopColor: 'var(--ball-c)' }} /></radialGradient>
        <pattern id="crowd" width="14" height="12" patternUnits="userSpaceOnUse"><circle cx="4" cy="4" r="2.2" style={{ fill: 'var(--crowd-a)' }} /><circle cx="11" cy="9" r="2.2" style={{ fill: 'var(--crowd-b)' }} /></pattern>
        <clipPath id="field"><ellipse cx="600" cy="690" rx="860" ry="270" /></clipPath>
      </defs>
      <rect width="1200" height="720" fill="url(#sky)" />
      {[640, 1090].map((x) => (
        <g key={x} className={x < 700 ? (ball ? 'hidden sm:block' : 'hidden') : ''}>
          <path d={`M${x - 46} 96L${x - 330} 560H${x + 330}L${x + 46} 96z`} fill="url(#beam)" />
          <rect x={x - 5} y="110" width="10" height="330" style={{ fill: 'var(--color-night-800)' }} />
          <rect x={x - 52} y="60" width="104" height="54" rx="6" style={{ fill: 'var(--color-night-800)' }} />
          {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => <circle key={i} cx={x - 36 + (i % 4) * 24} cy={i < 4 ? 76 : 98} r="8" fill="#fffbe6" />)}
        </g>
      ))}
      <path d="M0 350Q600 270 1200 350V520H0z" style={{ fill: 'var(--color-night-800)' }} />
      <path d="M0 362Q600 282 1200 362V520H0z" fill="url(#crowd)" />
      <path d="M0 430Q600 356 1200 430V446Q600 372 0 446z" fill="#f4efe2" opacity=".85" />
      <g clipPath="url(#field)">
        <rect y="400" width="1200" height="320" fill="url(#grass)" />
        {[0, 1, 2, 3, 4, 5].map((i) => <path key={i} d={`M${600 + (i - 3) * 90} 400h45L${600 + (i - 3) * 260 + 130} 720h-130z`} fill="#fff" opacity=".05" />)}
      </g>
      <path d="M566 470h68l60 250H506z" fill="#d9bd86" opacity=".8" />
      {ball && <g transform="translate(1010 250) rotate(24)">
        <circle r="150" fill="url(#ball)" />
        <path d="M-52 -140C-14 -60 -14 60 -52 140M52 -140C14 -60 14 60 52 140" fill="none" style={{ stroke: 'var(--seam)' }} strokeWidth="7" strokeDasharray="9 8" />
        <path d="M0 -149V149" style={{ stroke: 'var(--ball-c)' }} strokeWidth="5" />
      </g>}
    </svg>
  );
}

export default function Home() {
  const { user, guest } = useAuth();
  const nav = useNavigate();
  const [name, setName] = useState('');
  const [team, setTeam] = useState(() => Math.max(0, DEFAULT_TEAMS.findIndex((t) => t.shortName === currentTeam()?.shortName)));
  const colours = useColours();
  const pick = (i) => { setTeam(i); chooseTeam(DEFAULT_TEAMS[i]); };
  const [format, setFormat] = useState(CHOICES[0].id);
  const [level, setLevel] = useState('medium');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [open, setOpen] = useState(null);

  useEffect(() => { if (user) setName((n) => n || user.name); }, [user]);
  useEffect(() => {
    if (user) api('/auctions').then((d) => setOpen(d.items.find((a) => ['paused', 'running'].includes(a.status)) || null)).catch(() => {});
  }, [user]);

  const squad = SQUADS[team];
  const start = async (e) => {
    e.preventDefault();
    const friends = e.nativeEvent.submitter?.value === 'friends';
    setBusy(true);
    setErr('');
    try {
      const owner = name.trim();
      if (!user || (BROWSER_MODE && user.name !== owner)) await guest(owner);
      const rules = FORMATS[format].rules;
      // A quick auction has four teams: yours and the next three
      const teams = Array.from({ length: rules.teamCount }, (_, i) => DEFAULT_TEAMS[rules.teamCount === 10 ? i : (team + i) % 10]);
      const body = { name: FORMATS[format].label, format, aiDifficulty: level, rules, teams, userTeamIndex: rules.teamCount === 10 ? team : 0 };
      if (friends) {
        if (!BROWSER_MODE) { delete body.format; delete body.userTeamIndex; }
        const { room } = await api('/rooms', { method: 'POST', body });
        nav(`/room/${room.code}`);
        return;
      }
      const { auction } = await api('/auctions', { method: 'POST', body: { ...body, mode: 'solo' } });
      nav(`/auction/${auction.id}`);
    } catch (e2) {
      setErr(e2.message);
      setBusy(false);
    }
  };

  return (
    <div className="-mt-8">
      <section className="relative left-1/2 w-screen -translate-x-1/2 overflow-hidden">
        <Ground ball={!colours.team} />
        {colours.team && <div className="absolute right-[4%] top-12 hidden rotate-6 drop-shadow-2xl md:block"><TeamCrest team={colours.team} size={300} /></div>}
        {colours.team && <div className="absolute right-3 top-12 rotate-6 md:hidden"><TeamCrest team={colours.team} size={92} /></div>}
        <div className="relative mx-auto max-w-6xl px-4 pb-14 pt-12 sm:pt-16">
          <h1 className="max-w-[11ch] font-display text-5xl font-bold uppercase leading-[1.02] sm:text-6xl" style={{ color: 'var(--hero-ink)' }}>Run your own IPL auction</h1>
          <p className="mt-4 max-w-md text-lg font-medium" style={{ color: 'var(--hero-ink)' }}>Pick a team, bid against your friends or the AI and build your squad under the hammer. Free to play.</p>

          <form onSubmit={start} className="mt-8 rounded-3xl bg-night-950 p-5 shadow-2xl ring-1 ring-white/10 sm:p-7">
            {open && <Link to={`/auction/${open.id}`} className="mb-5 flex items-center justify-between gap-3 rounded-xl bg-gold-300 px-4 py-3 font-semibold text-night-950"><span>Your {open.name} is paused</span><span>Continue</span></Link>}
            <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] md:gap-8">
              <div className="min-w-0 space-y-6">
                <div>
                  <label htmlFor="owner" className="mb-2 block font-semibold">Your name</label>
                  <input id="owner" className="input min-h-11 text-base" value={name} onChange={(e) => setName(e.target.value)} placeholder="Type your name" minLength={2} maxLength={40} required />
                </div>
                <fieldset>
                  <legend className="mb-2 font-semibold">Your team</legend>
                  <div className="grid grid-cols-5 gap-x-1 gap-y-3">
                    {DEFAULT_TEAMS.map((t, i) => (
                      <button key={t.shortName} type="button" aria-pressed={team === i} aria-label={t.name} onClick={() => pick(i)} className="group flex min-w-0 flex-col items-center gap-1.5">
                        <span className={`grid h-16 w-full max-w-16 place-items-center rounded-2xl transition ${team === i ? 'bg-white/20 ring-2 ring-white' : 'group-hover:bg-white/10'}`}><TeamCrest team={t} size={44} /></span>
                        <span className={`max-w-full truncate text-[13px] ${team === i ? 'font-semibold text-white' : 'text-slate-300'}`}>{t.name.split(' ')[0]}</span>
                        {BROWSER_MODE && format === 'mini' && <span className="-mt-1 text-xs text-slate-300">{SQUADS[i].code} squad</span>}
                      </button>
                    ))}
                  </div>
                </fieldset>
              </div>
              <div className="min-w-0 space-y-6">
                <fieldset>
                  <legend className="mb-2 font-semibold">Auction</legend>
                  <div className="space-y-2">
                    {CHOICES.map((c) => (
                      <button key={c.id} type="button" aria-pressed={format === c.id} onClick={() => setFormat(c.id)} className={`block w-full rounded-xl px-4 py-3 text-left transition ${format === c.id ? 'bg-slate-100 text-night-950' : 'bg-white/[0.06] hover:bg-white/10'}`}>
                        <span className="block font-display text-lg font-semibold">{c.title}</span>
                        <span className={`block text-sm ${format === c.id ? 'text-night-800' : 'text-slate-300'}`}>{c.text}</span>
                      </button>
                    ))}
                  </div>
                </fieldset>
                <fieldset>
                  <legend className="mb-2 font-semibold">AI owners</legend>
                  <div className="grid grid-cols-3 gap-2">
                    {LEVELS.map(([k, l]) => <button key={k} type="button" aria-pressed={level === k} onClick={() => setLevel(k)} className={`min-h-11 rounded-xl text-sm font-semibold ${level === k ? 'bg-slate-100 text-night-950' : 'bg-white/[0.06] hover:bg-white/10'}`}>{l}</button>)}
                  </div>
                </fieldset>
              </div>
            </div>
            {err && <p role="alert" className="mt-4 text-red-300">{err}</p>}
            <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-3 border-t border-white/10 pt-5">
              <p className="min-w-0 flex-1 basis-64 text-sm text-slate-200">
                {format === 'mini'
                  ? <>{DEFAULT_TEAMS[team].name} start with the {squad.kept.length} players {squad.code} kept, {formatMoney(squad.purseBefore)} to spend and {25 - squad.kept.length} free places.</>
                  : format === 'mega' && BROWSER_MODE ? <>You choose which of the {squad.code} players {DEFAULT_TEAMS[team].name} keep. Each one costs part of your {formatMoney(FORMATS.mega.rules.budget)}.</>
                  : <>{DEFAULT_TEAMS[team].name} start with an empty squad and {formatMoney(FORMATS[format].rules.budget)}.</>}
              </p>
              <button className="btn-primary min-h-12 w-full px-10 text-lg sm:w-auto" disabled={busy}>{busy ? 'Opening…' : 'Enter the auction'}</button>
              {FRIENDS && <button value="friends" className="btn-ghost min-h-12 w-full px-6 text-lg sm:w-auto" disabled={busy}>Play with friends</button>}
            </div>
          </form>
        </div>
      </section>

      <section className="grid gap-10 py-14 md:grid-cols-2">
        <div>
          <h2 className="font-display text-3xl font-semibold">What the real auction paid</h2>
          <p className="mt-1 text-slate-300">Top buys on 16 December 2026. Can you get them for less?</p>
          <ol className="mt-5 space-y-3">
            {TOP.map((p) => (
              <li key={p.id} className="grid grid-cols-[48px_minmax(0,1fr)] items-center gap-3">
                <PlayerAvatar player={p} size={48} rounded="rounded-xl" />
                <div>
                <div className="flex justify-between gap-3"><span className="truncate">{p.name} <span className="text-slate-400">{p.previousTeam}</span></span><span className="font-display text-lg text-gold-300">{formatMoney(p.lastPrice)}</span></div>
                <div className="mt-1 h-2 rounded-full bg-white/10"><div className="h-2 rounded-full bg-flame-500" style={{ width: `${(p.lastPrice / TOP[0].lastPrice) * 100}%` }} /></div>
                </div>
              </li>
            ))}
          </ol>
          <Link to="/squads" className="btn-ghost mt-6 min-h-11">See all ten squads</Link>
        </div>
        <div>
          <h2 className="font-display text-3xl font-semibold">How an auction goes</h2>
          <ol className="mt-5 space-y-5">
            {[['Bid before the clock runs out', 'Every bid tops the clock up. Press Space or B to bid, or skip a player you do not want.'],
              ['Fill your squad, watch your purse', 'You need batters, bowlers, all-rounders and keepers, with at most eight overseas players in the 2027 auctions.'],
              ['Pick your Playing 12', 'Choose your XI and impact player, then save the team card to share. All squads are ranked by strength.']].map(([t, d]) => (
              <li key={t}><h3 className="font-semibold text-white">{t}</h3><p className="mt-0.5 text-slate-300">{d}</p></li>
            ))}
          </ol>
          <div className="mt-6 flex flex-wrap gap-2">
            <Link to="/how-to-play" className="btn-ghost min-h-11">Full rules</Link>
            <Link to="/new" className="btn-ghost min-h-11">Set your own rules</Link>
            {FRIENDS && <Link to="/join" className="btn-ghost min-h-11">Join a room</Link>}
          </div>
        </div>
      </section>
    </div>
  );
}
