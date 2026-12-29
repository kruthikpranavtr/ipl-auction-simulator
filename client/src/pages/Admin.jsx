import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ROLES, ROLE_LABELS, formatMoney } from '@ipl/shared';
import { api } from '../lib/api.js';
import { useToast } from '../components/Toast.jsx';
import Modal from '../components/Modal.jsx';
import Spinner from '../components/Spinner.jsx';

const TABS = ['overview', 'players', 'import', 'auctions', 'rooms', 'users'];

function Overview() {
  const [d, setD] = useState(null);
  useEffect(() => {
    const load = () => api('/admin/overview').then(setD).catch(() => {});
    load();
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, []);
  if (!d) return <Spinner />;
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-6">
        {[['Players', d.players], ['Available', d.available], ['Users', d.users], ['Auctions', d.auctions], ['Completed', d.completed], ['Open rooms', d.openRooms]].map(([k, v]) => (
          <div key={k} className="panel p-4"><div className="font-display text-3xl text-gold-300">{v}</div><div className="text-xs uppercase text-slate-400">{k}</div></div>
        ))}
      </div>
      <div className="panel p-5">
        <h3 className="font-display text-lg uppercase">Live auction runtimes ({d.live.length})</h3>
        <table className="mt-3 w-full text-sm">
          <thead><tr className="text-left text-xs uppercase text-slate-500"><th className="p-2">Name</th><th className="p-2">Mode</th><th className="p-2">Status</th><th className="p-2">Lot</th><th className="p-2">Queue</th><th className="p-2">Online</th></tr></thead>
          <tbody>
            {d.live.map((a) => (
              <tr key={a.id} className="border-t border-white/5"><td className="p-2">{a.name}</td><td className="p-2">{a.mode}{a.roomCode && ` · ${a.roomCode}`}</td><td className="p-2">{a.status} ({a.phase})</td><td className="p-2">{a.lotNumber}/{a.totalLots}</td><td className="p-2">{a.queueLength}</td><td className="p-2">{a.online}</td></tr>
            ))}
            {!d.live.length && <tr><td colSpan={6} className="p-4 text-center text-slate-500">No auctions in memory.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const EMPTY = { name: '', nationality: 'India', role: 'BAT', battingStyle: '', bowlingStyle: '', basePrice: 50, rating: 70, previousTeam: '', season: '2027', available: true, photoUrl: '', photoCredit: '', photoSourceUrl: '', isDemo: true };

function PlayerForm({ initial, onSaved, onCancel }) {
  const toast = useToast();
  const [f, setF] = useState({ ...EMPTY, ...initial });
  const set = (k, num) => (e) => setF((x) => ({ ...x, [k]: e.target.type === 'checkbox' ? e.target.checked : num ? Number(e.target.value) : e.target.value }));
  const save = async (e) => {
    e.preventDefault();
    const body = { name: f.name, nationality: f.nationality, role: f.role, battingStyle: f.battingStyle, bowlingStyle: f.bowlingStyle, basePrice: f.basePrice, rating: f.rating, previousTeam: f.previousTeam, season: f.season, available: f.available, photoUrl: f.photoUrl, photoCredit: f.photoCredit, photoSourceUrl: f.photoSourceUrl, isDemo: f.isDemo };
    try {
      if (initial?.id) await api(`/players/${initial.id}`, { method: 'PUT', body });
      else await api('/players', { method: 'POST', body });
      toast('Player saved', 'success');
      onSaved();
    } catch (err) {
      toast(err.message, 'error');
    }
  };
  return (
    <form onSubmit={save} className="grid gap-3 sm:grid-cols-2">
      <div className="sm:col-span-2"><label className="label">Name</label><input className="input" value={f.name} onChange={set('name')} required minLength={2} /></div>
      <div><label className="label">Nationality</label><input className="input" value={f.nationality} onChange={set('nationality')} required /></div>
      <div><label className="label">Role</label><select className="input" value={f.role} onChange={set('role')}>{ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}</select></div>
      <div><label className="label">Batting style</label><input className="input" value={f.battingStyle} onChange={set('battingStyle')} /></div>
      <div><label className="label">Bowling style</label><input className="input" value={f.bowlingStyle} onChange={set('bowlingStyle')} /></div>
      <div><label className="label">Base price (₹ lakhs)</label><input type="number" className="input" min={1} value={f.basePrice} onChange={set('basePrice', true)} /></div>
      <div><label className="label">Rating (1–100)</label><input type="number" className="input" min={1} max={100} value={f.rating} onChange={set('rating', true)} /></div>
      <div><label className="label">Previous team</label><input className="input" value={f.previousTeam} onChange={set('previousTeam')} /></div>
      <div><label className="label">Season</label><input className="input" value={f.season} onChange={set('season')} /></div>
      <div className="sm:col-span-2"><label className="label">Photo URL (licensed images only)</label><input className="input" type="url" value={f.photoUrl} onChange={set('photoUrl')} placeholder="https://…" /></div>
      <div className="sm:col-span-2"><label className="label">Photo credit / licence</label><input className="input" value={f.photoCredit} onChange={set('photoCredit')} placeholder="Author · licence · source" /></div>
      <div className="sm:col-span-2"><label className="label">Photo licence page</label><input className="input" type="url" value={f.photoSourceUrl} onChange={set('photoSourceUrl')} placeholder="https://commons.wikimedia.org/wiki/File:…" /></div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.available} onChange={set('available')} className="accent-blue-500" /> Available for auctions</label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.isDemo} onChange={set('isDemo')} className="accent-blue-500" /> Demo data (unverified)</label>
      <div className="flex justify-end gap-2 sm:col-span-2"><button type="button" className="btn-ghost" onClick={onCancel}>Cancel</button><button className="btn-primary">Save</button></div>
    </form>
  );
}

function PlayersAdmin() {
  const toast = useToast();
  const [q, setQ] = useState('');
  const [data, setData] = useState(null);
  const [editing, setEditing] = useState(null);
  const load = useCallback(() => api('/players', { query: { q, limit: 500, available: 'all', sort: '-rating' } }).then(setData), [q]);
  useEffect(() => {
    const t = setTimeout(load, 200);
    return () => clearTimeout(t);
  }, [load]);
  const patch = async (p, body) => {
    try {
      await api(`/players/${p.id}`, { method: 'PUT', body });
      setData((d) => ({ ...d, items: d.items.map((x) => (x.id === p.id ? { ...x, ...body } : x)) }));
    } catch (e) {
      toast(e.message, 'error');
    }
  };
  const remove = async (p) => {
    if (!window.confirm(`Delete ${p.name}? This cannot be undone.`)) return;
    try {
      await api(`/players/${p.id}`, { method: 'DELETE' });
      toast('Player deleted', 'success');
      load();
    } catch (e) {
      toast(e.message, 'error');
    }
  };
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <input className="input max-w-xs" placeholder="Search…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search players" />
        <button className="btn-primary" onClick={() => setEditing({})}>+ Add player</button>
        <span className="self-center text-sm text-slate-400">{data?.total ?? '…'} players</span>
      </div>
      <div className="panel overflow-x-auto scrollbar-thin">
        <table className="w-full min-w-[760px] text-sm">
          <thead><tr className="text-left text-xs uppercase text-slate-500"><th className="p-2">Name</th><th className="p-2">Role</th><th className="p-2">Country</th><th className="p-2">Base (L)</th><th className="p-2">Rating</th><th className="p-2">Avail.</th><th className="p-2" /></tr></thead>
          <tbody>
            {data?.items.map((p) => (
              <tr key={p.id} className="border-t border-white/5">
                <td className="p-2">{p.name} <span className="text-xs text-slate-500">{p.previousTeam}</span></td>
                <td className="p-2">{p.role}</td>
                <td className="p-2">{p.nationality}</td>
                <td className="p-2"><input type="number" min={1} aria-label="Base price" defaultValue={p.basePrice} className="input w-24 py-1" onBlur={(e) => Number(e.target.value) !== p.basePrice && patch(p, { basePrice: Number(e.target.value) })} /></td>
                <td className="p-2"><input type="number" min={1} max={100} aria-label="Rating" defaultValue={p.rating} className="input w-20 py-1" onBlur={(e) => Number(e.target.value) !== p.rating && patch(p, { rating: Number(e.target.value) })} /></td>
                <td className="p-2"><input type="checkbox" aria-label="Available" checked={p.available} onChange={(e) => patch(p, { available: e.target.checked })} className="accent-blue-500" /></td>
                <td className="whitespace-nowrap p-2 text-right">
                  <button className="mr-2 text-xs text-orange-300 hover:underline" onClick={() => setEditing(p)}>Edit</button>
                  <button className="text-xs text-red-300 hover:underline" onClick={() => remove(p)}>Delete</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!data && <div className="p-6"><Spinner /></div>}
      </div>
      <Modal open={Boolean(editing)} onClose={() => setEditing(null)} title={editing?.id ? 'Edit player' : 'Add player'}>
        {editing && <PlayerForm initial={editing} onCancel={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />}
      </Modal>
    </div>
  );
}

const SAMPLE_CSV = `name,nationality,role,battingStyle,bowlingStyle,basePrice,rating,previousTeam,season,available,isDemo,stats_matches,stats_runs,stats_source
Example Player,India,BAT,Right-hand bat,,50,72,,2026,true,true,,,`;

function ImportAdmin() {
  const [format, setFormat] = useState('csv');
  const [text, setText] = useState('');
  const [source, setSource] = useState('');
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const onFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5_000_000) return setErr('File too large (max 5 MB)');
    setFormat(file.name.toLowerCase().endsWith('.json') ? 'json' : 'csv');
    setText(await file.text());
  };
  const submit = async () => {
    setBusy(true);
    setErr('');
    setResult(null);
    try {
      setResult(await api('/players/import', { method: 'POST', body: { format, data: text, dataSource: source || undefined } }));
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
      <div className="panel space-y-3 p-5">
        <div className="flex flex-wrap items-center gap-3">
          <select className="input w-32" value={format} onChange={(e) => setFormat(e.target.value)} aria-label="Format"><option value="csv">CSV</option><option value="json">JSON</option></select>
          <input type="file" accept=".csv,.json,text/csv,application/json" onChange={onFile} className="text-sm text-slate-400 file:mr-3 file:rounded-lg file:border-0 file:bg-night-700 file:px-3 file:py-2 file:text-slate-200" />
        </div>
        <textarea className="input h-72 font-mono text-xs" value={text} onChange={(e) => setText(e.target.value)} placeholder={format === 'csv' ? SAMPLE_CSV : '[{"name":"…","nationality":"India","role":"BAT","basePrice":50,"rating":70}]'} aria-label="Import data" />
        <input className="input" placeholder="Data source / licence note (e.g. 'Official stats feed, licensed 2026')" value={source} onChange={(e) => setSource(e.target.value)} />
        {err && <p className="text-sm text-red-300">{err}</p>}
        <button className="btn-primary" disabled={!text.trim() || busy} onClick={submit}>{busy ? 'Importing…' : 'Import players'}</button>
        {result && (
          <div className="rounded-xl border border-white/10 p-3 text-sm">
            <p><span className="text-emerald-300">{result.inserted} inserted</span> · <span className="text-orange-300">{result.updated} updated</span> · {result.unchanged} unchanged · <span className="text-red-300">{result.errors.length} errors</span></p>
            {result.errors.slice(0, 20).map((e) => <p key={e.row} className="text-xs text-red-300">Row {e.row}{e.name ? ` (${e.name})` : ''}: {e.message}</p>)}
          </div>
        )}
      </div>
      <div className="panel space-y-2 p-5 text-sm text-slate-300">
        <h3 className="font-display text-lg uppercase">Format</h3>
        <p>Required: <code>name, nationality, role, basePrice, rating</code>. Role accepts BAT/BOWL/AR/WK or words like “Batter”, “Wicketkeeper”.</p>
        <p>Optional: <code>battingStyle, bowlingStyle, previousTeam, lastPrice, season, available, isDemo, photoUrl, photoCredit, photoSourceUrl, dataSource</code>. Stats via <code>stats_matches, stats_runs, stats_strikeRate, stats_wickets, stats_economy, stats_source</code>.</p>
        <p>Rows upsert by <code>name + season</code>. Base price is in integer lakhs (₹1 Cr = 100).</p>
        <p className="text-blue-300/90">Only import statistics and images you have the rights to use. Do not scrape unauthorised sites.</p>
      </div>
    </div>
  );
}

function AuctionsAdmin() {
  const [items, setItems] = useState(null);
  useEffect(() => { api('/admin/auctions').then((d) => setItems(d.items)); }, []);
  if (!items) return <Spinner />;
  return (
    <div className="panel overflow-x-auto scrollbar-thin">
      <table className="w-full min-w-[700px] text-sm">
        <thead><tr className="text-left text-xs uppercase text-slate-500"><th className="p-2">Name</th><th className="p-2">Mode</th><th className="p-2">Host</th><th className="p-2">Status</th><th className="p-2">Winner</th><th className="p-2">Created</th><th className="p-2" /></tr></thead>
        <tbody>
          {items.map((a) => (
            <tr key={a.id} className="border-t border-white/5">
              <td className="p-2">{a.name}</td><td className="p-2">{a.mode}{a.roomCode && ` · ${a.roomCode}`}</td><td className="p-2">{a.host?.name}</td><td className="p-2">{a.status}</td><td className="p-2">{a.winnerName || '—'}</td><td className="p-2 text-xs">{new Date(a.createdAt).toLocaleString()}</td>
              <td className="p-2 text-right">{['running', 'paused', 'completed'].includes(a.status) && <Link className="text-xs text-orange-300 hover:underline" to={a.status === 'completed' ? `/results/${a.id}` : `/auction/${a.id}`}>Open</Link>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function RoomsAdmin() {
  const [items, setItems] = useState(null);
  useEffect(() => {
    const load = () => api('/admin/rooms').then((d) => setItems(d.items)).catch(() => {});
    load();
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, []);
  if (!items) return <Spinner />;
  return (
    <div className="panel p-2">
      <table className="w-full text-sm">
        <thead><tr className="text-left text-xs uppercase text-slate-500"><th className="p-2">Code</th><th className="p-2">Status</th><th className="p-2">Host</th><th className="p-2">Participants</th><th className="p-2">Created</th></tr></thead>
        <tbody>
          {items.map((r) => <tr key={r.id} className="border-t border-white/5"><td className="p-2 font-mono">{r.code}</td><td className="p-2">{r.status}</td><td className="p-2">{r.host}</td><td className="p-2">{r.participants}</td><td className="p-2 text-xs">{new Date(r.createdAt).toLocaleString()}</td></tr>)}
          {!items.length && <tr><td colSpan={5} className="p-4 text-center text-slate-500">No active rooms.</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

function UsersAdmin() {
  const toast = useToast();
  const [items, setItems] = useState(null);
  const load = () => api('/admin/users').then((d) => setItems(d.items));
  useEffect(() => { load(); }, []);
  const setRole = async (u, role) => {
    try {
      await api(`/admin/users/${u.id}/role`, { method: 'PATCH', body: { role } });
      load();
    } catch (e) {
      toast(e.message, 'error');
    }
  };
  if (!items) return <Spinner />;
  return (
    <div className="panel overflow-x-auto p-2">
      <table className="w-full min-w-[600px] text-sm">
        <thead><tr className="text-left text-xs uppercase text-slate-500"><th className="p-2">Name</th><th className="p-2">Email</th><th className="p-2">Role</th><th className="p-2">Played / Won</th><th className="p-2" /></tr></thead>
        <tbody>
          {items.map((u) => (
            <tr key={u.id} className="border-t border-white/5">
              <td className="p-2">{u.name}{u.isGuest && <span className="ml-1 text-xs text-slate-500">guest</span>}</td><td className="p-2">{u.email || '—'}</td><td className="p-2">{u.role}</td><td className="p-2">{u.stats?.auctionsPlayed || 0} / {u.stats?.auctionsWon || 0}</td>
              <td className="p-2 text-right">{!u.isGuest && (u.role === 'admin' ? <button className="text-xs text-red-300" onClick={() => setRole(u, 'user')}>Revoke admin</button> : <button className="text-xs text-orange-300" onClick={() => setRole(u, 'admin')}>Make admin</button>)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function Admin() {
  const [tab, setTab] = useState('overview');
  return (
    <div className="space-y-6">
      <h1 className="font-display text-4xl uppercase">Admin <span className="text-gold-grad">panel</span></h1>
      <div className="flex flex-wrap gap-1 rounded-xl bg-night-900 p-1">
        {TABS.map((t) => <button key={t} onClick={() => setTab(t)} className={`rounded-lg px-4 py-2 text-sm font-semibold capitalize ${tab === t ? 'bg-night-700 text-white' : 'text-slate-400 hover:text-white'}`}>{t}</button>)}
      </div>
      {tab === 'overview' && <Overview />}
      {tab === 'players' && <PlayersAdmin />}
      {tab === 'import' && <ImportAdmin />}
      {tab === 'auctions' && <AuctionsAdmin />}
      {tab === 'rooms' && <RoomsAdmin />}
      {tab === 'users' && <UsersAdmin />}
      <p className="text-xs text-slate-500">Money values are stored as integer lakhs. {formatMoney(100)} = 100 lakhs.</p>
    </div>
  );
}
