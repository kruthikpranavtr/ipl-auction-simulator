/**
 * The public site has no server. This file does the server's work inside the browser, with the same auction
 * and AI engine (shared/). Auctions are kept in localStorage. In Friends mode the host's browser is the
 * server for everybody in the room (see peer.js). Accounts and the admin panel need the real server.
 */
import {
  AUCTION_STATUS, DEFAULT_TEAMS, aiRetentions, aiRtmAnswer, answerRtm, planRtm, rtmActor, nominateSet, priceRetentions, FORMATS, ERR_MESSAGES, ROLES, aiTeams, closeLot, completeAuction, computeResults, computeTeamStats, createAuctionState,
  nominatePlayer, normalizeRules, openNextLot, pauseAuction, pickAiBid, placeBid, playOut, publicState, resumeAuction, skipLot, startAuction, bowlingType } from '@ipl/shared';
import { joinRoom, openRoom } from './peer.js';
import { fingerprint, newHostKey, roomKey } from './secure.js';
import csv from '../../../scripts/data/players-ipl2027.csv?raw';
import PHOTOS from '../../../scripts/data/player-photos.json';
import REAL from '../../../scripts/data/auction-2027.json';
import CAPPED from '../../../scripts/data/capped-india.json';
import LIVE from '../../../scripts/data/live-2027.json';

const NEEDS_SERVER = 'This public page runs only in your browser. Accounts and the admin panel need the server (see the project on GitHub).';
const KEEP = 8; // finished and paused auctions that stay on this device

// ---------- players ----------
// Own photos: files in client/src/players/, named like the player ("Sanju Samson.jpg")
const plain = (name) => name.toLowerCase().normalize('NFD').replace(/[^a-z]/g, '');
const OWN = Object.fromEntries(Object.entries(import.meta.glob('../players/*.{jpg,jpeg,png,webp}', { eager: true, query: '?url', import: 'default' })).map(([file, url]) => [plain(file.split('/').pop().replace(/\.\w+$/, '')), url]));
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
for (const p of PLAYERS) if (OWN[plain(p.name)]) Object.assign(p, { photoUrl: OWN[plain(p.name)], photoCredit: '', photoSourceUrl: '' });
// Capped or not decides what a retention costs
for (const p of PLAYERS) p.capped = p.overseas || CAPPED.names.includes(p.name);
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

function listPlayers({ q, role, bowling, nationality, overseas, available, team, minRating, sort = '-rating', page = 1, limit = 48 }) {
  const by = sort.replace('-', '');
  const direction = sort.startsWith('-') ? -1 : 1;
  const base = PLAYERS.filter((p) =>
    (!q || p.name.toLowerCase().includes(String(q).trim().toLowerCase())) && (!nationality || p.nationality === nationality) &&
    (!overseas || p.overseas === (overseas === 'true')) && (available === 'all' || p.available === (available !== 'false')) &&
    (!bowling || (['BOWL', 'AR'].includes(p.role) && (bowlingType(p.bowlingStyle) === 'spin') === (bowling === 'spin'))) &&
    (!team || p.previousTeam === String(team).toUpperCase()) && (!minRating || p.rating >= Number(minRating)));
  const roleCounts = Object.fromEntries(ROLES.map((r) => [r, base.filter((p) => p.role === r).length]));
  const found = base.filter((p) => !role || p.role === role)
    .sort((a, b) => direction * (by === 'name' ? a.name.localeCompare(b.name) : a[by] - b[by]) || a.name.localeCompare(b.name));
  return { items: found.slice((page - 1) * limit, page * limit), total: found.length, page: Number(page), pages: Math.ceil(found.length / limit), nationalities: [...new Set(PLAYERS.map((p) => p.nationality))].sort(), roleCounts };
}
const catalog = (state) => Object.fromEntries(Object.values(state.players).map((p) => [p.id, { ...PLAYER[p.id], basePrice: p.basePrice, set: p.set, formerTeam: p.formerTeam }]));

// ---------- storage ----------
const memory = {};
function read(name, fallback) {
  try { return JSON.parse(localStorage.getItem(`ipl_${name}`)) ?? fallback; } catch { return memory[name] ?? fallback; }
}
function write(name, value) {
  memory[name] = value;
  try { localStorage.setItem(`ipl_${name}`, JSON.stringify(value)); } catch { /* blocked or full: kept until the page closes */ }
}
const random = (n, from = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789') => Array.from(crypto.getRandomValues(new Uint8Array(n)), (x) => from[x % from.length]).join('');
/** The player on this device. The key proves to a host that he is the same person when he comes back. */
function whoAmI() {
  const user = read('user', null);
  if (user && !user.key) write('user', Object.assign(user, { id: `u-${random(10)}`, key: random(24) }));
  return user;
}
const auctions = Object.fromEntries(read('auctions', []).map((a) => {
  // An auction that was running when the page closed waits for its owner
  if (a.state?.status === AUCTION_STATUS.RUNNING) {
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
const meta = (a) => ({ id: a.id, name: a.name, format: a.format || null, mode: a.room ? 'friends' : 'solo', hostId: a.userId, hostOnly: Boolean(a.hostOnly), roomCode: a.room?.code || null, retention: retentionOf(a) });
const snapshot = (a) => JSON.parse(JSON.stringify({ auction: meta(a), ...publicState(a.state, Date.now()) }));

// ---------- the running auction (same steps as server/src/services/auctionManager.js) ----------
const timers = {};
const stop = () => Object.values(timers).forEach(clearTimeout);
/** To this page, and to the friends when this browser hosts the room. */
const all = (a, name, data) => { tell(name, data); hosted.get(a.room?.code)?.send(name, data); };
const event = (a, type, data = {}) => all(a, 'auction:event', { type, ...data, at: Date.now() });

function changed(a, keep = true) {
  all(a, 'auction:state', snapshot(a));
  schedule(a);
  if (keep) save(a);
}
function schedule(a) {
  stop();
  const s = a.state;
  if (s.status !== AUCTION_STATUS.RUNNING) return;
  if (!s.lot) {
    if (s.rules.hostPicks) return; // the host brings in the next player
    timers.next = setTimeout(() => nextLot(a), Math.max(0, (s.nextLotAt ?? 0) - Date.now()));
    return;
  }
  timers.lot = setTimeout(() => endLot(a), Math.max(0, s.lot.endsAt - Date.now()) + 25);
  if (s.lot.rtm) {
    // Give the others a moment to read what is going on
    if (aiTeams(s).includes(rtmActor(s))) { const { version } = s; timers.ai = setTimeout(() => { if (s.version === version) rtm(a, rtmActor(s), aiRtmAnswer(s)); }, 2200 + Math.random() * 1300); }
    return;
  }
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
  event(a, 'bid', { teamId, amount, playerId: a.state.lot.playerId, lotNumber: a.state.lot.number, isAI });
  changed(a, false);
  return { ok: true, amount, teamId };
}
function endLot(a) {
  const s = a.state;
  if (s.status !== AUCTION_STATUS.RUNNING || !s.lot) return;
  if (Date.now() < s.lot.endsAt) { schedule(a); return; }
  const { result } = closeLot(s, Date.now());
  event(a, result.type, result);
  changed(a);
}
/** An answer in a right-to-match decision. */
function rtm(a, teamId, { use, amount, plan } = {}) {
  if (plan !== undefined) {
    const p = planRtm(a.state, teamId, plan === true);
    if (p.ok) save(a);
    return p.ok ? p : no(p.message || ERR_MESSAGES[p.error], p.error);
  }
  const r = answerRtm(a.state, teamId, { use: use === true, amount: Number(amount) || 0 }, Date.now());
  if (!r.ok) return no(ERR_MESSAGES[r.error] || r.error, r.error);
  event(a, r.result.type, r.result);
  changed(a);
  return { ok: true };
}
function nextLot(a) {
  const s = a.state;
  if (s.status !== AUCTION_STATUS.RUNNING || s.lot) return;
  const r = openNextLot(s, Date.now());
  if (r.type === 'completed') { finish(a); return; }
  event(a, 'lot', { playerId: r.lot.playerId, number: r.lot.number, phase: r.lot.phase });
  changed(a);
}
function finish(a) {
  stop();
  if (a.state.status !== AUCTION_STATUS.COMPLETED) completeAuction(a.state, Date.now());
  const winner = computeResults(a.state).rankings[0];
  a.winnerName = winner?.name || null;
  const user = whoAmI();
  if (user && !a.counted) {
    a.counted = true;
    user.stats.auctionsPlayed += 1;
    if (winner?.teamId === a.myTeamId) user.stats.auctionsWon += 1;
    write('user', user);
  }
  save(a);
  event(a, 'completed', { reason: a.state.completionReason });
  all(a, 'auction:state', snapshot(a));
}

const CONTROL = {
  start: (a) => {
    const r = startAuction(a.state, Date.now());
    if (r.ok) {
      event(a, 'started');
      event(a, 'lot', { playerId: a.state.lot?.playerId, number: a.state.lot?.number });
    }
    return r;
  },
  pause: (a) => { const r = pauseAuction(a.state, Date.now()); if (r.ok) event(a, 'paused'); return r; },
  resume: (a) => { const r = resumeAuction(a.state, Date.now()); if (r.ok) event(a, 'resumed'); return r; },
  skip: (a) => { const r = skipLot(a.state, Date.now()); if (r.ok) event(a, r.result.type, r.result); return r; },
  playout: (a) => { const r = playOut(a.state, Date.now()); if (r.ok) finish(a); return r; },
  nominate: (a, { playerId }) => nominatePlayer(a.state, String(playerId)),
  // The rest is for a host without a team, who runs the auction (10+1)
  set: (a, { set }) => nominateSet(a.state, set),
  next: (a, { playerId }) => {
    if (a.state.status !== AUCTION_STATUS.RUNNING) return { ok: false, error: 'Resume the auction first' };
    if (a.state.lot) return { ok: false, error: 'Finish this player first' };
    const r = playerId ? nominatePlayer(a.state, String(playerId)) : { ok: true };
    if (r.ok) nextLot(a);
    return r;
  },
  hammer: (a) => {
    if (a.state.status !== AUCTION_STATUS.RUNNING || !a.state.lot) return { ok: false, error: 'No player is under the hammer' };
    if (a.state.lot.rtm) return { ok: false, error: 'Wait for the right-to-match decision' };
    a.state.lot.endsAt = Date.now();
    endLot(a);
    return { ok: true };
  },
  time: (a) => {
    const { lot } = a.state;
    if (a.state.status !== AUCTION_STATUS.RUNNING || !lot) return { ok: false, error: 'No player is under the hammer' };
    lot.endsAt = Math.min(lot.endsAt + 10000, Date.now() + 120000);
    a.state.version += 1;
    return { ok: true };
  },
  auto: (a, { on }) => {
    a.state.rules.hostPicks = !on;
    if (!a.state.lot) a.state.nextLotAt = on ? Date.now() + 1000 : null;
    a.state.version += 1;
    return { ok: true };
  },
};

// ---------- retentions before a mega auction ----------
/** The real 2027 squad behind a simulator team. */
export const squadOf = (team) => (SQUADS[DEFAULT_TEAMS.findIndex((t) => t.shortName === team.shortName)]?.players || []).filter((p) => p.available).map((p) => PLAYER[p.id]);
/** What the page must know while owners choose; null when there is nothing to choose. */
const retentionOf = (a) => (a.retention && (!a.state || a.state.status === AUCTION_STATUS.READY)
  ? { teams: a.teams.map((t) => ({ id: t.id, name: t.name, shortName: t.shortName, color: t.color, ownerName: t.ownerName, human: t.ownerType === 'human', done: Boolean(a.retention[t.id]) })) } : null);
function retain(a, team, ids) {
  if (!retentionOf(a)) return no('Retentions are closed');
  if (!team) return no(ERR_MESSAGES.UNKNOWN_TEAM);
  const squad = squadOf(team);
  const players = Array.isArray(ids) && ids.length <= 10 ? ids.map((id) => squad.find((p) => p.id === id)) : [];
  if (players.includes(undefined)) return no('This player is not in your squad');
  const r = priceRetentions(players);
  if (!r.ok) return no(r.error);
  a.retention[team.id] = players.map((p) => p.id);
  save(a);
  all(a, 'auction:retention', { auctionId: a.id, retention: retentionOf(a) });
  return { ok: true };
}
/** Makes the engine state and brings in the first player. */
function launch(a) {
  if (a.retention || !a.state) a.state = stateOf(a);
  CONTROL.start(a);
  changed(a);
  if (a.room) for (const p of a.room.people) if (p.id !== a.userId && !online(a).includes(p.id)) leftBy(a, p.id);
}

// ---------- friends: rooms hosted by this browser ----------
const hosted = new Map(); // code -> open room
const away = new Map(); // user id -> timer until the AI takes over
const no = (message, error = 'ERROR') => ({ ok: false, error, message });
const roomOf = (code) => Object.values(auctions).find((a) => a.room?.code === code);
const online = (a) => (a.room ? [...(here.has(a.id) ? [a.userId] : []), ...(hosted.get(a.room.code)?.online() || [])] : [a.userId]);
const here = new Set(); // rooms that the host has open

const seats = (a) => a.teams.length + (a.hostOnly ? 1 : 0); // 10+1: a host without a team
function roomState(a) {
  const on = online(a);
  return {
    id: a.id, code: a.room.code, print: a.room.print, format: a.format, status: a.room.status, auctionId: a.id, name: a.name, hostId: a.userId, rules: a.rules, aiDifficulty: a.aiDifficulty, maxParticipants: seats(a), hostOnly: Boolean(a.hostOnly),
    participants: a.room.people.map((p) => ({ userId: p.id, name: p.name, teamId: a.teams.find((t) => t.ownerId === p.id)?.id || null, ready: p.ready, connected: on.includes(p.id) })), teams: a.teams,
  };
}
const roomChanged = (a) => { save(a); all(a, 'room:state', roomState(a)); };
function autoPilot(a, userId, on) {
  const team = a.state && Object.values(a.state.teams).find((t) => t.ownerId === userId);
  if (!team || (on && !a.rules.aiTakeoverOnDisconnect) || Boolean(team.autoPilot) === on || a.state.status === AUCTION_STATUS.COMPLETED) return;
  team.autoPilot = on;
  a.state.version += 1;
  event(a, 'autopilot', { teamId: team.id, on });
  if (a.state.status === AUCTION_STATUS.RUNNING) changed(a);
  else { all(a, 'auction:state', snapshot(a)); save(a); } // must not touch the clock of another open auction
}
function presence(a) {
  all(a, 'auction:presence', { online: online(a) });
  if (a.room.status === 'lobby') all(a, 'room:state', roomState(a));
}
function leftBy(a, id) {
  clearTimeout(away.get(id));
  if (a.state) away.set(id, setTimeout(() => autoPilot(a, id, true), a.rules.disconnectGraceSec * 1000));
}
/** Makes this browser reachable for the friends. Resolves to false when the code is taken. */
const opening = new Map();
function host(a, retry) {
  const { code } = a.room;
  if (hosted.has(code)) return true;
  if (!opening.has(code)) opening.set(code, openHost(a, retry).finally(() => opening.delete(code)));
  return opening.get(code);
}
async function openHost(a, retry) {
  const { code } = a.room;
  a.room.hostKey ??= await newHostKey();
  a.room.print = await fingerprint(a.room.hostKey.pub);
  const room = await openRoom(code, {
    retry, hostKey: a.room.hostKey,
    hello: ({ id, key, name }) => {
      if (typeof id !== 'string' || !/^u-\w{6,20}$/.test(id) || typeof key !== 'string' || key.length < 40 || key.length > 60 || id === a.userId) return no('Please enter your name again');
      const known = a.room.people.find((p) => p.id === id);
      if (known && known.key !== key) return no('This place belongs to somebody else');
      if (!known) {
        if (a.room.status !== 'lobby') return no('This auction has already started', 'ROOM_STARTED');
        if (a.room.people.length >= seats(a)) return no('The room is full', 'ROOM_FULL');
        a.room.people.push({ id, key, name: String(name || 'Friend').trim().slice(0, 40) || 'Friend', ready: false });
        save(a);
      }
      leftBy(a, id); // connected, but he is back only when his page joins the auction
      setTimeout(() => presence(a), 0);
      return { ok: true };
    },
    onRequest: (id, name, payload) => serve(a, id, name, payload),
    onGone: (id) => {
      presence(a);
      leftBy(a, id);
    },
  });
  if (!room) return false;
  hosted.set(code, room);
  return true;
}
async function createRoom(input) {
  const user = whoAmI() || fail('Please enter a name first.', 401);
  for (let i = 0; i < 5; i++) {
    const code = random(6);
    const a = newAuction(input, `f-${code}`, user);
    a.room = { code, status: 'lobby', people: [{ id: user.id, name: user.name, ready: true }] };
    if (await host(a)) {
      if (input.userTeamIndex !== undefined) serve(a, user.id, 'room:claimTeam', { teamId: a.teams[input.userTeamIndex].id });
      auctions[a.id] = a;
      save(a);
      return { room: roomState(a) };
    }
  }
  return fail('Could not open a room. Please try again.');
}
const teamView = (a, team) => (team ? a.state?.teams[team.id] || { ...team, squad: [] } : undefined);
/** One answer for everybody in the room, the host included. */
function serve(a, userId, name, payload) {
  const isHost = userId === a.userId;
  const person = a.room.people.find((p) => p.id === userId);
  if (!person) return no('Join the room first');
  const open = a.room.status === 'lobby';
  if (name === 'room:join') { if (isHost) { here.add(a.id); presence(a); } return { ok: true, room: roomState(a) }; }
  if (name === 'auction:join') {
    if (isHost) here.add(a.id);
    else { clearTimeout(away.get(userId)); autoPilot(a, userId, false); }
    presence(a);
    return { ok: true, meta: { ...meta(a), status: a.state?.status || 'ready' }, myTeamId: a.teams.find((t) => t.ownerId === userId)?.id || null, isHost, team: teamView(a, a.teams.find((t) => t.ownerId === userId)), kept: a.retention?.[a.teams.find((t) => t.ownerId === userId)?.id] || null, state: a.state ? snapshot(a) : null, catalog: a.state ? catalog(a.state) : null, online: online(a) };
  }
  if (name === 'auction:results') return a.state ? { ok: true, results: resultsOf(a) } : no('The auction has not started');
  if (name === 'auction:leave') {
    if (isHost) { here.delete(a.id); if (a.state && CONTROL.pause(a).ok) changed(a); presence(a); } else leftBy(a, userId);
    return { ok: true };
  }
  if (name === 'auction:retain') return retain(a, a.teams.find((t) => t.ownerId === userId), payload.playerIds);
  if (name === 'auction:rtm') {
    const team = a.state && Object.values(a.state.teams).find((t) => t.ownerId === userId);
    return team ? rtm(a, team.id, payload) : no(ERR_MESSAGES.UNKNOWN_TEAM);
  }
  if (name === 'auction:bid') {
    const team = a.state && Object.values(a.state.teams).find((t) => t.ownerId === userId);
    return team ? bid(a, team.id, Number(payload.amount), false) : no(ERR_MESSAGES.UNKNOWN_TEAM);
  }
  if (name === 'auction:control') {
    if (!isHost) return no('Only the host can control the auction');
    if (payload.action === 'start') {
      if (a.room.status !== 'live' || a.state) return no('The auction has already started');
      launch(a);
      return { ok: true };
    }
    if (!a.state) return no('The auction has not started');
    if (['skip', 'playout'].includes(payload.action)) return no('Not in Friends mode');
    if (['set', 'next', 'hammer', 'time', 'auto'].includes(payload.action) && !a.hostOnly) return no('Only a host without a team can do this');
    return control(a, payload.action, payload);
  }
  if (!open) return no('The auction has already started');
  if (name === 'room:claimTeam') {
    const team = a.teams.find((t) => t.id === payload.teamId);
    if (!team) return no('Unknown team');
    if (isHost && a.hostOnly) return no('You only host this auction. Switch to “I also play” to take a team.');
    if (team.ownerId && team.ownerId !== userId) return no('That team is already taken');
    for (const t of a.teams) if (t.ownerId === userId) Object.assign(t, { ownerId: null, ownerType: 'ai', ownerName: `AI (${t.aiDifficulty})` });
    Object.assign(team, { ownerId: userId, ownerType: 'human', ownerName: person.name });
    if (!isHost) person.ready = false;
  } else if (name === 'room:ready') {
    if (!a.teams.some((t) => t.ownerId === userId)) return no('Pick a team first');
    person.ready = Boolean(payload.ready);
  } else if (name === 'room:leave') {
    if (isHost) return no('The host cannot leave the lobby');
    for (const t of a.teams) if (t.ownerId === userId) Object.assign(t, { ownerId: null, ownerType: 'ai', ownerName: `AI (${t.aiDifficulty})` });
    a.room.people = a.room.people.filter((p) => p !== person);
  } else if (['room:updateTeam', 'room:start', 'room:settings'].includes(name)) {
    if (!isHost) return no('Only the host can do this');
    if (name === 'room:settings') {
      if (!payload.hostOnly && a.room.people.length > a.teams.length) return no('All places are taken');
      a.hostOnly = Boolean(payload.hostOnly);
      if (a.hostOnly) for (const t of a.teams) if (t.ownerId === userId) Object.assign(t, { ownerId: null, ownerType: 'ai', ownerName: `AI (${t.aiDifficulty})` });
    } else
    if (name === 'room:updateTeam') {
      const team = a.teams.find((t) => t.id === payload.teamId);
      if (team && !team.ownerId && ['easy', 'medium', 'hard'].includes(payload.patch?.aiDifficulty)) Object.assign(team, { aiDifficulty: payload.patch.aiDifficulty, ownerName: `AI (${payload.patch.aiDifficulty})` });
    } else {
      const late = a.room.people.filter((p) => p.id !== userId && !p.ready && a.teams.some((t) => t.ownerId === p.id));
      if (late.length && !payload.force) return no(`Waiting for ${late.map((p) => p.name).join(', ')}`, 'NOT_READY');
      a.room.status = 'live';
      a.myTeamId = a.teams.find((t) => t.ownerId === userId)?.id;
      if (!a.retention) launch(a); // otherwise the owners first choose who they keep
      all(a, 'room:started', { auctionId: a.id });
    }
  } else return no('Unknown request');
  roomChanged(a);
  return { ok: true, auctionId: a.id };
}

// ---------- friends: a room in somebody else's browser ----------
/** What a host sends is shown on this page, so take only what is needed: no links, pictures or styles of his choice. */
function clean(data, code) {
  const walk = (x) => {
    if (!x || typeof x !== 'object') return x;
    for (const [k, v] of Object.entries(x)) {
      if (k === 'color') x[k] = /^#[0-9a-f]{6}$/i.test(v) ? v : '#475569';
      else if (k === 'auctionId') x[k] = `f-${code}`;
      else if (['name', 'shortName', 'ownerName', 'message', 'set', 'teamName', 'playerName', 'code', 'completionReason'].includes(k)) x[k] = v == null ? v : String(v).slice(0, 200);
      else walk(v);
    }
    return x;
  };
  const catalogs = [data, data?.results].filter((x) => x?.catalog && typeof x.catalog === 'object');
  for (const x of catalogs) {
    x.catalog = Object.fromEntries(Object.entries(x.catalog).map(([id, p]) => [id, {
      ...(PLAYER[id] || { id, name: String(p?.name).slice(0, 60), role: ROLES.includes(p?.role) ? p.role : 'BAT', nationality: String(p?.nationality).slice(0, 40), overseas: Boolean(p?.overseas), rating: Number(p?.rating) || 50, stats: {} }),
      formerTeam: p?.formerTeam ? String(p.formerTeam).slice(0, 40) : undefined, basePrice: Number(p?.basePrice) || 0, set: String(p?.set || '').slice(0, 40),
    }]));
  }
  return walk(data);
}
const FROM_HOST = ['room:state', 'room:started', 'auction:state', 'auction:event', 'auction:presence', 'auction:retention'];
let guest = null; // { code, room }
function visit(code, host) {
  if (guest?.code === code) return guest.room;
  if (!/^[A-Z2-9]{6}$/.test(code)) return { request: async () => no('This is not a room code'), close() {} };
  guest?.room.close();
  // The invite link names the host; without it, the host of the first visit counts
  const pins = read('hosts', {});
  const room = joinRoom(code, {
    host: /^[A-Z2-9]{12}$/.test(host || '') ? host : pins[code],
    onHost: (print) => { if (pins[code] !== print) write('hosts', Object.fromEntries([[code, print], ...Object.entries(pins).filter(([k]) => k !== code)].slice(0, 20))); },
    me: async () => { const { id, key, name } = whoAmI() || {}; return { id, key: await roomKey(key, code), name }; },
    onLink: (on) => tell(on ? 'connect' : 'disconnect'),
    onEvent: (name, raw) => {
      if (!FROM_HOST.includes(name)) return;
      const data = clean(raw, code);
      tell(name, data);
      if (name === 'auction:event' && data.type === 'completed') friendResults(`f-${code}`).catch(() => {});
    },
  });
  const { request } = room;
  room.request = async (name, payload) => clean(await request(name, payload), code);
  guest = { code, room };
  return room;
}
/** Results of an auction that a friend hosted. Kept here too, because the host may close his page. */
async function friendResults(id) {
  const saved = read('friend_results', []);
  const old = saved.find((r) => r.auction.id === id);
  if (old?.final) return old;
  const r = await visit(id.slice(2)).request('auction:results', {});
  if (!r.ok) fail(r.message, 404);
  if (!Array.isArray(r.results?.results?.rankings) || !Array.isArray(r.results.teams)) fail('The host sent results that cannot be read.');
  r.results.auction = { ...r.results.auction, id, name: String(r.results.auction?.name || 'Auction').slice(0, 60), mode: 'friends' };
  if (r.results.final) {
    write('friend_results', [r.results, ...saved.filter((x) => x.auction.id !== id)].slice(0, 4));
    const user = whoAmI();
    user.stats.auctionsPlayed += 1;
    if (r.results.results.rankings[0]?.ownerName === user.name && r.results.results.rankings[0]?.ownerType === 'human') user.stats.auctionsWon += 1;
    write('user', user);
  }
  return r.results;
}

function control(a, action, extra) {
  if (action === 'start') {
    if (a.state?.status !== AUCTION_STATUS.READY) return no('The auction has already started');
    launch(a);
    return { ok: true };
  }
  if (action === 'end') {
    if (a.state.status === AUCTION_STATUS.COMPLETED) return no('Already completed');
    completeAuction(a.state, Date.now(), 'Ended by host');
    finish(a);
    return { ok: true };
  }
  const r = Object.hasOwn(CONTROL, action) ? CONTROL[action](a, extra) : { ok: false, error: 'Unknown action' };
  if (r.ok && !['playout', 'next', 'hammer'].includes(action)) changed(a);
  return r.ok ? { ok: true } : { ok: false, error: r.error, message: ERR_MESSAGES[r.error] || r.error };
}

/** Answers what the page would send over Socket.IO. */
export async function ask(name, payload = {}) {
  const { auctionId, amount, action, ...rest } = payload;
  const code = name.startsWith('room:') ? String(payload.code || '').toUpperCase() : String(auctionId).startsWith('f-') ? auctionId.slice(2) : null;
  if (code) {
    const mine = roomOf(code);
    if (!mine) {
      const { host: print, ...body } = payload;
      return visit(code, print).request(name, body);
    }
    if (mine.state?.status !== AUCTION_STATUS.COMPLETED && !name.endsWith(':leave')) {
      try { await host(mine, true); } catch (e) { return no(e.message); }
    }
    return serve(mine, mine.userId, name, payload);
  }
  const a = auctions[auctionId];
  if (!a) return no('This auction is not saved on this device.', 'NOT_FOUND');
  guest?.room.close(); // a friend's auction must not show its bids here
  guest = null;
  const started = a.state.status !== AUCTION_STATUS.READY;
  if (name === 'auction:join') {
    return { ok: true, meta: { ...meta(a), status: a.state.status }, myTeamId: a.myTeamId, isHost: true, team: a.state.teams[a.myTeamId], kept: a.retention?.[a.myTeamId] || null, state: started ? snapshot(a) : null, catalog: started ? catalog(a.state) : null, online: [a.userId] };
  }
  if (name === 'auction:leave') {
    // Nobody is there to bid: wait until the page is opened again
    if (CONTROL.pause(a).ok) { stop(); save(a); }
    return { ok: true };
  }
  if (name === 'auction:retain') return retain(a, a.teams.find((t) => t.id === a.myTeamId), payload.playerIds);
  if (name === 'auction:rtm') return rtm(a, a.myTeamId, payload);
  if (name === 'auction:bid') return bid(a, a.myTeamId, Number(amount), false);
  return control(a, action, rest);
}

// ---------- requests ----------
const fail = (message, status = 400, code = 'BAD_REQUEST') => { throw Object.assign(new Error(message), { status, code }); };

/** Rules and teams, checked. The engine state is made when the auction starts (stateOf). */
function newAuction({ name, teams, rules: wanted, aiDifficulty = 'medium', format }, id, user) {
  let rules;
  // The mini auction needs all ten squads
  try { rules = normalizeRules(format === 'mini' ? { ...FORMATS.mini.rules, bidTimerSec: wanted?.bidTimerSec, bidResetSec: wanted?.bidResetSec } : wanted || {}); } catch (e) { fail(e.message); }
  const chosen = Array.from({ length: rules.teamCount }, (_, i) => teams?.[i] || DEFAULT_TEAMS[i]);
  if (new Set(chosen.map((t) => t.name.trim().toLowerCase())).size !== chosen.length) fail('Team names must be unique');
  return {
    id, name: name.trim(), format: Object.hasOwn(FORMATS, format || '') ? format : null, userId: user.id, createdAt: Date.now(), rules, aiDifficulty, state: null, retention: format === 'mega' ? {} : null,
    teams: chosen.map((t, i) => ({ id: `${id}-${i}`, name: t.name.trim(), shortName: t.shortName.toUpperCase(), color: t.color || DEFAULT_TEAMS[i].color, ownerType: 'ai', ownerId: null, ownerName: t.ownerName || `AI (${aiDifficulty})`, aiDifficulty })),
  };
}
function stateOf({ id, rules, teams, format, retention, hostOnly }) {
  const mini = format === 'mini';
  // Teams of the AI, and owners who did not choose in time, keep what the AI thinks is right
  const keep = teams.map((t) => (retention ? priceRetentions(retention[t.id]?.map((p) => PLAYER[p]) || aiRetentions(squadOf(t))).kept : []));
  const gone = new Set(keep.flat().map((k) => k.player.id));
  const former = Object.fromEntries(retention ? teams.flatMap((t) => squadOf(t).map((p) => [p.id, t.id])) : []);
  return createAuctionState({
    rules: { ...rules, hostPicks: Boolean(hostOnly), rtm: Boolean(retention) }, seed: `${id}-${Date.now()}`, players: mini ? AUCTION_POOL : PLAYERS.filter((p) => p.available && !gone.has(p.id)).map((p) => ({ ...p, formerTeam: former[p.id] })),
    teams: teams.map((t, i) => ({ ...t, ...(mini && { purse: SQUADS[i].purseBefore, retained: SQUADS[i].kept.map((p) => ({ player: p, price: p.lastPrice })) }), ...(retention && { retained: keep[i] }) })),
  });
}
function createAuction(input) {
  const user = whoAmI() || fail('Please enter a name first.', 401);
  const a = newAuction(input, Date.now().toString(36), user);
  const mine = a.teams[input.userTeamIndex || 0];
  Object.assign(mine, { ownerType: 'human', ownerId: user.id, ownerName: user.name });
  a.state = stateOf(a);
  a.myTeamId = mine.id;
  auctions[a.id] = a;
  save(a);
  return { auction: { id: a.id, name: a.name, mode: 'solo', status: a.state.status } };
}
function resultsOf(a) {
  const s = a.state;
  return {
    auction: { id: a.id, name: a.name, mode: meta(a).mode, status: s.status, completedAt: s.completedAt }, final: s.status === AUCTION_STATUS.COMPLETED, rules: s.rules, results: computeResults(s), format: a.format || null,
    teams: s.teamOrder.map((t) => ({ ...computeTeamStats(s.teams[t], s.players, s.rules), ownerId: s.teams[t].ownerId, squad: s.teams[t].squad, aiDifficulty: s.teams[t].aiDifficulty })),
    unsold: Object.values(s.players).filter((p) => p.status === 'unsold').map((p) => p.id), catalog: catalog(s),
  };
}

export async function browserApi(path, { method = 'GET', body, query = {} } = {}) {
  if (path === '/auth/guest') {
    const old = whoAmI();
    const user = { id: old?.id || `u-${random(10)}`, key: old?.key || random(24), name: body.name.trim(), role: 'user', isGuest: true, stats: old?.stats || { auctionsPlayed: 0, auctionsWon: 0 } };
    write('user', user);
    return { token: 'this-browser', user };
  }
  if (path === '/auth/me') return { user: whoAmI() || fail('Please enter a name first.', 401) };
  if (path === '/players' && method === 'GET') return listPlayers(query);
  if (path === '/auctions' && method === 'POST') return createAuction(body);
  if (path === '/rooms' && method === 'POST') return createRoom(body);
  if (path === '/rooms/join') {
    const r = await ask('room:join', { code: body.code });
    return r.ok ? { room: r.room } : fail(r.message, 404);
  }
  if (path === '/auctions') {
    const own = newest().map((a) => ({ id: a.id, name: a.name, mode: meta(a).mode, status: a.state?.status || 'lobby', createdAt: a.createdAt, completedAt: a.state?.completedAt, winnerName: a.winnerName || null, roomCode: a.room?.code, isHost: true }));
    const visited = read('friend_results', []).map((r) => ({ id: r.auction.id, name: r.auction.name, mode: 'friends', status: r.auction.status, createdAt: r.auction.completedAt, completedAt: r.auction.completedAt, winnerName: r.results.rankings[0]?.name, roomCode: r.auction.id.slice(2), isHost: false }));
    return { items: [...own, ...visited] };
  }
  const id = path.match(/^\/auctions\/([^/]+)\/results$/)?.[1];
  if (!id) fail(NEEDS_SERVER, 501, 'NEEDS_SERVER');
  const r = auctions[id]?.state ? resultsOf(auctions[id]) : id.startsWith('f-') ? await friendResults(id) : fail('This auction is not saved on this device.', 404);
  return { ...r, myTeamId: r.teams.find((t) => t.ownerId && t.ownerId === whoAmI()?.id)?.teamId || auctions[id]?.myTeamId };
}
