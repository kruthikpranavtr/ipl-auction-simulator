import { Link } from 'react-router-dom';
import { DEFAULT_RULES, formatMoney } from '@ipl/shared';

const r = DEFAULT_RULES;
const sections = [
  { t: '1. Set up', b: `Pick Solo (you + 9 AI owners) or Friends (share a room code). Configure purse (default ${formatMoney(r.budget)}), squad size (${r.minSquad}–${r.maxSquad}), overseas cap (${r.maxOverseas}), role minimums, timers and increments. These are simulator rules — tweak them freely.` },
  { t: '2. The hammer', b: `Each player is presented at their base price with a ${r.bidTimerSec}s clock. Every valid bid tops the clock back up to at least ${r.bidResetSec}s. When the clock hits zero the player is SOLD to the highest bidder — or goes UNSOLD if nobody bid.` },
  { t: '3. Bidding rules', b: 'Bids must meet the minimum next bid (current bid + increment). You cannot outbid yourself, exceed your purse, break the overseas cap or go past the max squad size. The server always keeps enough purse aside so you can still complete your minimum squad at the lowest base price.' },
  { t: '4. Increments', b: `Below ₹1 Cr: +₹5 L · ₹1–2 Cr: +₹10 L · ₹2–5 Cr: +₹20 L · above ₹5 Cr: +₹25 L (default, configurable).` },
  { t: '5. Re-auction', b: 'Optionally, unsold players come back for a second round once the main list is finished.' },
  { t: 'Mega auction retentions', b: 'Before a mega auction each team may keep up to 6 players of its squad: at most 5 capped and 2 uncapped. The 1st to 5th capped player cost ₹18, 14, 11, 18 and 14 Cr, an uncapped player ₹4 Cr, taken from the ₹120 Cr purse. These are the rules of the last IPL mega auction.' },
  { t: 'Right to match (RTM)', b: 'Every retention place you leave free is one RTM card. When a player of your old squad is up, press RTM next to the Bid button. If another team wins him, your card is used. If you did not press it, you are asked after the hammer. When you use a card, that team may raise its bid once, to any amount. Then you pay that price and get him back, or you let him go. With 5 capped players kept, a card works only for an uncapped player, and the other way round after 2 uncapped players.' },
  { t: 'Hosting (10+1)', b: 'In a friends room the host can choose “I only host”. Ten friends own the teams and the host runs the auction: choose the set, bring in each player, give more time and bring down the hammer.' },
  { t: '6. Scoring', b: 'Team strength = best-XI rating (1 keeper, 5 bowling options, max 4 overseas) + bench depth + role balance. The results page ranks every franchise and highlights the best-balanced squad.' },
  { t: 'Multiplayer', b: 'Every bid is validated on the server, so simultaneous bids are resolved fairly — the first valid one wins. If you drop out, rejoining restores the live state; after a grace period an AI autopilot can bid for your team until you return.' },
  { t: 'Strategy', b: 'Watch the purse strip: rivals with deep pockets late in the auction are dangerous. Fill scarce roles (keepers!) early, and don\'t blow your purse on the marquee set.' },
];

export default function HowToPlay() {
  return (
    <div className="mx-auto max-w-4xl">
      <h1 className="font-display text-4xl uppercase">How to <span className="text-gold-grad">play</span></h1>
      <div className="mt-8 grid gap-4 sm:grid-cols-2">
        {sections.map((s) => (
          <div key={s.t} className="panel p-5">
            <h2 className="font-display text-xl uppercase text-gold-300">{s.t}</h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-300">{s.b}</p>
          </div>
        ))}
      </div>
      <div className="mt-8 flex gap-3">
        <Link to="/new" className="btn-primary">Start an auction</Link>
        <Link to="/players" className="btn-ghost">Browse players</Link>
      </div>
    </div>
  );
}
