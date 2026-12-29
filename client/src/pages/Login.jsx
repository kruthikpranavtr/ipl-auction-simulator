import { useState } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { safePath } from '../lib/safePath.js';
import { BROWSER_MODE } from '../lib/api.js';
import { useAuth } from '../context/AuthContext.jsx';

const TABS = [['guest', 'Guest'], ['login', 'Log in'], ['register', 'Sign up']];

export default function Login() {
  const { user, firebaseUser, sessionError, login, register, guest, resetPassword, resendVerification, retrySession, logout } = useAuth();
  const [params] = useSearchParams();
  const next = params.get('next') || '/';
  const target = safePath(next);
  const nav = useNavigate();
  const [tab, setTab] = useState('guest');
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [err, setErr] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const run = async (fn) => {
    setErr('');
    setInfo('');
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  const submit = (e) => {
    e.preventDefault();
    run(async () => {
      if (tab === 'guest') await guest(form.name);
      else if (tab === 'login') await login(form.email, form.password);
      else await register(form.name, form.email, form.password);
      nav(target, { replace: true });
    });
  };

  const forgot = () => run(async () => {
    if (!form.email) throw new Error('Enter your email address first.');
    await resetPassword(form.email);
    setInfo('If an account exists for that email, a password reset link is on its way.');
  });

  if (user) return <Navigate to={target} replace />;

  // Signed in with Firebase, but the server refused to link an existing account (unverified email).
  if (firebaseUser && sessionError) {
    const needsVerify = sessionError.code === 'EMAIL_NOT_VERIFIED';
    return (
      <div className="mx-auto max-w-md">
        <div className="panel p-6 sm:p-8">
          <h1 className="font-display text-2xl uppercase">{needsVerify ? 'Verify your email' : 'Could not sign you in'}</h1>
          <p className="mt-2 text-sm text-slate-400">
            {needsVerify
              ? `An account for ${firebaseUser.email} already exists. To protect it, verify this email address using the link we sent, then continue.`
              : sessionError.message}
          </p>
          {err && <p className="mt-4 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300">{err}</p>}
          {info && <p className="mt-4 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-300">{info}</p>}
          <div className="mt-6 flex flex-wrap gap-2">
            {needsVerify && <button className="btn-primary" disabled={busy} onClick={() => run(async () => { await retrySession(); nav(target, { replace: true }); })}>I&apos;ve verified it</button>}
            {needsVerify && <button className="btn-ghost" disabled={busy} onClick={() => run(async () => { await resendVerification(); setInfo('Verification email sent.'); })}>Resend email</button>}
            <button className="btn-ghost" disabled={busy} onClick={() => run(logout)}>Use another account</button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-md">
      <div className="panel p-6 sm:p-8">
        <h1 className="font-display text-3xl uppercase">Enter the <span className="text-gold-grad">auction room</span></h1>
        <p className="mt-1 text-sm text-slate-400">{BROWSER_MODE ? next.startsWith('/room/') ? 'Your friend is waiting. Enter the name that he will see.' : 'Enter a name to play. No password, no sign-up.' : 'Play instantly as a guest, or create an account to keep your history.'}</p>
        {!BROWSER_MODE && <div className="mt-6 grid grid-cols-3 gap-1 rounded-xl bg-night-950 p-1 text-sm" role="tablist">
          {TABS.map(([k, l]) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => { setTab(k); setErr(''); setInfo(''); }} className={`rounded-lg py-2 font-semibold transition ${tab === k ? 'bg-night-700 text-white' : 'text-slate-400 hover:text-white'}`}>{l}</button>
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
                {tab === 'register' && <p className="mt-1 text-xs text-slate-500">At least 8 characters. We&apos;ll email you a link to verify your address.</p>}
                {tab === 'login' && <button type="button" onClick={forgot} disabled={busy} className="mt-1 text-xs text-slate-400 underline hover:text-white">Forgot password?</button>}
              </div>
            </>
          )}
          {err && <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300">{err}</p>}
          {info && <p className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-300">{info}</p>}
          <button className="btn-primary w-full py-3" disabled={busy}>{busy ? 'Please wait…' : tab === 'guest' ? BROWSER_MODE ? 'Start' : 'Play as guest' : tab === 'login' ? 'Log in' : 'Create account'}</button>
        </form>
        {!BROWSER_MODE && <p className="mt-4 text-center text-xs text-slate-500">Sign-in is handled by Firebase Authentication. Your password is never sent to or stored by this app&apos;s server.</p>}
      </div>
    </div>
  );
}
