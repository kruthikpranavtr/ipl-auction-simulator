import { ROLES } from './constants.js';

/**
 * Team analytics. `players` is a map id -> { role, rating, overseas, name }.
 * squad: [{ playerId, price }]
 */
export function computeTeamStats(team, players, rules) {
  const members = team.squad
    .map((s) => ({ ...players[s.playerId], price: s.price, playerId: s.playerId }))
    .filter((p) => p.role);
  const counts = { BAT: 0, BOWL: 0, AR: 0, WK: 0 };
  let overseas = 0;
  let spent = 0;
  let ratingSum = 0;
  for (const m of members) {
    counts[m.role] += 1;
    if (m.overseas) overseas += 1;
    spent += m.price;
    ratingSum += m.rating;
  }
  const avgRating = members.length ? ratingSum / members.length : 0;

  // Best XI: 1 WK, at least 5 bowling options (BOWL/AR), max 4 overseas, rest by rating
  const byRating = members.slice().sort((a, b) => b.rating - a.rating);
  const xi = [];
  let xiOverseas = 0;
  const take = (p) => {
    if (xi.includes(p) || xi.length >= 11) return false;
    if (p.overseas && xiOverseas >= 4) return false;
    xi.push(p);
    if (p.overseas) xiOverseas += 1;
    return true;
  };
  const wk = byRating.find((p) => p.role === 'WK' && (!p.overseas || xiOverseas < 4));
  if (wk) take(wk);
  let bowlOpts = 0;
  for (const p of byRating) {
    if (bowlOpts >= 5) break;
    if ((p.role === 'BOWL' || p.role === 'AR') && take(p)) bowlOpts += 1;
  }
  for (const p of byRating) take(p);
  const xiAvg = xi.reduce((s, p) => s + p.rating, 0) / 11; // missing slots count as 0
  const bench = byRating.filter((p) => !xi.includes(p)).slice(0, 4);
  const benchAvg = bench.length ? bench.reduce((s, p) => s + p.rating, 0) / 4 : 0;

  let roleMet = 0;
  let roleTotal = 0;
  for (const r of ROLES) {
    const need = rules.roleMin[r] || 0;
    roleTotal += need;
    roleMet += Math.min(need, counts[r]);
  }
  const balance = roleTotal ? roleMet / roleTotal : 1;
  const squadOk = members.length >= rules.minSquad;
  const strength = Math.round((xiAvg * 0.75 + benchAvg * 0.15 + balance * 10) * 10) / 10;
  const value = spent ? Math.round((ratingSum / (spent / 100)) * 10) / 10 : 0; // rating points per crore

  return {
    teamId: team.id,
    name: team.name,
    shortName: team.shortName,
    color: team.color,
    ownerName: team.ownerName,
    ownerType: team.ownerType,
    players: members.length,
    counts,
    overseas,
    spent,
    purse: team.purse,
    avgRating: Math.round(avgRating * 10) / 10,
    xiAvg: Math.round(xiAvg * 10) / 10,
    benchAvg: Math.round(benchAvg * 10) / 10,
    balance: Math.round(balance * 100),
    squadComplete: squadOk,
    requirementsMet: squadOk && balance === 1,
    strength,
    valuePerCrore: value,
    bestXI: xi.map((p) => p.playerId),
  };
}

/** Full results summary for a finished (or in-progress) auction state. */
export function computeResults(state) {
  const teams = state.teamOrder.map((id) => computeTeamStats(state.teams[id], state.players, state.rules));
  const rankings = teams
    .slice()
    .sort((a, b) => b.strength - a.strength || b.avgRating - a.avgRating)
    .map((t, i) => ({ rank: i + 1, ...t }));
  const sold = state.sold.slice();
  const byPrice = sold.slice().sort((a, b) => b.price - a.price);
  const describe = (s) =>
    s && { ...s, playerName: state.players[s.playerId]?.name, teamName: state.teams[s.teamId]?.name };
  const bestBalanced = teams
    .slice()
    .sort((a, b) => b.balance - a.balance || b.strength - a.strength)[0];
  const distribution = { BAT: 0, BOWL: 0, AR: 0, WK: 0 };
  for (const s of sold) distribution[state.players[s.playerId].role] += 1;
  return {
    rankings,
    bestBalanced: bestBalanced ? { teamId: bestBalanced.teamId, name: bestBalanced.name, balance: bestBalanced.balance } : null,
    highestPriced: describe(byPrice[0]) || null,
    lowestPriced: describe(byPrice[byPrice.length - 1]) || null,
    topBuys: byPrice.slice(0, 10).map(describe),
    totalSpent: sold.reduce((s, x) => s + x.price, 0),
    playersSold: sold.length,
    playersUnsold: Object.values(state.players).filter((p) => p.status === 'unsold').length,
    distribution,
  };
}
