import { randomBytes } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { prisma } from '../config/database';
import { ApiError } from '../middleware/errors';
import { hashToken } from '../middleware/auth';
import { pointInPolygon, polygonsOverlap, validatePolygon } from './geometry';

type Polygon = ReturnType<typeof validatePolygon>;

const readPolygon = validatePolygon;
const contains = pointInPolygon;
const overlaps = polygonsOverlap;

export async function getServiceAreas() {
  return prisma.store.findMany({ include: { zones: { include: { versions: { orderBy: { version: 'desc' } } } } }, orderBy: { key: 'asc' } });
}
export async function listStores() {
  return prisma.store.findMany({ orderBy: { key: 'asc' } });
}

export async function listStaff() {
  return prisma.user.findMany({
    where: { role: { in: ['USER', 'SUPER_ADMIN', 'ADMIN', 'BRANCH_ADMIN', 'BRANCH_1_STAFF', 'BRANCH_2_STAFF'] } },
    select: { id: true, name: true, email: true, role: true, branch: { select: { id: true, key: true, name: true } } },
    orderBy: [{ role: 'asc' }, { name: 'asc' }],
    take: 200,
  });
}

export async function assignStaffRole(userId: string, role: 'USER' | 'SUPER_ADMIN' | 'BRANCH_1_STAFF' | 'BRANCH_2_STAFF') {
  const branchKey = role === 'BRANCH_1_STAFF' ? 'branch-1' : role === 'BRANCH_2_STAFF' ? 'branch-2' : null;
  const branch = branchKey ? await prisma.store.findUnique({ where: { key: branchKey }, select: { id: true, key: true } }) : null;
  if (branchKey && !branch) throw new ApiError(409, `Create the ${branchKey} store before assigning its staff.`, 'STAFF_BRANCH_NOT_CONFIGURED');
  try {
    return await prisma.$transaction(async (tx) => {
      const user = await tx.user.update({
        where: { id: userId },
        data: { role, branchId: branch?.id ?? null },
        select: { id: true, name: true, email: true, role: true, branch: { select: { id: true, key: true, name: true } } },
      });
      await tx.refreshToken.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
      return user;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') throw new ApiError(404, 'User not found.', 'USER_NOT_FOUND');
    throw error;
  }
}

export async function getBranchInventory(storeId: string) {
  if (!await prisma.store.findUnique({ where: { id: storeId }, select: { id: true } })) throw new ApiError(404, 'Store not found.', 'STORE_NOT_FOUND');
  const products = await prisma.product.findMany({
    include: { category: { select: { id: true, name: true } }, branchInventory: { where: { storeId }, include: { adjustments: { orderBy: { createdAt: 'desc' }, take: 5 } } } },
    orderBy: { name: 'asc' },
  });
  return products.map((product) => ({
    productId: product.id, name: product.name, sku: product.slug, imageUrl: product.imageUrl, category: product.category.name,
    productActive: product.active, inventory: product.branchInventory[0] ?? null,
  }));
}

export async function adjustBranchInventory(storeId: string, productId: string, adminId: string, input: { quantity: number; priceMinorOverride: number | null; active: boolean; reason: string }) {
  return prisma.$transaction(async (tx) => {
    if (!await tx.store.findUnique({ where: { id: storeId }, select: { id: true } })) throw new ApiError(404, 'Store not found.', 'STORE_NOT_FOUND');
    if (!await tx.product.findUnique({ where: { id: productId }, select: { id: true } })) throw new ApiError(404, 'Product not found.', 'PRODUCT_NOT_FOUND');
    const previous = await tx.branchInventory.findUnique({ where: { storeId_productId: { storeId, productId } } });
    const inventory = await tx.branchInventory.upsert({
      where: { storeId_productId: { storeId, productId } },
      create: { storeId, productId, stockQuantity: input.quantity, priceMinorOverride: input.priceMinorOverride, active: input.active },
      update: { stockQuantity: input.quantity, priceMinorOverride: input.priceMinorOverride, active: input.active },
    });
    const previousStock = previous?.stockQuantity ?? 0;
    if (previousStock !== input.quantity) await tx.branchInventoryAdjustment.create({ data: {
      inventoryId: inventory.id, adminId, previousStock, newStock: input.quantity, reason: input.reason,
    } });
    return inventory;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

export async function saveStore(key: string, name: string) {
  try { return await prisma.store.upsert({ where: { key }, create: { key, name }, update: { name } }); }
  catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw new ApiError(409, 'That store already exists.', 'STORE_EXISTS');
    throw error;
  }
}

export async function updateStorePin(storeId: string, latitude: number, longitude: number) {
  const result = await prisma.store.updateMany({ where: { id: storeId }, data: { latitude, longitude } });
  if (!result.count) throw new ApiError(404, 'Store not found.', 'STORE_NOT_FOUND');
  return prisma.store.findUniqueOrThrow({ where: { id: storeId } });
}

export async function saveZoneDraft(input: { storeId: string; name: string; polygon: unknown; createdById: string }) {
  const polygon = readPolygon(input.polygon);
  const store = await prisma.store.findUnique({ where: { id: input.storeId } });
  if (!store) throw new ApiError(404, 'Store not found.', 'STORE_NOT_FOUND');
  const existingZones = await prisma.serviceZone.findMany({ where: { enabled: true, approved: true, storeId: { not: input.storeId }, polygon: { not: Prisma.JsonNull } } });
  for (const existing of existingZones) {
    if (overlaps(polygon, readPolygon(existing.polygon))) throw new ApiError(409, 'This boundary overlaps another published store area. Adjust the boundary before saving.', 'SERVICE_AREAS_OVERLAP');
  }
  return prisma.$transaction(async (tx) => {
    const zone = await tx.serviceZone.upsert({
      where: { storeId_name: { storeId: input.storeId, name: input.name } },
      create: { storeId: input.storeId, name: input.name, polygon: Prisma.DbNull, approved: false, enabled: false },
      update: {},
    });
    const latest = await tx.serviceZoneVersion.findFirst({ where: { zoneId: zone.id }, orderBy: { version: 'desc' }, select: { version: true } });
    await tx.serviceZoneVersion.updateMany({ where: { zoneId: zone.id, status: 'DRAFT' }, data: { status: 'SUPERSEDED' } });
    return tx.serviceZoneVersion.create({ data: {
      zoneId: zone.id, version: (latest?.version ?? 0) + 1,
      polygon: polygon as Prisma.InputJsonValue, createdById: input.createdById,
    } });
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

export async function publishZoneVersion(versionId: string, publishedById: string) {
  const version = await prisma.serviceZoneVersion.findUnique({ where: { id: versionId }, include: { zone: true } });
  if (!version) throw new ApiError(404, 'Draft boundary not found.', 'SERVICE_AREA_DRAFT_NOT_FOUND');
  if (version.status !== 'DRAFT') throw new ApiError(409, 'Only a saved draft can be published.', 'SERVICE_AREA_DRAFT_STALE');
  const polygon = readPolygon(version.polygon);
  return prisma.$transaction(async (tx) => {
    const others = await tx.serviceZone.findMany({ where: { enabled: true, approved: true, storeId: { not: version.zone.storeId }, polygon: { not: Prisma.JsonNull } } });
    if (others.some((other) => overlaps(polygon, readPolygon(other.polygon)))) throw new ApiError(409, 'This boundary overlaps another published store area.', 'SERVICE_AREAS_OVERLAP');
    const claimed = await tx.serviceZoneVersion.updateMany({ where: { id: versionId, status: 'DRAFT' }, data: { status: 'PUBLISHED', publishedById, publishedAt: new Date() } });
    if (claimed.count !== 1) throw new ApiError(409, 'This draft changed while it was being published.', 'SERVICE_AREA_DRAFT_STALE');
    await tx.serviceZoneVersion.updateMany({ where: { zoneId: version.zoneId, id: { not: versionId }, status: 'PUBLISHED' }, data: { status: 'SUPERSEDED' } });
    await tx.serviceZone.update({ where: { id: version.zoneId }, data: { polygon: polygon as Prisma.InputJsonValue, boundaryVersion: version.version, approved: true, enabled: true } });
    const store = await tx.store.update({ where: { id: version.zone.storeId }, data: { enabled: true, boundaryVersion: { increment: 1 } } });
    await tx.serviceSession.deleteMany({ where: { storeId: store.id } });
    return { ...version, status: 'PUBLISHED', publishedById, publishedAt: new Date() };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

export async function disableZone(zoneId: string) {
  const zone = await prisma.serviceZone.findUnique({ where: { id: zoneId } });
  if (!zone) throw new ApiError(404, 'Service area not found.', 'SERVICE_AREA_NOT_FOUND');
  return prisma.$transaction(async (tx) => {
    const saved = await tx.serviceZone.update({ where: { id: zoneId }, data: { approved: false, enabled: false } });
    const active = await tx.serviceZone.count({ where: { storeId: zone.storeId, enabled: true, approved: true } });
    await tx.store.update({ where: { id: zone.storeId }, data: { enabled: active > 0, boundaryVersion: { increment: 1 } } });
    await tx.serviceSession.deleteMany({ where: { storeId: zone.storeId } });
    return saved;
  });
}

export async function resolveServiceArea(lat: number, lon: number, accuracyMeters: number) {
  if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lon) || lon < -180 || lon > 180 || !Number.isFinite(accuracyMeters) || accuracyMeters <= 0 || accuracyMeters > 1000) {
    throw new ApiError(400, 'Location is too uncertain. Enable precise location and try again.', 'LOCATION_UNCERTAIN');
  }
  await prisma.serviceSession.deleteMany({ where: { expiresAt: { lt: new Date() } } });
  const zones = await prisma.serviceZone.findMany({ where: { enabled: true, approved: true, store: { enabled: true }, polygon: { not: Prisma.JsonNull } }, include: { store: true }, orderBy: { store: { key: 'asc' } } });
  const matching = zones.filter((zone) => pointInPolygon(readPolygon(zone.polygon), [lon, lat]));
  if (!matching.length) return { eligible: false, message: 'Sorry, Selvam Super Market is not available in your location yet. Please try again from a serviceable area.' };
  // Shared boundary points resolve deterministically using the published store key ordering.
  const zone = matching[0];
  const rawToken = randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + 30 * 60 * 1000);
  await prisma.serviceSession.create({ data: { tokenHash: hashToken(rawToken), storeId: zone.storeId, boundaryVersion: zone.store.boundaryVersion, accuracyMeters, expiresAt } });
  return { eligible: true, serviceSession: rawToken, expiresAt };
}

export async function isAddressInStore(storeId: string, latitude: number, longitude: number, db: Prisma.TransactionClient | typeof prisma = prisma) {
  const zones = await db.serviceZone.findMany({ where: { storeId, enabled: true, approved: true, polygon: { not: Prisma.JsonNull } }, select: { polygon: true } });
  return zones.some((zone) => pointInPolygon(readPolygon(zone.polygon), [longitude, latitude]));
}
