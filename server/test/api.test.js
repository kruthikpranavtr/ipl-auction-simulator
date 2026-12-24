process.env.NODE_ENV = 'test';
process.env.ADMIN_EMAIL = 'admin@test.local';
process.env.ADMIN_PASSWORD = 'test-admin-password';

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import request from 'supertest';
import { io as ioc } from 'socket.io-client';
import { minNextBid } from '@ipl/shared';

const { connectDB, disconnectDB } = await import('../src/db.js');
const { createApp } = await import('../src/app.js');
const { createSocketServer } = await import('../src/sockets/index.js');
const { auctionManager } = await import('../src/services/auctionManager.js');
const { ensureSeed } = await import('../src/scripts/seedLib.js');
const { Auction, Squad, Team, Bid, AuctionEvent, GameResult } = await import('../src/models/index.js');

let app, server, url;
const sockets = [];

before(async () => {
  await connectDB({ ephemeral: true });
  await ensureSeed({});
  app = createApp();
  server = http.createServer(app);
  createSocketServer(server);
  await new Promise((r) => server.listen(0, r));
  url = `http://localhost:${server.address().port}`;
});

after(async () => {
  sockets.forEach((s) => s.disconnect());
  await auctionManager.shutdown();
  server.close();
  await disconnectDB();
});

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 8000) {
  const t = Date.now();
  while (Date.now() - t < ms) {
    const v = await fn();
    if (v) return v;
    await wait(25);
  }
  throw new Error('timeout waiting for condition');
}
async function guest(name) {
  const r = await request(app).post('/api/auth/guest').send({ name }).expect(201);
  return r.body;
}
function connect(token) {
  const s = ioc(url, { auth: { token }, transports: ['websocket'], forceNew: true });
  sockets.push(s);
  return s;
}
const emit = (s, ev, payload) => new Promise((res) => s.emit(ev, payload, res));
/** Force the current lot's timer to expire immediately (test acceleration). */
function hammer(rt) {
  rt.state.lot.endsAt = Date.now() - 1;
  rt.onLotTimer();
}

test('auth: register, login, wrong password, protected routes', async () => {
  const reg = await request(app).post('/api/auth/register').send({ name: 'Asha', email: 'asha@test.local', password: 'password123' }).expect(201);
  assert.ok(reg.body.token);
  await request(app).post('/api/auth/register').send({ name: 'Asha', email: 'asha@test.local', password: 'password123' }).expect(409);
  await request(app).post('/api/auth/login').send({ email: 'asha@test.local', password: 'nope-nope' }).expect(401);
  const login = await request(app).post('/api/auth/login').send({ email: 'asha@test.local', password: 'password123' }).expect(200);
  await request(app).get('/api/auth/me').set('Authorization', `Bearer ${login.body.token}`).expect(200);
  await request(app).get('/api/auctions').expect(401);
  await request(app).post('/api/auth/register').send({ name: 'x', email: 'bad', password: '1' }).expect(400);
});

test('players: search and filters; admin-only import with validation errors', async () => {
  const r = await request(app).get('/api/players').query({ q: 'bumrah' }).expect(200);
  assert.equal(r.body.items[0].name, 'Jasprit Bumrah');
  const bowl = await request(app).get('/api/players').query({ role: 'BOWL', limit: 500 }).expect(200);
  assert.ok(bowl.body.items.every((p) => p.role === 'BOWL'));

  const user = await guest('Nobody');
  const csv = 'name,nationality,role,basePrice,rating\nTest Player,India,Batter,50,70\nBroken,India,Spinner,50,70\n';
  await request(app).post('/api/players/import').set('Authorization', `Bearer ${user.token}`).send({ format: 'csv', data: csv }).expect(403);

  const admin = await request(app).post('/api/auth/login').send({ email: 'admin@test.local', password: 'test-admin-password' }).expect(200);
  const imp = await request(app).post('/api/players/import').set('Authorization', `Bearer ${admin.body.token}`).send({ format: 'csv', data: csv }).expect(200);
  assert.equal(imp.body.inserted, 1);
  assert.equal(imp.body.errors.length, 1);
  const json = await request(app)
    .post('/api/players/import')
    .set('Authorization', `Bearer ${admin.body.token}`)
    .send({ format: 'json', data: [{ name: 'Test Player', nationality: 'India', role: 'BAT', basePrice: 60, rating: 71 }] })
    .expect(200);
  assert.equal(json.body.updated, 1);
  const tp = await request(app).get('/api/players').query({ q: 'Test Player' });
  await request(app).delete(`/api/players/${tp.body.items[0].id}`).set('Authorization', `Bearer ${admin.body.token}`).expect(204);
});

test('solo: create auction with 10 teams, AI bids, valid/invalid bids, purse + squads + persistence', async () => {
  const me = await guest('Solo Sam');
  const auth = { Authorization: `Bearer ${me.token}` };
  const created = await request(app)
    .post('/api/auctions')
    .set(auth)
    .send({ name: 'Solo Test', mode: 'solo', aiDifficulty: 'hard', userTeamIndex: 2, rules: { poolSize: 6, minSquad: 1, maxSquad: 3, roleMin: { BAT: 0, BOWL: 0, AR: 0, WK: 0 }, reauctionUnsold: false, intermissionSec: 1 } })
    .expect(201);
  const id = created.body.auction.id;
  assert.equal(await Team.countDocuments({ auction: id }), 10);

  // another user cannot view or control
  const other = await guest('Intruder');
  await request(app).get(`/api/auctions/${id}`).set('Authorization', `Bearer ${other.token}`).expect(403);
  await request(app).post(`/api/auctions/${id}/start`).set('Authorization', `Bearer ${other.token}`).expect(403);

  await request(app).post(`/api/auctions/${id}/start`).set(auth).expect(200);
  const rt = await auctionManager.get(id);
  assert.equal(rt.state.status, 'running');
  const myTeam = rt.teamOfUser(me.user.id);
  assert.ok(myTeam);

  const base = rt.state.lot.basePrice;
  const tooLow = await request(app).post(`/api/auctions/${id}/bid`).set(auth).send({ amount: base - 1 }).expect(409);
  assert.equal(tooLow.body.error.code, 'BID_TOO_LOW');
  await request(app).post(`/api/auctions/${id}/bid`).set(auth).send({ amount: 1.5 }).expect(400);
  const ok = await request(app).post(`/api/auctions/${id}/bid`).set(auth).send({ amount: rt.state.lot.currentBid === null ? base : rt.state.minNextBid ?? base }).expect((r) => assert.ok([200, 409].includes(r.status)));
  // AI teams respond to the top player within a couple of seconds (test AI delay is short)
  await until(() => rt.state.lot && rt.state.lot.bids.some((b) => b.isAI));
  const lotPlayer = rt.state.lot.playerId;
  const winner = rt.state.lot.highestBidder;
  const price = rt.state.lot.currentBid;
  hammer(rt);
  assert.equal(rt.state.players[lotPlayer].status, 'sold');
  assert.equal(rt.state.teams[winner].purse, rt.state.rules.budget - price);
  await rt.dbQueue;
  const teamDoc = await Team.findById(winner);
  assert.equal(teamDoc.purse, rt.state.rules.budget - price, 'DB purse mirrors engine');
  assert.equal(await Squad.countDocuments({ auction: id, player: lotPlayer, team: winner }), 1);
  assert.ok((await Bid.countDocuments({ auction: id })) >= 1);
  void ok;

  // pause/resume by host
  await until(() => rt.state.lot);
  await request(app).post(`/api/auctions/${id}/pause`).set(auth).expect(200);
  assert.equal(rt.state.status, 'paused');
  await request(app).post(`/api/auctions/${id}/bid`).set(auth).send({ amount: rt.state.lot.basePrice }).expect(409);
  await request(app).post(`/api/auctions/${id}/resume`).set(auth).expect(200);

  // run the rest quickly
  while (rt.state.status === 'running') {
    if (rt.state.lot) hammer(rt);
    else rt.onNextLot();
  }
  assert.equal(rt.state.status, 'completed');
  await request(app).post(`/api/auctions/${id}/bid`).set(auth).send({ amount: 50 }).expect(409);
  await until(async () => (await GameResult.countDocuments({ auction: id })) === 1);
  const res = await request(app).get(`/api/auctions/${id}/results`).set(auth).expect(200);
  assert.equal(res.body.final, true);
  assert.equal(res.body.results.rankings.length, 10);
  const doc = await Auction.findById(id);
  assert.equal(doc.status, 'completed');
  assert.equal(doc.state.status, 'completed');
  assert.ok((await AuctionEvent.countDocuments({ auction: id })) > 3);
  // every sold player is in exactly one squad
  const sold = Object.values(doc.state.players).filter((p) => p.status === 'sold').length;
  assert.equal(await Squad.countDocuments({ auction: id }), sold);
});

test('solo: skip a player and let the AI finish; friends mode refuses both', async () => {
  const me = await guest('Fast Fara');
  const auth = { Authorization: `Bearer ${me.token}` };
  const created = await request(app).post('/api/auctions').set(auth)
    .send({ name: 'Fast', mode: 'solo', rules: { teamCount: 3, poolSize: 24, minSquad: 3, maxSquad: 6, roleMin: { BAT: 1, BOWL: 1, AR: 0, WK: 0 } } }).expect(201);
  const id = created.body.auction.id;
  await request(app).post(`/api/auctions/${id}/start`).set(auth).expect(200);
  const rt = await auctionManager.get(id);
  assert.ok(rt.skip().ok);
  assert.equal(rt.state.lot, null);
  assert.equal(rt.state.lastResult.lotNumber, 1);
  rt.meta.mode = 'friends';
  assert.equal(rt.playOut().ok, false);
  rt.onNextLot();
  assert.equal(rt.skip().ok, false);
  rt.meta.mode = 'solo';
  assert.ok(rt.playOut().ok);
  await until(async () => (await GameResult.countDocuments({ auction: id })) === 1);
  assert.equal(await Squad.countDocuments({ auction: id }), rt.state.sold.length);
  for (const teamId of rt.state.teamOrder) assert.equal((await Team.findById(teamId)).purse, rt.state.teams[teamId].purse);
});

test('multiplayer: room code join, team claim, sync bidding, simultaneous bids, reconnection', async () => {
  const host = await guest('Host Hari');
  const friend = await guest('Friend Fatima');
  const r = await request(app)
    .post('/api/rooms')
    .set('Authorization', `Bearer ${host.token}`)
    .send({ name: 'Friends Night', aiDifficulty: 'easy', rules: { poolSize: 5, minSquad: 1, maxSquad: 3, roleMin: { BAT: 0, BOWL: 0, AR: 0, WK: 0 }, aiTakeoverOnDisconnect: true, disconnectGraceSec: 5 } })
    .expect(201);
  const code = r.body.room.code;
  assert.match(code, /^[A-Z2-9]{6}$/);
  // non-participants cannot read the room
  await request(app).get(`/api/rooms/${code}`).set('Authorization', `Bearer ${friend.token}`).expect(403);
  await request(app).post('/api/rooms/join').set('Authorization', `Bearer ${friend.token}`).send({ code: 'ZZZZZZ' }).expect(404);

  const hs = connect(host.token);
  const fs = connect(friend.token);
  const hj = await emit(hs, 'room:join', { code });
  assert.ok(hj.ok, hj.message);
  const fj = await emit(fs, 'room:join', { code: code.toLowerCase() });
  assert.ok(fj.ok, fj.message);
  assert.equal(fj.room.participants.length, 2);
  const [t0, t1] = fj.room.teams;

  assert.ok((await emit(hs, 'room:claimTeam', { code, teamId: t0.id })).ok);
  const taken = await emit(fs, 'room:claimTeam', { code, teamId: t0.id });
  assert.equal(taken.ok, false);
  assert.equal(taken.error, 'TEAM_TAKEN');
  assert.ok((await emit(fs, 'room:claimTeam', { code, teamId: t1.id })).ok);

  // friend cannot start; host start blocked until friend is ready
  assert.equal((await emit(fs, 'room:start', { code })).ok, false);
  const notReady = await emit(hs, 'room:start', { code });
  assert.equal(notReady.error, 'NOT_READY');
  assert.ok((await emit(fs, 'room:ready', { code, ready: true })).ok);

  const startedEvt = new Promise((res) => fs.once('room:started', res));
  const st = await emit(hs, 'room:start', { code });
  assert.ok(st.ok, st.message);
  const { auctionId } = await startedEvt;

  const ha = await emit(hs, 'auction:join', { auctionId });
  const fa = await emit(fs, 'auction:join', { auctionId });
  assert.ok(ha.ok && fa.ok);
  assert.equal(ha.myTeamId, t0.id);
  assert.equal(fa.myTeamId, t1.id);
  assert.ok(fa.catalog && Object.keys(fa.catalog).length === 5);

  const rt = await auctionManager.get(auctionId);
  // make AI quiet for deterministic human-vs-human checks
  for (const id of rt.state.teamOrder) if (rt.state.teams[id].ownerType === 'ai') rt.state.teams[id].ownerType = 'ai-off';

  // friend sees host's bid in real time
  const seen = new Promise((res) => fs.on('auction:event', (e) => e.type === 'bid' && e.teamId === t0.id && res(e)));
  const base = minNextBid(rt.state); // an AI team may already have bid before it was silenced
  assert.ok((await emit(hs, 'auction:bid', { auctionId, amount: base })).ok);
  const evt = await seen;
  assert.equal(evt.amount, base);

  // host cannot outbid itself; friend's simultaneous duplicate amounts: one accepted, other rejected
  assert.equal((await emit(hs, 'auction:bid', { auctionId, amount: minNextBid(rt.state) })).error, 'ALREADY_HIGHEST_BIDDER');
  const amt = minNextBid(rt.state);
  const [a, b] = await Promise.all([emit(fs, 'auction:bid', { auctionId, amount: amt }), emit(fs, 'auction:bid', { auctionId, amount: amt })]);
  assert.equal([a, b].filter((x) => x.ok).length, 1);

  // friend disconnects, host bids, friend reconnects and receives latest state
  fs.disconnect();
  await wait(100);
  const amt2 = minNextBid(rt.state);
  assert.ok((await emit(hs, 'auction:bid', { auctionId, amount: amt2 })).ok);
  const fs2 = connect(friend.token);
  const rej = await emit(fs2, 'auction:join', { auctionId });
  assert.ok(rej.ok);
  assert.equal(rej.state.lot.currentBid, amt2);
  assert.equal(rej.state.lot.highestBidder, t0.id);
  assert.equal(rej.myTeamId, t1.id);

  // hammer → both sockets see SOLD and purse updates
  const soldSeen = new Promise((res) => fs2.on('auction:event', (e) => e.type === 'sold' && res(e)));
  hammer(rt);
  const sold = await soldSeen;
  assert.equal(sold.teamId, t0.id);
  assert.equal(sold.price, amt2);
  assert.equal(rt.state.teams[t0.id].purse, rt.state.rules.budget - (amt2));
  await rt.dbQueue;
  const persisted = await Auction.findById(auctionId);
  assert.equal(persisted.state.teams[t0.id].purse, rt.state.rules.budget - (amt2));
});

test('restart recovery: snapshot reloads from MongoDB as paused', async () => {
  const me = await guest('Restart Rita');
  const auth = { Authorization: `Bearer ${me.token}` };
  const c = await request(app).post('/api/auctions').set(auth).send({ name: 'Restart', mode: 'solo', rules: { poolSize: 3 } }).expect(201);
  const id = c.body.auction.id;
  await request(app).post(`/api/auctions/${id}/start`).set(auth).expect(200);
  const rt = await auctionManager.get(id);
  await rt.persist(true);
  // simulate process restart: drop the runtime from memory
  rt.destroy();
  auctionManager.runtimes.delete(id);
  const rt2 = await auctionManager.get(id);
  assert.notEqual(rt2, rt);
  assert.equal(rt2.state.status, 'paused');
  assert.ok(rt2.state.lot);
  await request(app).post(`/api/auctions/${id}/resume`).set(auth).expect(200);
  assert.equal(rt2.state.status, 'running');
  rt2.end();
});

test('multiplayer: disconnected owner gets AI autopilot after grace period, cleared on reconnect', async () => {
  const host = await guest('Grace Host');
  const friend = await guest('Grace Friend');
  const r = await request(app)
    .post('/api/rooms')
    .set('Authorization', `Bearer ${host.token}`)
    .send({ name: 'Grace', rules: { poolSize: 3, disconnectGraceSec: 5, bidTimerSec: 60, aiTakeoverOnDisconnect: true } })
    .expect(201);
  const code = r.body.room.code;
  const hs = connect(host.token);
  let fs = connect(friend.token);
  await emit(hs, 'room:join', { code });
  const j = await emit(fs, 'room:join', { code });
  await emit(hs, 'room:claimTeam', { code, teamId: j.room.teams[0].id });
  await emit(fs, 'room:claimTeam', { code, teamId: j.room.teams[1].id });
  const st = await emit(hs, 'room:start', { code, force: true });
  assert.ok(st.ok, st.message);
  await emit(fs, 'auction:join', { auctionId: st.auctionId });
  const rt = await auctionManager.get(st.auctionId);
  const friendTeam = j.room.teams[1].id;
  fs.disconnect();
  await wait(5300);
  assert.equal(rt.state.teams[friendTeam].autoPilot, true);
  fs = connect(friend.token);
  const back = await emit(fs, 'auction:join', { auctionId: st.auctionId });
  assert.ok(back.ok);
  assert.equal(rt.state.teams[friendTeam].autoPilot, false);
  rt.end();
});
