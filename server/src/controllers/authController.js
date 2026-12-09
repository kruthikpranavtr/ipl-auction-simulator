import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { User } from '../models/index.js';
import { signToken } from '../middleware/auth.js';
import { conflict, unauthorized } from '../utils/http.js';

export const registerSchema = z.object({
  name: z.string().trim().min(2).max(40),
  email: z.string().trim().toLowerCase().email().max(120),
  password: z.string().min(8).max(128),
});
export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1).max(128),
});
export const guestSchema = z.object({ name: z.string().trim().min(2).max(40) });

export async function register(req, res) {
  const { name, email, password } = req.body;
  if (await User.exists({ email })) throw conflict('An account with that email already exists', 'EMAIL_TAKEN');
  const user = await User.create({ name, email, passwordHash: await bcrypt.hash(password, 12) });
  res.status(201).json({ token: signToken(user), user: user.toPublic() });
}

export async function login(req, res) {
  const { email, password } = req.body;
  const user = await User.findOne({ email }).select('+passwordHash');
  if (!user?.passwordHash || !(await bcrypt.compare(password, user.passwordHash))) {
    throw unauthorized('Invalid email or password');
  }
  res.json({ token: signToken(user), user: user.toPublic() });
}

/** Guest accounts let friends join a room quickly without registering. */
export async function guest(req, res) {
  const user = await User.create({ name: req.body.name, isGuest: true });
  res.status(201).json({ token: signToken(user), user: user.toPublic() });
}

export async function me(req, res) {
  res.json({ user: req.user.toPublic() });
}
