import { BROWSER_MODE } from '../lib/mode.js';
import { useEffect, useState } from 'react';
import { ROLES, ROLE_LABELS, formatMoney } from '@ipl/shared';
import { api } from '../lib/api.js';
import PlayerAvatar from '../components/PlayerAvatar.jsx';
import RoleBadge, { OverseasBadge } from '../components/RoleBadge.jsx';
import RatingBar from '../components/RatingBar.jsx';
import Modal from '../components/Modal.jsx';
import PlayerDetail from '../components/PlayerDetail.jsx';
import Spinner from '../components/Spinner.jsx';
import DemoNotice from '../components/DemoNotice.jsx';

const TEAMS = ['CSK', 'MI', 'RCB', 'KKR', 'SRH', 'RR', 'GT', 'LSG', 'DC', 'PBKS'];

export default function Players() {
  const [filters, setFilters] = useState({ q: '', role: '', nationality: '', overseas: '', bowling: '', team: '', sort: '-rating', available: '' });
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const [selected, setSelected] = useState(null);
  const set = (k) => (e) => {
    setPage(1);
    setFilters((f) => ({ ...f, [k]: e.target.value }));
  };

  useEffect(() => {
    const t = setTimeout(() => {
      api('/players', { query: { ...filters, page, limit: 48 } })
        .then((d) => { setData(d); setErr(''); })
        .catch((e) => setErr(e.message));
    }, 200);
    return () => clearTimeout(t);
  }, [filters, page]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-4xl uppercase">Player <span className="text-gold-grad">database</span></h1>
          <p className="text-sm text-slate-400">{data ? `${data.total} players` : 'Loading…'}</p>
        </div>
      </div>
      <DemoNotice />
      <div className="panel grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-6">
        <input aria-label="Search players" className="input lg:col-span-2" placeholder="Search by name…" value={filters.q} onChange={set('q')} />
        <select aria-label="Role" className="input" value={filters.role} onChange={set('role')}>
          <option value="">All roles</option>
          {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
        </select>
        {BROWSER_MODE && (
          <select aria-label="Bowling" className="input" value={filters.bowling} onChange={set('bowling')}>
            <option value="">Any bowling</option>
            <option value="fast">Fast and medium</option>
            <option value="spin">Spin</option>
          </select>
        )}
        <select aria-label="Nationality" className="input" value={filters.nationality} onChange={set('nationality')}>
          <option value="">All countries</option>
          {data?.nationalities?.map((n) => <option key={n}>{n}</option>)}
        </select>
        <select aria-label="Previous team" className="input" value={filters.team} onChange={set('team')}>
          <option value="">Any IPL team</option>
          {TEAMS.map((t) => <option key={t}>{t}</option>)}
        </select>
        <select aria-label="Sort" className="input" value={filters.sort} onChange={set('sort')}>
          <option value="-rating">Rating ↓</option>
          <option value="rating">Rating ↑</option>
          <option value="-basePrice">Base price ↓</option>
          <option value="basePrice">Base price ↑</option>
          <option value="name">Name A–Z</option>
        </select>
        <select aria-label="Overseas" className="input" value={filters.overseas} onChange={set('overseas')}>
          <option value="">Indian + overseas</option>
          <option value="false">Indian only</option>
          <option value="true">Overseas only</option>
        </select>
        <select aria-label="Availability" className="input" value={filters.available} onChange={set('available')}>
          <option value="">Available</option>
          <option value="false">Unavailable</option>
          <option value="all">All</option>
        </select>
      </div>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Player category">
        {[['', 'All players'], ...ROLES.map((r) => [r, ROLE_LABELS[r]])].map(([r, label]) => {
          const n = data?.roleCounts ? (r ? data.roleCounts[r] : Object.values(data.roleCounts).reduce((a, b) => a + b, 0)) : null;
          const active = filters.role === r;
          return (
            <button
              key={r || 'all'}
              type="button"
              aria-pressed={active}
              onClick={() => { setPage(1); setFilters((f) => ({ ...f, role: r })); }}
              className={`rounded-full border px-4 py-1.5 text-sm font-semibold transition ${active ? 'border-flame-400 bg-flame-500/20 text-gold-200' : 'border-white/10 bg-white/[0.03] text-slate-300 hover:border-flame-500/40'}`}
            >
              {label}{n !== null && <span className="ml-1.5 text-xs font-normal text-slate-400">{n}</span>}
            </button>
          );
        })}
      </div>
      {err && <p className="text-red-300">{err}</p>}
      {!data ? (
        <div className="grid place-items-center py-20"><Spinner /></div>
      ) : data.items.length === 0 ? (
        <div className="panel p-10 text-center text-slate-400">No players match those filters.</div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {data.items.map((p) => (
            <button key={p.id} onClick={() => setSelected(p)} data-testid="player-card" className="panel group flex flex-col gap-3 p-4 text-left transition hover:-translate-y-0.5 hover:border-flame-500/40">
              <div className="flex items-start gap-3">
                <PlayerAvatar player={p} size={72} />
                <div className="min-w-0 flex-1">
                  <div className="truncate font-semibold group-hover:text-gold-300">{p.name}</div>
                  <div className="truncate text-xs text-slate-400">{p.nationality}</div>
                  {p.previousTeam && <div className="mt-1 inline-block rounded-md bg-white/5 px-1.5 py-0.5 font-display text-[11px] tracking-wider text-gold-300">{p.previousTeam} {p.season}</div>}
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5"><RoleBadge role={p.role} player={p} />{p.overseas && <OverseasBadge />}</div>
              <dl className="grid grid-cols-2 gap-x-2 text-[11px] leading-snug">
                <div className="min-w-0"><dt className="text-slate-500">Batting</dt><dd className="truncate text-slate-300">{p.battingStyle || '—'}</dd></div>
                <div className="min-w-0"><dt className="text-slate-500">Bowling</dt><dd className="truncate text-slate-300">{p.bowlingStyle || '—'}</dd></div>
              </dl>
              <RatingBar value={p.rating} />
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Base price</span>
                <span className="font-display text-base text-gold-300">{formatMoney(p.basePrice)}</span>
              </div>
            </button>
          ))}
        </div>
      )}
      {data && data.pages > 1 && (
        <div className="flex items-center justify-center gap-3">
          <button className="btn-ghost" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>← Prev</button>
          <span className="text-sm text-slate-400">Page {page} / {data.pages}</span>
          <button className="btn-ghost" disabled={page >= data.pages} onClick={() => setPage((p) => p + 1)}>Next →</button>
        </div>
      )}
      <Modal open={Boolean(selected)} onClose={() => setSelected(null)} title="Player profile">
        <PlayerDetail player={selected} />
      </Modal>
    </div>
  );
}
