import { useState } from 'react';
import { formatMoney, getIncrement, maxBidFor, minNextBid, rtmActor, rtmCards } from '@ipl/shared';
import TeamCrest from './TeamCrest.jsx';

/** After the hammer: the former team may take its player back for the same price (right to match). */
export default function RtmPanel({ view, player, myTeamId, paused, still, answer }) {
  const { lot, teams, rules } = view;
  const { step, teamId } = lot.rtm;
  const former = teams[teamId];
  const bidder = teams[lot.highestBidder];
  const mine = rtmActor(view) === myTeamId;
  const price = formatMoney(lot.currentBid);
  const next = minNextBid(view);
  const max = maxBidFor(view, lot.highestBidder);
  const [own, setOwn] = useState('');
  const [sent, setSent] = useState(false);
  const off = paused || sent;
  const send = async (x) => { setSent(true); await answer(x); setSent(false); };

  const options = [];
  for (let i = 0, a = next; i < 7 && a <= max; i++, a += getIncrement(rules, a)) if ([0, 2, 6].includes(i)) options.push(a);
  const wanted = Math.round(Number(own) * 100);
  const valid = own !== '' && wanted >= next && wanted <= max;

  const text = {
    ask: mine ? `${bidder.name} won ${player.name} for ${price}. Do you want him back? If you use a card, they may raise once more.` : `${former.name} had ${player.name} before. They can use an RTM card.`,
    raise: mine ? `${former.name} used an RTM card. You can raise once, to any amount. They must then pay it or let him go. Without a raise they get him for ${price}.` : `${former.name} used an RTM card. ${bidder.name} may raise once.`,
    match: mine ? `${bidder.name} raised to ${price}. Pay it, or let him go.` : `${bidder.name} raised to ${price}. ${former.name} must match it or let him go.`,
  }[step];

  return (
    <section className={`panel-hi z-20 p-4 shadow-2xl sm:p-5 ${still ? 'shrink-0' : 'sticky bottom-[92px]'}`} aria-label="Right to match" aria-live="polite">
      <div className="flex items-center gap-3">
        <TeamCrest team={former} size={44} />
        <div className="min-w-0 flex-1">
          <h3 className="font-display text-xl font-semibold sm:text-2xl">Right to match</h3>
          <p className="text-sm text-slate-300">{former.shortName} has {rtmCards(view, teamId).total} card{rtmCards(view, teamId).total === 1 ? '' : 's'}</p>
        </div>
        <span className="font-display text-3xl font-bold text-gold-300">{price}</span>
      </div>
      <p className="mt-3 text-sm sm:text-base">{text}</p>

      {mine && step !== 'raise' && (
        <div className="mt-4 flex flex-wrap gap-3">
          <button className="btn-primary min-h-12 flex-1 whitespace-nowrap text-lg" disabled={off} onClick={() => send({ use: true })}>{step === 'ask' ? 'Use RTM card' : `Pay ${price}`}</button>
          <button className="btn-ghost min-h-12 flex-1 whitespace-nowrap text-lg" disabled={off} onClick={() => send({ use: false })}>Let him go</button>
        </div>
      )}
      {mine && step === 'raise' && (
        <div className="mt-4 space-y-3">
          <div className="flex flex-wrap gap-2">
            {options.map((a) => <button key={a} className="btn-primary min-h-12 flex-1 whitespace-nowrap" disabled={off} onClick={() => send({ amount: a })}>{formatMoney(a)}</button>)}
          </div>
          <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); if (valid) send({ amount: wanted }); }}>
            <input className="input min-h-12 min-w-0 flex-1" type="number" inputMode="decimal" step="0.05" min={next / 100} max={max / 100} placeholder="₹ crore" aria-label="Other amount in crore" value={own} onChange={(e) => setOwn(e.target.value)} />
            <button className="btn-ghost min-h-12" disabled={off || !valid}>Raise</button>
            <button type="button" className="btn-ghost min-h-12" disabled={off} onClick={() => send({ amount: 0 })}>Do not raise</button>
          </form>
        </div>
      )}
      {!mine && <p className="mt-2 text-sm text-gold-300">Waiting for {step === 'raise' ? bidder.name : former.name}</p>}
    </section>
  );
}
