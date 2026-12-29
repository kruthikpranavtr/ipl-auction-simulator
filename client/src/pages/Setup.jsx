import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { DEFAULT_RULES, DEFAULT_TEAMS, ROLES, ROLE_LABELS, formatMoney } from '@ipl/shared';
import { api } from '../lib/api.js';
import { FRIENDS } from '../lib/mode.js';
import { useAuth } from '../context/AuthContext.jsx';

const Field = ({ label, hint, children }) => (
  <label className="block">
    <span className="label">{label}</span>
    {children}
    {hint && <span className="mt-1 block text-[11px] text-slate-500">{hint}</span>}
  </label>
);

// How long an auction takes. The numbers can still be changed below.
const LENGTHS = {
  short: { label: 'Short', hint: '4 teams, 60 players', rules: { teamCount: 4, poolSize: 60, bidTimerSec: 10, bidResetSec: 6, intermissionSec: 2 } },
  normal: { label: 'Normal', hint: '8 teams, 120 players', rules: { teamCount: 8, poolSize: 120, bidTimerSec: 12, bidResetSec: 8, intermissionSec: 2 } },
  full: { label: 'Full', hint: '10 teams, all players', rules: { teamCount: 10, poolSize: 0, bidTimerSec: 15, bidResetSec: 10, intermissionSec: 3 } },
};

export default function Setup() {
  const [params] = useSearchParams();
  const { user } = useAuth();
  const nav = useNavigate();
  const [mode, setMode] = useState(FRIENDS && params.get('mode') === 'friends' ? 'friends' : 'solo');
  const [name, setName] = useState(`${user?.name?.split(' ')[0] || 'My'}'s Auction`);
  const [aiDifficulty, setAi] = useState('medium');
  const [userTeamIndex, setUserTeam] = useState(0);
  const [teams, setTeams] = useState(DEFAULT_TEAMS.map((t) => ({ ...t, ownerName: '' })));
  const [rules, setRules] = useState({ ...DEFAULT_RULES, roleMin: { ...DEFAULT_RULES.roleMin }, budgetCr: DEFAULT_RULES.budget / 100, increments: DEFAULT_RULES.increments.map((x) => ({ ...x })) });
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const setRule = (k, num = true) => (e) => setRules((r) => ({ ...r, [k]: e.target.type === 'checkbox' ? e.target.checked : num ? Number(e.target.value) : e.target.value }));
  const setTeam = (i, k) => (e) => setTeams((ts) => ts.map((t, j) => (j === i ? { ...t, [k]: k === 'shortName' ? e.target.value.toUpperCase() : e.target.value } : t)));
  const teamCount = rules.teamCount;
  const length = Object.keys(LENGTHS).find((k) => Object.entries(LENGTHS[k].rules).every(([rule, v]) => rules[rule] === v));

  const submit = async (e) => {
    e.preventDefault();
    setErr('');
    const { budgetCr, ...rest } = rules;
    const body = {
      name,
      aiDifficulty,
      rules: { ...rest, budget: Math.round(Number(budgetCr) * 100) },
      teams: teams.slice(0, teamCount).map((t) => ({ name: t.name, shortName: t.shortName, color: t.color, ...(t.ownerName ? { ownerName: t.ownerName } : {}) })),
    };
    setBusy(true);
    try {
      if (mode === 'solo') {
        const { auction } = await api('/auctions', { method: 'POST', body: { ...body, mode: 'solo', userTeamIndex: Math.min(userTeamIndex, teamCount - 1) } });
        nav(`/auction/${auction.id}`);
      } else {
        const { room } = await api('/rooms', { method: 'POST', body });
        nav(`/room/${room.code}`);
      }
    } catch (e2) {
      setErr(e2.message);
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="mx-auto max-w-5xl space-y-6">
      <div>
        <h1 className="font-display text-4xl uppercase">Auction <span className="text-gold-grad">setup</span></h1>
        <p className="text-sm text-slate-400">Every rule is configurable — defaults are a balanced demo, not official IPL regulations.</p>
      </div>

      {FRIENDS && <div className="grid gap-3 sm:grid-cols-2">
        {[['solo', 'Solo Mode', 'You control one team; the rest are AI owners.'], ['friends', 'Friends Mode', 'Your friends join with a room code. The AI runs the teams nobody takes.']].map(([k, t, d]) => (
          <button type="button" key={k} onClick={() => setMode(k)} className={`panel p-5 text-left transition ${mode === k ? 'border-flame-500/60 ring-2 ring-flame-500/30' : 'opacity-70 hover:opacity-100'}`}>
            <div className="font-display text-2xl uppercase">{t}</div>
            <div className="text-sm text-slate-400">{d}</div>
          </button>
        ))}
      </div>}

      <section className="panel grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-4">
        <div className="sm:col-span-2"><Field label="Auction name"><input className="input" value={name} onChange={(e) => setName(e.target.value)} minLength={2} maxLength={60} required /></Field></div>
        <div className="sm:col-span-2">
          <span className="label">Length</span>
          <div className="grid grid-cols-3 gap-2" role="group" aria-label="Length">
            {Object.entries(LENGTHS).map(([k, l]) => (
              <button type="button" key={k} aria-pressed={length === k} onClick={() => { setRules((r) => ({ ...r, ...l.rules })); setUserTeam((i) => Math.min(i, l.rules.teamCount - 1)); }} className={`rounded-xl border px-2 py-2 text-left transition ${length === k ? 'border-gold-400 bg-gold-400/10' : 'border-white/10 bg-white/[0.02] hover:bg-white/[0.06]'}`}>
                <span className="block font-display text-base uppercase">{l.label}</span>
                <span className="block text-[11px] text-slate-400">{l.hint}</span>
              </button>
            ))}
          </div>
        </div>
        <Field label="AI difficulty">
          <select className="input" value={aiDifficulty} onChange={(e) => setAi(e.target.value)}>
            <option value="easy">Easy — conservative</option>
            <option value="medium">Medium — role &amp; budget aware</option>
            <option value="hard">Hard — strategic</option>
          </select>
        </Field>
        <Field label="Number of teams"><input type="number" className="input" min={2} max={10} value={teamCount} onChange={setRule('teamCount')} /></Field>
        <Field label="Purse per team (₹ Cr)" hint={formatMoney(Math.round(rules.budgetCr * 100))}><input type="number" step="0.5" min={5} max={1000} className="input" value={rules.budgetCr} onChange={setRule('budgetCr')} /></Field>
        <Field label="Min squad"><input type="number" className="input" min={1} max={30} value={rules.minSquad} onChange={setRule('minSquad')} /></Field>
        <Field label="Max squad"><input type="number" className="input" min={1} max={30} value={rules.maxSquad} onChange={setRule('maxSquad')} /></Field>
        <Field label="Max overseas"><input type="number" className="input" min={0} max={30} value={rules.maxOverseas} onChange={setRule('maxOverseas')} /></Field>
        <Field label="Bid timer (sec)"><input type="number" className="input" min={5} max={120} value={rules.bidTimerSec} onChange={setRule('bidTimerSec')} /></Field>
        <Field label="Timer after a bid (sec)" hint="Clock is topped up to at least this"><input type="number" className="input" min={3} max={120} value={rules.bidResetSec} onChange={setRule('bidResetSec')} /></Field>
        <Field label="Players in pool" hint="0 = all available players"><input type="number" className="input" min={0} max={2000} value={rules.poolSize} onChange={setRule('poolSize')} /></Field>
        <Field label="Player order">
          <select className="input" value={rules.playerOrder} onChange={setRule('playerOrder', false)}>
            <option value="sets">Marquee + role sets</option>
            <option value="rating">By rating</option>
            <option value="random">Random</option>
          </select>
        </Field>
      </section>

      <section className="panel p-5">
        <h2 className="font-display text-xl uppercase">Role requirements <span className="text-sm normal-case text-slate-500">(minimum per squad)</span></h2>
        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {ROLES.map((r) => (
            <Field key={r} label={ROLE_LABELS[r]}>
              <input type="number" min={0} max={15} className="input" value={rules.roleMin[r]} onChange={(e) => setRules((x) => ({ ...x, roleMin: { ...x.roleMin, [r]: Number(e.target.value) } }))} />
            </Field>
          ))}
        </div>
      </section>

      <section className="panel p-5">
        <button type="button" onClick={() => setShowAdvanced((s) => !s)} className="flex w-full items-center justify-between font-display text-xl uppercase">
          Advanced rules <span className="text-sm text-slate-400">{showAdvanced ? '−' : '+'}</span>
        </button>
        {showAdvanced && (
          <div className="mt-4 space-y-4">
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Base prices">
                <select className="input" value={rules.basePriceMode} onChange={setRule('basePriceMode', false)}>
                  <option value="player">Use each player's base price</option>
                  <option value="flat">Flat base price for everyone</option>
                </select>
              </Field>
              {rules.basePriceMode === 'flat' && <Field label="Flat base (₹ lakhs)"><input type="number" className="input" min={5} max={5000} value={rules.flatBasePrice} onChange={setRule('flatBasePrice')} /></Field>}
              <Field label="Pause between lots (sec)"><input type="number" className="input" min={1} max={15} value={rules.intermissionSec} onChange={setRule('intermissionSec')} /></Field>
              <Field label="Re-auction discount %"><input type="number" className="input" min={0} max={90} value={rules.reauctionDiscountPct} onChange={setRule('reauctionDiscountPct')} /></Field>
              <Field label="AI takeover grace (sec)" hint="Friends mode: autopilot after disconnect"><input type="number" className="input" min={5} max={600} value={rules.disconnectGraceSec} onChange={setRule('disconnectGraceSec')} /></Field>
            </div>
            <div className="flex flex-wrap gap-6 text-sm">
              <label className="flex items-center gap-2"><input type="checkbox" checked={rules.reauctionUnsold} onChange={setRule('reauctionUnsold')} className="h-4 w-4 accent-blue-500" /> Re-auction unsold players</label>
              <label className="flex items-center gap-2"><input type="checkbox" checked={rules.aiTakeoverOnDisconnect} onChange={setRule('aiTakeoverOnDisconnect')} className="h-4 w-4 accent-blue-500" /> AI autopilot for disconnected owners</label>
            </div>
            <div>
              <div className="label">Bid increments (₹ lakhs)</div>
              <div className="space-y-2">
                {rules.increments.map((inc, i) => (
                  <div key={i} className="flex items-center gap-2 text-sm">
                    <span className="w-24 text-slate-400">{i === 0 ? 'Below' : 'Up to'}</span>
                    {inc.upTo === null ? <span className="input w-32 text-slate-500">and above</span> : (
                      <input type="number" className="input w-32" value={inc.upTo} min={1} onChange={(e) => setRules((r) => ({ ...r, increments: r.increments.map((x, j) => (j === i ? { ...x, upTo: Number(e.target.value) } : x)) }))} />
                    )}
                    <span className="text-slate-400">step</span>
                    <input type="number" className="input w-24" value={inc.step} min={1} onChange={(e) => setRules((r) => ({ ...r, increments: r.increments.map((x, j) => (j === i ? { ...x, step: Number(e.target.value) } : x)) }))} />
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </section>

      <section className="panel p-5">
        <h2 className="font-display text-xl uppercase">Franchises</h2>
        <p className="text-sm text-slate-400">{mode === 'solo' ? 'Pick the team you will own. All others are AI owners.' : 'Players claim teams in the lobby. Unclaimed teams are AI-controlled.'}</p>
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          {teams.slice(0, teamCount).map((t, i) => (
            <div key={i} className={`flex flex-wrap items-center gap-2 rounded-xl border p-3 ${mode === 'solo' && userTeamIndex === i ? 'border-gold-400/60 bg-gold-400/5' : 'border-white/5 bg-white/[0.02]'}`}>
              <input type="color" aria-label="Team colour" value={t.color} onChange={setTeam(i, 'color')} className="h-9 w-9 cursor-pointer rounded-lg border-0 bg-transparent" />
              <input aria-label="Team name" className="input min-w-0 flex-1 basis-48 sm:basis-0" value={t.name} onChange={setTeam(i, 'name')} maxLength={40} required minLength={2} />
              <input aria-label="Short name" className="input w-20 flex-1 uppercase sm:flex-none" value={t.shortName} onChange={setTeam(i, 'shortName')} maxLength={5} minLength={2} required />
              {mode === 'solo' ? (
                <button type="button" onClick={() => setUserTeam(i)} className={`rounded-lg px-3 py-2 text-xs font-semibold ${userTeamIndex === i ? 'bg-gold-400 text-night-950' : 'border border-white/10 text-slate-300'}`}>{userTeamIndex === i ? 'YOUR TEAM' : 'Pick'}</button>
              ) : (
                <input aria-label="AI owner name" className="input w-full sm:w-36" placeholder="AI owner name" value={t.ownerName} onChange={setTeam(i, 'ownerName')} maxLength={40} />
              )}
            </div>
          ))}
        </div>
      </section>

      {err && <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">{err}</p>}
      <div className="flex justify-end">
        <button className="btn-primary px-10 py-3.5 text-base" disabled={busy}>{busy ? 'Creating…' : mode === 'solo' ? 'Create & enter auction' : 'Create room'}</button>
      </div>
    </form>
  );
}
