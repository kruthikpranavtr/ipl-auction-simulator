import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { BROWSER_MODE } from '../lib/api.js';
import { useAuth } from '../context/AuthContext.jsx';

export default function Login() {
  const { login, register, guest } = useAuth();
  const [params] = useSearchParams();
  const next = params.get('next') || '/';
  const nav = useNavigate();
  const [tab, setTab] = useState('guest');
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    setErr('');
    setBusy(true);
    try {
      if (tab === 'guest') await guest(form.name);
      else if (tab === 'login') await login(form.email, form.password);
      else await register(form.name, form.email, form.password);
      nav(next.startsWith('/') ? next : '/', { replace: true });
    } catch (e2) {
      setErr(e2.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-md">
      <div className="panel p-6 sm:p-8">
        <h1 className="font-display text-3xl uppercase">Enter the <span className="text-gold-grad">auction room</span></h1>
        <p className="mt-1 text-sm text-slate-400">{BROWSER_MODE ? 'Enter a name to play against AI teams. Everything stays in this browser.' : 'Play instantly as a guest, or create an account to keep your history.'}</p>
        {!BROWSER_MODE && <div className="mt-6 grid grid-cols-3 gap-1 rounded-xl bg-night-950 p-1 text-sm">
          {[['guest', 'Guest'], ['login', 'Sign in'], ['register', 'Register']].map(([k, l]) => (
            <button key={k} type="button" onClick={() => setTab(k)} className={`rounded-lg py-2 font-semibold transition ${tab === k ? 'bg-night-700 text-white' : 'text-slate-400 hover:text-white'}`}>{l}</button>
          ))}
        </div>}
        <form onSubmit={submit} className="mt-6 space-y-4">
          {tab !== 'login' && (
            <div>
              <label className="label" htmlFor="name">Owner name</label>
              <input id="name" className="input" value={form.name} onChange={set('name')} minLength={2} maxLength={40} required placeholder="e.g. Priya" />
            </div>
          )}
          {tab !== 'guest' && (
            <>
              <div>
                <label className="label" htmlFor="email">Email</label>
                <input id="email" type="email" className="input" value={form.email} onChange={set('email')} required autoComplete="email" />
              </div>
              <div>
                <label className="label" htmlFor="password">Password</label>
                <input id="password" type="password" className="input" value={form.password} onChange={set('password')} required minLength={tab === 'register' ? 8 : 1} autoComplete={tab === 'register' ? 'new-password' : 'current-password'} />
                {tab === 'register' && <p className="mt-1 text-xs text-slate-500">At least 8 characters.</p>}
              </div>
            </>
          )}
          {err && <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300">{err}</p>}
          <button className="btn-primary w-full py-3" disabled={busy}>{busy ? 'Please wait…' : tab === 'guest' ? BROWSER_MODE ? 'Start' : 'Play as guest' : tab === 'login' ? 'Sign in' : 'Create account'}</button>
        </form>
      </div>
    </div>
  );
}
