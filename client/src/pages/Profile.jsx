import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { BROWSER_MODE } from '../lib/api.js';
import { useAuth } from '../context/AuthContext.jsx';

export default function Profile() {
  const { user, logout, refresh } = useAuth();
  // The numbers change when an auction ends
  useEffect(() => { refresh().catch(() => {}); }, []);
  const s = user.stats || {};
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="panel flex items-center gap-5 p-6">
        <div className="grid h-20 w-20 place-items-center rounded-2xl bg-gradient-to-br from-gold-400 to-flame-600 font-display text-4xl font-bold text-night-950">{user.name[0]?.toUpperCase()}</div>
        <div>
          <h1 className="font-display text-3xl uppercase">{user.name}</h1>
          <p className="text-sm text-slate-400">{user.isGuest ? BROWSER_MODE ? 'Your auctions are kept in this browser' : 'Guest owner (history is kept on this device session only)' : user.email}</p>
          {user.role === 'admin' && <span className="chip mt-2 border-gold-400/40 bg-gold-400/10 text-gold-300">Admin</span>}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-4">
        <div className="panel p-5"><div className="font-display text-4xl text-gold-300">{s.auctionsPlayed || 0}</div><div className="text-xs uppercase tracking-wider text-slate-400">Auctions completed</div></div>
        <div className="panel p-5"><div className="font-display text-4xl text-gold-300">{s.auctionsWon || 0}</div><div className="text-xs uppercase tracking-wider text-slate-400">Auctions won (rank #1)</div></div>
      </div>
      <div className="flex flex-wrap gap-3">
        <Link to="/history" className="btn-ghost">My auctions</Link>
        {user.role === 'admin' && <Link to="/admin" className="btn-ghost">Admin panel</Link>}
        <button onClick={logout} className="btn-danger">Log out</button>
      </div>
    </div>
  );
}
