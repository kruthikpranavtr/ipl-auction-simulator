/**
 * Retentions before a mega auction, with the rules of the last IPL mega auction (2025 season):
 * up to 6 players, at most 5 capped and at most 2 uncapped. Money is in lakhs.
 * Places that stay free are right-to-match cards in the auction (see engine.js).
 */
export const RETENTION = { max: 6, maxCapped: 5, maxUncapped: 2, slabs: [1800, 1400, 1100, 1800, 1400], uncappedPrice: 400 };

/** Prices the players in the order they were picked. players: [{ capped }] Returns { ok, error?, kept: [{ player, price }], cost }. */
export function priceRetentions(players) {
  let capped = 0;
  let uncapped = 0;
  const kept = players.map((player) => ({ player, price: player.capped ? RETENTION.slabs[capped++] ?? 0 : (uncapped++, RETENTION.uncappedPrice) }));
  const cost = kept.reduce((sum, k) => sum + k.price, 0);
  const error = new Set(players.map((p) => p.id)).size !== players.length ? 'A player can be kept only once'
    : players.length > RETENTION.max ? `You can keep at most ${RETENTION.max} players`
      : capped > RETENTION.maxCapped ? `You can keep at most ${RETENTION.maxCapped} capped players`
        : uncapped > RETENTION.maxUncapped ? `You can keep at most ${RETENTION.maxUncapped} uncapped players` : null;
  return { ok: !error, error, kept, cost };
}

// How good a capped player must be to be worth the 1st, 2nd ... price
const WORTH = [82, 81, 79, 86, 84];
/** What an AI owner keeps. */
export function aiRetentions(squad) {
  const best = squad.slice().sort((a, b) => b.rating - a.rating || (b.lastPrice || 0) - (a.lastPrice || 0));
  const capped = [];
  for (const p of best.filter((x) => x.capped)) {
    if (capped.length >= RETENTION.maxCapped || p.rating < WORTH[capped.length]) break;
    capped.push(p);
  }
  const uncapped = best.filter((p) => !p.capped && p.rating >= 75).slice(0, Math.min(RETENTION.maxUncapped, RETENTION.max - capped.length));
  return [...capped, ...uncapped];
}
