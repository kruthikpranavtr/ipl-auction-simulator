import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api.js';

export default function JoinRoom() {
  const [code, setCode] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const nav = useNavigate();
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setErr('');
    try {
      const { room } = await api('/rooms/join', { method: 'POST', body: { code: code.trim().toUpperCase() } });
      nav(room.status === 'lobby' ? `/room/${room.code}` : `/auction/${room.auctionId}`);
    } catch (e2) {
      setErr(e2.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="mx-auto max-w-md panel p-8 text-center">
      <h1 className="font-display text-4xl font-semibold">Join a room</h1>
      <p className="mt-1 text-slate-300">Type the 6-letter code your friend sent you.</p>
      <form onSubmit={submit} className="mt-6 space-y-4">
        <input aria-label="Room code" className="input text-center font-display text-3xl uppercase tracking-[0.25em]" maxLength={6} autoComplete="off" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="ABC123" required />
        {err && <p className="text-sm text-red-300">{err}</p>}
        <button className="btn-primary w-full py-3" disabled={busy || code.trim().length < 4}>{busy ? 'Joining…' : 'Join room'}</button>
      </form>
    </div>
  );
}
