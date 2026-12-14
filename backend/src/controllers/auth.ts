import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../config/database';
import { ApiError } from '../middleware/errors';
import { authenticate, hashToken } from '../middleware/auth';
import * as auth from '../services/auth';

const router = Router();
const emailSchema = z.string().trim().email().max(254).transform((v) => v.toLowerCase());
const passwordSchema = z.string().min(10).max(128);
const registration = z.object({ email: emailSchema, name: z.string().trim().min(1).max(100), password: passwordSchema });
const credentials = z.object({ email: emailSchema, password: z.string().min(1).max(128) });

router.post('/guests', async (_req, res) => res.status(201).json(await auth.createGuest()));
router.post('/register', async (req, res) => {
  const input = registration.parse(req.body);
  const guestHash = req.header('x-guest-token') ? hashToken(req.header('x-guest-token')!) : undefined;
  res.status(201).json(await auth.register(input, guestHash));
});
router.post('/login', async (req, res) => {
  const input = credentials.parse(req.body);
  const guestHash = req.header('x-guest-token') ? hashToken(req.header('x-guest-token')!) : undefined;
  res.json(await auth.login(input, guestHash));
});
router.post('/refresh', async (req, res) => {
  const input = z.object({ refreshToken: z.string().min(32).max(256) }).parse(req.body);
  res.json(await auth.refresh(input.refreshToken));
});
router.post('/logout', async (req, res) => {
  const input = z.object({ refreshToken: z.string().optional() }).parse(req.body);
  await auth.logout(input.refreshToken);
  res.status(204).end();
});
router.post('/password/forgot', async (req, res) => {
  const { email } = z.object({ email: emailSchema }).parse(req.body);
  await auth.requestPasswordReset(email);
  res.status(202).json({ message: 'If the account exists, password reset instructions have been sent.' });
});
router.post('/password/reset', async (req, res) => {
  const { token, password } = z.object({ token: z.string().min(32).max(256), password: passwordSchema }).parse(req.body);
  await auth.resetPassword(token, password);
  res.status(204).end();
});
router.post('/account-deletion/request', async (req, res) => {
  const { email } = z.object({ email: emailSchema }).parse(req.body);
  await auth.requestAccountDeletion(email);
  res.status(202).json({ message: 'If the account exists, deletion instructions have been sent to its email address.' });
});
router.post('/account-deletion/confirm', async (req, res) => {
  const { token } = z.object({ token: z.string().min(32).max(256) }).parse(req.body);
  await auth.deleteAccountByToken(token);
  res.status(204).end();
});
router.get('/me', authenticate, async (req, res) => {
  const user = await prisma.user.findUnique({ where: { id: req.auth!.userId }, select: { id: true, email: true, name: true, role: true, createdAt: true } });
  if (!user) throw new ApiError(404, 'Account not found.', 'ACCOUNT_NOT_FOUND');
  res.json(auth.userDto(user));
});
router.patch('/me', authenticate, async (req, res) => {
  const { name } = z.object({ name: z.string().trim().min(1).max(100) }).parse(req.body);
  const user = await prisma.user.update({ where: { id: req.auth!.userId }, data: { name }, select: { id: true, email: true, name: true, role: true, createdAt: true } });
  res.json(auth.userDto(user));
});
router.delete('/me', authenticate, async (req, res) => {
  await auth.deleteAccount(req.auth!.userId);
  res.status(204).end();
});

export default router;
