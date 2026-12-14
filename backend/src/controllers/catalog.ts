import { Router } from 'express';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { prisma } from '../config/database';
import { env } from '../config/env';
import { authenticate, requireAdmin, requireServiceSession } from '../middleware/auth';
import { ApiError } from '../middleware/errors';
import * as catalog from '../services/catalog';

const router = Router();
router.get('/home', requireServiceSession, async (req, res) => res.json(await catalog.getHome(req.serviceStoreId!)));
router.get('/categories', requireServiceSession, async (req, res) => res.json(await catalog.getCategories(req.serviceStoreId!)));
router.get('/products', requireServiceSession, async (req, res) => {
  const query = z.object({ search: z.string().trim().max(100).optional(), category: z.string().trim().max(80).optional(), page: z.coerce.number().int().positive().default(1), limit: z.coerce.number().int().min(1).max(50).default(20) }).parse(req.query);
  res.json(await catalog.getProducts(query, req.serviceStoreId!));
});
router.get('/products/:idOrSlug', requireServiceSession, async (req, res) => {
  const key = z.string().trim().min(1).max(120).parse(req.params.idOrSlug);
  const product = await catalog.getProduct(key, req.serviceStoreId!);
  if (!product) throw new ApiError(404, 'Product is no longer available.', 'PRODUCT_NOT_FOUND');
  res.json(product);
});

const productInput = z.object({
  slug: z.string().trim().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(120),
  categoryId: z.string().uuid(),
  name: z.string().trim().min(1).max(160),
  description: z.string().trim().max(5000).nullable().optional(),
  imageUrl: z.string().url().max(2048),
  unitLabel: z.string().trim().min(1).max(40),
  priceMinor: z.number().int().nonnegative(),
  compareAtMinor: z.number().int().nonnegative().nullable().optional(),
  discountPercent: z.number().int().min(0).max(100).default(0),
  taxRateBps: z.number().int().min(0).max(10000).nullable().optional(),
  featured: z.boolean().default(false),
  flashSale: z.boolean().default(false),
  active: z.boolean().default(true),
  stockQuantity: z.number().int().nonnegative().default(0),
});
const admin = Router();
admin.use(authenticate, requireAdmin);
admin.get('/products', async (req, res) => {
  const query = z.object({
    search: z.string().trim().max(100).optional(),
    categoryId: z.string().uuid().optional(),
    active: z.enum(['all', 'true', 'false']).default('all'),
    stock: z.enum(['all', 'in_stock', 'low_stock', 'out_of_stock']).default('all'),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(25),
  }).parse(req.query);
  const where: Prisma.ProductWhereInput = {
    ...(query.search ? { OR: [
      { name: { contains: query.search, mode: 'insensitive' } },
      { slug: { contains: query.search, mode: 'insensitive' } },
    ] } : {}),
    ...(query.categoryId ? { categoryId: query.categoryId } : {}),
    ...(query.active === 'all' ? {} : { active: query.active === 'true' }),
    ...(query.stock === 'in_stock' ? { stockQuantity: { gt: 0 } } : {}),
    ...(query.stock === 'low_stock' ? { stockQuantity: { gt: 0, lte: env.LOW_STOCK_THRESHOLD } } : {}),
    ...(query.stock === 'out_of_stock' ? { stockQuantity: 0 } : {}),
  };
  const [items, total] = await Promise.all([
    prisma.product.findMany({ where, include: { category: true }, orderBy: { updatedAt: 'desc' }, skip: (query.page - 1) * query.limit, take: query.limit }),
    prisma.product.count({ where }),
  ]);
  res.json({ items, total, page: query.page, limit: query.limit, lowStockThreshold: env.LOW_STOCK_THRESHOLD });
});
admin.get('/categories', async (_req, res) => {
  res.json(await prisma.category.findMany({ orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }], include: { _count: { select: { products: true } } } }));
});
admin.get('/inventory', async (req, res) => {
  const query = z.object({
    search: z.string().trim().max(100).optional(),
    stock: z.enum(['all', 'in_stock', 'low_stock', 'out_of_stock']).default('all'),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(25),
  }).parse(req.query);
  const where: Prisma.ProductWhereInput = {
    active: true,
    ...(query.search ? { name: { contains: query.search, mode: 'insensitive' } } : {}),
    ...(query.stock === 'in_stock' ? { stockQuantity: { gt: 0 } } : {}),
    ...(query.stock === 'low_stock' ? { stockQuantity: { gt: 0, lte: env.LOW_STOCK_THRESHOLD } } : {}),
    ...(query.stock === 'out_of_stock' ? { stockQuantity: 0 } : {}),
  };
  const [items, total] = await Promise.all([
    prisma.product.findMany({ where, include: { category: true }, orderBy: [{ stockQuantity: 'asc' }, { name: 'asc' }], skip: (query.page - 1) * query.limit, take: query.limit }),
    prisma.product.count({ where }),
  ]);
  res.json({ items, total, page: query.page, limit: query.limit, lowStockThreshold: env.LOW_STOCK_THRESHOLD });
});
admin.post('/products', async (req, res) => {
  const input = productInput.parse(req.body);
  const adminId = req.auth!.userId;
  const product = await prisma.$transaction(async (tx) => {
    const created = await tx.product.create({ data: input });
    if (created.stockQuantity > 0) {
      await tx.inventoryAdjustment.create({ data: {
        productId: created.id, adminId, previousStock: 0, newStock: created.stockQuantity,
        change: created.stockQuantity, reason: 'Initial stock',
      } });
    }
    return tx.product.findUniqueOrThrow({ where: { id: created.id }, include: { category: true } });
  });
  res.status(201).json(product);
});
admin.patch('/products/:id', async (req, res) => {
  const id = z.string().uuid().parse(req.params.id);
  const input = productInput.partial().omit({ stockQuantity: true }).parse(req.body);
  try { res.json(await prisma.product.update({ where: { id }, data: input, include: { category: true } })); }
  catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') throw new ApiError(404, 'Product not found.', 'PRODUCT_NOT_FOUND');
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw new ApiError(409, 'A product already uses that slug.', 'PRODUCT_SLUG_IN_USE');
    throw error;
  }
});
admin.delete('/products/:id', async (req, res) => {
  const id = z.string().uuid().parse(req.params.id);
  const result = await prisma.product.updateMany({ where: { id }, data: { active: false } });
  if (!result.count) throw new ApiError(404, 'Product not found.', 'PRODUCT_NOT_FOUND');
  res.status(204).end();
});
admin.post('/categories', async (req, res) => {
  const input = z.object({ slug: z.string().trim().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(80), name: z.string().trim().min(1).max(100), imageUrl: z.string().url().max(2048), colorHex: z.string().regex(/^#[0-9A-Fa-f]{6}$/).default('#E8F5E9'), sortOrder: z.number().int().default(0) }).parse(req.body);
  try { res.status(201).json(await prisma.category.create({ data: input })); }
  catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw new ApiError(409, 'A category already uses that slug.', 'CATEGORY_SLUG_IN_USE');
    throw error;
  }
});
admin.patch('/categories/:id', async (req, res) => {
  const id = z.string().uuid().parse(req.params.id);
  const input = z.object({
    slug: z.string().trim().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(80).optional(),
    name: z.string().trim().min(1).max(100).optional(),
    imageUrl: z.string().url().max(2048).optional(),
    colorHex: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional(),
    sortOrder: z.number().int().optional(),
    active: z.boolean().optional(),
  }).refine((data) => Object.keys(data).length > 0, 'Provide at least one field to update.').parse(req.body);
  try { res.json(await prisma.category.update({ where: { id }, data: input, include: { _count: { select: { products: true } } } })); }
  catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') throw new ApiError(404, 'Category not found.', 'CATEGORY_NOT_FOUND');
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw new ApiError(409, 'A category already uses that slug.', 'CATEGORY_SLUG_IN_USE');
    throw error;
  }
});
admin.delete('/categories/:id', async (req, res) => {
  const id = z.string().uuid().parse(req.params.id);
  const result = await prisma.category.updateMany({ where: { id }, data: { active: false } });
  if (!result.count) throw new ApiError(404, 'Category not found.', 'CATEGORY_NOT_FOUND');
  res.status(204).end();
});
admin.patch('/products/:id/inventory', async (req, res) => {
  const id = z.string().uuid().parse(req.params.id);
  const input = z.object({ quantity: z.number().int().min(0).max(1_000_000), reason: z.string().trim().min(1).max(300) }).parse(req.body);
  const result = await prisma.$transaction(async (tx) => {
    const current = await tx.product.findUnique({ where: { id } });
    if (!current) throw new ApiError(404, 'Product not found.', 'PRODUCT_NOT_FOUND');
    if (current.stockQuantity === input.quantity) return { product: current, adjustment: null };
    const updated = await tx.product.updateMany({ where: { id, stockQuantity: current.stockQuantity }, data: { stockQuantity: input.quantity } });
    if (updated.count !== 1) throw new ApiError(409, 'Stock changed while this adjustment was being saved. Refresh and try again.', 'INVENTORY_CONFLICT');
    const adjustment = await tx.inventoryAdjustment.create({ data: {
      productId: id, adminId: req.auth!.userId, previousStock: current.stockQuantity,
      newStock: input.quantity, change: input.quantity - current.stockQuantity, reason: input.reason,
    } });
    const product = await tx.product.findUniqueOrThrow({ where: { id }, include: { category: true } });
    return { product, adjustment };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  res.json(result);
});
admin.get('/products/:id/inventory-adjustments', async (req, res) => {
  const id = z.string().uuid().parse(req.params.id);
  const page = z.coerce.number().int().min(1).default(1).parse(req.query.page);
  const limit = z.coerce.number().int().min(1).max(100).default(25).parse(req.query.limit);
  const [items, total] = await Promise.all([
    prisma.inventoryAdjustment.findMany({ where: { productId: id }, include: { admin: { select: { id: true, name: true, email: true } } }, orderBy: { createdAt: 'desc' }, skip: (page - 1) * limit, take: limit }),
    prisma.inventoryAdjustment.count({ where: { productId: id } }),
  ]);
  res.json({ items, total, page, limit });
});
router.use('/admin', admin);

export default router;
