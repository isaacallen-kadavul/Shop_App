import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { createHash } from 'node:crypto';
import { UserRole } from '@prisma/client';
import { prisma } from '../config/database';
import { env } from '../config/env';
import { ApiError } from './errors';
import { canAccessStore, isBranchStaff, isSuperAdmin } from '../security/branchAccess';

declare global {
  // Express augments Request through a global namespace declaration.
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request { auth?: { userId: string; role: UserRole; branchId: string | null; branchKey: string | null }; ownerKey?: string; guestHash?: string; serviceStoreId?: string; serviceBoundaryVersion?: number }
  }
}

export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

export async function authenticate(req: Request, _res: Response, next: NextFunction) {
  try {
    const header = req.header('authorization');
    if (!header?.startsWith('Bearer ')) throw new ApiError(401, 'Sign in to continue.', 'UNAUTHORIZED');
    const payload = jwt.verify(header.slice(7), env.JWT_ACCESS_SECRET) as jwt.JwtPayload;
    if (typeof payload.sub !== 'string' || !payload.role) throw new ApiError(401, 'Your session has expired.', 'UNAUTHORIZED');
    const user = await prisma.user.findUnique({ where: { id: payload.sub }, select: { role: true, branchId: true, branch: { select: { key: true } } } });
    if (!user) throw new ApiError(401, 'Your session has expired.', 'UNAUTHORIZED');
    req.auth = { userId: payload.sub, role: user.role, branchId: user.branchId, branchKey: user.branch?.key ?? null };
    req.ownerKey = `u:${payload.sub}`;
    next();
  } catch (err) {
    next(err instanceof ApiError ? err : new ApiError(401, 'Your session has expired.', 'UNAUTHORIZED'));
  }
}

export function requireAdmin(req: Request, _res: Response, next: NextFunction) {
  if (!req.auth || !isSuperAdmin(req.auth.role)) return next(new ApiError(403, 'Super administrator access is required.', 'FORBIDDEN'));
  next();
}

export function requireBranchStaff(req: Request, _res: Response, next: NextFunction) {
  if (!req.auth || !isBranchStaff(req.auth)) return next(new ApiError(403, 'Branch staff access is required.', 'FORBIDDEN'));
  next();
}

export function requireOrderStaff(req: Request, _res: Response, next: NextFunction) {
  if (!req.auth || (!isSuperAdmin(req.auth.role) && !isBranchStaff(req.auth))) return next(new ApiError(403, 'Administrator or assigned branch staff access is required.', 'FORBIDDEN'));
  next();
}

export function requireStoreAccess(paramName = 'storeId') {
  return async (req: Request, _res: Response, next: NextFunction) => {
    try {
      if (!req.auth) throw new ApiError(401, 'Sign in to continue.', 'UNAUTHORIZED');
      if (isSuperAdmin(req.auth.role)) return next();
      const id = req.params[paramName];
      if (typeof id !== 'string') throw new ApiError(404, 'Store not found.', 'STORE_NOT_FOUND');
      const store = await prisma.store.findUnique({ where: { id }, select: { id: true, key: true } });
      if (!store || !canAccessStore(req.auth, store)) throw new ApiError(403, 'You cannot access this store.', 'STORE_ACCESS_DENIED');
      next();
    } catch (err) { next(err); }
  };
}

export async function resolveShoppingOwner(req: Request, _res: Response, next: NextFunction) {
  try {
    const header = req.header('authorization');
    if (header?.startsWith('Bearer ')) {
      const payload = jwt.verify(header.slice(7), env.JWT_ACCESS_SECRET) as jwt.JwtPayload;
      if (typeof payload.sub === 'string' && payload.role) {
        const user = await prisma.user.findUnique({ where: { id: payload.sub }, select: { role: true, branchId: true, branch: { select: { key: true } } } });
        if (user) {
          req.auth = { userId: payload.sub, role: user.role, branchId: user.branchId, branchKey: user.branch?.key ?? null };
          req.ownerKey = `u:${payload.sub}`;
          return next();
        }
      }
    }
    const guest = req.header('x-guest-token');
    if (!guest) throw new ApiError(401, 'A shopping session is required.', 'SHOPPING_SESSION_REQUIRED');
    const hash = hashToken(guest);
    const session = await prisma.guestSession.findUnique({ where: { tokenHash: hash } });
    if (!session || session.expiresAt <= new Date()) throw new ApiError(401, 'Your shopping session expired. Restart the app to continue.', 'GUEST_SESSION_EXPIRED');
    req.guestHash = hash;
    req.ownerKey = `g:${hash}`;
    next();
  } catch (err) {
    next(err instanceof ApiError ? err : new ApiError(401, 'Your session has expired.', 'UNAUTHORIZED'));
  }
}

export async function requireServiceSession(req: Request, _res: Response, next: NextFunction) {
  try {
    const token = req.header('x-service-session');
    if (!token) throw new ApiError(403, 'Allow location access to check whether Selvam Super Market delivers to your area.', 'SERVICE_SESSION_REQUIRED');
    const session = await prisma.serviceSession.findUnique({ where: { tokenHash: hashToken(token) }, include: { store: { include: { zones: { where: { enabled: true, approved: true } } } } } });
    if (!session || session.expiresAt <= new Date()) throw new ApiError(403, 'Your service area check expired. Check your location again to continue.', 'SERVICE_SESSION_EXPIRED');
    if (!session.store.enabled || session.store.boundaryVersion !== session.boundaryVersion || session.store.zones.length === 0) throw new ApiError(403, 'Service areas have changed. Check your location again to continue.', 'SERVICE_SESSION_EXPIRED');
    req.serviceStoreId = session.storeId;
    req.serviceBoundaryVersion = session.boundaryVersion;
    next();
  } catch (err) { next(err); }
}
