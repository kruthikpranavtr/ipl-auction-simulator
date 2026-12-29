import { useEffect, useMemo, useRef, useState } from 'react';
import { ROLES, ROLE_LABELS, formatMoney } from '@ipl/shared';
import { inkOn } from '../lib/color.js';

const ORDER = { BAT: 0, WK: 1, AR: 2, BOWL: 3 };

/** What is still wrong with a Playing 12 (the first eleven, then the impact player). */
export function problems(list) {
  const out = [];
  if (list.length < 12) out.push(`Pick ${12 - list.length} more`);
  if (list.filter((p) => p.overseas).length > 4) out.push('At most 4 overseas players');
  if (!list.slice(0, 11).some((p) => p.role === 'WK')) out.push('Your XI needs a keeper');
  if (list.filter((p) => p.role === 'BOWL' || p.role === 'AR').length < 5) out.push('You need 5 bowling options');
  return out;
}

function drawCard(canvas, { team, list, rank, auctionName }) {
  const W = 1080, H = 1350;
  Object.assign(canvas, { width: W, height: H });
  const c = canvas.getContext('2d');
  const text = (s, x, y, size, color, align = 'left', weight = 600, max) => { c.font = `${weight} ${size}px Oswald, sans-serif`; c.fillStyle = color; c.textAlign = align; c.fillText(s, x, y, max); };
  const css = getComputedStyle(document.documentElement);
  const v = (n) => css.getPropertyValue(n).trim();
  const ground = v('--color-night-950'), money = v('--color-gold-300'), soft = v('--color-slate-300');
  const ink = inkOn(team.color);
  c.fillStyle = ground; c.fillRect(0, 0, W, H);
  c.fillStyle = team.color; c.fillRect(0, 0, W, 300);
  c.save(); c.beginPath(); c.rect(0, 0, W, 300); c.clip();
  c.translate(955, 150); c.rotate(0.4); c.fillStyle = v('--ball-b'); c.beginPath(); c.arc(0, 0, 175, 0, 7); c.fill();
  c.strokeStyle = v('--seam'); c.lineWidth = 7; c.setLineDash([12, 10]);
  for (const s of [-1, 1]) { c.beginPath(); c.moveTo(s * 60, -164); c.quadraticCurveTo(s * 5, 0, s * 60, 164); c.stroke(); }
  c.restore();
  text(team.name, 60, 130, 82, ink, 'left', 700, 700);
  text(`${team.ownerName}  ·  ${auctionName}`, 60, 190, 34, ink, 'left', 500, 700);
  text(`Strength ${team.strength}${rank ? `  ·  Rank ${rank}` : ''}`, 60, 248, 38, ink, 'left', 600, 700);
  list.forEach((p, i) => {
    const y = 372 + i * 76 + (i === 11 ? 26 : 0);
    if (i === 11) { c.fillStyle = money; c.fillRect(0, y - 54, W, 78); }
    const col = i === 11 ? ground : '#ffffff', dim = i === 11 ? ground : soft;
    text(i === 11 ? 'IP' : i + 1, 105, y, 36, dim, 'right');
    text(p.name + (p.overseas ? ' ✈' : ''), 140, y, 42, col, 'left', 600, 520);
    text(ROLE_LABELS[p.role], 830, y, 30, dim, 'right', 500);
    text(formatMoney(p.price), 1020, y, 38, i === 11 ? col : money, 'right');
  });
  text('IPL Auction Simulator  ·  fan-made, not affiliated with the IPL', W / 2, 1325, 24, soft, 'center', 500);
}

export default function PlayingTwelve({ team, players, rank, auctionName }) {
  const squad = useMemo(() => team.squad.map((s) => ({ ...players[s.playerId], id: s.playerId, price: s.price })).sort((a, b) => ORDER[a.role] - ORDER[b.role] || b.rating - a.rating), [team, players]);
  const auto = useMemo(() => {
    const xi = squad.filter((p) => team.bestXI.includes(p.id));
    const rest = squad.filter((p) => !team.bestXI.includes(p.id)).sort((a, b) => b.rating - a.rating);
    const impact = rest.find((p) => !p.overseas || xi.filter((x) => x.overseas).length < 4);
    return [...xi, impact].filter(Boolean).map((p) => p.id);
  }, [squad, team]);
  const [ids, setIds] = useState(auto);
  const [saveError, setSaveError] = useState('');
  const canvas = useRef(null);
  const list = useMemo(() => {
    const chosen = ids.map((id) => squad.find((p) => p.id === id)).filter(Boolean);
    return [...chosen.slice(0, 11).sort((a, b) => ORDER[a.role] - ORDER[b.role] || b.rating - a.rating), ...chosen.slice(11)];
  }, [ids, squad]);
  const wrong = problems(list);

  useEffect(() => {
    const draw = () => canvas.current && drawCard(canvas.current, { team, list, rank, auctionName });
    draw();
    window.addEventListener('kit', draw);
    document.fonts?.load('600 40px Oswald').then(draw).catch(() => {});
    return () => window.removeEventListener('kit', draw);
  }, [team, list, rank, auctionName]);

  const toggle = (id) => setIds((x) => (x.includes(id) ? x.filter((y) => y !== id) : x.length < 12 ? [...x, id] : x));
  const save = () => canvas.current.toBlob(async (blob) => {
    setSaveError('');
    const filename = 'my-playing-12.png';
    try {
      if (window.claude?.use) {
        const downloads = await window.claude.use('downloads');
        if (!downloads) throw new Error('blocked');
        await downloads.save({ filename, data: blob });
        return;
      }
      const url = URL.createObjectURL(blob);
      Object.assign(document.createElement('a'), { href: url, download: filename }).click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch { setSaveError('The card was not saved. You can take a screenshot of it instead.'); }
  }, 'image/png');

  return (
    <section className="grid items-start gap-6 rounded-2xl bg-night-900 p-5 md:grid-cols-[minmax(0,1fr)_minmax(0,300px)] lg:grid-cols-[minmax(0,1fr)_minmax(0,380px)]">
      <div className="min-w-0">
        <h2 className="font-display text-3xl font-semibold">Your Playing 12</h2>
        <p className="mt-1 text-slate-300">Tap a player to drop him, then tap another to bring him in. The last one in is your impact player.</p>
        {ROLES.map((r) => (
          <div key={r} className="mt-4">
            <h3 className="text-sm text-slate-400">{ROLE_LABELS[r]}s</h3>
            <div className="mt-1.5 flex flex-wrap gap-2">
              {squad.filter((p) => p.role === r).map((p) => {
                const at = ids.indexOf(p.id);
                return <button key={p.id} aria-pressed={at >= 0} disabled={at < 0 && ids.length >= 12} onClick={() => toggle(p.id)} className={`min-h-11 rounded-xl px-3 text-sm font-semibold disabled:opacity-45 ${at === 11 ? 'bg-gold-300 text-night-950' : at >= 0 ? 'bg-slate-100 text-night-950' : 'bg-white/[0.07]'}`}>{p.name}{p.overseas && ' ✈'}<span className="ml-1.5 font-normal opacity-70">{at === 11 ? 'impact' : p.rating}</span></button>;
              })}
            </div>
          </div>
        ))}
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <button className="btn-primary min-h-11" disabled={wrong.length > 0} onClick={save}>Save team card</button>
          <button className="btn-ghost min-h-11" onClick={() => setIds(auto)}>Best 12 for me</button>
          <span role="status" className="text-sm text-gold-300">{saveError || wrong.join('. ')}</span>
        </div>
      </div>
      <canvas ref={canvas} className="w-full rounded-xl" role="img" aria-label={`Team card: ${list.map((p) => p.name).join(', ')}`} />
    </section>
  );
}
