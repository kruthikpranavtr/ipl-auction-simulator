import express, { Router } from 'express';
import { ah } from '../utils/http.js';
import { requireAdmin, requireAuth, requireToken } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { authLimiter, bidLimiter, createLimiter, joinLimiter } from '../middleware/rateLimit.js';
import * as auth from '../controllers/authController.js';
import * as players from '../controllers/playerController.js';
import * as auctions from '../controllers/auctionController.js';
import * as rooms from '../controllers/roomController.js';
import * as admin from '../controllers/adminController.js';
import { createAuctionSchema } from '../services/auctionService.js';
import { playerInputSchema } from '../services/playerImport.js';

const r = Router();

r.get('/health', (_req, res) => res.json({ ok: true, time: Date.now() }));

// auth (sign-up / sign-in / sign-out happen in the browser with Firebase Authentication)
r.post('/auth/session', authLimiter, requireToken, validate(auth.sessionSchema), ah(auth.session));
r.get('/auth/me', ah(requireAuth), ah(auth.me));

// players (read is public; writes are admin-only)
r.get('/players', validate(players.listQuerySchema, 'query'), ah(players.listPlayers));
r.get('/players/:id', ah(players.getPlayer));
r.post('/players/import', ah(requireAuth), requireAdmin, express.json({ limit: '6mb' }), validate(players.importSchema), ah(players.importHandler));
r.post('/players', ah(requireAuth), requireAdmin, validate(playerInputSchema), ah(players.createPlayer));
r.put('/players/:id', ah(requireAuth), requireAdmin, validate(players.updateSchema), ah(players.updatePlayer));
r.delete('/players/:id', ah(requireAuth), requireAdmin, ah(players.deletePlayer));

// auctions
r.post('/auctions', createLimiter, ah(requireAuth), validate(createAuctionSchema), ah(auctions.create));
r.get('/auctions', ah(requireAuth), ah(auctions.listMine));
r.get('/auctions/:id', ah(requireAuth), ah(auctions.getOne));
r.post('/auctions/:id/start', ah(requireAuth), ah(auctions.start));
r.post('/auctions/:id/pause', ah(requireAuth), ah(auctions.pause));
r.post('/auctions/:id/resume', ah(requireAuth), ah(auctions.resume));
r.post('/auctions/:id/end', ah(requireAuth), ah(auctions.end));
r.post('/auctions/:id/nominate', ah(requireAuth), validate(auctions.nominateSchema), ah(auctions.nominate));
r.post('/auctions/:id/bid', bidLimiter, ah(requireAuth), validate(auctions.bidSchema), ah(auctions.bid));
r.get('/auctions/:id/results', ah(requireAuth), ah(auctions.results));
r.get('/auctions/:id/bids', ah(requireAuth), ah(auctions.bids));
r.get('/auctions/:id/events', ah(requireAuth), ah(auctions.events));

// rooms
r.post('/rooms', createLimiter, ah(requireAuth), validate(rooms.createRoomSchema), ah(rooms.create));
r.post('/rooms/join', joinLimiter, ah(requireAuth), validate(rooms.joinSchema), ah(rooms.join));
r.get('/rooms/:id', ah(requireAuth), ah(rooms.get));

// admin
r.get('/admin/overview', ah(requireAuth), requireAdmin, ah(admin.overview));
r.get('/admin/auctions', ah(requireAuth), requireAdmin, ah(admin.auctions));
r.get('/admin/rooms', ah(requireAuth), requireAdmin, ah(admin.rooms));
r.get('/admin/users', ah(requireAuth), requireAdmin, ah(admin.users));
r.patch('/admin/users/:id/role', ah(requireAuth), requireAdmin, ah(admin.setRole));

export default r;
