// F1: Firestore + Storage Security Rules, run against the Firebase Emulator Suite.
//   npm run test:firebase          (root; starts the emulators, runs this, stops them)
// The backend (Admin SDK) bypasses rules; these tests prove BROWSER clients cannot write
// anything and can only read what they are entitled to.
import { test, before, after, beforeEach } from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, collection } from 'firebase/firestore';
import { ref, uploadString, getBytes } from 'firebase/storage';
import { emulatorHost, PROJECT_ID } from './support.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
let env;

before(async () => {
  const fsHost = emulatorHost('FIRESTORE_EMULATOR_HOST');
  const stHost = emulatorHost('FIREBASE_STORAGE_EMULATOR_HOST');
  env = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: { host: fsHost.host, port: fsHost.port, rules: fs.readFileSync(path.join(root, 'firebase/firestore.rules'), 'utf8') },
    storage: { host: stHost.host, port: stHost.port, rules: fs.readFileSync(path.join(root, 'firebase/storage.rules'), 'utf8') },
  });
});
after(async () => env && env.cleanup());

beforeEach(async () => {
  await env.clearFirestore();
  // Seed as the backend would (rules bypassed).
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'players/p1'), { name: 'Test Player', role: 'BAT', basePrice: 20, rating: 70, available: true });
    await setDoc(doc(db, 'users/alice'), { name: 'Alice', stats: { auctionsPlayed: 0 } });
    await setDoc(doc(db, 'users/bob'), { name: 'Bob', stats: { auctionsPlayed: 0 } });
    await setDoc(doc(db, 'auctions/A1'), { name: 'Alice auction', hostId: 'alice', status: 'running', state: { version: 1 } });
    await setDoc(doc(db, 'auctions/A1/participants/alice'), { uid: 'alice', teamId: 't0' });
    await setDoc(doc(db, 'auctions/A1/teams/t0'), { name: 'Team 0', purse: 1000 });
    await setDoc(doc(db, 'auctions/A1/bids/1_00050'), { teamId: 't0', amount: 50 });
    await setDoc(doc(db, 'auctions/A1/squads/p1'), { teamId: 't0', price: 50 });
    await setDoc(doc(db, 'auction_rooms/ABCDEF'), { auctionId: 'A1', hostId: 'alice', status: 'lobby' });
    await setDoc(doc(db, 'results/A1'), { winnerName: 'Team 0' });
    await uploadString(ref(ctx.storage(), 'player-photos/p1.txt'), 'photo');
    await uploadString(ref(ctx.storage(), 'private/secret.txt'), 'secret');
  });
});

const anon = () => env.unauthenticatedContext().firestore();
const user = (uid, claims = {}) => env.authenticatedContext(uid, claims).firestore();

test('players: anyone can read; nobody (not even an admin client) can write', async () => {
  await assertSucceeds(getDoc(doc(anon(), 'players/p1')));
  await assertSucceeds(getDocs(collection(anon(), 'players')));
  await assertFails(setDoc(doc(anon(), 'players/p2'), { name: 'X' }));
  await assertFails(updateDoc(doc(user('alice'), 'players/p1'), { rating: 99 }));
  await assertFails(deleteDoc(doc(user('root', { admin: true }), 'players/p1')));
});

test('users: own profile only; cannot self-promote; admin claim can read all', async () => {
  await assertSucceeds(getDoc(doc(user('alice'), 'users/alice')));
  await assertFails(getDoc(doc(user('alice'), 'users/bob')));
  await assertFails(getDoc(doc(anon(), 'users/alice')));
  await assertFails(getDocs(collection(user('alice'), 'users')));
  await assertFails(updateDoc(doc(user('alice'), 'users/alice'), { role: 'admin' }));
  await assertFails(updateDoc(doc(user('alice'), 'users/alice'), { 'stats.auctionsPlayed': 99 }));
  // A role claimed in the client's profile data is irrelevant; only the server-set token claim counts.
  await assertFails(getDoc(doc(user('mallory', { role: 'admin' }), 'users/bob')));
  await assertSucceeds(getDoc(doc(user('root', { admin: true }), 'users/bob')));
  await assertSucceeds(getDocs(collection(user('root', { admin: true }), 'users')));
});

test('auctions: members read auction + subcollections; outsiders and anon cannot', async () => {
  const alice = user('alice');
  for (const p of ['auctions/A1', 'auctions/A1/teams/t0', 'auctions/A1/bids/1_00050', 'auctions/A1/squads/p1', 'auctions/A1/participants/alice']) {
    await assertSucceeds(getDoc(doc(alice, p)));
    await assertFails(getDoc(doc(user('bob'), p)));
    await assertFails(getDoc(doc(anon(), p)));
  }
  await assertSucceeds(getDocs(collection(alice, 'auctions/A1/bids')));
  await assertFails(getDocs(collection(user('bob'), 'auctions/A1/bids')));
  await assertFails(getDocs(collection(alice, 'auctions'))); // cannot enumerate all auctions
  await assertSucceeds(getDoc(doc(user('root', { admin: true }), 'auctions/A1/teams/t0')));
});

test('auctions: no client writes — bids, purses, squads, participants, state', async () => {
  const alice = user('alice');
  await assertFails(setDoc(doc(alice, 'auctions/A1/bids/1_00999'), { teamId: 't0', amount: 999 }));
  await assertFails(updateDoc(doc(alice, 'auctions/A1/teams/t0'), { purse: 999999 }));
  await assertFails(setDoc(doc(alice, 'auctions/A1/squads/p2'), { teamId: 't0', price: 1 }));
  await assertFails(deleteDoc(doc(alice, 'auctions/A1/squads/p1')));
  await assertFails(updateDoc(doc(alice, 'auctions/A1'), { status: 'completed' }));
  await assertFails(setDoc(doc(user('bob'), 'auctions/A1/participants/bob'), { uid: 'bob' })); // cannot self-join
  await assertFails(setDoc(doc(user('bob'), 'auctions/B1'), { hostId: 'bob' }));
  await assertFails(updateDoc(doc(user('root', { admin: true }), 'auctions/A1/teams/t0'), { purse: 0 }));
});

test('rooms and results: members only; unknown room codes are not readable', async () => {
  await assertSucceeds(getDoc(doc(user('alice'), 'auction_rooms/ABCDEF')));
  await assertFails(getDoc(doc(user('bob'), 'auction_rooms/ABCDEF')));
  await assertFails(getDoc(doc(anon(), 'auction_rooms/ABCDEF')));
  await assertFails(getDoc(doc(user('bob'), 'auction_rooms/ZZZZZZ')));
  await assertFails(getDocs(collection(user('alice'), 'auction_rooms'))); // no room-code enumeration
  await assertFails(updateDoc(doc(user('alice'), 'auction_rooms/ABCDEF'), { status: 'live' }));
  await assertSucceeds(getDoc(doc(user('alice'), 'results/A1')));
  await assertFails(getDoc(doc(user('bob'), 'results/A1')));
  await assertFails(setDoc(doc(user('alice'), 'results/A1'), { winnerName: 'Me' }));
});

test('storage: player photos are public; no client uploads; other paths denied', async () => {
  const anonStorage = env.unauthenticatedContext().storage();
  const aliceStorage = env.authenticatedContext('alice').storage();
  const adminStorage = env.authenticatedContext('root', { admin: true }).storage();
  await assertSucceeds(getBytes(ref(anonStorage, 'player-photos/p1.txt')));
  await assertFails(uploadString(ref(aliceStorage, 'player-photos/evil.txt'), 'x'));
  await assertFails(uploadString(ref(adminStorage, 'player-photos/p2.txt'), 'x'));
  await assertFails(getBytes(ref(aliceStorage, 'private/secret.txt')));
});
