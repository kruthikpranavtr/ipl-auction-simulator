import rateLimit from 'express-rate-limit';
import { config } from '../config.js';

const skip = () => config.isTest;

export const apiLimiter = rateLimit({ windowMs: 60_000, limit: 300, standardHeaders: 'draft-7', legacyHeaders: false, skip });
export const authLimiter = rateLimit({
  windowMs: 15 * 60_000,
  limit: 30,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip,
  message: { error: { message: 'Too many attempts, try again later', code: 'RATE_LIMITED' } },
});
export const bidLimiter = rateLimit({ windowMs: 1000, limit: 8, standardHeaders: 'draft-7', legacyHeaders: false, skip });
