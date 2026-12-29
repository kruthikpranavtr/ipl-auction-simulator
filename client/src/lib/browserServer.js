/**
 * The public GitHub Pages site has no server. This file does the server's work for Solo mode inside
 * the browser, with the same auction and AI engine (shared/). Auctions are kept in localStorage.
 * Friends mode, accounts and the admin panel need the real server.
 */
import {
  AUCTION_STATUS, DEFAULT_TEAMS, FORMATS, ERR_MESSAGES, ROLES, aiTeams, closeLot, completeAuction, computeResults, computeTeamStats, createAuctionState,
  nominatePlayer, normalizeRules, openNextLot, pauseAuction, pickAiBid, placeBid, playOut, publicState, resumeAuction, skipLot, startAuction,
} from '@ipl/shared';
import csv from '../../../scripts/data/players-ipl2027.csv?raw';
import PHOTOS from '../../../scripts/data/player-photos.json';
import REAL from '../../../scripts/data/auction-2027.json';
import LIVE from '../../../scripts/data/live-2027.json';

const NEEDS_SERVER = 'This public page runs only in your browser. Friends mode, accounts and the admin panel need the server (see the project on GitHub).';
const KEEP = 8; // finished and paused auctions that stay on this device

// ---------- players ----------
const [head, ...lines] = csv.trim().split(/\r?\n/).map((line) => line.split(','));
const PLAYERS = lines.map((cells, i) => {
  const p = Object.fromEntries(head.map((name, k) => [name, cells[k] ?? '']));
  return {
    ...p, id: `p${i + 1}`, basePrice: Number(p.basePrice), rating: Number(p.rating), lastPrice: p.lastPrice ? Number(p.lastPrice) : undefined,
    available: p.available === 'true', overseas: p.nationality !== 'India', isDemo: true, photoUrl: '', photoCredit: '', photoSourceUrl: '', ...PHOTOS[p.name], stats: {},
    dataSource: 'IPL 2027 squads after the 16 December 2026 auction, from iplt20.com and Wikipedia. Ratings are simulator values.',
  };
});
// Daily news (scripts/update-data.mjs): players who are out, and their replacements
const OUT = new Map(LIVE.out.map((p) => [p.name, p]));
for (const p of PLAYERS) if (OUT.has(p.name)) Object.assign(p, { available: false, outReason: OUT.get(p.name).reason });
const AUCTION_DAY = PLAYERS.slice();
for (const p of LIVE.added) {
  if (!p.role || !p.nationality || OUT.has(p.name) || PLAYERS.some((x) => x.name === p.name)) continue;
  PLAYERS.push({
    id: `r-${p.name.toLowerCase().replace(/[^a-z]+/g, '-')}`, name: p.name, nationality: p.nationality, role: p.role, battingStyle: p.battingStyle, bowlingStyle: p.bowlingStyle, basePrice: p.price || 30, rating: p.rating,
    lastPrice: p.price || undefined, previousTeam: p.team, season: '2027', available: true, overseas: p.nationality !== 'India', isDemo: true, photoUrl: '', photoCredit: '', photoSourceUrl: '', ...PHOTOS[p.name], stats: {},
    replaces: p.replaces, dataSource: 'Replacement player, from Wikipedia. The rating is a simulator value.',
  });
}
export const DATA_DATE = LIVE.checkedAt;
export const PLAYER_COUNT = PLAYERS.filter((p) => p.available).length;
const PLAYER = Object.fromEntries(PLAYERS.map((p) => [p.id, p]));

// ---------- the real 2027 squads ----------
const SOLD = new Set(REAL.sold);
export const AUCTION_POOL = AUCTION_DAY.filter((p) => SOLD.has(p.name));
// Same order as DEFAULT_TEAMS: the simulator's Mumbai team starts with the players that MI kept, and so on.
export const SQUADS = [
  ['MI', 'Mumbai Indians'], ['CSK', 'Chennai Super Kings'], ['RCB', 'Royal Challengers Bengaluru'], ['KKR', 'Kolkata Knight Riders'], ['DC', 'Delhi Capitals'],
  ['PBKS', 'Punjab Kings'], ['RR', 'Rajasthan Royals'], ['SRH', 'Sunrisers Hyderabad'], ['GT', 'Gujarat Titans'], ['LSG', 'Lucknow Super Giants'],
].map(([code, name], i) => {
  const players = PLAYERS.filter((p) => p.previousTeam === code).map((p) => ({ ...p, isNew: SOLD.has(p.name) })).sort((a, b) => b.lastPrice - a.lastPrice);
  const auctionDay = players.filter((p) => !p.replaces);
  const kept = auctionDay.filter((p) => !p.isNew);
  const remaining = REAL.remaining[code]; // official figure: it is not always 130 crore minus the prices above
  const boughtFor = players.filter((p) => p.isNew).reduce((sum, p) => sum + p.lastPrice, 0);
  return { code, name, color: DEFAULT_TEAMS[i].color, players, kept, remaining, spent: REAL.purse - remaining, purseBefore: remaining + boughtFor, overseas: players.filter((p) => p.overseas).length };
});

function listPlayers({ q, role, nationality, overseas, available, team, minRating, sort = '-rating', page = 1, limit = 48 }) {
  const by = sort.replace('-', '');
  const direction = sort.startsWith('-') ? -1 : 1;
  const base = PLAYERS.filter((p) =>
    (!q || p.name.toLowerCase().includes(String(q).trim().toLowerCase())) && (!nationality || p.nationality === nationality) &&
    (!overseas || p.overseas === (overseas === 'true')) && (available === 'all' || p.available === (available !== 'false')) &&
    (!team || p.previousTeam === String(team).toUpperCase()) && (!minRating || p.rating >= Number(minRating)));
  const roleCounts = Object.fromEntries(ROLES.map((r) => [r, base.filter((p) => p.role === r).length]));
  const found = base.filter((p) => !role || p.role === role)
    .sort((a, b) => direction * (by === 'name' ? a.name.localeCompare(b.name) : a[by] - b[by]) || a.name.localeCompare(b.name));
  return { items: found.slice((page - 1) * limit, page * limit), total: found.length, page: Number(page), pages: Math.ceil(found.length / limit), nationalities: [...new Set(PLAYERS.map((p) => p.nationality))].sort(), roleCounts };
}
const catalog = (state) => Object.fromEntries(Object.values(state.players).map((p) => [p.id, { ...PLAYER[p.id], basePrice: p.basePrice }]));

// ---------- storage ----------
const memory = {};
function read(name, fallback) {
  try { return JSON.parse(localStorage.getItem(`ipl_${name}`)) ?? fallback; } catch { return memory[name] ?? fallback; }
}
function write(name, value) {
  memory[name] = value;
  try { localStorage.setItem(`ipl_${name}`, JSON.stringify(value)); } catch { /* blocked or full: kept until the page closes */ }
}
const auctions = Object.fromEntries(read('auctions', []).map((a) => {
  // An auction that was running when the page closed waits for its owner
  if (a.state.status === AUCTION_STATUS.RUNNING) {
    Object.assign(a.state, { status: AUCTION_STATUS.PAUSED, pausedRemainingMs: a.state.lot ? a.state.rules.bidTimerSec * 1000 : null, pausedNextLotMs: a.state.lot ? null : 0 });
  }
  return [a.id, a];
}));
const newest = () => Object.values(auctions).sort((a, b) => b.updatedAt - a.updatedAt);
function save(auction) {
  auction.updatedAt = Date.now();
  for (const old of newest().slice(KEEP)) if (old !== auction) delete auctions[old.id];
  write('auctions', newest());
}

// ---------- events to the page ----------
const listeners = new Map();
export const browserSocket = {
  connected: true,
  on(name, fn) { listeners.set(name, [...(listeners.get(name) || []), fn]); },
  off(name, fn) { listeners.set(name, (listeners.get(name) || []).filter((x) => x !== fn)); },
  emit(name, payload) { ask(name, payload); },
  disconnect() {},
};
const tell = (name, data) => (listeners.get(name) || []).forEach((fn) => fn(data));
const meta = (a) => ({ id: a.id, name: a.name, format: a.format || null, mode: 'solo', hostId: a.userId, roomCode: null });
const snapshot = (a) => JSON.parse(JSON.stringify({ auction: meta(a), ...publicState(a.state, Date.now()) }));

// ---------- the running auction (same steps as server/src/services/auctionManager.js) ----------
const timers = {};
const stop = () => Object.values(timers).forEach(clearTimeout);
const event = (type, data = {}) => tell('auction:event', { type, ...data, at: Date.now() });

function changed(a, keep = true) {
  tell('auction:state', snapshot(a));
  schedule(a);
  if (keep) save(a);
}
function schedule(a) {
  stop();
  const s = a.state;
  if (s.status !== AUCTION_STATUS.RUNNING) return;
  if (!s.lot) {
    timers.next = setTimeout(() => nextLot(a), Math.max(0, (s.nextLotAt ?? 0) - Date.now()));
    return;
  }
  timers.lot = setTimeout(() => endLot(a), Math.max(0, s.lot.endsAt - Date.now()) + 25);
  if (!aiTeams(s).length) return;
  const remaining = s.lot.endsAt - Date.now();
  let delay = 550 + Math.random() * 1050;
  if (remaining < delay + 300) {
    delay = remaining - 250 - Math.random() * 450; // a late bid
    if (delay <= 50) return;
  }
  const { version } = s;
  timers.ai = setTimeout(() => {
    if (s.version !== version || s.status !== AUCTION_STATUS.RUNNING) return;
    const pick = pickAiBid(s);
    if (pick) bid(a, pick.teamId, pick.amount, true);
  }, delay);
}
function bid(a, teamId, amount, isAI) {
  const r = placeBid(a.state, teamId, amount, Date.now(), { isAI });
  if (!r.ok) return { ok: false, error: r.error, message: ERR_MESSAGES[r.error] || r.error };
  event('bid', { teamId, amount, playerId: a.state.lot.playerId, lotNumber: a.state.lot.number, isAI });
  changed(a, false);
  return { ok: true, amount, teamId };
}
function endLot(a) {
  const s = a.state;
  if (s.status !== AUCTION_STATUS.RUNNING || !s.lot) return;
  if (Date.now() < s.lot.endsAt) { schedule(a); return; }
  const { result } = closeLot(s, Date.now());
  event(result.type, result);
  changed(a);
}
function nextLot(a) {
  const s = a.state;
  if (s.status !== AUCTION_STATUS.RUNNING || s.lot) return;
  const r = openNextLot(s, Date.now());
  if (r.type === 'completed') { finish(a); return; }
  event('lot', { playerId: r.lot.playerId, number: r.lot.number, phase: r.lot.phase });
  changed(a);
}
function finish(a) {
  stop();
  if (a.state.status !== AUCTION_STATUS.COMPLETED) completeAuction(a.state, Date.now());
  const winner = computeResults(a.state).rankings[0];
  a.winnerName = winner?.name || null;
  const user = read('user', null);
  if (user && !a.counted) {
    a.counted = true;
    user.stats.auctionsPlayed += 1;
    if (winner?.teamId === a.myTeamId) user.stats.auctionsWon += 1;
    write('user', user);
  }
  save(a);
  event('completed', { reason: a.state.completionReason });
  tell('auction:state', snapshot(a));
}

const CONTROL = {
  start: (a) => {
    const r = startAuction(a.state, Date.now());
    if (r.ok) {
      event('started');
      event('lot', { playerId: a.state.lot?.playerId, number: a.state.lot?.number });
    }
    return r;
  },
  pause: (a) => { const r = pauseAuction(a.state, Date.now()); if (r.ok) event('paused'); return r; },
  resume: (a) => { const r = resumeAuction(a.state, Date.now()); if (r.ok) event('resumed'); return r; },
  skip: (a) => { const r = skipLot(a.state, Date.now()); if (r.ok) event(r.result.type, r.result); return r; },
  playout: (a) => { const r = playOut(a.state, Date.now()); if (r.ok) finish(a); return r; },
  nominate: (a, { playerId }) => nominatePlayer(a.state, String(playerId)),
};

/** Answers what the page would send over Socket.IO. */
export async function ask(name, { auctionId, amount, action, ...rest } = {}) {
  const a = auctions[auctionId];
  if (!name.startsWith('auction:')) return { ok: false, error: 'NEEDS_SERVER', message: NEEDS_SERVER };
  if (!a) return { ok: false, error: 'NOT_FOUND', message: 'This auction is not saved on this device.' };
  const started = a.state.status !== AUCTION_STATUS.READY;
  if (name === 'auction:join') {
    return { ok: true, meta: { ...meta(a), status: a.state.status }, myTeamId: a.myTeamId, isHost: true, team: a.state.teams[a.myTeamId], state: started ? snapshot(a) : null, catalog: started ? catalog(a.state) : null, online: [a.userId] };
  }
  if (name === 'auction:leave') {
    // Nobody is there to bid: wait until the page is opened again
    if (CONTROL.pause(a).ok) { stop(); save(a); }
    return { ok: true };
  }
  if (name === 'auction:bid') return bid(a, a.myTeamId, Number(amount), false);
  if (action === 'end') {
    if (a.state.status === AUCTION_STATUS.COMPLETED) return { ok: false, message: 'Already completed' };
    completeAuction(a.state, Date.now(), 'Ended by host');
    finish(a);
    return { ok: true };
  }
  const r = CONTROL[action]?.(a, rest) || { ok: false, error: 'Unknown action' };
  if (r.ok && action !== 'playout') changed(a);
  return r.ok ? { ok: true } : { ok: false, error: r.error, message: ERR_MESSAGES[r.error] || r.error };
}

// ---------- requests ----------
const fail = (message, status = 400, code = 'BAD_REQUEST') => { throw Object.assign(new Error(message), { status, code }); };

function createAuction({ name, teams, rules: wanted, aiDifficulty = 'medium', userTeamIndex = 0, format }) {
  const user = read('user', null) || fail('Please enter a name first.', 401);
  let rules;
  try { rules = normalizeRules(wanted || {}); } catch (e) { fail(e.message); }
  const mini = format === 'mini';
  if (mini) rules = normalizeRules(FORMATS.mini.rules); // needs all ten squads
  const chosen = Array.from({ length: rules.teamCount }, (_, i) => teams?.[i] || DEFAULT_TEAMS[i]);
  if (new Set(chosen.map((t) => t.name.trim().toLowerCase())).size !== chosen.length) fail('Team names must be unique');
  const id = Date.now().toString(36);
  const state = createAuctionState({
    rules, seed: id,
    teams: chosen.map((t, i) => ({
      id: `${id}-${i}`, name: t.name.trim(), shortName: t.shortName.toUpperCase(), color: t.color || DEFAULT_TEAMS[i].color, ownerType: i === userTeamIndex ? 'human' : 'ai',
      ownerId: i === userTeamIndex ? user.id : null, ownerName: i === userTeamIndex ? user.name : t.ownerName || `AI (${aiDifficulty})`, aiDifficulty,
      ...(mini && { purse: SQUADS[i].purseBefore, retained: SQUADS[i].kept.map((p) => ({ player: p, price: p.lastPrice })) }),
    })),
    players: mini ? AUCTION_POOL : PLAYERS.filter((p) => p.available),
  });
  auctions[id] = { id, name: name.trim(), format: FORMATS[format] ? format : null, userId: user.id, myTeamId: `${id}-${userTeamIndex}`, createdAt: Date.now(), state };
  save(auctions[id]);
  return { auction: { id, name, mode: 'solo', status: state.status } };
}

export async function browserApi(path, { method = 'GET', body, query = {} } = {}) {
  if (path === '/auth/guest') {
    const user = { id: 'me', name: body.name.trim(), role: 'user', isGuest: true, stats: read('user', null)?.stats || { auctionsPlayed: 0, auctionsWon: 0 } };
    write('user', user);
    return { token: 'this-browser', user };
  }
  if (path === '/auth/me') return { user: read('user', null) || fail('Please enter a name first.', 401) };
  if (path === '/players' && method === 'GET') return listPlayers(query);
  if (path === '/auctions' && method === 'POST') return createAuction(body);
  if (path === '/auctions') return { items: newest().map((a) => ({ id: a.id, name: a.name, mode: 'solo', status: a.state.status, createdAt: a.createdAt, completedAt: a.state.completedAt, winnerName: a.winnerName || null, isHost: true })) };
  const id = path.match(/^\/auctions\/([^/]+)\/results$/)?.[1];
  if (!id) fail(NEEDS_SERVER, 501, 'NEEDS_SERVER');
  const a = auctions[id] || fail('This auction is not saved on this device.', 404);
  const s = a.state;
  return {
    auction: { id: a.id, name: a.name, mode: 'solo', status: s.status, completedAt: s.completedAt }, final: s.status === AUCTION_STATUS.COMPLETED, rules: s.rules, results: computeResults(s), myTeamId: a.myTeamId, format: a.format || null,
    teams: s.teamOrder.map((t) => ({ ...computeTeamStats(s.teams[t], s.players, s.rules), squad: s.teams[t].squad, aiDifficulty: s.teams[t].aiDifficulty })),
    unsold: Object.values(s.players).filter((p) => p.status === 'unsold').map((p) => p.id), catalog: catalog(s),
  };
}
