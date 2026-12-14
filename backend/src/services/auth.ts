import { randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import nodemailer from 'nodemailer';
import { prisma } from '../config/database';
import { env, smtpConfigured } from '../config/env';
import { ApiError } from '../middleware/errors';
import { hashToken } from '../middleware/auth';

const accessLifetimeSeconds = 15 * 60;
const refreshLifetimeMs = 30 * 24 * 60 * 60 * 1000;

export function userDto(user: { id: string; email: string; name: string; role: string; createdAt: Date }) {
  return { id: user.id, email: user.email, name: user.name, role: user.role, createdAt: user.createdAt.toISOString() };
}

async function issueSession(user: { id: string; role: string }) {
  const accessToken = jwt.sign({ role: user.role }, env.JWT_ACCESS_SECRET, { subject: user.id, expiresIn: accessLifetimeSeconds });
  const refreshToken = randomBytes(48).toString('base64url');
  await prisma.refreshToken.create({ data: { userId: user.id, tokenHash: hashToken(refreshToken), expiresAt: new Date(Date.now() + refreshLifetimeMs) } });
  return { accessToken, refreshToken, expiresIn: accessLifetimeSeconds };
}

export async function createGuest() {
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000);
  await prisma.guestSession.create({ data: { tokenHash: hashToken(token), expiresAt } });
  return { guestToken: token, expiresAt: expiresAt.toISOString() };
}

async function mergeGuest(ownerFrom: string | null, ownerTo: string) {
  if (!ownerFrom || ownerFrom === ownerTo) return;
  await prisma.$transaction(async (tx) => {
    const guestCart = await tx.shoppingCart.findUnique({ where: { ownerKey: ownerFrom }, include: { items: true } });
    if (guestCart) {
      const userCart = await tx.shoppingCart.upsert({ where: { ownerKey: ownerTo }, create: { ownerKey: ownerTo }, update: {} });
      for (const item of guestCart.items) {
        await tx.cartItem.upsert({ where: { cartId_productId: { cartId: userCart.id, productId: item.productId } }, create: { cartId: userCart.id, productId: item.productId, quantity: item.quantity }, update: { quantity: { increment: item.quantity } } });
      }
      await tx.shoppingCart.delete({ where: { id: guestCart.id } });
    }
    await tx.wishlistEntry.updateMany({ where: { ownerKey: ownerFrom }, data: { ownerKey: ownerTo } });
  });
}

export async function register(input: { email: string; name: string; password: string }, guestHash?: string) {
  const exists = await prisma.user.findUnique({ where: { email: input.email.toLowerCase() } });
  if (exists) throw new ApiError(409, 'An account with that email already exists.', 'EMAIL_IN_USE');
  const user = await prisma.user.create({ data: { email: input.email.toLowerCase(), name: input.name.trim(), passwordHash: await bcrypt.hash(input.password, 12) } });
  await mergeGuest(guestHash ? `g:${guestHash}` : null, `u:${user.id}`);
  return { user: userDto(user), ...(await issueSession(user)) };
}

export async function login(input: { email: string; password: string }, guestHash?: string) {
  const user = await prisma.user.findUnique({ where: { email: input.email.toLowerCase() } });
  if (!user || !(await bcrypt.compare(input.password, user.passwordHash))) throw new ApiError(401, 'Email or password is incorrect.', 'INVALID_CREDENTIALS');
  await mergeGuest(guestHash ? `g:${guestHash}` : null, `u:${user.id}`);
  return { user: userDto(user), ...(await issueSession(user)) };
}

export async function refresh(token: string) {
  const existing = await prisma.refreshToken.findUnique({ where: { tokenHash: hashToken(token) }, include: { user: true } });
  if (!existing || existing.revokedAt || existing.expiresAt <= new Date()) throw new ApiError(401, 'Your session expired. Sign in again.', 'REFRESH_EXPIRED');
  const next = await prisma.$transaction(async (tx) => {
    await tx.refreshToken.update({ where: { id: existing.id }, data: { revokedAt: new Date() } });
    const accessToken = jwt.sign({ role: existing.user.role }, env.JWT_ACCESS_SECRET, { subject: existing.userId, expiresIn: accessLifetimeSeconds });
    const refreshToken = randomBytes(48).toString('base64url');
    await tx.refreshToken.create({ data: { userId: existing.userId, tokenHash: hashToken(refreshToken), expiresAt: new Date(Date.now() + refreshLifetimeMs) } });
    return { accessToken, refreshToken, expiresIn: accessLifetimeSeconds };
  });
  return { user: userDto(existing.user), ...next };
}

export async function logout(token?: string) {
  if (token) await prisma.refreshToken.updateMany({ where: { tokenHash: hashToken(token), revokedAt: null }, data: { revokedAt: new Date() } });
}

export async function requestPasswordReset(email: string) {
  const user = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });
  if (!user) return;
  if (!smtpConfigured) throw new ApiError(503, 'Password reset email is not configured on this server.', 'EMAIL_NOT_CONFIGURED');
  const token = randomBytes(32).toString('base64url');
  await prisma.passwordReset.create({ data: { userId: user.id, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + 30 * 60 * 1000) } });
  const transporter = nodemailer.createTransport({ host: env.SMTP_HOST, port: Number(env.SMTP_PORT), secure: env.SMTP_SECURE === 'true', auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASSWORD } : undefined });
  const link = `${env.APP_BASE_URL.replace(/\/$/, '')}/reset-password.html?token=${encodeURIComponent(token)}`;
  await transporter.sendMail({ from: env.EMAIL_FROM, to: user.email, subject: 'Reset your FreshCart password', text: `Use this one-time link within 30 minutes to reset your password: ${link}` });
}

export async function resetPassword(token: string, password: string) {
  const reset = await prisma.passwordReset.findUnique({ where: { tokenHash: hashToken(token) } });
  if (!reset || reset.usedAt || reset.expiresAt <= new Date()) throw new ApiError(400, 'This password reset link is invalid or expired.', 'INVALID_RESET_TOKEN');
  await prisma.$transaction([
    prisma.user.update({ where: { id: reset.userId }, data: { passwordHash: await bcrypt.hash(password, 12) } }),
    prisma.passwordReset.update({ where: { id: reset.id }, data: { usedAt: new Date() } }),
    prisma.refreshToken.updateMany({ where: { userId: reset.userId, revokedAt: null }, data: { revokedAt: new Date() } }),
  ]);
}

export async function requestAccountDeletion(email: string) {
  if (!smtpConfigured) throw new ApiError(503, 'Account deletion email is not configured on this server.', 'EMAIL_NOT_CONFIGURED');
  const user = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });
  if (!user) return;
  const token = randomBytes(32).toString('base64url');
  await prisma.$transaction(async (tx) => {
    await tx.accountDeletionToken.deleteMany({ where: { userId: user.id } });
    await tx.accountDeletionToken.create({ data: { userId: user.id, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + 60 * 60 * 1000) } });
  });
  const transporter = nodemailer.createTransport({ host: env.SMTP_HOST, port: Number(env.SMTP_PORT), secure: env.SMTP_SECURE === 'true', auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASSWORD } : undefined });
  const link = `${env.APP_BASE_URL.replace(/\/$/, '')}/delete-account.html?token=${encodeURIComponent(token)}`;
  await transporter.sendMail({ from: env.EMAIL_FROM, to: user.email, subject: 'Confirm deletion of your FreshCart account', text: `To permanently delete your FreshCart account and its personal data, confirm within 60 minutes: ${link}\n\nIf you did not request this, ignore this email.` });
}

export async function deleteAccountByToken(token: string) {
  const deletion = await prisma.accountDeletionToken.findUnique({ where: { tokenHash: hashToken(token) } });
  if (!deletion || deletion.usedAt || deletion.expiresAt <= new Date()) throw new ApiError(400, 'This account deletion link is invalid or expired.', 'INVALID_DELETION_TOKEN');
  await deleteAccount(deletion.userId, deletion.id);
}

export async function deleteAccount(userId: string, deletionTokenId?: string) {
  await prisma.$transaction(async (tx) => {
    if (deletionTokenId) {
      const consumed = await tx.accountDeletionToken.updateMany({ where: { id: deletionTokenId, userId, usedAt: null, expiresAt: { gt: new Date() } }, data: { usedAt: new Date() } });
      if (consumed.count !== 1) throw new ApiError(400, 'This account deletion link is invalid or expired.', 'INVALID_DELETION_TOKEN');
    }
    await tx.shoppingCart.deleteMany({ where: { ownerKey: `u:${userId}` } });
    await tx.wishlistEntry.deleteMany({ where: { ownerKey: `u:${userId}` } });
    await tx.order.updateMany({ where: { userId }, data: { addressSnapshot: { deletedAccount: true } } });
    await tx.user.delete({ where: { id: userId } });
  });
}
