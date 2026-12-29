process.env.NODE_ENV = 'test';
process.env.ADMIN_EMAIL = 'admin@test.local';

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
const { Auction, Squad, Team, Bid, AuctionEvent, GameResult, User } = await import('../src/models/index.js');
const { installFakeFirebase, issueToken, revoke } = await import('./helpers/fakeFirebase.js');
installFakeFirebase();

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
/** Sign in with Firebase (fake token) and create the MongoDB profile, like the client does. */
async function signIn(claims = {}, body = {}, expected = [200, 201]) {
  const token = issueToken(claims);
  const r = await request(app).post('/api/auth/session').set('Authorization', `Bearer ${token}`).send(body);
  assert.ok([].concat(expected).includes(r.status), `session ${r.status}: ${JSON.stringify(r.body)}`);
  return { token, user: r.body.user, body: r.body, status: r.status };
}
/** Anonymous Firebase sign-in = guest player. */
const guest = (name) => signIn({ provider: 'anonymous' }, { name }, 201);
const adminSignIn = () => signIn({ uid: 'admin-uid', email: 'admin@test.local', emailVerified: true });
const bearer = (token) => ({ Authorization: `Bearer ${token}` });
const connectError = (s) => new Promise((res) => s.once('connect_error', (e) => res(e.data?.code || e.message)));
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

test('auth: Firebase token required on protected routes; identity only from the verified token', async () => {
  await request(app).get('/api/auctions').expect(401);
  await request(app).get('/api/auctions').set(bearer('not-a-token')).expect(401);
  const expired = issueToken({ ttlMs: -1000 });
  const r1 = await request(app).get('/api/auth/me').set(bearer(expired)).expect(401);
  assert.equal(r1.body.error.code, 'TOKEN_EXPIRED');
  // Valid Firebase token but no MongoDB profile yet.
  const fresh = issueToken({ email: 'asha@test.local', emailVerified: true });
  const r2 = await request(app).get('/api/auctions').set(bearer(fresh)).expect(401);
  assert.equal(r2.body.error.code, 'PROFILE_NOT_LINKED');

  // First session creates the profile; the body cannot choose uid, email, role or guest status.
  const s1 = await request(app).post('/api/auth/session').set(bearer(fresh))
    .send({ name: 'Asha', role: 'admin', uid: 'someone-else', email: 'evil@test.local', isGuest: true, firebaseUid: 'x' }).expect(201);
  assert.deepEqual([s1.body.user.name, s1.body.user.email, s1.body.user.role, s1.body.user.isGuest], ['Asha', 'asha@test.local', 'user', false]);
  const doc = await User.findById(s1.body.user.id).lean();
  assert.equal(doc.firebaseUid.startsWith('uid_'), true);
  assert.equal('passwordHash' in doc, false);
  const s2 = await request(app).post('/api/auth/session').set(bearer(fresh)).send({}).expect(200);
  assert.equal(s2.body.user.id, s1.body.user.id);
  const me = await request(app).get('/api/auth/me').set(bearer(fresh)).expect(200);
  assert.equal(me.body.user.id, s1.body.user.id);
  await request(app).get('/api/auctions').set(bearer(fresh)).expect(200);
  await request(app).post('/api/auth/session').send({ name: 'No token' }).expect(401);
  await request(app).post('/api/auth/session').set(bearer(fresh)).send({ name: 'x' }).expect(400);

  // Password endpoints are gone: credentials never reach this server.
  await request(app).post('/api/auth/login').send({ email: 'asha@test.local', password: 'password123' }).expect(404);
  await request(app).post('/api/auth/register').send({ name: 'A', email: 'a@test.local', password: 'password123' }).expect(404);
  await request(app).post('/api/auth/guest').send({ name: 'Guest' }).expect(404);

  // Guests: anonymous sign-in; upgrading to an email account keeps the same uid and profile.
  const g = await signIn({ uid: 'guest-uid', provider: 'anonymous' }, { name: 'Gina' }, 201);
  assert.deepEqual([g.user.isGuest, g.user.email], [true, undefined]);
  const up = await signIn({ uid: 'guest-uid', email: 'gina@test.local', emailVerified: true }, {}, 200);
  assert.deepEqual([up.user.id, up.user.isGuest, up.user.email], [g.user.id, false, 'gina@test.local']);
});

test('auth: legacy MongoDB users link only with a verified email; password hash removed; admin from verified ADMIN_EMAIL', async () => {
  const legacy = await User.collection.insertOne({
    name: 'Legacy Lee', email: 'legacy@test.local', passwordHash: '$2a$12$legacyhashlegacyhashlegacyhashlegacyhashlegacyhash', role: 'user', isGuest: false,
    stats: { auctionsPlayed: 3, auctionsWon: 1 }, createdAt: new Date(), updatedAt: new Date(),
  });
  // Someone who merely claims the email (unverified) cannot take the account.
  const attacker = await signIn({ uid: 'attacker', email: 'legacy@test.local', emailVerified: false }, {}, 409);
  assert.equal(attacker.body.error.code, 'EMAIL_NOT_VERIFIED');
  assert.equal((await User.collection.findOne({ _id: legacy.insertedId })).firebaseUid, undefined);

  const owner = await signIn({ uid: 'legacy-uid', email: 'legacy@test.local', emailVerified: true }, {}, 200);
  assert.equal(owner.body.linked, true);
  assert.equal(owner.user.id, legacy.insertedId.toString()); // same MongoDB user: history and auctions kept
  assert.deepEqual(owner.user.stats, { auctionsPlayed: 3, auctionsWon: 1 });
  const raw = await User.collection.findOne({ _id: legacy.insertedId });
  assert.deepEqual([raw.firebaseUid, raw.authProvider, 'passwordHash' in raw], ['legacy-uid', 'password', false]);
  // A second Firebase account with the same verified email cannot take it over.
  const other = await signIn({ uid: 'other-uid', email: 'legacy@test.local', emailVerified: true }, {}, 409);
  assert.equal(other.body.error.code, 'EMAIL_IN_USE');

  // ADMIN_EMAIL: unverified sign-in is NOT promoted; the same account is promoted once verified.
  const unverified = await signIn({ uid: 'boss-uid', email: 'admin@test.local', emailVerified: false }, {}, 201);
  assert.equal(unverified.user.role, 'user');
  const verified = await signIn({ uid: 'boss-uid', email: 'admin@test.local', emailVerified: true }, {}, 200);
  assert.equal(verified.user.role, 'admin');
  await User.deleteOne({ _id: verified.user.id }); // leave admin@test.local for later tests
});

test('auth: sockets require a valid, unrevoked token; close on expiry unless refreshed for the same user', async () => {
  const u = await signIn({ uid: 'sock-uid' }, { name: 'Sock' }, 201);
  assert.equal(await connectError(connect(undefined)), 'INVALID_TOKEN');
  assert.equal(await connectError(connect('garbage')), 'INVALID_TOKEN');
  assert.equal(await connectError(connect(issueToken({ uid: 'sock-uid', ttlMs: -1 }))), 'TOKEN_EXPIRED');
  assert.equal(await connectError(connect(issueToken({ uid: 'no-profile' }))), 'PROFILE_NOT_LINKED');
  revoke('revoked-uid');
  await signIn({ uid: 'revoked-uid' }, { name: 'Gone' }, 201); // HTTP routes do not check revocation
  assert.equal(await connectError(connect(issueToken({ uid: 'revoked-uid' }))), 'TOKEN_REVOKED');

  // Short-lived token: refreshed with a token for the same user -> stays connected.
  const s = connect(issueToken({ uid: 'sock-uid', ttlMs: 1200 }));
  await new Promise((r) => s.once('connect', r));
  const wrong = await emit(s, 'auth:refresh', { token: u.token.replace(/.$/, 'x') });
  assert.equal(wrong.ok, false);
  const otherUser = await signIn({ uid: 'sock-other' }, { name: 'Other' }, 201);
  const mismatch = await emit(s, 'auth:refresh', { token: otherUser.token });
  assert.deepEqual([mismatch.ok, mismatch.error], [false, 'FORBIDDEN']);
  const ok = await emit(s, 'auth:refresh', { token: issueToken({ uid: 'sock-uid', ttlMs: 60_000 }) });
  assert.equal(ok.ok, true);
  await wait(1500);
  assert.equal(s.connected, true);

  // Not refreshed -> told why and disconnected when the token expires.
  const t = connect(issueToken({ uid: 'sock-uid', ttlMs: 800 }));
  const expired = new Promise((r) => t.once('auth:expired', r));
  await new Promise((r) => t.once('connect', r));
  assert.equal((await expired).code, 'TOKEN_EXPIRED');
  await until(() => !t.connected);
  s.disconnect();
});

test('players: search and filters; admin-only import with validation errors', async () => {
  const r = await request(app).get('/api/players').query({ q: 'bumrah' }).expect(200);
  assert.equal(r.body.items[0].name, 'Jasprit Bumrah');
  const bowl = await request(app).get('/api/players').query({ role: 'BOWL', limit: 500 }).expect(200);
  assert.ok(bowl.body.items.every((p) => p.role === 'BOWL'));

  const user = await guest('Nobody');
  const csv = 'name,nationality,role,basePrice,rating\nTest Player,India,Batter,50,70\nBroken,India,Spinner,50,70\n';
  await request(app).post('/api/players/import').set('Authorization', `Bearer ${user.token}`).send({ format: 'csv', data: csv }).expect(403);

  const admin = await adminSignIn();
  assert.equal(admin.user.role, 'admin');
  const imp = await request(app).post('/api/players/import').set('Authorization', `Bearer ${admin.token}`).send({ format: 'csv', data: csv }).expect(200);
  assert.equal(imp.body.inserted, 1);
  assert.equal(imp.body.errors.length, 1);
  const json = await request(app)
    .post('/api/players/import')
    .set('Authorization', `Bearer ${admin.token}`)
    .send({ format: 'json', data: [{ name: 'Test Player', nationality: 'India', role: 'BAT', basePrice: 60, rating: 71 }] })
    .expect(200);
  assert.equal(json.body.updated, 1);
  const tp = await request(app).get('/api/players').query({ q: 'Test Player' });
  await request(app).delete(`/api/players/${tp.body.items[0].id}`).set('Authorization', `Bearer ${admin.token}`).expect(204);
});

test('players: all four categories, licensed photos or fallback, filters, and the full pool in Solo and Friends', async () => {
  const { Player } = await import('../src/models/index.js');
  const { buildEngineState } = await import('../src/services/auctionService.js');
  const available = await Player.countDocuments({ available: true });

  // Dataset: every category has players; no duplicate names; photos are https with credit + licence page.
  const all = await request(app).get('/api/players').query({ limit: 500, available: 'all' }).expect(200);
  assert.ok(all.body.total >= 200, `dataset has ${all.body.total} players`);
  for (const r of ['BAT', 'BOWL', 'AR', 'WK']) assert.ok(all.body.roleCounts[r] > 0, `no ${r} players`);
  assert.equal(new Set(all.body.items.map((p) => p.name.toLowerCase())).size, all.body.items.length, 'duplicate player names');
  const withPhoto = all.body.items.filter((p) => p.photoUrl);
  assert.ok(withPhoto.length > 0);
  for (const p of withPhoto) {
    assert.match(p.photoUrl, /^https:\/\//, p.name);
    assert.ok(p.photoCredit && /^https:\/\//.test(p.photoSourceUrl), `${p.name}: photo without credit/licence page`);
  }
  for (const p of all.body.items) assert.ok(!p.stats?.matches, `${p.name}: unexpected statistics`);

  // Category filter: counts match, items match, and the counts add up to the total.
  let sum = 0;
  for (const r of ['BAT', 'BOWL', 'AR', 'WK']) {
    const res = await request(app).get('/api/players').query({ role: r, limit: 500, available: 'all' }).expect(200);
    assert.equal(res.body.total, all.body.roleCounts[r]);
    assert.ok(res.body.items.every((p) => p.role === r));
    sum += res.body.total;
  }
  assert.equal(sum, all.body.total);
  // Search + team + combined country/overseas filters.
  const kohli = await request(app).get('/api/players').query({ q: 'kohli' }).expect(200);
  assert.ok(kohli.body.items.some((p) => p.name === 'Virat Kohli'));
  const mi = await request(app).get('/api/players').query({ team: 'MI', limit: 500 }).expect(200);
  assert.ok(mi.body.total > 0 && mi.body.items.every((p) => p.previousTeam === 'MI'));
  const ausOverseas = await request(app).get('/api/players').query({ nationality: 'Australia', overseas: 'true', limit: 500 }).expect(200);
  assert.ok(ausOverseas.body.total > 0 && ausOverseas.body.items.every((p) => p.nationality === 'Australia'));
  const ausIndian = await request(app).get('/api/players').query({ nationality: 'Australia', overseas: 'false' }).expect(200);
  assert.equal(ausIndian.body.total, 0);
  // Admins cannot set non-https photo URLs.
  const admin = await adminSignIn();
  await request(app).post('/api/players').set('Authorization', `Bearer ${admin.token}`)
    .send({ name: 'Bad Url', nationality: 'India', role: 'BAT', basePrice: 30, rating: 60, photoUrl: 'javascript:alert(1)' }).expect(400);

  // Pool: Solo and Friends auctions both get every available player; filters on the Players page do not
  // affect it; sold + unsold + queue (+ current lot) always equals the pool.
  const me = await guest('Pool Checker');
  const auth = { Authorization: `Bearer ${me.token}` };
  const solo = await request(app).post('/api/auctions').set(auth).send({ name: 'Pool Solo', mode: 'solo', aiDifficulty: 'easy', userTeamIndex: 0 }).expect(201);
  const room = await request(app).post('/api/rooms').set(auth).send({ name: 'Pool Friends', aiDifficulty: 'easy' }).expect(201);
  const check = (state) => {
    const ids = Object.keys(state.players);
    assert.equal(ids.length, available);
    const roles = new Set(ids.map((id) => state.players[id].role));
    for (const r of ['BAT', 'BOWL', 'AR', 'WK']) assert.ok(roles.has(r), `pool has no ${r}`);
    assert.equal(state.queue.length + state.sold.length + state.unsold.length + (state.lot ? 1 : 0), ids.length);
  };
  const soloState = await buildEngineState(await Auction.findById(solo.body.auction.id));
  const friendsState = await buildEngineState(await Auction.findById(room.body.room.auctionId));
  check(soloState);
  check(friendsState);
  assert.deepEqual(Object.keys(soloState.players).sort(), Object.keys(friendsState.players).sort());

  await request(app).post(`/api/auctions/${solo.body.auction.id}/start`).set(auth).expect(200);
  const rt = await auctionManager.get(solo.body.auction.id);
  check(rt.state);
  const catalog = (await request(app).get(`/api/auctions/${solo.body.auction.id}`).set(auth).expect(200)).body.catalog;
  assert.equal(Object.keys(catalog).length, available);
  assert.ok(Object.values(catalog).some((p) => p.photoUrl && p.photoSourceUrl), 'catalog carries photo fields');
  await request(app).post(`/api/auctions/${solo.body.auction.id}/end`).set(auth).expect(200);
  check((await auctionManager.get(solo.body.auction.id)).state);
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
  // AI teams respond within a couple of seconds (test AI delay is short). Lot order is random and
  // the AI rightly ignores a weak player it values below the next bid, so move on until one bids.
  for (;;) {
    const got = await until(() => rt.state.lot?.bids.some((b) => b.isAI), 2500).catch(() => false);
    if (got) break;
    assert.equal(rt.state.status, 'running', 'no AI bid on any lot');
    if (rt.state.lot) hammer(rt);
    if (!rt.state.lot) rt.onNextLot();
  }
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

  { const r = await emit(hs, 'room:claimTeam', { code, teamId: t0.id }); assert.ok(r.ok, JSON.stringify(r)); }
  const taken = await emit(fs, 'room:claimTeam', { code, teamId: t0.id });
  assert.equal(taken.ok, false);
  assert.equal(taken.error, 'TEAM_TAKEN');
  { const r = await emit(fs, 'room:claimTeam', { code, teamId: t1.id }); assert.ok(r.ok, JSON.stringify(r)); }

  // friend cannot start; host start blocked until friend is ready
  assert.equal((await emit(fs, 'room:start', { code })).ok, false);
  const notReady = await emit(hs, 'room:start', { code });
  assert.equal(notReady.error, 'NOT_READY');
  { const r = await emit(fs, 'room:ready', { code, ready: true }); assert.ok(r.ok, JSON.stringify(r)); }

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
  { const r = await emit(hs, 'auction:bid', { auctionId, amount: base }); assert.ok(r.ok, JSON.stringify(r)); }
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
  { const r = await emit(hs, 'auction:bid', { auctionId, amount: amt2 }); assert.ok(r.ok, JSON.stringify(r)); }
  const fs2 = connect(friend.token);
  const rej = await emit(fs2, 'auction:join', { auctionId });
  assert.ok(rej.ok, JSON.stringify(rej));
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
