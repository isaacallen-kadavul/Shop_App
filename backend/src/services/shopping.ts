import { prisma } from '../config/database';
import { ApiError } from '../middleware/errors';

const dto = (p: any) => {
  const inventory = p.branchInventory?.[0]; const priceMinor = inventory ? (inventory.priceMinorOverride ?? p.priceMinor) : 0;
  return { id: p.id, slug: p.slug, categoryId: p.category.slug, name: p.name, description: p.description, imageUrl: p.imageUrl, weight: p.unitLabel, stockQuantity: inventory?.stockQuantity ?? 0, isAvailable: p.active && p.category.active && inventory?.active === true && inventory.stockQuantity > 0, price: priceMinor / 100, originalPrice: (p.compareAtMinor ?? priceMinor) / 100, discountPercent: p.compareAtMinor && p.compareAtMinor > priceMinor ? Math.round((p.compareAtMinor - priceMinor) * 100 / p.compareAtMinor) : 0 };
};

export async function getCart(ownerKey: string, storeId: string) {
  const cart = await prisma.shoppingCart.findUnique({ where: { ownerKey }, include: { items: { include: { product: { include: { category: true, branchInventory: { where: { storeId } } } } }, orderBy: { createdAt: 'asc' } } } });
  const items = cart?.items.map((i) => ({ product: dto(i.product), quantity: i.quantity })) ?? [];
  return { items, itemCount: items.reduce((sum, i) => sum + i.quantity, 0), subtotal: items.reduce((sum, i) => sum + i.product.price * i.quantity, 0) };
}

export async function setCartQuantity(ownerKey: string, productId: string, quantity: number, storeId: string) {
  if (quantity === 0) {
    const existingCart = await prisma.shoppingCart.findUnique({ where: { ownerKey } });
    if (existingCart) await prisma.cartItem.deleteMany({ where: { cartId: existingCart.id, productId } });
    return getCart(ownerKey, storeId);
  }
  const product = await prisma.product.findFirst({ where: { id: productId, active: true, category: { active: true }, branchInventory: { some: { storeId, active: true } } }, include: { branchInventory: { where: { storeId } } } });
  if (!product) throw new ApiError(404, 'Product is no longer available.', 'PRODUCT_NOT_FOUND');
  if (quantity > (product.branchInventory[0]?.stockQuantity ?? 0)) throw new ApiError(409, 'The requested quantity is not currently in stock.', 'INSUFFICIENT_STOCK');
  const cart = await prisma.shoppingCart.upsert({ where: { ownerKey }, create: { ownerKey }, update: {} });
  await prisma.cartItem.upsert({ where: { cartId_productId: { cartId: cart.id, productId } }, create: { cartId: cart.id, productId, quantity }, update: { quantity } });
  return getCart(ownerKey, storeId);
}

export async function clearCart(ownerKey: string) {
  await prisma.shoppingCart.deleteMany({ where: { ownerKey } });
  return { items: [], itemCount: 0, subtotal: 0 };
}

export async function getWishlist(ownerKey: string, storeId: string) {
  const rows = await prisma.wishlistEntry.findMany({ where: { ownerKey, product: { active: true, branchInventory: { some: { storeId, active: true } } } }, include: { product: { include: { category: true, branchInventory: { where: { storeId } } } } }, orderBy: { createdAt: 'desc' } });
  return rows.map((r) => dto(r.product));
}

export async function addWishlist(ownerKey: string, productId: string, storeId: string) {
  const product = await prisma.product.findFirst({ where: { id: productId, active: true, category: { active: true }, branchInventory: { some: { storeId, active: true } } } });
  if (!product) throw new ApiError(404, 'Product is no longer available.', 'PRODUCT_NOT_FOUND');
  await prisma.wishlistEntry.upsert({ where: { ownerKey_productId: { ownerKey, productId } }, create: { ownerKey, productId }, update: {} });
  return getWishlist(ownerKey, storeId);
}

export async function removeWishlist(ownerKey: string, productId: string, storeId: string) {
  await prisma.wishlistEntry.deleteMany({ where: { ownerKey, productId } });
  return getWishlist(ownerKey, storeId);
}
