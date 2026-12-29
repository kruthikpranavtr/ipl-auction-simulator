import { useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { FRIENDS } from '../lib/mode.js';
import ColourPicker from './ColourPicker.jsx';
import { useAuth } from '../context/AuthContext.jsx';

const links = [
  { to: '/squads', label: '2027 Squads' },
  { to: '/players', label: 'Players' },
  { to: '/how-to-play', label: 'How to Play' },
  { to: '/history', label: 'My Auctions' },
];

export function Logo({ small }) {
  return (
    <Link to="/" className="flex items-center gap-2.5">
      <svg viewBox="0 0 40 40" className={small ? 'h-8 w-8' : 'h-9 w-9'} aria-hidden>
        <circle cx="20" cy="20" r="19" style={{ fill: 'var(--ball-b)' }} />
        <path d="M12 3c5 11 5 23 0 34M28 3c-5 11-5 23 0 34" fill="none" style={{ stroke: 'var(--seam)' }} strokeWidth="2" strokeDasharray="2.5 2.5" />
      </svg>
      <span className="font-display text-lg font-semibold uppercase leading-none tracking-wide">
        IPL Auction
        <span className="block text-[10px] font-medium tracking-[0.3em] text-slate-400">Simulator</span>
      </span>
    </Link>
  );
}

export default function Layout({ children, fullBleed }) {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const navCls = ({ isActive }) => `whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium transition ${isActive ? 'bg-white/10 text-white' : 'text-slate-300 hover:text-white'}`;
  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-40 border-b border-white/5 bg-night-950/80 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4">
          <Logo />
          <nav className="hidden items-center gap-1 xl:flex">
            {links.map((l) => <NavLink key={l.to} to={l.to} className={navCls}>{l.label}</NavLink>)}
            {user?.role === 'admin' && <NavLink to="/admin" className={navCls}>Admin</NavLink>}
          </nav>
          <div className="ml-auto flex items-center gap-2 xl:ml-0"><ColourPicker /></div>
          <div className="hidden items-center gap-2 xl:flex">
            {user ? (
              <>
                <Link to="/profile" className="flex items-center gap-2 rounded-xl border border-white/10 px-3 py-1.5 text-sm hover:bg-white/5">
                  <span className="grid h-6 w-6 place-items-center rounded-full bg-flame-500/20 text-xs font-bold text-flame-400">{user.name[0]?.toUpperCase()}</span>
                  <span className="max-w-28 truncate">{user.name}</span>
                </Link>
                <button onClick={logout} className="btn-ghost whitespace-nowrap py-1.5">Log out</button>
              </>
            ) : (
              <Link to="/login" className="btn-ghost whitespace-nowrap py-1.5">Sign in</Link>
            )}
            {FRIENDS && <Link to="/join" className="btn-ghost whitespace-nowrap py-1.5">Join a room</Link>}
            <Link to="/new" className="btn-ghost whitespace-nowrap py-1.5">Custom rules</Link>
          </div>
          <button className="btn-ghost px-3 xl:hidden" onClick={() => setOpen((o) => !o)} aria-label="Menu"><svg width="18" height="14" viewBox="0 0 18 14" aria-hidden><path d="M0 1h18M0 7h18M0 13h18" stroke="currentColor" strokeWidth="2" /></svg></button>
        </div>
        {open && (
          <div className="border-t border-white/5 px-4 py-3 xl:hidden" onClick={() => setOpen(false)}>
            <div className="flex flex-col gap-1">
              <NavLink to="/" className={navCls}>Play</NavLink>
              <NavLink to="/new" className={navCls}>Custom rules</NavLink>
              {FRIENDS && <NavLink to="/join" className={navCls}>Join a room</NavLink>}
              {links.map((l) => <NavLink key={l.to} to={l.to} className={navCls}>{l.label}</NavLink>)}
              {user?.role === 'admin' && <NavLink to="/admin" className={navCls}>Admin</NavLink>}
              {user ? (
                <>
                  <NavLink to="/profile" className={navCls}>Profile ({user.name})</NavLink>
                  <button onClick={logout} className="rounded-lg px-3 py-2 text-left text-sm text-slate-300">Log out</button>
                </>
              ) : (
                <NavLink to="/login" className={navCls}>Sign in</NavLink>
              )}
            </div>
          </div>
        )}
      </header>
      <main className={fullBleed ? 'flex-1' : 'mx-auto w-full max-w-7xl flex-1 px-4 py-8'}>{children}</main>
      {!fullBleed && (
        <footer className="border-t border-white/5 py-6 text-center text-xs text-slate-500">
          Fan-made simulator. Not affiliated with the IPL, BCCI or any franchise. Player ratings &amp; base prices are demo values.
        </footer>
      )}
    </div>
  );
}
