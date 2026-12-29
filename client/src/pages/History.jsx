import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api.js';
import Spinner from '../components/Spinner.jsx';

const STATUS = {
  lobby: 'border-orange-400/30 bg-orange-400/10 text-orange-300',
  ready: 'border-slate-400/30 bg-slate-400/10 text-slate-300',
  running: 'border-red-400/30 bg-red-400/10 text-red-300',
  paused: 'border-blue-400/30 bg-blue-400/10 text-blue-300',
  completed: 'border-emerald-400/30 bg-emerald-400/10 text-emerald-300',
};

export default function History() {
  const [items, setItems] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    api('/auctions').then((d) => setItems(d.items)).catch((e) => setErr(e.message));
  }, []);
  if (err) return <p className="text-red-300">{err}</p>;
  if (!items) return <div className="grid place-items-center py-20"><Spinner /></div>;
  return (
    <div>
      <div className="mb-6 flex items-center justify-between">
        <h1 className="font-display text-4xl uppercase">My <span className="text-gold-grad">auctions</span></h1>
        <Link to="/new" className="btn-primary">New auction</Link>
      </div>
      {!items.length ? (
        <div className="panel p-10 text-center text-slate-400">No auctions yet. <Link to="/new" className="text-gold-300 underline">Start one</Link>.</div>
      ) : (
        <div className="grid gap-3">
          {items.map((a) => {
            const href = a.status === 'completed' ? `/results/${a.id}` : a.status === 'lobby' ? `/room/${a.roomCode}` : `/auction/${a.id}`;
            return (
              <Link key={a.id} to={href} className="panel flex flex-wrap items-center justify-between gap-3 p-4 transition hover:border-flame-500/40">
                <div>
                  <div className="font-display text-lg uppercase">{a.name}</div>
                  <div className="text-xs text-slate-400">
                    {a.mode === 'solo' ? 'Solo vs AI' : `Friends · Room ${a.roomCode}`} · {new Date(a.createdAt).toLocaleString()}
                    {a.winnerName && <> · Won by {a.winnerName}</>}
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <span className={`chip ${STATUS[a.status]}`}>{a.status}</span>
                  <span className="text-sm text-gold-300">{a.status === 'completed' ? 'View results →' : a.status === 'lobby' ? 'Open lobby →' : 'Enter auction →'}</span>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
