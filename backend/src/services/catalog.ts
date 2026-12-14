import { prisma } from '../config/database';

const productDto = (p: any) => {
  const inventory = p.branchInventory?.[0];
  const priceMinor = inventory?.priceMinorOverride ?? p.priceMinor;
  return ({
  id: p.id, slug: p.slug, categoryId: p.category.slug, name: p.name, imageUrl: p.imageUrl,
  description: p.description, stockQuantity: inventory?.stockQuantity ?? 0, isAvailable: p.active && p.category.active && inventory?.active === true && inventory.stockQuantity > 0,
  weight: p.unitLabel, price: priceMinor / 100,
  originalPrice: (p.compareAtMinor ?? priceMinor) / 100,
  discountPercent: p.compareAtMinor && p.compareAtMinor > priceMinor ? Math.round((p.compareAtMinor - priceMinor) * 100 / p.compareAtMinor) : 0,
}); };
const categoryDto = (c: any) => ({ id: c.slug, name: c.name, imageUrl: c.imageUrl, colorHex: c.colorHex });
const bannerDto = (b: any) => ({ id: b.id, title: b.title, subtitle: b.subtitle, imageUrl: b.imageUrl, ctaLabel: b.ctaLabel });

export async function getCategories(storeId: string) {
  const rows = await prisma.category.findMany({ where: { active: true, products: { some: { active: true, branchInventory: { some: { storeId, active: true } } } } }, orderBy: { sortOrder: 'asc' } });
  return rows.map(categoryDto);
}

export async function getProducts(query: { search?: string; category?: string; page: number; limit: number }, storeId: string) {
  const where = {
    active: true,
    branchInventory: { some: { storeId, active: true } },
    ...(query.category ? { category: { slug: query.category, active: true } } : {}),
    ...(query.search ? { name: { contains: query.search, mode: 'insensitive' as const } } : {}),
  };
  const [rows, total] = await Promise.all([
    prisma.product.findMany({ where, include: { category: true, branchInventory: { where: { storeId } } }, orderBy: [{ featured: 'desc' }, { name: 'asc' }], skip: (query.page - 1) * query.limit, take: query.limit }),
    prisma.product.count({ where }),
  ]);
  return { items: rows.map(productDto), page: query.page, limit: query.limit, total, pages: Math.ceil(total / query.limit) };
}

export async function getHome(storeId: string) {
  const storeInventory = { branchInventory: { some: { storeId, active: true } } };
  const branchInclude = { branchInventory: { where: { storeId } } };
  const [banners, categories, flash, featured] = await Promise.all([
    prisma.banner.findMany({ where: { active: true }, orderBy: { sortOrder: 'asc' } }),
    prisma.category.findMany({ where: { active: true, products: { some: { active: true, branchInventory: { some: { storeId, active: true } } } } }, orderBy: { sortOrder: 'asc' }, take: 5 }),
    prisma.product.findMany({ where: { active: true, category: { active: true }, flashSale: true, ...storeInventory }, include: { category: true, ...branchInclude }, orderBy: { name: 'asc' }, take: 12 }),
    prisma.product.findMany({ where: { active: true, category: { active: true }, featured: true, ...storeInventory }, include: { category: true, ...branchInclude }, orderBy: { name: 'asc' }, take: 12 }),
  ]);
  const grouped = new Map<string, { title: string; products: any[] }>();
  for (const product of featured) {
    const section = grouped.get(product.category.slug) ?? { title: product.category.name, products: [] };
    section.products.push(productDto(product));
    grouped.set(product.category.slug, section);
  }
  return { banners: banners.map(bannerDto), categories: categories.map(categoryDto), flashSaleProducts: flash.map(productDto), sections: [...grouped.values()] };
}

export async function getProduct(idOrSlug: string, storeId: string) {
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(idOrSlug);
  const product = await prisma.product.findFirst({
    where: { active: true, category: { active: true }, branchInventory: { some: { storeId, active: true } }, ...(isUuid ? { id: idOrSlug } : { slug: idOrSlug }) },
    include: { category: true, branchInventory: { where: { storeId } } },
  });
  return product ? productDto(product) : null;
}
