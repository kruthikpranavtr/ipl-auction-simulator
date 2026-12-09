import { useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';

const links = [
  { to: '/players', label: 'Players' },
  { to: '/how-to-play', label: 'How to Play' },
  { to: '/history', label: 'My Auctions' },
];

export function Logo({ small }) {
  return (
    <Link to="/" className="flex items-center gap-2.5">
      <span className={`grid place-items-center rounded-xl bg-gradient-to-br from-gold-400 to-flame-600 font-display font-bold text-night-950 shadow-lg ${small ? 'h-8 w-8 text-sm' : 'h-9 w-9'}`}>IA</span>
      <span className="font-display text-lg font-semibold uppercase leading-none tracking-wide">
        IPL <span className="text-gold-grad">Auction</span>
        <span className="block text-[10px] font-medium tracking-[0.3em] text-slate-400">Simulator</span>
      </span>
    </Link>
  );
}

export default function Layout({ children, fullBleed }) {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const navCls = ({ isActive }) => `rounded-lg px-3 py-2 text-sm font-medium transition ${isActive ? 'bg-white/10 text-white' : 'text-slate-300 hover:text-white'}`;
  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-40 border-b border-white/5 bg-night-950/80 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4">
          <Logo />
          <nav className="hidden items-center gap-1 md:flex">
            {links.map((l) => <NavLink key={l.to} to={l.to} className={navCls}>{l.label}</NavLink>)}
            {user?.role === 'admin' && <NavLink to="/admin" className={navCls}>Admin</NavLink>}
          </nav>
          <div className="hidden items-center gap-2 md:flex">
            {user ? (
              <>
                <Link to="/profile" className="flex items-center gap-2 rounded-xl border border-white/10 px-3 py-1.5 text-sm hover:bg-white/5">
                  <span className="grid h-6 w-6 place-items-center rounded-full bg-flame-500/20 text-xs font-bold text-flame-400">{user.name[0]?.toUpperCase()}</span>
                  {user.name}
                </Link>
                <button onClick={logout} className="btn-ghost py-1.5">Log out</button>
              </>
            ) : (
              <Link to="/login" className="btn-ghost py-1.5">Sign in</Link>
            )}
            <Link to="/new" className="btn-primary py-1.5">New Auction</Link>
          </div>
          <button className="btn-ghost px-3 md:hidden" onClick={() => setOpen((o) => !o)} aria-label="Menu">☰</button>
        </div>
        {open && (
          <div className="border-t border-white/5 px-4 py-3 md:hidden" onClick={() => setOpen(false)}>
            <div className="flex flex-col gap-1">
              <NavLink to="/new" className={navCls}>New Auction</NavLink>
              <NavLink to="/join" className={navCls}>Join Room</NavLink>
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
